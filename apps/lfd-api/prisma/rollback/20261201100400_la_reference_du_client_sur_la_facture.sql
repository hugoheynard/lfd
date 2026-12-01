-- RETOUR ARRIÈRE de 20261201100400_la_reference_du_client_sur_la_facture
-- (documentation/commandes/passation/reference-de-commande-du-client.md, § 7).
--
-- 🔴 NE VAUT QUE TANT QU'AUCUNE FACTURE N'A ÉTÉ ÉMISE AVEC CES COLONNES.
-- Vérifier d'abord, et s'arrêter si la réponse n'est pas zéro :
--
--   SELECT count(*) FROM "public"."invoice_order"
--   WHERE "external_order_number" IS NOT NULL OR "pretax_cents" IS NOT NULL;
--
-- Au-delà, la référence et le HT figés d'une pièce émise sont une donnée de
-- facture : les retirer effacerait la page de correspondance des bons d'une
-- facture déjà remise au client, et casserait le rendu d'une pièce dont le
-- PDF n'est pas encore rangé (il se rend après l'émission, hors transaction,
-- en relisant `invoice_order`). Le geste se décide alors avec Hugo.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».

ALTER TABLE "public"."invoice_order" DROP CONSTRAINT IF EXISTS "invoice_order_credit_note_without_pretax";
ALTER TABLE "public"."invoice_order" DROP CONSTRAINT IF EXISTS "invoice_order_external_order_number_shape";
ALTER TABLE "public"."invoice_order" DROP COLUMN IF EXISTS "pretax_cents";
ALTER TABLE "public"."invoice_order" DROP COLUMN IF EXISTS "external_order_number";
