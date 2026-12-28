-- LA JAUGE DE FOLIE EVENT — lot E2.1
-- documentation/folie-event/plan-e2.md, § 5.1 et § 9.
--
-- Le compte des places prises, par séance et par tarif. La capacité d'une
-- séance et le quota d'un tarif n'y sont PAS : ils restent au programme, qui
-- les donne à chaque prise. Une copie se serait périmée au premier tarif
-- changé en ligne.
--
-- Une ligne naît à la première place prise (`INSERT … ON CONFLICT DO
-- NOTHING`) ; les places se prennent par une écriture conditionnelle, jamais
-- « lire puis écrire ». `taken >= 0` est tenu par la base : une place ne se
-- rend pas deux fois.
--
-- Chaque ligne porte la société (le mur se pose dans le `where`) et
-- l'événement (on demande les places prises d'une liste d'événements sans
-- lire les tables du programme). Aucune clé étrangère : la billetterie ne
-- s'appuie sur aucune table du programme.
--
-- ⚠️ Additive : deux tables neuves. Au retour arrière, elles restent, sans
-- gêner une API qui ne les connaît pas.

CREATE TABLE "folie_event"."seat_stock" (
    "session_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "taken" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "seat_stock_pkey" PRIMARY KEY ("session_id"),
    CONSTRAINT "seat_stock_taken_not_negative" CHECK ("taken" >= 0)
);

CREATE TABLE "folie_event"."ticket_type_stock" (
    "ticket_type_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "taken" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ticket_type_stock_pkey" PRIMARY KEY ("ticket_type_id"),
    CONSTRAINT "ticket_type_stock_taken_not_negative" CHECK ("taken" >= 0)
);

CREATE INDEX "seat_stock_legal_entity_id_event_id_idx" ON "folie_event"."seat_stock"("legal_entity_id", "event_id");
CREATE INDEX "ticket_type_stock_legal_entity_id_event_id_idx" ON "folie_event"."ticket_type_stock"("legal_entity_id", "event_id");
