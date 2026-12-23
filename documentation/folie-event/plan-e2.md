# Folie Event — plan du lot E2 : ouvrir les inscriptions d'un événement gratuit

> 🟨 **Plan, 2026-12-18. Bâti sur la branche `feat/folie-event`, rien n'est déployé**
> (2026-12-19) : E2.0 `f40e45f3b2`, E2.1 `ad19f7d17f`, E2.2 `cbeae17872`, E2.4
> `b9d4bf9220`, E2.5 `32be29ef3b` et `11020f501f`, E2.3
> `82e2b5cc16` (les e-mails, le rappel, le renvoi des billets ; ce qui a été tranché est au
> § 13). Contredit par `vitruve` le 2026-12-18 ; ses
> objections sont traitées dans le texte. Il met en œuvre le lot E2 du
> [`concept.md`](concept.md) (§ 13) pour le **serveur** et le back-office. La page
> publique elle-même est le lot FE3 du plan des écrans ([`plan-front.md`](plan-front.md)) : ce plan lui
> prépare ses routes. Il suit [`plan-e1.md`](plan-e1.md), bâti. Les questions pour
> Hugo sont au § 3.

# Partie 1 — En simple

## 1. Ce que le public et l'équipe pourront faire

- **Le public** voit la liste des soirées publiées et leur page, et s'inscrit à une
  soirée gratuite : il choisit sa séance et le nombre de places, donne son nom et son
  e-mail. Ses billets arrivent par e-mail, avec un QR code chacun.
- **Il retrouve ses billets** par un lien, et peut en rendre un (« je ne viens plus ») :
  la place revient à la vente.
- **La veille**, il reçoit un rappel avec ce même bouton.
- **L'équipe** voit, pour chaque soirée, les places données et celles qui restent, la
  liste des inscrits, et peut **offrir** des billets, avec un motif.
- **Annuler une soirée** prévient chaque inscrit et annule ses billets.

```mermaid
flowchart LR
  P["Page de la soirée"] -->|"nom, e-mail, places"| I["Inscription"]
  I -->|"les places sont prises<br/>dans la jauge"| B["Billets"]
  B --> M["E-mail : un QR par billet,<br/>un lien vers ses billets"]
  M -->|"la veille"| R["Rappel :<br/>« je ne viens plus »"]
  R -->|"rend la place"| J["Jauge"]
  E["L'équipe"] -->|"offre"| B
```

Rien n'est encore **scanné** : la porte arrive au lot E3. Rien n'est **payant** : un
tarif payant ne se publie toujours pas (E4).

## 2. Les règles à retenir

- **On ne donne jamais plus de places qu'il n'y en a.** Deux personnes qui veulent la
  dernière : une seule l'a, même si elles cliquent au même instant.
- **Un billet, c'est un QR code signé.** La porte pourra le vérifier sans réseau (E3).
  Il ne porte ni nom ni e-mail.
- **Le lien de ses billets est un secret** : qui l'a voit les billets. Il n'apparaît
  jamais dans une adresse envoyée au serveur.
- **La page ne dit pas si une adresse est déjà inscrite** : elle répond toujours
  « vos billets arrivent par e-mail ». Sinon, n'importe qui saurait qui va où.
- **Une soirée qui a des inscrits** ne repasse plus en brouillon, et ses tarifs qui ont
  des billets ne s'effacent plus. On l'annule, et tout le monde est prévenu.
- **Un billet offert garde la valeur de son tarif**, son motif et le nom de qui l'a
  offert. Il prend une place comme un autre.

## 3. Ce que Hugo a tranché

Hugo a validé les six propositions le 2026-12-18. Reste à nommer le domaine d'envoi de la question 1 : sans lui, E2.2 (les e-mails) ne se bâtit pas.

**Le domaine est `folie-events.com`, l'expéditeur `tickets@folie-events.com`** (choisi par
Hugo le 2026-12-19). **Vérifié chez Resend le 2026-12-19** : région Irlande, suivi des
clics et des ouvertures coupé, réception activée (les réponses restent dans « Inboxes »,
comme `lafoliecoffee.info` et `lfd-backoffice.com`) ; DKIM, `send`, `rsend`, MX et
`_dmarc` (`p=none`) posés chez Cloudflare. Reste : régler l'expéditeur à l'écran quand
l'espace d'e-mails de Folie Event existera (E2.3).

| #   | Question                                                                                                                              | Proposition                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **De quelle adresse partent les e-mails de Folie Event ?**                                                                            | Un espace d'e-mails à elle, comme `lfc` et `lfd`, avec son domaine vérifié chez Resend. **Bloquant** : sans domaine, aucun billet ne part. Le nom de domaine est aussi la question 1 du plan des écrans               |
| 2   | Garder les places pendant l'inscription (« places gardées ») ?                                                                        | **Non en E2.** Une inscription gratuite prend ses places et émet ses billets d'un seul geste : rien à garder. La sélection et son échéance arrivent avec le paiement (E4), où elles servent vraiment                  |
| 3   | Contre les robots qui rempliraient une soirée de fausses adresses                                                                     | En E2 : un plafond par adresse et un débit par IP, comme la lettre d'information. **Turnstile** (Cloudflare) avant la première grosse soirée gratuite, à étudier à part : rien ne s'en sert aujourd'hui dans le dépôt |
| 4   | Qui voit la liste des inscrits, avec leurs e-mails ?                                                                                  | **Un droit à part**, `folie_event_guests` : la porte en aura besoin (E3) sans préparer les soirées, et une liste d'e-mails ne s'ouvre pas à qui prépare les affiches. Déployé seul d'abord, comme E1.0                |
| 5   | Combien de billets par personne ?                                                                                                     | Par tarif, son « maximum par commande », **par adresse et par séance**, toutes inscriptions comprises                                                                                                                 |
| 6   | Deux fonctions V1 du concept, reportées : le quota d'offerts **par personne de l'équipe**, et l'offert **par un lien à usage limité** | **Après E2**, dans un lot à part. E2 garde un quota par soirée, le nom de qui offre et le bilan des offerts                                                                                                           |

---

# Partie 2 — La technique

## 4. Ce qui existe, ouvert le 2026-12-18

| Fait                                                                                                                            | Où                                                                                | Conséquence                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Le bloc a un seul contexte, `programme` ; les places prises n'entrent pas dans `Event`                                          | `src/folie-event/programme/`, JSDoc de `Event`                                    | un contexte neuf, `ticketing`                                                                             |
| La matrice n'ouvre à `folie-event` que `staff`, `platform`, `legal-entities` et `media`                                         | `CLAUDE.md` § 3, `dev-toolbox/gates/context-boundaries.mjs`                       | ouvrir `folie-event → mail : port uniquement`, matrice **et** porte                                       |
| Les modèles d'e-mail vivent dans le bloc `mail` ; un autre bloc demande un envoi par `mail/channels/requests/`, typé par modèle | `src/mail/templates/`, `src/mail/channels/requests/mail.ts`                       | les modèles de Folie Event s'écrivent dans `mail`                                                         |
| Deux espaces d'e-mails seulement, `lfc` et `lfd` : la marque d'un e-mail est l'espace de son modèle                             | `packages/mail-blocks/src/mail-spaces.ts`                                         | un espace `folie_event`, son expéditeur et sa charte (§ 3, question 1)                                    |
| Les sujets d'e-mail sont une liste du code, sans contrainte en base                                                             | `MAIL_SUBJECT_TYPES`, `mail_request_subject.subject_type VARCHAR(32)`             | ajouter `folie_event_registration` sans migration                                                         |
| Un QR se dessine déjà dans un e-mail                                                                                            | `src/mail/templates/qr-image.ts`, `qrPng`                                         | le reprendre                                                                                              |
| Une route publique sans compte : `@Public()`, débit par IP (`@Throttle`) et par adresse (un garde), réponse 202 toujours        | `src/mail/marketing/http/newsletter.controller.ts`                                | la forme de l'inscription                                                                                 |
| Une route publique sans acteur n'a pas de clé d'intention : elle est idempotente par nature ou par sa propre clé                | `documentation/ops/l-idempotence-des-ecritures.md`, § 2                           | l'écran envoie un identifiant de demande, unique en base                                                  |
| Un cron toutes les heures (`0 * * * *`) et un toutes les cinq minutes existent déjà                                             | `apps/lfd-api/container/worker.ts`, `SETTLEMENT_REMINDERS_CRON`, `KEEP_WARM_CRON` | le rappel de la veille s'y ajoute, sans nouveau cron                                                      |
| L'API compte 300 requêtes par minute et par IP                                                                                  | `apps/lfd-api/wrangler.jsonc`, `RATE_LIMITER`                                     | suffisant pour E2 ; les limites propres à Folie Event sont celles de FE4 (plan des écrans, § 4.5)         |
| Retirer un événement est permis tant qu'il est publié ou suspendu                                                               | `event-lifecycle.ts`, `TRANSITIONS.withdraw`                                      | E2 ajoute le refus quand des billets existent (`plan-e1.md`, § 5.1)                                       |
| Le site public n'existe pas : il passe par une maquette (FE0) et les portes des nouveaux fronts (FE1)                           | plan des écrans, § 8 et § 9                                                       | E2 se prouve par ses e2e, sans site ; le point d'entrée réservé au rendu serveur est laissé à FE3 (§ 8.4) |

## 5. Le contexte `ticketing` — `src/folie-event/ticketing/`

Le programme dit **ce qui se vend** ; la billetterie dit **ce qui a été donné**. Les
deux se parlent par des lectures nommées, chacun sur ce qui est à lui
(`CLAUDE.md`, « Le propriétaire parle de ce qui est à lui ») :

| Lecture           | Déclarée et tenue par | Ce qu'elle répond                                                                    | Qui la lit                                   |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------- |
| `OpenSessions`    | programme             | pour une séance : publiée, page ouverte, capacité, tarifs et leurs fenêtres de vente | ticketing, au moment d'inscrire ou d'offrir  |
| `PublishedEvents` | programme             | les événements visibles du public, sans rien de personnel                            | les routes publiques                         |
| `TakenSeats`      | ticketing             | combien de billets valides par séance et par tarif, pour une liste d'événements      | programme : retirer, enlever un tarif, quota |

Les deux contextes vivent dans le même bloc et le même schéma ; aucun ne lit les tables
de l'autre. `context-boundaries` ne sait pas le dire à l'intérieur d'un bloc : la porte
`folie-shop-subcontexts` le fait pour la Folie Shop seulement ; une porte de même forme
le fera pour Folie Event (§ 9).

### 5.1 La jauge

🔴 **Les places se prennent par une écriture conditionnelle**, jamais « lire puis
écrire » :

```sql
UPDATE folie_event.seat_stock
   SET taken = taken + $n
 WHERE session_id = $session AND taken + $n <= $capacity
RETURNING taken;
```

Aucune ligne rendue : la séance est complète. Le même geste sur `ticket_type_stock`
tient le quota d'un tarif. Les deux se prennent **dans une transaction, toujours dans
le même ordre** (la séance, puis le tarif) ; un refus annule tout.

- **La billetterie ne garde que le compte des places prises.** La capacité d'une séance
  et le quota d'un tarif restent au programme, qui les donne à chaque geste par
  `OpenSessions`. Cette lecture **verrouille l'événement en partage** dans le programme
  (`FOR SHARE`, écrit par son propre adaptateur) : tant que l'inscription n'est pas
  finie, personne ne change la capacité, le quota ni l'état. La ligne `seat_stock` naît
  à la première place (`INSERT … ON CONFLICT DO NOTHING`), sans capacité recopiée : une
  copie se serait périmée dès qu'un tarif change en ligne.
- **L'ordre des verrous**, partout : l'événement (programme), puis le verrou consultatif
  de l'adresse (§ 5.2), puis `seat_stock`, puis les `ticket_type_stock` dans l'ordre de
  leurs identifiants.
- **Rendre une place** ne se fait que par `UPDATE ticket SET state = 'cancelled' WHERE id
= $1 AND state = 'valid' RETURNING …` ; seule une ligne rendue décrémente `taken`, dans
  la même transaction. Le porteur, l'équipe et l'annulation de la soirée peuvent se
  croiser : la place ne revient qu'une fois. `taken ≥ 0` est une contrainte de la base.
- **Une séance commencée ne se rend plus** au public : rendre un billet est refusé dès
  son début. L'équipe peut encore l'annuler, sans que la place revienne à la vente.
- **Le compteur fait foi pour prendre ; les billets font foi pour compter.** Un test
  e2e vérifie que `taken` égale le nombre de billets valides après des inscriptions et
  des retours simultanés.

### 5.2 L'inscription

Un agrégat `Registration` : une personne, un événement, une séance, ses billets.

| Elle tient                                                                                              | Elle refuse                                                                                     |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| nom, e-mail (en minuscules), langue, l'identifiant de la demande et l'empreinte de son contenu, la date | une séance fermée (§ 5.3), un tarif payant, une quantité nulle, plus que le maximum par adresse |

- **Par adresse et par séance**, la somme des billets valides ne dépasse pas le
  « maximum par commande » de chaque tarif, toutes inscriptions comprises. Deux demandes
  simultanées de la même adresse passent l'une après l'autre : un verrou consultatif sur
  `(séance, empreinte de l'adresse)`, pris avant de compter.
- 🔴 **L'ordre des refus ne doit rien révéler.** « Fermé » (§ 5.3), puis « complet »
  jugé sur les places restantes, se disent d'abord, et pour tout le monde. Le plafond
  par adresse se juge **en dernier** : dépassé, la réponse reste 202, aucune place n'est
  prise, et l'e-mail dit « vous avez déjà vos billets pour cette soirée », avec le lien.
  Une séance complète répond donc 409 à une adresse inscrite comme aux autres.
- **Rejouée**, une demande retrouve son `requestId` et ne fait rien. Le même `requestId`
  avec un autre contenu est refusé (409), comme une clé d'intention réutilisée.
- **Le plafond se contourne par des alias** (`nom+soiree@…`) : on ne normalise que la
  casse. C'est un plafond contre l'erreur, pas contre l'abus, qui relève de la question 3.
- **Le lien d'accès** est `…/billets#<jeton>` : le fragment ne part jamais au serveur
  (plan des écrans, § 4.3), et l'écran l'envoie dans un en-tête. Le jeton est
  `<identifiant de l'inscription>.<HMAC-SHA256 de cet identifiant>`, sous une clé secrète
  (§ 10). **Rien n'est gardé en base** : l'API le recalcule pour chaque e-mail (rappel,
  renvoi, « retrouver mes billets ») et le vérifie en temps constant. Il ne se régénère
  pas : demander ses liens au nom d'un autre ne casse pas ceux qu'il a déjà. Il voyage
  en clair dans la boîte d'envoi, comme toutes les données d'un e-mail
  (`prisma/schema/mail.prisma`) : c'est le prix d'un lien qu'on renvoie.

### 5.3 Quand une séance est ouverte

Tout ce qui suit, ou la séance refuse l'inscription, en disant pourquoi :

- l'événement est **publié** (suspendu : « inscriptions suspendues ») ;
- sa page est ouverte (`opens_at` passé ou absent) ;
- la séance n'a pas commencé ;
- le tarif est gratuit et dans sa fenêtre de vente (`sales_open_at`, `sales_close_at`).

### 5.4 Le billet

Un agrégat `Ticket`, un par place.

| Il tient                                                                                                                                                                    | États                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| la séance, le tarif, l'inscription ou l'offre qui l'a émis, le porteur (nom, e-mail), **une copie** de ce que le billet doit dire (§ 5.6), un code court, la date, son état | `valid → cancelled` en E2 ; `used` arrive avec la porte (E3), `transferred` avec la cession (E6) |

- **Le code court** (8 caractères, sans lettres ambiguës, unique) sert à le retrouver de
  vive voix, à la porte. Il n'ouvre rien.
- **Le QR porte un jeton signé** : l'identifiant du billet et l'identifiant de la clé,
  signés en Ed25519. Ni nom, ni e-mail, ni séance en clair. La porte, en E3, vérifiera la
  signature avec la clé publique, sans réseau (`concept.md`, § 10).
- **Les clés vivent dans la configuration** : `FOLIE_EVENT_TICKET_KEYS`, une liste
  `[{ kid, privateKey? , publicKey }]`, lue et validée par `AppConfig`. La clé qui signe
  est la seule qui porte sa partie privée ; les autres ne servent qu'à vérifier.
  Changer de clé ne rend pas faux les billets déjà émis (§ 10). La porte recevra les
  clés publiques avec la liste des billets (E3).
- **Rien ne s'efface.** Un billet annulé garde sa ligne, son motif et sa date.

### 5.5 Les billets offerts

Le même billet, émis par l'équipe :

- un **motif** parmi `artist`, `press`, `partner`, `commercial`, `other`, et une note ;
- **qui l'a offert** (la fiche du staff), et **la valeur** : le prix du tarif, même nul ;
- un **quota par événement**, facultatif, réglé sur la fiche de l'événement. Au-delà,
  refus nommé ;
- un **bilan** par événement : combien d'offerts, par motif et par personne de l'équipe,
  à quelle valeur. « Combien sont venus » attend la porte (E3) ;
- offrir à une liste : une ligne par personne, **tout ou rien**, la jauge comprise ;
- un offert ignore la fenêtre de vente et le maximum par adresse, mais **jamais la
  jauge**.

### 5.6 Ce que le billet doit dire

Le relevé du concept (§ 12, BOFIP) demande sur chaque billet, invitations comprises :
l'exploitant, le spectacle et la séance, la catégorie, le prix ou la gratuité, un
numéro d'opération. Le billet en garde **une copie à l'émission** : la société (nom),
le titre, le début de la séance, le lieu, le nom du tarif, le prix, la mention
« gratuit » ou « invitation », et son code. Corriger la fiche ensuite ne change pas un
billet émis.

⚠️ Relevé de lecture, pas un avis juridique : à faire valider avec le reste du § 12 du
concept, avant le premier billet en production.

## 6. Les e-mails

Tous demandés par `mail/channels/requests/`, dans la transaction du geste, avec une
clé d'idempotence déterministe ; aucun appel réseau dans la transaction.

| Modèle                           | Quand                                           | Clé d'idempotence                    |
| -------------------------------- | ----------------------------------------------- | ------------------------------------ |
| `folie-event.tickets`            | une inscription émise                           | `fe.registration:<id>`               |
| `folie-event.already-registered` | une adresse au maximum redemande                | `fe.registration-capped:<requestId>` |
| `folie-event.ticket-links`       | « retrouver mes billets »                       | `fe.links:<empreinte>:<heure>`       |
| `folie-event.reminder`           | la veille                                       | `fe.reminder:<inscription>`          |
| `folie-event.ticket-cancelled`   | un billet rendu, par le porteur ou par l'équipe | `fe.cancelled:<billet>`              |
| `folie-event.event-cancelled`    | la soirée est annulée                           | `fe.event-cancelled:<inscription>`   |
| `folie-event.offered`            | un billet offert                                | `fe.offered:<billet>`                |

- **Un QR par billet**, en image (`qrPng`), et le lien de ses billets.
- **La langue** est celle de l'inscription (français ou anglais).
- **Le rappel** : chaque heure, le cron cherche les inscriptions dont la séance commence
  dans moins de 24 h, faites plus de 24 h avant ce début, **et pas encore rappelées**
  (`reminded_at`, posé dans la transaction qui demande l'e-mail). Une heure manquée se
  rattrape à la suivante ; un cron qui échoue ne fait perdre aucun rappel, il le retarde.
- **« Retrouver mes billets »** : le formulaire prend une adresse et répond toujours 202. L'e-mail liste les inscriptions à venir de cette adresse, avec leurs liens ; un
  par heure au plus.
- ⚠️ **Le suivi des clics de Resend doit être coupé** pour ce domaine : il réécrit les
  liens et pourrait perdre ou journaliser le fragment (plan des écrans, § 4.3). C'est un
  réglage du domaine chez Resend : rien dans le code ne le pose (cherché le 2026-12-18).

## 7. Ce que le programme apprend

| Geste                                  | Avec des billets valides                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------- |
| Repasser en brouillon (retirer)        | **refusé** : on suspend, ou on annule                                                       |
| Enlever un tarif                       | **refusé** pour un tarif qui a des billets                                                  |
| Baisser un quota sous les billets émis | refusé, en nommant le tarif et le nombre                                                    |
| Annuler                                | permis : tous les billets sont annulés, chaque inscrit reçoit `folie-event.event-cancelled` |
| Suspendre                              | permis : les inscriptions s'arrêtent, les billets restent valides                           |

**Les deux sens passent par des ports, dans une seule transaction.** Le programme
verrouille l'événement (`FOR UPDATE`, comme aujourd'hui), puis :

- il lit `TakenSeats` (déclaré et tenu par la billetterie) pour refuser ;
- il appelle `TicketsOfCancelledEvent`, **déclaré par le programme et tenu par la
  billetterie**, qui annule chaque billet valide (§ 5.1), rend les places et demande un
  `folie-event.event-cancelled` par inscription, sous sa clé : tout part avec
  l'annulation, ou rien.

L'inscription, elle, prend l'événement en partage par `OpenSessions` (§ 5.1). Une
annulation et une inscription simultanées passent donc l'une après l'autre : la seconde
inscription trouve la soirée annulée et la refuse. Un retrait et une inscription
simultanés ne peuvent donc pas
laisser un brouillon avec des billets.

## 8. Les routes

### 8.1 Publiques, sous `/folie-event/public`

| Route                             | Ce qu'elle fait                                                                           | Débit                 |
| --------------------------------- | ----------------------------------------------------------------------------------------- | --------------------- |
| `GET events`                      | les événements visibles : publiés, page ouverte, au moins une séance à venir              | celui de l'API        |
| `GET events/:slug`                | la page : textes, affiche, lieu, séances, tarifs ; une ancienne adresse rend la courante  | celui de l'API        |
| `GET events/:slug/availability`   | places restantes par séance et par tarif, **`no-store`**, gardée 5 s en mémoire pour tous | celui de l'API        |
| `POST events/:slug/registrations` | s'inscrire ; 202, sauf fermé, complet (409) et débit dépassé (429, pour tous pareil)      | par IP et par adresse |
| `GET tickets`                     | les billets d'une inscription ; le jeton dans l'en-tête `X-Folie-Event-Access`            | par IP                |
| `POST tickets/:id/cancel`         | rendre un billet, même jeton ; refait, ne fait rien                                       | par IP                |
| `POST ticket-links`               | « retrouver mes billets » ; 202 toujours                                                  | par IP et par adresse |

- Un événement inconnu, en brouillon ou archivé répond **404**, sans dire lequel.
- **`availability` lit la base à chaque appel** (E2.1, 2026-12-18) : la porte `cache-stamps` refuse une mémoire à durée de vie hors de `platform/cache/`. La garder demandera un sujet sous estampille sur les tables de la jauge et du programme, à bâtir avec FE3 si la charge le demande.
- Les réponses publiques ne portent **rien de personnel** sauf `GET tickets`, qui ne
  rend que ce que le jeton ouvre. Elles ne portent ni numéro `EV-…`, ni identifiant de
  société, ni version.
- 🔴 `GET tickets` et `POST tickets/:id/cancel` répondent **404** à un jeton inconnu
  comme à un billet d'une autre inscription : on ne devine pas un billet.

### 8.2 Le back-office, sous `/folie-event/admin`

| Route                             | Droit                       | Ce qu'elle fait                                                  |
| --------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| `GET events/:id/seats`            | `folie_event_programme`     | places données et restantes, par séance et par tarif             |
| `GET events/:id/guests`           | `folie_event_guests`        | les inscriptions et les offerts, avec noms et e-mails, recherche |
| `POST events/:id/offered-tickets` | `folie_event_guests` (é)    | offrir, à une personne ou à une liste ; `IntentKey`              |
| `POST tickets/:id/cancel`         | `folie_event_guests` (é)    | annuler un billet, avec un motif                                 |
| `POST registrations/:id/resend`   | `folie_event_guests` (é)    | renvoyer l'e-mail des billets                                    |
| `PUT events/:id/offer-quota`      | `folie_event_programme` (é) | le quota d'offerts de l'événement                                |

(é) : l'écriture. Toutes tiennent le mur entre sociétés (`plan-e1.md`, § 6) : un
événement d'une autre société répond 404.

### 8.3 Machine

`POST /folie-event/admin/reminders/sweep`, appelé par le cron horaire existant
(`postSweep` dans `container/worker.ts`), derrière la même porte que
`admin/orders/settlement-reminders` : `@Public()` et `RecomputeGuard`.

### 8.4 Ce qui attend FE3

Le point d'entrée réservé au rendu serveur du site (plan des écrans, § 4.4), la clé de
cache de la passerelle et le domaine. Ils n'ont pas de consommateur avant le site ; les
bâtir maintenant, c'est les deviner.

## 9. Les données — schéma `folie_event`

| Table               | Contraintes portées par la base                                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seat_stock`        | clé : la séance ; `taken ≥ 0`. La capacité n'y est pas (§ 5.1)                                                                                      |
| `ticket_type_stock` | clé : le tarif ; `taken ≥ 0`. Le quota n'y est pas                                                                                                  |
| `registration`      | `request_id` unique et l'empreinte de la demande ; e-mail en minuscules (`CHECK`) ; société, événement, séance ; `reminded_at`                      |
| `ticket`            | `code` unique ; **société** ; état ; `cancelled_at` et motif si et seulement si annulé ; émis par une inscription **ou** une offre, jamais les deux |
| `ticket_offer`      | **société** ; motif, note, auteur, valeur ; une offre par billet                                                                                    |
| `event.offer_quota` | colonne facultative de `event`, positive                                                                                                            |

- **Chaque table porte la société** : le mur se pose dans le `where` de chaque lecture
  (`CLAUDE.md` § 3), sans jointure.
- Les clés étrangères restent **dans le schéma**, en `RESTRICT` : le billet vers la
  séance et le tarif. Un déclencheur refuse tout `DELETE` de `ticket` et de
  `registration`.
- **Migrations additives**, et le droit `folie_event_guests` dans une migration **à
  part**, déployée seule avant le reste (le risque du retour arrière est celui de
  `plan-e1.md`, § 7).
- **Ce qui s'enregistre** : `folie_event_registration`, `folie_event_ticket` au journal ;
  les modèles au registre `schema-ops.counter.ts` ; une porte de la forme de
  `folie-shop-subcontexts`, qui ne connaît aujourd'hui que `src/folie-shop/`, pour que
  `ticketing` ne lise pas les tables de `programme`, et inversement.

**Données personnelles** : nom et e-mail des inscrits. Ils servent à envoyer les billets
et à la porte. Leur durée de garde est à fixer avec le registre RGPD ; les données du
billet que le fisc demande (§ 5.6) n'en contiennent pas.

## 10. Le déploiement et le runbook

1. **E2.0 seul** : la ressource `folie_event_guests`, sans l'accorder.
2. **Avant E2.2** : deux secrets sur le Worker de l'API, **puis** une image neuve
   (relancer le même commit ne redémarre pas le container) :
   - `FOLIE_EVENT_TICKET_KEYS` (§ 5.4) ;
   - `FOLIE_EVENT_ACCESS_KEY`, la clé du HMAC des liens (§ 5.2).
3. **Sans eux, l'API démarre quand même** : une API qui ne démarre pas sans secret
   rendrait le retour arrière impossible. `AppConfig` lit chaque variable en
   facultative ; présente et mal formée, elle refuse de démarrer. Absente, `/health` la
   déclare dans ses capacités dégradées, comme les autres (`capabilities.degraded`), et
   **l'inscription répond 503** en le disant, sans rien écrire. Les deux s'inscrivent à la
   porte `runtime-keys`, qui tient la liste des variables transmises au déploiement.
4. **Avant le premier billet en production** : l'espace d'e-mails Folie Event et son
   domaine vérifiés chez Resend, suivi des clics coupé.

**La migration de l'espace d'e-mails** (E2.3). Quatre contraintes figent les espaces à
`('lfc', 'lfd')` : `mail_request_brand_check` et `mail_sender_identity_space_check`
(`20261107140000…`), `mail_charter_space_check` (`20261107120000…`) et celle du
registre de préférences (`20261108140000…`). Elles s'élargissent par une migration à
part, additive. ⚠️ Au retour arrière, une demande `folie_event` déjà écrite tomberait
sur un code qui ne connaît pas cet espace : **le retour vers une version antérieure à
E2.3 se fait après avoir vidé les demandes Folie Event en attente**, ou en les marquant
échouées. Cette phrase va au runbook, et `lecteur-de-migrations` relit la migration.

À écrire au runbook, au bâti d'E2.2 :

- **Changer la clé de signature** : ajouter la nouvelle avec sa partie privée, retirer
  la partie privée de l'ancienne en gardant sa partie publique. Ne jamais retirer une clé
  publique qui vérifie encore un billet d'une séance à venir.
- **Une clé privée volée** : la retirer **entièrement**. ⚠️ Tous les billets qu'elle a
  signés deviennent alors invalides à la porte, légitimes compris, jusqu'à leur
  réémission : un geste du back-office qui n'existe qu'à partir d'E3. Avant E3, il n'y a
  pas de porte, donc rien à refuser ; mais il faut savoir qu'on le déclenche.
- **La clé du HMAC volée** : en poser une neuve. Tous les liens d'accès déjà envoyés
  cessent de marcher ; « retrouver mes billets » en renvoie de neufs.

## 11. Les tests

- **Domaine** : chaque refus de l'inscription (§ 5.2, § 5.3) ; le maximum par adresse,
  inscriptions cumulées ; la signature : un jeton signé se vérifie, un octet changé ne
  se vérifie plus, une clé inconnue est refusée ; un offert ignore la fenêtre, pas la
  jauge.
- **Application** : chaque e-mail demandé, avec sa clé ; le dépassement d'adresse rend
  202 et l'e-mail « déjà inscrit » ; une demande rejouée ne fait rien.
- **E2E**, sur le vrai Postgres :
  - **cent inscriptions simultanées** pour cinquante places : cinquante billets, jamais
    un de plus, et `taken` égale le nombre de billets ;
  - la même adresse, deux demandes simultanées : le maximum tient ;
  - rendre un billet pendant qu'un autre s'inscrit : la place revient une fois ;
  - retirer pendant qu'on s'inscrit : jamais un brouillon avec des billets ;
  - un jeton faux, ou celui d'une autre inscription : 404 ;
  - les réponses publiques ne contiennent aucun e-mail, aucun `EV-`, aucun identifiant de
    société (le test cherche dans le corps) ;
  - annuler la soirée : tous les billets annulés, un e-mail par inscription ;
  - le mur sur chaque route du back-office ;
  - le rejeu de chaque création, dans `test/write-replay/`.
- Les dates des tests sont relatives (`daysAgo`, ou « dans 30 jours »).

## 12. Les sous-lots

| Lot  | Contenu                                                                                                   | Dépend de        |
| ---- | --------------------------------------------------------------------------------------------------------- | ---------------- |
| E2.0 | Le droit `folie_event_guests`, déployé seul (§ 10)                                                        | rien             |
| E2.1 | Les lectures du programme ; les routes publiques de lecture ; la jauge et `TakenSeats` ; les refus du § 7 | E2.0             |
| E2.2 | L'inscription, le billet signé, le jeton d'accès ; « mes billets » et « rendre un billet »                | E2.1, le secret  |
| E2.3 | La migration de l'espace d'e-mails (§ 10), l'espace Folie Event et les sept modèles ; le rappel           | E2.2, question 1 |
| E2.4 | Les billets offerts et le quota ; l'annulation qui prévient                                               | E2.3             |
| E2.5 | Le back-office : places, inscrits, offrir, annuler un billet, renvoyer                                    | E2.4             |

⚠️ **E2 seul n'ouvre aucune inscription au public** : il n'y a pas encore de page. Le
« on peut alors » du concept (§ 13) n'est atteint qu'avec FE3, la page publique, qui
attend la maquette (FE0) et les portes des nouveaux fronts (FE1). E2 se prouve par ses
e2e, et l'équipe peut déjà offrir des billets. Un événement gratuit se tient de bout en
bout avec FE3 **et** la porte (E3).

## 13. Bâti en E2.3 (2026-12-19) — ce que le texte ne tranchait pas

- **L'espace** s'appelle `folie_event` (la valeur écrite en base), sa charte aussi ;
  libellé « Folie Event — billetterie », enseigne « Folie Event » dans le bandeau.
  Transactionnel seulement (`MAIL_SENDER_NATURES`), sans origine de désinscription. La
  migration `20261231160000_l_espace_d_e_mails_de_folie_event` élargit les quatre
  contraintes (`NOT VALID` puis `VALIDATE`) ; la précaution du retour arrière est au
  runbook (« Revenir avant l'espace d'e-mails de Folie Event »). Les e-mails sont rangés
  sous l'audience « client » de l'éditeur, famille « commande ».
- **Un QR par billet** : la coquille `@lfd/mailer` gagne `images` (à la suite de
  `image`, même section), sans changer d'un octet le rendu des autres e-mails.
- **Le lien d'accès s'étend à la commande et au billet offert** : le jeton signe le
  genre avec l'identifiant (`p-<commande>`, `o-<offre>` ; une inscription garde
  `<id>.<mac>`). « Mes billets » ouvre ainsi les billets d'un achat ; « rendre » un
  billet payé par ce lien répond le refus du plan-e4, § 13, point 3 (409).
  ⚠️ **Doute écrit** : un **invité** peut rendre son billet offert par le lien de son
  e-mail (sa place revient à la vente). Rien ne l'interdisait ; à confirmer.
- **L'adresse du site** : une variable neuve, `FOLIE_EVENT_SITE_URL` (configuration,
  Worker, déploiement, audit de démarrage). Absente, les e-mails partent avec le QR,
  sans le bouton « mes billets », et « retrouver mes billets » n'envoie rien. La
  variable GitHub `FOLIE_EVENT_SITE_URL` vaut `https://folie-events.com` (posée le
  2026-12-23) ; ⚠️ le site n'y répond pas encore : il doit être en ligne avant le premier
  billet, sinon le bouton « mes billets » mène à une page absente.
- **L'achat payé** demande `folie-event.tickets` (`fe.purchase:<commande>`, « Merci pour
  votre achat ») dans la transaction qui émet ses billets, paiement tardif compris.
  Aucune coordonnée bancaire n'y figure.
- **Les clés** : `fe.registration:<id>`, `fe.registration-capped:<requestId>`,
  `fe.purchase:<commande>`, `fe.offered:<billet>`, `fe.cancelled:<billet>`,
  `fe.event-cancelled:<détenteur>` (inscription, commande ou offre),
  `fe.reminder:<inscription>`, `fe.links:<empreinte SHA-256 de l'adresse>:<heure>`,
  `fe.resend:<clé d'intention>`. Sujets du suivi : `folie_event_registration`,
  `folie_event_order`, `folie_event_ticket`.
- **« Vous avez déjà vos billets »** donne le lien du détenteur le plus récent d'un
  billet valide de l'adresse pour la séance (inscription ou commande) ; si le plafond ne
  tient que par des places gardées, rien ne part.
- **« Retrouver mes billets »** : `POST /folie-event/public/ticket-links { email,
language }`, 202 toujours, 5 par minute et par IP ; « un par heure et par adresse »
  est tenu par la clé de l'e-mail, sans second garde par adresse. La langue est celle
  de la page.
- **Le rappel** : `POST /folie-event/admin/reminders/sweep` (cron horaire), pour les
  **inscriptions** seulement, comme le texte le dit. ⚠️ **Doute écrit** : un acheteur
  n'a pas de rappel — `purchase` n'a pas de `reminded_at`, et l'ajouter serait une
  migration que le plan ne prévoit pas.
- **Renvoyer les billets** : `POST /folie-event/admin/registrations/:id/resend` et
  `POST /folie-event/admin/purchases/:id/resend` (droit des inscrits, clé d'intention),
  fait `folie_event_ticket.resent` sur l'événement, sans adresse. Plus aucun billet
  valide : 409 nommé. À l'écran, « Renvoyer les billets » dans la carte des inscrits, qui
  montre l'adresse avant d'envoyer ; un billet offert n'a pas de renvoi.
- **Soirée annulée** : un e-mail par détenteur dont un billet vient d'être annulé —
  inscription, commande (la phrase du remboursement) ou invité.
