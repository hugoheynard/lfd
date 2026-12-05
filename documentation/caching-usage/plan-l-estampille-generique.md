# Plan — l'estampille générique : un seul geste pour cacher un sujet

> **État : 📐 plan, écrit le 2026-12-05**, à la demande de Hugo (« comment
> mécaniser un peu la pratique pour avoir tout de suite des bonnes logiques de
> cache sur les nouveaux sujets ? »). Rien n'est bâti. Premier utilisateur :
> [`plan-la-societe-en-memoire.md`](plan-la-societe-en-memoire.md). Contredit
> par `vitruve` le 2026-12-05 : deux bloquants et cinq sérieux, intégrés
> ci-dessous (§ 11).

## En bref

Aujourd'hui, chaque cache du dépôt est fait à la main : sa table de numéros,
sa fonction de déclencheur, sa mémoire, sa durée de vie, ses pièges. Le plan
remplace ça par **deux pièces réutilisables et une porte** :

1. **En base, une estampille par sujet.** Une table unique
   `public.cache_stamps` porte un compteur par sujet (« companies »,
   « staff-access »…). Une seule fonction de déclencheur le fait monter. Mettre
   une table sous un sujet, c'est **une ligne de migration** :
   `SELECT attach_cache_stamp('companies', 'public', 'companies');`.
2. **Dans l'API, une brique `StampedCache`.** On lui donne un sujet et une
   fonction de chargement ; elle garde les réponses rangées sous l'estampille
   et règle une fois pour toutes l'ordre des lectures, les transactions, les
   tests et la mesure.
3. **Une porte** qui vérifie que chaque table lue par un cache est bien sous
   son sujet, et qui compte les caches faits main restants.

Puis deux étages qu'on trouve dans les grosses plateformes, ajoutés à la
demande de Hugo (2026-12-05), et un découplage :

4. **L'invalidation poussée** (§ 12) : la base **annonce** chaque nouvelle
   estampille (`NOTIFY`), l'API l'écoute et ne relit plus rien à chaque
   requête. La relecture par requête reste le filet quand l'écoute est coupée.
5. **La protection contre la ruée** (§ 13) : quand une réponse gardée
   devient périmée, une seule recharge part, et les autres l'attendent — dans
   une instance, puis entre instances le jour d'un magasin partagé.
6. **Aucune dépendance à Prisma dans le cœur** (§ 14) : la primitive ne
   connaît que Postgres (déclencheurs, `NOTIFY`) et quatre ports ; Prisma, le
   pilote `pg` et `lru-cache` (le magasin, écrit par nous) sont des
   adaptateurs.

```mermaid
flowchart LR
  W[Écriture sur une table] -- déclencheur --> S[(cache_stamps : sujet +1)]
  R[Requête] -- 1 lecture par requête --> S
  R --> C{StampedCache}
  C -- même estampille --> M[(réponse gardée)]
  C -- estampille changée --> L[chargement en base]
  L --> M
```

Un nouveau sujet de cache se résume alors à **répondre à deux questions** —
quelles tables le rendent faux, à qui on a le droit de le servir — et à les
écrire. Le reste est déjà juste.

**Redis ?** La primitive ne choisit pas où la réponse est gardée. L'estampille
vit en base (seul endroit qui voit toutes les écritures) ; la réponse vit
derrière un port (§ 6) : la mémoire de l'instance aujourd'hui, Redis ou un
objet Cloudflare le jour où plusieurs instances le demanderont, sans toucher
aux caches déclarés.

## Ce qu'on utilise

| Besoin                                                  | Outil                                                                                                                              | Pourquoi lui                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Savoir qu'un sujet a changé, quelle que soit l'écriture | **Postgres** : une table `cache_stamps`, des déclencheurs SQL                                                                      | seul endroit qui voit toutes les écritures (code, SQL à la main, migrations) ; aucune librairie ne le fait à notre place                                                                                                                                                                   |
| Prévenir les instances d'un changement (P6)             | **Postgres `LISTEN` / `NOTIFY`**, par le pilote **`pg`**, sur une connexion directe                                                | natif, délivré à la validation seulement ; `pg-listen` n'a plus bougé depuis 2022, une petite boucle sur `pg` suffit                                                                                                                                                                       |
| Garder les réponses, éviter la ruée dans une instance   | **`lru-cache`** `11.5.3` (épinglé), et un magasin **écrit par nous** : une table des recharges en vol (une seule recharge par clé) | décidé par Hugo le 2026-12-05 : tout coder nous-mêmes sur `lru-cache` plutôt que dépendre de BentoCache, maintenu par une seule personne (~195 000 téléchargements par semaine) ; aujourd'hui une instance, la partie difficile (Redis, verrou distribué, bus) n'est pas encore nécessaire |
| Savoir qu'une requête vient d'écrire                    | l'extension **Prisma** `$allOperations` (déjà là : `counted-prisma.ts`)                                                            | elle voit chaque opération, SQL brut compris ; cantonnée à un adaptateur du port `WriteSignal`                                                                                                                                                                                             |
| Lire les estampilles                                    | le pool existant (adaptateur `pg` de Prisma)                                                                                       | pas de second pool qui prendrait sur le quota de connexions                                                                                                                                                                                                                                |
| Mesurer le gain                                         | **Sentry** (traces et requêtes par route) et l'onglet Cache de la Santé                                                            | déjà en production ; c'est lui qui a montré `companies` et `staff_*`                                                                                                                                                                                                                       |
| Vérifier que tout s'accorde                             | une porte du dépôt, `cache-stamps`                                                                                                 | sur le modèle de `lint:context-version-columns`                                                                                                                                                                                                                                            |

**Ce qu'on écrit nous-mêmes** : la migration (table, fonction, attache), la
brique `StampedCache` avec ses règles de justesse (§ 2), les quatre ports et
leurs adaptateurs — dont le magasin sur `lru-cache`, avec sa recharge
partagée —, la porte.

**Ce qu'on n'utilise pas, et pourquoi** : **BentoCache** (envisagé le
2026-12-05, écarté par Hugo le même jour : une dépendance à un seul
mainteneur pour une partie qu'on n'utilise pas encore) ; Redis aujourd'hui
(une seule instance ; le port `StampedStore` permettra d'écrire son
adaptateur le jour venu) ; une capture de changements type Debezium (trop
lourde pour notre taille, les déclencheurs suffisent).

## 1. Ce qui existe (ouvert le 2026-12-05)

**Trois familles, faites à la main sujet par sujet.**

| Famille                     | Exemples                                                                                                                               | Ce qui pèche                                                                                                                                                             |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Journaux de changements** | `company_change`, `order_change`, `pim_change`, `catalog_admin_change`, `day_change` (`public`, `production`, `delivery`, `packing`)   | une dizaine de fonctions `record_*` écrites une à une ; numéro = `max(id)` + `count` ; purgés, donc le numéro peut revenir à une valeur déjà vue (`vitruve`, 2026-12-05) |
| **Estampilles**             | `principal_stamp`, `context_versions` (catalogue), `catalog_versions`, bumps `operations` et `order_cutoffs`                           | saines (compteur qui ne fait que monter), mais une table, une fonction et une liste de colonnes par usage                                                                |
| **Mémoires de l'API**       | `CachedPrincipalResolver`, l'instantané du catalogue, `PrismaStaffAccessResolver` (30 s), `StaffAuthorIndex` (60 s), matériaux de prix | chacune refait l'ordre des lectures, la péremption, l'oubli ; deux tiennent sur une durée de vie au lieu d'une estampille                                                |

Les briques sur lesquelles le plan s'appuie, toutes existantes :

- `isInsideTransaction()`, `currentTransaction()` et `deferUntilCommit()`
  (`apps/lfd-api/src/platform/database/transaction.store.ts`) ;
- le contexte de requête en `AsyncLocalStorage`
  (`platform/context/request-context.store.ts`) ;
- `CacheOutcomeRecorder` (`platform/metrics/cache-outcome-recorder.ts`), qui
  compte déjà les issues des caches pour l'onglet Cache de la Santé ;
- la porte `lint:context-version-columns`
  (`dev-toolbox/gates/context-version-columns.mjs`), qui vérifie déjà, pour
  le catalogue, que chaque colonne lue est couverte par un déclencheur — le
  modèle de la porte du § 7.

## 2. Les règles que la primitive porte une fois pour toutes

Ce sont les pièges retrouvés à chaque cache, et les quatre que `vitruve` a
relevés sur le plan de la société :

1. **Un compteur ne redescend jamais.** Pas de purge, pas de `count`. Il ne
   revient donc jamais à une valeur déjà vue.
2. **L'estampille d'abord, la donnée ensuite**, rangée sous l'estampille lue
   **avant** le chargement. Dans l'autre ordre, une donnée d'avant une écriture
   se rangerait sous le numéro d'après.
3. **Une lecture d'estampille par requête et par sujet**, gardée le temps de la
   requête — et **oubliée dès qu'une écriture passe** dans cette requête :
   une requête voit sa propre écriture. Ce n'est pas l'écrivain qui oublie
   (il l'oublierait) : c'est l'extension Prisma `$allOperations`
   (`platform/database/counted-prisma.ts`), qui voit déjà **chaque**
   opération, SQL brut compris, pour le compteur de la Santé. Toute
   opération d'écriture (`create`, `update`, `upsert`, `delete`, `*Many`,
   `$executeRaw`) — et, par prudence, tout `$queryRaw`, dont on ne sait pas
   s'il écrit — vide les estampilles de la requête ; la lecture suivante les
   relit. Une écriture dans une transaction les vide aussi : la lecture
   d'après la validation relit, celle d'avant ne sert rien (règle 4).
   3 bis. **Hors requête HTTP** (crons, abonnés durables, `AfterCommit`), il n'y
   a pas de contexte de requête (`currentRequestContext()` rend `null`) : la
   brique **relit l'estampille à chaque appel**, comme
   `CachedPrincipalResolver`. Jamais d'estampille gardée hors requête.
4. **Hors transaction seulement.** L'estampille se lit par le client hors
   transaction ; dans une transaction (`isInsideTransaction()`), la brique ne
   sert rien de la mémoire et charge en base.
5. **`TRUNCATE` aussi fait monter le compteur** (déclencheur sur `TRUNCATE`,
   que les journaux actuels n'ont pas). Mais le harnais e2e tronque
   `cache_stamps` elle-même (`truncateAll`, `test/e2e-harness.ts`), ce qui
   ramène les compteurs à zéro : le registre expose **un seul** `forgetAll()`
   qui vide tous les `StampedCache`, appelé une fois par `ctx.reset()` — et
   non un `forget()` à ajouter au harnais pour chaque cache neuf.
6. **L'audience est déclarée.** Un `StampedCache` dit à qui sa réponse peut
   être servie (`staff`, la société de l'appelant, public) et la clé la porte ;
   un cache sans audience ne se construit pas.

## 3. En base : `cache_stamps`

```sql
CREATE TABLE public.cache_stamps (
  subject text   NOT NULL,
  scope   text   NOT NULL DEFAULT '',   -- '' pour un sujet global, un jour AAAA-MM-JJ sinon
  value   bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (subject, scope)
);
```

- **Une fonction** `public.bump_cache_stamp()` : `FOR EACH STATEMENT`, le
  sujet en argument (`TG_ARGV[0]`), `INSERT … ON CONFLICT DO UPDATE SET value
= value + 1`. Pour un sujet par jour, une variante qui lit le jour dans la
  table de transition — à n'écrire qu'au premier besoin réel.
- **En `BEFORE`, jamais en `AFTER`** : le verrou de la ligne d'estampille est
  pris avant celui des lignes écrites, et l'ordre des validations suit l'ordre
  des numéros. C'est la leçon de `context_versions`
  (`20261106120000_les_versions_par_contexte`) : sans elle, la règle 2 ne
  tient pas.
- **Une liste de colonnes** : `public.attach_cache_stamp(subject, schema,
table, columns text[] DEFAULT NULL)` pose `BEFORE INSERT OR DELETE`,
  `BEFORE TRUNCATE`, et `BEFORE UPDATE OF <colonnes>` (ou de toute colonne
  quand la liste est nulle). C'est la leçon de `principal_stamp`
  (`20261105120000_l_estampille_filtree_par_colonnes`) : sans filtre, une
  date de dernière connexion ou une raison sociale vide la mémoire de tout le
  monde. La liste se prend de la forme gardée par le cache, et la porte
  (§ 7) vérifie qu'elle la couvre.
- **Additive** : une table neuve, deux fonctions, des déclencheurs. Rien ne
  change dans les données existantes. Elle ne remplace aucun journal actuel
  (§ 9).
- **Ce qu'elle coûte à l'écriture** : une mise à jour d'une ligne par
  instruction et par sujet, dans la transaction de l'écrivain. La ligne d'un
  sujet très écrit devient un point de contention — c'est le critère pour ne
  **pas** mettre un sujet sous estampille (§ 8).
- **Les interblocages** : une transaction qui écrit une table du sujet X puis
  une table du sujet Y, pendant qu'une autre fait l'inverse, se bloquent ; la
  base en annule une (`context_versions` le reconnaît déjà, sans mécanisme).
  Une primitive faite pour se multiplier rend le cas probable. Règles :
  **un seul déclencheur par table**, qui monte tous ses sujets dans l'ordre
  alphabétique (l'attache regroupe) ; et deux tables souvent écrites ensemble
  vont sous **le même sujet**. Ce qui reste — deux tables de sujets
  différents écrites dans des ordres différents — est un risque assumé,
  mesuré au lot P1 : le geste annulé échoue en erreur (sa traduction en statut HTTP est à vérifier), jamais en donnée fausse.
- **Ce que rien ne surveille** : `schema-drift` (`prisma migrate diff`) ne
  compare ni fonctions ni déclencheurs. Un déclencheur retiré à la main ne
  serait vu par aucune porte : l'e2e de P1 lit `pg_trigger` et vérifie que
  chaque sujet du registre a ses déclencheurs, posés en `BEFORE`.

## 4. Dans l'API : `StampedCache`

Dans `platform/cache/` (technique pure, aucun métier) :

```ts
const companies = stampedCaches.create({
  subject: "companies", // le sujet de cache_stamps
  audience: "staff-and-owner", // à qui la réponse peut être servie
  capacity: 2_000, // borne de la mémoire (LRU)
  load: (id: string) => reader.companyById(id), // la vraie lecture, en base
});

const company = await companies.get(id);
```

La brique :

- lit l'estampille du sujet une fois par requête (clé dans le contexte de
  requête), l'oublie dès qu'une écriture passe dans la requête (l'extension
  `$allOperations`, règle 3) ; hors requête, la relit à chaque appel ;
- range sous `(sujet, clé, estampille)`, après avoir lu l'estampille ;
- partage une lecture en vol entre appels simultanés de la même clé ;
- ne sert rien dans une transaction ;
- compte ses issues (`hit`, `miss`, `stale`, `in-transaction`) dans
  `CacheOutcomeRecorder`, visibles sur la Santé ;
- un `forgetAll()` du registre pour le harnais des tests (règle 5).

**Le port de stockage** est séparé de la brique (§ 6) ; son adaptateur,
`LruStampedStore`, est **écrit par nous sur `lru-cache`** (décidé par Hugo
le 2026-12-05) : un `LRUCache` borné par `capacity`, et une table des
recharges en vol — les appels simultanés d'une même clé partagent la même
recharge, une recharge qui échoue ne range rien et ne reste pas en vol. Pas
de durée de vie : la clé contient l'estampille.

`lru-cache` ne s'importe que dans `platform/cache/` : la brique ne connaît
que le port, et changer de magasin reste un changement d'adaptateur.

## 5. Le geste pour un nouveau sujet

1. **Écrire la fiche du sujet** (gabarit dans ce dossier) : quelles tables
   le rendent faux, à qui il se sert, combien d'écritures par jour (§ 8).
2. **Une migration** : `SELECT attach_cache_stamp('<sujet>', '<schéma>',
'<table>');` par table.
3. **Déclarer le sujet** dans le registre de la brique (un fichier à créer au lot P2)
   avec ses tables.
4. **Créer le `StampedCache`** dans l'adaptateur du propriétaire, et le
   publier comme lecture nommée (§ 3 de `CLAUDE.md`).

La porte (§ 7) refuse les étapes 2 et 3 désaccordées.

## 6. Redis, ou un autre magasin

Deux choses distinctes, et c'est ce qui rend la primitive indépendante du
magasin :

- **L'estampille reste en base**, toujours. C'est le seul endroit qui voit
  toutes les écritures (SQL brut, migrations comprises) : un compteur tenu
  dans Redis par le code manquerait celles qui ne passent pas par lui.
- **La réponse gardée passe par un port** `StampedStore` : `get(clé)` /
  `set(clé, valeur)`, la clé contenant déjà l'estampille. C'est le modèle de la
  « clé qui porte la version » (Basecamp, Rails) : on n'invalide jamais, une
  écriture fait changer la clé, et l'ancienne meurt par éviction. Une clé
  versionnée se partage donc sans risque entre plusieurs instances.

| Adaptateur                                                       | Quand                                           |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| `LruStampedStore` (en mémoire)                                   | aujourd'hui : une seule instance d'API          |
| un adaptateur Redis à écrire (ou une librairie, à décider alors) | le jour où l'API tourne sur plusieurs instances |

Le jour du passage à Redis, ni les caches déclarés, ni les déclencheurs, ni
la porte ne changent : un adaptateur de plus, branché dans `appBootstrap/`.
Ce qui reste par instance dans tous les cas : l'estampille de la requête, qui
vit le temps d'une requête.

Ce que le partage entre instances suppose, et que le port doit donc porter :

- **une durée de vie** à chaque clé (`set(clé, valeur, ttl)`) : dans Redis,
  une ancienne clé ne disparaît que par éviction ou expiration ;
- **le `BEFORE`** (§ 3) et **la lecture sur le primaire**, jamais sur un
  réplica en retard : une donnée lue sur un réplica pourrait être d'avant
  l'estampille sous laquelle on la range ;
- **`forgetAll()` devient un vidage** des clés du préfixe de l'application,
  réservé aux tests.

## 7. La porte `cache-stamps`

Sur le modèle de `lint:context-version-columns` :

- chaque sujet du registre a, dans les migrations, un
  `attach_cache_stamp` pour chacune de ses tables, et inversement — lu en
  texte dans `migration.sql`, puisque les déclencheurs y sont posés par un
  appel et non par un `CREATE TRIGGER` ; la vérité en base est éprouvée par
  l'e2e `pg_trigger` (§ 3) ;
- la liste de colonnes d'une attache couvre les colonnes que la fonction
  `load` du cache sélectionne ;
- chaque `StampedCache` nomme un sujet du registre et une audience ;
- le fichier qui porte la fonction `load` d'un `StampedCache` ne lit en
  Prisma que des tables de son sujet (lecture statique, comme
  `lint:prisma-model-ownership`) ;
- **les caches faits main** (`new Map()` ou `new LRUCache()` avec une durée de
  vie dans `infrastructure/`, hors de `platform/cache/`) sont une dette
  comptée qui ne peut que décroître.

## 8. Quand ne pas l'employer

- **Une table très écrite** (lignes de commande, journal d'activité) : la
  ligne d'estampille deviendrait un point de contention, et le taux de
  réussite serait nul. Critère de la fiche : écritures par jour du sujet
  comparées à ses lectures.
- **Une liste, une recherche, un agrégat** : la réponse dépend de tout le
  sujet ; possible sous l'estampille du sujet, mais à décider au cas par cas,
  le gain dépendant du taux d'écriture.
- **Ce qui doit être vu dans la seconde par un autre poste sans requête**
  (pousser un changement à l'écran) : c'est le rôle de la porte des versions
  et de son veilleur, pas de cette primitive.

## 9. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | La migration `cache_stamps`, `bump_cache_stamp`, `attach_cache_stamp` (additive). Tests SQL dans un e2e : chaque événement (dont `TRUNCATE`) fait monter le compteur, un rollback non.                                                                                                                                            |
| P2  | `StampedCache`, le port `StampedStore`, l'adaptateur `LruStampedStore` sur `lru-cache` (recharge partagée), le registre. Tests unitaires des six règles du § 2 ; e2e d'une écriture vue à la requête suivante et dans la même requête.                                                                                            |
| P3  | La porte `cache-stamps`, sa dette de départ comptée.                                                                                                                                                                                                                                                                              |
| P4  | Le premier sujet : la société ([`plan-la-societe-en-memoire.md`](plan-la-societe-en-memoire.md)).                                                                                                                                                                                                                                 |
| P5  | Les sujets suivants, chacun sur mesure : les droits du staff (au lieu des 30 s), l'index des auteurs (au lieu des 60 s).                                                                                                                                                                                                          |
| P6  | L'invalidation poussée (§ 12) — la connexion directe existe (vérifié le 2026-12-05) ; régime de chaque sujet par la règle « aucun sujet ne recule » (§ 12, 4 bis). Tests : coupure, connexion à moitié ouverte, relecture de sa propre écriture d'une requête à l'autre, visibilité de la donnée à réception à travers le pooler. |
| P7  | La ruée (§ 13) : l'étage 1 est livré par P2 ; reste la liste des tables sensibles et `staleWhileRevalidate` (périodes de grâce) refusé d'office sur elles.                                                                                                                                                                        |

**L'ordre des sujets** (décidé par Hugo le 2026-12-05) : **d'abord les
sujets qui n'ont aucun cache aujourd'hui** (la société en tête) ; la
migration des caches existants (droits du staff, index des auteurs,
matériaux de prix, principal client, puis catalogue et porte des versions)
vient ensuite, un par un.

**Un sujet par table, au lot P1** : l'attache refuse une table déjà sous un
autre sujet. C'est la forme la plus simple de la règle « un seul déclencheur
par table » (§ 3) : aucune instruction ne verrouille deux estampilles par une
même table. Deux sujets sur une même table, si le besoin vient, demanderont
un déclencheur qui les monte dans l'ordre alphabétique.

Hors de ce plan : faire lire `cache_stamps` à la porte des versions au lieu
de ses journaux purgés. Plausible, mais la porte a ses propres contraintes
(numéros par jour, objet partagé) ; à décider après P4.

## 10. Ce qui reste ouvert

- **Le coût d'écriture** d'une estampille dans la transaction de l'écrivain
  n'est pas mesuré, ni la fréquence des interblocages (P1).
- **Les sujets par jour** (`scope`) : la variante de la fonction n'est pas
  écrite ; elle attend un besoin réel.
- **L'extension et les transactions interactives** : que le client
  transactionnel (`$transaction(async (tx) => …)`, `transactional-prisma.ts`)
  passe bien par l'extension `$allOperations` n'est pas vérifié ; P2 le
  prouve par un test, sinon la règle 3 s'appuie aussi sur la validation.
- **`cache_stamps` n'a pas de propriétaire** au sens de
  `lint:prisma-model-ownership` (aucun bloc ne l'écrit en Prisma) : la porte
  se tait sur elle ; la déclarer à `platform`.

## 11. La contradiction (`vitruve`, 2026-12-05)

- **Bloquant 1 — personne n'oubliait l'estampille à la validation** :
  `deferUntilCommit` est appelé par l'écrivain, et une écriture hors
  transaction n'ouvre aucune file. Intégré : l'oubli passe par l'extension
  `$allOperations` (règle 3), qui voit toute écriture.
- **Bloquant 2 — ni `BEFORE`, ni colonnes** : intégré au § 3.
- **Sérieux** : interblocages entre sujets (§ 3), rien hors requête HTTP
  (règle 3 bis), Redis sans durée de vie ni lecture sur le primaire (§ 6), le
  harnais qui tronque `cache_stamps` (règle 5), déclencheurs invisibles de
  `schema-drift` (§ 3 et § 7). Tous intégrés.
- **Seconde contradiction, sur les §§ 12 à 14** : deux bloquants — une
  estampille poussée reculait la coupure immédiate d'un compte désactivé ;
  la relecture de sa propre écriture n'était pas tenue d'une requête à
  l'autre — et six sérieux (configuration de la seconde URL, battement mal
  défini, gain non chiffré, bail crédité d'une garantie qu'il n'a pas,
  sensible déclaré à la main, porte irréalisable). Intégrés : les sujets
  sensibles se relisent tous ensemble à chaque requête (aucune fenêtre), le sujet écrit est mis en
  relecture pour toute l'instance, P6 devient conditionnel.

## 12. L'invalidation poussée

**Le principe** : au lieu que chaque requête relise l'estampille (une
requête SQL légère, mais une par requête), la base **pousse** chaque nouvelle
valeur aux instances de l'API, qui la tiennent en mémoire.

```mermaid
sequenceDiagram
  participant E as Écrivain
  participant B as Postgres
  participant L as API (écoute)
  participant R as Requête
  E->>B: UPDATE companies (déclencheur : estampille +1, pg_notify)
  E->>B: COMMIT
  B-->>L: NOTIFY cache_stamps companies:42 (à la validation seulement)
  L->>L: estampille connue de companies = 42
  R->>L: société X ?
  L-->>R: sous 42, gardée ou rechargée, sans relire l'estampille
```

**Pourquoi `NOTIFY`** : Postgres ne délivre une notification **qu'à la
validation** de la transaction qui l'émet, et jamais si elle est annulée.
Une instance n'apprend donc une estampille que lorsque la donnée
correspondante est visible. C'est le mécanisme natif de Postgres pour ça,
sans service de plus.

**Les conditions, et ce qui n'est pas vérifié :**

1. **Une connexion directe, hors pooler.** L'API passe par le pooler
   mutualisé de Prisma Postgres (`pooled.db.prisma.io`, `prisma.service.ts`).
   Un pooler en mode transaction ne relaie pas `LISTEN`. Il faut une
   **seconde URL, directe**, pour **une seule** connexion d'écoute par
   instance. ✅ **Vérifié le 2026-12-05 dans la console Prisma** : la base `LFD_PROD`
   (région `eu-west-3`) propose la même chaîne de connexion « pooling off,
   connect directly to the database ». Une connexion d'écoute directe est donc
   possible. Si elle existe, la nouvelle variable passe par
   les trois endroits que la porte `runtime-keys` et le démarrage exigent :
   `AppConfig` (`env-readers.ts`), `RUNTIME_KEYS` de `container/worker.ts`,
   et la boucle de `deploy_lfd_api.yml` — et CLAUDE.md § 1 (« `AppConfig` ne
   lit que `DATABASE_LFD_URL` ») est corrigé dans le même lot.
2. **Le filet quand l'écoute est coupée.** Une notification émise pendant une
   coupure est perdue (Postgres ne les garde pas). L'API tient l'état de son
   écoute :
   - **saine** : connexion ouverte, et un battement réussi il y a moins de
     10 s. Le battement est un `SELECT 1` avec délai court **sur la connexion
     d'écoute elle-même** : il détecte une connexion TCP à moitié ouverte, qui
     ne lèverait aucune erreur. Un `NOTIFY` émis sur cette même connexion ne
     prouverait rien (Postgres le renvoie à sa propre session), et un
     battement par le pooler coûterait environ 8 640 opérations facturées par
     jour à 10 s : écarté. Compté comme une opération, le `SELECT 1` de la
     connexion directe toutes les 10 s pèse ~260 000 opérations par mois,
     2,6 % des 10 millions inclus dans l'offre Pro (relevé le 2026-12-05 :
     767 816 opérations au 5 du mois) ;
   - **douteuse** (battement manqué, reconnexion en cours) : la brique
     **revient d'elle-même à la relecture par requête** (règle 3), et relit
     toutes les estampilles à la reconnexion avant de refaire confiance.
     Jamais d'estampille poussée crue sans preuve récente que l'écoute vit.
3. **Sa propre écriture, d'une requête à l'autre** : CLAUDE.md § 4 fait
   relire le client par une **autre** requête après une commande, qui peut
   arriver avant que la notification soit traitée. Le signal d'écriture
   (§ 14) ne marque donc pas seulement la requête : il met le sujet **en
   relecture pour toute l'instance**. Tant que le sujet est marqué, chaque
   requête relit l'estampille en base (règle 3) ; la marque ne tombe qu'à
   l'arrivée d'une notification dont la valeur est **au moins** celle relue
   après l'écriture. Entre deux requêtes de la même instance, la relecture
   de sa propre écriture est donc garantie, pas espérée.
4. **Les écritures des autres** (autre instance, script, migration) sont vues
   à l'arrivée de la notification. Ce délai n'a **pas de borne** garantie
   (quelques millisecondes en marche normale, jusqu'à la détection d'une
   coupure sinon). D'où la règle suivante.
   4 bis. **Aucun sujet ne recule** (Hugo, 2026-12-05 : « essaye de trouver
   mieux » que d'accepter 10 s ; « juste si je suis obligé, je peux faire ce
   choix »). Chaque sujet garde **au moins** la garantie et **au plus** le
   coût qu'il a aujourd'hui. Le régime se choisit donc sujet par sujet, en
   partant de l'existant :

   | Sujet                   | Aujourd'hui                                                                        | Régime retenu                                                                                                                                     |
   | ----------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
   | le principal client     | relu à chaque requête (`principal_stamp`), coupure immédiate                       | **relu à chaque requête**, dans la lecture groupée des estampilles : même coût, même garantie                                                     |
   | les droits du staff     | gardés 30 s (`PrismaStaffAccessResolver`) : un droit retiré peut rester servi 30 s | **poussé** : quelques millisecondes en marche normale, ~10 s au pire (écoute coupée), et aucune lecture par requête — mieux sur les deux tableaux |
   | la société, les auteurs | relus à chaque usage, ou 60 s                                                      | **poussé**                                                                                                                                        |
   - **La lecture groupée** : les sujets relus à chaque requête le sont tous
     ensemble, `SELECT subject, value FROM cache_stamps WHERE subject IN
(…)`, une petite table par clé primaire. Pour le principal client, elle
     **remplace** la lecture de `principal_stamp` : aucun surcoût.
   - **Pourquoi ne pas relire les droits du staff à chaque requête** : ce
     serait une lecture par requête du staff, des dizaines par minute pour
     une personne qui travaille vite, contre environ 6 par minute
     aujourd'hui. On gagnerait en sécurité en reculant sur le coût, ce que la
     règle interdit. Poussés, ils gagnent sur les deux.
   - **La fenêtre de ~10 s** n'existe donc que pour un sujet qui avait déjà
     une fenêtre plus longue. Pour un sujet coupé immédiatement aujourd'hui,
     elle reste un **repli**, seulement si on y est contraint (une lecture
     par requête devenue chère, mesurée dans Sentry).
   - Le basculement du principal client et des droits du staff est le lot
     P5, chacun avec son e2e de désactivation.

5. **Le coût** : le déclencheur ajoute `pg_notify('cache_stamps', sujet ||
':' || valeur)`. Postgres ne fusionne que les notifications de même canal
   et de même charge ; avec la valeur dans la charge, chaque instruction en
   émet une. Sans danger, à compter.
6. **Ce que ça rapporte, honnêtement** : il n'y a qu'une instance
   (`max_instances: 1`, `wrangler.jsonc`). Pour la société et les auteurs, le
   gain est une lecture d'estampille par requête évitée. Le vrai gain est
   **sur les droits du staff** : aujourd'hui trois lectures toutes les 30 s
   par personne et une fenêtre de 30 s ; poussés, aucune lecture tant que
   rien ne change et une fenêtre de quelques millisecondes (§ 12, 4 bis).
   C'est ce gain-là, chiffrable dans Sentry (`staff_*` : ~14 % des requêtes
   le 2026-12-05), qui justifie P6 — pas le fait que les grosses
   plateformes le font.

## 13. La protection contre la ruée

> L'étage 1 est la recharge partagée de `LruStampedStore`. L'étage 2 (le
> bail entre instances) attend un magasin partagé et s'écrira avec lui.

**Le risque** : un sujet très lu change ; toutes les requêtes en vol trouvent
leur réponse périmée en même temps et la rechargent toutes. Sur un sujet lourd
(un contexte de devis à quinze lectures), c'est une rafale.

**Trois étages, du plus simple au plus large :**

1. **Une seule recharge par clé et par instance** (_single-flight_) : la
   brique partage une recharge en vol entre les appels simultanés de la même
   clé (§ 4). Tant qu'il n'y a qu'une instance, la ruée est bornée à **une
   recharge**.
2. **Le bail entre instances** (_lease_, le mécanisme de Facebook pour
   memcache) — **seulement avec un magasin partagé**, qui n'existe pas
   aujourd'hui ; en mémoire, le bail n'est que l'étage 1. La première
   instance qui trouve une clé manquante prend un bail (`SET … NX PX`, d'une
   durée supérieure à la recharge la plus lente mesurée) ; les autres
   attendent au plus 200 ms, puis rechargent elles-mêmes. Une instance qui
   meurt en tenant son bail coûte donc 200 ms d'attente et une ruée bornée.
   Le rangement vérifie atomiquement qu'on tient encore le bail (script
   Lua, ou l'équivalent du magasin). ⚠️ Ce n'est **pas** le bail qui empêche
   de ranger une valeur périmée : c'est la clé versionnée et le `BEFORE`
   (règle 2). Le bail évite seulement la ruée.
3. **Servir l'ancienne valeur pendant la recharge** (_stale-while-revalidate_)
   — **seulement pour les sujets qui le déclarent**, jamais par défaut.
   **Interdit** pour ce qui touche l'accès, l'argent ou le mur tenant (un
   droit retiré, un prix, un statut de société).
   **Le sensible ne se déclare pas, il se déduit** : la porte tient une
   **liste de tables sensibles** (`users`, `memberships`, `companies`, les
   tables `staff_*` de l'accès, les tables de prix et de paiement…), et un
   sujet qui attache l'une d'elles est sensible d'office : pas de
   `staleWhileRevalidate`, et relu à chaque requête (§ 12, 4 bis). La liste
   elle-même se relit à chaque table neuve, et c'est une relecture humaine,
   dite comme telle.

## 14. Découplée de Prisma

Le cœur de la primitive (`platform/cache/`) ne connaît **que Postgres**, par
du SQL (déclencheurs, `pg_notify`), et **quatre ports** :

| Port           | Ce qu'il fait                                                  | Adaptateur aujourd'hui                                                                         | Demain                    |
| -------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------- |
| `StampSource`  | lire les estampilles d'un ou plusieurs sujets, en une requête  | requête SQL par le pool existant (l'adaptateur `pg` de Prisma, `max: 15`) — pas de second pool | —                         |
| `StampFeed`    | recevoir les estampilles poussées, dire si l'écoute est saine  | **une** connexion `pg` directe en `LISTEN`, hors pool                                          | —                         |
| `WriteSignal`  | dire qu'une écriture vient de passer dans la requête (règle 3) | l'extension Prisma `$allOperations` (`counted-prisma.ts`)                                      | un autre ORM, Kysely, SQL |
| `StampedStore` | garder et rendre une réponse sous sa clé versionnée, avec bail | `LruStampedStore` (`lru-cache`)                                                                | Redis, objet Cloudflare   |

Conséquences :

- **Quitter Prisma** (Prisma 8, un autre ORM) ne touche que l'adaptateur de
  `WriteSignal` : les déclencheurs sont du SQL, les estampilles se lisent par
  `pg`, la mémoire ne sait rien de l'ORM.
- **La fonction `load`** d'un cache reste la lecture du propriétaire, avec
  l'outil qu'il emploie : la primitive ne l'impose pas.
- **Ce qui ne peut pas être découplé** : la détection d'une écriture faite
  par le code de l'application passe forcément par l'outil qui l'exécute. Le
  port le cantonne à un adaptateur. L'adaptateur Prisma regarde
  **l'opération**, pas le modèle : `$executeRaw` et `$queryRaw` n'ont pas de
  modèle (`schema-ops.counter.ts`), et le dépôt compte de l'ordre de 140
  fichiers en SQL brut.
- **La porte réaliste** n'essaie pas de vérifier une déclaration : elle
  interdit tout nouveau client de base (`new Pool`, `new Client`, un second
  `PrismaClient`) hors de `platform/database/`. Aujourd'hui, aucun n'existe
  dans `src/`, et `RAW_PRISMA` n'est injecté que dans `database.module.ts`.
- **Les écritures hors processus** (migrations, scripts, SQL à la main)
  échappent au `WriteSignal`, mais pas aux déclencheurs : elles font monter
  l'estampille et émettent leur `NOTIFY`. C'est l'argument de fond pour
  garder l'invalidation en base.
