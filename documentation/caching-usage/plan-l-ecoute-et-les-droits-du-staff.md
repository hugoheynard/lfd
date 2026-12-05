# Plan — l'écoute des estampilles, puis les droits du staff

> **État : 📐 plan, écrit le 2026-12-05**, sur l'ordre décidé par Hugo le même
> jour : d'abord l'invalidation poussée (lot P6 de
> [`plan-l-estampille-generique.md`](plan-l-estampille-generique.md), § 12),
> puis les droits du staff et l'index des auteurs sous un sujet `staff`. Rien
> n'est bâti. Contredit par `vitruve` avant le bâti (§ 8).

> 🟦 **Bâti et en production le 2026-12-05** (`9a523e7`, après une heure de
> panne au premier déploiement : `pg` en dépendance de développement). Le
> suivi de ce qui reste vit dans
> [`les-lecteurs-du-staff.md`](les-lecteurs-du-staff.md).

## En bref

**Aujourd'hui**, à chaque requête du back-office, l'API vérifie les droits de
la personne en lisant trois tables (fiche, rôle, dérogations), et garde le
résultat 30 s. Avec la porte des versions interrogée toutes les 15 s par
chaque onglet, une personne connectée coûte ~6 lectures par minute, toute la
journée : l'essentiel des ~14 % de requêtes `staff_*` mesurées le 2026-12-05.
Et un droit retiré reste valable jusqu'à 30 s.

**Après**, en deux temps :

1. **L'écoute (P6)** : une connexion directe à Postgres reçoit chaque nouvelle
   estampille (`NOTIFY`). Tant que l'écoute est saine, l'API ne relit plus
   l'estampille d'un sujet « poussé » : **zéro lecture** quand rien ne change.
2. **Le sujet `staff`** : la fiche, le rôle, les dérogations et la table des
   `sub` passent sous une même estampille, en régime **poussé**. Les droits ne
   se relisent que quand l'un d'eux change ; un droit retiré l'est en quelques
   millisecondes (≈ 10 s au pire, écoute coupée) au lieu de 30 s. L'index des
   auteurs (« fait par … », 60 s aujourd'hui) passe sous le même sujet.

```mermaid
flowchart LR
  W[Écriture staff_users / rôle / dérogation] -- déclencheur --> S[(cache_stamps : staff +1)]
  S -- NOTIFY à la validation --> L[API : écoute directe]
  L --> K[estampille staff connue en mémoire]
  R[Requête du back-office] --> D{droits de la personne}
  D -- même estampille --> M[(droits gardés : 0 lecture)]
  D -- estampille changée --> B[relecture des 3 tables]
```

## 1. Ce qui existe (ouvert le 2026-12-05)

- **La primitive** est bâtie et en `dev` : `cache_stamps`,
  `attach_cache_stamp`, `bump_cache_stamp` (qui émet déjà `pg_notify`), la
  brique `StampedCache` (`platform/cache/`), la porte `cache-stamps`. Le port
  `StampFeed` est déclaré, **sans adaptateur**.
- **La résolution d'accès** : `PrismaStaffAccessResolver`
  (`staff/permissions/prisma-staff-access.resolver.ts`) — une `Map` par `sub`,
  `CACHE_TTL_MS = 30_000`, vidée par `forgetAll()` aux huit gestes d'écriture
  du staff (`StaffCaches`). Elle cherche la fiche **par `sub`** (le cas de
  toutes les requêtes), puis **par e-mail** au premier contact ; et elle
  **écrit** à l'entrée (`recordEntry` : liaison du `sub`, activation).
- **L'index des auteurs** : `StaffAuthorIndex`
  (`staff/directory/infrastructure/staff-author-index.ts`) — toutes les fiches
  et tous les `sub` (`staff_subject_aliases`), 60 s.
- **La base** : l'API passe par le pooler (`pooled.db.prisma.io`,
  `prisma.service.ts`), qui ne relaie pas `LISTEN`. La console Prisma propose
  la même base en connexion directe (vérifié le 2026-12-05).
- **`staff_users`** : `nav_prefs` (préférences d'affichage) y est écrit au fil
  des clics ; `updated_at` suit chaque écriture.

## 2. P6 — l'écoute

### 2.1 La connexion

- **L'adresse d'écoute vient d'un secret, `DATABASE_LFD_LISTEN_URL`, et de
  lui seul** (décidé par Hugo le 2026-12-05 : une adresse explicite, qu'un
  changement d'hébergeur ne demande que de mettre à jour ; aucune déduction).
  Chez Prisma Postgres, c'est la chaîne « connection pooling » coupée de la
  console (base `LFD_PROD`, _Connect_) : mêmes identifiants que
  `DATABASE_LFD_URL`, serveur `db.prisma.io` au lieu de `pooled.db.prisma.io`
  (vérifié le 2026-12-05). Elle passe par `AppConfig` (même contrôle que
  `postgresUrl`), `RUNTIME_KEYS` de `container/worker.ts` et la boucle de
  `deploy_lfd_api.yml`. CLAUDE.md § 1 la nomme.
- **Son absence se sait mécaniquement**, à deux endroits :
  - **avant de déployer** : le workflow de l'API échoue, avant tout
    déploiement, si le secret est vide, en le nommant. L'API, elle, ne refuse
    pas de démarrer sans lui : un oubli ne doit jamais faire tomber la
    production (la règle du dépôt : un oubli qui empêcherait le démarrage se
    tient par un contrôle en amont) ;
  - **en production** : l'état de l'écoute (saine, douteuse, éteinte) est à
    la Santé, et une ligne d'alerte le dit au démarrage.
- **Absente** (en local sans la variable, par exemple) : pas d'écoute ; tout
  sujet poussé relit par requête — juste, mais plus coûteux. En local et en
  e2e, la variable vaut l'adresse du Postgres de dev.
- **Le démarrage ne dépend jamais de l'écoute.** Si la connexion directe
  échoue (serveur injoignable depuis le container, refus), l'écoute reste
  « douteuse », tout sujet poussé retombe en relecture par requête, et la
  production le **dit** : une ligne d'alerte, et la Santé l'affiche.
  ⚠️ Que le container Cloudflare joigne `db.prisma.io:5432` n'est pas
  vérifié ; la Santé le montrera au premier déploiement, sans risque.
- **Au réveil du container** (`sleepAfter = "1h"`), l'écoute démarre
  douteuse : les premières requêtes relisent, c'est attendu.
- **Une seule connexion** `pg.Client` par instance, hors du pool Prisma, sur
  le canal `cache_stamps`. Le paquet `pg` (déjà dépendance de l'API) entre au
  classement `network` de `lint/dependency-network-class.json`, et les appels
  de `PgStampFeed` (connexion, `LISTEN`, battement, relecture) portent la
  garde `assertOutsideTransaction` : ils ne tournent jamais dans une
  transaction, la garde le dit.
- **Une porte armée avant** : ce lot crée le premier `new Client` de `src/`.
  La porte qu'annonce le plan générique (§ 14) — aucun client de base hors de
  `platform/database/` et de l'adaptateur `PgStampFeed` — s'écrit **dans ce
  lot**, avant le client lui-même.

### 2.2 L'état de l'écoute

- **L'ordre de la (re)connexion** : `LISTEN` **d'abord**, puis relecture de
  toutes les estampilles (une requête), puis seulement l'état « saine ». Dans
  l'autre ordre, une notification émise entre la relecture et le `LISTEN`
  serait perdue, et le battement resterait vert sur une valeur périmée.
  Éprouvé par un test (`vitruve`, 2026-12-05).
- **Saine** : connectée, et un battement réussi il y a moins de 10 s. Le
  battement est un `SELECT 1` avec délai de 2 s **sur la connexion d'écoute**
  (une connexion à moitié ouverte ne lève aucune erreur ; un `NOTIFY` à soi-même
  ne prouverait rien). Coût : ~260 000 opérations par mois, 2,6 % du forfait.
- **Douteuse** : battement manqué, erreur, fermeture. Reconnexion avec délai
  croissant (1 s → 30 s). À la reconnexion, **relire toutes les estampilles**
  (une requête) avant de refaire confiance.
- L'état s'affiche sur la Santé (onglet Cache) : saine/douteuse, depuis quand,
  nombre de reconnexions.

### 2.3 Les estampilles poussées

- Chaque notification `sujet:valeur` met à jour l'estampille connue du sujet,
  **seulement si elle monte** — comparée en `BigInt`, jamais en chaîne
  (`"9" > "10"` en chaîne ferait cesser de monter, donc ne plus voir une
  révocation).
- Un sujet est déclaré `regime: "pushed"` ou `"per-request"` au registre.
  `pushed` : la brique prend l'estampille connue **si l'écoute est saine**,
  sinon elle relit par requête (le filet). `per-request` : comme aujourd'hui.
- **Sa propre écriture, d'une requête à l'autre** (§ 12, point 3 du plan
  générique). Le signal ne sait pas quelle table a été écrite. Donc, après
  une écriture dans une requête, la **première** lecture d'un sujet `pushed`
  relit son estampille en base (une requête), et :
  - si l'estampille connue de l'instance est **déjà ≥** la valeur relue —
    le cas d'une écriture sans rapport avec ce sujet, presque toujours —,
    rien d'autre ; aucune marque ne reste ;
  - sinon (le sujet a vraiment été écrit, et la notification n'est pas encore
    arrivée), l'instance retient un **minimum exigé** pour le sujet
    (`Map<sujet, bigint>`, état de l'instance, sans verrou : Node n'a qu'un
    fil) ; tant que l'estampille connue est inférieure, toute requête relit
    l'estampille en base. La marque tombe dès que la notification arrive, ou
    dès qu'une relecture la montre atteinte.
    Une écriture étrangère au sujet ne laisse donc **aucune** marque durable
    (`vitruve`, 2026-12-05, bloquant : la première version le promettait sans
    mécanisme, et une instance qui écrit un peu serait restée en relecture).

## 3. Le sujet `staff`

### 3.1 Les tables et les colonnes

Un sujet couvre plusieurs tables ; une table n'a qu'un sujet (règle du
lot P1). Une seule migration attache :

| Table                        | Colonnes suivies                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `staff_users`                | `id`, `first_name`, `last_name`, `email`, `job_title`, `role`, `role_key`, `status`, `auth0_id`, `invited_at` — **pas** `nav_prefs`, `phone`, `created_at`, `updated_at` |
| `staff_role_definitions`     | toutes                                                                                                                                                                   |
| `staff_permission_overrides` | toutes                                                                                                                                                                   |
| `staff_subject_aliases`      | toutes                                                                                                                                                                   |

Régime : **`pushed`** (la règle « aucun sujet ne recule » : aujourd'hui 30 s et
6 lectures par minute ; poussé, quelques millisecondes et 0 lecture).

### 3.2 La résolution d'accès

- Ce qui se garde : **la fiche lue par `sub`**, avec son rôle et ses
  dérogations — la lecture, pas la décision. Clé : le `sub`. Audience :
  `staff`. Un `sub` introuvable **ne se garde pas** : le premier contact passe
  par la recherche par e-mail et la liaison, qui fait monter l'estampille.
- Ce qui ne se garde pas : la recherche **par e-mail** (premier contact) ; la
  décision (statut, invitation vivante, secours) qui se rejoue à chaque
  requête sur la fiche gardée ; l'écriture d'entrée (`recordEntry`), qui fait
  monter l'estampille et vide donc la fiche gardée.
- La `Map` à 30 s disparaît ; `StaffCaches.forgetAll()` n'a plus besoin de
  vider la résolution (l'estampille le fait, sur toutes les instances), mais
  reste pour les tests tant que la brique a son `forgetAll()`.

### 3.3 L'index des auteurs

- Il garde toutes les fiches et tous les `sub` : une seule entrée « l'index »
  sous le sujet `staff`. Les 60 s disparaissent ; la relecture sur un `sub`
  inconnu (première apparition) reste — une fiche liée à l'instant fait déjà
  monter l'estampille.

## 4. Ce que ça rapporte, et ce que ça coûte

- **Lectures** : environ 6 par minute et par personne connectée en moins,
  plus les relectures de l'index des auteurs. Ordre de grandeur : 10 à 14 %
  des requêtes SQL mesurées le 2026-12-05. À confirmer dans Sentry.
- **Sécurité** : un droit retiré en millisecondes au lieu de 30 s ; ≈ 10 s au
  pire si l'écoute est coupée (le filet de relecture prend alors le relais).
- **Coût** : le battement (2,6 % du forfait), une connexion de plus, et une
  dépendance à `pg` (déjà là, par l'adaptateur de Prisma).

## 5. L'ordre de déploiement

1. P6 et le sujet `staff` partent ensemble sur `dev`.
2. **Hugo pose le secret** `DATABASE_LFD_LISTEN_URL` (la chaîne « pooling
   off » de la console Prisma : `gh secret set DATABASE_LFD_LISTEN_URL`). Sans
   lui, le workflow de déploiement de l'API refuse de partir.
   Après le déploiement, la Santé doit montrer l'écoute **saine** ; si elle
   reste douteuse (serveur direct injoignable depuis le container), le staff
   tourne en relecture par requête — sûr, mais plus de lectures — et on
   corrige avant d'en attendre le gain.
3. Après déploiement : la Santé montre l'écoute saine ; Sentry montre la
   baisse des `staff_*`.

## 6. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1  | L'adresse d'écoute : le secret `DATABASE_LFD_LISTEN_URL` (AppConfig, `RUNTIME_KEYS`, workflow et son contrôle avant déploiement, test `runtime-keys`, CLAUDE.md § 1), sans déduction ; état « éteinte » s'il manque.                                                           |
| E2  | L'adaptateur `PgStampFeed` (connexion, `LISTEN`, battement, reconnexion, relecture à la reconnexion), le régime `pushed` dans la brique, l'état sur la Santé. Tests : coupure, connexion à moitié ouverte, notification en retard, sa propre écriture d'une requête à l'autre. |
| E3  | Le sujet `staff` : migration d'attache (quatre tables), registre, résolution d'accès et index des auteurs par `StampedCache`. e2e : un rôle modifié est vu à la requête suivante ; `nav_prefs` n'invalide rien ; la première entrée (liaison) fonctionne.                      |

## 7. Ce qui reste ouvert

- Le temps de délivrance d'une notification à travers Prisma Postgres n'est
  pas mesuré.
- **La visibilité de la donnée à réception** : la notification arrive par la
  connexion directe, la relecture part par le pooler. Postgres ne délivre un
  `NOTIFY` qu'après la validation, et le pooler mène à la même base primaire :
  une relecture lancée après réception voit la donnée validée. L'e2e de E2 le
  prouve avec deux connexions distinctes ; il ne peut pas reproduire le pooler
  de Prisma, ni un réplica en retard (il n'y en a pas aujourd'hui).
- **CLAUDE.md § 1** nomme désormais `DATABASE_LFD_LISTEN_URL` à côté de
  `DATABASE_LFD_URL` (décidé par Hugo le 2026-12-05).
- Une coupure d'écoute en production ne s'est jamais produite : le filet n'est
  éprouvé qu'en test.

## 8. La contradiction (`vitruve`, 2026-12-05)

Aucun chemin de fiche suspendue, rôle archivé, dérogation retirée ou
invitation expirée servie au-delà de la fenêtre : la décision rejouée relit
le statut et l'heure (`invitationLives`). Deux bloquants — la marque « à
relire » sans mécanisme pour tomber, la porte réseau qui rougirait à l'import
de `pg` — et six sérieux — ordre de la reconnexion, comparaison en chaîne,
visibilité à travers le pooler, porte des clients de base absente, ordre de
déploiement à trancher, règle de CLAUDE.md à défaire. Tous intégrés
ci-dessus ; la dernière est tranchée par Hugo (le secret seul, vérifié par le workflow de déploiement).
