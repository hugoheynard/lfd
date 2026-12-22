# La fiche supprimée — un cran après l'archivage

> **État : en production.** Décidé par Hugo le 2026-11-10 : des archives
> propres, sans détruire la ligne (`CLAUDE.md` § 3 : pas de `DELETE` physique
> sur un agrégat métier).

## Partie 1 — l'explication simple

- **Archivée** : la fiche est hors vente, consultable dans les archives,
  restaurable en brouillon.
- **Supprimée** : elle n'apparaît plus nulle part dans le référentiel,
  archives comprises, et ne se restaure pas depuis l'écran. La ligne reste en
  base et **son SKU reste pris** : il ne sera jamais réattribué.
- **Un seul garde-fou : la fiche est archivée.** Qu'elle ait été vendue ne
  compte pas : les commandes portent leur instantané, le commerce l'a déjà
  retirée de la vente à l'archivage.
- Le geste : page des produits, onglet « Archivées », bouton « Supprimer » sur
  la ligne, avec une confirmation qui répète le SKU et le nom. Droit
  `pim_catalog:write`.
- Le journal garde le fait `product.deleted` avec le SKU et le nom : c'est par
  lui qu'on retrouve une fiche que plus aucun écran ne montre. La remettre en
  archives serait un geste d'entretien, pas un bouton.

## Partie 2 — technique

- `deleted` dans l'enum `ProductStatus` (`apps/lfd-api/prisma/schema/pim/product.prisma`,
  migration `20261110030000_une_fiche_supprimee`), dans le domaine et dans
  `@lfd/pim-contracts`.
- Agrégat (`apps/lfd-api/src/pim/catalogue/product/domain/entities/product.ts`, transitions dans `product-lifecycle.ts`) :
  `delete()` refuse hors `archived` (`NotArchivedProductNotDeletableError`,
  409, qui nomme le statut réel) ; une supprimée refuse toute autre
  transition, restaurer et archiver compris (`DeletedProductNotChangeableError`).
- `DeleteProductCommand` (`apps/lfd-api/src/pim/catalogue/product/lifecycle/delete-product.ts`) :
  refus avant toute écriture, puis dans une unité de travail le journal
  (`PIM_EVENTS.productDeleted`, charge `{ subjectLabel, sku, name }`), la
  sauvegarde et l'émission. Le fait émis porte `archived` au commerce
  (`STATUS_OF`, `pim/channels/b2b-platform/products/catalog-facts.ts`) : le
  miroir ne fait pas la différence.
- Route `DELETE /pim/catalogue/products/:id`
  (`http/product-deletion.controller.ts`), 204.
- Les lecteurs du référentiel qui listent « tout » ou « tout sauf brouillon »
  excluent `deleted` (listes, comptes par famille, matrice des allergènes,
  propagation des allergènes, avertissements de conformité) ; le détail d'une
  supprimée rend 404.
- Ne bougent pas : le registre des SKU (porte `sku-never-recycled`), le miroir
  du commerce, la lignée d'un détachement (une supprimée garde ses clés).

## Reste à faire

- Le même statut pour une déclinaison arrêtée et pour une famille archivée
  vide, par le même geste.
- Une purge physique, si elle devenait utile, serait un outil d'entretien qui
  partirait de ce statut.
