-- LA DÉCLARATION SIBIL DE FOLIE EVENT — lot E5.8
-- documentation/folie-event/plan-e5.md, § 12.2 (q14) et § 12.6.
--
-- `event.reports_to_sibil` : l'événement relève-t-il de SIBIL, la déclaration
-- trimestrielle de billetterie au ministère de la Culture (spectacle vivant
-- sous licence) ? Un réglage de l'équipe, événement par événement ; faux par
-- défaut. Aucun export ne le lit encore : le format d'import SIBIL n'est pas
-- publié (§ 12.6).
--
-- ⚠️ Additive : une colonne avec défaut. Au retour arrière, l'API d'E5.6
-- l'ignore.

ALTER TABLE "folie_event"."event" ADD COLUMN "reports_to_sibil" BOOLEAN NOT NULL DEFAULT false;
