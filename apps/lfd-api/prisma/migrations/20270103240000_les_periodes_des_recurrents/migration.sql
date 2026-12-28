-- LES PÉRIODES ET LES EXCEPTIONS DES ÉVÉNEMENTS RÉCURRENTS
-- documentation/folie-event/creneaux.md
--
-- Un récurrent n'avait qu'une période : Noël, puis février, en demandait deux. Il en a
-- plusieurs, moins des exceptions. `starts_on` et `ends_on` restent le premier et le
-- dernier jour de l'ensemble.
--
-- Additive : l'existant reprend sa période, sans exception.

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "periods" JSONB,
  ADD COLUMN "exceptions" JSONB NOT NULL DEFAULT '[]';

UPDATE "folie_event"."recurring_event"
   SET "periods" = jsonb_build_array(
         jsonb_build_object('startsOn', "starts_on"::text, 'endsOn', "ends_on"::text));

ALTER TABLE "folie_event"."recurring_event"
  ALTER COLUMN "periods" SET NOT NULL,
  ADD CONSTRAINT "recurring_event_periods_held" CHECK (
    jsonb_typeof("periods") = 'array' AND jsonb_array_length("periods") > 0),
  ADD CONSTRAINT "recurring_event_exceptions_listed" CHECK (jsonb_typeof("exceptions") = 'array');
