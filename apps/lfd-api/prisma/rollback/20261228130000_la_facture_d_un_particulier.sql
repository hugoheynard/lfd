-- Retour arrière de 20261228130000_la_facture_d_un_particulier.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- 🔴 Dès qu'UNE facture a été établie pour un particulier, NE PAS le jouer : la
-- colonne dit quelle vente elle facture, et une seconde facture deviendrait
-- possible. Il s'arrête de lui-même. Retirer le code suffit : la colonne vide ne
-- gêne personne.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."one_off_buyer" WHERE "order_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'des ventes à des particuliers sont facturées : garder la colonne';
  END IF;
END $$;

ALTER TABLE "public"."one_off_buyer"
    DROP CONSTRAINT "one_off_buyer_order_id_fkey",
    DROP CONSTRAINT "one_off_buyer_order_is_retail";
DROP INDEX "public"."one_off_buyer_order_id_key";
ALTER TABLE "public"."one_off_buyer" DROP COLUMN "order_id";

CREATE OR REPLACE FUNCTION "public"."refund_credit_written_once"() RETURNS trigger AS $$
BEGIN
    IF NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION 'refund_credit : le rapprochement du remboursement % est écrit (avoir %, %) et ne change plus — une seconde écriture est une erreur du rapprochement, pas une correction.',
            OLD."refund_id", OLD."credit_note_id", OLD."reason";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
