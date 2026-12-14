-- LE MULTIPLE DE COMMANDE SAISI — lot X1 de `documentation/catalogue/plan-multiple-de-commande.md`.
--
-- Par déclinaison, un multiple par AUDIENCE (Q1) : une colonne pro, une
-- colonne public, en PIÈCES (entier >= 2 — 1 ne dit rien, Q2). `NULL` est la
-- donnée : aucun multiple. Pas de drapeau propre : « suit le défaut » est celui
-- du minimum (`min_quantity_follows_default`), une seule case pour les options
-- du commerce.
--
-- ADDITIF : deux colonnes nullables, aucun remplissage — tout l'existant naît
-- sans multiple.
--
-- Retour arrière : supprimer les deux colonnes (seul ce plan les lit).

SET lock_timeout = '5s';

ALTER TABLE "pim"."product_variant"
  ADD COLUMN "pro_order_multiple" INTEGER,
  ADD COLUMN "public_order_multiple" INTEGER,
  ADD CONSTRAINT "product_variant_pro_order_multiple_check"
    CHECK ("pro_order_multiple" >= 2),
  ADD CONSTRAINT "product_variant_public_order_multiple_check"
    CHECK ("public_order_multiple" >= 2);
