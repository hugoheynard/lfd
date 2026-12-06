# Plan — le pointage, rapide de bout en bout

📐 Plan du 2026-12-06, rien de bâti. Il rend rapide toute la page
Comptabilité › Pointage (`/comptabilite/pointage`)
([`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md)) :
le serveur, l'écran et la façon dont ils se relisent. Ce que la page affiche
ne change pas. « À constater » et les gestes partent dans Commandes
([`plan-rattrapages-dans-commandes.md`](../../commandes/back-office/plan-rattrapages-dans-commandes.md),
décidé par Hugo le 2026-12-06) : ce plan-ci rend rapide ce qui reste ici.

## Partie 1 — l'explication simple

### Ce qu'on a mesuré

Sentry, sept jours jusqu'au 2026-12-06, toutes les routes de la page :

| Ce que l'écran demande                             | Appels | Médiane | Pire (p95) |
| -------------------------------------------------- | ------ | ------- | ---------- |
| le jour ouvert (`GET …/day`)                       | 11     | 2,4 s   | 7,2 s      |
| le calendrier du mois (`GET …/days`)               | 8      | 2,3 s   | 7,0 s      |
| la vue « Par clôture » (`GET …/closures`)          | 1      | 7,2 s   | 7,2 s      |
| pointer une facture entière (`POST …/pointage`)    | 1      | 0,7 s   | 0,7 s      |
| enregistrer un retrait (`POST …/handover`)         | 104    | 0,2 s   | 0,3 s      |
| « À constater » (`GET …/unconfirmed-deliveries`)   | 123    | 46 ms   | 106 ms     |
| « À valider », « Mes propositions » (`proposals`)  | 10     | 37 ms   | 94 ms      |
| « Restaurants » (`GET …/in-house`)                 | 4      | 36 ms   | 51 ms      |
| « Statistiques » (`GET …/flow-rate`)               | 8      | 79 ms   | 86 ms      |
| la colonne « Pointée » des commandes (`pointages`) | 482    | 17 ms   | 22 ms      |

**Un seul groupe est lent**, et il l'est beaucoup : tout ce qui montre des
**clôtures** (le jour, le mois, la vue par clôture, la fiche d'un payeur dans
une clôture). Les autres onglets sont rapides et ne sont pas touchés par ce
plan, sauf pour la façon de se relire (§ 2.6).

### La cause unique

Ces quatre lectures passent toutes par le même moteur, le **tableau des
clôtures** (`closureBoard`). Il simule l'émission des factures : pour chaque
clôture de la fenêtre, il chiffre toutes les factures de tous les clients.
Ensuite, chaque écran **jette** presque tout :

| Écran                 | Ce qu'il calcule                      | Ce qu'il montre                              |
| --------------------- | ------------------------------------- | -------------------------------------------- |
| le jour               | 20 à 40 clôtures, tous les clients    | 2 ou 3 clôtures, les bons reçus ce jour-là   |
| le calendrier du mois | 20 à 40 clôtures, tous les clients    | des **comptes** : bons reçus, bons pointés   |
| la fiche d'un payeur  | une clôture, tous les clients         | un seul client                               |
| « Par clôture »       | toutes les clôtures, tous les clients | tout, d'un coup, même ce qu'on ne déplie pas |

S'y ajoutent une quarantaine de lectures en base faites l'une après l'autre,
et un écran qui, après chaque geste, attend deux de ces lectures lourdes
avant de rendre la main. Un clic coûte entre 4 et 14 secondes.

### L'approche : cinq règles pour toute la page

1. **On ne calcule que ce qui est affiché.** Le serveur reçoit ce que
   l'écran montre (un jour, un payeur, une clôture) et réduit **avant** de
   chiffrer, jamais après. Une facture reste chiffrée en entier : son verdict
   se juge sur la facture complète.
2. **Compter ne demande pas de chiffrer.** Le calendrier et les pastilles
   n'affichent pas d'euros. Ils lisent qui appartient à quelle clôture, sans
   faire tourner la facturation.
3. **On ne charge pas ce qu'on n'a pas ouvert.** C'est déjà la règle pour les
   onglets. Elle s'étend à l'intérieur : « Par clôture » liste ses clôtures
   avec leurs comptes, et une clôture se chiffre quand on la déplie.
4. **Les lectures indépendantes partent ensemble**, et une lecture « par
   bon » devient une lecture « pour ces bons ».
5. **Après un geste, l'écran attend seulement ce que le geste a changé.** Le
   reste se relit en arrière-plan, et un onglet qu'on rouvre se relit s'il y
   a eu une écriture depuis.

Et une sixième, pour que ça tienne : **la lenteur se voit avant
l'utilisateur**. Le calcul du tableau devient visible dans Sentry, et une
alerte prévient quand une route de la page dépasse son budget.

Ce qu'on ne fait pas, et pourquoi :

- **Pas de cache serveur du tableau.** La comptabilité relirait un état
  périmé juste après son propre geste, et c'est la pire erreur sur cet
  écran.
- **Pas de projection tenue par les faits (pas encore).** Ce serait une
  table qui garde le tableau à jour à chaque fait. C'est la solution si les
  cinq règles ne suffisent pas, mais elle coûte un nouveau modèle à tenir
  juste. On la décide **seulement** si, après les lots 1 à 4, une route
  dépasse encore son budget (§ 2.8).

## Partie 2 — la technique

### 2.1 L'état vérifié le 2026-12-06

Serveur (`apps/lfd-api/src/lafoliecoffee/accounting/adjustments/`) :

- Quatre lectures utilisent le tableau : `GetPointageDayHandler`,
  `ListPointageDaysHandler`, `ListPointageClosuresHandler` (par
  `PointageClosuresReading.read`) et `GetPointageClosurePayerHandler`
  (directement `source.read` + `closureBoard`).
- `/day` et `/days` lisent `[début, fin + 36 jours[`
  (`POINTAGE_DAY_HORIZON_DAYS`), avec au plus 40 clôtures
  (`POINTAGE_DAY_MAX_CLOSURES`). Ils réduisent **après** : `closuresOfDay`
  garde les bons `receivedOn === day`, et `daysOfMonth` ne fait que
  compter (`orderCount`, `pointedCount` par payeur).
- La fiche d'un payeur chiffre une clôture pour tous les payeurs, puis
  filtre `group.payerId === payerCompanyId`.
- `closureBoard` (`domain/services/closure-board.ts`) exécute pour chaque
  clôture le filtre des bons en cours (`closesFor`, `pendingOrderIsInCycle`),
  `planMonthlyInvoices`, `splitForPeriodQuotes`, `judgementOf` pour chaque
  facture, et `pastRetainedGroups` si une facture y est retenue. Le tout porte
  sur **toutes** les commandes lues depuis `invoicingFloor`. Les traces
  montrent un trou d'environ 1,4 s sans aucune requête : c'est ce calcul.
- `planMonthlyInvoices` (`accounting/domain/services/monthly-invoicing.ts`)
  traite chaque payeur seul (une boucle sur `payers`, `byInvoiceKey(payer, …)`) :
  la facture d'un payeur ne dépend d'aucun autre payeur.
- `ClosureBoardSource.read` enchaîne ses lectures une par une. Seuls
  `orders` dépend de `floor`, et `follows` de `orders`. `readMonthlyFacts`,
  `issuers`, `progress`, `outcomes`, `unpointed`, `pendingProposals` et
  `openStops` sont indépendants.
- `OfferedAtClosures.read` relit noms, propositions et brouillons.
  `LiveDrafts.among` appelle `isEngaged(orderId)` dans une boucle, une
  requête par bon. `GetPointageClosurePayerHandler` fait encore trois
  `await` à la suite après le tableau.
- Le pool `pg` compte 15 connexions (`max: 15`,
  `platform/database/prisma.service.ts`).

Écran (`apps/lfd-backoffice-frontend/src/app/comptabilite/rattrapages/`) :

- Chaque onglet est derrière un `@if (tab() === …)` : un onglet fermé ne
  charge rien. L'onglet « Pointage » s'ouvre sur « Par date », aujourd'hui.
- Chaque onglet tient son état lui-même, sans store. Après un geste,
  `closures-tab.gesture()` attend `load()` (`/day`), puis `version++` fait
  relire au calendrier `/days` et `unconfirmed-deliveries`.
- « Par clôture » lit d'un coup toutes les clôtures de `closuresWindow(today)`,
  chiffrées.
- `CompanyWrites` (`comptes-clients/company-cache/company-writes.ts`) existe
  déjà : un compteur qui monte à chaque écriture vers l'API. Un store qui a
  lu au cran 3 et qu'on interroge au cran 4 relit.
- Sentry ne reçoit aucune trace navigateur de cette page. On ne mesure que
  le serveur.

### 2.2 Lot 0 — voir avant de changer

✅ Bâti le 2026-12-06.

- ✅ Deux spans Sentry, `pointage.board.read` (la lecture en base) et
  `pointage.board.compute` (le calcul de `closureBoard`), posés par le port
  `WorkTracer` (`platform/observability/work-tracer.ts`) dans
  `PointageClosuresReading` et `GetPointageClosurePayerHandler`. Les noms
  vivent dans `closure-board-spans.ts`. Le trou de 1,4 s porte alors un nom,
  et chaque lot se juge sur ces deux spans.
- ✅ L'e2e budget `test/accounting-pointage-budget.e2e-spec.ts`. Elle compte
  les **appels ORM** (`SchemaOpsCounter`, l'unité que Prisma Postgres
  facture, comme `pricing-budget.e2e-spec.ts`), pas les instructions SQL.
  Plafonds mesurés le 2026-12-06 : le jour 37, le mois 37, la vue par
  clôture 27, la fiche d'un payeur 35. Le même chiffre avec un payeur et
  avec trois : le coût ne suit pas encore le volume. Chaque lot abaisse son
  plafond. La scène n'a pas de brouillon : le lot 2 y ajoute une scène à
  brouillons pour tenir `engagedAmong`.
- ✅ Une alerte Sentry, posée le 2026-12-06 : le monitor « Pointage et
  rattrapages : p95 au-dessus de 1 s » (Sentry › Monitors, n° 2830430). Spans,
  `p95(span.duration)` sur une heure, `is_transaction` et `transaction`
  contenant `/admin/accounting/adjustments/`, seuil haut 1 000 ms. Il prévient
  par l'alerte du projet `node-nestjs` (« Send a notification for high
  priority issues », par e-mail). Dans le filtre, Sentry écrit « contient »
  sans astérisques : avec, le critère n'attrape rien.

### 2.2 bis Le calcul refaisait la même chose — corrigé le 2026-12-06

✅ Bâti. Hugo l'a fait remarquer : même sur 36 jours, le calcul aurait dû être
rapide. Un banc local (hors dépôt, aux fabriques du test du tableau : 2 000
bons, 60 payeurs dont un tiers à la semaine, 6 clôtures) prenait **800 ms**.
Le profil CPU l'a dit : `pendingGroups` posait au calendrier, **pour chaque
bon**, deux questions qui ne dépendent que du payeur et de la clôture
(`closesFor`, `payerPeriodOf`), puis relisait les bornes de la période à
l'heure de Paris (`pendingOrderIsInCycle` → `parisDay`). Au fond, `partsOf`
(`formatToParts`) faisait l'essentiel du temps.

- `InvoicingCalendar` retient ce qu'il a répondu (`closesFor`,
  `payerPeriodOf`, `closureAfter`) : il est immuable, une réponse retenue ne
  peut pas devenir fausse. Les dates se retiennent en millisecondes, pour
  qu'un appelant ne puisse pas corrompre la mémoire.
- `pendingDayIsInCycle` prend un cycle aux bornes déjà lues (`cycleDaysOf`) ;
  `pendingOrderIsInCycle` garde sa signature et délègue. Le tableau lit le
  cycle d'un payeur une fois par clôture.

Mesure, premier calcul (chaque requête a son calendrier) : **829 ms → 38 ms**
à 2 000 bons, 60 ms à 5 000 bons et 120 payeurs. Le budget d'appels ORM ne
change pas (aucune lecture en moins). Les tests du domaine (2 945) et les e2e
du pointage, du budget et de l'émission passent sans modification.

**Ce que ça change au plan.** Le lot 1 (ne chiffrer que les payeurs du jour)
n'est plus nécessaire pour le calcul : il ne se fera que si Sentry montre
encore `pointage.board.compute` au-dessus de quelques dizaines de
millisecondes. Le reste du temps de `/day` est dans les lectures en base
(lot 2).

### 2.3 Lot 1 — un périmètre avant de chiffrer (règle 1)

`closureBoard` reçoit un **périmètre** facultatif :

```ts
/** Ce que l'écran montre : le tableau ne chiffre que les payeurs qui y ont un bon. */
interface BoardScope {
  readonly payerIds?: ReadonlySet<string>; // la fiche d'un payeur
  readonly receivedOn?: (day: string) => boolean; // le jour
}
```

- `pendingGroups` filtre les bons en cours comme aujourd'hui. Ensuite,
  **avant** `planMonthlyInvoices`, il ne garde que les payeurs du périmètre :
  un payeur nommé, ou un payeur qui a au moins un bon reçu dans le
  périmètre. Ce payeur garde **tous** ses bons de la clôture, et sa facture
  reste entière.
- `pastRetainedGroups` applique le même filtre aux payeurs des `outcomes`
  bloqués. `OfferedAtClosures` ne lit que les offertes du périmètre.
- Une clôture dont aucun payeur ne reste rend `groups: []` sans rien
  chiffrer.
- `/day` passe `receivedOn: d => d === day`, la fiche d'un payeur passe
  `payerIds`. `closuresOfDay` et le filtre du payeur restent en place : ils
  réduisent toujours les lignes, de sorte que la vue rendue est **identique**.

Pourquoi c'est équivalent : un payeur hors périmètre ne produisait rien de
visible, puisque la réduction finale le jetait. Et comme sa facture ne
dépend d'aucun autre payeur (§ 2.1), le retirer avant ne change pas les
autres.

⚠️ **À vérifier au bâti, avant tout code** : que `judgementOf`,
`splitForPeriodQuotes` et `payerIssuanceBlockers` ne lisent rien d'un autre
payeur (un total d'entité, une borne globale). S'ils le font, le lot n'est
pas équivalent, et on s'arrête pour en parler.

### 2.4 Lot 2 — les lectures ensemble (règle 4)

✅ Bâti le 2026-12-06, sauf `OfferedAtClosures` (point 3) et `engagedAmong`
(point 4, remplacé).

- `ClosureBoardSource.read` lit en **trois vagues** au lieu de dix lectures
  en série : le plancher, l'avancement, les issues rangées et les émetteurs ;
  puis les bons et leurs rattachements ; puis les faits du mois, les
  pointages, les propositions et les arrêts ouverts, ensemble.
- `PointageClosuresReading` et la fiche d'un payeur vérifient l'entité et
  lisent le calendrier ensemble ; la fiche lit ensemble pointages,
  brouillons et réglage.
- `LiveDrafts.among` vérifie l'engagement des commandes à brouillon
  **ensemble**, une lecture par commande. Une lecture « pour toutes »
  demanderait de réécrire la règle du solde, qui vit chez les bons de
  livraison ; les brouillons ouverts sont rares.
- Le nombre d'appels ORM ne change pas (37) : ce lot gagne de l'attente, pas
  des lectures. Il se juge dans Sentry, sur la profondeur des requêtes en
  série d'une trace `/day`.

**Les noms par le cache `companies` : branchés, avec une lecture groupée.**
Un premier essai lisait la société en mémoire une par une : à froid, N
payeurs coûtaient N lectures, et le budget l'a vu. Le cache sous estampille a
désormais une lecture groupée (`StampedCache.getMany`, sur
`StampedStore.getOrLoadMany`) : ce qui est gardé est servi, ce qui est en vol
est attendu, tout le reste se charge en un appel ; un lot incomplet ou raté
ne range rien. `CompanySnapshots.ofMany` s'en sert, et les noms du pointage
(`SnapshotPayerTradeNamesReader`) passent par lui. Budget : le jour 36 (au
lieu de 37), le mois 37, le même pour deux et six payeurs.

- `ClosureBoardSource.read` : après `orders` puis `follows`, un seul
  `Promise.all` pour les sept lectures indépendantes.
- `PointageClosuresReading.read` et `GetPointageClosurePayerHandler` :
  `assertEntity` et `readInvoicingCalendar` ensemble ; les lectures qui
  suivent le tableau (`liveOf`, `gesturesAmong`, `holds`) ensemble.
- `OfferedAtClosures` reçoit ce que la lecture principale a déjà lu (noms,
  propositions, brouillons) et ne lit que ce qui manque.
- `LiveDrafts.among` : un port `engagedAmong(orderIds)`, une requête
  `IN (…)` au lieu d'un `isEngaged` par bon. Son propriétaire l'implémente
  avec la même requête qu'aujourd'hui.
- Avec 15 connexions, sept lectures à la fois tiennent. Deux écrans ouverts
  en même temps en prennent quatorze : on garde **un** `Promise.all` par
  lecture, jamais un par clôture.

### 2.5 Lot 3 — compter sans chiffrer (règles 2 et 3)

**Le calendrier.** `daysOfMonth` n'a besoin, par bon, que de son jour de
réception, de son payeur et de son pointage. Un bon déjà facturé ne compte
pas ([`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md),
« Par date »). On extrait de `pendingGroups` sa partie **appartenance** —
quels bons sont en cours, dans quelle clôture, sous quelle clé de facture —
en une fonction pure, `pendingMembership(facts, closesAt)`, que
`pendingGroups` appelle aussi. Il n'y a ainsi qu'une seule règle.
`ListPointageDaysHandler` compte sur cette appartenance, sans
`planMonthlyInvoices`.

**« Par clôture ».** La liste rend chaque clôture avec ses comptes
(factures, bons, à pointer, retenues), tirés de la même appartenance, sans
chiffrer. Une clôture qu'on déplie se lit seule, chiffrée : c'est le
tableau d'**une** clôture, la route du payeur généralisée à « tous les
payeurs de cette clôture ». Changer le contrat se fait sans casse (§ 0 du
CLAUDE.md) : la route actuelle reste servie, la nouvelle forme s'ajoute à
côté, et l'ancienne se déprécie quand plus aucun écran ne la lit.

⚠️ **Le point délicat.** Un bon compte aujourd'hui s'il tombe dans une
facture **non émise** (`issuedKeysAt` écarte les clés déjà émises), plus
les factures retenues de `pastRetainedGroups`. L'appartenance doit écarter
les mêmes clés. Une clé (`payer, mandat, engagement budgétaire`) se calcule
par `byInvoiceKey`, qui est bon marché, et doit rester. La garde est un test
de **parité** : sur le corpus de l'e2e du pointage, le calendrier et les
comptes de « Par clôture » rendus par l'appartenance doivent être égaux à
ceux qu'on tire du tableau chiffré. L'ancien chemin vit dans ce test seul
jusqu'à ce que la parité ait passé un déploiement.

**Question à Hugo** : « Par clôture » qui se chiffre au dépli, ça te va ? Une
clôture repliée montrerait ses comptes mais pas ses montants.

### 2.6 Lot 4 — l'écran se relit juste (règle 5)

Un store par onglet lourd, fourni par l'onglet (portée de l'onglet, comme
`ClientSheetStore` l'est par sa coquille) : `PointageStore` pour « Pointage »
(le jour, le mois, la liste des clôtures, les clôtures dépliées). Les
composants lisent ses signaux et ne chargent plus rien eux-mêmes.

- **Un geste** attend seulement la relecture de ce qu'il a touché : le jour,
  ou la clôture dépliée. Le calendrier, les comptes de « Par clôture » et
  « À constater » se relisent **sans** `await`. Le bouton se libère dès que
  la partie touchée est à jour. Un échec en arrière-plan garde l'ancien état
  et le dit (`loadError`), comme aujourd'hui.
- **Entre onglets** : les stores lisent le cran de `CompanyWrites`. Un retrait
  enregistré dans « À constater » fait monter le cran ; « Pointage », rouvert,
  relit. Rien ne se relit tant qu'on ne l'ouvre pas.
- **Rien de préchargé** : un onglet fermé ne charge rien, et une clôture
  repliée non plus.
- Pas de mise à jour optimiste ni de patch local : une fois les lots 1 et 2
  faits, la relecture est assez rapide, et une seule source de vérité vaut
  mieux qu'un patch à garder juste.

Les onglets rapides (« À constater », « Restaurants », propositions,
« Arrêts ouverts », « Statistiques ») ne prennent pas de store dans ce plan :
ils se relisent en moins de 100 ms. Seule la lecture du cran entre onglets
les concerne.

**Question à Hugo** : le calendrier part-il à l'ouverture de « Par date »
(il est à l'écran), ou seulement quand on le déplie ? Le plan le laisse à
l'ouverture : après le lot 3, il ne coûte plus que des comptes.

### 2.7 Hors de ce plan : les lectures à 1,5 s

Des requêtes à 12 ms d'habitude (`invoice_issuer`, `invoice`,
`card_refund`) en prennent parfois 1,2 à 1,5 s, sans attente au pool
(`pg-pool.connect` à 0 ms). La cause est du côté de Prisma Postgres ou du
réseau. Les lots 1 à 3 réduisent le nombre de lectures exposées, sans
supprimer les pics. C'est un sujet à part, à ouvrir avec les spans du lot 0
sous les yeux.

### 2.8 Budgets, ordre, et quand passer à une projection

| Lot | Critère d'arrivée                                                                     |
| --- | ------------------------------------------------------------------------------------- |
| 0   | spans visibles dans Sentry ; e2e budget verte au plafond d'aujourd'hui ; alerte posée |
| 1   | vues `/day` et fiche payeur identiques ; p95 `/day` < 1 s                             |
| 2   | mêmes vues ; moins de 15 allers-retours en série dans une trace `/day`                |
| 3   | parité calendrier et comptes ; p95 `/days` et liste « Par clôture » < 500 ms          |
| 4   | un geste libère son bouton après sa seule relecture ; specs des stores                |

Ordre : 0, 1, 2, 3, 4. Le lot 1 porte le plus gros gain sans changer aucune
règle. Le lot 3 est le seul qui écrit une règle (l'appartenance), d'où sa
parité. Le lot 4 vient en dernier : sur un serveur lent, un store bien fait
n'attend que plus élégamment. Chaque lot : tests du domaine pour
`closureBoard` avec et sans périmètre (même sortie après réduction), e2e du
pointage ciblées, e2e budget abaissée.

**Le seuil de la projection.** Si, lots 1 à 3 en production, une route du
tableau dépasse encore 1 s au p95 sur une semaine, on écrit le plan d'une
projection du tableau tenue par les faits (la voie que le CLAUDE.md réserve
aux vues lourdes). Pas avant : sans cette mesure, on construirait un
modèle de plus pour un problème qu'on n'a pas encore prouvé.
