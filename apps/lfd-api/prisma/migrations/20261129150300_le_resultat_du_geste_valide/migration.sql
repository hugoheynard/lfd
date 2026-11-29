-- LE RÉSULTAT DU GESTE VALIDÉ — lot V2 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 29.
--
-- Le geste exécuté à la validation rend un résultat plat — l'annulation
-- constatée, rien ; le complément de commande (P7), la commande qu'il crée. La
-- proposition validée le garde, et la validation le rend, y compris à une
-- reprise : le propriétaire, scellé par l'intention de la proposition, rend le
-- même résultat sans refaire le geste.
--
-- ADDITIVE : une colonne nullable, deux CHECK qu'aucune ligne existante ne
-- viole (une proposition validée n'existe pas encore sans ce résultat : la
-- table est neuve dans ce même déploiement, `20261129150200`).
--
-- Retour arrière : retirer les deux CHECK, puis la colonne.

ALTER TABLE "public"."accounting_adjustment_proposal"
    ADD COLUMN "result" JSONB,
    -- Une validée porte le résultat de son geste ; une autre n'en a pas.
    ADD CONSTRAINT "accounting_adjustment_proposal_result_when_approved" CHECK (
        ("status" = 'approved') = ("result" IS NOT NULL)
    ),
    ADD CONSTRAINT "accounting_adjustment_proposal_result_object" CHECK (
        "result" IS NULL OR jsonb_typeof("result") = 'object'
    );
