# Rinnai Control-R

Pilotez vos chauffe-eau instantanés Rinnai Control-R depuis Gladys, via le cloud Rinnai.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Rinnai Control-R** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** et saisissez l'**e-mail** et le **mot de passe** de votre compte de l'application Rinnai Control-R (les mêmes que dans l'application mobile). Réglez si besoin l'intervalle de rafraîchissement (60 à 3600 s, 120 par défaut) et la durée de recirculation (1 à 60 min, 10 par défaut). Enregistrez, puis utilisez **Tester la connexion** : l'intégration indique combien de chauffe-eau elle a trouvés. Vos identifiants restent dans Gladys et ne sont envoyés qu'au cloud Rinnai.

## Appareils

Allez dans **Intégrations → Rinnai Control-R → Découverte** et ajoutez vos chauffe-eau. Chacun a : **Marche/arrêt**, **Température visée** (38 à 60 °C), **Chauffe** (brûleur allumé, lecture seule), **Température de sortie** (lecture seule) et, si le chauffe-eau est relié à une boucle de recirculation, un interrupteur **Recirculation** qui lance la pompe pour la durée configurée. Le cloud Rinnai travaille en Fahrenheit : les valeurs sont converties en Celsius.

## Scènes et tableaux de bord

**Déclencheurs** : _Chauffe démarrée ou arrêtée_ (filtre par chauffe-eau et par changement ; variables : nom, changement, température de sortie) et _Détartrage requis_.

**Actions** : _Régler la température de l'eau_, _Lancer la recirculation_, _Arrêter la recirculation_ et _Actualiser les chauffe-eau_.

**Widget** : _Chauffe-eau_ affiche la température de sortie en direct, l'état de chaque chauffe-eau (éteint, au repos, chauffe, détartrage requis) et des boutons pour lancer la recirculation et actualiser.

## Limites

L'intégration lit le cloud Rinnai (pas d'accès local) : elle exige une connexion Internet et les états sont aussi frais que l'intervalle de rafraîchissement. Elle vise les États-Unis et le Canada, où le Control-R est vendu. Rinnai peut modifier son cloud sans préavis.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/gboulvin/gladys-rinnai-control-r/issues).
