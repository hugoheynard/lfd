-- LE MODE D'ACTIVATION D'UN COMPTE
-- (documentation/comptes-client/plan-activation-automatique-des-sites.md, § 2.3).
--
-- Un site qui suit la facturation d'un principal actif et qui est joignable
-- s'active de lui-même, au geste de l'équipe qui rend ces conditions vraies.
-- La colonne dit la forme de l'activation : 'manual' (le clic « Activer »)
-- ou 'carried' (portée par le principal). L'auteur reste dans
-- `activated_by_*` : c'est le membre de l'équipe dont le geste l'a causée.
--
-- Additive : nullable, sans défaut, aucune ligne réécrite. `NULL` se lit
-- 'manual' — toutes les activations antérieures l'étaient. La liste admise
-- est ce CHECK ; une forme nouvelle l'étend par migration.
--
-- Retour arrière : `prisma/rollback/20261210170000_mode_d_activation.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."companies"
    ADD COLUMN "activation_mode" TEXT;

ALTER TABLE "public"."companies"
    ADD CONSTRAINT "companies_activation_mode_known"
    CHECK ("activation_mode" IS NULL OR "activation_mode" IN ('manual', 'carried'));
