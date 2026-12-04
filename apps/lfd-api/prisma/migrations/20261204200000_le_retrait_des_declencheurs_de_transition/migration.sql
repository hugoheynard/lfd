-- LE RETRAIT DES DÉCLENCHEURS DE TRANSITION du registre des règlements par virement
-- (documentation/comptabilite/facturation/le-bloc-invoicing.md, § 3.1).
--
-- L'image en ligne écrit elle-même `invoice_transfer_settlement` dans la
-- transaction qui règle les bons : les deux déclencheurs qui recopiaient
-- depuis `order_collection` les règlements de l'image d'avant n'ont plus
-- d'objet.
--
-- 1. Le contrôle : toute facture 380 dont un bon est réglé par virement a sa
--    ligne au registre — celles que le déclencheur a écrites pendant la
--    fenêtre de déploiement comprises. Un bon réglé sans facture 380 n'en
--    attend pas (l'écart `order_without_invoice` du contrôle de cohérence).
--    Une facture sans sa ligne arrête la migration : rien n'est appliqué.
-- 2. Le retrait des deux déclencheurs et de leur fonction.
--
-- Retour arrière (MANUEL) : `prisma/rollback/20261204200000_le_retrait_des_declencheurs_de_transition.sql`.

SET lock_timeout = '5s';

-- 1. Le contrôle.
DO $$
DECLARE
    missing TEXT;
BEGIN
    SELECT string_agg(i."number", ', ' ORDER BY i."number") INTO missing
      FROM "public"."invoice" i
     WHERE EXISTS (SELECT 1
                     FROM "public"."invoice_order" io
                     JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
                    WHERE io."invoice_id" = i."id"
                      AND io."invoice_type" = '380'
                      AND oc."bank_transfer_id" IS NOT NULL)
       AND NOT EXISTS (SELECT 1
                         FROM "public"."invoice_transfer_settlement" s
                        WHERE s."invoice_id" = i."id");
    IF missing IS NOT NULL THEN
        RAISE EXCEPTION 'le_retrait_des_declencheurs_de_transition: facture(s) % — un bon est réglé par virement et le registre des règlements n''a pas sa ligne ; rejouer la recopie (étape 3 de 20261204180000_le_registre_des_reglements_par_virement, idempotente) avant de redéployer ; rien n''est appliqué', missing;
    END IF;
END;
$$;

-- 2. Le retrait.
DROP TRIGGER "order_collection_settles_invoice" ON "public"."order_collection";
DROP TRIGGER "order_collection_settles_invoice_on_insert" ON "public"."order_collection";
DROP FUNCTION "public"."invoice_transfer_settlement_from_order"();
