-- LA VENTE PASSÉE, ENREGISTRÉE À LA MAIN
-- (documentation/comptabilite/facturation/plan-factures-des-particuliers.md,
-- § 2.6 ; décidé par Hugo le 2026-12-22).
--
-- `retail_sale.recorded_by_staff_id` : la personne qui a enregistré la vente d'une
-- commande passée avant la date de départ. NULL : la vente s'est enregistrée
-- seule, ce que disent toutes les lignes présentes. Le déclencheur
-- `retail_sale_immutable` refuse toute modification : la colonne ne s'écrit qu'à
-- l'INSERT.
--
-- ADDITIVE : une colonne vide, aucune ligne écrite, aucun droit accordé. L'image
-- en ligne ignore la colonne.
--
-- Retour arrière : `prisma/rollback/20261228140000_la_vente_passee_enregistree_a_la_main.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."retail_sale" ADD COLUMN "recorded_by_staff_id" TEXT;

ALTER TABLE "public"."retail_sale"
    ADD CONSTRAINT "retail_sale_recorded_by_staff_id" CHECK ("recorded_by_staff_id" <> '');
