# Plan — le multiple de commande, par audience

> 📐 Écrit le 2026-12-14, décisions validées par Hugo le même jour. **X1, X2
> et X3 bâtis le 2026-12-14** (backend) ; X4 (les écrans) reste à faire.
> Demande de la production, relayée par Hugo le 2026-12-14 : le pain lobster ne
> se vend qu'« à la plaque ». Hugo : « il ne faut pas une unité plaque, c'est
> une erreur » ; « il manque une donnée pour dire qu'un produit ne se commande
> qu'en multiples (par audience) ».

## 1. En simple

Une plaque de lobster, c'est N pains. On ne crée pas d'unité « plaque » : le
pain reste vendu **à la pièce**, et sa fiche dit « se commande par **N** ».
Le client choisit 12, 24, 36… ; le sélecteur avance de N en N et l'étiquette
dit « par 12 ». Le serveur refuse 15.

```mermaid
flowchart LR
  F["Fiche produit<br/>Options du commerce<br/>multiple pro, multiple public"] -->|fil catalogue| C["catalog_items<br/>pro_order_multiple, public_order_multiple"]
  C --> S["Sélecteurs boutique et back-office<br/>pas de N, départ à N"]
  C --> J["Devis, passation, révision,<br/>panier récurrent<br/>refus 409 hors multiple"]
```

C'est le jumeau du minimum ([`plan-quantite-minimale.md`](plan-quantite-minimale.md)) :
même niveau (la déclinaison, avec « suit le défaut »), même forme (une valeur
par audience, `null` = aucune), même fil, même juge. Il existe déjà un pas pour
la vente au poids (`weightStepGrams`) : le multiple est son pendant en pièces.

## 2. Ce qui existe (ouvert le 2026-12-14)

- **Le minimum par audience** : `pro_min_quantity` / `public_min_quantity` sur
  `pim.product_variant` et `catalog_items`, résolus par l'héritage côté
  référentiel, servis par `minQuantityFor(minimums, audience)`
  (`apps/lfd-api/src/lafoliecoffee/catalog/domain/catalog-min-quantities.ts:21`).
- **Le juge du minimum** : `ensureMinimumQuantity`, sur le total FUSIONNÉ d'un
  SKU (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/sale-quantity-rules.ts:93`),
  appelé par `OrderLinePricing` (`order-line-pricing.service.ts:410`) — seul
  passage du devis, de la passation (en ligne, staff, comptoir) et des lignes
  d'une révision (`ensureKeptMinimums`, `:202`) — et par le contrôle d'un panier
  planifié (`planned-line-judges.ts:98`, port `PlannedBasketCheck` du bloc
  `recurring`).
- **Le pas au poids** : `ensureWeight` refuse un poids hors du pas
  (`WeightOffStepError`, `sale-quantity-rules.ts:57-73`) ; côté écran,
  `saleStepOf` rend 1 pour une pièce (`packages/b2b-ui/src/catalog/sale-terms.ts`).
- **Le réassort des boutiques** ne lit ni minimum ni pas (aucun usage hors
  d'un test dans `lafoliecoffee/resupply/`).

## 3. Décisions proposées

| #   | Question                        | Proposition                                                                                                                                                                                         |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Niveau et forme                 | La déclinaison, une valeur pro et une valeur public, `null` = aucune ; « suit le défaut » partagé avec le minimum (une seule case pour les options du commerce).                                    |
| Q2  | Unité                           | Des pièces, entier ≥ 2. Une déclinaison au poids n'en porte pas (refus au référentiel), comme le minimum.                                                                                           |
| Q3  | Minimum et multiple ensemble    | **Refusé à la fiche** si le minimum n'est pas un multiple du multiple (12 et 15). Le minimum peut rester vide : le multiple vaut alors minimum (on ne commande pas 0 < q < N).                      |
| Q4  | Sur quoi on juge                | Le total fusionné d'un SKU, comme le minimum. Refuser, jamais arrondir : un arrondi serait un autre montant que celui lu.                                                                           |
| Q5  | Où                              | Partout où juge le minimum : devis, passation (en ligne, staff, comptoir, commande sur stock), révision, panier récurrent. Même règle pour l'équipe (Q6 du minimum).                                |
| Q6  | Réassort des boutiques          | **Exempt**, comme pour le minimum : c'est un mouvement interne, la boutique reçoit ce que le fournil a monté.                                                                                       |
| Q7  | Commandes et gabarits existants | Une ligne GARDÉE inchangée n'est pas relue (comme le minimum) ; une ligne gardée dont la quantité change est tenue au multiple du jour. Un panier récurrent hors multiple est signalé, pas modifié. |
| Q8  | Libellé                         | « Par 12 » sur la vignette et le sélecteur ; refus : « Le pain lobster se commande par 12 : 15 n'en est pas un multiple. Choisissez 12 ou 24. »                                                     |

## 4. Les lots

### X1 — le référentiel (PIM) — ✅ bâti le 2026-12-14

Migration `20261214130000_le_multiple_de_commande_saisi`. La commande est
ÉLARGIE : `PUT …/variants/:variantId/min-quantities` accepte
`orderMultiples` à côté de `minQuantities`, facultatif — absent, le multiple
posé reste inchangé (l'écran d'aujourd'hui ne l'efface pas) ; ignoré avec
`"follow"`. La règle de Q3 vit dans `nextCommerceOptions`
(`apps/lfd-api/src/pim/catalogue/product/domain/entities/variant-commerce-options.ts`) ; un minimum hors du multiple est un 400
(`catalogue.variant.min_quantity_off_order_multiple`). Le fait
`product.min_quantities_changed` ne porte `orderMultiples` que quand ils
changent.

- `pim.product_variant` : `pro_order_multiple INTEGER NULL`,
  `public_order_multiple INTEGER NULL`, `CHECK (>= 2)` chacun. Migration
  **additive**, aucun remplissage : tout l'existant naît sans multiple.
- Value object `OrderMultiples { pro, public }` à côté de `MinQuantities`
  (`pim/catalogue/product/domain/value-objects/`), et la règle de Q3 dans
  l'agrégat, qui lit les deux ensemble.
- Commande colocalisée : soit `SetProductMinQuantities` élargie en
  « options du commerce » (un seul geste, une seule case « suit le défaut »),
  soit une commande sœur. **Proposé : l'élargir**, sinon Q3 se jugerait sur
  deux écritures séparées. Le fait de journal garde son nom
  (`product.min_quantities_changed` est une valeur écrite) et gagne les champs.

### X2 — le fil vers le commerce — ✅ bâti le 2026-12-14 (fil v20)

Migration `20261214130100_le_multiple_de_commande_au_commerce`, qui redéfinit
aussi le déclencheur des versions de `catalog_items` avec les deux colonnes.

- Version suivante du fil : `orderMultiples: { pro, public }` ; un fait d'avant
  se range sans multiple.
- `catalog_items.pro_order_multiple`, `public_order_multiple`, migration
  additive ; `orderMultipleFor(audience)` à côté de `minQuantityFor`.
- Les vues servies (`ShopItemView`, catalogue staff, `list-catalog`) portent
  `orderMultiple?: number | null`, à côté de `minQuantity` : un champ ajouté, le
  contrat servi ne casse pas.

### X3 — le juge (commerce) — ✅ bâti le 2026-12-14

Le multiple tient pour l'équipe aussi, alors que le minimum ne la tient plus
depuis le 2026-11-23 (`minimumsWaived`) : c'est la lecture de Q5 retenue
(« même règle pour l'équipe »), à confirmer par Hugo.

- `ensureOrderMultiple` dans `sale-quantity-rules.ts`, appelé à côté de
  `ensureMinimumQuantity` aux mêmes endroits (`order-line-pricing.service.ts`,
  `planned-line-judges.ts`) ; erreur `QuantityOffMultipleError`
  (`BusinessError`, 409, `orders.line.quantity_off_multiple`).
- Tests : domaine (12, 24 passent ; 15 et 6 refusés ; poids ignoré), handlers,
  e2e « 15 → 409 » en ligne et au comptoir, e2e révision.

### X4 — les écrans

- Fiche produit, carte « Options du commerce » : deux champs « Par » à côté
  des minimums.
- `packages/b2b-ui` : `saleStepOf` rend le multiple pour une pièce,
  `firstQuantityOf` part du plus grand du minimum et du multiple ; la
  boutique, la nouvelle commande du back-office, le comptoir et la commande sur
  stock suivent. Les refus de révision (`revision-refusals.ts`, deux apps)
  connaissent le code neuf.

## 5. Ce qui n'est pas vérifié

- Que le panier (`shop-cart`) laisse le serveur juger sans contrôle propre de
  quantité (supposé : il passe par `shop-cart-quoting.service.ts`, donc par
  `OrderLinePricing`).
- La forme exacte de la carte « Options du commerce » aujourd'hui
  (`min-quantities-form.ts`) et si elle partage déjà sa case « suit le défaut ».
- Le nombre de pains par plaque pour le lobster : à demander à la production.
