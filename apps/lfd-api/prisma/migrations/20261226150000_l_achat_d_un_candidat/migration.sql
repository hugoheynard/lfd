-- L'ACHAT D'UN CANDIDAT — `documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`,
-- B-D2, lot B6.
--
-- « Ajouter à la flotte » (véhicule) et « Mettre en service » (format de bac)
-- créent le réel par une création ordinaire, et marquent le candidat « acheté
-- le … » : il reste dans la bibliothèque, c'est l'historique de la décision.
--
-- Purement ADDITIVE : deux colonnes NULLABLES par table, NULL = pas acheté.
-- Les deux ensemble ou aucune (CHECK). Aucune clé étrangère, comme le reste de
-- ces tables : le candidat est une COPIE de ce qu'on croyait en achetant, il
-- garde l'identifiant du réel pour mémoire, sans lien vivant.
--
-- Retour arrière : `DROP CONSTRAINT` des deux CHECK puis `DROP COLUMN` des
-- quatre colonnes — on y perd la date d'achat des candidats achetés, le réel
-- reste intact.

SET lock_timeout = '5s';

ALTER TABLE "delivery"."delivery_purchase_vehicle_candidate"
    ADD COLUMN "purchased_at" TIMESTAMP(3),
    ADD COLUMN "purchased_vehicle_id" TEXT,
    ADD CONSTRAINT "delivery_purchase_vehicle_candidate_purchase_all_or_none" CHECK (
        ("purchased_at" IS NULL AND "purchased_vehicle_id" IS NULL)
        OR ("purchased_at" IS NOT NULL AND "purchased_vehicle_id" IS NOT NULL)
    );

ALTER TABLE "delivery"."delivery_purchase_bin_candidate"
    ADD COLUMN "purchased_at" TIMESTAMP(3),
    ADD COLUMN "purchased_bin_type_id" TEXT,
    ADD CONSTRAINT "delivery_purchase_bin_candidate_purchase_all_or_none" CHECK (
        ("purchased_at" IS NULL AND "purchased_bin_type_id" IS NULL)
        OR ("purchased_at" IS NOT NULL AND "purchased_bin_type_id" IS NOT NULL)
    );
