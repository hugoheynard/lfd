# Le circuit du jour J — commander pour aujourd'hui, sur le stock de la vitrine

> **Doc d'état, au présent.** Elle remplace le plan du circuit (lots L1 à L7,
> L2b, L7b et leurs restes, bâtis le 2026-11-02 ; L1–L7 en production depuis le
> 2026-11-02), supprimé une fois bâti — son contenu, ses quatre contradictions
> de `vitruve` et ses lots restent dans l'historique git. Les chemins
> `fichier:ligne` ont été ouverts le 2026-11-02.
>
> **État : implémenté.** Touche l'**argent** et un **stock**. Ce qui reste est
> au §11.

## 1. Le modèle — une phrase

**Demain se commande avant l'heure limite ; aujourd'hui se prend dans le
stock** ([`schema-des-reglages.md`](schema-des-reglages.md) §0, Hugo,
2026-10-21). L'heure limite protège le plan du fournil ; une commande du jour
n'entre pas dans un plan déjà figé : elle puise dans ce qui est déjà en vitrine.

Une commande porte donc **d'où vient sa marchandise** : `orders.supply`,
`planned` (fabriquée pour elle) ou `shelf` (prise dans la vitrine). La marque
est décidée **par le serveur**, figée à la passation, sans setter ; ce n'est
pas un mode d'acheminement — une `shelf` est un **retrait**, ou une
**livraison** quand le commercial la saisit ainsi, et la file du comptoir, la
remise, le BL et la facture suivent ce mode. La vitrine où elle prend sa part
est figée en `orders.shelf_site_id` : le point de retrait, ou le point de
départ des tournées pour une livraison
(§ 8 bis).
`placed_off_plan` reste un simple badge et ne la remplace pas.

Trois portes sur le même circuit :

|              | Client en ligne (particulier, pro si ouvert)       | Pro au comptoir — « Retrait immédiat »         | Commercial — « Commande sur stock »                                             |
| ------------ | -------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| Qui passe    | le client                                          | l'équipe, depuis `/comptoir`                   | le commercial, depuis la saisie (au téléphone)                                  |
| Point        | celui qu'il choisit                                | celui ouvert dans la bande du comptoir         | celui qu'il choisit                                                             |
| Règlement    | carte en ligne (pro : selon son compte)            | au compte, ou lien de paiement (option admin)  | au compte, ou lien de paiement (tenu `shelf_hold_minutes`)                      |
| Créneau      | créneaux publics restants / fenêtre pro non finie  | aucune garde — le client est devant le vendeur | un créneau du point pas encore fini, ou « à partir de »                         |
| Remise       | au comptoir, geste normal                          | aussitôt : « Valider et remettre »             | au comptoir, geste normal, à l'heure dite                                       |
| Acheminement | retrait seulement (livraison du jour hors circuit) | retrait                                        | retrait, ou livraison prise sur la vitrine du point de départ (créneau à venir) |
| Sans stock   | particulier : sur option, par point ; pro : jamais | si le point « vend sans le stock reçu »        | si la vitrine source « vend sans le stock reçu » (Hugo, 2026-12-13)             |

Le retrait immédiat **n'est pas un type de commande** (Hugo, 2026-11-02) :
c'est un raccourci qui pré-règle une `shelf` et pose
`orders.entry_shortcut = immediate_pickup`, pour compter combien de fois il a
servi et pour quelle clientèle (croisée avec `orders.clientele`, déjà figée).

Le **retrait boutique sur stock** n'en est pas un non plus (Hugo, 2026-11-29) :
le client a appelé, le commercial met de côté sur la vitrine d'un point ce
qu'il viendra retirer aujourd'hui. Aucun raccourci n'est posé : une `shelf`
dont `orders.entry_origin = commercial` le désigne, et lui seul (le Retrait
immédiat est toujours `counter`, `isCounterEntry`). Le jour est imposé ;
l'heure se pose par un créneau à venir, ou « à partir de » une heure jusqu'à
la fermeture du point (`fromTimeWindowOf`, une fenêtre que `windowFitsPickup`
accepte déjà). Le choix n'existe qu'à la saisie d'une commande neuve, hors du
comptoir (`shelfOffered` d'`acheminement-commande`).

## 2. Le circuit d'une commande sur stock

```mermaid
sequenceDiagram
    autonumber
    participant C as Client ou vendeur
    participant P as Passation (orders)
    participant S as Stock du jour (resupply)
    participant H as Retrait (handover)
    participant E as Expiration
    C->>P: commande pour aujourd'hui, au point
    P->>P: ShelfCircuit.decide, shelf si plan d'aujourd'hui arrêté
    P->>P: gardes du circuit, clientèle puis créneau restant
    P->>S: ShelfStockLock (jamais avec le verrou de journée)
    S-->>P: reste = reçus réceptionnés − prélèvements shelf
    alt reste insuffisant
        P-->>C: 409 orders.shelf.stock_short, intention Stripe annulée
    else reste suffisant
        P->>P: bon de fidélité, puis la commande (COMMIT relâche le verrou)
        P-->>C: commande placed, supply shelf
    end
    opt non réglée au-delà de shelf_hold_minutes
        E->>P: annulation, la part revient au stock
    end
    opt modification (au compte, pas encore remise)
        C->>P: lignes et quantités
        P->>S: verrou du stock, seules les hausses se jugent
    end
    C->>H: remise au comptoir (geste normal ou Valider et remettre)
    H-->>P: OrderHandedOver, BL créé, règlement au compte clos
```

Ce que la marque change **et ne change pas** :

```mermaid
flowchart LR
    O[commande shelf, statut placed] -->|notFromStock| X[absente du fournil et du transport]
    X --- X1[fiche, retirage, rattrapage, prévisionnel]
    X --- X2[dossier du jour, échéances du four]
    X --- X3[arrivée et manifeste des transferts, balayage des règlements]
    O --> Q[file du comptoir et remise]
    O --> SV[Supervision, en Retrait, badge Sur stock]
    O --> F[facture du mois et prélèvement]
    O --> D[prélèvement du stock du jour]
```

## 3. Le stock du jour

- **Le stock est le réassort reçu** au point ce jour-là (reçus
  **réceptionnés** seulement), corrigé par le comptoir. Sans reçu, il n'y a
  pas de stock : aujourd'hui n'est pas proposé — **jamais un stock inventé**
  (Q4, 2026-10-21). La réception est décrite dans
  [`../reassort-boutiques/README.md`](../reassort-boutiques/README.md).
- **Le reste** = reçus réceptionnés − lignes des commandes `shelf` du jour au
  point, statut ni `draft` ni `cancelled`. Une commande au paiement en cours
  ou refusé **compte** jusqu'à son annulation par l'expiration.
- **Par (article, unité)**, jamais pièces et grammes ensemble : un article au
  poids a un stock en **grammes** entiers (Hugo, 2026-11-02 : « un article au
  poids doit avoir un stock au poids »). L'unité est figée sur les lignes de
  demande, de reçu, du fournil et du colisage ; le réassort au poids traverse
  fournil, colisage et transfert ([`../pricing/vente-au-poids.md`](../pricing/vente-au-poids.md)).
- **Un seul calcul** : `estimateStock(receipts, draws)` reste pure
  (`lafoliecoffee/resupply/domain/estimated-stock.ts:46`) ; `DayShelfStock`
  (`lafoliecoffee/resupply/application/day-shelf-stock.ts:19`) est le seul endroit qui
  lui passe les prélèvements, lus par le port `ShelfDrawsReader`
  (`lafoliecoffee/resupply/domain/shelf-draws.reader.ts:24`), déclaré par le réassort et
  implémenté par les commandes (`lafoliecoffee/orders/infrastructure/prisma-shelf-draws.reader.ts:25`),
  relié par `apps/lfd-api/src/appBootstrap/wiring/lafoliecoffee/shelf-draws-feed.module.ts` (2026-11-03).
- **Toute baisse d'une quantité reçue** (corriger une ligne réceptionnée,
  corriger ou retirer une ligne du réassort sans commande) passe par
  `ReceivedStockLowering.lower` (`lafoliecoffee/resupply/application/received-stock-lowering.ts:34`),
  sous le verrou, et refuse de descendre sous le déjà-pris.

## 4. Le verrou, et pourquoi il n'interbloque pas

- `ShelfStockLock` (`lafoliecoffee/resupply/domain/shelf-stock-lock.ts:18`), propriété
  du réassort ; adaptateur `PrismaShelfStockLock`
  (`lafoliecoffee/resupply/infrastructure/prisma-shelf-stock-lock.ts:27`) :
  `pg_advisory_xact_lock` par (jour, point), relâché au `COMMIT` — la forme de
  `lafoliecoffee/accounting`.
- **Le verrou du stock et le verrou de journée du fournil ne sont jamais tenus
  ensemble.** La passation choisit l'un OU l'autre selon la marque
  (`OrderDrafting.holdSupply`, `order-drafting.service.ts:280`), en premier
  dans `persist`, avant le bon de fidélité ; la révision aussi
  (`OrderRevising.holdSupply`, `order-revising.service.ts:274`, après le verrou
  de la ligne `orders`). L'arrêt du plan, le retirage et le lancement d'un
  réassort ne prennent pas le verrou du stock. La règle est écrite dans le
  JSDoc des deux ports, et une e2e passe une `shelf` pendant qu'une autre
  transaction tient la journée.

## 5. La passation

- **Qui décide `shelf`** — `ShelfCircuit.decide`
  (`lafoliecoffee/orders/application/services/shelf-circuit.service.ts:71`) :
  - un **client** (particulier, invité, pro en ligne) pour **aujourd'hui** sur
    un plan **arrêté** → `shelf` ; plan ouvert ou rouvert → `planned`, le
    fournil la prend (l. 81 ; confirmé par Hugo le 2026-11-02) ;
  - l'**équipe** : ce que l'écran envoie (`supply`, champ facultatif de
    `adminPlaceOrderPayloadSchema` et de `orderQuotePayloadSchema`, absent =
    `planned`).
- **L'agrégat porte l'invariant** (`ensureSupplyFits`,
  `lafoliecoffee/orders/domain/services/order-supply-rules.ts:25`) : une `shelf` est un
  retrait, pour **aujourd'hui** (reçu en paramètre), à un point.
- **Les gardes se séparent sur la marque** dans `OrderDrafting.draft`
  (`order-drafting.service.ts:157-176`, `:253-261`) :

  | Garde                                       | `planned` | `shelf`                                            |
  | ------------------------------------------- | --------- | -------------------------------------------------- |
  | jour ouvert / plan arrêté (`ensureDayOpen`) | oui       | non — remplacée par la clientèle (`sameDayOpenTo`) |
  | heure limite, dérogation, surtaxe           | oui       | non — remplacée par le créneau restant             |
  | verrou de journée du fournil                | oui       | non                                                |
  | reste sous `ShelfStockLock`                 | —         | oui (`ensureShelfStockCovers`)                     |

- **La clientèle** : `sameDayDoorOf` / `sameDayOpenTo`
  (`packages/contracts/backoffice/src/same-day-doors.values.ts:24`, `:40`) — trois portes :
  particulier, pro en ligne, comptoir. 🔴 **Le comptoir est toujours ouvert
  à une commande sur stock** (Hugo, 2026-11-26) : le « Retrait immédiat »
  est le recours de l'équipe pour les cas particuliers, et
  `ShelfCircuit.refusalFor` ne lit pas le réglage pour la porte `counter`.
  Le réglage « pros » ne garde plus, côté équipe, que la commande
  **programmée** pour aujourd'hui (`OrderPlanGate`).
- **Le créneau à venir** : `ensureShelfSlotAhead`
  (`lafoliecoffee/orders/domain/services/shelf-slot.ts`) — la saisie du
  commercial (origine `commercial`) porte un créneau dont la FIN est après
  maintenant ; un créneau en cours passe. Le comptoir n'a aucune garde, le
  client en ligne a celle de sa porte. Appelé par `OrderDrafting.ensureCircuit`,
  donc aussi par l'estimation de la saisie, qui le rend en refus. En
  révision, un créneau qui **change** se juge pareil, pour tous
  (`ShelfRevising.hold`).
- **Le créneau restant** : `pickupLeftToday`
  (`lafoliecoffee/orders/domain/services/shelf-circuit.ts:37`) — créneaux publics et
  fermetures pour le particulier (un créneau dont le début est après
  maintenant), fenêtre pro non finie pour le pro en ligne, aucune garde au
  comptoir. Un site sans créneau ni fenêtre pour cette clientèle ne propose
  pas aujourd'hui.
- **Le reste** : `ensureShelfStockCovers` (même fichier, l. 153) — par article
  et unité ; un article absent du stock vaut 0, d'où le refus du **panier
  mixte**. Un refus annule l'intention Stripe sur les trois portes
  (`place-order.handler.ts:244`, `place-shop-order.handler.ts:237`,
  `staff-order-placement.ts:228`).
- **Le pro sans crédit, au comptoir** (Q7) : une `shelf` au lien de paiement
  d'un payeur sans crédit est refusée si le réglage dit « refuser » ; « lien
  de paiement » la laisse passer, en attente de règlement. Au compte, la règle
  générale tient (`AccountSettlementNotGrantedError`).
- **Le devis** dit « ouvert, sans heure » pour une `shelf`.

## 6. L'expiration et l'annulation

- **La tenue** : au-delà de `shelf_hold_minutes`, l'expiration annule une
  `shelf` non réglée qui porte une intention de paiement — client **ou**
  équipe au lien (Hugo, 2026-11-02) — et sa part revient
  (`unsettledShelfOrderWhere`, `lafoliecoffee/orders/infrastructure/unsettled-shop-order.where.ts:42`).
  Une commande au compte n'a pas d'intention : elle n'y entre jamais. Les
  commandes boutique fabriquées gardent leurs 30 minutes.
- Le balayage des règlements à la clôture ignore les `shelf` (`notFromStock`).
- **L'annulation** d'une `shelf` ne traverse pas le guichet du fournil
  (`OrderWorkshopWithdrawal`, `CancellationSubject.supply`) : elle ne fut
  jamais inscrite ; la part revient en retombant hors des prélèvements.

## 7. La modification

Hugo, 2026-11-02 : « je voudrais pouvoir modifier les commandes prises sur la
vitrine ».

- **Lignes et quantités seulement.** Le mode, la journée et le point sont
  refusés par l'agrégat (`ensureShelfKeepsRoute`,
  `order-supply-rules.ts:73`, `orders.revise.shelf_route`) : le stock d'un
  autre point est un autre stock, changer de point c'est annuler et refaire.
- **Gardes du circuit** (`ShelfRevising`,
  `lafoliecoffee/orders/revision/application/services/shelf-revising.service.ts:37`) : la porte de
  qui modifie, le créneau restant, et la journée qui doit être aujourd'hui
  (`orders.shelf.not_today`).
- **Ni note au fournil ni suivi des BL** : `ReviseOrderHandler` les saute pour
  une `shelf` (`revise-order.handler.ts:105`, `holdSupply`).
- **Le reste rejugé sous le verrou** (`ensureShelfRevisionCovered`,
  `shelf-circuit.ts:184`) : seules les **hausses** se jugent.
- **La limite acceptée** (Hugo, 2026-11-02) : une `shelf` réglée par carte ne
  se modifie pas (M1, `orders.revise.card_settled`) — elle s'annule et se
  refait. Une `shelf` remise ne se modifie plus.
- Les écrans lisent le verdict `revisabilityOf` : bloc `shelf_closed` pour
  l'équipe, code `too_late` pour le client.

## 8. Le comptoir — « Retrait immédiat » et « Valider et remettre »

```mermaid
sequenceDiagram
    autonumber
    participant V as Vendeur
    participant O as POST /admin/orders
    participant R as POST /admin/handover/manual/:orderNumber
    participant B as GET BL de transport
    V->>O: supply shelf, entryShortcut immediate_pickup, settlement
    O-->>V: commande placed
    V->>R: remise saisie (manual)
    alt remise refusée (lien non payé)
        R-->>V: Commande passée, mais pas remise, raison du serveur
    else remise faite
        R-->>V: OrderHandedOver, puis BL et clôture au compte
        loop jusqu'à six fois, une seconde
            V->>B: carrier.pdf
            B-->>V: 404 delivery_notes.counter.not_yet, ou le PDF
        end
    end
```

- **L'écran** (`apps/lfd-backoffice-frontend/src/app/commandes/nouvelle-commande/acheminement-commande/`) :
  « Retrait immédiat » à gauche, puis « Commande programmée » (Retrait,
  Coursier). Proposé seulement sous `/comptoir`, avec
  `handover_counter:write` et un point ouvert dans la bande. Le raccourci pose
  retrait, aujourd'hui, le point et le créneau en cours ; il n'entre pas dans
  le brouillon conservé.
- **Le catalogue réduit** au reste du point, lu par
  `GET /admin/resupply-receipts/:siteId/:day` (`stock[]` = `DayShelfStock`) ;
  une commande sur stock du commercial le lit par
  `GET /admin/orders/shelf-stock/:siteId`, sous `b2b_place_order:write` ; le panier refuse ce que la vitrine ne couvre pas, le serveur rejuge.
- **Un stock illisible ne bloque pas la vente** : la lecture est bornée à 8 s
  (`apps/lfd-backoffice-frontend/src/app/commandes/nouvelle-commande/bounded-read.ts`). Au-delà, ou sur un échec, tout le catalogue est proposé,
  la validation reste possible et le serveur juge le stock ; le panier et la
  page proposent « Relire le stock ». L'estimation, elle, est bornée à 15 s et
  retient la validation : sans total vu, rien ne part ; le panier propose
  « Recalculer ».
- **Sans le stock reçu, sur option** (Hugo, 2026-11-25) : un point réglé
  « vendre sans vérifier le stock reçu » (Réglages › Comptoir,
  `counter_stock_settings.immediate_without_stock`, désactivé par défaut)
  laisse passer au-delà du reste **toute saisie de l'équipe** : le Retrait
  immédiat du comptoir **et** la commande sur stock du commercial, en retrait
  ou en livraison (décidé par Hugo le 2026-12-13 — un seul réglage, lu sur la
  vitrine source `shelfSiteId`). La règle est `ShelfClaim.byStaff`
  (`entryOrigin` non nul). `ShelfCircuit` prend toujours le verrou du stock,
  mais ne juge plus le reste dans `hold`, `holdRevision` ni `stockShortfallOf`
  (port `CounterImmediateWithoutStock`). La commande reste une `shelf` : son
  prélèvement est compté et le reste du jour peut devenir **négatif** (la
  Supervision le montre). Ce réglage n'ouvre rien à la vente en ligne, qui a
  le sien (point suivant). L'écran l'apprend par `immediateWithoutStock`, servi par la
  vue de réception (comptoir) et par `GET /admin/orders/shelf-stock/:siteId`
  (commercial) : il propose alors tout le catalogue, sans borne au panier,
  avec un encadré qui le dit.
- **Le particulier en ligne, sans le stock reçu, sur option** (décidé par Hugo
  le 2026-12-26) : `counter_stock_settings.public_online_without_stock`, par
  point, désactivé par défaut, réglé dans Réglages › Commandes › Qui commande.
  Activé, `/fulfillment-days` propose aujourd'hui sans regarder le reste, la
  passation et la révision ne l'opposent plus (`ShelfCircuit.sellsWithoutStock`),
  et `/shelf-stock/today` rend `null` : rien ne borne les quantités. Le plan
  arrêté, le réglage « jour même » des particuliers et le créneau restant
  valent toujours. La vente reste comptée, le reste peut devenir négatif. Un
  **pro en ligne** reste toujours borné. ⚠️ Un client peut payer un article que
  le point n'a pas.
- **Le règlement pré-rempli** par le **payeur** : `settlesOnAccount`
  (`lafoliecoffee/account/application/queries/get-counter-customer.handler.ts:72`), la
  règle du serveur (`order-settlement.ts:125`). Aucun défaut serveur : la
  soumission exige un `settlement` explicite.
- **Le raccourci** n'est accepté qu'avec `supply: "shelf"` (`staffSupplyOf`,
  `order-supply-rules.ts:52`), sinon `orders.shelf.shortcut_off_shelf` (400).
- **La remise reste celle du bloc du retrait** : le commerce n'écrit jamais la
  remise. Le BL naît à la remise, le règlement au compte s'y clôt, la commande
  entre dans la facture du mois.
- **Le bon remis au client** : le BL **de transport**, non chiffré, qu'on
  tend et fait signer (articles, quantités, « Reçu par, le, signature ») —
  `POST /admin/counter/orders/:orderId/delivery-note/carrier.pdf`
  (`lafoliecoffee/delivery-notes/http/admin-counter-delivery-notes.controller.ts`),
  handler `get-counter-carrier-note-pdf.handler.ts`. ⚠️ **Décision du
  2026-11-03 (Hugo)**, qui revient sur celle du 2026-11-02 (BL client chiffré,
  `…/client.pdf`) : « respecter la même logique de chiffre qu'en livraison ».
  Le chiffré reste dans l'espace client et sur la fiche commande ;
  `…/client.pdf` du comptoir est retirée dans le même déploiement
  (pré-release) et répond 404. Même mur, même « pas encore », même trace
  d'impression qu'avant.
  sous `handover_counter:read`, sans numéro ; il sert le BL **remis** d'un
  **retrait** (`counterNoteReach`,
  `lafoliecoffee/delivery-notes/domain/services/counter-note-reach.ts:33`). Côté écran :
  `apps/lfd-backoffice-frontend/src/app/comptoir/counter-delivery-note.service.ts`.
- **Le badge « Sur stock »** : liste des Commandes, Supervision (colonnes
  Retrait / livraison et Colisage, par `DaySupervisionView.shelfOrderIds`).

## 8 bis. La commande sur stock du commercial — retrait ou livraison

### Partie 1 — l'explication simple

Un client pro appelle : « je passe à 16 h prendre dix croissants », ou
« livrez-les-moi cet après-midi ». Le commercial choisit **« Commande sur
stock »** dans la saisie, puis **Retrait** ou **Livraison** (décidé par Hugo
le 2026-12-13). Dans les deux cas la marchandise est déjà en vitrine : rien
ne passe au fournil ni au colisage. En livraison, elle est prise sur la
vitrine du **point de départ des tournées**, et le livreur la met dans le
camion sans bac — « jetée dans le camion » (Hugo, 2026-12-13).

Le **Retrait immédiat** reste le geste du comptoir : le client est devant,
la commande est remise aussitôt.

```mermaid
flowchart LR
  C["le commercial saisit une commande sur stock"] --> R{"retrait ou livraison"}
  R -->|"retrait"| V["vitrine du point choisi, créneau à venir ou à partir de"]
  R -->|"livraison"| D["vitrine du point de départ, créneau de zone à venir"]
  V --> Q["file du comptoir, Prête dès la saisie"]
  D --> T["tournée, arrêt En vrac, chargé sans bac"]
```

### Partie 2 — technique

- **Le choix à l'écran** : `acheminement-commande`
  (`apps/lfd-backoffice-frontend/src/app/commandes/nouvelle-commande/acheminement-commande/`),
  entrée `shelfOffered` — réservé à la saisie d'une commande neuve ; la
  conversion d'un reliquat et la modification montent le même composant sans
  prendre en vitrine. L'envoi porte `supply: "shelf"`, sans `entryShortcut`
  (`draft-payload.ts`). Le brouillon ne garde ni la nature ni le Total HT
  d'une prise en vitrine (`draftPretaxOf`), comme pour le Retrait immédiat.
- **La vitrine source** est figée en `orders.shelf_site_id`
  (migration `20261213120000_la_vitrine_d_une_commande_sur_stock`) ; la
  livraison sur stock est admise par `20261213140000_la_livraison_sur_stock`.
  Le point de départ est servi à la saisie par
  `GET /admin/orders/shelf-delivery-source`
  (`lafoliecoffee/orders/http/admin-shelf-delivery-source.controller.ts`), le
  reste de la vitrine par `GET /admin/orders/shelf-stock/:siteId`
  (`admin-staff-shelf-stock.controller.ts`), tous deux sous
  `b2b_place_order:write`. Le réglage « vend sans le stock reçu » de la
  vitrine source vaut pour toute commande sur stock saisie par l'équipe,
  retrait ou livraison (Hugo, 2026-12-13).
- **L'heure** : la garde du créneau fini est dans `OrderDrafting.ensureCircuit`
  et ne vise que l'origine `commercial` ; l'estimation la rend en refus. Le
  client en ligne garde `pickupLeftToday`, le comptoir n'a aucune garde.
- **Au comptoir** : la file porte `fromShelf: boolean` (`HandoverQueueEntry`) ;
  `counterReadyAtOf` (`apps/lfd-api/src/handover/domain/services/counter-readiness.ts`)
  dit qu'une commande prise en vitrine est prête dès sa saisie, ce qui donne
  « Prête » et impute un retard au client, pas à la cuisine. La coche par
  produit est dessinée par l'écran (`shelfPreparationOf`,
  `apps/lfd-backoffice-frontend/src/app/handover-shop/handover-detail/shelf-preparation.ts`),
  cochée d'office.
- **En livraison** : la livraison déclare `LooseLoadOrdersReader`
  (`apps/lfd-api/src/delivery/channels/commerce/loose-load-orders.reader.ts`),
  que le commerce implémente (`lafoliecoffee/orders/infrastructure/prisma-loose-load-orders.reader.ts`),
  relié dans `appBootstrap/wiring/delivery/delivery-feed.module.ts`. `looseLoadStateOf`
  (`delivery/domain/entities/departure-readiness.ts`) tient pour chargé l'arrêt
  d'une commande sur stock **sans bac** ; un bac déclaré quand même se charge
  comme les autres. L'écran de chargement affiche « En vrac — à mettre dans le
  camion » (`delivery/application/delivery-loading-view.ts`), et « Partir »
  ne bloque pas sur cet arrêt. Aucun geste ne trace que le livreur l'a prise :
  limite assumée « pour le moment » (Hugo, 2026-12-13). Les tournées ne
  servent pas encore (Hugo, 2026-12-13) : la commande part hors de l'outil.

### Reste à faire, et questions ouvertes

- « 30 min » est écrit en dur sous le règlement : le serveur ne sert pas
  `shelf_hold_minutes` à l'écran.
- Le geste « chargé en vrac » coché par le livreur ; une notification au
  bureau de livraison quand une livraison sur stock arrive après la
  composition ; la livraison du jour sur stock passée en ligne par le client ;
  le rattrapage de `shelf_site_id` sur les commandes anciennes, puis le retrait
  du repli `pickupAddress`.
- La préparation en boutique **au geste** : une table du retrait par produit
  préparé, un réglage « d'office » ou « au geste », le geste « Préparé » au
  comptoir. D'ici là, « Prête » dit que la part est comptée, pas que quelqu'un
  a mis le produit de côté : la caisse de la boutique peut encore le vendre.
- La commande **à produire** pour aujourd'hui reste refusée à l'équipe (le
  réglage « jour même », `OrderPlanGate.ensureNotTooSoon`, et l'heure limite,
  `OrderDrafting.ensureNotTooLate`) : elle demandera un geste nommé, sur le
  modèle de [`passer-outre-la-limite-d-un-produit.md`](passer-outre-la-limite-d-un-produit.md),
  et un plan à part.
- Questions ouvertes : au lien, garder la tenue de 30 min ou tenir jusqu'au
  créneau ? Un point sans reçu réceptionné : cacher le choix ou le montrer
  vide (il est montré, avec la raison) ? La vitrine source d'une livraison :
  le point de départ, imposé, ou un point choisi (ce serait un transfert) ?
  Sans tournée au dépôt, la commande reste « à répartir » : prévenir le
  commercial plutôt que refuser ?

## 9. La boutique

- **« Aujourd'hui » dans le choix du jour** quand `/fulfillment-days` le sert :
  plan d'aujourd'hui arrêté, clientèle ouverte, et au point un créneau restant
  **et** un reste positif pour **tout le panier** (port `ShelfTodaySites`,
  `lafoliecoffee/order-cutoffs/domain/shelf-today-sites.ts:29`, implémenté par
  `lafoliecoffee/orders/application/services/order-shelf-today-sites.ts`), sans heure
  (`orderUntil: null`). Le panier envoie tous ses SKU ; un panier mixte se voit
  proposer demain.
- **La clientèle se décide au serveur** : un client reconnu lit
  `GET /fulfillment-days/mine` (`lafoliecoffee/order-cutoffs/http/my-fulfillment-days.controller.ts:17-22`,
  société par `@ActingCompany()`) ; l'anonyme lit `GET /fulfillment-days`
  (`fulfillment-days.controller.ts:34-51`).
- **Le reste sur la vignette** : `GET /shelf-stock/today?pickupAddressId=…&audience=…`
  (`lafoliecoffee/orders/http/shelf-stock-today.controller.ts:25-31`, public, throttlé) et
  `GET /shelf-stock/today/mine?pickupAddressId=…`
  (`my-shelf-stock-today.controller.ts:16-20`, muré). Contrat
  `packages/contracts/shop/src/shelf-stock-today.ts` : `{ sku, saleUnit, left }[]`,
  vide à chaque refus (plan non arrêté, porte fermée, plus de créneau),
  réduit aux articles servis à l'appelant (`shelfLeftFor`,
  `lafoliecoffee/orders/domain/services/shelf-left-today.ts:27`).
- **À l'écran** : `ShelfStockToday`
  (`apps/lfc-ecommerce-frontend/src/app/client/shop/shelf-stock-today.store.ts`)
  ne lit que si le retrait choisi vise un point pour aujourd'hui ; la vignette
  et la fiche disent « Plus que 3 aujourd'hui » / « Plus que 1,2 kg
  aujourd'hui », grisent « Épuisé pour aujourd'hui » ; le panier refuse
  au-delà du reste. Un refus `orders.shelf.*` relit les jours et le reste.
- **La limite propre d'un article ne ferme pas aujourd'hui sur stock** :
  `servedFromShelf` (`client/shop/service-day-notice.rules.ts`) reconnaît ce jour
  à `orderUntil: null`. Le panier et la page d'une opération (`booking-pickup`)
  n'y opposent aucune limite, comme la passation ; les jours suivants, qui se
  fabriquent, la gardent.

## 10. Réglages, refus, lecteurs

### Réglages — Réglages › Commandes › Qui commande

Colonnes de `order_cutoff_settings` (migration `20261102200000_les_reglages_du_jour_j`,
`prisma/schema/public/settings.prisma:373-381`), droit `lfc_order_settings`,
carte `apps/lfd-backoffice-frontend/src/app/reglages/commandes/same-day-circuit-card/`,
posée sur la page « Qui commande » (`reglages/commandes/ordering-grid-page/`) :

| Colonne                                                  | Sens                                                                                           | Défaut   |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------- |
| `same_day_public_allowed`                                | les particuliers commandent pour aujourd'hui                                                   | `false`  |
| `same_day_public_selection_only`                         | les particuliers en ligne ne commandent pour aujourd'hui que la sélection                      | `false`  |
| `same_day_public_operation_keys`, `same_day_public_skus` | cette sélection : des opérations, des articles                                                 | vides    |
| `same_day_pro_allowed`                                   | les pros aussi — programmée par l'équipe sans l'option ; le « Retrait immédiat » ne le lit pas | `false`  |
| `same_day_pro_online`                                    | un pro le fait aussi en ligne                                                                  | `false`  |
| `same_day_pro_without_credit`                            | pro sans crédit au comptoir : `refuse` / `payment_link`                                        | `refuse` |
| `shelf_hold_minutes`                                     | tenue du stock par un paiement en cours, bornée de 5 à 120                                     | 30       |

`same_day_allowed` est une **colonne morte** (tranché par Hugo le 2026-11-02) :
elle reste en base, aucune décision ne la lit
([`reglages-generaux.md`](reglages-generaux.md) §1, §4).

### La sélection du jour même des particuliers

Décidé par Hugo le 2026-12-26. « Particuliers : commander pour aujourd'hui »
vaut pour tout ce qu'ils peuvent commander, ou **seulement pour une sélection** :
des opérations, des articles désignés un par un, ou les deux.

- **Une opération choisie suit sa propre liste d'articles**, et n'ouvre
  aujourd'hui que tant qu'elle prend des commandes et que c'est un de ses jours
  de retrait. Finie, ses articles en sortent d'eux-mêmes, sauf ceux désignés un
  par un.
- **Hors sélection**, un article reste en vente à partir de demain. S'il est au
  panier, toute la commande passe à demain, et la boutique nomme l'article.
- **La vente en ligne sans le stock reçu** (⑧) ne vaut donc, pour aujourd'hui,
  que pour la sélection.
- **Les pros et l'équipe** ne la lisent pas.

```mermaid
flowchart LR
  P["Panier d'un particulier, pour aujourd'hui"] --> O{"Jour même ouvert ?"}
  O -- non --> D["À partir de demain"]
  O -- oui --> S{"Tous les articles<br/>dans la sélection ?"}
  S -- non --> D
  S -- "oui, ou pas de sélection" --> R["Suite : plan, créneau, stock ou ⑧"]
```

Une seule réponse, `SameDayArticles.openTo`
(`lafoliecoffee/order-cutoffs/application/same-day-articles.service.ts`), lue par :

| Lecteur                                      | Ce qu'il en fait                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /fulfillment-days`                      | repousse la journée et rend `notToday`, les SKU en cause, seulement si aujourd'hui aurait été servi sans eux |
| `GET /shelf-stock/today`                     | tait un article hors sélection ; sous ⑧ la réponse reste `null`, et c'est la journée qui repousse le panier  |
| la passation (`OrderDrafting.ensureCircuit`) | refuse, que la commande soit fabriquée ou prise sur la vitrine                                               |
| la révision par le client                    | juge les seuls articles ajoutés, ou tous si la journée devient aujourd'hui                                   |

Une sélection vide est refusée, comme un ajout que les particuliers ne peuvent
pas acheter (`KnownSameDaySelection`). Un article disparu depuis du catalogue
n'empêche pas de modifier le reste.

### Refus nommés

| Code                                  | Statut | Cas                                                                           |
| ------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `orders.same_day_closed`              | 409    | la clientèle n'a pas le jour même                                             |
| `orders.same_day_article_closed`      | 409    | un article du particulier est hors de la sélection du jour même               |
| `orders.shelf.no_pickup_left`         | 409    | plus de créneau aujourd'hui au point                                          |
| `orders.shelf.stock_short`            | 409    | la vitrine ne couvre pas (passation ou hausse en révision)                    |
| `orders.shelf.slot_past`              | 409    | le commercial pose un créneau déjà fini, ou une révision y déplace le retrait |
| `orders.shelf.without_credit`         | 409    | pro sans crédit, réglage « refuser »                                          |
| `orders.shelf.not_pickup`             | 400    | une `shelf` qui n'est pas un retrait                                          |
| `orders.shelf.not_today`              | 400    | une `shelf` d'un autre jour                                                   |
| `orders.revise.shelf_route`           | 400    | changer mode, journée ou point d'une `shelf`                                  |
| `orders.shelf.shortcut_off_shelf`     | 400    | le raccourci sur une commande programmée                                      |
| `resupply.receipt.below_shelf_draws`  | 409    | baisser un reçu sous ce qui a déjà été pris                                   |
| `delivery_notes.counter.not_yet`      | 404    | remise attestée, BL pas encore écrit — l'écran réessaie                       |
| `delivery_notes.counter.out_of_reach` | 404    | le bon n'est pas celui d'un retrait remis                                     |

Définis dans `lafoliecoffee/orders/domain/errors/shelf-circuit-errors.ts`,
`shelf-order-errors.ts`, `same-day-order-closed.error.ts`,
`same-day-article-closed.error.ts`,
`lafoliecoffee/resupply/domain/resupply-receipt-errors.ts:183` et
`lafoliecoffee/delivery-notes/domain/errors/delivery-note-errors.ts:219-234`.

### Les lecteurs d'une journée

Le filtre est **un seul**, dans `lafoliecoffee/orders/infrastructure/plan-filter.ts` :
`notFromStock()` (l. 86) versé dans `planWhere()` (l. 53) et dans
`productionWhere()` = `settlementWhere` + `notFromStock` (l. 98).

- **L'ignorent** : fiche d'atelier, compte à produire, retirage, réassort
  lancé, alerte de rattrapage, prévisionnel (par `planWhere`) ; dossier du
  jour, échéances du four, arrivée des transferts (par `productionWhere`) ;
  rattachement et manifeste des transferts, balayage des règlements (par
  `notFromStock`). Le colisage ne la voit pas : il lit les faits de l'arrêt et
  du retirage.
- **La voient telle quelle** : remise, rappels au client, facture et
  prélèvement, listes du staff et du client.
- **La file du comptoir** la marque `fromShelf` (lu par
  `PrismaHandoverQueueReader`, en égalité sur `supply`) et la dit **prête dès
  sa saisie** : ses produits sont préparés en boutique, d'office à la saisie
  aujourd'hui (`counterReadyAtOf`, `handover/domain/services/counter-readiness.ts`).
  Elle se lit donc « Prête », avec l'étiquette « Sur stock », et un client en
  retard est un retard du client (`causeOf`), au comptoir comme à la
  Supervision. La fiche montre une barre « Vitrine » et une coche par produit
  (`shelfPreparationOf`, `handover-shop/handover-detail/shelf-preparation.ts`) ;
  le geste réel par produit est au reste à faire.
- **La voient autrement** : la Supervision, qui la montre à l'étape **prête**,
  jamais en attente ni « attend le four ».

E2E : `apps/lfd-api/test/shelf-order-readers.e2e-spec.ts`,
`shelf-order-placement.e2e-spec.ts`, `shelf-stock.e2e-spec.ts`,
`shelf-stock-weight.e2e-spec.ts`, `shelf-stock-today.e2e-spec.ts`,
`counter-immediate-pickup.e2e-spec.ts`, `commercial-shelf-pickup.e2e-spec.ts`,
`resupply-village-flow.e2e-spec.ts`.

### Migrations

`20261102100000_d_ou_vient_la_marchandise` (`orders.supply`,
`orders.entry_shortcut`, CHECK `orders_entry_shortcut_on_shelf`),
`20261102200000_les_reglages_du_jour_j`, `20261102210000_le_reassort_au_poids`,
`20261102220000_le_reassort_au_poids_au_fournil`,
`20261102230000_le_reassort_au_poids_au_colisage` — toutes additives, chacune
avec son retour dans `prisma/rollback/`.

## 11. Reste à faire

- **M2** — modifier une `shelf` payée par carte (complément ou remboursement
  partiel Stripe). D'ici là, elle s'annule et se refait.
- **Le texte de vignette** d'une promotion « dans le prix affiché » à côté de
  la mention du reste.
- **La facture « Remise client »** pour une commande remise au comptoir.
- **Le rayon pro sans connexion** lit encore son libellé propre, pas le
  libellé commun.
- ~~**`PackingStock.release`** ne prend pas l'unité~~ — fait le 2026-11-02
  (commit à venir) : `release(quantity, unit)`, l'unité de la ligne du bon.
- **La route publique `/fulfillment-days`** accepte encore `audience=public`
  d'un pro (`fulfillment-days.controller.ts:21,48`) : un pro qui ne passe pas
  par `/mine` lit le réglage des particuliers ; la passation tranche.
- Non couvert : les abonnements ne passent pas par `OrderDrafting` et n'ont
  pas été ouverts pour aujourd'hui ; la vue détail `AdminOrderView` ne porte
  pas `supply`.

- **La préparation en boutique, au geste** (§ 8 bis) : une table du retrait par produit préparé, un réglage « d'office »
  ou « au geste », le geste « Préparé » au comptoir. D'ici là, « Prête » dit
  que la part est comptée, pas que quelqu'un a mis le produit de côté : la
  caisse de la boutique peut encore le vendre.

## 12. Hors périmètre

- Le stock en temps réel (ventes en caisse sans commande).
- La livraison le jour même.

## 13. Les documents voisins

- [`schema-des-reglages.md`](schema-des-reglages.md) — le modèle des réglages
  de commande.
- [`reglages-generaux.md`](reglages-generaux.md) §4 — le jour même, réglé sur la page « Qui commande ».
- [`../reassort-boutiques/README.md`](../reassort-boutiques/README.md) — le
  réassort, d'où vient le stock du jour.
- [`../fournil/arret-du-plan.md`](../fournil/arret-du-plan.md) — l'arrêt qui
  fait basculer aujourd'hui sur le stock.
- [`../commandes/reglement/commande-carte-reglee.md`](../commandes/reglement/commande-carte-reglee.md)
  §4.4 — une commande non réglée n'entre pas dans la file.
- [`../comptoir/architecture-commande-au-comptoir.md`](../comptoir/architecture-commande-au-comptoir.md)
  — la saisie au comptoir.
