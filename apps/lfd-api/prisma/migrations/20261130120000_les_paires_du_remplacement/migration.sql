-- LES PAIRES D'UN REMPLACEMENT — lot M2 du plan
-- documentation/comptabilite/facturation/plan-prix-du-remplacement.md, § 6.3
-- et § 6.9 (points 2, 3, 4).
--
-- Un remplacement porte désormais plusieurs lignes : chacune retire un
-- article du bon remis de l'origine et le remplace par un autre.
-- `order_supplement_replaced` range ces PAIRES, une ligne par rang, sous le
-- lien du complément.
--
-- 1. La table : le complément (`order_id`, clé étrangère vers
--    `order_supplement` en RESTRICT), le rang (≥ 1), l'article remplacé et
--    son remplaçant, chacun avec sa quantité (> 0) et son unité
--    (`piece` | `weight`). Clé primaire `(order_id, rank)`.
-- 2. `order_supplement_replaced_written_once` : une paire ne se modifie pas
--    et ne s'efface pas — sauf sous `SET LOCAL orders.purge = 'on'`, le
--    réglage que seules les purges de dev posent (la figure des projets de
--    hausse, migration 20261110040000).
--
-- Les colonnes `replaced_*` d'`order_supplement` restent écrites pour la
-- première paire : le CHECK `order_supplement_substitution_shape`
-- (20261129180100) les exige. Un lien sans paire (écrit avant cette table) se
-- relit par ces colonnes.
--
-- ADDITIVE : une table neuve, une fonction et un déclencheur neufs ; aucune
-- ligne existante n'est touchée, aucun rétro-remplissage.
--
-- Retour arrière : supprimer le déclencheur, la fonction et la table (les
-- liens se relisent alors par leurs colonnes, première paire seulement).

SET lock_timeout = '5s';

CREATE TABLE "public"."order_supplement_replaced" (
    "order_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "replaced_sku" TEXT NOT NULL,
    "replaced_quantity" INTEGER NOT NULL,
    "replaced_sale_unit" TEXT NOT NULL,
    "replacement_sku" TEXT NOT NULL,
    "replacement_quantity" INTEGER NOT NULL,
    "replacement_sale_unit" TEXT NOT NULL,

    CONSTRAINT "order_supplement_replaced_pkey" PRIMARY KEY ("order_id", "rank"),
    CONSTRAINT "order_supplement_replaced_rank_positive" CHECK ("rank" >= 1),
    CONSTRAINT "order_supplement_replaced_replaced_shape" CHECK (
        btrim("replaced_sku") <> ''
        AND "replaced_quantity" > 0
        AND "replaced_sale_unit" IN ('piece', 'weight')
    ),
    CONSTRAINT "order_supplement_replaced_replacement_shape" CHECK (
        btrim("replacement_sku") <> ''
        AND "replacement_quantity" > 0
        AND "replacement_sale_unit" IN ('piece', 'weight')
    )
);

ALTER TABLE "public"."order_supplement_replaced"
    ADD CONSTRAINT "order_supplement_replaced_order_id_fkey"
        FOREIGN KEY ("order_id") REFERENCES "public"."order_supplement"("order_id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "public"."order_supplement_replaced_written_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('orders.purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'order_supplement_replaced_written_once: la paire % du remplacement % ne se modifie pas et ne s''efface pas', OLD."rank", OLD."order_id"
    USING ERRCODE = 'check_violation';
END $$;

CREATE TRIGGER order_supplement_replaced_written_once
  BEFORE UPDATE OR DELETE ON "public"."order_supplement_replaced"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."order_supplement_replaced_written_once"();
