-- LA FACTURE D'UNE VENTE À UN PARTICULIER, À SA DEMANDE
-- (documentation/comptabilite/facturation/plan-factures-des-particuliers.md,
-- § 2.4 ; décidé par Hugo le 2026-12-22).
--
-- 1. `one_off_buyer.order_id` : la commande dont la vente est facturée à cet
--    acheteur. Unique : une vente n'a qu'une facture. Sa clé étrangère vise la
--    VENTE : sans vente enregistrée, pas d'acheteur, donc pas de facture. Réservée
--    aux acheteurs `retail` : l'export comptable écarte leurs factures.
-- 2. `refund_credit_written_once` laisse passer UN changement : le remboursement
--    que porte un mouvement de vente à un particulier, noté « ajustement sans
--    avoir » avant que la vente soit facturée, prend l'avoir que sa facture
--    appelle. Une fois l'avoir posé, plus rien ne change. Pour un pro, un
--    ajustement n'a jamais de mouvement : la règle est celle d'hier. La fonction
--    repart mot pour mot de sa définition de `20261110010100`, la seule avant
--    celle-ci (relu le 2026-12-22) ; le déclencheur ne change pas.
--
-- ADDITIVE : une colonne vide, aucune ligne écrite, aucun droit accordé. L'image
-- en ligne ignore la colonne et n'écrit jamais ce changement.
--
-- Retour arrière : `prisma/rollback/20261228130000_la_facture_d_un_particulier.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."one_off_buyer" ADD COLUMN "order_id" TEXT;

ALTER TABLE "public"."one_off_buyer"
    ADD CONSTRAINT "one_off_buyer_order_is_retail"
        CHECK ("order_id" IS NULL OR "ledger_choice" = 'retail');

CREATE UNIQUE INDEX "one_off_buyer_order_id_key" ON "public"."one_off_buyer"("order_id");

ALTER TABLE "public"."one_off_buyer"
    ADD CONSTRAINT "one_off_buyer_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "public"."retail_sale"("order_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE OR REPLACE FUNCTION "public"."refund_credit_written_once"() RETURNS trigger AS $$
BEGIN
    IF OLD."reason" = 'adjustment' AND OLD."credit_note_id" IS NULL
       AND NEW."reason" = 'credit_note' AND NEW."credit_note_id" IS NOT NULL
       AND NEW."refund_id" = OLD."refund_id"
       AND EXISTS (SELECT 1 FROM "public"."retail_sale_movement" m
                    WHERE m."refund_id" = OLD."refund_id" AND m."kind" = 'refund') THEN
        RETURN NEW;
    END IF;
    IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'refund_credit : le rapprochement du remboursement % est écrit (avoir %, %) et ne change plus — une seconde écriture est une erreur du rapprochement, pas une correction.',
            OLD."refund_id", OLD."credit_note_id", OLD."reason";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
