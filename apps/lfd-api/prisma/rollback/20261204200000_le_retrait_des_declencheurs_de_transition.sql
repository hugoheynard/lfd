-- RETOUR ARRIÈRE de 20261204200000_le_retrait_des_declencheurs_de_transition. MANUEL.
--
-- Repose les deux déclencheurs de transition et leur fonction, tels que
-- 20261204180000_le_registre_des_reglements_par_virement les avait posés.
-- À jouer, sur ordre de Hugo, avant de revenir à une image qui règle des
-- bons sans écrire `invoice_transfer_settlement` (une image d'avant le
-- registre). Puis rejouer la recopie de cette même migration (étape 3,
-- `ON CONFLICT DO NOTHING`, idempotente) : elle rattrape les règlements que
-- personne n'aurait rangés entre-temps.
--
-- Ce script n'efface rien. Le retour arrière du registre lui-même
-- (`20261204180000_….sql`) retire ces déclencheurs : il se joue APRÈS
-- celui-ci, jamais seul.

CREATE FUNCTION "public"."invoice_transfer_settlement_from_order"() RETURNS trigger AS $$
BEGIN
    INSERT INTO "public"."invoice_transfer_settlement" ("invoice_id", "bank_transfer_ref", "settled_at")
    SELECT io."invoice_id", NEW."bank_transfer_id", NEW."updated_at"
      FROM "public"."invoice_order" io
     WHERE io."order_id" = NEW."order_id"
       AND io."invoice_type" = '380'
    ON CONFLICT ("invoice_id") DO NOTHING;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "order_collection_settles_invoice"
    AFTER UPDATE OF "bank_transfer_id" ON "public"."order_collection"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    WHEN (NEW."bank_transfer_id" IS NOT NULL AND OLD."bank_transfer_id" IS NULL)
    EXECUTE FUNCTION "public"."invoice_transfer_settlement_from_order"();

CREATE CONSTRAINT TRIGGER "order_collection_settles_invoice_on_insert"
    AFTER INSERT ON "public"."order_collection"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    WHEN (NEW."bank_transfer_id" IS NOT NULL)
    EXECUTE FUNCTION "public"."invoice_transfer_settlement_from_order"();
