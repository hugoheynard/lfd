# Les déclinaisons — ce qu'on vend, c'est la déclinaison

> **État : en production.** Le sur mesure par déclinaison a sa propre doc,
> [`le-sur-mesure.md`](le-sur-mesure.md) ; le minimum d'achat aussi,
> [`la-quantite-minimale.md`](la-quantite-minimale.md).

## Partie 1 — l'explication simple

Une **fiche** du référentiel (« Tarte aux pommes ») porte une ou plusieurs
**déclinaisons** (« tarte entière », « part »). L'une est **le défaut** : elle
porte ce que les autres peuvent suivre (tarif, allergènes, nutrition,
minimum).

- **Le modèle est à plat** (Hugo, 2026-10-29) : chaque déclinaison a sa
  référence de vente (`P-ADQBEM-1`, `P-ADQBEM-2`), le défaut compris. Le
  panier, le devis, la commande, les mercuriales, les planchers, les paliers,
  les promotions et les engagements visent une référence de déclinaison, et
  ne valent que pour elle. La référence de la fiche ne vend rien : elle
  désigne la fiche.
- **Chaque déclinaison en vente a sa vignette au rayon**, pour les
  particuliers comme pour les pros, quand elle est dans leur audience. Elle
  s'affiche sous son nom seul.
- **Deux noms** : un **libellé interne** (l'onglet du référentiel) et un
  **nom de boutique**, traduisible, qui se lit en boutique, au devis, sur la
  commande, l'atelier et la facture.
- **Des photos propres, au besoin** : une ouverture et une vignette à elle ;
  sans photo propre, elle montre celle de la fiche, usage par usage.
- **Une audience propre, au besoin** : une déclinaison suit sa fiche, qui suit
  sa famille ; elle peut déroger (le cookie se vend au public, sa déclinaison
  « formule » au seul réassort des boutiques). Le défaut suit toujours la fiche.
- **Quatre gestes** sur une déclinaison : l'**archiver** (hors vente, la
  ligne et la référence restent), la **désarchiver**, en **faire la
  déclinaison par défaut**, ou la **détacher en produit** (une fiche neuve,
  inactive, qui reprend tout ce qu'elle voyait ; l'ancienne est archivée).

```mermaid
flowchart LR
  F["Famille, audience"] -->|hérite ou déroge| P["Fiche, audience ou vide"]
  P -->|hérite ou déroge| V["Déclinaison, audience ou vide"]
  V -->|audience effective| I["catalog_items.audience, par SKU"]
  I --> S["servedTo, servedToResupply"]
```

## Partie 2 — technique

### La référence de vente

- `shopSkuOf(item) = item.sku` (`apps/lfd-api/src/lafoliecoffee/catalog/domain/shop-sku.ts`),
  seul point qui décide de la clé ; ses jumelles en requête la citent.
  `shopItemName` rend le nom de la déclinaison seul.
- La migration `20261029180000_le_defaut_se_vend_sous_sa_reference` a réécrit
  la référence produit du défaut en sa référence de déclinaison dans toutes
  les tables du commerce, du fournil, du colisage et de la livraison. Les
  documents **émis** (`invoice.lines`, `billing_statement.body`) gardent ce
  qu'ils ont imprimé. `20261030100000_le_journal_parle_la_reference_de_vente`
  a traduit les charges du journal `growth`. Retours arrière écrits dans
  `apps/lfd-api/prisma/rollback/`, non appliqués.
- Aucun héritage tarifaire de la fiche vers ses déclinaisons. Le **tarif de
  base** d'une déclinaison peut suivre celui du défaut au référentiel
  (`pricingFollowsDefault`).
- Le changement de défaut ne déplace plus aucune décision : il ne touche que
  `catalog_items.is_default`.

### Les gestes (référentiel)

Chaque geste est une commande colocalisée de
`apps/lfd-api/src/pim/catalogue/product/variants/`, sous
`/pim/catalogue/products/:id/variants/:variantId/…`, journalisée, et émet la
fiche au commerce dans la même unité de travail. Les refus sont dans
`domain/errors/variant-lifecycle-errors.ts` et tenus par l'agrégat
(`domain/entities/variant-lineup.ts`).

| Geste                                             | Route                      | Refus                                                                                                                                                               |
| ------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Archiver (`discontinue-product-variant.ts`)       | `POST …/discontinue`       | le défaut tant qu'il en reste d'autres, la dernière vivante (on archive la fiche), une déjà archivée                                                                |
| Désarchiver (`restore-product-variant.ts`)        | `POST …/restore`           | une déclinaison détachée (`DetachedVariantNotRestorableError`, qui nomme le produit né)                                                                             |
| Faire le défaut (`make-variant-default.ts`)       | `POST …/make-default`      | déjà défaut, archivée, audience propre (`OwnAudienceVariantNotDefaultableError`), sœur qui suivrait un tarif d'une autre unité (`PricingAlignmentAcrossUnitsError`) |
| Détacher en produit (`detach-product-variant.ts`) | `POST …/detach`            | le défaut, une archivée                                                                                                                                             |
| Libellé interne (`rename-product-variant.ts`)     | `PUT …/name` (`{ label }`) | libellé vide                                                                                                                                                        |
| Nom de boutique (`set-variant-shop-name.ts`)      | `PUT …/shop-name`          | —                                                                                                                                                                   |
| Audience (`set-variant-audience.ts`)              | `PUT …/audience`           | le défaut (`DefaultVariantOwnAudienceError`)                                                                                                                        |

- **Archiver** pose `product_variant.is_discontinued`. La déclinaison reste
  dans l'agrégat ; son rang reste pris (`nextVariantPosition` = plus haut
  rang + 1), sa référence n'est jamais réattribuée (`pim.sku_registry`).
- **Faire le défaut** : la nouvelle reçoit en propre les valeurs résolues
  qu'elle suivait (tarif, allergènes, nutrition, minimum), drapeaux « suit le
  défaut » remis à `false` ; l'ancienne garde ses valeurs ; les sœurs suivent
  la nouvelle. Une sœur qui suit une moitié de fiche que le défaut n'a jamais
  déclarée tout en gardant une saisie à elle est refusée
  (`DormantSheetWouldWakeError`).
- **Détacher** : le nouveau produit (nouvel id, nouvelle référence, article
  `<SKU>-1`) naît inactif sous le nom de la déclinaison, avec tout ce qu'elle
  voyait — réglages propres et hérités, famille, TVA, textes, visuels, et la
  composition en ingrédients (`ProductCompositionCopier`, implémenté par la
  provenance, relié dans `appBootstrap/wiring/pim/cited-allergens-feed.module.ts`).
  L'audience : celle de la déclinaison si elle en a une, sinon celle **posée**
  sur la fiche d'origine (`null` compris). Les conditionnements ne sont pas
  copiés ; les tarifs posés sur l'ancienne référence ne suivent pas. La
  filiation se trace des deux côtés : `pim.product.origin_variant_id`,
  `pim.product_variant.detached_to_product_id`, et
  `pim.product_variant.detached_from_variant_id` sur la déclinaison copiée —
  jamais réécrite, elle désigne le continuateur même si le défaut change.

### L'identité

- `pim.product_variant.name` (jsonb localisé) est le **nom de boutique** ; il
  part sur le fil (`nameTranslations` avec repli sur les traductions de la
  fiche quand le nom français est celui de la fiche).
  `internal_label TEXT NULL` est le libellé interne, lu `internal_label ??
name.fr`, et figé au premier écart : changer le nom de boutique d'une
  déclinaison au libellé `NULL` y écrit d'abord l'ancien `name.fr`.
- Journal : `variant.renamed` = nom de boutique, `variant.internal_label_changed`
  = libellé.
- Back-office : la carte « Identité de la déclinaison »
  (`pim/catalogue/product-form/form-sections/variant-identity/`), enregistrée
  seule, ouverte sur toute déclinaison ; elle porte aussi le sélecteur
  d'audience (`form-sections/variant-audience/`). Un callout sous la barre
  dit que l'onglet est un nom interne.
- Les écrans du personnel (atelier, colisage, bons) lisent le nom figé sur la
  ligne de commande, donc le nom de boutique.

### L'audience par déclinaison

- `pim.product_variant.audience TEXT NULL` (`CHECK` sur les quatre valeurs,
  migration `20261124210000_l_audience_par_declinaison`) ; `NULL` = suit la
  fiche. L'héritage à trois niveaux est écrit une fois.
- La complétude se juge par déclinaison contre son audience effective : un
  prix n'est exigé que pour l'audience de cette déclinaison ; une déclinaison
  `resupply` n'en exige aucun.
- Le fil porte l'audience effective de chaque déclinaison, champ optionnel
  (absent → audience de l'en-tête). L'instantané d'une déclinaison qui suit
  sa fiche n'a pas de clé `audience`, pour ne pas faire paraître chaque fiche
  modifiée à la révision du catalogue.
- Le commerce écrit l'audience de chaque article (`putOnSale`) et pose
  l'attente de validation publique ou pro **quand l'audience d'un article
  s'élargit** à cette clientèle (décidé par Hugo le 2026-11-24).
  `catalog_entries.variants` porte l'audience de chaque déclinaison ; le
  Catalogue publié juge chaque cellule sur elle.
- Journal : `product.variant_audience_changed`.
- 🔴 Un retour arrière du code d'avant la colonne ouvrirait une déclinaison
  `resupply` au public : remettre d'abord chaque déclinaison sur l'audience
  de sa fiche.

### Les photos

Décidé par Hugo le 2026-12-30 : sans photo propre, une déclinaison garde celle
de la fiche, séparément pour l'ouverture et la vignette.

- **La table** : `pim.variant_media`, clé `(variant_id, role)`, `CHECK` sur
  `hero` et `thumbnail`, les deux seuls usages que la boutique montre. Aucune
  ligne = elle suit la fiche. Une galerie par déclinaison n'existe pas.
- **Une seule fonction décide** : `visualsSeenByVariant`
  (`apps/lfd-api/src/pim/catalogue/product/domain/services/variant-visuals.ts`).
  Le repli se fait au référentiel ; le commerce reçoit le résultat.
- 🔴 **Deux faits écrivent les photos d'un article**, et les deux portent celles
  des déclinaisons : `pim.product_media_changed` (`variants`) et
  `pim.catalog_product_changed` (`image` et `thumbnail` de la déclinaison). N'en
  servir qu'un ferait effacer la photo propre au premier prix enregistré.
  Champ **absent** = celle de la fiche ; **`null`** = aucune photo.
- **La route** : `PUT /pim/catalogue/products/:id/variants/:variantId/media`,
  l'état entier `{ hero, thumbnail }`, `null` = suit la fiche. Journal :
  `product.variant_media_saved`, qui ne périme pas la signature.
- **La médiathèque** compte ces photos parmi les images affichées, archivées
  comprises : elle refuse de les supprimer, les remplace et les recadre.
- **Détacher** donne au produit né les photos que la déclinaison montrait.
- « Sans image », dans la liste des fiches, parle de la photo de la fiche seule.
- **L'écran** : la carte « Photos de la déclinaison », sous les visuels, dès que
  la fiche a plusieurs déclinaisons ou qu'une photo propre existe. Le geste
  principal pose la photo aux deux usages : une ouverture seule laisserait
  l'ancienne vignette au rayon.
- 🔴 Un retour arrière du code ignore ces champs et remet la photo de la fiche ;
  réémettre la fiche corrige.

### Le rayon

- Tout article en vente est en rayon : aucune option par fiche, plus de
  colonne `variants_as_tiles` (supprimée par
  `20261127220000_les_vignettes_sans_option`). Le fait
  `product.variants_as_tiles_changed` reste lisible au journal ; plus rien ne
  l'émet.
- La succession d'un article détaché (habitudes, alertes) suit
  `catalog_items.detached_from_variant_sku` quand un frère la porte, sinon le
  défaut (`directSuccessorsOf`). Les fiches détachées avant la trace restent
  sur la règle du défaut.

## Reste à faire

- `DefaultVariantChangeSuspendedError` et la porte fermée du changement de
  défaut (`domain/services/default-variant-change-closed.ts`) ne sont plus
  liées ; gardées pour un retour arrière de la bascule, elles peuvent partir.
- Aucun écran ne liste, au détachement, les tarifs qui visaient l'ancienne
  référence.
- Les déclinaisons **incomplètes** du Catalogue publié montrent l'audience de
  la fiche : le fait ne porte pour elles que leurs manques.
