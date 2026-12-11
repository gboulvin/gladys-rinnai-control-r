import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  CLIENT_ID,
  POOL_ID,
  CognitoError,
  cognitoTimestamp,
  refreshTokens,
  signIn,
} from '../src/cognito.js';

// A tiny Cognito SRP *server*, written from the verifier side of the protocol:
// if the client's proof checks out here, the real service accepts it too.
const N = BigInt(
  '0xFFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
    'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
    'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
    '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
    'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
    '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
    'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
    'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF',
);
const G = 2n;
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const pad = (n) => {
  let h = typeof n === 'bigint' ? n.toString(16) : n;
  if (h.length % 2) h = `0${h}`;
  else if (/^[89a-f]/i.test(h)) h = `00${h}`;
  return h;
};
const modPow = (b, e, m) => {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
};

function fakeCognito({ email, password }) {
  const poolName = POOL_ID.split('_')[1];
  const salt = randomBytes(16).toString('hex');
  const x = BigInt(
    `0x${sha(Buffer.from(pad(salt) + sha(Buffer.from(`${poolName}${email}:${password}`)), 'hex'))}`,
  );
  const verifier = modPow(G, x, N);
  const k = BigInt(`0x${sha(Buffer.from(`00${N.toString(16)}0${G.toString(16)}`, 'hex'))}`);
  const b = BigInt(`0x${randomBytes(64).toString('hex')}`);
  const bigB = (k * verifier + modPow(G, b, N)) % N;
  const secretBlock = randomBytes(32).toString('base64');
  let bigA;
  const requests = [];

  const fetchImpl = async (url, { headers, body }) => {
    const target = headers['X-Amz-Target'].split('.')[1];
    const payload = JSON.parse(body);
    requests.push({ target, payload });
    const reply = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });
    if (target === 'InitiateAuth' && payload.AuthFlow === 'USER_SRP_AUTH') {
      bigA = BigInt(`0x${payload.AuthParameters.SRP_A}`);
      return reply({
        ChallengeName: 'PASSWORD_VERIFIER',
        ChallengeParameters: {
          USER_ID_FOR_SRP: email,
          USERNAME: email,
          SALT: salt,
          SRP_B: bigB.toString(16),
          SECRET_BLOCK: secretBlock,
        },
      });
    }
    if (target === 'RespondToAuthChallenge') {
      const r = payload.ChallengeResponses;
      const u = BigInt(`0x${sha(Buffer.from(pad(bigA) + pad(bigB), 'hex'))}`);
      const s = modPow(bigA * modPow(verifier, u, N), b, N);
      const prk = createHmac('sha256', Buffer.from(pad(u), 'hex'))
        .update(Buffer.from(pad(s), 'hex'))
        .digest();
      const hkdf = createHmac('sha256', prk)
        .update(Buffer.concat([Buffer.from('Caldera Derived Key'), Buffer.from([1])]))
        .digest()
        .subarray(0, 16);
      const expected = createHmac('sha256', hkdf)
        .update(
          Buffer.concat([
            Buffer.from(poolName),
            Buffer.from(email),
            Buffer.from(secretBlock, 'base64'),
            Buffer.from(r.TIMESTAMP),
          ]),
        )
        .digest('base64');
      if (r.PASSWORD_CLAIM_SIGNATURE !== expected) {
        return reply(
          {
            __type: 'com.amazon#NotAuthorizedException',
            message: 'Incorrect username or password.',
          },
          400,
        );
      }
      return reply({
        AuthenticationResult: {
          IdToken: 'id',
          AccessToken: 'access',
          RefreshToken: 'refresh',
          ExpiresIn: 3600,
        },
      });
    }
    if (payload.AuthFlow === 'REFRESH_TOKEN_AUTH') {
      return reply({
        AuthenticationResult: { IdToken: 'id2', AccessToken: 'access2', ExpiresIn: 3600 },
      });
    }
    throw new Error(`unexpected call ${target}`);
  };
  return { fetchImpl, requests };
}

test('signIn proves the password with SRP and resolves the tokens', async () => {
  const server = fakeCognito({ email: 'me@example.com', password: 'S3cret!' });
  const tokens = await signIn('me@example.com', 'S3cret!', { fetchImpl: server.fetchImpl });
  assert.equal(tokens.idToken, 'id');
  assert.equal(tokens.refreshToken, 'refresh');
  assert.ok(tokens.expiresAt > Date.now());
  assert.equal(server.requests[0].payload.ClientId, CLIENT_ID);
  // The password itself never goes over the wire.
  assert.ok(!JSON.stringify(server.requests).includes('S3cret!'));
});

test('signIn fails with the Cognito error code on a wrong password', async () => {
  const server = fakeCognito({ email: 'me@example.com', password: 'right' });
  await assert.rejects(
    signIn('me@example.com', 'wrong', { fetchImpl: server.fetchImpl }),
    (err) => {
      assert.ok(err instanceof CognitoError);
      assert.equal(err.code, 'NotAuthorizedException');
      return true;
    },
  );
});

test('refreshTokens keeps the refresh token Cognito does not send back', async () => {
  const server = fakeCognito({ email: 'a@b.c', password: 'x' });
  const tokens = await refreshTokens('old-refresh', { fetchImpl: server.fetchImpl });
  assert.equal(tokens.idToken, 'id2');
  assert.equal(tokens.refreshToken, 'old-refresh');
});

test('cognitoTimestamp has no zero-padded day, as Cognito signs it', () => {
  assert.equal(cognitoTimestamp(new Date('2027-01-05T08:03:09Z')), 'Tue Jan 5 08:03:09 UTC 2027');
});
