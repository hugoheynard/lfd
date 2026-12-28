-- LE PAIEMENT DES ÉVÉNEMENTS DE FOLIE EVENT — lot E4.2
-- documentation/folie-event/plan-e4.md, § 5.1 et § 8.
--
-- Comment un événement se paie, réglé par l'équipe : le taux de TVA de ses
-- tarifs (`vat_rate_percent`, la forme que lit `invoicing`), la durée d'une
-- sélection (`hold_minutes`, de 5 à 30, 10 par défaut), le sort d'un paiement
-- arrivé après l'échéance sans place libre (`late_payment_policy`, `refund`
-- par défaut ou `overbook`), les moyens cochés (`payment_methods`, parmi
-- `card` et `transfer`) et le compte qui encaisse par carte (`card_account`,
-- par son nom au registre de `payment` : aucune clé, c'est un autre bloc).
--
-- Le rendez-vous porte les mêmes colonnes : chaque date les recopie, comme
-- le reste de ses réglages.
--
-- ⚠️ Additive : des colonnes facultatives ou à défaut, des contraintes qui
-- admettent toutes les lignes existantes (les défauts les tiennent). Au retour
-- arrière, elles restent, et une API plus ancienne les ignore.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "vat_rate_percent" DECIMAL(5,2),
  ADD COLUMN "hold_minutes" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "late_payment_policy" TEXT NOT NULL DEFAULT 'refund',
  ADD COLUMN "payment_methods" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "card_account" TEXT;
ALTER TABLE "folie_event"."event"
  ADD CONSTRAINT "event_vat_rate_percent_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100)),
  ADD CONSTRAINT "event_hold_minutes_within" CHECK ("hold_minutes" BETWEEN 5 AND 30),
  ADD CONSTRAINT "event_late_payment_policy_known" CHECK ("late_payment_policy" IN ('refund', 'overbook')),
  ADD CONSTRAINT "event_payment_methods_known" CHECK ("payment_methods" <@ ARRAY['card', 'transfer']::TEXT[]);

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "vat_rate_percent" DECIMAL(5,2),
  ADD COLUMN "hold_minutes" INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN "late_payment_policy" TEXT NOT NULL DEFAULT 'refund',
  ADD COLUMN "payment_methods" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "card_account" TEXT;
ALTER TABLE "folie_event"."recurring_event"
  ADD CONSTRAINT "recurring_event_vat_rate_percent_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100)),
  ADD CONSTRAINT "recurring_event_hold_minutes_within" CHECK ("hold_minutes" BETWEEN 5 AND 30),
  ADD CONSTRAINT "recurring_event_late_payment_policy_known" CHECK ("late_payment_policy" IN ('refund', 'overbook')),
  ADD CONSTRAINT "recurring_event_payment_methods_known" CHECK ("payment_methods" <@ ARRAY['card', 'transfer']::TEXT[]);
