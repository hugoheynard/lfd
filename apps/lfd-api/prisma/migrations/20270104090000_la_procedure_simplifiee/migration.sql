-- LA PROCÉDURE DE PRÉLÈVEMENT, COMPLÈTE OU SIMPLIFIÉE — LE RÉGLAGE D'UNE SOCIÉTÉ
-- (documentation/comptabilite/prelevement/procedure-simplifiee.md)
--
-- ADDITIVE : une colonne à défaut constant. Les lignes existantes se lisent
-- « complete », ce qu'elles font aujourd'hui ; aucune n'est réécrite. Le code
-- d'avant ignore la colonne, et ses insertions prennent le défaut.
--
-- Le CHECK est vrai sur toute ligne existante : la colonne naît avec son défaut.
--
-- Retour arrière : `prisma/rollback/20270104090000_la_procedure_simplifiee.sql`.
SET lock_timeout = '5s';

ALTER TABLE "public"."entity_collection_settings"
    ADD COLUMN "procedure_mode" TEXT NOT NULL DEFAULT 'complete';

ALTER TABLE "public"."entity_collection_settings"
    ADD CONSTRAINT "entity_collection_settings_procedure_mode_known" CHECK (
        "procedure_mode" IN ('complete', 'simplified')
    );
