# Le récapitulatif des commandes, dans la boutique

## Partie 1 — l'explication simple

Dans « Mes commandes », un client pro filtre ses commandes par **jour de
retrait ou de livraison** (du… au…), coche celles qui l'intéressent, et demande
un **récapitulatif** (demande de Hugo, 2026-10-21) : à l'écran, en PDF A4 ou en
tableur.

Le récapitulatif se lit **comme une facture** (Hugo, 2026-10-21) : par produit,
la quantité et le HT ; puis le sous-total HT, les remises, les bons, la
livraison, les surtaxes, la TVA par taux et le TTC. Le bas est exactement la
somme des commandes, il n'y a pas d'écart d'arrondi à expliquer. Les montants
sont **ceux de la commande** : un remboursement ou un avoir posé plus tard n'est
pas déduit — le relevé comptable, ce sont les factures, et l'en-tête le dit.

Un principal qui a des sites voit une table par société (lui, puis chaque
site), puis un total général. Son détenteur et ses administrateurs voient tous
les montants de ses sites.

En annexe, la liste des **bons de commande inclus**, chacun avec son HT tel que
le bon l'imprime — les bons sont toujours HT, pour la question de l'arrondi
final (Hugo, 2026-10-21). Si la somme des bons s'écarte du sous-total HT, une
ligne nomme les gestes qui l'expliquent (remises, livraison…).

Sont exclues, et listées comme telles : les commandes annulées, et celles dont
le paiement est en attente ou refusé. Au plus 200 commandes à la fois.

```mermaid
flowchart LR
  F["filtre de jours et site"] --> S["sélection de commandes"]
  S --> R["POST orders/summary, sous le mur"]
  R --> E["panneau à l'écran"]
  R --> P["PDF A4"]
  R --> C["tableur CSV"]
```

## Partie 2 — technique

- **Le filtre** : `GET /companies/:companyId/orders?from=&to=` (`AAAA-MM-JJ`,
  bornes incluses sur `requested_delivery_date`, en `AND` sous le mur ; jour
  existant et début ≤ fin vérifiés par
  `apps/lfd-api/src/lafoliecoffee/orders/application/queries/company-order-day-range.ts`).
  Une borne posée exclut les commandes sans date.
- **Le mur** : `apps/lfd-api/src/lafoliecoffee/orders/infrastructure/company-order-wall.ts`,
  partagé par la liste et le récapitulatif — la société, ou ses sites pour
  le détenteur et l'admin du principal. `principal_sees_amount` ne règle que
  les e-mails aux contacts du principal, pas ce mur.
- **La route** : `POST /companies/:companyId/orders/summary` — une lecture
  (la sélection va dans le corps), `{ orderIds, format, period? }`,
  `format` ∈ `json | pdf | csv` (`packages/contracts/shop/src/company-orders.ts`,
  `ORDER_SUMMARY_MAX_ORDERS = 200`). Les trois formats passent par
  `loadCompanyOrderSummary`
  (`apps/lfd-api/src/lafoliecoffee/orders/application/queries/company-order-summary-support.ts`) :
  membre, plafond (400), puis une seule lecture ; un id hors du mur → 404 qui
  le nomme, jamais un récapitulatif partiel. `period` est informative : les ids
  font foi, le PDF et le CSV l'impriment (`order-summary-period.ts`).
- **L'agrégation, pure** : `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary.ts`.
  Par SKU, quantité + `line_total_cents` (un SKU à deux prix reste une ligne,
  sans prix unitaire) ; bas = sommes des colonnes des commandes, TVA par taux
  depuis `vat_shares` ; une commande sans `vat_shares` voit sa TVA rangée dans
  `unventilatedVatCents`, sans taux inventé. Pas de TTC par ligne : il est nul
  pour toute commande pro.
- **Le HT d'un bon** : une seule règle, `packages/money/src/order-pretax.ts`,
  lue par le bon (`order-sheet-pdf-totals.ts`) et par le récapitulatif.
- **Les papiers** : PDF `order-summary-pdf.ts`, `order-summary-pdf-frame.ts`,
  annexe `order-summary-pdf-orders.ts` ; CSV `order-summary-csv.ts`, cellules
  par `apps/lfd-api/src/platform/csv/csv-cells.ts` (partagée avec les CSV
  comptables ; un texte qui commence par `=`, `+`, `-`, `@` est neutralisé,
  sauf s'il est un nombre). Fichiers `recapitulatif-<société>-<AAAA-MM-JJ>.pdf|csv`.
- **La boutique** (`apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/`) :
  `order-day-filter/`, `order-selection-bar/` (le plafond dit d'avance),
  `order-summary-panel/`, `order-summary-orders/`, service
  `order-summary.service.ts` ; textes `client/copy/screens/order-summary.copy.ts`.
  Visible dans une société seulement.
- **Tests** : specs sous `orders/domain/services/__tests__/order-summary*.spec.ts`
  et `orders/application/queries/__tests__/`, e2e
  `apps/lfd-api/test/company-order-summary.e2e-spec.ts`.

## Reste à faire

- **« N sans date » n'est pas servi** : la liste est un tableau ; le compter
  demande de changer sa forme. L'écran dit la règle, pas le compte.
- Un récapitulatif pour les particuliers (commandes personnelles, sans
  société) serait une autre route, en TTC — non décidé.
