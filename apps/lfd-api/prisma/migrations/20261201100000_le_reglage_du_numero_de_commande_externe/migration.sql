-- « CE CLIENT DONNE UN NUMÉRO DE COMMANDE » — LE RÉGLAGE D'UNE SOCIÉTÉ
-- (documentation/commandes/passation/plan-numero-de-commande-externe.md,
-- X1 et X19, lot N1).
--
-- ADDITIVE : une table neuve, vide, et les trois déclencheurs qui la font
-- compter dans le journal des comptes (`company_change`) — la fiche du
-- back-office la lit. Aucune colonne existante touchée. Les binaires en place
-- ne la lisent pas.
--
-- Une ligne par société réglée. `enabled` est sa valeur PROPRE ; NULL : elle
-- n'en a pas (un site qui suit son principal — la dérogation retirée garde sa
-- ligne et sa trace, rien n'est supprimé). `sites_inherit` dit « concerne
-- aussi ses sites » et n'a de sens que sur un principal : l'agrégat refuse
-- `true` sur un site (un CHECK ne lit pas `companies.parent_company_id`).
-- L'héritage est vivant, à profondeur 1 : un site sans valeur propre lit
-- `sites_inherit` de son principal au moment de la lecture, sites créés plus
-- tard compris. Pas de ligne = non. `recorded_by_staff_id` est un identifiant
-- de fiche staff sans clé étrangère, comme les autres traces ; inscrit au
-- registre RGPD.
--
-- Retour arrière : `prisma/rollback/20261201100000_le_reglage_du_numero_de_commande_externe.sql`.
SET lock_timeout = '5s';

CREATE TABLE "public"."company_external_order_number" (
    "company_id" TEXT NOT NULL,
    "enabled" BOOLEAN,
    "sites_inherit" BOOLEAN NOT NULL DEFAULT false,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_by_staff_id" TEXT NOT NULL,
    "recorded_by_name" TEXT NOT NULL DEFAULT '',
    "recorded_by_role" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "company_external_order_number_pkey" PRIMARY KEY ("company_id")
);

ALTER TABLE "public"."company_external_order_number"
  ADD CONSTRAINT "company_external_order_number_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER "company_external_order_number_company_change_insert"
  AFTER INSERT ON "public"."company_external_order_number"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_company_change"();
CREATE TRIGGER "company_external_order_number_company_change_update"
  AFTER UPDATE ON "public"."company_external_order_number"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_company_change"();
CREATE TRIGGER "company_external_order_number_company_change_delete"
  AFTER DELETE ON "public"."company_external_order_number"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_company_change"();
