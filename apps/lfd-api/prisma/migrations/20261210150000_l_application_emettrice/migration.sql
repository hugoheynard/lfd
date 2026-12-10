-- L'APPLICATION ÉMETTRICE (lot A1)
-- (documentation/comptabilite/facturation/plan-application-emettrice.md, § 3).
--
-- Une pièce dit quelle application l'a vendue : l'export comptable sépare
-- ainsi les ventes de chaque application émettant sous la même société, et
-- une pièce figée ne dira jamais ce qu'elle n'a pas dit à l'émission.
--
-- Additive : la colonne naît à 'lafoliecoffee', la seule application qui ait
-- jamais émis ; le défaut laisse l'ancien code émettre pendant la bascule, et
-- se retire dans un déploiement suivant. L'ajout d'une colonne à défaut
-- constant ne réécrit aucune ligne et ne déclenche pas `invoice_immutable` ;
-- celui-ci compare `to_jsonb(NEW)` à `to_jsonb(OLD)` et couvre la colonne
-- neuve sans être réécrit.
--
-- La liste des applications admises est ce CHECK, et lui seul : une
-- application nouvelle l'étend par migration.
--
-- Retour arrière : `prisma/rollback/20261210150000_l_application_emettrice.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice"
    ADD COLUMN "issuing_application" TEXT NOT NULL DEFAULT 'lafoliecoffee';

ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_issuing_application_known"
    CHECK ("issuing_application" IN ('lafoliecoffee'));
