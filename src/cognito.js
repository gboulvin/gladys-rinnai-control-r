// -----------------------------------------------------------------------------
// AWS Cognito sign-in (USER_SRP_AUTH) for the Rinnai Control-R cloud.
//
// The Rinnai app signs users in against a public Cognito user pool with the SRP
// protocol: the password never leaves the container, only a proof of it does.
// Written with node:crypto and BigInt so the integration keeps the SDK as its
// only runtime dependency. Ported from the public amazon-cognito-identity-js
// helper; the pool and client ids are the ones of the Rinnai mobile app.
// -----------------------------------------------------------------------------

import { createHash, createHmac, randomBytes } from 'node:crypto';

export const POOL_ID = 'us-east-1_OcwpRQbMM';
export const CLIENT_ID = '5ghq3i6k4p9s7dfu34ckmec91';
const COGNITO_URL = 'https://cognito-idp.us-east-1.amazonaws.com/';

const N_HEX =
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
  '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
  'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF';
const N = BigInt(`0x${N_HEX}`);
const G = 2n;

const sha256Hex = (buf) => createHash('sha256').update(buf).digest('hex');
const hexHash = (hex) => sha256Hex(Buffer.from(hex, 'hex'));
const toHex = (n) => n.toString(16);

// Hex of a big number, padded the way Cognito hashes it (even length, and a
// leading 00 when the top bit is set, to read as a positive integer).
function padHex(value) {
  let hex = typeof value === 'bigint' ? toHex(value) : value;
  if (hex.length % 2 === 1) {
    hex = `0${hex}`;
  } else if (/^[89a-f]/i.test(hex)) {
    hex = `00${hex}`;
  }
  return hex;
}

const K = BigInt(`0x${hexHash(`00${N_HEX}0${G.toString(16)}`)}`);

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Timestamp in the format Cognito signs, e.g. `Tue Jan 5 08:03:09 UTC 2027`. */
export function cognitoTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${WEEKDAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} ` +
    `UTC ${date.getUTCFullYear()}`
  );
}

/** Error carrying the Cognito error code, so callers can tell a bad password. */
export class CognitoError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'CognitoError';
    this.code = code;
  }
}

async function call(fetchImpl, target, body) {
  const response = await fetchImpl(COGNITO_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(payload.__type ?? `HTTP${response.status}`)
      .split('#')
      .pop();
    throw new CognitoError(code, payload.message);
  }
  return payload;
}

const toTokens = (result, previousRefreshToken) => ({
  idToken: result.IdToken,
  accessToken: result.AccessToken,
  refreshToken: result.RefreshToken ?? previousRefreshToken,
  // A little margin so a token is renewed before it is refused.
  expiresAt: Date.now() + Math.max((result.ExpiresIn ?? 3600) - 60, 30) * 1000,
});

/**
 * Sign in with an e-mail and a password (SRP). Resolves the Cognito tokens.
 * `random` is injectable for the tests.
 */
export async function signIn(email, password, { fetchImpl = fetch, random = randomBytes } = {}) {
  const a = BigInt(`0x${random(128).toString('hex')}`) % N;
  const bigA = modPow(G, a, N);

  const challenge = await call(fetchImpl, 'InitiateAuth', {
    AuthFlow: 'USER_SRP_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: email, SRP_A: toHex(bigA) },
  });
  if (challenge.ChallengeName !== 'PASSWORD_VERIFIER') {
    throw new CognitoError(
      'UnsupportedChallenge',
      `Unsupported challenge ${challenge.ChallengeName}`,
    );
  }
  const params = challenge.ChallengeParameters;
  const userId = params.USER_ID_FOR_SRP;
  const poolName = POOL_ID.split('_')[1];
  const bigB = BigInt(`0x${params.SRP_B}`);
  if (bigB % N === 0n) throw new CognitoError('InvalidServerValue', 'Invalid SRP_B');

  const u = BigInt(`0x${hexHash(padHex(bigA) + padHex(bigB))}`);
  const x = BigInt(
    `0x${hexHash(padHex(params.SALT) + sha256Hex(Buffer.from(`${poolName}${userId}:${password}`)))}`,
  );
  const s = modPow(bigB - K * modPow(G, x, N), a + u * x, N);
  // HKDF (single block) over the shared secret, as Cognito defines it.
  const prk = createHmac('sha256', Buffer.from(padHex(u), 'hex'))
    .update(Buffer.from(padHex(s), 'hex'))
    .digest();
  const hkdf = createHmac('sha256', prk)
    .update(Buffer.concat([Buffer.from('Caldera Derived Key'), Buffer.from([1])]))
    .digest()
    .subarray(0, 16);

  const timestamp = cognitoTimestamp();
  const signature = createHmac('sha256', hkdf)
    .update(
      Buffer.concat([
        Buffer.from(poolName),
        Buffer.from(userId),
        Buffer.from(params.SECRET_BLOCK, 'base64'),
        Buffer.from(timestamp),
      ]),
    )
    .digest('base64');

  const done = await call(fetchImpl, 'RespondToAuthChallenge', {
    ChallengeName: 'PASSWORD_VERIFIER',
    ClientId: CLIENT_ID,
    ChallengeResponses: {
      USERNAME: params.USERNAME ?? email,
      PASSWORD_CLAIM_SECRET_BLOCK: params.SECRET_BLOCK,
      PASSWORD_CLAIM_SIGNATURE: signature,
      TIMESTAMP: timestamp,
    },
  });
  if (!done.AuthenticationResult) {
    throw new CognitoError('UnsupportedChallenge', `Unsupported challenge ${done.ChallengeName}`);
  }
  return toTokens(done.AuthenticationResult);
}

/** Renew the ID and access tokens from the refresh token. */
export async function refreshTokens(refreshToken, { fetchImpl = fetch } = {}) {
  const result = await call(fetchImpl, 'InitiateAuth', {
    AuthFlow: 'REFRESH_TOKEN_AUTH',
    ClientId: CLIENT_ID,
    AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
  return toTokens(result.AuthenticationResult, refreshToken);
}
