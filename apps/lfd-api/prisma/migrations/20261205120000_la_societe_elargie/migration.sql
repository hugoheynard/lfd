-- La société en mémoire, élargie (plan documentation/caching-usage/plan-la-societe-en-memoire.md, L3).
--
-- Trois colonnes rejoignent la forme gardée : `siren`, `reference` et
-- `preferred_pickup_address_id`, lues par des lecteurs qui ne demandaient
-- rien d'autre. Les déclencheurs de `companies` sont reposés avec la nouvelle
-- liste : `attach_cache_stamp` refuse une table déjà attachée, d'où le retrait
-- d'abord. Pendant la migration, aucune écriture n'échappe : tout se fait dans
-- la même transaction.
DROP TRIGGER IF EXISTS "companies_cache_stamp_write" ON "public"."companies";
DROP TRIGGER IF EXISTS "companies_cache_stamp_update" ON "public"."companies";
DROP TRIGGER IF EXISTS "companies_cache_stamp_truncate" ON "public"."companies";

SELECT "public"."attach_cache_stamp"(
  'companies',
  'public',
  'companies',
  ARRAY[
    'id',
    'status',
    'archived_at',
    'parent_company_id',
    'granted_terms',
    'direct_debit_blocked_at',
    'forme_juridique',
    'raison_sociale',
    'enseigne',
    'siren',
    'reference',
    'preferred_pickup_address_id'
  ]
);
