-- Une facture libre peut rester hors de l'export comptable et des circuits de
-- prélèvement (décidé par Hugo le 2026-12-29). Une activité semée de plus, sans
-- compte : l'export l'écarte par son identifiant.
INSERT INTO "public"."accounting_activity" ("id", "name")
VALUES ('outside-ledger', 'Hors circuits');
