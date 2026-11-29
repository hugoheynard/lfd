-- LA PROVENANCE « APRÈS COUP » — lot P7 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- §§ 35 et 36.
--
-- `after_the_fact` : un complément constaté après coup, une petite commande
-- née remise le jour de son origine. Seule la valeur, seule dans sa
-- migration : Postgres refuse d'employer une valeur d'énuméré dans la
-- transaction qui l'ajoute, et la migration suivante l'emploie dans ses CHECK.
--
-- ADDITIVE : aucune ligne ne la porte, aucun CHECK ne la lit encore.
--
-- 🔴 Ne se retire pas sans reconstruire le type : une fois un complément écrit
-- en production, la valeur est figée (§ 36, « Ce qui ne se défait plus »).

ALTER TYPE "public"."OrderSupply" ADD VALUE 'after_the_fact';
