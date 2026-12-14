# Plan — commander le panier d'un client à sa place

> 📝 **Doc-first, 2026-12-14.** Demandé par Hugo après Le Grizzly : son panier
> était prêt, la Rose des sables bloquait demain, et l'équipe ne pouvait ni voir
> son jour et son créneau, ni savoir ce qui bloquait, ni passer la commande sans
> tout ressaisir. Rien n'est bâti.

## Partie 1 — l'idée, simplement

Dans **Commandes › Paniers en cours**, l'équipe voit aujourd'hui les lignes d'un
panier, et peut le vider. Il lui manque trois choses :

1. **Le choix du client** : retrait ou coursier, le point ou l'adresse, le jour,
   le créneau. Ce choix vit aujourd'hui dans le navigateur du client seulement.
2. **Ce qui bloque** : une limite d'article passée, un minimum, un multiple, une
   journée fermée — dit avec les mêmes mots que la passation.
3. **« Commander ce panier »** : ouvrir la saisie de l'équipe déjà remplie avec
   les lignes et le choix du client. L'équipe vérifie, écrit un motif si une
   limite saute, et passe la commande. Le panier du client se vide alors.

```mermaid
flowchart LR
  B["Boutique<br/>le client compose"] -- "PUT /shop/cart<br/>lignes + choix" --> C["Bloc panier<br/>schéma cart"]
  C -- "OpenCompanyCarts<br/>(lignes + choix)" --> O["Commerce<br/>Paniers en cours"]
  O -- "le même devis<br/>que la saisie" --> V["Ce qui bloque"]
  O -- "Commander ce panier" --> D["Brouillon de l'équipe<br/>rempli"]
  D -- "Passer la commande" --> P["Commande"]
  P -- "CompanyCartEmptying" --> C
```

## Partie 2 — technique

### 2.1 Ce qui existe (ouvert le 2026-12-14)

- Le panier est un bloc à lui, `apps/lfd-api/src/shop-cart/`, schéma `cart`,
  table `shop_carts` : `payload jsonb` validé par `shopCartPayloadSchema`
  (`packages/contracts/shared/src/shop-cart.ts`), qui ne porte que `lines`.
- Le choix d'acheminement est `ServiceChoice`, dans
  `apps/lfc-ecommerce-frontend/src/app/client/order-context.store.ts`, gardé en
  `localStorage` (`order.choice`) : mode, `pickupAddressId` ou
  `deliveryAddress` + `deliveryAddressId` + `codePostal`, `date`, `window`.
- Le commerce lit les paniers par `shop-cart/channels/commerce/`
  (`OpenCompanyCarts.list()`, lignes seulement) et les vide par
  `CompanyCartEmptying.empty(cartId)`. Route : `GET` et `DELETE
/admin/shop-carts` (`admin-open-shop-carts.controller.ts`).
- La saisie de l'équipe garde un **brouillon par société**
  (`OrderDraft`, `orderDraftPayloadSchema` dans
  `packages/contracts/shared/src/admin-order.ts`) : acheteur, mode, point ou
  adresse, jour, créneau, note, règlement. Routes `/admin/order-drafts/:companyId`.
- Le devis de la saisie existe déjà (`EstimateOrderForCustomerQuery`,
  `admin-order-estimates.controller.ts`) ; la passation par l'équipe accepte de
  passer outre la limite d'un produit avec un motif
  (`ItemLimitReasonRequiredError`, `item-limit-override-errors.ts`).

### 2.2 Lot P1 — le panier garde le choix du client

- `shopCartPayloadSchema` gagne `fulfillment` **facultatif et nullable** :
  `{ method: "pickup", pickupAddressId | null }` ou
  `{ method: "delivery", deliveryAddressId | null, deliveryAddress }`, plus
  `requestedDeliveryDate` et `requestedWindow` facultatifs, aux formes de
  `orderContentShape` (les mêmes que la passation).
- **Aucune migration** : le `payload` est un `jsonb` revalidé à la relecture ;
  un panier ancien se relit avec `fulfillment` absent. Un front ancien qui
  n'envoie pas le champ ne casse rien.
- La boutique l'envoie avec les lignes, à chaque enregistrement du panier, dès
  qu'un choix est fait. Elle ne le **relit pas** du serveur dans ce lot : le
  `localStorage` reste sa source, pour ne pas changer le parcours du client.
- Le choix porte une adresse postale : il ne sort du bloc que vers le
  back-office (`b2b_orders`), jamais vers une route publique.

### 2.3 Lot P2 — l'équipe voit le choix et ce qui bloque

- `OpenCompanyCart` gagne `fulfillment` (tel qu'enregistré) ;
  `AdminOpenShopCartView` gagne le mode, le lieu lisible et le jour et créneau.
- **Ce qui bloque** se calcule à la demande, au dépli d'une ligne :
  `GET /admin/shop-carts/:cartId/check` passe lignes + choix au **même devis**
  que la saisie de l'équipe, comme si le client réglait maintenant, et rend la
  liste des refus avec leur code et leur message. Pas de calcul dans la liste :
  dix-sept paniers feraient dix-sept devis à chaque ouverture de l'onglet.
- Les refus sont ceux du client (la boutique), pas de l'équipe : on veut savoir
  pourquoi **lui** n'y arrive pas. La dérogation de l'équipe se décide au lot P3.

### 2.4 Lot P3 — « Commander ce panier »

- `POST /admin/shop-carts/:cartId/to-draft` écrit le **brouillon de l'équipe**
  de la société depuis le panier : acheteur = la personne qui compose, lignes,
  mode, point ou adresse, jour, créneau ; règlement par défaut de la société. Il
  note dans le brouillon le panier d'origine et son `savedAt`.
- **Un brouillon déjà là n'est pas écrasé en silence** : refus 409 qui le dit
  (« Un brouillon de saisie existe déjà pour cette société, enregistré par … ;
  reprenez-le ou supprimez-le »).
- L'écran ouvre alors **Nouvelle commande** sur la société : l'équipe voit le
  devis, choisit le créneau s'il manque, écrit le motif d'une limite qui saute,
  et passe la commande par le chemin existant — aucune passation neuve.
- **Après la passation**, le commerce vide le panier d'origine par
  `CompanyCartEmptying`, **seulement si son `savedAt` n'a pas bougé** depuis la
  copie : un client qui a recomposé entre-temps garde son panier, et l'écran le
  dit. Il faut pour ça que `CompanyCartEmptying` accepte un `savedAt` attendu.

### 2.5 Ce que le plan ne fait pas

- Il ne passe pas la commande **sans** la saisie : l'équipe voit le devis et
  décide, comme pour toute commande prise à la place du client.
- Il ne prévient pas le client par e-mail au-delà de l'e-mail de commande
  habituel.
- Les paniers **perso** (particuliers) restent hors de l'écran, comme aujourd'hui.

### 2.6 Questions pour Hugo

1. Le panier du client se **vide** après la passation par l'équipe : d'accord ?
   Sinon, il risque de le valider une seconde fois.
2. Le règlement proposé par défaut : celui de la société (au compte pour un
   compte à crédit), comme la saisie le fait déjà ?
3. Faut-il le **motif** même quand rien ne bloque (« commandé à sa place ») ?

### 2.7 Ordre et vérifications

P1 → P2 → P3, un commit par lot. P1 : spec du contrat, e2e du panier (un panier
ancien sans `fulfillment` se relit). P2 : e2e de `check` (Rose des sables trop
tard → le refus nomme le produit). P3 : e2e « panier → brouillon → passation →
panier vide », et le cas « le client a recomposé, son panier reste ».
