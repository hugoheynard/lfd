-- La société sous estampille (plan documentation/caching-usage/plan-la-societe-en-memoire.md).
--
-- Le sujet `companies` monte à toute insertion, suppression ou troncature de
-- `public.companies`, et à toute modification d'une des colonnes que garde la
-- société en mémoire (`CompanySnapshot`). Une colonne ajoutée à cette forme
-- s'ajoute ici et au registre des sujets (`cache-subjects.ts`) : la porte
-- `cache-stamps` refuse les deux désaccordés.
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
    'enseigne'
  ]
);
