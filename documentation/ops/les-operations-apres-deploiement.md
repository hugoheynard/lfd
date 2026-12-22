# Les opérations après déploiement — un bouton plutôt qu'une commande

## Partie 1 — l'explication simple

Certains déploiements laissent une **reprise de données** à faire : une ligne
à recalculer, une copie à refaire. Plutôt qu'un script lancé depuis un poste
avec l'adresse de la production, la reprise est une **opération** que le
back-office montre sous la Santé (`/sante/apres-deploiement`) : on la
**simule** (rien n'est écrit, on lit le compte et un échantillon), puis on
l'**applique**.

- Une opération est « à faire » tant que sa simulation trouve quelque chose à
  écrire ; à zéro, elle s'affiche « rien à faire », et son code se retire au
  chantier suivant.
- Tant qu'une opération est à faire, un bandeau le dit en tête de la page
  Santé, à qui a le droit.
- « Appliquer » n'existe qu'après une simulation **de la même personne**, de
  **moins de 15 minutes**, sur **la même image** déployée, et demande de cocher
  « j'ai lu » : l'écran montre ce que la reprise ne sait pas défaire.
- Chaque simulation et chaque application sont tracées : qui, quand, quelle
  image, quel compte.

```mermaid
sequenceDiagram
  participant S as Staff (droit ops_post_deploy)
  participant O as ops (API)
  participant C as Contexte métier (opération)
  S->>O: Simuler
  O->>C: simulate() en lecture seule
  C-->>O: comptes, échantillon, cas à trancher à la main
  O-->>S: rapport, trace « simulated »
  S->>O: Appliquer (j'ai lu)
  O->>O: même auteur, moins de 15 min, même image ?
  O->>C: apply() en tâche, par lots
  C-->>O: avancement après chaque lot
  O-->>S: état relu jusqu'à « succeeded » ou « failed »
```

## Partie 2 — technique

### Le contrat et le câblage

- **Le contrat** vit dans `platform/` :
  `apps/lfd-api/src/platform/post-deploy/post-deploy-operation.ts` —
  classe abstraite `PostDeployOperation` (`key` stable, `title`, `why`,
  `limit` — ce que la reprise ne défait pas —, `after` — les clés qui doivent
  être à zéro avant elle —, `simulate()`, `apply(run)`). Un `OperationReport`
  porte des comptes (`writable`, `byHand`) et des phrases (`summary`,
  `sample`), jamais une donnée personnelle.
- **Chaque contexte métier déclare la sienne**, construite sur ses propres
  adaptateurs. **`appBootstrap` les relie** sous le jeton
  `POST_DEPLOY_OPERATIONS`
  (`apps/lfd-api/src/appBootstrap/wiring/platform/post-deploy-operations.module.ts`,
  `@Global` parce que `ops` ne peut pas importer la racine). L'ordre de la
  liste est l'ordre d'affichage et d'exécution.
- **`ops` montre et déclenche** (`apps/lfd-api/src/ops/post-deploy/`) : le
  contrôleur `admin-post-deploy.controller.ts` n'injecte que les bus —
  `GET /admin/ops/post-deploy` (`ListPostDeployOperationsQuery`),
  `GET …/runs/:runId`, `POST …/:key/simulate`
  (`@RequirePermission("ops_post_deploy:read")` : simuler est une lecture),
  `POST …/:key/apply` (corps `{ acknowledged: true }` exigé par Zod).
- **Une dépendance se dit** : `blockedBy` liste les clés de `after` dont la
  simulation trouve encore à écrire (`list-post-deploy-operations.handler.ts`) ;
  l'écran le montre sur la carte.

### La trace et ses états

- Table `ops.post_deploy_runs`
  (`prisma/migrations/20261101110100_les_operations_apres_deploiement`) : clé,
  geste, rapport, auteur staff, instant, révision de l'image. Seul `ops`
  l'écrit et la lit. Elle figure au registre RGPD
  (`documentation/legal/rgpd-registre.json`).
- États : `simulated` → `running` → `succeeded` | `failed` | `interrupted`
  (contrainte `post_deploy_runs_state_check`). L'agrégat
  `ops/post-deploy/domain/post-deploy-run.ts` refuse « appliquer » sans
  simulation (`SimulationRequiredError`), trop vieille
  (`SIMULATION_FRESHNESS_MINUTES = 15`, `SimulationExpiredError`), d'un autre
  auteur ou d'une autre révision.
- **Une seule application en cours par opération** : index unique partiel
  `post_deploy_runs_one_running_key … WHERE state = 'running'` (pas de verrou
  consultatif : le pooler change de connexion).
- **Au démarrage**, toute ligne `running` passe `interrupted`, quelle que soit
  sa révision (`infrastructure/interrupt-orphan-runs.on-boot.ts`) : l'API
  tourne sur une seule instance, une ligne `running` au démarrage est donc
  orpheline. Un échec de ce balayage ne fait pas tomber l'API.

### L'application

- En tâche, hors de la requête (`application/post-deploy-execution.ts`) : un
  `now` par lot, l'avancement écrit après chaque lot
  (`platform/post-deploy/batches.ts`, `POST_DEPLOY_BATCH_SIZE = 25`), l'issue
  à la fin. Un échec laisse écrit ce que les lots précédents ont écrit :
  chaque ligne est idempotente, une nouvelle simulation puis une nouvelle
  application reprennent là.
- L'auteur d'une écriture métier faite par l'opération est le staff qui a
  cliqué (`PostDeployApplication.actor`).

### Le droit

Ressource `ops_post_deploy` (migration
`20261101110000_le_droit_des_operations_apres_deploiement`) : lecture = voir et
simuler, écriture = appliquer. Elle s'accorde **à l'écran**
(`/admin/staff-roles`), avant le déploiement qui en a besoin
([`runbook.md`](runbook.md), « Après un déploiement vert »).

### L'écran

`apps/lfd-backoffice-frontend/src/app/ops/apres-deploiement-page/` (une carte
par opération : `post-deploy-operation-card/` — titre, pourquoi, limite,
dernier rapport, « Simuler », case « j'ai lu », « Appliquer ») et le bandeau
`apps/lfd-backoffice-frontend/src/app/shared/post-deploy-banner/`, posé sur la
page Santé ([`la-sante.md`](la-sante.md)).

### Les tests

`apps/lfd-api/test/ops-post-deploy.e2e-spec.ts` éprouve le mécanisme (liste,
deux gestes, 403 sans droit, trace) avec des opérations déclarées dans le
test : il ne dépend pas de la liste du moment.

### Les opérations en service

Lues dans `post-deploy-operations.module.ts` (vérifié le 2026-12-18) :

| Clé                                    | Fichier                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `orders.ord-35-sheet`                  | `apps/lfd-api/src/lafoliecoffee/orders/infrastructure/ord-35-sheet.operation.ts`                  |
| `catalog.custom-recipe-reconciliation` | `apps/lfd-api/src/lafoliecoffee/catalog/infrastructure/custom-recipe-reconciliation.operation.ts` |

Une opération simulée à zéro en production se retire : sa ligne dans le
module, son fichier et ses tests propres. Le script
`apps/lfd-api/prisma/backfill-order-discounts.ts` et ses adaptateurs restent
pour la base locale : le runbook de la reprise des remises les cite
([`../promotions/promotions.md`](../promotions/promotions.md), § 2.12).

## Reste à faire

- Retirer `orders.ord-35-sheet` et `catalog.custom-recipe-reconciliation` une
  fois simulées à zéro en production (non vérifié ici).
