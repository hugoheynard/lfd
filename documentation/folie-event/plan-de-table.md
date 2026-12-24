# Folie Event — le plan de table et les allergies

> 🟨 **T0 à T6 sont bâtis** (2026-12-23) sur `feat/folie-event-seating` ; rien n'est
> déployé. Essayés ensemble en local sous Chromium, vrais écrans et vraie API : dessiner,
> placer, réunir, allergies, liens, code, report. Ni Safari, ni tablette, ni téléphone
> réels. L'application de scan affiche la table et la place, même hors réseau, dès que le
> téléphone a lu le plan ([`plan-scan.md`](plan-scan.md)). 🔴 Aucune allergie réelle avant
> l'avis d'un juriste sur le texte d'accord et les durées. Demande de Hugo : placer les
> clients à table par glisser-déposer, donner un code à partager entre amis,
> verrouiller un groupe, recueillir les allergies quand on sert à manger. Cette
> doc avance les « tables » du lot E9 ([`concept.md`](concept.md), § 13). Les
> choix qui attendent Hugo sont au § 7. Contredit par `vitruve` le même jour, ses dix
> points sont intégrés.

🔴 **Le plan de table est un système à part** (décidé par Hugo le 2026-12-22) : il
servira ailleurs. Il a son module côté serveur et son paquet d'écrans ; Folie Event
n'en est que le premier utilisateur (§ 9).

# Partie 1 — En simple

⚠️ **Tant que le site public n'existe pas, l'équipe saisit tout** : qui vient, qui
veut être avec qui, les allergies. Le code et les liens personnels arrivent aux lots
T4 et T5.

## 1. L'idée

```mermaid
flowchart LR
  A["L'équipe dessine la salle<br/>et ses tables"] --> D["Elle glisse les clients<br/>sur les places"]
  B["Le client achète<br/>et reçoit un code"] --> C["Ses amis entrent le code<br/>depuis leur billet"]
  C --> D
  B --> E["Chaque convive déclare<br/>ses allergies"]
  D --> F["La fiche de service<br/>table par table"]
  E --> F
```

## 2. Les mots

| Français    | Code          | Ce que c'est                                                                                                    |
| ----------- | ------------- | --------------------------------------------------------------------------------------------------------------- |
| salle       | `room`        | à l'écran « espace » : un rectangle à la bonne taille, rattaché à un lieu ; réutilisable d'une soirée à l'autre |
| table       | `diningTable` | un numéro, une forme, un nombre de places                                                                       |
| place       | `tableSeat`   | une chaise numérotée autour d'une table                                                                         |
| réservation | `booking`     | les billets d'une même commande, inscription ou offre, pour une séance                                          |
| acheteur    | `buyer`       | qui a payé ou s'est inscrit ; il reste sur la commande                                                          |
| attribution | `attendee`    | **facultative** : qui vient avec ce billet, un nom et au besoin un e-mail                                       |
| convive     | —             | la personne assise : un billet, attribué ou non                                                                 |
| tablée      | `party`       | les réservations qui veulent être ensemble                                                                      |

`seat` tout court reste la place de la **jauge**, dans la billetterie : les deux
ne se mélangent pas.

## 3. Ce que fait l'équipe

1. **Dessiner la salle.** Largeur et longueur, puis des tables rondes ou
   rectangulaires, avec leur nombre de places. La salle s'enregistre sur le lieu.
2. **L'appliquer à une soirée.** La soirée en prend une **copie** : bouger une
   table pour samedi ne change pas la salle des autres soirs.
3. **Choisir les tarifs à table.** « Dîner » se place, « Entrée seule » non.
4. **Placer.** À gauche, les réservations à placer ; à droite, la salle. On glisse
   une réservation sur une table : ses convives prennent des places voisines. On
   peut aussi déplacer un seul convive, d'une chaise à l'autre.
5. **Verrouiller une tablée.** Deux réservations ou plus deviennent un bloc : on
   en attrape une, tout suit. Déverrouiller rend chacune libre.

**Ce que l'écran répond :**

| Cas                                                   | Réponse                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| La table n'a pas assez de places                      | refus, rien ne bouge : « Il manque 2 places à la table 7 »                    |
| Assez de places, mais pas côte à côte                 | placé, avec un avertissement                                                  |
| La tablée est plus grande que toutes les tables       | on la répartit sur plusieurs tables, puis on verrouille l'ensemble            |
| On déplace une tablée verrouillée de plusieurs tables | l'écran demande autant de tables qu'il en faut ; tout bouge à la fin, ou rien |
| Un billet est annulé ou remboursé                     | sa place se libère, le reste de la tablée ne bouge pas                        |
| On réduit une table occupée                           | refus, avec les noms à déplacer d'abord                                       |
| Moins de places à table que de billets « à table »    | avertissement permanent, avec l'écart                                         |

Chaque glisser-déposer a son équivalent au clavier : « Placer à… » ouvre la liste
des tables et leurs places libres.

## 4. Le code à partager

- Depuis ses billets, le client touche **« Inviter des amis »** et reçoit un code
  court, avec un lien à envoyer.
- L'ami achète **son** billet, puis entre le code. Un lien partagé le remplit tout
  seul après l'achat.
- Les deux réservations forment alors une **tablée**. Un troisième ami peut entrer
  le code de l'un ou de l'autre : il rejoint la même.
- **Le code exprime un souhait, il ne garantit pas la place.** L'écran le dit au
  client : l'équipe décide.
- Il ne donne **rien d'autre** : ni nom, ni billet, ni réduction. L'ami lit
  seulement « Vous avez rejoint une tablée de 6 ».
- Une demande qui arrive quand la tablée est déjà placée ne déplace personne :
  l'équipe voit « 2 personnes veulent rejoindre la table 4 », et accepte ou refuse.
- L'équipe forme aussi une tablée à la main, pour une demande par téléphone, et
  en détache quelqu'un.
- Après la **date limite** de la soirée, le client ne change plus rien seul.

## 5. Les convives et leurs allergies

**L'acheteur et la personne qui vient sont deux choses** (demandé par Hugo le
2026-12-22). Aujourd'hui, quatre places achetées par M. Dupont font quatre billets
« Dupont ». Demain, chaque billet peut porter en plus **une attribution** :

- Elle est **facultative**. Sans elle, le billet est valable et s'affiche
  « invité de Dupont ».
- Elle vaut pour **toutes les soirées**, pas seulement à table.
- L'acheteur la remplit, ou envoie à chacun **son lien** : l'ami y met son nom et
  ses allergies, sans voir le reste de la commande.
- Elle ne change ni le QR code, ni la facture, ni le droit d'être remboursé, qui
  reste à l'acheteur. **Ce n'est pas une cession** (E6), qui tue le billet et en
  émet un neuf.
- On peut déclarer une allergie sur un billet non attribué. **Attribuer le billet à
  quelqu'un d'autre efface l'allergie** : elle était celle d'une autre personne.
  Corriger une faute dans le nom est un autre geste, qui la garde.
- L'acheteur voit **qui a répondu**, jamais ce que l'ami a répondu.

**Trois réponses, jamais confondues :**

| Réponse            | Ce que voit la cuisine                 |
| ------------------ | -------------------------------------- |
| pas encore répondu | **« Sans réponse »**, à relancer       |
| aucune allergie    | « Aucune »                             |
| une ou plusieurs   | la liste, et une précision facultative |

Une absence de réponse ne s'affiche **jamais** comme « aucune allergie ».

**La liste proposée** est celle du référentiel : les 14 catégories réglementaires,
puis les autres (sarrasin, maïs, coco), car un convive peut y être allergique même si
la loi n'oblige pas à les afficher. On coche une famille entière, « fruits à coque »,
ou un seul élément, « noisettes ».

**La fiche de service** donne, table par table : la place, le nom, les allergies, la
célébration, puis les totaux et les « sans réponse ». Elle porte l'heure de son
impression, et l'écran signale tout changement survenu depuis.

🔴 **Une allergie est une donnée de santé.** On demande un accord explicite, on ne
la montre qu'à ceux qui en ont besoin, et on l'efface après la soirée (§ 11).

### Une célébration

Demandé par Hugo le 2026-12-22. Une réservation peut signaler **un anniversaire, un
mariage ou une autre occasion**, avec une **note de détail** (« 40 ans, gâteau
apporté, bougies au dessert »).

- Le client la remplit après l'achat, ou l'équipe pour lui. Elle est facultative.
- On peut dire **qui** est fêté, en choisissant un des billets de la réservation.
- Elle se voit sur le plan de table et sur la fiche de service, avec sa table.
- **« C'est une surprise »** : la fiche le dit en toutes lettres, et rien n'apparaît
  sur le lien personnel des convives, ni sur leur tablée, ni dans un e-mail.
- **C'est une information, pas une commande** : un gâteau à fournir se convient avec
  l'équipe. L'écran le dit au client.

## 6. Les allergènes : un bloc à part, partagé

**Décidé par Hugo le 2026-12-22 : la liste des allergènes sort du référentiel.** Elle
a deux usages, les fiches produit et les convives : elle n'appartient plus au
catalogue.

| Ce qui part dans le bloc `allergens`                   | Ce qui reste au référentiel (PIM)                              |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| la liste : catégories, allergènes, libellés, archivage | ce que contient chaque produit et chaque ingrédient            |
| ses règles : une mention officielle ne se modifie pas  | la matrice des allergènes, les étiquettes, la propagation      |
| son écran de gestion                                   | la vérification d'une fiche, qui lit la liste chez `allergens` |

**Ce que contient un produit et ce que craint un convive restent chacun chez soi** :
seule la liste est commune, et chacun y renvoie par un code.

**En deux temps, parce que des étiquettes en vente en dépendent :**

1. **Le code d'abord.** Le bloc naît, il devient seul à lire et à écrire la liste, et le
   référentiel passe par son canal. Les tables ne bougent pas : aucune migration, et un
   retour arrière est un simple retour de code. **C'est assez pour `seating`.**
2. **Les tables ensuite**, dans leur propre schéma, sans presser. La clé étrangère qui
   relie les ingrédients à la liste est alors remplacée par un contrôle dans le code,
   en trois déploiements.

**Trois liens à traiter dans ce plan-là** (ouverts le 2026-12-22) : les deux tables
comptent dans la version du référentiel (`pim-versioned-tables.ts`), donc changer un
libellé doit continuer de la faire avancer ; leurs faits s'écrivent au journal du
référentiel (`pim-journal.ts`) et gardent leurs noms ; l'adresse `/pim/allergens` et le
droit `pim_catalog` sont déjà servis, et ne se retirent pas dans le même déploiement.

Ce chantier touche la production : il se fait sur `dev`, avec **son propre plan**, à
faire contredire par `vitruve` avant d'être bâti. Il précède le lot T3.

**Le vrai gain vient ensuite** : un menu composé de fiches du référentiel et des
convives déclarés avec les mêmes codes, et l'écran peut dire « l'entrée ne convient
pas à 3 personnes ». Hors de ce plan.

## 7. Ce que Hugo doit trancher

| #     | Question                                                                  | Proposition                                                                             |
| ----- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1     | Les allergènes : une porte, ou un bloc extrait ?                          | ✅ **un bloc extrait** (Hugo, 2026-12-22, § 6)                                          |
| 2     | On place à la **table**, ou à la **chaise** ?                             | à la chaise, remplie toute seule : c'est ce qui permet « à côté », et on peut l'ignorer |
| 3     | Le code suffit-il à être placé ensemble ?                                 | non : un souhait, l'équipe décide                                                       |
| 4     | Jusqu'à quand le client change-t-il ses réponses ?                        | 48 h avant, réglable par soirée ; ensuite, l'équipe le fait pour lui                    |
| 5     | Combien de temps garde-t-on les allergies ?                               | 30 jours après la soirée ; **à faire valider par un juriste**                           |
| 5 bis | Combien de temps garde-t-on le nom et l'e-mail des personnes attribuées ? | un an après la soirée ; **à faire valider avec le point 5**                             |
| 6     | Les régimes (végétarien, sans porc…) ?                                    | pas dans ce plan : certains révèlent une religion, donnée aussi protégée que la santé   |
| 7     | Quelle est la première soirée à table ?                                   | sa date décide si ce plan passe avant la revente (E6)                                   |

---

# Partie 2 — La technique

## 8. Ce qui existe (ouvert le 2026-12-22)

| Constat                                                                                                                             | Où                                                                                                                         | Conséquence                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `holder_name` / `holder_email` du billet sont ceux de l'acheteur, copiés de la commande                                             | `ticketing/purchase/domain/purchase-tickets.ts`                                                                            | l'attribution prend des colonnes neuves                             |
| `holder_email` sert à compter les places d'un acheteur et à retrouver ses billets                                                   | `ticketing/selection/infrastructure/prisma-address-seats.ts`, `ticketing/tickets/infrastructure/prisma-address-holders.ts` | 🔴 ne jamais y écrire l'attribué : la limite par acheteur sauterait |
| La porte affiche et cherche `holder_name`, sur une liste chargée hors réseau ; un billet n'y est renvoyé que si son **état** change | `ticketing/door/infrastructure/`, déclencheur `ticket_door_rev_changed`                                                    | étendre le déclencheur au nom attribué                              |
| L'export fiscal ne lit aucun nom de porteur                                                                                         | `ticketing/fiscal-export/infrastructure/fiscal-sales.sql.ts`                                                               | rien à y changer                                                    |
| Un billet meurt par cinq chemins : rendu, annulé par l'équipe, remboursé, soirée annulée, report                                    | `ticketing/tickets/domain/ticket.ts`                                                                                       | ne pas brancher la libération d'une chaise sur chacun (§ 10)        |
| Un report émet un billet **neuf**, qui désigne l'ancien (`reissued_from`)                                                           | idem, `rescheduleTo`                                                                                                       | le plan se recopie en suivant ce lien                               |
| Le jeton d'accès voyage dans un en-tête ; faux ou absent, il répond le même 404                                                     | `ticketing/tickets/http/public-tickets.controller.ts`                                                                      | même règle pour le lien d'un convive                                |
| La liste des inscrits se lit par **événement**, paginée                                                                             | `ticketing/guests/`                                                                                                        | il faut une lecture par **séance**, entière                         |
| `payment` sert déjà plusieurs applications par un sujet opaque                                                                      | `payment/channels/subjects/`                                                                                               | le même patron pour `seating`                                       |
| La matrice des blocs refuse un bloc qu'elle ne nomme pas                                                                            | `dev-toolbox/gates/context-boundaries.mjs`                                                                                 | y ajouter `seating`, ici et dans `CLAUDE.md` § 3                    |
| Le glisser-déposer Angular CDK est déjà employé                                                                                     | `livraison/rounds-board/`                                                                                                  | aucune dépendance neuve                                             |
| Le site public n'est pas commencé                                                                                                   | [`plan-front.md`](plan-front.md)                                                                                           | les écrans du client attendent ; l'équipe peut saisir à sa place    |

## 9. Un module à part, et un paquet d'écrans

L'attribution appartient à la **billetterie** : c'est une propriété du billet, utile
sans table. Tout le reste vit dans un bloc neuf, **`src/seating/`**, qui ne connaît ni
billet, ni soirée, ni société.

```mermaid
flowchart LR
  FE["folie-event"] -->|"implémente"| CH["seating<br/>channels/subjects"]
  X["une autre application"] -.->|"implémente"| CH
  S["seating<br/>salles, places, tablées,<br/>allergies, célébrations"] --> CH
  S -->|"liste et libellés"| AL["allergens<br/>channels/choices"]
  PIM["pim<br/>fiches produit"] -->|"mêmes codes"| AL
  UI["paquet seating-ui<br/>salle, glisser-déposer, fiche"] -->|"routes /seating"| S
```

| Pièce                        | Ce qu'elle porte                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `apps/lfd-api/src/seating/`  | le bloc : schéma Postgres `seating`, routes `/seating`, aucune clé étrangère qui entre ou sort               |
| `seating/channels/subjects/` | ce que le bloc **demande** à l'application : un canal, comme `payment/channels/subjects/`                    |
| `packages/seating-ui`        | les composants Angular : éditeur de salle, plan, liste à placer, fiche de service ; aucun mot de billetterie |
| contrats                     | les formes de `/seating`, dans les contrats du back-office                                                   |

**Ce que l'application fournit**, par sujet opaque `(subject_type, subject_id)` — pour
Folie Event, `folie_event_session` et l'identifiant de la séance :

- **le mur** : cette personne de l'équipe a-t-elle accès à ce sujet ? Le bloc ne sait
  pas ce qu'est une société ; sans réponse positive, c'est un 404 ;
- **les réservations vivantes** : leur référence, leur nom, et leurs convives. Un
  convive a une référence, un nom ou rien, et un **numéro de personne** qui avance
  quand quelqu'un d'autre prend sa place ;
- **les remplacements** : de quels sujets ce plan peut se reprendre, quel convive en
  remplace un autre après un report, et jusqu'à quand attendre cette reprise.

Folie Event répond avec ses billets. Une autre application répondrait avec ses
propres inscrits, sans que le bloc change.

**La matrice** (`CLAUDE.md` § 3) : `seating` n'importe que `staff`, `platform` et
`allergens/channels/` ; `folie-event` l'atteint par `seating/channels/` seulement ;
`seating → folie-event` est interdit. Le bloc
`allergens` n'importe que `staff` et `platform` ; il déclare et tient lui-même son canal,
que `pim` et `seating` lisent : `AllergenChoices.proposed()` (non archivés) et
`AllergenChoices.describe(keys)` (archivés compris : une réponse d'hier reste lisible).
**Folie Event n'importe donc pas le référentiel.**

Les routes publiques (code, lien d'un convive) restent à l'application : c'est elle qui
sait reconnaître son client. Elle appelle ensuite le bloc par
`seating/channels/guests/`, que le bloc déclare et tient lui-même. 🔴 **Ce canal ne
vérifie pas qui appelle** : le mur de l'équipe ne s'y applique pas, et l'application y
passe la référence tirée du jeton, jamais une valeur de la requête.

## 10. Le modèle

| Table (schéma `seating`) | Ce qu'elle porte                                                                                                          | Tenu par la base                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `room`                   | lieu, nom, dimensions en cm, tables du modèle (`jsonb`), version                                                          | dimensions positives                                                                                       |
| `seating_plan`           | une par séance : dimensions, tarifs à table, repas servi ou non, date limite                                              | clé = `session_id`                                                                                         |
| `dining_table`           | plan, numéro, forme, position, rotation, places, répartition, parties, places désactivées                                 | numéro unique par plan ; places ≥ 1                                                                        |
| `table_model`            | lieu, nom, forme, dimensions, places, répartition, version                                                                | dimensions positives ; s'archive, ne s'efface pas                                                          |
| `table_seat_assignment`  | séance, table, numéro de place, billet                                                                                    | **unique (table, place)** et **unique (billet)** : ni deux personnes sur une chaise, ni une sur deux       |
| `party`                  | séance, verrouillée ou non                                                                                                | —                                                                                                          |
| `party_booking`          | réservation (type, identifiant), séance, tablée                                                                           | une tablée au plus par réservation et séance                                                               |
| `booking_code`           | réservation, séance, **code** ; pas de ligne = jamais demandé                                                             | un code par réservation ; **code unique par séance**                                                       |
| `party_request`          | réservation, réservation visée, date, issue (`pending`, `accepted`, `declined`) et sa date ; qui a tranché est au journal | une demande en attente au plus par réservation et séance                                                   |
| `table_guest_allergies`  | billet, **`attendee_rev`**, réponse, choix (genre `category` ou `entry`, clé, libellé figé), précision, accord et sa date | réponse `none` ou `declared` ; `declared` a au moins un choix ou une précision ; sans ligne = sans réponse |
| `booking_celebration`    | réservation, séance, genre (`birthday`, `wedding`, `other`), note, billet fêté et son numéro de personne, surprise ou non | une par réservation et séance ; `other` demande une note ; note bornée                                     |

Dans ce tableau, « séance » se lit « sujet », et « billet » « convive » : des
références opaques, jamais des clés étrangères. **Chaque table porte le sujet**, et
chaque requête le met dans son `where`, après que l'application a accordé l'accès.

**Côté billetterie**, `folie_event.ticket` gagne `attendee_name` et `attendee_email`
(T0), `attendee_rev` (T3), le numéro de personne, et `guest_link_rev` (T4), le numéro du
lien de convive.

**L'agrégat est `SeatingPlan`**, par séance : tables, places, tablées. Méthodes :
`placeBooking`, `moveGuest`, `placeParty`, `lock`, `unlock`, `resizeTable`,
`removeTable`. Il refuse le manque de places et la table occupée qu'on réduit.
Une tablée verrouillée bouge **entière ou pas du tout** : un seul enregistrement.

**Deux personnes placent en même temps.** Chaque geste verrouille la ligne du plan
(`FOR UPDATE`), recharge, applique, enregistre. On envoie un geste (« cette tablée
à la table 7 »), jamais le plan entier : le second n'écrase pas le premier.

**Le journal du bloc ne porte aucun nom** : ni convive, ni salle, ni soirée. Il cache les
faits par société, que `seating` ne connaît pas ; un nom y serait lu par l'équipe des
autres sociétés.

**Libérer** une réservation emmène sa tablée verrouillée, comme la placer. **Réduire** une
table refuse seulement si quelqu'un est assis sur une place retirée.

**L'attribution** (billetterie). `attributeTo(person | null)`, refusée sur un billet
annulé ou entré. La porte reçoit le nom attribué à côté de celui de l'acheteur, et
cherche dans les deux. Au report, le billet neuf la garde, avec son `attendee_rev`.
« Corriger le nom » (`samePerson`) ne fait pas avancer ce numéro ; tout autre
changement, si, vers ou depuis « personne » compris. Deux attributions croisées ne
partagent jamais un numéro : la seconde est refusée.

La réponse d'allergie garde l'`attendee_rev`
qu'elle a lu : si celui du billet a avancé, elle ne s'affiche plus, et le balayage
l'efface. On ne compare jamais deux noms : deux « Marie » sont deux personnes.

**Le lien d'un convive.** Les jetons existants ne se révoquent pas
(`ticketing/keys/domain/access-tokens.ts`). Celui-ci signe en plus
`guest_link_rev` : en refaire un avance le numéro, et l'ancien meurt. Il n'affiche
**jamais** une réponse enregistrée, seulement « réponse reçue le 12 », avec
« remplacer » et « effacer ». L'acheteur qui refait le lien n'apprend donc rien.

**La célébration** est à `seating`, lisible avec `seating_plans`. Un billet
fêté qui meurt laisse la célébration, sans personne désignée. La note est un texte
libre sur une personne : elle s'efface avec les allergies, et l'écran demande de ne
pas y écrire d'allergie, que tous ceux qui placent pourraient alors lire.

**La chaise d'un billet mort.** La lecture ne montre que les affectations dont le
billet est dans les réservations vivantes, et chaque écriture commence par retirer les
autres. Aucun des cinq chemins d'annulation n'est modifié, et un sixième serait
couvert d'office.

**Un report.** L'équipe choisit « reprendre le plan » sur la nouvelle séance :
tables, tablées, codes, places et allergies suivent `reissuedFrom`. Les codes déjà
partagés restent valides ; les liens des convives, eux, sont à renvoyer. L'accord
vaut pour le même repas à une autre date : **à confirmer par le juriste**.

**Rejoindre une tablée.** Le code vit sur la réservation, pas sur la tablée :
fusionner deux tablées garde valides tous les codes déjà partagés. Il naît quand le
client le demande : aucun e-mail de la billetterie ne change, et les billets vendus
avant l'ouverture du plan sont couverts.

| L'une et l'autre tablées                 | Quand l'ami entre le code                                                       |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| aucune n'est placée ni verrouillée       | elles fusionnent tout de suite                                                  |
| l'une au moins est placée ou verrouillée | une demande attend, personne ne bouge                                           |
| l'équipe accepte                         | elles fusionnent ; chacun garde sa place, et le verrou s'étend si l'une l'avait |
| l'équipe refuse                          | rien ne change ; le client lit « l'équipe n'a pas pu vous réunir »              |

Détacher quelqu'un lui rend une tablée à lui, avec son code.

**Le verrou couvre plusieurs tables.** Il porte sur la tablée, pas sur la table. La
déplacer prend une liste de tables d'arrivée, dans une seule transaction.

### La bibliothèque, les numéros, les parties et les places désactivées

Code : `apps/lfd-api/src/seating/table-model/`, `plan/domain/services/{table-sections,adjacent-seats}.ts`
et `packages/seating-ui/src/model/table-sections.ts`.

- **La bibliothèque est au lieu**, comme les salles : c'est son mobilier, et le mur entre
  sociétés s'y tient déjà. Une table posée est une **copie** du modèle ; le corriger ne
  change ni salle, ni plan. Routes : `/seating/table-models`.
- **La quantité disponible** d'un modèle est facultative. Une table posée retient son
  modèle (`model_id`, sans clé étrangère) : l'écran dit « 3 sur 12 » et prévient au-delà,
  sans refuser, parce qu'on peut louer. Changer ses dimensions en fait un autre meuble. Le
  compte se fait plan par plan : deux soirées le même jour ne se voient pas.
- **Un numéro de table est un entier libre**, à partir de 1 : celui de la caisse, par
  exemple. Une table ajoutée ou dupliquée prend le numéro libre qui suit.
- **Les chaises** sont tout autour, ou face à face sur les deux grands côtés. L'écran dit
  la largeur de table par convive, au côté le plus serré, et prévient sous 60 cm.
- **Une grande table se découpe en 2 à 6 parties**, une par groupe. Elle garde un numéro ;
  « 410 B » désigne sa deuxième partie. Le serveur ne connaît que la liste des places de
  chaque partie : c'est l'écran qui coupe en travers, pour qu'on s'y fasse face. Un groupe
  s'assoit dans la partie visée, ou dans la plus petite où il tient ; dans une même partie,
  il n'est pas « dispersé ».
- **Une place désactivée** garde son numéro, ne reçoit personne et ne compte dans aucun
  total. On ne désactive pas une place occupée, et il en reste toujours une ouverte.

**Ce qui n'y est pas** : la fiche de service ne nomme pas la partie ; une table ne se
glisse pas encore depuis la bibliothèque, elle se pose d'un clic.

## 11. La sécurité et les données de santé

| Règle                          | Comment                                                                                                                                                                                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deux droits neufs              | `seating_plans` (placer) et `seating_allergies` (lire, saisir). La migration ajoute les valeurs, **elle ne les accorde à personne**                                                                                                                                                                             |
| Placer sans voir les allergies | sans le second droit, la réponse du serveur **ne contient pas** le champ, et l'écran dit « allergies : accès réservé », pour que personne ne croie qu'il n'y en a pas                                                                                                                                           |
| Consentement                   | case non cochée d'avance, texte versionné, date gardée ; le retirer efface la réponse                                                                                                                                                                                                                           |
| Saisie par l'équipe            | permise pour un client au téléphone ; l'écran demande de confirmer son accord                                                                                                                                                                                                                                   |
| Rien ne fuit ailleurs          | ni journal (« réponse modifiée », jamais laquelle), ni e-mail, ni billet, ni téléphone de porte, ni logs                                                                                                                                                                                                        |
| La fiche de service imprimée   | seule sortie permise ; demande `seating_allergies`, et porte « données de santé, à détruire après le service »                                                                                                                                                                                                  |
| Effacement                     | une route de balayage, sur le modèle des balayages du bloc, vide choix, précision et note de célébration à l'échéance, et **tout de suite** pour un billet mort ou réattribué. Livrée au même lot que la saisie (T3), avec une alerte si elle ne passe plus. Exception nommée à « pas de suppression physique » |
| Sauvegardes                    | elles gardent la donnée jusqu'à leur propre expiration : durée **à relever** avant d'écrire la promesse faite au client                                                                                                                                                                                         |
| Registre                       | la porte `rgpd-staff` ne verrait pas ces colonnes : inscrire les tables d'allergies et de célébration dans `ALL_PERSONAL_TABLES`, et y viser `attendee_name` et `attendee_email`. Vérifier s'il faut une analyse d'impact                                                                                       |
| Le code de tablée              | 8 caractères, essais limités par adresse IP ; exige déjà un billet de la même séance ; inconnu ou d'une autre soirée : même réponse                                                                                                                                                                             |
| Le lien d'un convive           | un jeton propre à **un** billet, dans un en-tête ; n'ouvre ni le QR code, ni l'annulation, ni la commande                                                                                                                                                                                                       |

⚠️ À la cession (E6), le
billet neuf naît **sans** les allergies de l'ancien porteur.

## 11 bis. Le service, tel qu'il est bâti côté serveur

Code : `apps/lfd-api/src/seating/service/`. Contrats :
`packages/contracts/backoffice/src/seating/service.ts`.

| Route (sous `/seating`)                            | Droit                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| `GET plans/:type/:id/service-sheet`                | `seating_plans:read` ; les allergies avec `seating_allergies:read` |
| `GET plans/:type/:id/allergy-options`              | `seating_allergies:read`                                           |
| `PUT`, `DELETE …/guests/:guestRef/allergies`       | `seating_allergies:write`                                          |
| `PUT`, `DELETE …/bookings/:bookingRef/celebration` | `seating_plans:write`                                              |
| `POST admin/sweep`                                 | la machine (`RecomputeGuard`), toutes les cinq minutes             |

**Ce qui se précise par rapport au plan :**

- **Le journal ne dit pas de quel convive.** Le fait porte sur le plan : dire de qui on
  a enregistré les allergies, c'est déjà parler de sa santé.
- **La fiche de service est hors de l'annuaire de l'agent** (`@HealthDataRead`) : une
  lecture de l'agent sort chez un tiers, et l'accord du convive ne le couvre pas. C'est
  la seule raison d'écarter une lecture de l'équipe.
- **Sentry ne reçoit ni le corps d'une requête, ni les variables de la pile, ni les
  paramètres SQL** (`sentry-options.ts`) : il les joint par défaut à une erreur.
- **L'empreinte de la fiche** se calcule sur ce que la personne reçoit. Sans le droit,
  elle ne bouge pas quand une allergie change.
- **Une célébration paraît une fois** : à la table du fêté, sinon à la première table où
  sa réservation est assise.
- **Le fêté remplacé n'est plus désigné** : la célébration garde son numéro de personne.
- **« Précision écrite, à lire »**, dernière ligne des totaux, compte les convives qui
  ont écrit une précision : un texte libre n'entre dans aucun libellé.
- **Un report garde ses réponses** jusqu'à ce que le plan se reprenne, au plus tard
  30 jours après la nouvelle date (§ 11 ter).
- **Effacer une réponse n'est jamais refusé** : ni un billet annulé, ni une soirée sans
  repas ne retiennent une donnée de santé.
- **Un convive vivant dont le tarif ne s'assoit plus garde sa réponse** jusqu'à
  l'échéance ; elle ne se montre plus.
- **Ne pas savoir n'efface jamais.** Une lecture en panne, ou un type de sujet
  qu'aucune application ne sert, laisse les données en place. Les autres sujets
  passent, puis le balayage répond 500 : l'erreur part à Sentry et dans les logs du
  Worker. **Un cron qui ne passerait plus du tout n'alerte personne.**

- **Nommer un billet efface la réponse déjà donnée** : rien ne dit que c'est la même
  personne. La fiche repasse à « Sans réponse », jamais à l'allergie d'un autre. L'équipe
  est prévenue en la saisissant, l'acheteur en donnant le nom.
- 🔴 **« Aucune allergie » ne s'affiche en total que si tout le monde a répondu.**

**Ce qui reste ouvert :**

- 🔴 **Un homonyme sans adresse e-mail ne se distingue pas.** Réattribuer un billet de
  « Marie », sans e-mail, à une autre « Marie », sans e-mail, est lu comme le même geste
  refait : rien ne change, et la réponse reste. Il faut retirer l'attribution, puis
  attribuer de nouveau.
- **Le texte d'accord et les 30 jours** sont marqués « à valider par un juriste »
  (`service/domain/consent.ts`, `retention.ts`). Aucune allergie réelle avant.

## 11 ter. Le public et la reprise, tels qu'ils sont bâtis côté serveur

Code : `apps/lfd-api/src/seating/{joining,guests,carry}/` et
`apps/lfd-api/src/folie-event/ticketing/seating/`. Contrats :
`packages/folie-event-contracts/src/table.ts`.

| Route (sous `/folie-event`)                      | Qui                                       | Ce qu'elle fait                                        |
| ------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------ |
| `GET public/tickets/table`                       | l'acheteur (`x-folie-event-access-token`) | sa table ; 404 sans plan ouvert                        |
| `POST public/tickets/table/code`                 | l'acheteur                                | son code, toujours le même                             |
| `POST public/tickets/table/join`                 | l'acheteur                                | entrer un code ; 5 essais par minute et par adresse IP |
| `PUT`, `DELETE public/tickets/table/celebration` | l'acheteur                                | ce qu'il fête                                          |
| `PUT public/tickets/:ticketId/attendee`          | l'acheteur                                | dire qui vient, à table ou non                         |
| `POST public/tickets/:ticketId/guest-link`       | l'acheteur                                | le lien du convive ; le précédent meurt                |
| `GET public/guest`                               | le convive (`x-folie-event-guest-token`)  | sa page                                                |
| `PUT public/guest/name`                          | le convive                                | son nom ; sa réponse reste                             |
| `PUT`, `DELETE public/guest/allergies`           | le convive                                | sa réponse                                             |
| `GET door/tables`                                | le téléphone de porte                     | par billet, une table et une place                     |

| Route (sous `/seating`)            | Droit                 | Ce qu'elle fait                                    |
| ---------------------------------- | --------------------- | -------------------------------------------------- |
| `PUT plans/:type/:id/requests/:id` | `seating_plans:write` | accepter ou refuser une demande                    |
| `POST plans/:type/:id/carry`       | `seating_plans:write` | ouvrir le plan en reprenant celui d'une autre date |

- 🔴 **Les allergies en ligne sont fermées** : `PUBLIC_ANSWERS_OPEN`
  (`seating/guests/domain/public-answers.ts`) vaut `false`, à ouvrir après l'avis d'un
  juriste. Fermé, la liste n'est pas servie et une réponse est refusée ; effacer marche.
- **Le jeton du convive** signe le billet et `guest_link_rev`, sous une clé dérivée : un
  lien d'accès ne s'ouvre pas comme un lien de convive, ni l'inverse. Attribuer le billet
  à une autre personne avance aussi ce numéro.
- **La date limite** ferme toute écriture du public ; effacer sa réponse reste possible,
  même le billet annulé. Sans plan, dire qui vient ferme au début de la séance.
- **Une seule demande attend par réservation** : un autre code la fait changer de cible.
  Refusée, elle peut se refaire.
- **La reprise** ne propose que la séance dont celle-ci est le report, en remontant de
  report en report, et les autres dates du même rendez-vous qui ont un plan. D'une autre
  date, seuls les tables et les réglages suivent, et ses tarifs, qui ont d'autres
  identifiants, sont écartés : l'équipe redit lesquels s'assoient.
- 🔴 **Un report reprend son plan, il n'en ouvre pas un neuf** quand l'ancienne soirée en
  avait un : ses places, ses codes et ses réponses ne se reprennent qu'à l'ouverture. Le
  plan repris se change ensuite comme un autre.
- **Accepter une demande** verrouille la tablée réunie si l'une des deux l'était.
- **Une demande en attente ne suit pas un report** : l'ami entre de nouveau le code.
- 🔴 **Un billet donné n'est pas un remplaçant.** La reprise et l'effacement ne suivent un
  billet réémis que si l'ancien a pour motif `rescheduled` : ni place, ni réponse ne passe
  du donneur au receveur. Le receveur est une réservation à part, à son
  nom : l'équipe le replace, et il répond pour lui.
- **Une réponse ne suit que la même personne** : si le billet neuf a changé de main avant
  la reprise, elle n'est pas reprise, et l'ancienne s'efface.
- **Le journal** dit « un client », sans identifiant ; il ne cite ni code, ni nom, ni contenu.

**Ce qui reste ouvert :**

- 🔴 **Ouvrir un plan vide après un report rend l'ancien irrécupérable** : un plan ouvert
  ne se reprend plus. Les réponses de l'ancienne date attendent alors pour rien, jusqu'à
  30 jours après la nouvelle.
- **Une demande en attente ne suit pas un report** : l'ami rentre le code.
- **La note d'une célébration est dans la vue du plan**, que l'agent peut lire ; la fiche
  de service, elle, lui est fermée. À trancher.

## 12. Les écrans

| Écran                                                        | Où                            | Dépend du site public |
| ------------------------------------------------------------ | ----------------------------- | --------------------- |
| Salles et bibliothèque de tables d'un lieu, éditeur de salle | back-office, `lieux`          | non                   |
| Plan de table d'une séance                                   | back-office, `evenements/:id` | non                   |
| Fiche de service, imprimable                                 | back-office                   | non                   |
| « Votre table », sous les billets                            | site public, `/billets`       | **oui**               |
| Page d'un convive                                            | site public, `/convive`       | **oui**               |
| Invitation d'un ami                                          | site public, `/invitation`    | **oui**               |

### Les écrans du client, tels qu'ils sont bâtis

Code : `apps/folie-event-public-frontend/src/app/{tickets-page/table-section,guest-page,invitation-page,shared/table}/`.

- **« Votre table »** n'apparaît que si la soirée a un plan : un 404 n'affiche rien. Elle
  porte « Qui vient ? », « Inviter des amis », « Rejoindre des amis » et « On fête quelque
  chose ? ». La date limite passée, tout se lit et rien ne se change.
- **Le nom d'abord, le lien ensuite** : un billet sans nom ne propose pas de lien, parce que
  dire qui vient tue le lien déjà envoyé. Le même nom pour « une autre personne » est refusé
  à l'écran, qui demande une initiale : l'API y lirait la même personne (§ 11 bis).
- **Le code d'un ami** arrive par `/invitation#<code>`. La page l'explique et le garde le temps
  de l'onglet (`sessionStorage`) : il préremplit « Rejoindre des amis » dans ce même onglet, et
  n'est jamais envoyé sans un appui. Si les billets s'ouvrent dans un autre onglet, l'ami
  recopie le code du message.
- **La page du convive** montre la soirée, son nom et la date de sa réponse, jamais son contenu.
  Ni tablée, ni célébration, ni QR, ni commande. Quand rien ne se demande, seule une réponse
  déjà donnée s'y efface.
- **Une réponse sur les allergies** ne part d'aucun choix coché d'avance, ne se garde nulle part
  dans le navigateur, et le formulaire se vide après l'envoi et quand on quitte la page.
- **Éprouvé en local** par `trial:check`, contre une API d'essai où les allergies en ligne sont
  ouvertes ; ni contre la vraie API, ni sous WebKit.

**Ce que les contrats ne permettent pas encore :**

- 🔴 **« A répondu » ne s'affiche pas** : `FolieEventTableView` ne dit pas si les réponses en ligne
  sont ouvertes, et l'acheteur relancerait un ami qui ne peut pas répondre.
- **Corriger un nom efface l'e-mail déjà donné** si on ne le redonne pas : la vue ne le rend pas.
  L'écran le dit.
- **Rien ne dit qu'un lien est déjà parti** : l'écran prévient donc à chaque création.
- **Sans plan de table, « Qui vient ? » n'apparaît pas** : la vue des billets ne porte pas le nom
  attribué, alors que l'API accepte le geste pour toute soirée.

## 13. Les lots

| Lot   | Contenu                                                                                                                           | On peut alors…                                       |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| T0 ✅ | **L'attribution d'un billet** : colonnes, geste de l'équipe, recherche des inscrits, porte. Bâti le 2026-12-22                    | savoir qui vient, à toutes les soirées               |
| T1 ✅ | Bloc `seating`, son canal, ses droits ; paquet `seating-ui` ; salles, plan et tables                                              | dessiner une salle                                   |
| T2 ✅ | Glisser-déposer, tablées à la main, verrou sur une ou plusieurs tables                                                            | **placer une soirée**, demandes reçues par téléphone |
| T3 ✅ | Allergies (la liste vient du bloc `allergens`, § 6) et célébrations saisies par l'équipe, fiche de service, effacement (§ 11 bis) | **servir un dîner**                                  |
| T4 🟨 | Routes publiques : code et demandes, lien d'un convive, allergies                                                                 | brancher le site                                     |
| T5 🟨 | Écrans du site public (§ 12), bâtis et éprouvés en local ; « a répondu » attend le contrat                                        | laisser les clients faire seuls                      |
| T6 🟨 | Numéro de table au scan ; plan repris d'une date à l'autre d'un rendez-vous                                                       | accueillir plus vite                                 |

T4 et T6 sont bâtis côté serveur (§ 11 ter). T0 à T2 n'attendent ni le site, ni le juriste. **T3 ne recueille aucune allergie
réelle** avant les réponses 5 et 6 du § 7 et le texte d'accord validé.

**La suite** — salles décorées, plusieurs salles reliées, tout au glisser — a son plan :
[`plan-des-salles.md`](plan-des-salles.md).

## 14. Les tests

- **Domaine** : manque de places, places voisines autour d'une table ronde (la 1
  touche la dernière), tablée verrouillée indivisible, table occupée réduite,
  fusion de deux tablées dont les deux codes restent valides.
- **Attribution** : la limite de places par acheteur ne bouge pas ; un nom attribué
  après chargement arrive au téléphone de porte ; réattribuer efface
  l'allergie, même vers une personne du même nom ; corriger le nom la garde.
- **Célébration** : une surprise n'est rendue par aucune route publique d'un convive.
- **Lien et code** : un lien refait tue l'ancien et ne montre aucune réponse ; un code
  partagé avant un report marche après ; chaque ligne du tableau des fusions.
- **E2E** : deux placements simultanés sur la dernière chaise ; chacun des cinq
  chemins d'annulation libère la chaise ; le mur entre sociétés ; la réponse sans
  le droit `seating_allergies` ne contient pas le champ ; le lien d'un convive
  n'ouvre pas un autre billet ; l'effacement à l'échéance.
- **Écran** : placer et déplacer au clavier ; « sans réponse » n'est jamais rendu
  comme « aucune ».
