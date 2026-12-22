-- L'attribution d'un billet de Folie Event : qui vient, à côté de qui a acheté
-- (documentation/folie-event/plan-de-table.md, lot T0). Facultative : les
-- billets déjà émis restent non attribués.
ALTER TABLE "folie_event"."ticket"
  ADD COLUMN "attendee_name" TEXT,
  ADD COLUMN "attendee_email" TEXT;

-- Une adresse sans nom ne dirait pas à la porte qui attendre.
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_attendee_named"
  CHECK ("attendee_email" IS NULL OR "attendee_name" IS NOT NULL);

-- Un téléphone de porte garde la liste hors réseau et ne redemande que les
-- billets numérotés depuis son curseur : un nom attribué doit donc numéroter le
-- billet, comme un changement d'état. La fonction n'écrit que `door_rev` : le
-- déclencheur ne se rappelle pas lui-même.
DROP TRIGGER "ticket_door_rev_changed" ON "folie_event"."ticket";
CREATE CONSTRAINT TRIGGER "ticket_door_rev_changed"
  AFTER UPDATE OF "state", "attendee_name" ON "folie_event"."ticket"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD."state" IS DISTINCT FROM NEW."state"
     OR OLD."attendee_name" IS DISTINCT FROM NEW."attendee_name")
  EXECUTE FUNCTION "folie_event"."ticket_door_rev"();
