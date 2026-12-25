-- Une opération peut être sans fin (Hugo, 2026-12-25) : la clôture des
-- commandes et le dernier jour de retrait deviennent facultatifs. Aucune ligne
-- n'est modifiée ; toutes les opérations existantes portent leurs deux dates.
--
-- Les deux, ou aucune : une clôture sans dernier retrait (ou l'inverse) ne dit
-- pas quand l'opération s'éteint. L'agrégat `OperationSchedule` tient la même
-- règle ; le CHECK la tient pour une écriture à la main.
ALTER TABLE "public"."catalog_operations"
  ALTER COLUMN "order_until" DROP NOT NULL,
  ALTER COLUMN "pickup_until" DROP NOT NULL,
  ADD CONSTRAINT "catalog_operations_ends_whole_or_never"
    CHECK (("order_until" IS NULL) = ("pickup_until" IS NULL));
