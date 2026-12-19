-- L'ANNULATION PAYANTE DE FOLIE EVENT — lot E5.2
-- documentation/folie-event/plan-e5.md, § 6.4 et § 12.6.
--
-- `event_cancellation` : la décision d'annuler une soirée payante et de
-- rembourser ses acheteurs, écrite dans la transaction de l'annulation,
-- l'événement verrouillé en exclusif. Qui, quand, et ce que l'aperçu annonçait
-- (commandes et montant) : un achat payé entre l'aperçu et la validation fait
-- refuser la décision. Une soirée ne s'annule qu'une fois.
--
-- Les décisions de remboursement que l'exécuteur écrit ensuite, une par
-- commande, la désignent (`refund_decision.event_cancellation_id`, déjà unique
-- avec la commande) : la clé étrangère est ajoutée ici.
--
-- La décision est une pièce : ni modifiée ni supprimée (déclencheur).
--
-- ⚠️ Additive : une table neuve et une clé sur une colonne toujours nulle
-- jusqu'ici. Au retour arrière, une API qui ne la connaît pas l'ignore.

CREATE TABLE "folie_event"."event_cancellation" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "decided_by" TEXT NOT NULL,
    "decided_at" TIMESTAMPTZ(3) NOT NULL,
    "announced_purchases" INTEGER NOT NULL,
    "announced_cents" INTEGER NOT NULL,

    CONSTRAINT "event_cancellation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_cancellation_announced_not_negative" CHECK ("announced_purchases" >= 0 AND "announced_cents" >= 0)
);

CREATE UNIQUE INDEX "event_cancellation_once_per_event" ON "folie_event"."event_cancellation"("event_id");
CREATE INDEX "event_cancellation_legal_entity_id_idx" ON "folie_event"."event_cancellation"("legal_entity_id");

CREATE TRIGGER "event_cancellation_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."event_cancellation"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."refund_decision_kept"();

ALTER TABLE "folie_event"."refund_decision" ADD CONSTRAINT "refund_decision_event_cancellation_id_fkey" FOREIGN KEY ("event_cancellation_id") REFERENCES "folie_event"."event_cancellation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;
ALTER TABLE "folie_event"."refund_decision" VALIDATE CONSTRAINT "refund_decision_event_cancellation_id_fkey";
