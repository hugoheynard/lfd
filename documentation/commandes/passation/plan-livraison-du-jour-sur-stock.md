# Plan — la livraison du jour sur stock, « jetée dans le camion »

> **Statut : 🔨 D1 à D4 bâtis le 2026-12-13.**
>
> Demande de Hugo, 2026-12-13 : ajouter à la commande sur stock, qu'on fait
> aujourd'hui en retrait, le fait que ce soit une **livraison** — « pour le
> moment c'est jeté dans le camion ».
>
> Suite directe de
> [`plan-retrait-du-jour-sur-stock.md`](plan-retrait-du-jour-sur-stock.md) ;
> l'état du circuit est dans
> [`jour-meme-sur-stock.md`](../../limites-de-commande/jour-meme-sur-stock.md).
> Chaque affirmation sur l'existant a été ouverte le 2026-12-13 ; ce qui ne
> l'a pas été est marqué **à ouvrir**.

## 1. En deux mots

Un client pro appelle à 10 h : « livrez-moi dix croissants cet après-midi ».
Le commercial a déjà « Retrait boutique sur stock » ; il lui faut
**« Commande sur stock » en livraison** : la marchandise est prise **dans la vitrine du
point de départ des tournées**, et le livreur la **jette dans le camion** —
sans colisage, sans bac.

```mermaid
flowchart LR
  A["Le client appelle :<br/>livrez-moi cet après-midi"] --> B["Le commercial :<br/>Commande sur stock, Livraison"]
  B --> C["jour : aujourd'hui, imposé<br/>vitrine : point de départ<br/>adresse + créneau à venir"]
  C --> D{"la vitrine couvre<br/>le panier ?"}
  D -->|non| E["refus : stock insuffisant"]
  D -->|oui| F["commande shelf + delivery,<br/>la part est prise"]
  F --> G["Livraison : à répartir"]
  G --> H["le bureau l'affecte<br/>à une tournée au dépôt"]
  H --> I["chargée en vrac,<br/>Partir ne demande pas de bac"]
  I --> J["remise à la porte,<br/>geste normal"]
```

Ce qui **ne change pas** : `orders.supply = shelf` dit d'où vient la
marchandise, `fulfillment.method = delivery` comment elle part — deux données
déjà séparées. Pas de nouveau type de commande (même règle que le Retrait
immédiat, Hugo, 2026-11-02). Le prix, le règlement (au compte, ou lien tenu
`shelf_hold_minutes`), le BL et la facture suivent les règles en place.

## 2. Ce qui existe déjà

| Ce qu'il faut                              | Où c'est, déjà (ouvert le 2026-12-13)                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| une commande sur stock saisie par l'équipe | `staffSupplyOf` (`orders/domain/services/order-supply-rules.ts`) : `supply: "shelf"` demandé → `shelf`, sans raccourci                                                                                                          |
| la part prise sous verrou                  | `ShelfCircuit.hold` → `ShelfStockLock` puis `ensureShelfStockCovers`                                                                                                                                                            |
| la commande dans « à répartir »            | `readProposalDay` (`delivery/application/delivery-proposal-day.ts`) lit `expectedOn(day)`, que le commerce implémente avec `expectedOnWhere` : toute commande du jour non brouillon, **sans regarder `supply`**                 |
| l'affectation à une tournée déjà composée  | `POST /delivery/rounds/:roundId/stops` (`AssignDeliveryStopCommand`), « Insérer » et la place suggérée — jusqu'au départ, chargée ou non ([`inserer-avant-le-depart.md`](../../livraisons/tournees/inserer-avant-le-depart.md)) |
| la place d'une commande sans bac           | comptée « non vérifiée » sans être refusée (`round-place.ts`, même doc § 2)                                                                                                                                                     |
| le point de départ du jour                 | `DepartureSiteReader.currentSiteId()` (`delivery/channels/commerce/departure-site.reader.ts`), que le commerce lit déjà (`lafoliecoffee → delivery : port uniquement`)                                                          |
| un arrêt qui part sans bac                 | le précédent existe : un transfert **reçu à la main** est tenu pour `loaded` par `readinessOf` (`delivery/application/delivery-departure-support.ts`)                                                                           |

## 3. Ce qui bloque aujourd'hui — trois endroits

### 3.1 L'agrégat refuse la livraison

`ensureShelfFits` (`order-supply-rules.ts`) lève `ShelfOrderNotPickupError`
dès que `fulfillment.method !== "pickup"`.

### 3.2 🔴 Le stock ne verrait pas la part prise

`PrismaShelfDrawsReader.ordersOn` (`orders/infrastructure/prisma-shelf-draws.reader.ts`)
filtre `fulfillmentMethod: "pickup"`, et range chaque prélèvement par
`siteIdOf(order.pickupAddress)`. Une livraison n'a pas de point de retrait :
**sa part serait invisible**, et la vitrine revendrait les mêmes croissants —
au comptoir, en ligne, ou à une seconde livraison. C'est le point qui ne peut
pas être oublié, et la raison d'une migration (§ 4.2).

`shelfClaimOf` et `revisedShelfClaimOf` (`orders/domain/services/shelf-circuit.ts`)
tirent eux aussi le point de `pickupAddress` : la garde du stock jugerait une
vitrine `null`.

### 3.3 « Partir » refuse un arrêt sans bac

`DeliveryRound.depart` (`delivery/domain/entities/delivery-round-on-the-road.ts`)
lève `DeliveryRoundNotReadyError` pour tout arrêt `unlabelled` : zéro bac
n'est jamais « chargé » (`loadingStateOf`, `departure-readiness.ts`, voulu :
une commande jamais étiquetée ne doit pas passer). Une commande sur stock ne
passe jamais au fournil ni au colisage, elle n'aura donc **jamais** de bac, et
sa tournée ne pourrait plus partir.

## 4. Ce que le plan fait

### 4.1 Domaine — la livraison sur stock est permise, à des conditions

`ensureShelfFits` accepte `delivery` quand :

- le jour est aujourd'hui (règle inchangée) ;
- la commande porte une **vitrine source** (§ 4.2) ;
- le créneau de livraison **finit après maintenant**, comme `shelfSlotAhead`
  pour le retrait du commercial — refus `ShelfSlotPastError`, message adapté :
  « Ce créneau de livraison est déjà passé : choisissez un créneau à venir. »

Le refus `ShelfOrderNotPickupError` reste pour ce qui n'a pas de vitrine
source (une commande en ligne en livraison du jour : le client n'a pas cette
porte — elle reste « hors circuit », § 7).

**La vitrine source est le point de départ des tournées** du moment
(`DepartureSiteReader`), posée par le serveur à la passation et figée. Le
commercial ne la choisit pas : c'est de là que part le camion. Sans point de
départ (`null`), refus nommé : « Aucun point ne fait départ des tournées :
la livraison sur stock n'a pas de vitrine. Réglez-le dans Livraison › Point
de départ. »

### 4.2 Migrations — `orders.shelf_site_id`, puis la contrainte

**La base refuse aujourd'hui une `shelf` livrée** : la contrainte
`orders_shelf_is_dated_pickup` (`supply <> 'shelf' OR` retrait daté, écrite
par `20261129170100_le_complement_apres_coup`) le tient. D2 la réécrit, dans
une migration à part, retirée puis reposée dans la même transaction comme
l'a fait la précédente : une `shelf` est datée et est soit un retrait, soit
une livraison qui porte `shelf_site_id`. Le relâchement est additif — tout ce
qui passait passe encore.

#### La colonne (D1)

Une colonne nullable `shelf_site_id` (texte, sans clé étrangère : le site
vit au commerce, mais la colonne reste un identifiant opaque comme
`pickupAddress.siteId`). Écrite **pour toute nouvelle `shelf`** : le point de
retrait pour un retrait, le point de départ pour une livraison.

Les lecteurs lisent `shelf_site_id ?? siteIdOf(pickupAddress)` — les
commandes passées avant la migration n'ont que leur adresse de retrait, et le
repli les garde justes. **Aucun rattrapage** des lignes existantes dans ce
plan : le repli suffit, et un resserrement viendrait en troisième déploiement
s'il devenait utile (CLAUDE.md § 0, étendre / basculer / resserrer).

Lecteurs à basculer :

- `PrismaShelfDrawsReader` — **retirer** le filtre `fulfillmentMethod:
"pickup"`, sélectionner `shelfSiteId`, ranger par le point source ;
- `shelfClaimOf`, `revisedShelfClaimOf` — le point source ;
- `ensureShelfKeepsRoute` — **en D2** : une modification ne change ni la
  journée, ni le point source, ni le mode (pas de retrait devenu livraison).
  En D1 il compare encore le point de retrait, exact tant qu'une `shelf` est
  un retrait ;
- l'expiration au lien (`unsettledShelfOrderWhere`) ne filtre pas le mode
  (vérifié le 2026-12-13) : rien à changer.

### 4.3 Livraison — « jetée dans le camion » = chargée sans bac

La livraison DÉCLARE dans `delivery/channels/commerce/` un port étroit, que le
commerce implémente :

```ts
/** Parmi ces commandes, celles qui partent en vrac : prises sur la vitrine, sans bac. */
export abstract class LooseLoadOrdersReader {
  abstract looseAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
```

Implémentation commerce : `supply = shelf` parmi les identifiants, une
requête. Reliée dans `appBootstrap/delivery-feed.module.ts` (**à ouvrir** :
le module exact où les autres lecteurs du canal sont reliés).

`readinessOf` tient l'arrêt d'une commande « en vrac » pour `loaded`, comme
le transfert reçu — **seulement s'il n'a aucun bac** : un bac déclaré quand
même se charge comme les autres. L'écran de chargement lit le même état
(`loadingStateOf` est la seule définition) et affiche « En vrac — à mettre
dans le camion » au lieu de « Non étiqueté ».

Ce n'est pas un geste de chargement : rien ne trace que le livreur l'a bien
prise. **Limite assumée** (« pour le moment », Hugo, 2026-12-13) ; le geste
« chargé en vrac » coché par le livreur est le premier pas suivant (§ 7).

### 4.4 Écran — « Commande sur stock », retrait ou livraison

Décidé par Hugo le 2026-12-13. Le **Retrait immédiat** reste le geste du
comptoir : le client est devant, la commande est remise aussitôt, ce qui n'a
pas de sens en livraison. Les gestes du commercial se regroupent : **« Commande
sur stock »** remplace « Retrait boutique sur stock », et propose **Retrait**
ou **Livraison**.

Dans `acheminement-commande` (saisie du back-office), hors du comptoir, à la
saisie d'une commande neuve :

- **Retrait** : inchangé (le point, un créneau à venir ou « à partir de ») ;
- **Livraison** :
  - jour imposé, affiché sans sélecteur ; la vitrine affichée en lecture :
    « Prise sur la vitrine de <point de départ> » ;
  - adresse et zone : les règles de la livraison en place ; créneaux de la
    zone **non encore finis** ;
  - catalogue réduit au reste de la vitrine source (`loadShelf` sur ce point,
    `immediateCatalogueOf`) — sauf si ce point « vend sans le stock reçu »
    (Réglages › Comptoir) : ce réglage vaut pour toute commande sur stock
    saisie par l'équipe, retrait ou livraison (décidé par Hugo le
    2026-12-13) ; l'écran propose alors tout le catalogue et le serveur ne
    refuse plus `orders.shelf.stock_short` ;
  - l'envoi porte `fulfillment.method = delivery`, `supply: "shelf"`, sans
    `entryShortcut` ;
- sous le règlement, pour les deux : « Par lien : à régler sous 30 min, sinon
  la commande est annulée et le stock remis en vitrine. »

`OrderEntryKind` (`immediate-pickup.ts`) garde ses trois valeurs ; la valeur du commercial porte désormais un mode. Le
brouillon ne garde pas la nature (même limite que le retrait sur stock).

### 4.5 Ce qu'on dit au bureau de livraison

La commande arrive dans « à répartir » à l'heure de la saisie, souvent après
la composition automatique. **Personne n'est prévenu** aujourd'hui : le bureau
la voit en ouvrant la journée. Dans ce plan : une pastille « Sur stock — en
vrac » sur la carte à répartir (même lecteur, § 4.3), pour qu'elle se
reconnaisse. Une notification (cloche) est hors plan (§ 7).

## 5. Ce que le plan ne fait pas

- **Le colisage** ne la voit pas et ne doit pas la voir : sa liste vient des
  faits du fournil (`production/channels/packing/`), qu'une `shelf` ne
  traverse jamais.
- **Le fournil** : inchangé.
- **Le prix** : aucune règle neuve. Les frais suivent ceux d'une livraison
  programmée : `deliveryFeeOf` (`orders/domain/services/price-basket.ts`) ne
  lit que le mode et la zone, jamais `supply` (vérifié le 2026-12-13). La
  surtaxe d'heure limite ne s'applique pas : une `shelf` ne passe pas par
  l'heure limite. Le plan ne touche donc pas l'argent — pas de `vitruve`.

## 6. Lots

| Lot | Contenu                                                                                                                                                           | Tests                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| D1  | migration `shelf_site_id` ; lecteurs du stock et des prises au point source (§ 4.2) — **avant** D2                                                                | unitaire `shelfClaimOf` ; e2e : une `shelf` en retrait d'avant (sans colonne) compte toujours au bon point                |
| D2  | migration de la contrainte ; domaine : `ensureShelfFits` accepte la livraison, vitrine = point de départ, créneau à venir, `ensureShelfKeepsRoute` (§ 4.1, § 4.2) | unitaires des refus ; e2e : la livraison sur stock prend la part, et un retrait suivant voit le stock **diminué**         |
| D3  | livraison : `LooseLoadOrdersReader`, `readinessOf`, état « En vrac » au chargement (§ 4.3, § 4.5)                                                                 | unitaire `readinessOf` ; e2e : une tournée avec un arrêt en vrac **part** ; une commande fabriquée sans bac reste refusée |
| D4  | écran « Commande sur stock », retrait ou livraison (§ 4.4)                                                                                                        | spec du composant d'acheminement                                                                                          |

D1 passe en premier : sans lui, D2 ouvrirait une vente en double.

## 7. Après ce plan

- ~~**le point de départ lu par la saisie**~~ — réglé le 2026-12-13 :
  `GET /admin/orders/shelf-delivery-source`, sous `b2b_place_order:write` ;
- ~~**le reste de la vitrine lu par la saisie**~~ — réglé le 2026-12-13 :
  `GET /admin/orders/shelf-stock/:siteId` (aujourd'hui, `DayShelfStock`),
  sous `b2b_place_order:write` — le commercial sans droit du comptoir voit
  son catalogue borné, en retrait comme en livraison sur stock ;
- **« 30 min »** est écrit en dur sous le règlement : le serveur ne sert pas
  `shelf_hold_minutes` à l'écran ;

- le geste « chargé en vrac » coché par le livreur (traçabilité de la garde) ;
- une notification au bureau de livraison quand une livraison sur stock
  arrive après la composition ;
- la livraison du jour sur stock **passée en ligne** par le client ;
- le rattrapage de `shelf_site_id` sur les commandes anciennes, puis le
  retrait du repli `pickupAddress`.

## 8. Les tournées ne servent pas encore

Hugo, 2026-12-13 : « pour l'instant on ne se sert pas des tournées, peu
importe ». La commande sur stock livrée part comme les autres livraisons
d'aujourd'hui, hors de l'outil. Le plan bâtit quand même D3 : le jour où les
tournées servent, un arrêt sur stock ne bloquera pas « Partir ». Q2
ci-dessous n'a d'effet qu'à ce moment-là.

## 9. Questions ouvertes

- **Q1 — la vitrine source.** Le point de départ, imposé (choix de ce plan),
  ou un point choisi par le commercial ? Un autre point demanderait que le
  livreur passe le prendre : c'est un transfert, pas « jeté dans le camion ».
- **Q2 — pas de tournée au dépôt.** Si toutes les tournées du jour sont
  parties, la commande reste « à répartir ». Le bureau crée une tournée (le
  geste existe, `POST /delivery/rounds`) ; faut-il refuser la saisie dans ce
  cas, ou seulement prévenir le commercial ? Proposition : prévenir, pas
  refuser.
