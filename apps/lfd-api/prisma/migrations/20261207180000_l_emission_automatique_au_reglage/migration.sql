-- L'ÉMISSION AUTOMATIQUE DES FACTURES, UN RÉGLAGE PAR ENTITÉ
--
-- Retour arrière : `DROP TABLE "public"."entity_invoicing_settings";` — ne
-- perd que les bascules faites depuis ; l'ancien binaire ne la lit pas.
--
-- Une ligne par entité émettrice, créée à la première bascule : AUCUNE ligne
-- n'est écrite ici, et une entité sans ligne est une entité éteinte — l'état
-- de la production au déploiement. `auto_invoicing_since` NULL : éteint ;
-- renseigné : allumé depuis cet instant, et le passage de 23h55 ne tente que
-- les clôtures dont l'émission tombe après lui.
--
-- Une table à elle, pas une colonne de `entity_collection_settings` : son
-- verrou (`version`) ne doit pas faire échouer une carte de prélèvement
-- ouverte en même temps, et la facturation est un autre métier que le
-- prélèvement.
--
-- Pas de clé étrangère vers `legal_entities` : la société appartient à son
-- bloc, comme pour `entity_collection_settings`.
--
-- ADDITIVE : une table neuve.

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "public"."entity_invoicing_settings" (
  "legal_entity_id"      TEXT           NOT NULL,
  "auto_invoicing_since" TIMESTAMPTZ(3),
  "version"              INTEGER        NOT NULL DEFAULT 0,
  "updated_at"           TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "entity_invoicing_settings_pkey" PRIMARY KEY ("legal_entity_id")
);
