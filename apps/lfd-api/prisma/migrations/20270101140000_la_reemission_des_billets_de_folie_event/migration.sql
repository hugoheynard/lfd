-- La réémission d'un billet au report d'une séance (plan-e5, § 6.3) : la
-- colonne seulement, que rien n'écrit encore. L'API qui l'accompagne sait
-- relire un billet réémis et le motif `rescheduled` ; le geste du report, et
-- l'élargissement de `ticket_issued_by` à « aucune origine et un billet
-- d'avant », viendront ensuite (E5.3b), une fois cette API déployée.
--
-- ⚠️ Retour arrière : une API plus ancienne que celle-ci ignore la colonne,
-- tant qu'elle est vide. Une fois le report déployé, revenir avant cette API
-- relirait les billets reportés en 500 (motif inconnu).
--
-- `reissued_from` : unique (un billet est réémis une fois au plus), clé vers
-- le billet d'avant, sans suppression ni mise à jour en cascade. Additive :
-- une colonne nullable, un index, une clé ; aucune ligne ne change.

ALTER TABLE "folie_event"."ticket" ADD COLUMN "reissued_from" TEXT;

CREATE UNIQUE INDEX "ticket_reissued_from_key" ON "folie_event"."ticket"("reissued_from");

ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_reissued_from_fkey" FOREIGN KEY ("reissued_from") REFERENCES "folie_event"."ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_not_reissued_from_itself" CHECK ("reissued_from" IS NULL OR "reissued_from" <> "id");
