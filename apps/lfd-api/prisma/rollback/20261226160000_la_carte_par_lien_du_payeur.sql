-- Retour arrière de 20261226160000_la_carte_par_lien_du_payeur.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Resserrer le CHECK échoue dès qu'une ligne `card_link` existe, et la table
-- est append-only (aucune ligne ne s'efface ni ne se réécrit). Le geste, dans
-- cet ordre :
--
--   1. vérifier qu'aucune facture 48 À PAYER n'est ouverte (code 48 sans
--      déjà-payé, ni réglée par `invoice_card_settlement`, ni créditée en
--      totalité) — elle se règle ou se crédite d'abord ;
--   2. pour chaque payeur dont le moyen courant est `card_link`, inscrire À
--      L'ÉCRAN (fiche du payeur, « Moyen de règlement ») le virement, daté :
--      le moyen courant redevient `bank_transfer` ;
--   3. seulement alors jouer ce fichier. Les lignes `card_link` passées
--      restent (un historique ne se réécrit pas) : le CHECK resserré est
--      donc posé `NOT VALID` — il refuse toute écriture neuve de
--      `card_link` sans relire le passé. Le bloc ci-dessous refuse tant
--      qu'un payeur a encore la carte pour dernier moyen inscrit.

BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM (
      SELECT DISTINCT ON ("legal_entity_id", "payer_company_id") "means"
      FROM "public"."payer_collection_means"
      WHERE "cancelled_at" IS NULL
      ORDER BY "legal_entity_id", "payer_company_id", "effective_from" DESC, "created_at" DESC
    ) AS "latest"
    WHERE "latest"."means" = 'card_link'
  ) THEN
    RAISE EXCEPTION 'Retour arrière refusé : des payeurs ont encore la carte par lien pour moyen. Inscrire le virement sur leur fiche, puis voir l''en-tête de ce fichier.';
  END IF;
END;
$$;

ALTER TABLE "public"."payer_collection_means"
    DROP CONSTRAINT "payer_collection_means_means";

ALTER TABLE "public"."payer_collection_means"
    ADD CONSTRAINT "payer_collection_means_means"
        CHECK ("means" IN ('sepa_debit', 'bank_transfer')) NOT VALID;

COMMIT;
