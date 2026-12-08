# Changer l'adresse du détenteur — plan (doc-first, 2026-12-07)

> ✅ **Bâti (2026-12-08)** — l'état de chaque lot est au § 5. Q1 à Q4 tranchées par Hugo le 2026-12-07,
> comme proposé (§ 4). Ordre de construction : L2 et L2b d'abord (ils règlent le
> CCAS), puis L1 (front, puis API), L3, L4, L5.

## 1. En deux mots

Une société a **un détenteur** : la personne dont l'adresse e-mail **ouvre**
l'espace pro. Cette adresse vit à deux endroits :

- sur la **fiche** (la carte « Détenteur du compte ») — du texte ;
- sur le **compte de connexion** (`users.email`, et chez Auth0) — la clé.

Aujourd'hui, corriger l'adresse sur la fiche ne change que le texte. La clé
reste sur l'ancienne adresse, et personne n'est prévenu. C'est ce qui est arrivé
au CCAS de Val d'Isère le 2026-12-07 : la fiche dit `cuisine@…`, la clé est sur
`dumont.c@…`, Christophe se connecte avec `cuisine@…` et arrive dans un compte
neuf, sans société.

**La règle que ce plan pose : l'adresse du détenteur sur la fiche EST son
adresse de connexion.** On ne la corrige plus comme du texte. Changer
l'adresse du détenteur, c'est donner la détention au compte de la nouvelle
adresse — le créer s'il n'existe pas.

```mermaid
flowchart TD
    A["Le staff saisit une nouvelle adresse pour le détenteur"] --> B{"Même adresse, à la casse près ?"}
    B -- oui --> G["Rien à faire"]
    B -- non --> C["L'ouverture d'accès existante, rôle owner, à la nouvelle adresse"]
    C --> D["Compte inconnu : identité neuve, lien d'accès"]
    C --> E["Compte invité ou sans identité : lien renvoyé à la boîte"]
    C --> F["Compte actif à l'adresse prouvée : rattaché, averti"]
    C --> H["Compte actif à l'adresse non prouvée : refus nommé"]
    D --> T["Dans une transaction : l'ancien détenteur passe gestionnaire, le nouveau devient détenteur, la fiche suit"]
    E --> T
    F --> T
```

## 2. Ce qui existe (ouvert et vérifié le 2026-12-07)

| Fait                                                                                                                                                                                   | Où                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Le détenteur vit **aplati** sur l'agrégat `Company` (`contactValue`), pas dans `company_contacts`.                                                                                     | `account/domain/entities/company.ts`, `attachHolder` l. 697, `changePrimaryContact` l. 766      |
| `changePrimaryContact` remplace nom, téléphone **et e-mail** sans toucher au compte.                                                                                                   | idem l. 766                                                                                     |
| Deux gestes l'appellent : le staff (`UpdatePrimaryContactByStaffHandler`) et le gestionnaire côté client (`UpdatePrimaryContactHandler`). Aucun ne regarde le compte détenteur.        | `account/application/commands/`                                                                 |
| Un seul détenteur par société, tenu en base.                                                                                                                                           | migration `20260903200000_un_seul_detenteur_par_societe`, index partiel `memberships_one_owner` |
| La garde applicative refuse un second détenteur et dit « le transfert de détention n'existe pas encore ».                                                                              | `account/domain/services/company-access.ts`, `ensureNoRivalOwner`                               |
| Changer **son** adresse depuis son profil passe par Auth0 d'abord (`CustomerIdentityPort.changeEmail`), puis `users.email`. **Ne touche pas la fiche** : l'écart inverse existe aussi. | `account/application/commands/update-my-profile.handler.ts`                                     |
| Une adresse ne porte qu'un compte (`EmailAlreadyUsedError`).                                                                                                                           | idem, `ensureEmailIsFree`                                                                       |
| « Est entré » se lit sur `memberships.accepted_at` (le rattachement) et `users.first_login_at` (le compte).                                                                            | `prisma/schema/public/account.prisma`, `Membership`, `User`                                     |
| Le lien d'accès pré-remplit l'adresse invitée (fragment → `login_hint`).                                                                                                               | commit `fix(connexion)` du 2026-12-07                                                           |

## 3. Ce qui change

### 3.1 Interdire l'écart, plutôt que le rattraper

`Company.changePrimaryContact` (staff) et `changePrimaryContactAsMember`
(espace client) **refusent** un contact dont l'e-mail diffère de celui du
**compte** détenteur (`users.email` du membre `owner`, lu par le port étroit
`HolderAccountEmailReader`), sur la forme normalisée — une casse ou un blanc ne
sont pas un changement. Le staff prend `HolderEmailChangeRequiresTransferError`
(409, « … utiliser “Changer l'adresse du détenteur” sur la carte du
détenteur »), le client `HolderEmailChangedByMemberError` (409, « le détenteur
la change lui-même dans “Mes informations” »). Sans membre `owner` (compte
comptoir, détenteur pas encore rattaché), l'adresse reste éditable. Nom,
prénom, fonction et téléphone restent éditables.

Le formulaire « Modifier » de la carte détenteur (back-office et espace client)
rend l'e-mail **en lecture seule**, avec le lien vers le geste.

### 3.2 Le geste « Changer l'adresse du détenteur » (staff)

**Changer l'adresse du détenteur, c'est TOUJOURS transférer la détention au
compte de la nouvelle adresse.** On ne renomme jamais l'adresse d'un compte
existant à la place de son titulaire : chez Auth0, `changeEmail` ne touche que
l'identité du `sub` (`auth0-identity.gateway.ts`, l. 190-205), et un détenteur
entré par Google ou par code continuerait d'entrer par l'ancienne boîte. Seul le
titulaire change sa propre adresse, depuis son profil.

`ChangeHolderEmailCommand(companyId, newEmail, expectedRevision, intentKey, actorStaffId)`,
une fois par intention (`OncePerIntent`, comme `AttachAccountHolderHandler`).
Ressource : `b2b_companies`, celle de l'édition du détenteur aujourd'hui
(`admin-company-contacts.controller.ts`, `@AdminSurface("b2b_companies")`,
vérifié le 2026-12-07) — aucun droit neuf, aucune migration de droits.

1. **C0** — la nouvelle adresse est celle du détenteur, sur la forme normalisée
   de `findAccountByEmail` : rien, pas de fait.
2. **Le compte cible passe par `GrantAccountAccess`**, rôle **`admin`**, comme
   l'ouverture d'accès d'aujourd'hui (`grant-account-access.service.ts`,
   l. 130-175). Elle tient déjà tous les cas du compte cible, et leurs gardes :
   - inconnu → identité provisionnée, lien d'accès ;
   - `invited` ou sans `sub` (invité d'une commande sans compte) → lien renvoyé
     **à la boîte** : seul qui la lit peut entrer ;
   - actif, adresse prouvée → rattaché, e-mail `customer.company-attached` ;
   - actif, adresse **non** prouvée (inscription libre) → refus
     `AccountEmailUnverifiedError` : taper une adresse ne donne pas une société ;
   - désactivé → refus.
     🔴 **Rôle `admin`, pas `owner`** : le service rattache la cible
     **immédiatement** (`attach`, l. 315-318), hors de toute transaction. La
     rattacher `owner` alors que l'ancien l'est encore heurterait l'index
     `memberships_one_owner` — et `ensureNoRivalOwner` le refuse déjà. Elle entre
     donc gestionnaire, et l'étape 3 la promeut. Le service ne change pas ; son
     e-mail dit « accès ouvert », et la promotion arrive quelques millisecondes
     plus tard. Si l'étape 3 échoue, la cible reste gestionnaire : un état sûr,
     qu'un nouvel essai du geste achève (l'ouverture d'accès est idempotente sur
     l'adresse).
3. **Une transaction** : `transferOwnership(companyId, fromUserId, toUserId)`,
   écriture nommée et conditionnée — rétrograder
   `WHERE company_id = $c AND user_id = $from AND role = 'owner'`, **puis**
   promouvoir `WHERE company_id = $c AND user_id = $to`. L'ordre est imposé par
   l'index `memberships_one_owner`, vérifié à chaque instruction parce qu'il
   n'est pas `DEFERRABLE` (à écrire en commentaire). Rend « fait / déjà fait /
   course perdue » ; une course perdue lève un 409 nommé. Dans la même
   transaction : la fiche (`Company.transferHolder(contact)`, sous
   `expectedRevision`), la carte du carnet de l'ancien détenteur s'il en a une
   (son rôle suit : `admin`), et le fait `company.ownership_transferred`, sans
   adresse en clair.
4. **Après la validation** : l'e-mail du compte cible (étape 2), et un avis à
   l'**ancien** détenteur (`customer.holder-transferred`) dès que son compte
   a une adresse, entré ou non : c'est l'adresse lue sur son **compte**
   (`users.email`), pas sur la fiche, qui peut diverger. L'avis part dans sa
   propre unité de travail, après celle du transfert ; un échec est journalisé
   et ne défait pas le transfert. Il ne part que si CE geste a transféré
   (ni `unchanged`, ni `already_done`).

L'ancien détenteur reste **gestionnaire** de la société (**Q2**). Le staff le
retire ensuite par le geste existant s'il le faut.

Ce que ce geste ne touche pas : `users.email` de personne, Auth0 de personne
(hors le provisionnement d'une identité neuve), le registre marketing (il suit
chaque compte, et aucun compte ne change d'adresse).

**Ce qu'il change par effet** — vérifié le 2026-12-07, à dire au staff dans la
confirmation (« Ce qui partira désormais à la nouvelle adresse ») :

- **le mandat de prélèvement à signer** part à l'adresse de la fiche
  (`send-mandate.handler.ts` l. 157-172, qui lit `contactEmail` par
  `prisma-payment-mandate.repository.ts` l. 210-228) ;
- **les avis de prélèvement et les factures** partent aux contacts
  `billing` de la société, et, faute d'en avoir, au **compte détenteur**
  (`users.email` du membre `owner` — `collection-notice-recipient.ts` l. 54-58,
  `prisma-payer-notice-contacts.reader.ts`). Ils suivent donc le transfert dès
  qu'aucun contact `billing` n'est posé.

Aujourd'hui, une fiche divergente envoie le mandat à une adresse et les avis
de prélèvement à l'autre : le CCAS est dans ce cas.

Les sous-comptes ne copient pas le détenteur du principal à leur création
(`create-sub-account.handler.ts`, vérifié le 2026-12-07) : ceux qui l'héritent
le lisent à l'affichage (`customer-access-row.projection.ts` l. 101-106) et
voient le nouveau sans rien faire.

Annuler un transfert, c'est refaire le geste avec l'ancienne adresse.

### 3.3 L'écart inverse : le détenteur change son adresse dans son profil

`UpdateMyProfileHandler` change `users.email` après Auth0, mais pas la fiche.
**Q4** tranche entre deux voies ; la proposition est la seconde.

- **Synchroniser** : réécrire le contact détenteur de chaque société détenue,
  dans la transaction du profil. Coûte N agrégats chargés après qu'Auth0 a déjà
  changé (`update-my-profile.handler.ts`, l. 27-34, accepte cet écart pour UNE
  écriture), et laisse ouverte la question des fiches déjà divergentes.
- **Lire l'adresse du détenteur sur son compte** : la fiche cesse d'être la
  source de l'adresse du détenteur ; les lectures (`company-contacts.projection.ts`
  l. 101-115, `customer-access-row.projection.ts` l. 68-75, les avis de mandat)
  joignent le membre `owner` au lieu de chercher l'adresse de la fiche parmi
  les membres. Plus d'écart possible, plus de synchronisation. La colonne
  reste : elle est l'adresse **prévue** du détenteur tant qu'aucun compte
  n'est rattaché `owner` (fiche déclarée, accès pas encore ouvert, compte
  comptoir sans membres), et c'est elle que vise « ouvrir l'accès ».

### 3.4 Le message du refus actuel

`ensureNoRivalOwner` (`company-access.ts`, l. 97-100) cesse de renvoyer au
support et nomme le geste de 3.2.

### 3.5 Les fiches déjà divergentes

Une requête de lecture (runbook) liste les sociétés où l'e-mail du contact
détenteur ≠ `users.email` du membre `owner`, sur la forme normalisée. Chaque
écart se règle **à l'écran** par le geste 3.2, cas par cas — jamais par une
mise à jour de masse. Le CCAS sera le premier : `cuisine@…` y a un compte
`invited`, donc le geste lui renverra un lien, et `dumont.c@…` restera
gestionnaire.

## 4. Décisions (tranchées par Hugo le 2026-12-07, comme proposé)

- **Q1 — Le staff peut-il transférer la détention d'un espace dont le
  détenteur est déjà entré ?** C'est le scénario d'une prise de compte par
  téléphone. Proposition : oui, avec une confirmation qui nomme les deux
  adresses, et l'avis à l'ancien détenteur (étape 4), qui garde son accès de
  gestionnaire pour réagir.
- **Q2 — Que devient l'ancien détenteur ?** Proposition : gestionnaire
  (`admin`). Autre choix : retiré de la société dans le même geste.
- **Q3 — La cible doit-elle déjà être membre ?** Proposition : non, le geste la
  rattache (le CCAS ne l'est pas).
- **Q4 — L'adresse du détenteur : synchronisée à l'écriture, ou lue sur son
  compte ?** Proposition : lue sur son compte (3.3), parce que c'est la seule
  forme où l'écart devient inexprimable.

## 5. Lots

1. **L1** — refus de 3.1 dans l'agrégat, comparaison sur la forme normalisée
   (une casse ou un blanc ne sont pas un changement), **à l'adresse du compte
   `owner`** et non à la colonne de la fiche : depuis L4 le formulaire est
   pré-rempli avec l'adresse du compte, et une fiche divergente prendrait
   sinon un 409 sans que rien n'ait changé. Front bâti (2026-12-07,
   `cea4c5221`) ; API bâtie (2026-12-08), dans un déploiement postérieur au
   front. **Le front d'abord** :
   l'e-mail passe en lecture seule dans les deux formulaires (back-office et
   espace client), déployé AVANT le refus côté API — un front en ligne qui
   renvoie l'e-mail ne doit pas prendre un 409. Message de 3.4.
2. **L2** — geste 3.2 : `GrantAccountAccess` en `admin`, `transferOwnership`,
   `Company.transferHolder`, carte du carnet, fait `company.ownership_transferred`
   et son entrée dans `packages/contracts/backoffice/src/journal-facts/` (forme
   et libellé du journal). e2e sur le vrai Postgres : index, course entre deux
   transferts, mur (`company_id` dans chaque `WHERE`), cible invitée, cible non
   prouvée refusée, reprise après un échec de l'étape 3.
3. **L2b** — l'écran du back-office : sur la carte « Détenteur du compte »,
   « Changer l'adresse du détenteur » ouvre un dialogue (adresse, puis
   confirmation qui nomme l'ancienne et la nouvelle adresse et ce qui partira
   à la nouvelle). Refus du serveur dans le dialogue.
4. **L3** — avis à l'ancien détenteur (modèle neuf dans `mail`) — bâti (2026-12-07).
5. **L4** — 3.3 selon Q4 — bâti (2026-12-07) : la fiche
   staff (contact principal, carte détenteur, liste), `GET /me`, la fiche
   commerciale, « Accès clients » et le destinataire du mandat lisent
   `users.email` du membre `owner` dans leur requête
   (`account/infrastructure/holder-email.projection.ts`), la colonne à défaut
   de détenteur rattaché. Restent sur la colonne, à dessein : les
   avertissements (`hasHolder`, une présence), le suivi commercial (une
   présence), les comptes comptoir (sans membres), la réhydratation de
   l'agrégat.
   **La colonne `companies.contact_email` ne se supprime pas** (vérifié le
   2026-12-08) : elle est obligatoire en base et porte la seule adresse des
   fiches sans détenteur rattaché (3.3). Une fois un détenteur rattaché, elle
   n'est plus lue pour son adresse ; « Modifier » ne peut plus l'en écarter
   (L1), le transfert la réécrit, et seul un changement d'adresse dans le
   profil la laisse en retard — sans effet, puisque personne ne la lit alors.
   Ni « cesser d'écrire », ni dépréciation : il n'y a pas de migration.
6. **L5** — requête de recensement 3.5 dans le runbook, puis le CCAS à l'écran —
   fait (2026-12-07, `f1a327fc2` ; CCAS transféré à l'écran le même jour).

Aucune migration de schéma dans ce chantier.

## 6. Contradiction (vitruve, 2026-12-07)

Repris dans ce plan :

- **B1** — le mur `company_id` manquait dans les `WHERE` du transfert (3.2, étape 3).
- **B2** — `users.email` n'est pas unique en base : le plan n'écrit plus
  `users.email` de personne, le doublon ne peut plus naître de ce geste.
- **B3** — renommer chez Auth0 ne déplace pas la clé d'un compte Google ou par
  code : le changement d'adresse est devenu un transfert, toujours.
- **S1** — invités sans `sub`, cibles non prouvées : les gardes de
  `GrantAccountAccess` s'appliquent.
- **S2** — « déjà entré » se lit sur `users.status`.
- **S3** — l'invitation expirée se renouvelle par `GrantAccountAccess`.
- **S5** — mandat, avis de prélèvement, sous-comptes, carte du carnet : nommés
  et vérifiés en 3.2.
- **S6** — course : fermée par l'écriture conditionnée et `expectedRevision`.
- **S7** — ordre front puis back en L1, comparaison normalisée.

Assumé, pas réglé :

- **S4** — l'écart profil → fiche reste en base, mais n'est plus lu (L4).
- Le comportement réel du tenant Auth0 n'est plus en jeu (B3 contourné).

Vérifié après coup (2026-12-07) : `users.email` n'est écrit que par
`prisma-user-profile.repository.ts` (le profil) et à la création du compte ;
les autres écritures de `users` touchent le statut, le `sub` ou la preuve.
Relecture à froid : la cible était rattachée `owner` à l'étape 2, ce que l'index
refusait — corrigé (`admin`, puis promotion).
