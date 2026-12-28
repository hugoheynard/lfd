-- L'AFFICHE ET LE TEXTE DES ÉVÉNEMENTS RÉCURRENTS
-- documentation/folie-event/creneaux.md
--
-- Un récurrent n'avait ni affiche ni texte : il fallait un thème, même pour un seul.
-- Il en porte, et chaque créneau peut avoir les siens, avec son titre : un « Folie Sport
-- Club » dont chaque cours a son nom. Un thème passe toujours devant.
--
-- Additive : des colonnes facultatives, vides pour l'existant.

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "poster_url" TEXT,
  ADD COLUMN "text" JSONB,
  ADD CONSTRAINT "recurring_event_poster_filled" CHECK ("poster_url" IS NULL OR "poster_url" <> '');

ALTER TABLE "folie_event"."recurring_slot"
  ADD COLUMN "title" JSONB,
  ADD COLUMN "poster_url" TEXT,
  ADD COLUMN "text" JSONB,
  ADD CONSTRAINT "recurring_slot_poster_filled" CHECK ("poster_url" IS NULL OR "poster_url" <> '');

CREATE INDEX "recurring_event_poster_url_idx" ON "folie_event"."recurring_event"("poster_url");
CREATE INDEX "recurring_slot_poster_url_idx" ON "folie_event"."recurring_slot"("poster_url");
