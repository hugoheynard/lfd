-- LE RÈGLEMENT D'UNE FACTURE PAR VIREMENT, RANGÉ PAR LE BLOC : `invoice_transfer_settlement`
-- (documentation/comptabilite/facturation/plan-ce-que-le-bloc-sait-de-ses-factures.md, § 3, § 4, lot X2).
--
-- Le bloc `invoicing` tient lui-même « cette facture est réglée par tel
-- virement reçu » : « à rapprocher » n'a plus à recevoir la liste de toutes
-- les factures réglées. Une facture, un règlement, pour toujours.
--
-- ADDITIVE : une table neuve, recopiée des bons (`order_collection` ×
-- `invoice_order`, rien n'y est modifié), quatre déclencheurs neufs.
--
-- 1. La table, immuable (`invoice_transfer_settlement_immutable`).
-- 2. Les déclencheurs de TRANSITION, différés, sur UPDATE et sur INSERT
--    (un bon sans ligne d'encaissement se règle par un upsert) : pendant la fenêtre de
--    déploiement, l'image en ligne règle des bons sans écrire le registre ;
--    à la validation, la ligne manquante est écrite depuis le bon. La
--    nouvelle image l'écrit elle-même dans la même transaction :
--    `ON CONFLICT DO NOTHING`, rien à faire. `OLD … IS NULL` dit « vient
--    d'être réglé » sans `<>` (qui vaudrait NULL) ; la clause `WHEN` évite un
--    événement différé à chaque sauvegarde d'un bon. Posé AVANT la recopie :
--    un règlement concurrent est couvert par lui ou par la recopie. Retiré
--    en X3.
-- 3. La recopie : la facture 380 de chaque bon réglé par virement,
--    `settled_at` = l'`updated_at` du bon (l'instant du règlement : le bon est
--    terminal une fois réglé). Le plus petit virement, puis le plus ancien
--    bon : une ligne déterministe, que l'outil
--    `invoicing:transfer-settlements --dry-run` relit par la même requête.
-- 4. La vérification : une facture dont les bons citent deux virements, ou
--    dont des bons sont réglés et d'autres non, arrête la migration — rien
--    n'est appliqué.
--
-- Retour arrière : `prisma/rollback/20261204180000_le_registre_des_reglements_par_virement.sql`.

SET lock_timeout = '5s';

-- 1. La table.
CREATE TABLE "public"."invoice_transfer_settlement" (
    "invoice_id"        TEXT NOT NULL,
    "bank_transfer_ref" TEXT NOT NULL,
    "settled_at"        TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_transfer_settlement_pkey" PRIMARY KEY ("invoice_id"),
    CONSTRAINT "invoice_transfer_settlement_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "invoice_transfer_settlement_settled_at_idx"
    ON "public"."invoice_transfer_settlement"("settled_at");

CREATE FUNCTION "public"."invoice_transfer_settlement_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'invoice_transfer_settlement_immutable: le règlement de la facture % par virement ne se modifie ni ne s''efface', OLD."invoice_id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_transfer_settlement_immutable"
    BEFORE UPDATE OR DELETE ON "public"."invoice_transfer_settlement"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_transfer_settlement_immutable"();

-- 2. Le déclencheur de transition.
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

-- Le cas courant : un bon jamais mis en lot n'a pas de ligne (l'absence vaut
-- `due`), et l'image d'avant le règle par un upsert — un INSERT.
CREATE CONSTRAINT TRIGGER "order_collection_settles_invoice_on_insert"
    AFTER INSERT ON "public"."order_collection"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW
    WHEN (NEW."bank_transfer_id" IS NOT NULL)
    EXECUTE FUNCTION "public"."invoice_transfer_settlement_from_order"();

-- 3. La recopie.
INSERT INTO "public"."invoice_transfer_settlement" ("invoice_id", "bank_transfer_ref", "settled_at")
SELECT DISTINCT ON (io."invoice_id") io."invoice_id", oc."bank_transfer_id", oc."updated_at"
  FROM "public"."invoice_order" io
  JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
 WHERE io."invoice_type" = '380'
   AND oc."bank_transfer_id" IS NOT NULL
 ORDER BY io."invoice_id", oc."bank_transfer_id", oc."updated_at"
ON CONFLICT ("invoice_id") DO NOTHING;

-- 4. La vérification. Un bon sans ligne d'encaissement vaut « non réglé ».
DO $$
DECLARE
    torn TEXT;
BEGIN
    SELECT string_agg(i."number", ', ' ORDER BY i."number") INTO torn
      FROM (SELECT io."invoice_id"
              FROM "public"."invoice_order" io
              LEFT JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
             WHERE io."invoice_type" = '380'
             GROUP BY io."invoice_id"
            HAVING count(DISTINCT oc."bank_transfer_id") > 1
                OR (count(oc."bank_transfer_id") > 0 AND count(oc."bank_transfer_id") < count(*))) bad
      JOIN "public"."invoice" i ON i."id" = bad."invoice_id";
    IF torn IS NOT NULL THEN
        RAISE EXCEPTION 'le_registre_des_reglements_par_virement: facture(s) % — leurs bons citent deux virements, ou sont réglés en partie ; à regarder avec l''outil invoicing:transfer-settlements --dry-run avant de redéployer ; rien n''est appliqué', torn;
    END IF;
END;
$$;
