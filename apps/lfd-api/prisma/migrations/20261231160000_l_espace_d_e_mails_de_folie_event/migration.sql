-- L'ESPACE D'E-MAILS DE FOLIE EVENT — lot E2.3
-- documentation/folie-event/plan-e2.md, § 6 et § 10.
--
-- ADDITIVE : quatre contraintes ÉLARGIES, rien d'autre. Aucune colonne
-- ajoutée, supprimée ni renommée, aucune donnée copiée, aucun droit accordé.
-- Les quatre figeaient les espaces à ('lfc', 'lfd') ; elles admettent
-- désormais `folie_event`, l'espace du public d'un événement :
--
-- - `mail_request_brand_check` — la marque d'une demande (l'espace de son modèle) ;
-- - `mail_sender_identity_space_check` — l'identité d'envoi d'un espace,
--   réglée À L'ÉCRAN (`tickets@folie-events.com`), jamais par une migration ;
-- - `mail_charter_space_check` — la charte graphique d'un espace ;
-- - `mail_marketing_preference_space_check` — le registre des préférences.
--
-- Chaque contrainte est posée `NOT VALID` puis validée : la pose ne prend
-- qu'un instant le verrou exclusif, la vérification des lignes existantes se
-- fait sous un verrou qui laisse lire et écrire. Toutes les lignes existantes
-- (`lfc`, `lfd`) la respectent.
--
-- ⚠️ RETOUR ARRIÈRE vers une version antérieure à E2.3 : une demande
-- `folie_event` déjà écrite tomberait sur un code qui ne connaît pas cet
-- espace (`MailBrand.of` la refuserait). Vider d'abord les demandes Folie Event
-- en attente, ou les marquer échouées (geste écrit au runbook,
-- `documentation/ops/runbook.md`). Resserrer une contrainte n'est possible
-- qu'après avoir réécrit ou retiré les lignes `folie_event` : cette migration
-- ne se défait pas par elle-même, et n'a pas à l'être pour revenir en arrière.

ALTER TABLE "mail"."mail_request" DROP CONSTRAINT "mail_request_brand_check";
ALTER TABLE "mail"."mail_request"
    ADD CONSTRAINT "mail_request_brand_check"
    CHECK ("brand" IN ('lfc', 'lfd', 'folie_event')) NOT VALID;
ALTER TABLE "mail"."mail_request" VALIDATE CONSTRAINT "mail_request_brand_check";

ALTER TABLE "mail"."mail_sender_identity" DROP CONSTRAINT "mail_sender_identity_space_check";
ALTER TABLE "mail"."mail_sender_identity"
    ADD CONSTRAINT "mail_sender_identity_space_check"
    CHECK ("space" IN ('lfc', 'lfd', 'folie_event')) NOT VALID;
ALTER TABLE "mail"."mail_sender_identity" VALIDATE CONSTRAINT "mail_sender_identity_space_check";

ALTER TABLE "mail"."mail_charter" DROP CONSTRAINT "mail_charter_space_check";
ALTER TABLE "mail"."mail_charter"
    ADD CONSTRAINT "mail_charter_space_check"
    CHECK ("space" IN ('lfc', 'lfd', 'folie_event')) NOT VALID;
ALTER TABLE "mail"."mail_charter" VALIDATE CONSTRAINT "mail_charter_space_check";

ALTER TABLE "mail"."mail_marketing_preference" DROP CONSTRAINT "mail_marketing_preference_space_check";
ALTER TABLE "mail"."mail_marketing_preference"
    ADD CONSTRAINT "mail_marketing_preference_space_check"
    CHECK ("space" IN ('lfc', 'lfd', 'folie_event')) NOT VALID;
ALTER TABLE "mail"."mail_marketing_preference" VALIDATE CONSTRAINT "mail_marketing_preference_space_check";
