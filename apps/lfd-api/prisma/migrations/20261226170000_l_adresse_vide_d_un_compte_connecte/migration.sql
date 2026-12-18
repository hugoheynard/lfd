-- Une adresse vide (`users.email = ''`) a deux formes légitimes :
--   · la fiche d'un particulier ouverte au comptoir, sans connexion
--     (`counter_registered_at` posé) ;
--   · le compte d'une personne qui s'est inscrite elle-même et dont le jeton
--     ne portait pas d'adresse (`auth0_sub` posé) : elle la renseigne ensuite
--     dans son profil.
-- Le CHECK refuse le reste : une ligne sans connexion ni fiche de comptoir
-- qui n'aurait personne à qui écrire.
--
-- Le CHECK est remplacé, posé NOT VALID pour ne pas tenir le verrou le temps
-- de relire la table ; la validation est dans la migration suivante.

SET lock_timeout = '5s';

ALTER TABLE "public"."users" DROP CONSTRAINT IF EXISTS "users_email_absent_shape";

ALTER TABLE "public"."users"
  ADD CONSTRAINT "users_email_absent_shape" CHECK (
    "email" <> ''
    OR "auth0_sub" IS NOT NULL
    OR "counter_registered_at" IS NOT NULL
  ) NOT VALID;
