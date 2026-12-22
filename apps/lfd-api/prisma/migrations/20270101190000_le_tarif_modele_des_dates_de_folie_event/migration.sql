-- Chaque tarif d'une date de rendez-vous retient le tarif modèle dont il est la
-- copie : le rendez-vous le retrouve par cette identité, jamais par son rang.
--
-- Additive : une colonne facultative, un index, une clé étrangère. Les tarifs
-- déjà recopiés sur une date qui suit encore son rendez-vous reçoivent le
-- modèle de même rang, la correspondance en vigueur jusqu'ici. Retour arrière :
-- supprimer la clé, l'index, puis la colonne.

ALTER TABLE "folie_event"."ticket_type" ADD COLUMN "template_id" TEXT;

UPDATE "folie_event"."ticket_type" t
SET "template_id" = m."id"
FROM "folie_event"."event" e, "folie_event"."recurring_ticket_type" m
WHERE e."id" = t."event_id"
  AND e."hand_edited_at" IS NULL
  AND m."recurring_event_id" = e."recurring_event_id"
  AND m."position" = t."position"
  AND m."archived_at" IS NULL
  AND t."archived_at" IS NULL;

CREATE INDEX "ticket_type_template_id_idx" ON "folie_event"."ticket_type"("template_id");

ALTER TABLE "folie_event"."ticket_type" ADD CONSTRAINT "ticket_type_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "folie_event"."recurring_ticket_type"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
