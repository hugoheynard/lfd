# La boîte d'envoi — publier un fait entre blocs sans le perdre

> Doc d'état. Le catalogue des faits durables et la règle « un fait par
> propriétaire » sont dans [`plan-evenements-durables.md`](plan-evenements-durables.md) ;
> le journal d'activité, qui est une autre table, dans
> [`architecture-journalisation.md`](architecture-journalisation.md).

## Partie 1 — l'explication simple

Quand un bloc fait quelque chose qu'un autre bloc doit apprendre (le fournil
clôt sa journée, le retrait constate qu'un sac est parti), il ne l'annonce pas
« en l'air » : il écrit le fait comme une **ligne en base**, dans la même
transaction que son geste. Si le geste échoue, le fait n'existe pas ; s'il
réussit, le fait existe pour toujours, même si le serveur redémarre la seconde
d'après.

Un **relais** relit ensuite les lignes non livrées et les remet à chaque
abonné. Il peut livrer deux fois (un crash entre la livraison et la coche),
jamais zéro. Chaque abonné est donc écrit pour qu'une seconde livraison ne
change rien.

Un abonné qui échoue dix fois devient un **message mort** : il s'affiche sur
la page Santé du back-office, avec l'abonné qui bloque et la dernière erreur,
et un bouton « Rejouer ».

C'est une file de messages posée sur Postgres (Hugo, 2026-10-04 : « une
dead letter queue et une message queue en fait »). Sa différence avec un
broker est l'atomicité avec l'écriture métier ; le jour où un bloc devient un
worker à part, seul le relais change de transport.

```mermaid
sequenceDiagram
  participant H as Handler (émetteur)
  participant DB as Base (une transaction)
  participant R as Relais
  participant C as Abonné
  H->>DB: écrit son état
  H->>DB: écrit le fait dans platform.outbox (+ une livraison par abonné)
  Note over DB: COMMIT, les deux ou aucun
  R->>DB: réserve des livraisons (bail, SKIP LOCKED)
  R->>C: livre le fait
  C->>DB: applique, dans sa propre transaction (idempotent)
  R->>DB: marque la livraison faite
```

Ce que la boîte d'envoi ne règle pas : un invariant coupé entre deux blocs
reste coupé (`colisage/colisage.md` §9) — la publication est sûre, la
cohérence n'est pas immédiate. L'ordre entre deux faits n'est pas garanti :
chaque abonné qui en dépend le dit (ex. `RecordRoundDeparted` ignore une
commande déjà remise).

## Partie 2 — technique

### Les tables (`apps/lfd-api/prisma/schema/platform.prisma`, schéma `platform`)

- **`platform.outbox`** (`OutboxMessage`) : un fait — `type` (nom stable, clé
  de routage), `key` **unique**, `payload` jsonb, instant, `trace_id`.
- **`platform.outbox_delivery`** (`OutboxDelivery`) : l'état **par abonné**,
  clé `(event_id, subscriber)` — essais, bail, prochain essai, `delivered_at`
  (qui sert de reçu), dernière erreur. Un message est livré quand toutes ses
  livraisons le sont ; un message mort vise un couple message × abonné.

### Émettre

- Port **`DurablePublisher`** (`src/platform/outbox/durable-publisher.ts`),
  séparé de `DomainEventPublisher` (ISP). Implémentation
  `OutboxDurablePublisher` : écrit dans l'unité de travail ambiante et lève
  `DurableFactOutsideUnitOfWorkError` hors d'une `UnitOfWork`
  (`outbox-errors.ts`), puis déclenche le relais après validation
  (`AfterCommit`).
- Un fait implémente `DurableEvent` (`durable-event.ts`) et porte une **clé
  déterministe** : `PrismaOutbox` l'insère en `ON CONFLICT (key) DO NOTHING`
  (`prisma-outbox.ts`) — un même fait ne s'écrit qu'une fois, quel que soit le
  chemin. Une réannonce volontaire prend une clé neuve (la clôture :
  `production.day_closed:<jour>:<closedAt>`, la réannonce
  `…:reannounced:<instant>`).
- **Les livraisons naissent à l'écriture**, une par abonné inscrit à cet
  instant. Un abonné ajouté plus tard ne reçoit pas les faits passés ; un fait
  sans abonné n'a aucune livraison.

### S'abonner

- `@DurableHandler({ type, subscriber })` (`durable-handler.ts`) : le nom
  d'abonné est la clé du reçu, stable au renommage de la classe ; deux abonnés
  du même nom refusent le démarrage (`DuplicateDurableSubscriberError`).
- La garde commune (`durable-delivery-guard.ts`) ouvre l'unité de travail de
  la livraison : l'abonné écrit son effet et le reçu ensemble.
- Un abonné relit son payload par un `fromPayload` qui refuse une forme
  inattendue : l'échec est repris, puis visible en message mort.
- Un abonné qui écoute un autre bloc est **toujours** durable
  (`durable-cross-block`), et `events-tracked` couvre aussi `@DurableHandler`.

### Relayer

- `OutboxRelay` (`outbox-relay.ts`) **réserve, puis livre** : une courte
  transaction pose un bail de 60 s (`LEASE_MS`) en `FOR UPDATE SKIP LOCKED` ;
  chaque livraison tourne ensuite dans sa propre transaction. Un relais mort
  laisse expirer son bail. Le relais s'inscrit à `BackgroundWork` : le
  `drain()` des e2e l'attend.
- Reprise à délai croissant (`retry-policy.ts`) : 30 s d'abord, plafond 6 h,
  **`MAX_DELIVERY_ATTEMPTS = 10`**.
- Chemin rapide après validation ; rattrapage par `POST /admin/outbox/sweep`
  (`outbox-sweep.controller.ts`, `RecomputeGuard`), appelé par le cron `*/5`
  existant (`container/worker.ts`) : un fait laissé par un processus mort
  attend cinq minutes au plus. Aucun minuteur en mémoire (l'instance
  s'endort).

### Messages morts et rejeu

- `GET /admin/outbox/dead-letters` (`ops_health:read`) →
  `ListDeadLettersQuery` → `DeadLettersReader` → `PrismaDeadLettersReader` :
  les couples non livrés dont les essais ont atteint la borne (lue, non
  recopiée), plus récents d'abord, bornés à 100 (`truncated`). **Le corps du
  fait n'est pas servi**. Contrat `DeadLettersView`
  (`packages/contracts/backoffice/src/outbox-dead-letters.ts`).
- `POST /admin/outbox/replay` (`admin-outbox.controller.ts`,
  `@AdminSurface("ops_health")`) remet les essais d'un couple à zéro ; une
  livraison déjà faite répond 409 `OutboxDeliveryAlreadyDeliveredError`.
- Écran : section « Messages morts » de `/sante`
  (`apps/lfd-backoffice-frontend/src/app/ops/dead-letters/`), avec « Aucun
  message mort » quand elle est vide, et « Rejouer » seulement avec le droit
  d'écriture.
- Éprouvé par `apps/lfd-api/test/outbox.e2e-spec.ts`.

### Rétention

Décidé par Hugo le 2026-11-06 : un message dont **toutes** les livraisons sont
faites depuis plus de 30 jours est purgé (`outbox-retention.ts`,
`OUTBOX_RETENTION_DAYS`) ; un message en attente ou mort reste jusqu'à son
rejeu, et un message sans livraison n'est jamais purgeable.
`POST /admin/outbox/purge`, appelé par le cron, sous le cran
`OUTBOX_PURGE` (`AppConfig.outboxPurgeMode()`, défaut `dry-run`).

### Les faits qu'une perte cassait, tous durables

| Fait                                                      | Émetteur → abonné                                                                                        |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `production.day_closed`                                   | fournil → commerce (`on-production-day-closed.handler.ts`, borné aux `orderIds`)                         |
| `packing.order_packed`                                    | colisage → commerce (`on-packing-order-packed.handler.ts`)                                               |
| `delivery.round_departed`, `delivery.orders_brought_back` | livraison → retrait (`record-round-departed.handler.ts`, `record-orders-brought-back.handler.ts`)        |
| `handover.handed_over`                                    | retrait → commerce, colisage (`handover/channels/commerce/order-handed-over.event.ts`)                   |
| `order.fulfilled`                                         | commerce → fidélité, journal (`credit-points-on-handover.handler.ts`, `on-order-handed-over.handler.ts`) |

Les annonces de la livraison au retrait restent des **canaux**
(`delivery/channels/handover/`) : la livraison écrit le fait, l'abonné durable
du retrait l'applique.

**Idempotence des points de fidélité** (de l'argent) : `CreditPointsOnHandover`
relit les gains de la commande sous le verrou du titulaire, et l'index unique
`loyalty_ledger_entries_earned_order_key` refuse un second gain en base — la
livraison échoue alors, puis est reprise sans effet.

## Reste à faire

- Brancher un abonné sur un fait **déjà émis** demande un rattrapage explicite :
  aucun outil générique ne le fait.
- La réannonce de clôture écrit un fait neuf à chaque pression, même sans
  retirage ; à trancher si l'on préfère que ce filet passe par le rejeu admin.
