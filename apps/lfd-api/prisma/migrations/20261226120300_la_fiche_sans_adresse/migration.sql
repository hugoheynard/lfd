-- ───────────────────────────────────────────────────────────────────────────
-- LA FICHE SANS ADRESSE — seule une fiche particulier ouverte au comptoir, sans
-- connexion, peut n'avoir pas d'e-mail.
--
-- Plan documentation/commandes/passation/plan-modes-de-reglement-particulier.md,
-- § 5, point 3 (lot B1). `users.email` reste `NOT NULL` : l'absence est la
-- chaîne vide, comme `first_name` et `phone`.
--
-- 1. `counter_registered_at` : l'instant où la fiche a été ouverte au comptoir,
--    `NULL` sinon. Nullable, aucune ligne réécrite.
-- 2. `users_email_absent_shape` : une adresse vide n'est admise que sans
--    identité de connexion et sur une fiche ouverte au comptoir. Posé
--    `NOT VALID` (verrou bref, sans parcours) ; validé, ou retiré s'il existe
--    déjà des fiches qui le violent, par 20261226120310.
--
-- Retour arrière : `prisma/rollback/20261226120300_la_fiche_sans_adresse.sql`.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

ALTER TABLE "public"."users"
  ADD COLUMN "counter_registered_at" TIMESTAMPTZ(6);

ALTER TABLE "public"."users"
  ADD CONSTRAINT "users_email_absent_shape" CHECK (
    "email" <> ''
    OR ("auth0_sub" IS NULL AND "counter_registered_at" IS NOT NULL)
  ) NOT VALID;
