# Le colisage — le bloc `packing`

> **Référence, état du code au 2026-10-05** (après `753f3e4f8`, K3c). Écrite en
> relisant `apps/lfd-api/src/packing/`, `production/channels/packing/`,
> `packing/channels/delivery/`, `prisma/schema/packing.prisma` et l'écran
> `apps/lfd-backoffice-frontend/src/app/production/colisage/`. Elle remplace
> les quatre plans du chantier (domaine, bacs au colisage, poste, « + » qui
> choisit un bac), retirés le même jour.
>
> ⚠️ Le code cite encore les paragraphes de ces plans (« K2b », « §12.2 »,
> « §17.6 »…). Ils vivent dans l'historique git :
> `git show a03a95f50:documentation/colisage/plan-domaine-colisage.md`, et de
> même au commit `a03a95f50` pour les trois autres (`plan-les-bacs-au-colisage`,
> `plan-poste-de-colisage`, `plan-le-plus-choisit-un-bac`). Ce document-ci dit
> ce qui existe ; eux disent pourquoi.

## 1. Le rôle du bloc

Le colisage met les commandes d'une journée **dans leurs contenants** : des
**bacs** pour une livraison, des **sacs** pour un retrait au comptoir. C'est
une **balance** : d'un côté ce que le fournil a sorti du four et remis au
colisage, de l'autre le bon de commande. Quand toutes les lignes d'une
commande sont réparties, le coliseur la **ferme** (« déclarer prête ») et le
commerce la passe `ready`.

Ce que le colisage ne fait pas :

- **produire** — c'est le fournil (`production/`), qui lui remet les pièces ;
- **tenir les bacs physiques** — code court, QR, étiquette, chargement,
  départ : c'est la livraison (`delivery/`). Le colisage tient le **contenu**
  des contenants, la livraison tient le **bac** ;
- **remettre la marchandise** — c'est le retrait (`handover/`).

Le bloc vit dans `apps/lfd-api/src/packing/`, son schéma Postgres est
`packing`, et **personne ne l'importe** : il n'expose que ce que déclarent
les canaux des autres (CLAUDE.md §3).

## 2. Les frontières

```mermaid
flowchart LR
  PROD["production<br/>(le fournil)"]
  PACK["packing<br/>(le colisage)"]
  DELIV["delivery<br/>(la livraison)"]
  B2B["b2b<br/>(le commerce)"]
  BOOT["appBootstrap"]

  PROD -- "faits outbox<br/>packing_list_drawn<br/>handed_to_packing<br/>return_requested" --> PACK
  PACK -- "fait outbox<br/>packing.returned" --> PROD
  PACK -- "fait outbox<br/>packing.order_packed" --> B2B
  PACK -. "lit par production/channels/packing/<br/>QualityHeldOrdersReader<br/>PlannedDestinationsReader" .-> PROD
  PACK -. "implémente PackedOrdersReader<br/>PackingDayVersionReader" .-> PROD
  DELIV -. "implémente BinDesk<br/>(packing/channels/delivery/)" .-> PACK
  PACK -. "implémente ContainerManagedOrders" .-> DELIV
  BOOT -- "relie les ports" --> PACK
```

| Canal                          | Déclaré par | Ce qu'il porte                                                                                                                                              | Implémenté par                                                                                  |
| ------------------------------ | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `production/channels/packing/` | le fournil  | les cinq faits (§2.1), et les lecteurs `QualityHeldOrdersReader`, `PlannedDestinationsReader` (que le colisage lit)                                         | le fournil (`appBootstrap/wiring/production/packing-feed.module.ts`)                            |
| idem                           | le fournil  | `PackedOrdersReader` (« cette commande est-elle colisée ? », pour l'état du jour et le contrôle qualité) et `PackingDayVersionReader` (la version du poste) | le colisage (`PrismaPackedOrdersReader`, `PrismaPackingDayVersionReader`)                       |
| idem                           | le fournil  | `ArrestedPlanHold` (2026-11-02) : le verrou PARTAGÉ de la journée, tenu jusqu'au `COMMIT` du geste ; rend « le plan est-il arrêté ? »                       | le fournil (`PrismaArrestedPlanHold`, relié par `packing-feed.module.ts`)                       |
| `packing/channels/delivery/`   | le colisage | `BinDesk` : déclarer, annuler, partager un bac ; proposer ; contenances ; moitiés libres ; `assertAtHand` (aucun bac chargé ni tournée partie) ; `liveBins` | la livraison (`DeliveryBinDesk`, `appBootstrap/wiring/packing/packing-delivery-feed.module.ts`) |
| idem                           | le colisage | `ContainerManagedOrders` : l'annulation d'un bac par la livraison refuse une commande que le colisage tient (seule route restante depuis le 2026-10-10)     | le colisage (`PrismaContainerManagedOrders`)                                                    |

`production → packing` et `packing → delivery` restent interdits : le fournil
publie sans savoir qui écoute, et le colisage déclare `BinDesk` sans savoir qui
le branche. `BinDesk` rejoint la transaction de l'appelant : déclarer un bac et
ouvrir le contenant se font dans la même unité de travail.

**Le plan tenu contre la réouverture** (audit du réassort, 2026-11-02). Six
gestes font « commencer » une journée au sens de `DayPackingProgressReader`, et
chacun appelle `ArrestedPlanHold.hold(jour)` en **premier** dans son unité de
travail, avant tout verrou de ligne et toute écriture
(`apps/lfd-api/src/packing/application/arrested-plan-support.ts`) : ouvrir un contenant (sac ou
bac), appliquer « Proposer » (il ouvre des bacs), mettre au bac, fermer le bac
(« Déclarer prête »), saisir une ligne de réassort, clore une fiche de
réassort. Plan rouvert : refus `packing.plan_reopened` (409), rien d'écrit —
« réarrêtez la journée, puis recommencez ». Déplacer, retirer d'un contenant,
l'annuler ou rouvrir un bac ne le tiennent pas : ils ne font rien commencer.
« Compter des contenants » n'a plus de geste depuis K3c (`counted` est en
lecture seule). Aucun de ces gestes n'appelle ensuite un geste du fournil qui
prendrait le verrou exclusif (vérifié le 2026-11-02 : ils n'appellent que
`BinDesk`, la livraison, et publient par la boîte d'envoi). Le refus vit dans
l'application, pas dans `PackingSheet` : l'état du plan est au fournil.

L'abonné à la réouverture (`OnProductionDayReopened`) tient le même verrou
avant de retirer quoi que ce soit, et ne retire rien si le plan est de nouveau
`arrested` (audit final du réassort, 2026-11-03 ; e2e
`reopened-fact-rearrest-race`).

**Le bac tenu pendant qu'on le remplit** (audit final du réassort,
2026-11-03). Mettre au bac et déplacer vers un contenant à bac demandent
`BinDesk.holdLiveBin` : la livraison verrouille le bac (la tournée en partage,
puis le bac — l'ordre de son annulation) jusqu'au `COMMIT` du geste, et le
relit. `liveBins` reste une lecture sans verrou, pour le poste. Aucun chemin
d'aujourd'hui n'annule un bac du colisage sans le verrou de sa feuille
(vérifié le 2026-11-03 : l'annulation par la route de la livraison refuse une
commande gérée au colisage) : c'est une défense en profondeur, comme
`liveBins` avant elle.

### 2.1 Les faits

Tous passent par la boîte d'envoi, et leurs abonnés sont des
`@DurableHandler` — un redémarrage ne perd rien, et une même clé ne s'applique
qu'une fois.

| Fait                             | Publié par | Quand                                                                  | Abonné                                                                           |
| -------------------------------- | ---------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `production.packing_list_drawn`  | fournil    | la clôture de la journée : une commande, ses lignes, son échéance      | `OnPackingListDrawn` — crée la `packing_order` et ses lignes                     |
| `production.handed_to_packing`   | fournil    | une fournée sort du four : des pièces sont remises au colisage         | `OnHandedToPacking` — `received` de la réserve, un reçu par remise               |
| `production.return_requested`    | fournil    | une fournée remise est annulée ou décochée                             | `OnReturnRequested` — rend ce qui n'est pas au bac (`PackingReturnDesk`)         |
| `packing.returned`               | colisage   | la réponse à une demande de retour (rendu, éventuellement `0`)         | `OnPackingReturned` (fournil)                                                    |
| `packing.order_packed`           | colisage   | une commande est fermée — clé `packing.order_packed:<orderId>`         | `OnPackingOrderPacked` (commerce) — `markReady`                                  |
| `production.resupply_list_drawn` | fournil    | l'arrêt du plan : un réassort d'un point **servi par transfert** (R3b) | `OnResupplyListDrawn` — crée la `packing_resupply` et ses lignes                 |
| `production.resupply_launched`   | fournil    | un réassort « au plus tôt » lancé dans la journée (R4a)                | `OnResupplyLaunched` — fiche `asap` et réservation, si servi par transfert (R4b) |
| `packing.sheet_withdrawn`        | colisage   | une feuille retirée par une annulation après l'arrêt (A1.3, §4.7)      | aucun (plan A1 § 3) — journalisé `packing_sheet.withdrawn`                       |

Les trois abonnés du colisage écrivent par `PackingShadowLedger` : le nom date
de l'ombre du premier lot, et reste parce que les noms d'abonnés sont les clés
des reçus déjà posés.

Les gestes sur les contenants sont **journalisés** (pas publiés) :
`packing_container.opened | filled | emptied | voided`, sujet la commande.
Le retrait d'une feuille (§4.7) est l'exception : publié ET journalisé.
Rouvrir une commande ne l'est pas : aucun type de fait n'existe pour lui.

### 2.2 Le réassort (lot R3b, 2026-10-21)

Le fournil fige à l'arrêt si le point d'un réassort est servi par transfert
(`supply = transfer` au commerce, `production_resupply.served_by_transfer`) et
ne publie `production.resupply_list_drawn` que pour ceux-là — clé
`…:<jour>:<resupplyId>`, suffixée `:after-reopening:<instant>` après une
réouverture. Le Labo (servi sur place) n'a pas de fiche
([réassort](../reassort-boutiques/au-plan-du-fournil.md)).

La fiche (`PackingResupply`) est **à part** de `PackingSheet` : titre
« Réassort <point> », destination le transfert du point. Le poste saisit la
quantité réellement emballée par ligne (0 ≤ q ≤ demandée), puis clôt (refusé
tant qu'une ligne n'est pas saisie). La saisie prend les pièces dans la
réserve (`packing_stock.packed`) : on n'emballe pas ce qui n'est pas sorti du
four, et un retour du fournil ne reprend pas ce qui part au point.

- **Progression** : une fiche entamée (ligne saisie, ou close) compte dans
  `DayPackingProgressReader.startedOn` — la réouverture est refusée.
- **Réouverture** : `OnProductionDayReopened` retire aussi les fiches
  intouchées (`resupplyIds`) — par un statut, `withdrawn_at`, depuis le
  2026-11-02 : la fiche reste en base, le poste et le dépôt l'écartent, et un
  nouvel arrêt la rétablit.
- **Commerce** : `packing/channels/commerce/PackedResuppliesReader`, déclaré et
  implémenté ici, rend l'emballé d'une fiche close ; la réception du point s'en
  pré-remplit (`b2b → packing : port uniquement`).
- **Bacs** (tranché au lot R3c, 2026-10-21) : une fiche de réassort n'a
  **pas** de contenant au colisage — `container` garde sa clé étrangère vers
  `packing_order`, aucune migration. Ce qu'elle emballe part dans les bacs du
  **transfert** de son point (`delivery_bin`, sujet `transfer`), déclarés au
  chargement comme pour les sacs des retraits du site
  ([plan du transfert](../livraisons/transferts/plan-transfert-interne.md),
  lot T3). Le transfert porte le réassort comme élément `kind = resupply`.
- **Ce que le four remet** (R3c) : une fournée ne remet au colisage que la
  part du colisage — commandes et points servis par transfert ; la part d'un
  réassort servi sur place (le Labo) monte directement et n'entre jamais dans
  `packing_stock` (`apps/lfd-api/src/production/atelier/domain/services/on-site-share.ts`). Une demande
  de retour ne porte que ce qui a été remis.

### 2.3 Le réassort « au plus tôt » et sa réserve (lot R4b, 2026-10-22)

Un réassort lancé dans la journée (R4a) d'un point servi par transfert ouvre
la même fiche, genre `asap` (`packing_resupply.kind`), titrée « … · au plus
tôt », en tête du poste
([réassort au plus tôt](../reassort-boutiques/au-plus-tot.md)).

Son lancement **réserve** ses pièces sur la réserve `(jour, SKU)`, sous le
verrou de `packing_stock` (`packing_stock_reservation`). L'invariant du §10.1
devient : au bac ≤ reçu − rendu, **et** le libre des commandes et des retours
= reçu − rendu − au bac − réservé encore dû (reste dû = quantité réservée −
emballé de la ligne, déduit). Une fiche « au plus tôt » prend sur sa réserve ;
les réservations se servent dans l'ordre du lancement ; aucune ne prend une
pièce déjà au bac — « en attente du four » jusqu'aux remises suivantes. La
clôture de la fiche lève la réserve. La fiche d'un lancé survit à la
réouverture.

## 3. Le flux d'une journée

```mermaid
sequenceDiagram
  participant F as Fournil
  participant P as Colisage
  participant D as Livraison
  participant C as Commerce

  F->>P: production.packing_list_drawn (clôture, une par commande)
  loop chaque fournée sortie du four
    F->>P: production.handed_to_packing (received += n)
  end
  Note over P: le poste lit GET admin/packing/:date/board
  P->>D: BinDesk.declareBin (livraison) — même transaction
  Note over P: ouvrir des contenants, y répartir les lignes
  P->>D: BinDesk.holdLiveBin / assertAtHand
  Note over P: toutes les lignes réparties : fermer
  P->>C: packing.order_packed
  C->>C: markReady (la commande est prête)
  D->>D: scan des bacs au chargement, « Partir »
```

1. **La clôture** du fournil publie la liste à coliser : une
   `packing_order` par commande, avec ses lignes. La destination n'y est
   **pas** : le board la lit au fournil par `PlannedDestinationsReader`.
2. **La sortie du four** remet des pièces : la réserve d'un article
   (`packing_stock.received`) monte.
3. **Au poste**, le coliseur ouvre des contenants et y répartit les lignes,
   dans la limite de ce qui est disponible.
4. **Fermer** publie `packing.order_packed` ; le commerce passe la commande
   `ready`.
5. **La livraison** charge les bacs (ils existent chez elle depuis leur
   déclaration au poste) et part. Le chargement et le départ sont décrits dans
   [`chargement-les-bacs.md`](chargement-les-bacs.md) §6.

## 4. Le modèle

### 4.1 `PackingSheet` — la commande au poste

L'agrégat du poste (`domain/entities/packing-sheet.ts`). Il porte la commande,
ses lignes, sa marque de fermeture (`packedAt` / `packedBy`) et ses
contenants (`OrderContents`).

- **`containerMode`** : `listed` (tout ce que le colisage crée) ou `counted`
  (une commande colisée avec l'ancien poste du fournil, avant K3). Une
  commande `counted` est **en lecture seule jusque dans l'agrégat** :
  `seal()` et `reopen()` la refusent (`ContainersCountedError`, « colisée avec
  l'ancien poste : elle ne se modifie plus ici »), et l'écran l'affiche sans
  « Prête » ni « Rouvrir ».
- **`seal(mark)`** — fermer. Refusé tant qu'une ligne n'est pas entièrement
  répartie (`UnallocatedLinesError`). Fermer une commande déjà fermée réannonce
  (`fresh: false`) ; la même clé de fait est absorbée par le commerce.
- **`reopen()`** — rouvrir le **rangement** seulement. Le handler demande
  d'abord à la livraison, dans la même unité de travail, qu'aucun bac vivant ne
  soit chargé ni sa tournée partie (`BinDesk.assertAtHand`). La commande reste
  `ready` au commerce ; aucun fait n'est publié, et la refermer republie la
  même clé.
- Une ligne est « au bac » quand toute sa quantité est répartie entre des
  contenants vivants.

```mermaid
stateDiagram-v2
  [*] --> Recue: packing_list_drawn
  Recue --> EnCours: premier contenant ouvert
  EnCours --> EnCours: répartir / retirer / annuler un contenant
  EnCours --> Fermee: seal() — tout est réparti
  Fermee --> EnCours: reopen() — aucun bac chargé, tournée non partie
  Fermee --> Fermee: seal() rejoué — même fait, absorbé
  Fermee --> [*]: chargée puis partie (livraison) ou retirée (comptoir)
  state "Counted (ancien poste)" as Counted
  [*] --> Counted: journée colisée avant K3
  Counted --> [*]: lecture seule
```

### 4.2 `OrderContents` — les contenants

- **`bag`** — un sac, né au colisage. **Refusé sur une commande livrée**
  (`BagOnDeliveryError`) : livraison = bacs, retrait = sacs.
- **`bin`** — un bac de livraison. Son identifiant, son code court et sa
  moitié (`left` / `right` / entier) sont un **instantané** pris à la
  déclaration par `BinDesk`, sans clé étrangère vers `delivery`.
- **Le demi-bac partagé** : `GET …/shareable-halves` rend les moitiés libres
  d'un bac voisin (la règle d'adjacence est celle de la livraison), et le
  contenant s'ouvre dessus par `POST …/containers`
  (`{ nature: "bin", partnerBinId, innerBags }`). C'est un dernier recours, à
  la main : « Proposer » ne le fait jamais.
  **Soumis à Réglages › Colisage** (`/reglages/colisage`, Hugo, 2026-10-25),
  **fermé par défaut** : fermé, le poste n'offre plus « Partager une moitié »
  ET le serveur refuse la liste comme le geste (`HalfSharingDisabledError`,
  409, `packing.half_sharing.disabled`). Les bacs déjà partagés restent
  lisibles tels quels.
- **Répartir** (`allocate`) et **retirer** (`withdraw`, partiel permis) bougent
  une quantité d'un article dans un contenant vivant. Répartir (et déplacer
  vers un bac) tient le bac chez la livraison et vérifie qu'il est encore
  vivant (`holdLiveBin`, verrouillé jusqu'au `COMMIT` depuis le 2026-11-03).
- **Annuler** un contenant (`voidContainer`) rend son contenu à la réserve ; un
  bac annulé l'est aussi chez la livraison (`BinDesk.voidBin`).
- Le nombre de contenants vivants est borné (`MAX_CONTAINERS_PER_ORDER`).

### 4.3 `PackingStock` — la réserve d'un article pour une journée

L'invariant du colisage : **au bac ≤ reçu − rendu**
(`domain/entities/packing-stock.ts`). `received` monte à chaque remise du
fournil, `returned` à chaque retour accepté, `packed` est la **somme** de ce
qui est dans les contenants, tous confondus. C'est la ligne verrouillée
(`SELECT … FOR UPDATE`) : la mise au bac et le retour passent tous deux par
elle, ce qui empêche deux postes de prendre les mêmes pièces et le fournil de
reprendre ce qui est déjà dans un bac. Répartir plus que le disponible est
refusé (`LineNotProducedYetError`) ; l'écran montre ce qui reste « à
répartir ». Une réserve relue à découvert (`au bac + rendu + envoyé en
boutique > reçu`) est refusée par `PackingStock.fromSnapshot`
(`packing.stock.overdrawn`, erreur technique, 2026-11-03) au lieu de servir un
libre borné à zéro. Le `packed` d'une réservation de réassort n'est pas écrit
par la réserve : il se relit de la ligne de la fiche, que l'appelant écrit
dans la même unité de travail.

L'ordre des verrous, le même pour tous les gestes : la commande, puis les bacs
chez la livraison, puis la réserve de chaque article dans l'ordre des SKU.

### 4.4 « Proposer »

`GET …/proposal` rend la proposition de la livraison (`BinDesk.propose`) :
froid et sec séparés, le moins de bacs possible, une moitié pour un reste.
`POST …/proposal/apply` l'**applique d'un coup**, en une unité de travail, par
la règle pure `distributeProposal` (`domain/services/proposal-distribution.ts`) :

1. les bacs d'une entrée sont ses `whole` bacs entiers puis sa moitié ; les
   entrées gardent l'ordre de la livraison (froid d'abord) ;
2. chaque bac se remplit avant le suivant, article par article dans l'ordre
   des SKU ; une unité occupe `1 / contenance(type, SKU)` d'un bac, une moitié
   offre 0,5 ;
3. on ne place que ce qui est **disponible** — le reste de la ligne, borné par
   la réserve ; ce qui ne rentre pas ou n'est pas encore sorti reste « à
   répartir » ;
4. un bac proposé naît même vide : la marchandise qui sortira ira dedans.

Refusé si la commande a déjà un contenant vivant
(`packing.proposal.containers_exist`) — une commande dont tous les contenants
sont annulés se repropose — et si la proposition est vide
(`packing.proposal.empty`, renvoi à l'écran « Contenances »).

### 4.5 Les retours

Quand le fournil annule ou décoche une fournée déjà remise, il publie
`production.return_requested`. `PackingReturnDesk` rend **ce qui n'est pas au
bac** (sous le verrou de la réserve), inscrit la réponse dans
`packing.packing_return`, et publie `packing.returned` ; le fournil l'inscrit
sur sa demande. Un retour peut rendre `0`.

### 4.6 `production_day.packing_owner`

Écrit à la clôture d'une journée : `legacy` (l'ancien poste du fournil) ou
`packing`. Depuis K2, la clôture écrit **toujours** `packing`. Le fournil ne
s'en sert plus que pour l'annulation d'une fournée : sur une journée
`packing`, elle passe par une demande de retour ; sur une journée `legacy`,
elle reste immédiate et le fait `return_requested` le dit (`legacy: true`).
Pour tout le reste, une journée `legacy` n'a plus de bac fermé aux yeux du
fournil (la règle `withSeals` pose ce que le colisage répond, pour toute journée).

### 4.7 La feuille retirée — l'annulation après l'arrêt (plan A1, 2026-10-25)

> 🟡 **Bâti (A1.2, A1.3), pas encore commité pour A1.3.** Plan :
> [`plan-a1-retirer-une-commande-inscrite.md`](../commandes/annulation/plan-a1-retirer-une-commande-inscrite.md).

Quand le réglage d'un particulier va jusqu'à « prête », le commerce annule une
commande de **retrait** déjà inscrite : le fournil l'écarte sans toucher au
compte à produire, puis le colisage retire sa feuille, dans la même
transaction, par `PackingWithdrawalDesk` (`packing/channels/commerce/`,
déclaré et implémenté ici, implémentation `PackingSheetWithdrawalDesk`).

- **`packing_order.withdrawn_at`** marque la feuille retirée. Si la liste à
  coliser n'est pas encore arrivée, le retrait pose une **pierre tombale** :
  une `packing_order` sans ligne, avec l'en-tête que le fournil a figé
  (`InscribedOrderHeaderReader`, `production/channels/packing/`) ; le tirage
  qui arrive ensuite n'insère pas les lignes d'une feuille retirée. La
  réouverture de la journée efface feuilles et pierres tombales non entamées
  (voulu : rien n'a été fabriqué, plan A1 § 2.5).
- **Feuille entamée** : chaque contenant vivant est annulé par le geste du
  poste (`PackingContainerVoiding`, partagé avec « annuler un contenant ») —
  le bac chez la livraison, le contenant, puis la réserve par `release`,
  jamais `giveBack`. Refus sans écriture : bac fermé (`packed`), bac de
  livraison vivant (`delivery_bin`).
- **La garde** : `PackingSheet.assertNotWithdrawn()` en tête de chaque méthode
  qui mute ; une feuille retirée refuse tout geste
  (`PackingSheetWithdrawnError`, 409). Un test lit le prototype pour qu'une
  méthode ajoutée sans garde rougisse.
- **Le fait** `packing.sheet_withdrawn` (jour, commande, lignes rendues à la
  réserve) part dans la transaction du retrait, une fois, sans abonné ; il est
  journalisé `packing_sheet.withdrawn`. Le fournil publie de son côté
  `production.order_withdrawn_after_close`, journalisé
  `production_day.order_withdrawn`.
- **Le poste l'écarte** : le tableau ne la sert plus parmi les `sheets` ni
  dans ses comptes ; il la rend à part (`withdrawnSheets`), et l'écran la dit
  sous le badge « Annulée après l'arrêt » — au poste comme dans la colonne
  colisage de la Supervision. « Proposer » ne la voit pas : il ne sert que des
  livraisons, qu'un retrait ne touche jamais.
- **Le commerce lit l'état** par `OrderPackingStateReader.packedAmong`
  (`packed` | `withdrawn`, par lot) : les aperçus d'annulation disent « prête »
  quand le bac est fermé, et la Supervision compte les annulées après l'arrêt.

- **Envoyer en boutique** (lot A1.4, bâti, pas encore commité ; plan
  [`../commandes/annulation/envoyer-la-reserve-en-boutique.md`](../commandes/annulation/envoyer-la-reserve-en-boutique.md)) :
  la réserve gagne `packing_stock.sent_to_shop`, et le libre devient
  reçu − rendu − au bac − envoyé en boutique − réservé.
  `PackingStock.sendToShop` refuse au-delà du libre
  (`packing.reserve.short_for_shop`). Le commerce appelle
  `ReserveShopRelease` (`packing/channels/commerce/`, déclaré et implémenté
  ici) dans la transaction qui écrit le réassort `reserve` ; verrou par SKU
  triés, fait journalisé `packing_stock.sent_to_shop`. Le tableau donne, par
  feuille retirée, ce qu'elle a rendu et le libre de l'article
  (`withdrawnSheets[].released`).

## 5. Les routes HTTP

Toutes dans `apps/lfd-api/src/packing/http/`, sous la ressource
`production_packing` (`@AdminSurface`) : `read` pour les lectures, `write` pour
les écritures. Les contrôleurs n'injectent que les bus.

| Route                                                  | Effet                                                     | Droit                                                     |
| ------------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------- |
| `GET admin/packing/:date/board`                        | le poste entier (`ProductionPackingView`)                 | `production_packing:read` **ou** `b2b_supervision:read`   |
| `POST admin/packing/:date/orders/:orderId/containers`  | ouvrir un sac, un bac, ou l'autre moitié d'un bac partagé | `production_packing:write`                                |
| `POST …/containers/:containerId/lines/:sku`            | répartir une quantité                                     | idem                                                      |
| `POST …/containers/:containerId/lines/:sku/withdrawal` | retirer une quantité (partiel permis)                     | idem                                                      |
| `POST …/containers/:containerId/void`                  | annuler un contenant                                      | idem                                                      |
| `GET …/proposal`                                       | la proposition de la livraison                            | `production_packing:read`                                 |
| `POST …/proposal/apply`                                | appliquer la proposition, d'un coup (`204`)               | `production_packing:write`                                |
| `GET …/shareable-halves`                               | les moitiés libres d'un bac voisin                        | `production_packing:read`                                 |
| `POST admin/packing/:date/orders/:orderId/close`       | fermer — déclarer prête (`204`)                           | `production_packing:write`                                |
| `POST admin/packing/:date/orders/:orderId/reopen`      | rouvrir le rangement (`204`)                              | idem                                                      |
| `GET admin/packing/:date/resupplies`                   | les fiches de réassort du jour (`PackingResuppliesView`)  | `production_packing:read`                                 |
| `PUT …/resupplies/:resupplyId/lines/:sku`              | saisir l'emballé `{ quantity }` (`204`)                   | `production_packing:write`                                |
| `POST …/resupplies/:resupplyId/close`                  | clore la fiche (`204`)                                    | idem                                                      |
| `GET admin/packing/settings`                           | Réglages › Colisage (`PackingSettingsView`)               | `delivery_settings:read` **ou** `production_packing:read` |
| `PUT admin/packing/settings`                           | poser `{ halfSharing }` (`204`)                           | `delivery_settings:write`                                 |

Les écritures rendent peu ou rien : l'écran relit le `board`.

## 6. Les écrans du back-office

- **`/colisage`** (`production_packing:read`) — le poste ouvert sur la liste
  des commandes, au premier niveau du rail ; **`/colisage/:reference`**
  (`production_packing:write`) — le même poste ouvert sur une commande, par le
  QR de la feuille d'atelier. Composant
  `apps/lfd-backoffice-frontend/src/app/production/colisage/` : la liste rangée
  par tournée, dernier arrêt d'abord (`packing-orders`, `packing-rounds`), la
  commande ouverte (`packing-open-order`) avec ses deux colonnes **Produits** et
  **Contenants** (`packing-container-board`), « Proposer », le bouton « Prête
  pour la livraison / le retrait » actif selon `canDeclareReady` du serveur, et
  « Rouvrir le rangement des bacs » sur une commande fermée. Une commande
  `counted` s'affiche en lecture seule : « Commande colisée avec l'ancien
  poste : elle ne se modifie plus ici. » **Le froid hors bac isotherme**
  (rétabli le 2026-10-07, audit livraisons Q3) : sur une livraison, la fiche
  porte `coldOutsideIsotherm`, les produits froids posés dans un sac ou un bac
  sec ; l'écran l'avertit au-dessus du bouton, qui reste actif. Le froid et
  l'isotherme viennent de la livraison par `BinDesk.coldPacking`. Services :
  `production/packing.service.ts`, `production/packing-containers.service.ts`.
- **La Supervision** (`/supervision`) — sa colonne colisage lit le même
  `board` (`supervision/supervision.service.ts`), sous `b2b_supervision:read`.
- **Les étiquettes** des bacs sont un PDF de la livraison, et le chargement
  reste un écran de la livraison ([`chargement-les-bacs.md`](chargement-les-bacs.md) §5.3, §6).
- **Les étiquettes des sacs** (2026-10-25) sont un PDF du colisage :
  `GET admin/packing/:date/orders/:orderId/bag-labels.pdf` (`?sacs=` pour un
  seul), sous `production_packing:read`. Depuis le même jour (Hugo :
  « imprimer l'étiquette devrait donner un beau PDF, là on est sur une
  capture d'écran »), sacs ET bacs sortent du serveur en **A6 portrait,
  une étiquette par feuille** (la trousse des étiquettes de `platform/pdf/`, partagée
  parce que `packing ↔ delivery` est fermé) ; le poste ouvre le PDF dans un
  onglet (`shared/label-printer/`), les pages web `window.print` sont
  retirées. Les données restent servies en JSON
  (`GET …/bag-labels`). Le numéro de commande en
  gros, le client, l'acheminement et le créneau composés par le fournil
  (`OrderLabelHeadReader`, publié par `production/channels/packing/` avec
  `fulfillmentLabelOf` et l'en-tête du bon), le carré de couleur et le QR de
  RETRAIT de la commande lus au commerce (`OrderBagLabelReader`, déclaré par
  `packing/channels/commerce/` : la règle de couleur des papiers, le jeton
  montrable seulement si la commande est réglée). « Sac n/N » compte les sacs
  vivants.

## 7. Le schéma Postgres `packing`

`apps/lfd-api/prisma/schema/packing.prisma`. Aucune clé étrangère vers
`production`, `delivery` ni `public` : une commande et un bac y sont des
identifiants opaques plus un instantané.

| Table                       | Clé                               | Ce qu'elle tient                                                                                                      |
| --------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `packing_order`             | `(service_day, order_id)`         | la commande reçue : référence, client, mode, échéance, `drawn_at`, fermeture, `container_mode`, `withdrawn_at` (§4.7) |
| `packing_line`              | `(service_day, order_id, sku)`    | une ligne due, et sa marque « au bac »                                                                                |
| `packing_stock`             | `(service_day, sku)`              | la réserve : `received`, `returned`, `packed`                                                                         |
| `packing_receipt`           | `id`                              | un reçu par remise du fournil (idempotence)                                                                           |
| `packing_return`            | `request_id`                      | une demande de retour et sa réponse                                                                                   |
| `container`                 | `id`                              | un contenant : `bag` ou `bin` (+ instantané `bin_id`, `bin_code`, `bin_half`), ouvert / annulé                        |
| `container_line`            | `(container_id, sku)`             | ce qu'un contenant porte d'un article                                                                                 |
| `day_change`                | `id` (auto)                       | le journal de version du poste, lu par la relecture des écrans                                                        |
| `packing_resupply`          | `(service_day, resupply_id)`      | une fiche de réassort (R3b) : point, `kind` (`evening`/`asap`, R4b), `drawn_at`, clôture                              |
| `packing_resupply_line`     | `(service_day, resupply_id, sku)` | demandé, emballé saisi (`0 ≤ packed ≤ quantity`, CHECK)                                                               |
| `packing_stock_reservation` | `(service_day, resupply_id, sku)` | la part réservée par un réassort lancé (R4b) : `quantity`, `reserved_at`, `released_at`                               |
| `packing_settings`          | `key` (= `packing`, CHECK)        | Réglages › Colisage : `half_sharing` (défaut `false`), auteur et instant ; ligne absente = défauts                    |

## 8. Ce qui reste en base

Aucune colonne n'a été supprimée : pas de suppression en production sans
ordre explicite de Hugo (CLAUDE.md §0). Ces colonnes ne sont plus lues ni
écrites par un geste :

- `production.production_order.packed_at`, `packed_by`, `container_count` et
  `production.production_order_line.packed_*` — l'ancien poste du fournil.
  ⚠️ L'adaptateur de la journée les **recopie** à l'aveugle (`carriedPacking`)
  quand une journée efface puis recrée ses commandes (arrêt, réouverture, ou
  écriture d'une journée de base inconnue — un retirage n'ajoute plus que les
  commandes arrivées depuis le 2026-11-02), pour ne pas perdre
  l'historique des journées colisées avant K3 ; l'e2e
  `production-batches-transition` le tient.
- `packing.packing_order.container_count` et `container_mode` (la valeur
  `counted` comprise) — encore lus pour afficher une ancienne commande en
  lecture seule.
- `production.production_day.packing_owner` et la branche `legacy` de
  l'annulation des fournées (§4.6).

Les supprimer est un geste à part, sur ordre de Hugo.

## 9. Reste à faire

- ~~**Côté livraison, retirer les routes de déclaration que le poste n'appelle
  plus**~~ ✅ **2026-10-10, voie (b)** (tranchée par Hugo le même jour) : `POST
admin/delivery/packing/bins`, `POST …/bacs/partage`, `GET …/bacs/partenaires`
  et `GET admin/delivery/packing/proposal` sont retirées, avec les
  commandes `DeclareDeliveryBins` / `ShareDeliveryBin` et leurs schémas au
  contrat. Les e2e de chargement, de départ et de porte posent leurs bacs par
  `BinDesk` (`apps/lfd-api/test/delivery-loading-scene.ts`, `declareTypedBins` / `shareBin`) :
  elles ne colisent pas, elles éprouvent ce qui suit le colisage ; le colisage
  l'est par ses propres suites. Le froid, l'isotherme, `no_capacity`,
  `shareCandidate` et les moitiés libres sont éprouvés sur la proposition du
  poste (`apps/lfd-api/test/packing-proposal-reading.e2e-spec.ts`). `ContainerManagedOrders`
  **reste** : l'annulation d'un bac par la livraison (`POST …/bacs/:binId/annulation`,
  que le front appelle) le lit encore. Conséquence assumée : un bac posé par
  `BinDesk` écrit un fait `delivery_bin.declared` par bac, là où l'ancienne
  route en écrivait un par déclaration.
- **Retirer le contenu d'un bac chargé** sur une commande encore ouverte n'est
  pas refusé : `withdraw` ne demande pas `assertAtHand` à la livraison (vérifié
  le 2026-10-05 dans `withdraw-from-container.handler.ts`), seuls rouvrir et
  annuler le font.
- **Le refus d'un retour** (rendu `0`) n'est dit nulle part à l'écran du
  fournil : la réponse est en base, la fournée reste comptée. À concevoir avec
  le front.
- **Le balayage de `packing.day_change`** n'existe pas : le journal grossit,
  comme celui du commerce avant son élagueur (`prune-order-day-changes`).
- **La destination** est lue au fournil par `PlannedDestinationsReader` ;
  l'autre voie — la porter dans `packing_list_drawn` et `packing_order`
  (migration additive) — n'est pas tranchée par Hugo.
- **Rouvrir n'est pas journalisé** : aucun type de fait n'existe pour lui.
- **Changer la taille d'un bac** se fait par « annuler » puis un nouveau bac
  (nouvelle étiquette) ; un geste qui garderait le QR n'existe pas.
- **Le semis de dev dépasse la taille d'un fichier** :
  `apps/lfd-api/src/dev/seeding/delivery-day.seed.ts` (469 lignes) et
  `orders.seed.ts` (748 lignes), pour ≲ 300 (CLAUDE.md §6).
- **`apps/lfd-api/dist-seed/`** est une sortie de compilation du semis, hors
  de git et qui ne suit plus les sources (son `src/` date du 2026-09-29) : à
  supprimer du poste.
- **Les noms de l'ombre** (`PackingShadowLedger`) restent, parce qu'ils sont
  les clés des reçus déjà posés.
- **Trier le colisage par échéance de récupération** :
  [`todo-colisage-tri-par-echeance.md`](todo-colisage-tri-par-echeance.md).
