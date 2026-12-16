-- Un de nos restaurants ne se prélève jamais, quelle que soit la date de la
-- commande (Hugo, 2026-12-15). Son bon est écarté du lot avec cette raison.
-- Additive : aucune ligne n'est écrite ici. La valeur ne se retire pas d'un
-- type Postgres ; un retour arrière la laisse inutilisée.
ALTER TYPE "public"."CollectionExclusionReason" ADD VALUE IF NOT EXISTS 'in_house_payer';
