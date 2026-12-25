# Plan — les cadeaux de commande

> 📐 **Doc-first, rien n'est bâti** (2026-12-25). Demande de Hugo : une bouteille
> de cidre offerte aux 500 premières commandes de la galette, comptée **à la
> commande** et non sur un stock ; « on fait ça bien, c'est une action récurrente ».
> Premier usage : [`plan-galette-des-rois-b2c.md`](../operations-datees/plan-galette-des-rois-b2c.md).

# Partie 1 — en simple

L'équipe crée une **offre cadeau** : quoi, pour qui, sur quelle opération, combien.
Le système compte. La prochaine fois, on en crée une autre, sans développement.

| Champ     | Pour la galette                            |
| --------- | ------------------------------------------ |
| Cadeau    | une bouteille de cidre                     |
| Quantité  | 500                                        |
| Pour qui  | les particuliers, commande en ligne        |
| Condition | au moins un article de l'opération galette |
| Dates     | dès le 26, sans fin                        |

**Le cadeau est retenu quand la commande est passée, acquis quand elle est payée.**
Le client sait donc avant de payer qu'il l'a. Un paiement abandonné rend la
bouteille au suivant : on en offre 500, pas 500 moins les paniers abandonnés.

```mermaid
stateDiagram-v2
  [*] --> Retenu: commande passée
  Retenu --> Acquis: paiement réussi
  Retenu --> Rendu: paiement abandonné ou expiré
  Acquis --> Remis: retrait au comptoir
  Acquis --> Rendu: commande annulée
  Rendu --> [*]
  Remis --> [*]
```

- **Le client** lit l'offre sur la page et au panier, puis le cadeau sur sa
  confirmation, son e-mail et sa commande. Quand il n'en reste plus, l'offre
  disparaît.
- **Le comptoir** voit « Cadeau : une bouteille de cidre » en ouvrant le retrait, et coche remis ou non remis.
- **L'équipe** suit : retenus, acquis, remis, restants, et le nombre à prévoir par
  point et par jour.

## Décidé

Proposé à Hugo le 2026-12-25, sans objection : **un cadeau par commande**, et **une
commande annulée rend le sien** au client suivant. Le cidre et la licence : en règle
(Hugo, même jour).

# Partie 2 — technique

## 1. L'existant (ouvert le 2026-12-25)

- **Une promotion ne sait pas le faire** : ses effets sont `percent_off`,
  `unit_amount_off`, `fixed_unit_price`, `basket_amount_off`, `free_delivery`
  (`promotions.prisma`). Sa limite d'usage est prévue, pas bâtie.
- La passation écrit la commande dans une transaction (`PlaceShopOrderHandler.persist`),
  après avoir vérifié le total vu par le client (`ensureTotalSeen`).
- Le paiement se franchit une seule fois : `OrderSubjectSettlement.onPaid`, sous le
  verrou de la commande, dans la transaction du webhook, qui publie `order.paid`.
  L'e-mail d'une commande carte part de ce fait (`SendOrderSettledMail`).
- Le comptoir lit la commande par `HandoverSubjectReader`, déclaré par `handover` et
  implémenté par le commerce, sans aucun montant.

## 2. Décisions

- **C1 — Un contexte à part, `lafoliecoffee/order-gifts/`.** Une promotion change un
  prix ; un cadeau n'en change aucun. L'y loger ferait traverser le calcul des prix,
  la mercuriale et la facture à un objet qui vaut zéro.
- **C2 — Deux agrégats.** `GiftOffer` (nom en trois langues, quantité, clientèle,
  opération facultative, début, fin facultative, pause, archivage) et `OrderGift` (la
  commande, l'offre, le nom **figé**, l'issue au comptoir). La quantité ne descend pas
  sous ce qui est déjà engagé (409).
- **C3 — Le compte est tenu en base, et une annulation n'a rien à faire.** Retenir
  verrouille la ligne de l'offre (`FOR UPDATE`), compte ses cadeaux **dont la commande
  n'est pas `cancelled`** et qui ne sont pas rendus, puis insère, dans la transaction
  de la commande. Deux commandes simultanées ne prennent pas la 500ᵉ bouteille. Une
  annulation libère donc d'elle-même : quatre chemins écrivent `cancelled` (abandon,
  expiration, clôture, annulation), et aucun n'a à connaître les cadeaux. C'est la
  forme de la tenue du stock de vitrine. Unique : `(order_id, offer_id)`.
- **C4 — Pas de promesse retirée en silence.** Le client renvoie le cadeau qu'il a vu
  (`expectedGiftOfferId`). Épuisé entre-temps : 409 qui le dit, avant tout paiement,
  et il choisit de commander sans. Même principe que le total vu. L'intention
  Stripe déjà créée est rendue, comme sur les autres échecs de `persist`.
- **C5 — L'état se lit, il ne se recopie pas.** Retenu : commande vivante, non payée.
  Acquis : commande payée, ou sans rien à payer. Rendu : commande annulée, ou
  `released_at` posé par une modification (C6). Seule l'issue au comptoir s'écrit.
  `OrderSubjectSettlement` et le webhook ne changent pas.
- **C6 — Une modification** qui retire le dernier article éligible rend le cadeau.
  Elle n'en donne jamais un neuf.
- **C7 — Ce n'est pas une ligne de commande.** Ni total, ni TVA, ni facture, ni
  production ne bougent. Il s'imprime en mention sur la fiche de retrait.
- **C8 — Le comptoir** le reçoit par `HandoverSubject`, enrichi d'une liste de
  cadeaux sans montant. `handover` ne lit rien du commerce.
- **C9 — Qui compte.** La clientèle de l'offre, en ligne. La saisie de l'équipe n'en
  retient pas dans cette version.
- **C10 — Le droit** : une ressource neuve, `lfc_order_gifts`, accordée à l'écran.

Tables `order_gift_offers` et `order_gifts`, additives. Rien ne change tant
qu'aucune offre n'est ouverte.

## 2 bis. Le lot 1, précisément

- **Tables** (`prisma/schema/public/order-gifts.prisma`, migration additive) :
  - `order_gift_offers` : `id` ULID, `name` jsonb `{fr, en?, it?}`, `quantity` > 0,
    `audience` `pro | public | both` (CHECK), `operation_key` texte facultatif sans
    clé étrangère, `starts_at`, `ends_at` facultatif et postérieur au début (CHECK),
    `paused_at`, `archived_at`, `created_by`, `created_at` ;
  - `order_gifts` : `id` ULID, `offer_id` et `order_id` (`RESTRICT`), `gift_name`
    jsonb figé, `held_at`, `released_at`, `outcome` `given | not_given` (CHECK),
    `outcome_at`, `outcome_by`.
- **Port déclaré par la commande** (`orders/domain/ports/order-gifts.ts`),
  implémenté par `order-gifts/`, relié par un module global d'`appBootstrap/`, comme
  `LoyaltyVoucherRedemption` : `hold({ orderId, skus, audience, expectedOfferId, at })`
  rejoint l'unité de travail ambiante.
- **Passation** : `PlaceShopOrderHandler.persist` et `PlaceOrderHandler.persist`
  l'appellent après `orders.place`. `expectedGiftOfferId` est facultatif dans les deux
  contrats. Absent : le cadeau est retenu s'il en reste, sans refus sinon. Présent et
  plus disponible : 409 `orders.gift_exhausted`, rien n'est écrit. La saisie de
  l'équipe et les commandes non surveillées ne l'appellent pas (C9).
- **Éligibilité** : offre ouverte à l'instant, clientèle de la commande, et au moins un
  article de l'opération (`CatalogOperationsReader`) quand l'offre en nomme une. Une
  seule offre par commande : la plus ancienne ouverte.
- **Lectures** : `GET /shop/gifts` (publique, clientèle `public`) et
  `GET /shop/gifts/mine` (société agissante) rendent les offres **encore disponibles** :
  identifiant, nom, articles éligibles. Le nombre restant n'est servi qu'à l'équipe.
- **Équipe** (`/admin/gift-offers`, droit `lfc_order_gifts`) : lister, lire, créer,
  modifier, suspendre, reprendre, archiver ; chaque geste au journal. La lecture porte
  retenus, acquis, remis, restants.
- **Vue de commande** : `gifts` facultatif sur la vue client, pour la confirmation et
  l'e-mail du lot 2.

## 3. Lots

| Lot | Contenu                                                                         |
| --- | ------------------------------------------------------------------------------- |
| 1   | API : agrégats, tables, retenir, C6, routes et journal (§ 2 bis)                |
| 2   | Boutique et e-mail : offre, panier, refus C4, confirmation, trois langues       |
| 3   | Comptoir : mention au retrait, remis, non remis                                 |
| 4   | Back-office : créer, suspendre, archiver, suivre, prévoir par point et par jour |

**Preuves attendues** : dix passations simultanées pour une bouteille restante, une
seule la prend ; abandon, expiration, clôture et annulation libèrent chacun la
bouteille ; les totaux d'une commande avec et sans cadeau
sont identiques.

## 4. Risque

Des commandes jamais payées retiennent des bouteilles jusqu'à leur expiration. En
fin de quota, l'offre peut donc disparaître puis revenir quelques minutes.
