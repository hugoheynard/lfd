-- Le numéro de la cloche sous estampille.
--
-- Additive : des déclencheurs, aucune colonne. Le sujet `staff-notifications`
-- monte à toute arrivée, suppression ou lecture d'une notification : ce que
-- plie le numéro de la cloche (le nombre de lignes, la dernière arrivée, la
-- dernière lecture). Il est poussé : tant que rien ne bouge, la porte des
-- versions ne relit plus la table.
--
-- Retour arrière : `DROP TRIGGER` des trois déclencheurs `*_cache_stamp_*` de
-- `staff_notifications`, puis `DELETE FROM "public"."cache_stamps" WHERE
-- "subject" = 'staff-notifications'`.
SELECT "public"."attach_cache_stamp"(
  'staff-notifications',
  'public',
  'staff_notifications',
  ARRAY['occurred_at', 'read_at']
);
