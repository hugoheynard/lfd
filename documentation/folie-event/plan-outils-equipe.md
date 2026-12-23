# Folie Event — les outils qui manquent à l'équipe

> ✅ **Demandé et bâti le 2026-12-23** (« fais tous les points »), sur `feat/folie-event`, pas déployé. Sept
> fonctions prévues en première version par [`concept.md`](concept.md) — sauf l'export des inscrits, ajouté.
> Écrire aux inscrits demande d'accorder le droit `folie_event_messages` à l'écran.

# Partie 1 — En simple

## 1. Ce que l'équipe pourra faire

- **Exporter les inscrits** dans un fichier : un billet par ligne, avec qui vient et qui est entré.
- **Voir si une soirée se remplit au bon rythme** : la courbe des billets pris, tous tarifs ou un seul.
- **Savoir qui a changé un prix**, quand, et ce qu'il était avant.
- **Annoncer un âge minimum et des conditions d'entrée** sur la page de la soirée.
- **Montrer les partenaires** : leur logo sur la page de la soirée et avec les billets.
- **Écrire à tous les inscrits** d'une soirée, avec un droit à part.
- **Inviter par un lien** à usage limité, et **limiter les invitations de chaque personne** de l'équipe.

## 2. Les lots

| Lot | Contenu                                  | Migration | État |
| --- | ---------------------------------------- | --------- | ---- |
| O1  | L'export des inscrits                    | non       | ✅   |
| O2  | La courbe des ventes                     | non       | ✅   |
| O3  | L'historique des prix                    | non       | ✅   |
| O4  | Âge minimum, conditions d'entrée         | oui       | ✅   |
| O5  | Les partenaires                          | oui       | ✅   |
| O6  | Écrire aux inscrits                      | oui       | ✅   |
| O7  | Invitations par lien, quota par personne | oui       | ✅   |

## 3. Ce qui est décidé ici, faute de réponse plus précise

| Question                                       | Choix                                                                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Qui peut écrire à tous les inscrits ?          | Un droit à part, `folie_event_messages`, accordé à personne au départ : un message parti ne se reprend pas                                       |
| Que peut-on écrire ?                           | Une information sur **cette** soirée. Pas de publicité : ces adresses ont été données pour un billet, pas pour une lettre. L'écran le dit        |
| À qui le message part-il ?                     | À chaque adresse qui tient encore un billet valide de la séance choisie, une fois, nouveau porteur compris. Pas à qui a rendu ou revendu le sien |
| Un lien d'invitation donne combien de places ? | Une par adresse e-mail. Il porte un nombre maximum et une date de fin, et l'équipe le ferme quand elle veut                                      |
| Un lien compte sur le quota de qui ?           | De la personne qui l'a créé, au moment où quelqu'un s'en sert                                                                                    |

---

# Partie 2 — La technique

## 4. Trois lectures (O1 à O3)

- **O1** — `GET admin/events/:id/guests/export`, droit et mur de la liste des inscrits, même lecteur
  (`GuestListReader`), par tranches. CSV de `platform/csv`, un billet par ligne, billets annulés compris
  avec leur motif en mots.
- **O2** — `GET admin/events/:id/sales-curve`, droit du programme, comme le bilan. Par jour de Paris et
  par tarif : les places prises (payées et gratuites), sans les offerts, les réémis ni les reventes, qui
  n'ajoutent pas de place. Les annulations ne se retirent pas : la courbe dit un rythme, le bilan dit
  l'état. Une seule ligne cumulée, et un tableau des mêmes chiffres.
- **O3** — `GET admin/events/:id/price-history`, droit du programme. Les faits
  `folie_event_ticket_type.price_changed` et `folie_event_event.ticket_types_changed` du journal portent
  déjà qui, quand, avant et après. Le journal est à un autre bloc : le programme déclare
  `PriceHistoryFacts`, `appBootstrap` le relie, comme `PimJournalReader`.

## 5. O4 — Âge minimum et conditions d'entrée

`event.minimum_age` (1 à 99, nul : aucun) et `event.entry_conditions` (texte français et anglais, nul), et
les deux mêmes sur l'événement récurrent : sans quoi une soirée hebdomadaire « 18 ans » naîtrait chaque
semaine sans âge affiché. Une copie d'événement les reprend. Absents de l'envoi, ils sont gardés. Affichés
sur la page publique et dans « mes billets ». L'âge est annoncé, pas vérifié : la porte le contrôle.

## 6. O5 — Les logos des partenaires

Colonne `event.partner_logos`, une liste JSON : un nom, un logo de la médiathèque (nul : le nom seul), un
site en `https` (nul). Une liste courte, toujours posée d'un bloc avec l'événement, sur la version vue :
une table n'y ajouterait que des lignes à effacer. Ce n'est pas la fiche partenaire de `concept.md` (une
société extérieure, créée une fois et réutilisée) : c'est ce qu'une soirée affiche. Douze au plus. Une
copie d'événement les reprend ; un événement récurrent n'en porte pas.

La médiathèque demande qui affiche une image et fait suivre une image remplacée (`MediaCarriers`, `repoint`
compris) : les logos répondent aux deux, et chaque logo est vérifié comme l'affiche (`assertPosterKnown`).

## 7. O6 — Écrire aux inscrits

- **Le droit** : une valeur `folie_event_messages` de `StaffResource`, par une migration seule. Aucun rôle
  ne la reçoit en production : elle s'accorde à l'écran. Le mur des sociétés s'applique en plus.
- **La table** `event_message` : la société, l'événement, la séance, l'objet (150 caractères) et le corps en
  texte brut (4 000) en français, les mêmes en anglais s'ils sont écrits, qui, quand, où en est l'envoi. Un
  déclencheur refuse d'en changer le texte ou de la supprimer. Chaque détenteur reçoit sa langue si elle est
  écrite, le français sinon.
- **Un double clic n'écrit qu'un message** (`OncePerIntent`).
- **Avant d'envoyer** : l'écran montre le nombre d'adresses et permet un essai à sa propre adresse. Le
  nombre n'est pas une condition : pendant une vente il bouge, et bloquerait l'annonce au pire moment.
- **L'envoi avance par tranches, au passage d'un cron**, jamais dans la transaction du geste ni par un fait
  qui en déclenche un autre : une rafale dépasserait la cadence du service d'envoi et ferait attendre les
  e-mails de billets. Une tranche est petite, et chaque e-mail se demande dans sa propre transaction.
- **La reprise se lit dans `event_message_recipient`** : chaque adresse servie y est écrite avec son e-mail,
  par son empreinte SHA-256, jamais en clair. Elle fait aussi le compte que l'écran montre, et une
  personne inscrite pendant l'envoi reçoit le message elle aussi.
- **Cent e-mails par passage, toutes les cinq minutes** : mille deux cents par heure. L'écran annonce la durée.
- **Une séance reportée pendant l'envoi** : le message suit la séance qui la remplace.
- **Une fois par adresse** : la clé `fe.message:<message>:<empreinte de l'adresse>`.
- **À qui** : qui tient le billet. Un convive nommé par l'acheteur ne reçoit rien, l'écran le dit.
- **Le texte est du texte** : échappé, sans mise en forme.

## 8. O7 — Inviter par un lien

- **Table** `offer_link` : la société, l'événement, la séance, le tarif, le motif, la note, le maximum, la
  date de fin, qui l'a créé, quand il a été fermé. Le droit est celui d'offrir des billets.
- **Table** `offer_link_claim` : une prise, unique par lien et empreinte d'adresse, qui désigne son offre.
  L'offre ne porte pas d'adresse : l'unicité ne pouvait pas s'écrire sur elle.
- **Le jeton** a sa propre clé dérivée et son propre port, comme le lien du convive : ajouté aux jetons des
  détenteurs, « jamais mes billets » dépendrait de chaque route qui les ouvre.
- **Prendre** : `POST public/invitations/accept { name, email, language }`, dans la transaction et l'ordre de
  verrous de `SeatedOffer`, le lien verrouillé juste après l'événement.
- **L'état du lien se juge avant l'adresse** : plein, fermé ou expiré, le refus est le même pour tous, et ne
  dit pas qui a déjà un billet.
- **Redemander** ne prend rien de plus et renvoie le billet, une fois par heure (clé `fe.links`). Un billet
  rendu ou annulé ne se reprend pas par le lien : la prise reste, et le nombre pris ne redescend pas.
- **Un quota atteint** dit au visiteur « il n'y a plus d'invitation », jamais les chiffres de l'équipe.
- **Les freins** : un seau par IP et un par adresse, comme l'inscription. `nom+1@…` compte pour une autre
  adresse, comme partout : **seul le maximum du lien borne vraiment** ce qu'une personne peut prendre.
- **La société est celle du lien.** L'accès de son auteur est relu à chaque prise : qui a perdu la société ou
  quitté l'équipe n'invite plus.
- **Une séance reportée** : le lien suit la séance qui la remplace. Après le début de la séance, il refuse.
- **Le quota par personne**, `event.offer_quota_per_staff`, nul par défaut, compte les billets offerts qui
  tiennent encore, donnés à la main ou par un lien.
- **Un lien se ferme**, il ne se supprime pas ; les billets déjà pris restent.

## 9. Ce que ce plan n'a pas vérifié

- La cadence d'envoi réelle du compte Resend : la taille d'une tranche est choisie prudente.
- L'avis d'un juriste sur la frontière entre information et publicité : l'écran donne la consigne, rien ne
  l'impose.
