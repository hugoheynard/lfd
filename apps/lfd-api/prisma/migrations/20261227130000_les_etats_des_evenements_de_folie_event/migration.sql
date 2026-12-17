-- LES ÉTATS DES ÉVÉNEMENTS DE FOLIE EVENT — lot E1.4
-- documentation/folie-event/plan-e1.md, § 5.1 et § 7.
--
-- Le motif d'une annulation, et deux règles que la base tient elle-même : un
-- motif si et seulement si l'événement est annulé ; un lieu et une affiche tant
-- qu'il est publié ou suspendu.
--
-- ⚠️ Additive : une colonne facultative. Les contraintes portent sur une table
-- que rien n'a encore remplie hors développement, et où seuls des brouillons
-- pouvaient exister : aucune ligne ne peut les violer. Au retour arrière, elles
-- restent, sans gêner une API qui n'écrit que des brouillons.

ALTER TABLE "folie_event"."event" ADD COLUMN "cancellation_reason" TEXT;

ALTER TABLE "folie_event"."event"
  ADD CONSTRAINT "event_cancelled_with_reason" CHECK (("status" = 'cancelled') = ("cancellation_reason" IS NOT NULL)),
  ADD CONSTRAINT "event_cancellation_reason_filled" CHECK ("cancellation_reason" IS NULL OR btrim("cancellation_reason") <> ''),
  ADD CONSTRAINT "event_online_complete" CHECK ("status" NOT IN ('published', 'paused') OR ("venue_id" IS NOT NULL AND "poster_url" IS NOT NULL));
