# Le sur mesure — un article fait pour certains clients

> **État : en production.** Le réglage « Qui peut le commander » du Catalogue
> publié décide désormais de l'accès ; il est décrit dans
> [`plan-qui-peut-commander.md`](plan-qui-peut-commander.md), dont le lot 2
> (resserrer) reste à faire. Cette doc tient ce qui est vrai du sur mesure
> lui-même : le fait du référentiel, les attributions, le mur, et le marqueur
> qui suit la ligne jusqu'au fournil et aux rapports. Le geste pas à pas est
> dans [`procedure-reserver-un-produit-a-des-pros.md`](procedure-reserver-un-produit-a-des-pros.md).

## Partie 1 — l'explication simple

Un article **sur mesure** est une recette ou un format fait pour un ou
quelques comptes pros. Il se règle **par déclinaison** : la « part » d'une
tarte peut être réservée à un client, la « tarte entière » rester ouverte à
tous.

- **Le référentiel ne connaît aucun client.** Il porte au plus un fait,
  « cette déclinaison est sur mesure », qui descend au commerce avec la fiche.
- **Le commerce attribue** la déclinaison à des comptes clients (Catalogue
  publié, ou la fiche du client, « Articles réservés »).
- **Sur mesure sans aucun compte attribué, l'article n'est servi à personne**
  — ni aux particuliers, ni à aucun pro. Un article fait pour un client ne
  peut donc jamais être exposé à tous par un oubli d'ordre des gestes.
- Les comptes attribués le voient ; les autres pros ne le voient pas
  (`hidden`) ou le voient grisé, non commandable (`visible_locked`), selon le
  réglage de l'article. Un particulier ne le voit jamais.
- Une fois commandée, la ligne **garde** l'information « vendue sur mesure » :
  la fiche d'atelier, le compte à produire, le colisage et deux rapports la
  lisent sans jamais relire le catalogue.

```mermaid
flowchart TD
  A[Lecteur du rayon] --> B{Particulier ?}
  B -- oui --> X[Absent]
  B -- non --> C{Accès effectif}
  C -- tout le monde --> S[Servi]
  C -- certains clients --> D{Ce compte, ou son principal, est attribué ?}
  D -- oui --> S
  D -- non, aucun compte --> X
  D -- non --> E{Visibilité}
  E -- hidden --> X
  E -- visible_locked --> L[Listé grisé, refus nommé à la commande]
```

## Partie 2 — technique

### Le fait du référentiel

- Colonne `pim.product_variant.custom_recipe` (`apps/lfd-api/prisma/schema/pim/product.prisma`,
  modèle `ProductVariant`). La colonne de fiche `pim.product.custom_recipe`
  reste en base, morte : plus rien ne la lit ni ne l'écrit.
- Geste `SetVariantCustomRecipeCommand`
  (`apps/lfd-api/src/pim/catalogue/product/variants/set-variant-custom-recipe.ts`),
  route `PUT /pim/catalogue/products/:id/variants/:variantId/custom-recipe`
  (`http/variant-custom-recipe.controller.ts`) : méthode de l'agrégat
  `Product`, journal `variantCustomRecipeChanged`, émission de la fiche dans
  la même unité de travail. Une déclinaison ajoutée hérite de la valeur du
  défaut ; un détachement emporte la valeur de sa déclinaison ; une
  restauration la garde.
- La case n'est plus à l'écran de la fiche : le réglage vit au Catalogue
  publié (`plan-qui-peut-commander.md`, A7). La route et le champ du fil
  restent, lus par le repli de l'accès.
- Le fil porte `customRecipe` **par déclinaison** (`packages/catalog-sync/src/snapshot.ts`,
  `apps/lfd-api/src/pim/channels/b2b-platform/products/catalog-facts.ts`). Un
  champ absent laisse la colonne du commerce intacte : jamais lu `false` par
  défaut, sans quoi un fait en vol rouvrirait un article fermé.
- Le canal `pim/channels/b2b-platform/custom-recipe/` publie
  `VariantCustomRecipeMarker` : passer une déclinaison sur mesure **par le
  vrai geste** (trace, fait émis). L'opération d'après-déploiement
  « Passer sur mesure les articles attribués à des comptes clients »
  (`apps/lfd-api/src/lafoliecoffee/catalog/infrastructure/custom-recipe-reconciliation.operation.ts`)
  l'appelle pour toute déclinaison ordinaire qui porte encore une attribution ;
  une déclinaison retirée de la vente y perd ses attributions par le geste
  journalisé du commerce.

### Au commerce

- `catalog_items.custom_recipe` (`apps/lfd-api/prisma/schema/public/catalog.prisma`),
  écrit par l'abonné `OnCatalogProductChangedHandler`
  (`lafoliecoffee/catalog/application/handlers/on-catalog-product-changed.handler.ts`)
  pour les articles en vente.
- Attributions : table `catalog_item_reservations` (`sku`, `company_id`,
  `reserved_at`, `reserved_by`), sans clé étrangère vers la société.
  Visibilité pour les autres pros : `catalog_item_overrides.reserved_visibility`
  (`hidden` | `visible_locked`). Routes sous `/admin/catalog`
  (`lafoliecoffee/catalog/http/admin-made-to-order.controller.ts`) :
  `made-to-order`, `reservations/:companyId`, `:sku/reservation`,
  `:sku/reserved-visibility`, `PUT|DELETE :sku/reservations/:companyId`.
- `catalog_item_overrides.is_made_to_order` est une colonne morte.
- **L'accès effectif** : `effectiveOrderAccess`
  (`lafoliecoffee/catalog/domain/order-access.ts`) — la décision du Catalogue
  publié (`order_access`), sinon `selected_accounts` si l'article est sur
  mesure ou réservé, sinon `everyone`.
- **Le mur** : `servedToViewer`
  (`lafoliecoffee/catalog/domain/served-to-viewer.ts`) juge après `servedTo`
  (audience, masquage, validation) : sur mesure sans réservation → absent pour
  tout pro ; pro anonyme → jamais un article réservé ; pro reconnu → servi
  s'il est réservataire, lui ou son principal actif, sinon `locked` ou
  `absent` selon la visibilité. Le fournil, l'heure limite et les bacs lisent
  `servedTo` seul et voient le sur mesure.
- Écrans : `b2b/catalogue/made-to-order-panel/` (badge « Sur mesure · à
  attribuer » ou « réservé à N comptes ») et
  `fiche-client/articles-reserves/` au back-office.

### Le marqueur figé sur la ligne

- `order_lines.made_to_order` (`BOOLEAN NULL`, `apps/lfd-api/prisma/schema/public/orders.prisma`),
  scellé à la composition de la commande par le lecteur de classement
  (`lafoliecoffee/catalog/infrastructure/prisma-order-line-classification.reader.ts`).
  `NULL` = ligne d'avant le suivi, jamais compté comme « non sur mesure ».
  Une ligne gardée d'une révision garde ce qu'elle a scellé.
- Fournil : `production_order_line.made_to_order` ; « SUR MESURE » sur la
  fiche d'atelier, le compte à produire et les bons du dossier du jour
  (`production/shared/print/domain/services/made-to-order.ts`). Le compte
  arrêté reste un total par SKU ; la part sur mesure a sa propre ligne au
  papier.
- Colisage : `packing.packing_line.made_to_order`, écrit par l'abonné du fait
  `production.packing_list_drawn` ; pastille « Sur mesure » à l'écran selon
  `packing_settings.show_made_to_order` (Réglages › Colisage).
- Rapports : le sur mesure par mois et par client
  (`lafoliecoffee/growth/http/admin-made-to-order-reports.controller.ts`) —
  HT des lignes avant remise de commande, jour de passation à Paris,
  commandes du périmètre du chiffre d'affaires, et un montant à part pour les
  lignes d'avant le suivi.

## Reste à faire

- Le lot 2 de [`plan-qui-peut-commander.md`](plan-qui-peut-commander.md) :
  reporter en `order_access` les articles que le repli ferme encore, puis
  retirer l'opération de rapprochement, la route et le champ `customRecipe`
  du référentiel, et le repli.
- Un SKU renommé laisse ses attributions sur l'ancien article retiré, qui ne
  sert plus personne.
