-- Les droits du staff sous estampille (plan
-- documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md, § 3).
--
-- Additive : des déclencheurs, aucune colonne. Le sujet `staff` monte à toute
-- écriture qui change ce que lisent la résolution d'accès et l'index des
-- auteurs : la fiche (sauf `nav_prefs`, `phone`, `created_at`, `updated_at`,
-- écrits au fil des clics ou sans effet sur un droit), la définition des
-- rôles, les dérogations et la table des `sub`. Une colonne lue de plus
-- s'ajoute ici et au registre (`cache-subjects.ts`) : la porte `cache-stamps`
-- refuse les deux désaccordés.
--
-- Retour arrière : `DROP TRIGGER` des douze déclencheurs `*_cache_stamp_*`
-- de ces quatre tables, puis `DELETE FROM "public"."cache_stamps" WHERE
-- "subject" = 'staff'`.
SELECT "public"."attach_cache_stamp"(
  'staff',
  'public',
  'staff_users',
  ARRAY[
    'id',
    'first_name',
    'last_name',
    'email',
    'job_title',
    'role',
    'role_key',
    'status',
    'auth0_id',
    'invited_at'
  ]
);
SELECT "public"."attach_cache_stamp"('staff', 'public', 'staff_role_definitions', NULL);
SELECT "public"."attach_cache_stamp"('staff', 'public', 'staff_permission_overrides', NULL);
SELECT "public"."attach_cache_stamp"('staff', 'public', 'staff_subject_aliases', NULL);
