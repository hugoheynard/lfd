# Plan — reprendre une commande planifiée gelée sans mode ni heure

> **État (vérifié le 2026-12-18)** : R1 à R3 bâtis et commités (`7e7a9d81e`). Décisions de Hugo du
> 2026-12-06 : une **liste au back-office** des commandes à reprendre, et la
> reprise passe par une **nouvelle commande pré-remplie** (la saisie de
> l'équipe), dérogation et surtaxe selon la règle habituelle du rattrapage.
> Contredit par `vitruve` le 2026-12-06 : deux bloquants (la provenance passe
> par `StaffOrderPlacement`, la reprise vérifie le jour) et six sérieux,
> corrigés au § 3.

## 1. En simple

Un client remplit une commande dans son planificateur mais ne choisit ni le
mode (retrait ou livraison) ni l'heure. À la fermeture générale du jour, elle
gèle et devient **manquée** (`no_routing`). Trois heures avant, le commercial
a déjà été prévenu par la cloche (rappel bâti le 2026-12-06).

Ce plan ajoute la suite : le commercial retrouve ces commandes dans une
**liste**, en ouvre une, et la saisie habituelle s'ouvre **avec les articles
déjà dedans**. Il choisit le mode et l'heure avec le client au téléphone, et
passe la commande. La commande planifiée devient alors **commandée**, et le
client la voit comme telle dans son planificateur.

```mermaid
sequenceDiagram
  participant P as Planificateur (recurring)
  participant BO as Back-office
  participant C as Commerce (lafoliecoffee)
  P->>P: gel, colonne manquée no_routing
  BO->>C: liste des commandes à reprendre
  C->>P: lecture nommée, colonnes manquées no_routing
  BO->>C: reprendre en saisie (colonne)
  C->>C: brouillon de saisie de la société, lignes et jour
  BO->>C: passer la commande (provenance colonne)
  C->>P: reprise de la colonne, dans la transaction
  P->>P: colonne manquée devient commandée, même jour exigé
```

## 2. Ce qui existe (vérifié le 2026-12-06)

- **La colonne manquée sans acheminement** : `status = 'missed'`,
  `refusal_cause = 'no_routing'`, `routing` et `window_end` à `NULL`
  (migration `20261206100000_une_colonne_planifiee_sans_acheminement`).
  Le CHECK `planned_columns_outcome_shape_v2` admet `placed` avec `order_id`
  et **sans** `refusal_cause` ; `planned_columns_routing_shape` admet
  `routing` nul quel que soit le statut. Une colonne reprise peut donc passer
  `missed → placed` **sans migration**.
- **La provenance d'une commande** : `OrderProvenance` porte déjà
  `{ plannedColumnId }` (`prisma-order.repository.ts`,
  `provenanceColumnsOf`) → `orders.from_planned_column_id`, unique en base
  (`orders_one_per_planned_column`). Une colonne ne peut donc être reprise
  qu'**une fois**, par la base elle-même.
- **Les commandes directes** du planificateur excluent les commandes à
  `from_planned_column_id` (`prisma-company-direct-orders.reader.ts`) : une
  commande reprise ne s'affiche pas deux fois.
- **Le brouillon de saisie** : un par société, partagé par l'équipe,
  `PUT/GET/DELETE admin/order-drafts/:companyId`
  (`admin-order-drafts.controller.ts`). La saisie `/nouvelle-commande/:id` le
  reprend à l'ouverture (`nouvelle-commande-page.ts`, `resume`), lignes
  re-résolues au catalogue du jour.
- **La saisie de l'équipe** : `PlaceOrderForCustomerCommand` /
  `place-order-for-customer.handler.ts`. Le rattrapage (`graceMinutes`), la
  dérogation et la surtaxe y sont jugés comme pour toute saisie.

## 3. Ce qui change

### 3.1 La liste — « Commandes planifiées à reprendre »

- **Lecture nommée publiée par le planificateur** (le propriétaire parle de
  ce qui est à lui) : `UnroutedMissedColumns` dans
  `recurring/channels/commerce/`, **déclarée et implémentée par `recurring`**
  (comme `OrderHandoverHistoryReader`). Rend les colonnes `missed` +
  `no_routing`, `order_id` nul, `service_day >= aujourd'hui (Paris)`,
  avec société, acheteur (`buyerUserId`), jour, lignes. Une requête, bornée.
- **Route back-office** `GET admin/planner/unrouted` (commerce, contrôleur
  à bus seulement), droit **`b2b_subscriptions:read`** — le même public que
  la cloche. Le nom de la société est lu par le commerce.
- **Écran** : une section dans **Commandes** (les gestes de rattrapage y
  vivent depuis le 2026-12-06), une ligne par colonne — société, jour,
  articles. Le bouton « Reprendre en saisie » n'est montré qu'à qui tient
  **`b2b_place_order:write`**, le droit de la saisie et du brouillon
  (`admin-order-drafts.controller.ts`) : voir la liste sans pouvoir saisir
  ne mène jamais à un 403. La cloche du manqué `no_routing` pointe vers
  cette liste (`/commandes/a-reprendre`) ; un manqué sans trace et le rappel
  d'avant le gel, qui ne sont pas dans la liste, gardent la fiche de la
  société.

### 3.2 « Reprendre en saisie »

- `POST admin/planner/unrouted/:columnId/draft` (commerce), droit
  `b2b_place_order:write` : relit la colonne par la lecture nommée (murée
  par la société, `missed` + `no_routing`, jour à venir), puis **crée** le
  brouillon de saisie de la société : lignes, jour de service, acheteur de
  la colonne (`buyerUserId`), et `plannedColumnId`.
- 🔴 **Un brouillon existe déjà pour la société** : refus 409, nommé —
  « Une saisie est déjà en cours pour {société} (enregistrée par {nom}).
  Reprenez-la ou jetez-la avant de reprendre la commande planifiée. » On
  n'écrase jamais la saisie d'un collègue. **Atomique** : l'écriture est un
  `create` (pas l'`upsert` du `PUT`), et la violation de l'unicité
  `order_drafts.company_id` se traduit en ce refus — pas de
  « lire puis écrire ».
- Puis l'écran ouvre `/nouvelle-commande/:companyId?retour=/commandes/a-reprendre`.

### 3.3 Le brouillon et la commande portent la colonne

- **Sans migration** : `plannedColumnId` vit **dans le `payload` JSON** du
  brouillon (`OrderDraftPayload` / `OrderDraftView`, champ optionnel,
  additif). Le `PUT` réécrit tout le payload : la saisie le renvoie tel
  qu'elle l'a repris, et il disparaît avec le brouillon jeté après la
  passation (comportement existant). Une colonne à part aurait survécu à une
  saisie refaite.
- La saisie montre un bandeau « Reprise de la commande planifiée du {jour} »
  avec « Détacher » (retire `plannedColumnId` : la saisie devient une
  commande ordinaire, la colonne reste manquée).
- `AdminPlaceOrderPayload` gagne `plannedColumnId?: string`. La provenance
  passe par **`StaffOrderPlacement`**, le service commun aux trois saisies
  (`staff-order-placement.ts`, qui appelle `orders.place(order)` sans
  provenance) : un paramètre optionnel `plannedColumnId` que **seule** la
  saisie pour un client (`place-order-for-customer.handler.ts`) renseigne ;
  les saisies au comptoir et offertes n'en passent jamais.
- Le JSDoc d'`OrderProvenance` (« passée par une machine ») se réécrit : une
  provenance de colonne vient de la conversion **ou** de la reprise par
  l'équipe. Ses deux lecteurs (`prisma-company-direct-orders.reader.ts`,
  `prisma-planned-column-order.reader.ts`) lisent la colonne, pas la
  machine (vérifié le 2026-12-06).

### 3.4 La colonne devient commandée

- Port **`PlannedColumnRecovery`** dans `recurring/channels/commerce/`,
  déclaré et implémenté par `recurring` : `recover({ companyId, columnId,
orderId, serviceDay })`, appelé par `StaffOrderPlacement` **dans la
  transaction de la commande** (`UnitOfWork` en CLS, même base : le dépôt
  `recurring` y entre, comme `BinDesk`).
- L'agrégat gagne `recover(orderId, serviceDay)`, **transition à part**
  (`settle` n'accepte que `draft`) : refuse sauf `missed` + `no_routing`, et
  refuse si `serviceDay` diffère du jour de la colonne — une commande du
  mercredi ne solde pas la colonne du mardi. Il passe à `placed`, pose
  `order_id`, efface la cause **et** la phrase (le CHECK admettrait une
  phrase sans cause : c'est l'agrégat qui tient la forme).
- `save` rend un compte conditionné à la version : **0 lève une erreur**,
  sinon la commande serait créée sans sa colonne.
- Les refus, chacun nommé, tous annulent la transaction (aucune commande
  sans sa colonne, ni l'inverse) :
  - colonne déjà reprise : l'unicité `orders_one_per_planned_column` répond
    d'abord (`PlannedColumnAlreadyServedError`) — sa phrase est relue pour
    la saisie : « Cette commande planifiée a déjà été passée : détachez-la
    pour passer une commande ordinaire. » ;
  - colonne qui n'est plus manquée sans créneau, ou version changée :
    `PlannedColumnNotRecoverableError` (409), même phrase ;
  - jour différent : `PlannedColumnDayMismatchError` (409) — « Cette saisie
    reprend la commande planifiée du {jour} : gardez ce jour, ou détachez-la. »
- Le client ne peut pas toucher la colonne pendant ce temps : `ensureEditable`
  refuse tout statut autre que `draft` (retrait compris).
- Côté client, rien à bâtir : la carte montre `placed` et « Voir la
  commande », comme une conversion automatique.

## 4. Ce qui n'est pas fait ici

- **La quantité au prévisionnel** pendant le rattrapage : Hugo a choisi la
  liste seule.
- **Après le jour de service**, une colonne manquée ne s'affiche plus ; elle
  reste manquée.
- **Le client** n'est pas prévenu par e-mail (Q8 et décision du rappel).

## 5. Lots

| Lot    | Contenu                                                                                                                          | Migration |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **R1** | Lecture `UnroutedMissedColumns`, route de la liste, `recover` sur l'agrégat, port `PlannedColumnRecovery` ; tests trois niveaux  | —         |
| **R2** | Brouillon et commande portant `plannedColumnId`, « Reprendre en saisie » (refus si brouillon), reprise dans la transaction ; e2e | —         |
| **R3** | Écran de la liste dans Commandes, bouton, liens des cloches                                                                      | —         |

e2e attendue en R2 : manquée → reprise en saisie → passée → colonne `placed`
avec `order_id` ; reprise deux fois refusée ; jour changé refusé ; brouillon d'un collègue
refusé ; détachée, la commande passe et la colonne reste manquée ; une société ne voit ni ne reprend la colonne d'une autre.
