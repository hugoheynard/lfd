-- ───────────────────────────────────────────────────────────────────────────
-- LES LIEUX DE RÈGLEMENT HORS SYSTÈME — prépayé en boutique, par une
-- application tierce.
--
-- Plan documentation/commandes/passation/plan-modes-de-reglement-particulier.md,
-- § 3.1 (lot B1). Seule dans son dossier : Postgres refuse d'utiliser une
-- valeur d'enum dans la transaction qui l'ajoute, et le dossier suivant s'en
-- sert dans ses CHECK.
--
-- ADDITIVE : aucune ligne réécrite.
--
-- Retour arrière : `prisma/rollback/20261226120000_les_lieux_de_reglement_hors_systeme.sql`.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

ALTER TYPE "public"."SettlementVenue" ADD VALUE IF NOT EXISTS 'shop_till_prepaid';
ALTER TYPE "public"."SettlementVenue" ADD VALUE IF NOT EXISTS 'third_party_app';
