# La quantité minimale d'achat, par audience

> **État : en production.** Le multiple de commande, son voisin, a son plan :
> [`plan-multiple-de-commande.md`](plan-multiple-de-commande.md).

## Partie 1 — l'explication simple

Une déclinaison peut exiger un **minimum d'achat en pièces**, différent pour
les **particuliers** et pour les **professionnels** (Hugo, 2026-10-29 : le
catalogue ne sait pas distinguer d'office « à emporter » de « sur place », donc
le minimum ne dépend que de l'audience de qui commande).

- Il se saisit dans la carte « Options du commerce » de la fiche, par
  déclinaison. Une déclinaison autre que le défaut peut **suivre le minimum
  du défaut**. Vide = pas de minimum.
- C'est un entier **≥ 2** (1 ne dit rien). Un article **au poids** n'en a
  pas : il garde son minimum en grammes ([`vente-au-poids.md`](../pricing/vente-au-poids.md)).
- En boutique, le sélecteur part du minimum et le « − » ne descend jamais
  dessous ; sur une vignette, le premier « + » pose le minimum et le « − »
  retire la ligne entière.
- Le serveur refuse un devis ou une commande dont le total d'une référence
  est sous le minimum de la clientèle de la commande (409, qui nomme
  l'article et le minimum).
- **L'équipe n'y est pas tenue** (décidé par Hugo le 2026-11-23 : l'équipe
  commande ce qu'il faut, la production s'adapte) — saisie d'une commande pro,
  comptoir, modification par l'équipe.

## Partie 2 — technique

- **Référentiel** : `pim.product_variant.pro_min_quantity` et
  `public_min_quantity` (`INTEGER NULL`, `CHECK (>= 2)`), et
  `min_quantity_follows_default` (`CHECK` : le défaut ne se suit pas) —
  migration `20261029030000_la_quantite_minimale_saisie`. L'agrégat `Product`
  refuse une quantité < 2 (`InvalidMinQuantityError`), « suivre » sur le
  défaut (`DefaultVariantCannotFollowMinQuantityError`) et un minimum au poids
  (`MinQuantityOnWeightSaleError`). Un minimum posé puis passé au poids reste
  en base mais n'est plus servi.
- Geste `SetProductMinQuantitiesCommand`
  (`apps/lfd-api/src/pim/catalogue/product/sale/set-product-min-quantities.ts`),
  route `PUT /pim/catalogue/products/:id/variants/:variantId/min-quantities`
  (`http/product-min-quantities.controller.ts`), journal
  `product.min_quantities_changed` (avant/après : `followsDefault`, `pro`,
  `public`), émission de la fiche.
- **Fil** : le fait porte les minimums **effectifs** (héritage résolu),
  `minQuantities: { pro, public }`. Commerce : `catalog_items.pro_min_quantity`
  et `public_min_quantity` (migration `20261029030100_la_quantite_minimale_au_commerce`).
  `ShopItemView.minQuantity` sert le minimum de l'audience de qui regarde.
- **Le refus** vit dans `OrderLinePricing.priceAll`
  (`apps/lfd-api/src/lafoliecoffee/orders/application/services/order-line-pricing.service.ts`),
  seul passage du devis, de la passation et des lignes nouvelles d'une
  révision : `ensureMinimumQuantity` (`orders/domain/services/sale-quantity-rules.ts`)
  sur le total d'un SKU, `QuantityBelowMinimumError` (409). Il est sauté quand
  `OrderParties.minimumsWaived` est posé (`orders/application/services/order-parties.ts`),
  par la saisie de l'équipe, le comptoir et la modification par l'équipe.
- Une ligne **gardée** dont une révision change la quantité est tenue au
  minimum du jour de sa clientèle (`orders/revision/domain/services/revised-lines.ts`,
  `ensureKeptMinimums`) : son prix reste figé, une ligne inchangée n'est pas
  relue, un article sorti du catalogue depuis passe.
- Back-office : carte `pim/catalogue/product-form/form-sections/min-quantities/`,
  enregistrée sur sa route, hors de « Tout enregistrer ».
