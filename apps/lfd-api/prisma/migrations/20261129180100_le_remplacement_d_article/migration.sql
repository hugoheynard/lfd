-- LE REMPLACEMENT D'UN ARTICLE — lot P7b du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 35 (partie 7) révisé par le § 36.
--
-- Un remplacement écrit, dans une seule unité de travail, une correction du
-- bon remis de la commande (`delivery_note_correction`, P6) et un complément
-- (`order_supplement`, `kind = substitution`, P7). Le lien du complément dit
-- ce qu'il remplace et nomme la correction.
--
-- 1. `order_supplement` gagne `replaced_sku`, `replaced_quantity`,
--    `replaced_sale_unit` et `correction_id`, tous ensemble pour
--    `substitution` et tous absents sinon (`order_supplement_substitution_shape`).
-- 2. `correction_id` : clé étrangère UNIQUE vers `delivery_note_correction`,
--    en RESTRICT comme les deux autres clés du lien — une correction ne sert
--    qu'un remplacement, et la purge retire le lien avant elle.
-- 3. Les motifs du remplacement (`substitution_not_declared`, `other`) entrent
--    dans les CHECK du lien et de la correction, qui les écrivent tous deux.
--
-- ADDITIVE : quatre colonnes nullables, sans valeur par défaut ; chaque ligne
-- existante est un `supplement` sans aucune d'elles, et le CHECK neuf l'admet.
-- Les deux CHECK de motifs admettent tout ce qu'ils admettaient. Le
-- déclencheur `order_supplement_written_once` ne joue pas : aucune ligne
-- n'est modifiée. Une seule transaction : les contraintes ne sont jamais
-- absentes.
--
-- Retour arrière : retirer la clé, l'index, le CHECK et les colonnes, et
-- remettre les deux listes de motifs, une fois aucun remplacement en base.

SET lock_timeout = '5s';

ALTER TABLE "public"."order_supplement"
    ADD COLUMN "replaced_sku" TEXT,
    ADD COLUMN "replaced_quantity" INTEGER,
    ADD COLUMN "replaced_sale_unit" TEXT,
    ADD COLUMN "correction_id" TEXT,
    ADD CONSTRAINT "order_supplement_substitution_shape" CHECK (
        (
            "kind" = 'substitution'
            AND "replaced_sku" IS NOT NULL
            AND btrim("replaced_sku") <> ''
            AND "replaced_quantity" IS NOT NULL
            AND "replaced_quantity" > 0
            AND "replaced_sale_unit" IN ('piece', 'weight')
            AND "correction_id" IS NOT NULL
        )
        OR (
            "kind" <> 'substitution'
            AND "replaced_sku" IS NULL
            AND "replaced_quantity" IS NULL
            AND "replaced_sale_unit" IS NULL
            AND "correction_id" IS NULL
        )
    ),
    DROP CONSTRAINT "order_supplement_reason_code_known",
    ADD CONSTRAINT "order_supplement_reason_code_known" CHECK (
        "reason_code" IN ('surplus_not_declared', 'substitution_not_declared', 'other')
    );

CREATE UNIQUE INDEX "order_supplement_correction_id_key"
    ON "public"."order_supplement" ("correction_id");

ALTER TABLE "public"."order_supplement"
    ADD CONSTRAINT "order_supplement_correction_id_fkey"
        FOREIGN KEY ("correction_id") REFERENCES "public"."delivery_note_correction"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "public"."delivery_note_correction"
    DROP CONSTRAINT "delivery_note_correction_reason_code_known",
    ADD CONSTRAINT "delivery_note_correction_reason_code_known" CHECK (
        "reason_code" IN ('shortfall_not_declared', 'substitution_not_declared', 'other')
    );
