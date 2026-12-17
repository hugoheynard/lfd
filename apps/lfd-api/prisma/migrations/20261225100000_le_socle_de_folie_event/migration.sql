-- LE SOCLE DE FOLIE EVENT — lot E1.1
-- documentation/folie-event/plan-e1.md, § 6–7.
--
-- Le schéma du bloc `src/folie-event/`, et sa première table : qui gère quelle
-- société. Aucune clé étrangère n'y entre ni n'en sort : la personne et la
-- société s'y désignent par identifiant opaque, et le bloc doit pouvoir partir
-- dans sa propre application.
--
-- Un accès retiré garde sa ligne (`revoked_at`) : rien ne s'efface, et le
-- rendre ranime la même.
--
-- ⚠️ Additive : rien d'existant n'est lu ni modifié, et aucun accès n'est posé.
-- Au retour arrière, le schéma et sa table restent, sans lecteur.

CREATE SCHEMA IF NOT EXISTS "folie_event";

CREATE TABLE "folie_event"."company_access" (
    "staff_user_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "company_access_pkey" PRIMARY KEY ("staff_user_id", "legal_entity_id")
);
