-- Le client et le règlement d'un événement
-- (documentation/evenements/les-evenements.md, § 7).
--
-- ADDITIVE : une table neuve et vide. Une ligne au plus par événement (la clé
-- est `event_id`). Aucune clé étrangère ne sort de `events` : le client et
-- l'acheteur sont des identifiants opaques, leurs noms sont figés à
-- l'enregistrement.
--
-- ⚠️ Un CHECK qui vaut NULL passe : chaque branche dit `IS NOT NULL` avant de
-- lire une colonne qui peut manquer.

CREATE TABLE "events"."event_order_terms" (
  "event_id"          TEXT PRIMARY KEY,
  "company_id"        TEXT NOT NULL,
  "company_name"      TEXT NOT NULL,
  "buyer_user_id"     TEXT NOT NULL,
  "buyer_name"        TEXT NOT NULL,
  "settlement"        TEXT NOT NULL,
  -- L'acompte convenu : noté, ni encaissé ni facturé. Centimes TTC, ou % entier.
  "deposit_kind"         TEXT,
  "deposit_amount_cents" INTEGER,
  "deposit_percent"      INTEGER,
  "updated_by"        TEXT NOT NULL,
  "updated_at"        TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "event_order_terms_event_id_fkey"
    FOREIGN KEY ("event_id") REFERENCES "events"."event" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "event_order_terms_settlement_known"
    CHECK ("settlement" IN ('account', 'link', 'transfer', 'in_house')),
  -- Aucun acompte, ou un seul montant de la forme annoncée, et seulement avec
  -- un virement ou un lien.
  CONSTRAINT "event_order_terms_deposit_shape" CHECK (
    ("deposit_kind" IS NULL
      AND "deposit_amount_cents" IS NULL
      AND "deposit_percent" IS NULL)
    OR
    ("deposit_kind" IS NOT NULL
      AND "deposit_kind" = 'amount'
      AND "deposit_amount_cents" IS NOT NULL
      AND "deposit_amount_cents" > 0
      AND "deposit_percent" IS NULL
      AND "settlement" IN ('transfer', 'link'))
    OR
    ("deposit_kind" IS NOT NULL
      AND "deposit_kind" = 'percent'
      AND "deposit_percent" IS NOT NULL
      AND "deposit_percent" BETWEEN 1 AND 100
      AND "deposit_amount_cents" IS NULL
      AND "settlement" IN ('transfer', 'link'))
  )
);
