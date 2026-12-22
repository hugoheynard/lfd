# Plan — les sauvegardes quotidiennes de la base de production

> 📝 **Doc-first, 2026-12-20.** Rien n'est bâti. Les gestes côté production
> (rôle, bucket, secrets) sont à Hugo ; le plan dit lesquels et dans quel ordre.

## 1. En deux mots

Aujourd'hui, la base de production n'a qu'une copie de secours : celle de
Prisma Postgres (menu `Backups`), **trois jours** de rétention, **chez le même
fournisseur** que la base ([`base-de-production.md`](base-de-production.md),
[`runbook.md`](runbook.md) « Les sauvegardes automatiques »). Une erreur vue au
quatrième jour, ou un compte Prisma perdu, et il n'y a plus rien.

Le plan ajoute **une copie par nuit, ailleurs** :

```mermaid
flowchart LR
    GH["GitHub Actions<br/>cron, chaque nuit"] -->|"rôle en LECTURE SEULE<br/>URL directe"| DB[("Prisma Postgres<br/>production")]
    GH -->|"pg_dump | age<br/>(chiffré avant d'écrire)"| R2[("R2, bucket lfd-db-backups<br/>juridiction EU, verrouillé")]
    T["GitHub Actions<br/>essai mensuel, approuvé par Hugo"] -->|lit le dernier dump| R2
    T -->|restaure| PG[("Postgres jetable<br/>sur la machine du job")]
```

- Les sauvegardes Prisma **restent** : c'est le retour rapide, en un clic.
- La copie de nuit est le **retour lointain** : 30 jours, puis une par mois
  pendant un an.
- **Un essai de restauration par mois** prouve que les copies se relisent.
  Une sauvegarde jamais restaurée n'est pas une sauvegarde.

Pourquoi un cron GitHub plutôt qu'ailleurs : un Worker Cloudflare ne peut pas
lancer `pg_dump`, et le lancer depuis l'API mettrait le binaire dans l'image de
prod, prendrait la mémoire du conteneur qui sert les clients et donnerait à
l'API un jeton d'écriture vers les copies. Sur GitHub, le job tourne à part : il
peut planter sans que la production le voie.

## 2. Ce qui rend le geste sans risque

| Risque                                             | Ce qui le tient                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| le job écrit ou efface en production               | un **rôle Postgres en lecture seule**, propre au job ; aucune autre URL ne lui est donnée                                                                                                                                                                             |
| un workflow modifié sur `dev` lit les secrets      | URL et jetons dans un **environnement `backup`** restreint à une branche protégée. ⚠️ **À trancher** (§ 7) : GitHub lance un cron sur la branche par défaut, qui est `dev`, où le push est libre                                                                      |
| le dump fuit (données clients)                     | **chiffré par `age` dans le tuyau** : `pg_dump \| age -r <clé publique>` ; rien en clair n'est écrit, même sur le disque du job                                                                                                                                       |
| la clé de lecture fuit avec le dépôt               | la **clé privée n'est pas dans les secrets du cron** ; elle vit dans le gestionnaire de mots de passe de Hugo, et dans un environnement GitHub à approbation pour l'essai (§ 5)                                                                                       |
| quelqu'un efface les copies                        | un jeton R2 « lecture-écriture » **peut** effacer : ce qui protège, c'est le **bucket lock**, 30 jours sur `daily/` et 400 jours sur `monthly/`. Pendant ce temps, même un jeton administrateur ne peut pas les effacer                                               |
| le dump est vide ou tronqué et personne ne le voit | le job **échoue** sous un seuil de taille (§ 4.3) et à tout code de sortie non nul ; l'échec d'un cron GitHub envoie un e-mail au propriétaire du dépôt                                                                                                               |
| le cron s'arrête sans bruit                        | un **contrôle quotidien de fraîcheur**, sans clé ni URL de base (§ 4.4), échoue quand la dernière copie a plus de 36 h ; l'e-mail d'échec d'un cron GitHub part à celui qui a modifié le cron en dernier, pas forcément à Hugo : la notification est réglée à son nom |
| le dump coûte en opérations facturées              | une lecture complète par nuit, à 3 h ou 4 h (heure de Paris), hors trafic ; mesurer le coût la première semaine (§ 7)                                                                                                                                                 |
| une restauration écrase la production              | l'essai ne connaît **aucune URL de production** ; une restauration réelle se fait **vers une base neuve**, jamais par-dessus (§ 6)                                                                                                                                    |

## 3. Les gestes de Hugo, une fois

Dans cet ordre ; aucun n'est fait par un agent.

1. **Lire la version du serveur** : `SHOW server_version;` sur l'URL directe.
   Le job prendra l'image `postgres:<majeure>` correspondante : un `pg_dump`
   plus ancien que le serveur refuse, un plus récent produit un dump que
   l'ancien `pg_restore` ne relit pas.
2. **Créer le rôle de lecture** sur la base de production :
   ```sql
   CREATE ROLE lfd_backup LOGIN PASSWORD '…';
   GRANT pg_read_all_data TO lfd_backup;
   ```
   ⚠️ **Non vérifié** : que Prisma Postgres laisse son utilisateur créer un rôle
   et accorder `pg_read_all_data`. Si c'est refusé, le repli est
   `GRANT USAGE ON SCHEMA … ; GRANT SELECT ON ALL TABLES IN SCHEMA …` pour
   chaque schéma de `datasource.prisma`, **plus** `ALTER DEFAULT PRIVILEGES`
   et `GRANT SELECT ON ALL SEQUENCES IN SCHEMA …` (`pg_dump` lit l'état des
   séquences), **plus** `ALTER DEFAULT PRIVILEGES FOR ROLE <rôle des
migrations> …` pour les tables et séquences futures. Un **schéma neuf**
   échappe encore au repli : le dump échoue (issue sûre, mais à chaque schéma
   neuf il faut refaire le `GRANT`). **S0 tranche ce point avant que S1
   commence** ; si même le repli est refusé, on l'écrit ici.
3. **Créer le bucket R2** `lfd-db-backups`, **juridiction EU** (comme
   `customers`, [`architecture-stockage-r2.md`](architecture-stockage-r2.md)),
   jamais servi par un domaine. Y poser :
   - une règle de **verrou** de 30 jours sur `daily/` ;
   - une règle de **verrou** de 400 jours sur `monthly/` ;
   - une règle de **cycle de vie** : `daily/` supprimé à 32 jours,
     `monthly/` à 402 jours (la marge couvre le jour de verrou restant ;
     ⚠️ non vérifié dans la doc Cloudflare : un cycle de vie qui croise un
     objet encore verrouillé doit attendre, pas échouer pour de bon).

   🔴 **Irréversible** : un verrou ne se raccourcit pas sur les objets déjà
   écrits. Une copie fautive (en clair si le tuyau change, ou une donnée
   qu'un client demande d'effacer) reste jusqu'à échéance. C'est le prix du
   verrou, et il est assumé.

4. **Créer un jeton R2** « Object Read & Write » limité à ce seul bucket.
5. **Générer la paire `age`** (`age-keygen`) sur son poste. La clé privée va
   dans le gestionnaire de mots de passe ; **jamais** dans le dépôt.
6. **Poser dans GitHub** (interface, aucune valeur en ligne de commande) :

   | Nom                            | Genre                                          | Contenu                            |
   | ------------------------------ | ---------------------------------------------- | ---------------------------------- |
   | `DATABASE_LFD_PROD_BACKUP_URL` | secret de l'environnement `backup`             | URL **directe** avec `lfd_backup`  |
   | `R2_BACKUP_ACCESS_KEY_ID`      | secret de l'environnement `backup`             | jeton du § 4                       |
   | `R2_BACKUP_SECRET_ACCESS_KEY`  | secret de l'environnement `backup`             | jeton du § 4                       |
   | `R2_BACKUP_ENDPOINT`           | variable                                       | endpoint **EU** du compte          |
   | `BACKUP_AGE_RECIPIENT`         | variable                                       | clé **publique** `age1…`           |
   | `BACKUP_AGE_IDENTITY`          | secret de l'**environnement** `backup-restore` | clé privée, pour l'essai seulement |

   L'environnement `backup` ne demande pas d'approbation (le cron tourne seul). L'environnement `backup-restore`
   exige l'approbation de Hugo à chaque run. Les
   jetons R2 de lecture de l'essai et du contrôle de fraîcheur sont les mêmes
   que ceux du cron, dans leur propre environnement.
   L'inventaire [`secrets-et-variables.md`](secrets-et-variables.md) gagne ces
   six lignes dans le même commit que le workflow.

## 4. Le cron — `.github/workflows/ops_db_backup.yml`

### 4.1 Quand

`schedule: cron: "0 2 * * *"` (UTC, soit 3 h ou 4 h à Paris) et
`workflow_dispatch` pour une copie à la main, celle que le runbook demande
**avant** une opération irréversible.

Le job **et** `deploy_lfd_api.yml` partagent un groupe `concurrency`
(`prod-database`) : un `pg_dump` tient un verrou de lecture sur chaque table
pendant toute sa durée, et une migration lancée pendant ce temps attendrait
sur son `ALTER`. Le premier arrivé passe, l'autre attend. Le dump porte
aussi `--lock-wait-timeout=60s` : il échoue plutôt que d'attendre derrière
un verrou tenu. GitHub peut décaler un cron de quelques minutes, et
désactive les crons d'un dépôt resté 60 jours sans activité : ici le dépôt bouge
tous les jours, et l'essai mensuel (§ 5) verrait l'arrêt.

### 4.2 Ce qu'il fait

```bash
set -euo pipefail
stamp=$(date -u +%Y-%m-%dT%H%MZ)
# URL passée par l'environnement, jamais en argument (visible dans `ps`)
docker run --rm -e PGCONNECT_TIMEOUT=30 -e DATABASE_URL \
  postgres:<majeure>@sha256:<digest> \
  sh -c 'pg_dump --format=custom --no-owner --no-privileges \
           --lock-wait-timeout=60s "$DATABASE_URL"' \
  | age -r "$BACKUP_AGE_RECIPIENT" > "lfd-${stamp}.dump.age"
```

- `DATABASE_URL` reçoit `DATABASE_LFD_PROD_BACKUP_URL`. L'image est épinglée
  par digest. `age` s'installe depuis sa release GitHub, à version fixée,
  somme de contrôle vérifiée (il n'est pas sur `ubuntu-latest`).
- `--format=custom` : compressé, restaurable table par table.
- **Toute la base**, tous les schémas : on ne liste rien, une liste recopiée
  oublierait le prochain schéma.
- `pipefail` : un `pg_dump` qui échoue au milieu fait échouer le job, au lieu
  de laisser `age` chiffrer un dump tronqué.
- Envoi par `aws s3 cp` (API S3 de R2) sous `daily/<stamp>.dump.age` ; le
  1er du mois, une seconde copie sous `monthly/`.
- Un fichier `<stamp>.sha256` accompagne chaque dump.

### 4.3 Quand il échoue

- un code de sortie non nul, partout (`set -euo pipefail`) ;
- un fichier chiffré **sous 1 Mo** — seuil à régler après la première copie
  réelle, une base en activité ne pèse pas moins ;
- un fichier **plus petit de moitié** que la copie de la veille, lue dans le
  bucket : une base en activité ne perd pas la moitié de ses données en une
  nuit, un dump tronqué si. Le premier run, sans veille, ne fait que le
  contrôle du seuil fixe.

Le résumé du job (`$GITHUB_STEP_SUMMARY`) donne la taille, la durée et le nom
de l'objet. Il ne contient aucune donnée.

### 4.4 Le contrôle de fraîcheur

Un second job quotidien, à 10 h UTC, sans URL de base ni clé `age` : il liste
`daily/` et échoue si la dernière copie a plus de 36 h. Il voit en un jour un
cron arrêté, là où l'essai mensuel le verrait en un mois.

## 5. L'essai mensuel — `.github/workflows/ops_db_restore_check.yml`

`schedule` le 1er du mois, et `workflow_dispatch`. Il tourne dans
l'environnement `backup-restore` : **Hugo approuve chaque run**, puisque c'est
le seul job qui détient la clé privée.

1. Lit le dernier objet de `daily/` ; échoue s'il a **plus de 48 h**.
2. Vérifie le `sha256`.
3. Déchiffre dans le tuyau et restaure dans un service
   `postgres:<majeure>` **local au job** (`services:` de GitHub Actions) ; aucune
   URL de production n'est connue de ce workflow.
4. Contrôle : la restauration se termine sans erreur ; chaque schéma de
   `datasource.prisma` existe ; le nombre de lignes de `_prisma_migrations`
   avec `finished_at IS NOT NULL AND rolled_back_at IS NULL` est **égal** au
   nombre de dossiers de `prisma/migrations/` sur **`main`** (le job fait un
   checkout de `main`, pas de `dev`, qui est en avance ; un déploiement entre
   le dump et l'essai fait rougir, et on relance) ; quelques comptes non nuls
   (`companies`, commandes).
5. Le résumé publie **des nombres seulement** : lignes par table, durée.

## 6. Restaurer pour de vrai — la section qui ira au runbook

À écrire dans [`runbook.md`](runbook.md) quand le cron est bâti ; la règle :

- **On ne restaure jamais par-dessus la production.** On crée une base Prisma
  neuve, on y restaure, on vérifie, puis on bascule **les trois** URL lues par
  le déploiement : `DATABASE_LFD_PROD_URL`, `DATABASE_LFD_PROD_DIRECT_URL` et
  `DATABASE_LFD_LISTEN_URL` (l'écoute des estampilles resterait sinon sur
  l'ancienne base). Une image neuve est nécessaire pour que le conteneur les
  lise (cf. runbook). On recrée ensuite le rôle `lfd_backup` sur la base neuve
  et on change `DATABASE_LFD_PROD_BACKUP_URL`.
- Pour **récupérer quelques lignes** perdues (le cas le plus probable), on
  restaure en local dans un **conteneur jetable dédié** (jamais
  `lfd-dev-postgres`, que les e2e tronquent et partagent), on lit, on
  **détruit le conteneur et son volume**, et on réécrit les lignes **par le geste métier**, pas par un
  `INSERT` en production.
- Choisir la source : moins de 3 jours → la sauvegarde Prisma, plus fine ; au
  delà → la copie de nuit.

## 7. Ce qui reste à mesurer ou à décider

- **Le coût** : une lecture complète par nuit sur une base facturée à
  l'opération. Relever le compteur Prisma la veille et le lendemain de la
  première copie ; si c'est cher, passer à une copie tous les deux jours plutôt
  que de renoncer.
- **La durée** du dump sur l'URL directe : sous 10 minutes attendu, à mesurer.
- **Le registre RGPD** : un lieu de stockage de plus pour des données
  personnelles (bucket EU, chiffré, 400 jours au plus). Une ligne à ajouter.
- **Un retrait de données** (droit à l'effacement) ne touche pas les copies
  passées : verrouillées, elles ne peuvent **pas** être effacées avant
  échéance (jusqu'à 400 jours pour `monthly/`). À dire dans le registre.
- **À trancher avant S1 — quelle branche détient les secrets.** GitHub lance
  un cron sur la branche par défaut, `dev` d'après git (à lire dans les
  réglages GitHub). Restreindre l'environnement `backup` à `main` empêcherait
  le cron de le lire. Deux voies : (a) restreindre à `dev` et accepter qu'un
  workflow poussé sur `dev` puisse lire une URL **en lecture seule** et un
  jeton qui n'efface rien de verrouillé ; (b) faire de `main` la branche par
  défaut. Recommandé : (a), le rôle et le verrou bornent ce qu'une fuite
  permettrait.

## 8. Les lots

| Lot | Contenu                                                                             | Par qui                   |
| --- | ----------------------------------------------------------------------------------- | ------------------------- |
| S0  | gestes du § 3                                                                       | Hugo                      |
| S1  | le workflow de sauvegarde (§ 4), inventaire des secrets, premier run à la main      | agent, puis Hugo lance    |
| S2  | le workflow d'essai (§ 5), premier essai approuvé                                   | agent, puis Hugo approuve |
| S3  | section « Restaurer » du runbook, ligne du registre, ce plan devient une doc d'état | agent                     |
