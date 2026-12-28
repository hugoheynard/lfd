-- Les logos des partenaires d'un événement de Folie Event :
-- documentation/folie-event/plan-outils-equipe.md, § 6.
--
-- Une liste courte, posée d'un bloc avec l'événement : `[{ name, logoUrl, website }]`.
-- Vide partout : aucun événement existant ne change. L'index répond à la
-- médiathèque : « qui montre cette image ? ».

ALTER TABLE "folie_event"."event"
  ADD COLUMN "partner_logos" JSONB NOT NULL DEFAULT '[]',
  ADD CONSTRAINT "event_partner_logos_list" CHECK (jsonb_typeof("partner_logos") = 'array');

CREATE INDEX "event_partner_logos_idx"
  ON "folie_event"."event" USING GIN ("partner_logos" jsonb_path_ops);
