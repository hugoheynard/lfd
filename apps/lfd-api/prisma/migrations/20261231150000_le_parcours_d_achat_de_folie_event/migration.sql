-- LE PARCOURS D'ACHAT DE FOLIE EVENT — lot E4.6
-- documentation/folie-event/plan-e4.md, § 5.7 et § 8.
--
-- `funnel_step` : un compteur par événement, séance, étape et jour de Paris,
-- SANS PERSONNE — ni e-mail, ni adresse, ni sélection (§ 3 bis, question 10).
-- Une étape franchie ajoute 1 par `INSERT … ON CONFLICT DO UPDATE` ; les
-- étapes du serveur s'écrivent dans la transaction du geste qu'elles comptent,
-- celles de l'écran (`viewed`, `selected`) arrivent regroupées par une route
-- publique.
--
-- ⚠️ Additive : une table neuve. Au retour arrière, elle reste, sans gêner une
-- API qui ne la connaît pas.

CREATE TABLE "folie_event"."funnel_step" (
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "funnel_step_pkey" PRIMARY KEY ("event_id", "session_id", "step", "day"),
    CONSTRAINT "funnel_step_count_not_negative" CHECK ("count" >= 0),
    CONSTRAINT "funnel_step_known" CHECK ("step" IN ('viewed', 'selected', 'held', 'paying', 'paid', 'expired', 'failed'))
);

CREATE INDEX "funnel_step_legal_entity_id_event_id_idx" ON "folie_event"."funnel_step"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."funnel_step" ADD CONSTRAINT "funnel_step_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "folie_event"."event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."funnel_step" ADD CONSTRAINT "funnel_step_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
