# Plan — le suivi commercial : ce qui a été fait, et ce qui ne l'a pas été

> Plan du 2026-11-14 (v3 : montées calculées à la lecture, lecture directe
> assumée dans growth ; v2), demandé par Hugo pour la cheffe des commerciaux.
> S1 à S5 bâtis le 2026-11-14 (non déployés) ; S6 et S7 en attente. La v1 a été contredite par `vitruve` (niveau « Ouverte »
> sans donnée, sites comptés comme des ouvertures, montées de niveau sans
> source, adresses multiples contraires au modèle). Touche une frontière
> d'accès et le registre RGPD du staff.

## 1. En simple

Une page, pour la cheffe des commerciaux, qui répond à deux questions :

1. **Qu'a fait l'équipe aujourd'hui ?** — le récap du jour, par commercial.
2. **Qu'est-ce qui n'a pas été fait ?** — les fiches ouvertes et laissées en
   plan.

Le cœur : **une fiche qui n'a que le nom et le SIRET n'est pas une acquisition,
c'est une ligne d'annuaire.** Chaque fiche ouverte par l'équipe reçoit un
**niveau de travail**, calculé sur ce qu'elle contient — jamais sur ce qu'on
déclare :

| Niveau            | Ce que la fiche contient                                                  |
| ----------------- | ------------------------------------------------------------------------- |
| **0 · Annuaire**  | nom et/ou SIRET, rien d'autre                                             |
| **1 · Contactée** | un interlocuteur réel ET au moins un **contact noté** (§ 3.2 ter)         |
| **2 · Qualifiée** | une adresse de facturation, et une adresse de livraison sauf retrait seul |
| **3 · Ouverte**   | le détenteur s'est connecté au moins une fois                             |
| **4 · Active**    | activée, avec au moins une commande                                       |

Trois signaux s'y ajoutent, qui ne sont pas des niveaux :

- **Relances sans réponse** : l'accès client a été envoyé **2 fois ou plus**
  et personne ne s'est encore connecté — le signe d'un e-mail renvoyé au lieu
  d'un appel. Un seul envoi suivi d'une connexion est normal.
- **Plusieurs adresses de livraison** (décidé par Hugo le 2026-11-14) : un
  lieu de plus est un **site**. Avertissement seulement, jamais un refus.
  Mesuré le même jour en production : aucune fiche n'a plus d'une adresse de
  livraison vivante — le signal ne gêne aucune fiche existante.
- **En retard** : au niveau Annuaire depuis plus de 7 jours, au niveau
  Contactée depuis plus de 14 (seuils à confirmer).

Décidé par Hugo le 2026-11-14 : **un seul tableau global**, une ligne par
fiche, filtrable par commercial — le commercial attribué à la fiche, ou « non
attribuée ». Pas de tableau par commercial à part.

```text
┌ Suivi commercial ─────────────────────────────────────── 14 nov. ┐
│ Commercial [Tous ▾]  Niveau [Tous ▾]  Signal [Tous ▾]  Canal [Tous ▾] │
│ 38 Annuaire · 8 Contactée · 4 Qualifiée · 2 Ouverte · 5 Active   │
│                                                                   │
│ Fiche          Réf.      Niveau     Âge  Suivie par     Signaux   │
│ Boulangerie X  C-4F2K1A  Annuaire   21 j Commerciale A  ● retard  │
│   manque : interlocuteur · adresses · consultée 0× en 21 j        │
│ Café Y         C-9QZ3LM  Contactée  12 j Commerciale A  ⚠ accès 3×│
│   manque : connexion du détenteur · adresses                      │
│ Bistro Z       C-2MX8QA  Qualifiée   3 j non attribuée  inscrit   │
│   manque : connexion du détenteur                                 │
│                                                                   │
│ Aujourd'hui (filtre appliqué) : 12 fiches ouvertes · 0 montée ·   │
│ 4 accès renvoyés · 3 fiches consultées                            │
└───────────────────────────────────────────────────────────────────┘
```

Le filtre **Canal** a deux valeurs : « commercial » (fiche ouverte par
l'équipe) et « auto-inscription » (le client s'est inscrit lui-même).

Les compteurs par niveau et le récap du jour suivent le filtre : choisir
« Commerciale A » donne ses chiffres, « Tous » ceux de l'équipe.

**Ce qui n'est pas compté comme une ouverture** : un **site** (sous-compte)
créé sous un principal — c'est de la structure, pas de l'acquisition ; il
n'entre pas dans la page. Toutes les fiches principales y sont, attribuées ou
non, ouvertes par l'équipe ou par auto-inscription : les filtres « non
attribuée » et « canal » les trient. Une fiche résiliée y reste, avec son
niveau. Le tableau va des plus récentes aux plus anciennes, et se limite à
1 000 fiches par filtre (au-delà, la page demande de filtrer).

## 1 bis. La grille (décidée par Hugo le 2026-11-15, lot S3b)

La v1 de la page parlait en niveaux (« Annuaire », « Ouverte »…) et en jargon
(« contact noté », « connexion du détenteur ») : illisible pour qui n'a pas le
code sous les yeux. Elle devient une **grille d'étapes**, une colonne par
étape, cochée ou dite en mots :

| Colonne         | Ce qu'elle dit                                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Établissement   | nom ; dessous « créée par un commercial / inscrite par le client · il y a N j »                                                                     |
| Commercial      | qui suit, ou « Personne »                                                                                                                           |
| Contact         | ✓ si un contact est noté (appel, e-mail, visite, visio, salon, autre) ou un rendez-vous honoré                                                      |
| Fiche remplie   | ✓, ou « N sur 4 » (identité légale, TVA si requise, téléphone, adresse de facturation), ou « nom seul » ; détail au survol                          |
| KBIS            | ✓ certifié, « à vérifier » si déposé, sinon —                                                                                                       |
| Paiement        | « À la commande », ou « Au compte · hebdo / 2×/mois / mensuel · prélèvement / virement » ; « demandé : au compte » si demandé, pas accordé          |
| Prêt à prélever | ✓ (RIB et mandat signé), « RIB manquant », « mandat à signer », « bloqué par la compta » ; « sans objet » hors prélèvement                          |
| Livraison       | ✓ adresse de livraison, « retrait » si retrait seul ou groupe sans livraison                                                                        |
| Client connecté | ✓, ou « accès envoyé N× »                                                                                                                           |
| Activé · cdes   | nombre de commandes une fois activé                                                                                                                 |
| Prochaine étape | une seule action, dans l'ordre : attribuer, contacter, compléter la fiche, RIB puis mandat, relancer la connexion, activer ; « Rien à faire » sinon |

Cartes en tête : « Sans aucun contact », « Au compte, pas prêts à
prélever », « Prêts, pas encore activés », « Clients qui commandent » — un
clic filtre. Le filtre « Niveau » devient « Prochaine étape ». Les niveaux
restent calculés côté serveur (le récap du jour en dépend) mais ne sont plus
montrés.

## 2. Ce qui existe (vérifié dans le code le 2026-11-14)

- **Canal d'ouverture** : `companies.declared_via` (`self` | `staff`, nullable),
  `prisma/schema/public/account.prisma:159`. **Pas d'auteur** ni de commercial
  attitré sur `Company`.
- **Le fait `company.declared`** est écrit dans `growth.activity_events` par un
  abonné hors requête (`on-company-declared.handler.ts:27`, `void
this.work.track`), l'acteur lu dans le contexte de la requête
  (`prisma-activity-recorder.ts:100`). Il sert aux ouvertures `self`,
  `staff` **et aux sites** (`create-sub-account.handler.ts:82` déclare en
  `staff`). Une trace d'audit, pas une donnée de pilotage.
- **Les chemins qui créent une société** : `create-company-by-staff`,
  `create-sub-account` (un site), `create-company` (client),
  `declare-my-establishment` (client, contact repris de son profil), et le
  semis de démonstration (`src/dev/seeding/client.seed.ts`).
- **Connexion du détenteur** : `User.firstLoginAt` (`account.prisma:458`).
- **Envois de l'accès client** : le modèle `customer.access-opened`
  (`grant-account-access.service.ts`), rattaché aux sujets `account` et
  `company` ; le bloc `mail` les sert **par lot** par son canal
  `MailSubjectDeliveries.forSubjects` (`mail/channels/deliveries/`).
- **Adresses** : `public.addresses`, `kind` `billing` | `delivery`,
  `archived_at` ; plusieurs adresses de livraison sont admises par le modèle
  (`DeliveryAddressBook`, un seul défaut).
- **Avertissements** (`company-warnings.ts`) : activation bloquée, attente
  ≥ 14 j, mandat absent, KBIS à vérifier.
- **Journal** : `GET /admin/activity` filtre par auteur et période, réservé à
  l'admin ; index `(type, occurred_at)` et `(actor_id)` sur
  `growth.activity_events` (`growth.prisma:71,76`).
- **RGPD** : la porte `lint:rgpd-staff` reconnaît `_by`, `_by_name`,
  `_staff_id` (`dev-toolbox/gates/rgpd-staff.mjs:72-80`) ; elle ne voit pas les
  colonnes d'acteur du journal (`actor_id`, `actor_name`, `actor_role`).

## 3. Technique

### 3.1 Qui a ouvert, qui suit (migration additive)

- Identifiants de staff en `String` sans clé étrangère, comme ailleurs dans
  le dépôt (`account-bank-export.prisma`).
- `companies.declared_by_staff_id` (nullable) et `declared_by_name` (figé),
  posés **dans la transaction** de `create-company-by-staff` depuis l'acteur
  de la commande. Un site (`create-sub-account`) porte aussi son auteur, mais
  la page le range à part (`parent_company_id` non nul).
- `companies.followed_by_staff_id` (nullable) : le commercial qui suit. Vaut
  l'auteur à l'ouverture par l'équipe ; vide pour une inscription client tant
  que la cheffe ne l'attribue pas. Index `(followed_by_staff_id)`.
- **Réattribuer** est un geste : une méthode de l'agrégat
  (`Company.assignFollower(staffId)`), une commande scellée par la clé
  d'intention de l'écran (`@IntentKey`, `runSealed`), un fait
  `company.follower_changed`.
- **Reprise** des fiches existantes, une fois, par script relu : deux lectures
  séparées (`public.companies` sans `parent_company_id`, puis
  `growth.activity_events` de type `company.declared`, acteur `staff`),
  jointes en mémoire — jamais une jointure SQL entre schémas
  (`lint:cross-schema-join`). Le script compte d'abord combien de
  déclarations historiques ont un `actor_id` : s'il en manque beaucoup, on le
  dit avant d'écrire. Un acteur introuvable laisse la colonne vide (« auteur
  inconnu »), jamais une valeur inventée. Il imprime ce qu'il écrirait avant
  d'écrire.
- Semis de démonstration : `client.seed.ts` déclare ses sociétés par le chemin
  client (`declared_via = self`) ; elles n'ont donc ni auteur ni suiveur, ce
  qui est juste. Les sites semés passent par `CreateSubAccount` et reçoivent
  leur auteur.

### 3.2 Le niveau de travail (domaine pur), et ses traces

- **Le niveau est le plus haut dont la condition propre est tenue**, pas une
  marche : un client actif sans contact noté est « Active », et le contact
  noté manquant reste listé dans ce qui manque. Une société sans livraison
  (retrait seul, ou groupe sans livraison) n'a pas besoin d'adresse de
  livraison. Route du geste : `POST /admin/companies/:id/noted-contacts`
  (`…/contacts` est déjà le carnet des interlocuteurs).
- Un service `workLevelOf(input)` à côté de `company-warnings.ts`, même forme,
  testé cas par cas : il rend le niveau **et ce qui manque pour le suivant**.
  Les vides se testent comme vides (`contactEmail` n'est jamais `null`).
- **Les montées de niveau se calculent à la lecture**, jamais écrites : leurs
  dates existent déjà — `users.first_login_at` (Ouverte), `activated_at` et le
  fait `order.placed` (Active), le fait `company.step_reached`
  (`billing`/`delivery`, Qualifiée). Le passage à « Contactée » est daté par le premier contact
  noté (§ 3.2 ter). Un
  niveau peut redescendre (adresse archivée) : la page montre l'état, pas
  l'historique.
- **Avertissement `adresses_multiples`** ajouté à `company-warnings.ts`
  (adresses de livraison vivantes > 1), servi là où les autres le sont, et
  compté par le compteur du menu ; son texte nomme la sortie : « créer un site
  par adresse ».

### 3.2 ter Noter un contact (lot S2)

Décidé par Hugo le 2026-11-14 : **une fiche n'est « Contactée » que si un
contact a été noté.** Un nom et un numéro sans contact noté restent au niveau
Annuaire — c'est précisément le travail d'annuaire à rendre visible.

- **Le geste** « Noter un contact », sur la fiche : mode (téléphone, e-mail,
  visite, visio, salon, autre), date (aujourd'hui par défaut, jamais dans le
  futur), une note courte facultative ; l'auteur est l'acteur de la requête.
  Une commande scellée par la clé d'intention de l'écran.
- **Il devient un fait du journal**, `company.contacted` (mode, date, auteur) —
  pas de table neuve. Il entre dans l'historique de la fiche, il date la
  montée vers « Contactée », et le récap du jour le compte par mode.
- **Un rendez-vous honoré compte comme un contact**, sans double saisie :
  `growth.appointments` au statut `honored`, sujet `company`, canal
  `phone` → téléphone, `visio` → visio, `onsite` → visite, daté de son
  `start_at`. La page lit les deux sources.
- La note ne porte jamais de donnée personnelle du prospect au-delà de ce que
  la fiche porte déjà ; elle n'est pas servie hors de la fiche et de la page.

### 3.3 La page, et ce qu'elle coûte

- Une lecture `GET /admin/sales-oversight` (`QueryBus`), dans le bloc
  `lafoliecoffee/growth`. Son adaptateur Prisma lit **directement**
  `companies`, `addresses` (compte par lot), `users.first_login_at` et
  `orders` (`EXISTS` par lot), comme les lecteurs de growth le font déjà
  (`prisma-portfolio-metrics.reader.ts`, `prisma-company-namer.ts`) : growth
  et account sont dans le même bloc, et la porte de propriété raisonne par
  bloc. Les envois d'accès viennent de `MailSubjectDeliveries.forSubjects`
  (canal du bloc `mail`, déjà appelé par `company-opening-replay.ts`), sujet
  **`company` seul**, filtrés en mémoire sur le modèle
  `customer.access-opened` ; on compte les **demandes** (`requestedAt`). Les
  noms du staff (suiveur, auteur) se lisent dans l'annuaire du bloc `staff`
  (« autorisation » dans la matrice) ; un suiveur archivé s'affiche « ancien
  membre » et sort du filtre.
- **Le jour** du récap est le jour civil de Paris, calculé depuis
  `Clock.now()` par l'aide existante (`growth/domain/growth-stats.ts`),
  jamais un jour UTC.
- **Coût** (base facturée à l'opération) : une page = une liste paginée des
  fiches suivies (50), un `EXISTS` commande et un compte d'adresses **par
  lot** sur ces 50 ids, un appel `forSubjects` pour ces 50 ids, et une
  agrégation du journal du jour sur l'index `(type, occurred_at)`. Aucun
  appel par ligne. Les comptes par niveau du tableau se calculent sur les
  fiches suivies (quelques centaines), une requête par tableau.
- **Mur des données** : la réponse ne porte aucun e-mail ni téléphone de
  prospect — seulement « présent / absent » ; aucun journal n'écrit une
  adresse (`lint:log-no-email`).
- Une **ressource neuve** `b2b_sales_oversight` (lecture) : valeur de l'enum
  `StaffResource` (`staff.prisma`, migration `ALTER TYPE … ADD VALUE` à part),
  `packages/contracts/backoffice/src/staff-access.ts` et son test, l'écran des rôles ;
  `packages/` bouge, donc la suite racine. La migration ajoute
  la ressource, jamais le droit (`lint:no-role-grants-in-migrations`) : la
  cheffe le reçoit à l'écran des rôles.
- Front : `apps/lfd-backoffice-frontend/src/app/commercial/suivi/`, fold-ng
  d'abord, chaque ligne mène à la fiche.

### 3.4 RGPD et droit du travail — ce suivi porte sur des salariés

- **Registre** : les colonnes neuves, et les colonnes d'acteur de
  `growth.activity_events`, avec la finalité « suivi de l'acquisition
  commerciale » et une durée de conservation (question 4). **La porte apprend
  la table** (`ALL_PERSONAL_TABLES` de `rgpd-staff.mjs`) : sans quoi
  l'inscription resterait de la prose.
- **Accès** : la ressource `b2b_sales_oversight`, donnée à la cheffe et à
  l'admin seulement.
- **Information de l'équipe, avant la mise en service** : un écrit remis à
  chaque commercial (ce que la page montre, à qui, combien de temps), par
  Hugo. S'il existe un CSE, il est consulté avant, la page pouvant servir à
  évaluer le travail. Le plan ne met rien en service avant ce geste.

### 3.5 Les inscriptions spontanées (lot S5)

Une fiche inscrite par le client (`declared_via = self`) a son bloc sur la
page : niveau, ancienneté, et en tête **celles qu'aucun commercial ne suit**.
Un signal quand une inscription reste sans suiveur plus de 2 jours ouvrés
(seuil à confirmer) : un prospect venu de lui-même et que personne ne rappelle
est le manque le plus cher. L'attribution est le geste de S5
(`Company.assignFollower`).

Bâti (S5) : `PUT /admin/companies/:id/follower` `{ followerStaffId | null }`,
sous `b2b_sales_oversight` en écriture, clé d'intention de l'écran. Un site
est refusé (409), une personne inconnue (404) ou suspendue (409) aussi ; un
suiveur inchangé n'écrit rien. Le fait `company.follower_changed` cite
l'ancien et le nouveau suiveur sous leur nom du moment. La page propose à
l'attribution les personnes non suspendues qui tiennent `b2b_growth:write`
(`assignable`). Le signal `unassigned_signup` : inscription du client, sans
suiveur, plus de 2 jours ouvrés (lundi–vendredi, jours fériés non retirés,
calendrier de Paris) depuis sa création.

### 3.6 Les consultations de fiche (lot S6)

**Ce qui est compté** : combien de fois une personne de l'équipe a ouvert une
fiche, **par fiche, par personne et par jour** — une ligne mise à jour
(`growth.company_sheet_views` : société, staff, jour, nombre), jamais une
ligne par clic ni une chronologie à la minute. C'est ce qui reste
proportionné, et ce qui coûte une écriture par fiche et par jour au plus.

**Qui n'est pas compté** (demandé par Hugo le 2026-11-14) :

- **le superadmin** (la fiche de secours, rôle résolu `superadmin`) : ses
  ouvertures ne sont **pas enregistrées du tout** — rien n'est gardé qui ne
  sert pas ;
- **les personnes qui pilotent** (celles qui ont `b2b_sales_oversight`) : leurs
  ouvertures sont enregistrées à part et montrées sous « pilotage », jamais
  mêlées au travail des commerciaux — la cheffe qui relit une fiche ne la
  « travaille » pas.

**Ce que la page en tire** : « ouverte 0 fois depuis 21 jours » à côté d'une
fiche au niveau Annuaire ; dans le récap du jour, le nombre de fiches
consultées par commercial.

**Condition, avant toute écriture** : l'équipe est informée par écrit que les
consultations sont comptées (une trace prise à son insu ne pourrait pas servir
à évaluer son travail, Code du travail, art. L1222-4), le CSE consulté s'il
existe, la table inscrite au registre RGPD avec la même durée que le reste du
suivi. Le lot S6 ne se met pas en service avant.

### 3.7 Le récap du jour (lot S4)

Le jour est le jour civil de Paris (de minuit à minuit, heures d'été et
d'hiver comprises). La ligne « Aujourd'hui » suit les filtres :

- **fiches ouvertes** : avec un commercial choisi, celles dont il est
  l'auteur ; avec « Tous », toutes les fiches principales créées dans la
  journée, auto-inscriptions comprises (le filtre canal les trie) ; avec
  « non attribuée », celles qui n'ont pas de suiveur ;
- **contacts par mode** : les contacts notés dont la date est aujourd'hui,
  sous qui les a notés ; les rendez-vous honorés du jour, sous le suiveur de
  la fiche (un rendez-vous n'a pas d'auteur) ;
- **montées** : une par fiche, au niveau le plus haut atteint aujourd'hui et
  encore tenu ; « Active » est daté par la plus tardive de l'activation et de
  la première commande ;
- **accès renvoyés** : les demandes du jour de l'e-mail d'accès client.

## 4. Lots

1. **S1** — colonnes d'auteur et de suivi, posées à l'ouverture ; registre et
   porte RGPD ; script de reprise (relu, lancé à part).
2. **S2** — niveau de travail (domaine pur, montées calculées à la lecture),
   le geste « Noter un contact » et les rendez-vous honorés comptés,
   et l'avertissement `adresses_multiples` (surface des avertissements, à part).
3. **S3** — la ressource, la route, la page (tableau, manquements, envois
   d'accès).
4. **S4** — le récap du jour.
5. **S5** — réattribuer, et le bloc des inscriptions spontanées (§ 3.5).
6. **S6** — les consultations de fiche (§ 3.6), après l'information de
   l'équipe.
7. **S7** — ⏸ **en attente.** Décidé par Hugo le 2026-11-14 : pour l'instant,
   on garde tout, sans anonymisation ni purge (registre :
   `aucune-limite-decidee`, compté comme dette par `lint:rgpd-staff`). Piste
   le jour où une durée est fixée : l'auteur et le suiveur vivent avec la
   fiche ; l'auteur des faits du journal est anonymisé, sans effacer le fait.

## 5. Questions pour Hugo

> **Le 2026-11-14, Hugo : « commence ».** Les questions ouvertes sont tranchées
> par les valeurs proposées, à revoir sur la production : seuils 7 j / 14 j /
> 2 envois / 2 jours ouvrés ; « Contactée » = nom et (e-mail ou téléphone) ;
> le commercial attitré est créé ; conservation en attente ; la page est vue par
> la cheffe et l'admin. S6 (consultations) attend l'information écrite de
> l'équipe.

1. **Les seuils** : 7 jours au niveau Annuaire, 14 au niveau Contactée, 2
   envois d'accès sans connexion — à confirmer.
2. ~~**« Contactée »**~~ : tranché — un contact noté est exigé (§ 3.2 ter).
3. **Le commercial attitré** : on le crée (S1, S5), ou la page se contente de
   l'auteur ?
4. **La durée de conservation** des traces d'activité du staff : 12 mois
   proposé.
5. **Qui voit** : la cheffe et l'admin seulement, ou chaque commercial voit-il
   aussi sa propre ligne ?
6. ~~**Un CSE existe-t-il** ?~~ Répondu par Hugo le 2026-11-14 : pas encore,
   l'activité n'a pas commencé. Le CSE n'existe qu'à partir de 11 salariés
   pendant 12 mois ; quand il existera (et au-delà de 50, où il est consulté
   sur les outils de suivi de l'activité), la page lui sera présentée. En
   attendant, l'information écrite de chaque commercial reste obligatoire
   avant la mise en service.
7. **Inscription sans suiveur** : 2 jours ouvrés avant le signal ? (Il change l'ordre de la mise en service.)
