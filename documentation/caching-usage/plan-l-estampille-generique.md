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

**Le port de stockage** est séparé de la brique (§ 6) ; le premier
adaptateur est `lru-cache` (l'outil standard, décidé par Hugo le 2026-12-04).

## 5. Le geste pour un nouveau sujet

1. **Écrire la fiche du sujet** (gabarit dans ce dossier) : quelles tables
   le rendent faux, à qui il se sert, combien d'écritures par jour (§ 8).
2. **Une migration** : `SELECT attach_cache_stamp('<sujet>', '<schéma>',
'<table>');` par table.
3. **Déclarer le sujet** dans le registre (`platform/cache/cache-subjects.ts`)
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

| Adaptateur                  | Quand                                           |
| --------------------------- | ----------------------------------------------- |
| `lru-cache` (en mémoire)    | aujourd'hui : une seule instance d'API          |
| Redis (ou un DO Cloudflare) | le jour où l'API tourne sur plusieurs instances |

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

| Lot | Contenu                                                                                                                                                                                      |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | La migration `cache_stamps`, `bump_cache_stamp`, `attach_cache_stamp` (additive). Tests SQL dans un e2e : chaque événement (dont `TRUNCATE`) fait monter le compteur, un rollback non.       |
| P2  | `StampedCache`, le port `StampedStore`, l'adaptateur `lru-cache`, le registre. Tests unitaires des six règles du § 2 ; e2e d'une écriture vue à la requête suivante et dans la même requête. |
| P3  | La porte `cache-stamps`, sa dette de départ comptée.                                                                                                                                         |
| P4  | Le premier sujet : la société ([`plan-la-societe-en-memoire.md`](plan-la-societe-en-memoire.md)).                                                                                            |
| P5  | Les sujets suivants, chacun sur mesure : les droits du staff (au lieu des 30 s), l'index des auteurs (au lieu des 60 s).                                                                     |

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
