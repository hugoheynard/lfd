# TODO — Prisma 8, et le chargement des relations par jointure

> 📋 **Noté le 2026-11-05** (Hugo : « il faudra bien regarder ça et les
> risques quand on va passer à Prisma 8 »). Rien n'est décidé ni bâti. Nous
> sommes sur **Prisma 7.8.0** (`@prisma/client`, générateur `prisma-client`,
> `apps/lfd-api/prisma/schema/datasource.prisma`).

> 🔁 **Relu le 2026-12-05** — § « Le point du 2026-12-05 » en fin de Partie 1 :
> Prisma 8 toujours en release candidate, `$extends` abandonné, et la mesure
> de ce que les jointures retireraient (~23 % des lectures).

# Partie 1 — L'explication simple

## Ce qui a déclenché la question

`/me` fait 5 à 6 lectures en base **l'une après l'autre** (la personne, ses
préférences, ses rattachements, leurs sociétés, puis les sites atteints par
héritage). La base est loin : chaque aller-retour coûte ~15–20 ms. Une partie
de ces lectures existe seulement parce que Prisma, par défaut, charge chaque
relation imbriquée par **une requête SQL séparée**.

Prisma sait faire autrement — tout joindre en **une seule requête** — mais :

- dans **Prisma 7**, c'est une fonctionnalité **en préversion**
  (`relationJoins`) ;
- et l'activer change le comportement de **toutes** les requêtes du dépôt, pas
  seulement celle de `/me`.

Décidé le 2026-11-05 : **ne pas l'activer**. `/me` est accéléré autrement, en
lançant ses lectures indépendantes en parallèle.

## Ce qu'est Prisma 8 — pas une montée de version, une réécriture

Relu dans la doc officielle le 2026-11-05 :

- **Statut** : « release candidate ». La sortie stable était annoncée pour
  octobre 2026 ; « some details of the API may still change ».
- **Il ne lit plus le fichier de schéma Prisma** et n'a ni `generate`, ni `migrate dev`,
  ni `db push`. Notre schéma (un dossier rangé par schéma Postgres, tenu par
  `lint:prisma-schema-layout`) et nos migrations reposent sur ces outils.
- **D'autres paquets** : un par base (`@prisma/orm-postgres`) au lieu de
  `@prisma/client`, qui reste à la ligne 7.
- **Des fonctions pas encore disponibles**, dont des usages réels chez nous :
  - la plupart des **écritures imbriquées** ;
  - les **niveaux d'isolation** des transactions ;
  - les **codes d'erreur à la `P2002`** (doublon) — c'est ainsi qu'une
    contrainte d'unicité devient un refus métier nommé ;
  - `$extends`, l'**incrément atomique**, le filtre dans les colonnes JSON.
- **La migration** se fait en faisant tourner les deux versions côte à côte,
  une partie de l'app à la fois.
- **Prisma 7** reçoit des correctifs **18 mois** après la sortie stable de
  Prisma 8.

## Ce qu'on y gagnerait

- Les relations chargées **par jointure** sur PostgreSQL, par défaut (la doc
  de Prisma 8 le décrit ainsi) : moins d'allers-retours vers une base lointaine,
  sur toutes les lectures à relations — `/me`, les commandes, la fiche client.
- La suite du produit : Prisma 7 finira par ne plus être maintenu.

## Ce qu'on risquerait

| Risque                                   | Pourquoi ça compte ici                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Réécrire la couche d'accès à la base     | tout le backend lit par Prisma ; les ports `infrastructure/` le contiennent, mais il y en a des centaines                                                     |
| Les transactions sans niveau d'isolation | la passation, le prélèvement, le retrait au comptoir s'appuient sur des transactions dont certaines règlent une course                                        |
| Plus de `P2002`                          | les refus « déjà existant » (SKU, société, rattachement) seraient à réécrire, ou deviendraient des 500                                                        |
| Les migrations                           | nos `migration.sql` sont appliqués par `prisma migrate` ; un `migration.sql` ne se modifie jamais (checksum)                                                  |
| Les jointures par agrégation JSON        | changent la forme du SQL de toutes les lectures à relations ; la doc prévient de « cas limites » où l'ancien mode est plus rapide — à mesurer, pas à supposer |
| Le budget de la boutique                 | sans objet : Prisma ne vit que dans l'API                                                                                                                     |

## Quand le regarder

Quand **les trois** sont vrais :

1. Prisma 8 est **stable** (sortie générale, plus « release candidate ») ;
2. il propose **ce qui nous manque** : isolation des transactions, codes
   d'erreur d'unicité, écritures imbriquées ;
3. on a une raison mesurée — une lecture lente qu'une jointure réglerait, ou
   la fin annoncée de la maintenance de Prisma 7.

D'ici là, on reste sur Prisma 7.

## Le point du 2026-12-05

**Prisma 8 n'est toujours pas stable** : `8.0.0-rc.28` (bibliothèques) au
2026-12-03, « No compatibility between release candidates is promised » —
la sortie annoncée pour octobre n'a pas eu lieu. Prisma 7 sera maintenu
18 mois après la 8.0. Ce qui a changé pour nous dans ses manques :

| Fonction (Prisma 8)  | État au 2026-12-05                                      | Chez nous                                                                                                                                      |
| -------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `$extends`           | **abandonné** : remplacé par un middleware              | **un seul** usage, `platform/database/counted-prisma.ts` : le compteur de lectures ET le signal d'écriture des caches — à porter, pas à perdre |
| niveaux d'isolation  | `isolationLevel` disponible                             | **0** usage                                                                                                                                    |
| codes `P2002`        | absents (`sqlState` `23505` à la place)                 | **64** usages de `P20xx`                                                                                                                       |
| écritures imbriquées | partielles (ni `upsert` imbriqué, ni `set`)             | **109** `create` / `connect` imbriqués à trier                                                                                                 |
| incrément atomique   | autrement (`updateAll` + `fns.raw`)                     | **4**                                                                                                                                          |
| SQL brut             | à vérifier                                              | **198** `$queryRaw` / `$executeRaw`                                                                                                            |
| migrations           | plus de `migrate dev` ; `migration plan` + `db migrate` | tout l'historique `migration.sql`                                                                                                              |

**La mesure** (Sentry, 24 h au 2026-12-05, comptes divisés par deux) :
~58 700 `SELECT`, dont

- **~5 950** `… IN (NULL)` et **~1 000** `… WHERE 1=0` : des relations
  **vides** que Prisma 7 interroge quand même — elles ne peuvent rien rendre ;
- **~6 450** chargements de relation par `… _id IN ($…)`, qu'une jointure
  fondrait dans la requête du parent.

Soit **~13 400 lectures sur 58 700, ~23 %**, sans rien changer au périmètre
de chaque lecteur (une jointure lit les mêmes tables du même propriétaire).
C'est plus que tous les caches restants réunis.

**Ce qui en découle** : ne pas attendre Prisma 8. Le client Prisma 7.8 porte
encore le drapeau `relationJoins` (le générateur ajoute
`relationLoadStrategy` quand il est posé, vérifié dans
`node_modules/prisma/build` le 2026-12-05). Reste à prouver qu'il tourne avec
notre client sans moteur (`prisma-client`, adaptateur `pg`) :

1. une branche, le drapeau posé, `prisma generate` ;
2. **toutes** les e2e (elles traversent le vrai SQL) ;
3. vérifier qu'aucun `include` ne suit l'une des six clés étrangères qui
   traversent un propriétaire (`prisma-model-ownership-debt.json`) : une
   jointure entre schémas serait la faute que `cross-schema-join` ne voit pas
   — il ne lit que le SQL écrit à la main ;
4. déployer, puis comparer Sentry avant / après sur les mêmes écrans.

**L'essai du 2026-12-05** (branche `essai/jointures-prisma`, commit
`907fcb947`, non poussée) :

- le drapeau est accepté par le client sans moteur : `relationLoadStrategy`
  apparaît dans le client généré, et le typage de l'API passe ;
- une lecture de commandes avec lignes, société et révisions envoie **1**
  requête (`LATERAL` + agrégation JSON) au lieu de **5**, sur la base de dev ;
- neuf suites e2e (commandes, liste, profil, devis et budget du catalogue,
  modification, staff, société, historique) : huit vertes ; le corpus doré
  des prix rouge **à l'identique de `dev` sans le drapeau** (commit de la
  facturation, `orders.revise.would_be_free`) — aucun montant ne change ;
- aucune lecture hors `invoicing` ne suit les six clés qui traversent un
  propriétaire, et toutes vivent dans `public` : pas de jointure entre
  schémas possible par elles.

**La suite e2e complète** (PR brouillon hugoheynard/lfd#6, CI du
2026-12-05) : toutes les tranches vertes, sauf deux. Le budget de
l'estimation à froid passe de 25 à 24 opérations (`pricing-budget`, abaissé
sur la branche, `bb86bd0ae`). L'heure limite posée au référentiel
(`order-cutoffs`) a rougi une fois, puis passé à la relance, et passe en
local avec le drapeau : test instable sous charge (la règle arrive par la
boîte d'envoi), la lecture qu'il traverse ne suit aucune relation.

**En production le 2026-12-05** (révision `2ec83bf`, décidé par Hugo).
Mesure Sentry, visite de toutes les sections du back-office, avant (14 h 13,
`9a523e7`) et après (20 h 45) : **1 316 → 767 requêtes** (−42 %, caches du
jour compris), crons inchangés (77 → 80). Temps de réponse des routes
`GET /admin` : médiane 51 → 48 ms, p95 592 → 547 ms. Quatre routes plus
lentes au premier appel après le déploiement (instance froide) ; revisitées
à chaud, plus rapides qu'avant (colisage 151 → 67 ms, départs 35 → 28 ms).

**Reste à faire** après le déploiement : la comparaison Sentry
avant / après — et, si une lecture devient plus lente, la rendre à
`relationLoadStrategy: "query"` seule. Ce qui suit était écrit avant
l'adoption : un déploiement et la comparaison Sentry
avant / après — le temps de réponse compris, la doc de Prisma prévenant de
« cas limites » où l'agrégation JSON est plus lente.

# Partie 2 — La partie technique

## Le drapeau `relationJoins` dans Prisma 7

- Il s'active par `previewFeatures = ["relationJoins"]` dans le bloc
  `generator client`, puis `prisma generate`.
- Une fois actif, **la stratégie par défaut devient `join`** pour toute
  requête à relations : `LATERAL JOIN` et agrégation JSON sur PostgreSQL. La
  stratégie `query` (une requête par table, jointure côté application) reste
  choisissable par requête (`relationLoadStrategy: "query"`).
- L'option `relationLoadStrategy` n'existe pas dans le client généré tant que
  le drapeau n'est pas posé (vérifié dans
  `apps/lfd-api/src/platform/database/client/` le 2026-11-05).
- Si on l'essaie un jour **avant** Prisma 8 : l'activer sur une branche,
  faire tourner **toutes** les e2e (elles traversent le vrai SQL), et mesurer
  les lectures lourdes (rayon, devis, dossier de facturation) avant/après sur
  l'environnement de charge — jamais en local, où la base est à côté.

## Ce qu'il faudra inventorier avant Prisma 8

- Les usages de `P2002` et des autres codes d'erreur Prisma : `grep -rn "P20"`
  dans `apps/lfd-api/src`.
- Les transactions qui fixent un niveau d'isolation (`isolationLevel`).
- Les écritures imbriquées (`create: { … }` / `connect` dans un `create`).
- Les `$queryRaw` / `$executeRaw` : ils survivent peut-être tels quels, à
  vérifier.
- Le chemin des migrations : comment Prisma 8 applique un historique existant
  de `migration.sql`.
- Les portes qui lisent le schéma : `lint:prisma-schema-layout`,
  `lint:prisma-model-ownership`, `lint:cross-schema-join`.

## Sources

- [Prisma ORM v7 — Relation queries](https://www.prisma.io/docs/orm/v7/prisma-client/queries/relation-queries)
- [Prisma ORM — Release status](https://www.prisma.io/docs/orm/release-status)
- [Prisma 8 — Relations and joins](https://www.prisma.io/docs/orm/v8/fundamentals/relations-and-joins)
