# Folie Event — plan du lot E3 : la porte

> 🟨 **Plan, 2026-12-18. Bâti sur la branche `feat/folie-event`, rien n'est déployé**
> (2026-12-18) : E3.0 `89cdbd842d`, E3.1 `aa987abe15`, E3.2 `fcf7a81b3a`, E3.3a `5c45eb7995`,
> E3.3b `7b5c3b81ed`, E3.4 `8da923cb1a`. Il deviendra une doc d'état au passage sur `dev`. Il suit [`concept.md`](concept.md) (§ 4.4,
> § 9, § 10) et [`plan-e2.md`](plan-e2.md). Côté **serveur et back-office** seulement :
> l'application de scan elle-même est le lot FE4 du plan des écrans, qui la décrit
> (§ 5). E3 se prouve par ses e2e, comme E2. Contredit par `vitruve` le 2026-12-18 :
> ses quatre bloquants et ses objections sérieuses sont repris dans le texte.

# Partie 1 — En simple

## 1. Ce qu'on peut faire à la fin d'E3

- Un responsable ouvre **l'accès d'un téléphone** pour une séance : le back-office
  affiche un QR code à usage unique, le téléphone le lit et reçoit son accès.
- Le téléphone **charge la séance** : les billets, leur état, les noms, et les clés qui
  vérifient les QR codes. Il peut alors scanner **sans réseau**.
- Il **renvoie les passages** par lots : entrées avec billet, entrées sans billet,
  sorties. Le serveur les range et dit ce qu'il a appris des autres portes.
- L'équipe voit **le compteur** : entrés, attendus, présents, le maximum du lieu, et les
  passages à regarder (un billet entré deux fois, un billet annulé qui est passé).
- L'accès s'éteint **seul** à la fin de la séance. On peut aussi le couper avant.

```mermaid
sequenceDiagram
  participant R as Responsable (back-office)
  participant T as Téléphone de la porte
  participant API as folie-event
  R->>API: ouvre un accès pour la séance
  API-->>R: QR code d'ouverture, valable 15 minutes, une fois
  T->>API: lit le QR, demande son accès
  API-->>T: jeton de l'appareil (montré une seule fois)
  T->>API: charge la séance
  Note over T: scanne, avec ou sans réseau
  T->>API: envoie les passages en lot
  API-->>T: ce qui a changé ailleurs depuis le dernier envoi
```

## 2. Le principe qui tient tout

**Un passage est un fait, pas une demande.** Quand le téléphone a laissé entrer
quelqu'un, la personne est entrée : le serveur ne peut pas refuser ce qui a déjà eu
lieu. Il l'**enregistre toujours**, puis le **classe** :

| Classement  | Ce qui s'est passé                                             | Signalé à l'équipe |
| ----------- | -------------------------------------------------------------- | ------------------ |
| `admitted`  | première entrée d'un billet valide                             | non                |
| `duplicate` | le billet était déjà entré (deux portes hors ligne)            | oui                |
| `cancelled` | le billet était annulé, et le téléphone ne le savait pas       | oui                |
| `foreign`   | le billet est d'une autre séance ou d'une autre société        | oui                |
| `unknown`   | QR à signature fausse, ou billet que le serveur ne connaît pas | oui                |
| `walk_in`   | une entrée sans billet                                         | non                |
| `exit`      | une sortie                                                     | non                |

Le serveur ne refuse qu'un **envoi** : un jeton d'appareil faux, coupé ou éteint. Un
passage reçu deux fois n'est compté qu'une fois.

**La limite, déjà dite dans le concept** : deux téléphones tous deux hors ligne ne se
voient pas. Une copie de billet peut entrer une fois par porte ; elle est signalée au
retour du réseau.

## 3. Ce que Hugo doit trancher

| #   | Question                                                    | Proposition                                                                                                                                                                     |
| --- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Le téléphone garde-t-il les **noms** ? (plan des écrans, 5) | **Oui**, sans e-mail, pour la recherche par nom sans réseau. L'effacement à la fin du service est le travail de l'application (FE4)                                             |
| 2   | Qui ouvre l'accès d'un téléphone ?                          | **Un droit à part**, `folie_event_door`, déployé seul d'abord (E3.0), comme les autres droits                                                                                   |
| 3   | Quand l'accès s'éteint-il ?                                 | Scanner : à la **fin de la séance** (`ends_at`). Déposer les passages déjà faits : **sept jours** après. Couper l'accès éteint les deux : un téléphone volé ne dépose plus rien |
| 4   | Annuler une soirée dont des gens sont déjà entrés           | Les billets **valides** sont annulés ; les billets **entrés** le restent : ils disent qui était là                                                                              |
| 5   | La réémission après une clé volée (plan-e2, § 10)           | Les QR sont signés **à la lecture** avec la clé courante : « mes billets » les montre déjà neufs. Le renvoi par e-mail attend E2.3                                              |

# Partie 2 — La technique

## 4. Ce qui existe et que ce plan suppose

Vérifié dans le dépôt le 2026-12-18 :

| Fait                                                                                        | Où                                                                |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Le lieu porte déjà son maximum de présents, `max_attendance` (≥ 1)                          | `prisma/schema/folie_event.prisma`, `FolieEventVenue`             |
| La séance porte `doors_at`, `starts_at`, `ends_at`                                          | même fichier, `FolieEventSession`                                 |
| Le billet a `state` en `valid` / `cancelled`, tenu par la contrainte `ticket_state`         | migration `20261228110000_les_inscriptions_de_folie_event`        |
| Le jeton d'inscription passe par l'en-tête `x-folie-event-access-token`                     | `ticketing/tickets/http/public-tickets.controller.ts`             |
| La passerelle ne route encore **aucune** route de Folie Event                               | `gateway/src` : aucune occurrence ; c'est le travail de FE1 à FE4 |
| Les QR sont `<kid>.<billet>.<signature>` en Ed25519 sous `FOLIE_EVENT_TICKET_KEYS`          | `ticketing/keys/`                                                 |
| Le mur entre sociétés se pose par `CompanyWalls` (`programme/channels/`) et `CompanyScopes` | `programme/access/domain/ports/company-scopes.ts`                 |
| Un débit par adresse existe déjà pour l'inscription                                         | `registration-address-throttle.guard.ts`                          |

## 5. Où vit le code

Un contexte de plus dans la billetterie, **`ticketing/door/`** : la porte change l'état
d'un billet (`valid → used`), et le billet est à la billetterie. Il lit la séance et son
lieu par une lecture publiée du programme, **`DoorSessions`** (fenêtre de la séance,
maximum du lieu, titre), dans `programme/channels/`. La porte
`folie-event-subcontexts` reste verte : aucune table du programme n'est lue par la
billetterie.

## 6. Les tables (schéma `folie_event`)

Toutes portent `legal_entity_id` ; aucune ne s'efface (déclencheur qui refuse `DELETE`).

### 6.1 `door_access` — l'accès d'un appareil

| Colonne                                     | Rôle                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `id`                                        | ULID                                                                                        |
| `legal_entity_id`, `event_id`, `session_id` | le sujet, sans clé vers une autre société                                                   |
| `label`                                     | « Porte B », écrit par le responsable                                                       |
| `created_by`                                | la fiche staff (sans clé : un autre bloc)                                                   |
| `opening_hash`                              | SHA-256 du code d'ouverture ; le code n'est jamais gardé                                    |
| `opening_expires_at`                        | création + 15 minutes                                                                       |
| `opened_at`                                 | `null` tant que le téléphone ne l'a pas lu ; posé **une fois**, par écriture conditionnelle |
| `secret_hash`                               | SHA-256 du secret de l'appareil, posé à l'ouverture                                         |
| `scan_until`                                | `ends_at` de la séance, copié à la création                                                 |
| `deposit_until`                             | `scan_until` + 7 jours                                                                      |
| `revoked_at`, `revoked_by`                  | la coupure                                                                                  |

Contraintes : `opened_at` et `secret_hash` nuls ensemble ; `deposit_until > scan_until`.

**Pourquoi un secret au hasard et pas un HMAC** (comme le jeton d'inscription) : un
accès doit pouvoir être **coupé** un par un. Un HMAC ne se coupe qu'en changeant la clé
de tout le monde.

### 6.2 `door_passage` — le registre des passages

| Colonne                         | Rôle                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `access_id`, `client_id`        | clé primaire composée : le téléphone crée `client_id`, un lot rejoué ne double rien                                                  |
| `legal_entity_id`, `session_id` |                                                                                                                                      |
| `kind`                          | `ticket_entry`, `walk_in`, `exit`                                                                                                    |
| `ticket_id`                     | seulement pour `ticket_entry` ; **sans clé étrangère** : un identifiant inconnu est un fait `unknown`, il ne fait pas échouer le lot |
| `outcome`                       | le classement du § 2                                                                                                                 |
| `device_at`                     | l'heure **dite par le téléphone**                                                                                                    |
| `received_at`                   | l'heure du serveur (`Clock`)                                                                                                         |
| `after_service`                 | `device_at > scan_until` : signalé. Un dépôt fait le lendemain d'un passage fait à l'heure n'est **pas** signalé                     |
| `rev`                           | numéro de changement (§ 6.4)                                                                                                         |

**Le temps.** La règle du dépôt (CLAUDE.md § 3.2) veut que le temps métier soit celui
du serveur. Ici, hors ligne, seule l'heure du téléphone dit **quand** la personne est
entrée. On garde donc les deux, et **rien ne se décide sur `device_at`** : il sert à
afficher « entré à 23 h 12 selon la porte B ». L'ordre entre deux entrées d'un même
billet est celui de la **réception**. Un `device_at` hors de `[création de l'accès,
scan_until]` est gardé tel quel et marqué `after_service`. **`first_entry_at` est
`received_at`**, l'heure du `Clock` : c'est l'état métier.

### 6.3 Le billet

`state` gagne `used`, avec `first_entry_at` (l'heure du `Clock`) et
`first_entry_passage`, nuls ensemble et seulement si `used`.

**L'agrégat porte l'état.** `Ticket.markEntered()` fait `valid → used`.
`returnByHolder` et `cancelByTeam` **lèvent** sur un billet `used` une `BusinessError`
nommée, `TicketAlreadyUsedError` : « Ce billet a déjà servi à l'entrée : il ne se rend
plus. » Aujourd'hui elles rendent `false`/`null` dès que le billet n'est pas valide, et
`return-ticket.ts` répond alors un succès muet : ce silence se corrige ici.
`cancelWithEvent` laisse un billet `used` tel quel (question 4). Un billet `used`
**garde sa place** dans la jauge.

**Les lecteurs de `state` qui changent de sens** (relevés le 2026-12-18) :

| Lecteur                                                 | Aujourd'hui            | Avec E3                                   |
| ------------------------------------------------------- | ---------------------- | ----------------------------------------- |
| `registration/infrastructure/prisma-address-tickets.ts` | plafond = `valid`      | `valid` ou `used` : entrer ne libère rien |
| `offers/infrastructure/prisma-offered-tickets.ts`       | quota = `valid`        | `valid` ou `used`                         |
| `offers/infrastructure/prisma-offer-report.reader.ts`   | `valid` / `cancelled`  | `used` compté avec les offerts donnés     |
| `tickets/infrastructure/ticket.mapper.ts`               | refuse tout autre état | accepte `used`                            |
| `list-my-tickets.ts` (« mes billets »)                  | QR si `valid`          | QR aussi si `used`, avec « entré »        |
| `guests/…/prisma-guest-list.reader.ts` et ses vues      | `valid` / `cancelled`  | `used` en plus, avec l'heure d'entrée     |

**Deux déploiements, le code d'abord.** E3.3a étend le code (mapper, lecteurs, agrégat)
sans que rien n'écrive `used`. E3.3b porte la migration : la contrainte `ticket_state`
élargie et les nouvelles posées en `NOT VALID` puis `VALIDATE`, sans réécrire la table.
La contrainte `(state = 'cancelled') = (cancelled_at IS NOT NULL)` reste juste avec
`used`. Un retour arrière vers une version d'avant E3.3a lirait `used` en 500 : écrit en
tête de la migration.

### 6.4 Ce qui a changé depuis — `rev`

Le téléphone demande « ce qui a changé depuis `rev = n` ». **Un compteur par séance**,
dans une ligne `door_session_rev (session_id, rev)` : chaque changement fait
`rev = rev + 1 … RETURNING rev` **dans sa transaction**. La ligne reste verrouillée
jusqu'au commit, donc deux changements d'une séance deviennent visibles **dans l'ordre
de leurs numéros** : un téléphone ne saute jamais un changement. Une séquence Postgres
ne le garantit pas (un numéro plus petit peut devenir visible après un plus grand).

**Rien n'est oublié, parce que rien ne s'écrit à la main.** Un déclencheur de
contrainte **différé** (`DEFERRABLE INITIALLY DEFERRED`), après chaque billet émis et
chaque changement de `state`, prend le numéro **au commit** et l'écrit dans
`ticket.door_rev`, quel que soit le chemin : inscription, offre, rendu, annulation par
l'équipe, annulation de la soirée, entrée. Chaque passage prend aussi le sien. La
migration numérote les billets existants, séance par séance. `door_rev = 0` veut dire
« transaction en cours » : un 0 n'est jamais commité, `changes` ne le voit pas.

**Pourquoi au commit : l'ordre des verrous.** La ligne du curseur est le **dernier**
verrou de toute transaction : la jauge, puis les billets (dans l'ordre de leur
identifiant, `SELECT … ORDER BY id FOR UPDATE` dans `saveCancellations`), puis le
curseur. Pris à l'écriture du billet, il se croisait avec la jauge (rendre un billet :
billet → curseur → jauge ; s'inscrire : jauge → curseur) : un interblocage, vu en e2e.
Au commit, toute écriture future est tenue sans discipline de l'application.
L'annulation d'une soirée, seule à toucher plusieurs séances, tient l'événement en
exclusif.

Le prix : une écriture de plus sur le billet, et un passage obligé par séance. Une
séance de mille inscriptions à la minute l'éprouvera (E7).

### 6.5 `door_presence` — le compteur

Une ligne par séance : `walk_ins`, `exits`, `ticket_entries`, mise à jour **dans la
transaction** du lot. Présents = `ticket_entries + walk_ins − exits`. Un compte négatif (sorties
envoyées avant les entrées d'une autre porte) s'affiche à zéro **et se signale**. Le compteur ne refuse rien (§ 2) : il est comparé au maximum du lieu, et le
dépassement est signalé.

## 7. Les routes

### 7.1 Back-office, sous `/folie-event/admin` (droit `folie_event_door`)

| Route                                 | Ce qu'elle fait                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `POST sessions/:id/door-accesses` (é) | crée un accès ; rend **une fois** le code d'ouverture (à afficher en QR)     |
| `GET sessions/:id/door-accesses`      | les accès de la séance, leur état (en attente, ouvert, expiré, coupé)        |
| `POST door-accesses/:id/revoke` (é)   | coupe un accès                                                               |
| `GET sessions/:id/door`               | le compteur : entrés, attendus, présents, maximum du lieu, passages signalés |

Le mur entre sociétés comme partout : une séance d'une autre société répond 404. On
n'ouvre un accès que pour une séance d'un événement **publié ou suspendu**, avant
`ends_at`.

### 7.2 La porte, sous `/folie-event/door` (`@Public()`, jeton d'appareil)

L'en-tête est **`x-folie-event-door-token`**, distinct de celui de l'inscription : un garde
propre, `DoorAccessGuard`, le vérifie (comparaison en temps constant du hachage) et
pose l'accès dans le contexte de la requête.

| Route                | Droit   | Ce qu'elle fait                                                                                                                                                 |
| -------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST open`          | aucun   | échange le code d'ouverture (**128 bits** au hasard) contre le jeton `<accessId>.<secret>` (256 bits) ; une seule fois ; limité par adresse comme l'inscription |
| `GET session`        | scanner | la séance, les tarifs, les billets (id, code, tarif, état, nom, première entrée), les clés publiques, le compteur, le curseur                                   |
| `GET changes?since=` | scanner | les billets et passages changés depuis le curseur                                                                                                               |
| `GET search?q=`      | scanner | la recherche par nom ou par code, en ligne                                                                                                                      |
| `POST passages`      | déposer | un lot de 500 passages au plus ; rend le classement de chacun et les changements depuis le curseur envoyé                                                       |

La séance finie, `POST passages` ne rend plus que les classements : déposer ne donne aucun nom à
lire. `session` rend aussi les portes (`doors`) et, par billet entré, la porte et l'heure **selon
elle** (`firstEntryAccessId`, `firstEntryDeviceAt`).

Les **tarifs** de `session` sont ceux que portent les billets, sous le nom copié à
l'émission : c'est ce que le téléphone affiche, et la billetterie ne lit pas le
programme pour ça. Un tarif sans billet n'y paraît pas.

🔴 **Le mur, sans `Principal`** : chaque requête de la porte filtre sur le
`legal_entity_id` et le `session_id` **lus sur l'accès**, jamais reçus du téléphone. Les
QR sont signés par une clé commune à toutes les sociétés : la signature ne prouve pas la
société. Un billet d'ailleurs sort `foreign`, et la réponse n'en dit rien.

Aucune réponse ne porte d'e-mail. `open` répond 404 à un code faux, déjà lu ou expiré,
sans dire lequel : on ne devine pas un code.

**Le passage d'un billet** se désigne par le **jeton du QR** (vérifié par le serveur
aussi) ou, pour une recherche par nom, par l'identifiant du billet. Les billets d'un lot
se verrouillent **dans l'ordre de leur identifiant**, comme la jauge.

## 8. Les faits et le journal

- Ouvrir et couper un accès s'écrit au journal (qui, quelle séance, quel libellé), sans
  le code ni le secret.
- Les passages **ne vont pas au journal** : le registre `door_passage` est le journal de
  la porte, et une soirée en produirait des milliers.
- Un fait `folie_event_ticket.entered` n'est pas émis en E3 : personne ne l'écoute.

## 9. Ce qui est personnel

Les noms partent sur le téléphone (§ 3, question 1). Le registre RGPD reçoit une entrée
« porte » : noms des porteurs, sur l'appareil, le temps du service. Les passages ne
portent aucun nom. Le registre (`documentation/legal/rgpd-registre.json`) étant indexé
par colonne de base, les noms sur l'appareil y sont dits avec `folie_event.ticket.attendee_name`.

## 10. Les tests

- **Domaine** : le classement de chaque cas du § 2 ; `valid → used` ; un billet entré ne
  s'annule pas ; l'accès : expiré, coupé, déjà ouvert, fenêtre de dépôt.
- **E2E** :
  - un code d'ouverture se lit une fois, deux lectures simultanées n'en ouvrent qu'une ;
  - un jeton coupé est refusé aussitôt ; un jeton d'une autre séance ne lit rien ;
  - le même lot envoyé deux fois ne compte qu'une entrée ;
  - deux portes envoient la même entrée : une `admitted`, une `duplicate` ;
  - rendre un billet pendant qu'il entre : l'un des deux seulement ;
  - annuler la soirée après une entrée : le billet entré reste `used` ;
  - après `scan_until`, `session` est refusé mais `passages` est accepté et marqué ;
  - après `deposit_until`, tout est refusé ;
  - aucune réponse de la porte ne contient d'e-mail ;
  - un QR valide d'une autre société sort `foreign`, et la réponse n'en dit rien ;
  - un identifiant de billet inconnu sort `unknown` sans faire échouer le lot ;
  - rendre un billet entré répond `TicketAlreadyUsedError` ;
  - un billet entré compte dans le plafond par adresse, le quota et le bilan ;
  - une annulation de soirée et un lot de passages croisés ne se bloquent pas ;
  - un changement fait pendant un lot long n'est jamais sauté par le curseur ;
  - le mur sur chaque route du back-office ; le rejeu de chaque création.
- Dates relatives.

## 11. Les sous-lots

| Lot   | Contenu                                                                                   | Dépend de                |
| ----- | ----------------------------------------------------------------------------------------- | ------------------------ |
| E3.0  | Le droit `folie_event_door`, déployé seul                                                 | rien                     |
| E3.1  | L'accès d'un appareil : table, ouverture, coupure, garde ; `DoorSessions`                 | E3.0                     |
| E3.2  | La séance chargée, les changements, la recherche ; `door_session_rev` et son déclencheur  | E3.1                     |
| E3.3a | Le code qui sait lire `used` : agrégat, mapper, les six lecteurs ; rien ne l'écrit encore | E3.2                     |
| E3.3b | La migration de `used` ; les passages, le compteur                                        | E3.3a, **déployé avant** |
| E3.4  | Le back-office : ouvrir un accès (QR), le couper, le compteur et les passages signalés    | E3.3b                    |

⚠️ À la fin d'E3, **personne ne peut encore scanner** : l'application de scan est FE4,
et la passerelle ne route pas encore Folie Event. E3 rend le serveur prêt.
