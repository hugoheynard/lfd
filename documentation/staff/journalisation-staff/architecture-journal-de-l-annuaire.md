# Le journal de l'annuaire staff — qui a fait quoi sur l'équipe

> **Ce document décrit la journalisation de l'annuaire staff telle qu'elle
> tourne en production depuis le 2026-09-18.** Chaque geste sur une fiche de
> l'équipe ou sur un rôle écrit un fait au journal d'activité, dans la même
> transaction que le geste ; l'écran Journal du back-office le rend en phrase
> (« Hugo Heynard a créé Cécile Martin, Commercial »). L'auteur d'un droit
> individuel est l'identifiant de sa fiche, jamais son `sub` Auth0.
>
> Écrit au présent, **vérifié contre le code le 2026-09-18**. Ce qui est en
> construction ou reste ouvert est au [§9](#s9), et nulle part ailleurs.
>
> Il est né d'un plan, écrit puis contredit par `vitruve` le même jour ; son
> texte d'origine se relit par
> `git show 9420feb0:documentation/auth-inscription/plan-journal-de-l-annuaire.md`.
> Le modèle d'accès lui-même — rôles, dérogations, invitation — est dans
> [`../../droits-et-permissions/architecture-acces-staff.md`](../../droits-et-permissions/architecture-acces-staff.md).

## Table des matières

1. [Ce qui s'écrit au journal](#s1)
2. [Dans la transaction du geste](#s2)
3. [La charge utile de chaque fait](#s3)
4. [L'auteur d'un geste](#s4)
5. [L'écran Journal](#s5)
6. [Les dérogations ne se réécrivent plus](#s6)
   - [6 bis. L'histoire d'avant le journal : la reprise](#s6bis)
7. [Ce qui le prouve](#s7)
8. [Comment on en est arrivé là](#s8)
9. [En cours, et ce qui reste ouvert](#s9)

---

<a id="s1"></a>

## 1. Ce qui s'écrit au journal

Les types vivent dans `staff/directory/domain/staff-facts.ts` (`STAFF_FACTS`) et
`staff/permissions/domain/staff-role-facts.ts`, sur le modèle d'`ACCOUNT_FACTS`.
Ils se rangent dans le module **« Équipe »** du journal, par leurs préfixes
`staff_user.` et `staff_role.` (`lafoliecoffee/growth/domain/activity-module.ts`).

| Type                                | Le geste                                                                                                                        | Sujet              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `staff_user.created`                | une fiche est créée                                                                                                             | `staff_user` / id  |
| `staff_user.invited`                | un lien d'accès part — invitation, ou nouveau mot de passe                                                                      | `staff_user` / id  |
| `staff_user.password_link_issued`   | un lien est fabriqué pour être remis à la main                                                                                  | `staff_user` / id  |
| `staff_user.identity_edited`        | nom, prénom, e-mail, téléphone ou fonction changent                                                                             | `staff_user` / id  |
| `staff_user.role_changed`           | le rôle change                                                                                                                  | `staff_user` / id  |
| `staff_user.overrides_changed`      | les droits individuels changent                                                                                                 | `staff_user` / id  |
| `staff_user.suspended`              | l'accès est suspendu                                                                                                            | `staff_user` / id  |
| `staff_user.activated`              | l'accès est ouvert pour la **première** fois (de `pending`/`invited` vers `active`) — depuis le 2026-09-19                      | `staff_user` / id  |
| `staff_user.reinstated`             | l'accès est rétabli (de `suspended` vers `active`) ; avant le 2026-09-19, couvrait aussi la première activation                 | `staff_user` / id  |
| `staff_user.deleted`                | la fiche est supprimée — **plus écrit depuis le 2026-09-18** : la suppression n'existe plus ; les faits passés restent lisibles | `staff_user` / id  |
| `staff_role.created`                | un rôle est créé à l'écran                                                                                                      | `staff_role` / clé |
| `staff_role.updated`                | ses droits ou son libellé changent                                                                                              | `staff_role` / clé |
| `staff_role.archived` / `.restored` | il est archivé, ou restauré                                                                                                     | `staff_role` / clé |

**Un fait par changement réel.** Une édition de fiche qui ne change rien n'écrit
rien ; une édition qui change l'identité, le rôle et les dérogations en écrit
trois, chacune le sien. La clé d'idempotence (`type:subjectId:traceId`) les
distingue par leur type.

**La porte le tient.** `dev-toolbox/gates/journal-tracked.mjs` couvre
`apps/lfd-api/src/staff/` : un handler de l'annuaire qui écrit sans `Journal` et
sans `UnitOfWork` échoue en CI, sauf dérogation `@sans-journal` motivée (les
préférences d'affichage, la lecture d'une notification).

---

<a id="s2"></a>

## 2. Dans la transaction du geste

Chaque fait s'écrit dans le **même `uow.run`** que l'écriture qu'il décrit
(`platform/database/unit-of-work.ts`) : une panne du journal annule le geste. Les
appels réseau — Auth0, e-mail — restent **hors** de la transaction, après le
commit.

```mermaid
sequenceDiagram
    autonumber
    participant H as Handler
    participant U as UnitOfWork
    participant S as staff_users
    participant J as Journal
    participant C as Cache d'accès
    participant N as Auth0 / e-mail

    H->>U: run
    U->>S: écriture (fiche, rôle, dérogations…)
    U->>J: append(fait)
    alt le journal échoue
        U-->>H: rollback — rien n'est écrit
    else
        U-->>H: commit
        H->>C: forgetAll()
        H->>N: effets réseau (propagation, e-mail)
    end
```

Ce que ce placement garantit, geste par geste :

| Geste                      | Dans la transaction             | Après le commit                  | Si le journal tombe                                            |
| -------------------------- | ------------------------------- | -------------------------------- | -------------------------------------------------------------- |
| Création                   | la fiche + `created`            | ouverture de l'accès             | la fiche n'existe pas                                          |
| Invitation, renvoi         | `markInvited` + `invited`       | l'e-mail                         | **aucun e-mail ne part** ; un nouvel essai frappe un lien neuf |
| Édition                    | l'écriture locale + ses faits   | propagation de l'adresse à Auth0 | rien n'est modifié                                             |
| Suspension, rétablissement | le changement d'état + son fait | l'e-mail à la personne           | la porte ne bouge pas                                          |
| ~~Suppression~~            | retirée le 2026-09-18 (`409`)   | —                                | —                                                              |

- **Le cache d'accès se vide après le commit**, jamais dedans : vidé avant, une
  requête concurrente le remplirait avec l'état d'avant, et une suspension
  mettrait 30 s à mordre. Il mord ainsi à la requête suivante.
- **Le lien d'accès est frappé chez Auth0 avant la transaction** : si le journal
  tombe ensuite, Auth0 a déjà invalidé le lien précédent. Un nouvel essai en
  frappe un autre.
- **La première entrée** (`invited → active`, constatée par le résolveur d'accès
  à chaque requête) n'est pas journalisée.

---

<a id="s3"></a>

## 3. La charge utile de chaque fait

Des **libellés figés**, pas des clés : une fiche supprimée ou un rôle renommé
demain ne change pas la phrase d'hier. `Person = { firstName, lastName }` ;
`Grant = { resource, resourceLabel, action }` ; `Override = Grant & { effect }`.

Depuis le 2026-09-19 (les noms figés,
[`architecture-journalisation.md` §13](../../journalisation/architecture-journalisation.md#s13)),
**chaque charge ci-dessous porte aussi `subjectLabel`** : « Prénom Nom » de la
fiche après le geste, ou le libellé du rôle après le geste. Les lignes d'avant
ne l'ont pas ; leurs formes sont dans l'`history` du catalogue
(`@lfd/contracts/journal-facts`, `team.ts`).

| Type                                                  | Charge utile                                                                                                                                                                                                                            |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `staff_user.created`                                  | `{ person, roleLabel }`                                                                                                                                                                                                                 |
| `staff_user.invited`                                  | `{ person, kind: "invitation" \| "password_reset" }`                                                                                                                                                                                    |
| `staff_user.password_link_issued`                     | `{ person }` — **jamais le lien**                                                                                                                                                                                                       |
| `staff_user.identity_edited`                          | `{ person, previous: Person \| null, changes: { field, label, from, to }[] }` — chaque champ modifié avec sa valeur avant et après ; `fields` (les seuls libellés) n'est plus écrit depuis le 2026-09-19, les lignes d'avant le portent |
| `staff_user.role_changed`                             | `{ person, fromLabel, toLabel }`                                                                                                                                                                                                        |
| `staff_user.overrides_changed`                        | `{ person, added: Override[], removed: Override[], changed: Override[] }`                                                                                                                                                               |
| `staff_user.suspended` / `.activated` / `.reinstated` | `{ person }`                                                                                                                                                                                                                            |
| `staff_user.deleted`                                  | `{ person, roleLabel }` — la seule trace qui survit à la fiche                                                                                                                                                                          |
| `staff_role.created`                                  | `{ label, grants: Grant[] }`                                                                                                                                                                                                            |
| `staff_role.updated`                                  | `{ label, previousLabel: string \| null, added, removed, changed }`                                                                                                                                                                     |
| `staff_role.archived` / `.restored`                   | `{ label }`                                                                                                                                                                                                                             |

**L'avant/après est complet, e-mail compris** (Hugo, 2026-09-18 : « c'est
important qu'on ait la trace complète sur les events »). C'est une entorse
assumée à la réserve d'origine : le journal est derrière le droit `activity`,
l'annuaire derrière `staff_access`, et quelqu'un qui aurait le premier sans le
second lit désormais l'ancienne et la nouvelle adresse. Les liens d'accès et les
`sub`, eux, ne sortent jamais.

Les libellés viennent du contrat (`STAFF_ROLE_LABELS`, `STAFF_RESOURCE_LABELS`)
pour la fiche, et **de la base** pour un rôle défini à l'écran — « Logistique »
n'existe pas dans le contrat.

La charge n'est pas un type partagé : l'API la construit, l'écran la relit
défensivement (`shared/journal/phrases/team-phrases.ts`). Ce tableau est le seul contrat
écrit entre les deux.

---

<a id="s4"></a>

## 4. L'auteur d'un geste

- **Dans le journal**, l'auteur est l'acteur du contexte de requête : son nom et
  sa fonction sont **figés à l'écriture** (`actor_name`, `actor_role`, par
  `PrismaActorNamer`) — le journal dit qui a agi ce jour-là et à quel titre.
  `actor_id` est **l'id de la fiche** de l'auteur, posé par `StaffAccessGuard`
  depuis le 2026-09-18 ; les faits antérieurs, écrits sous un `sub`, ont été
  traduits par `20260918190000_conversion_des_auteurs_staff` (plan
  [`../../journalisation/architecture-journalisation.md`](../../journalisation/architecture-journalisation.md) §12).
  Le filtre par acteur suit une personne sous tous ses identifiants.
- **Sur un droit individuel**, l'auteur est `granted_by_staff_id` — l'id de la
  **fiche** de l'auteur, lu par `@StaffUserId()`, **sans clé étrangère** (la
  trace ne dépend pas de la fiche ; une fiche ne se supprime d'ailleurs plus), comme `grantedByStaffId` des
  dérogations d'heure limite. L'ancienne colonne `granted_by`, qui stockait le
  `sub`, est supprimée (`20260918140000_retrait_du_sub_des_derogations`).
- **Les droits individuels d'avant le 2026-09-18** ont reçu la fiche de leur
  dernier éditeur par rétro-remplissage (`20260918100000_…`) : avant, chaque
  édition réattribuait toutes les dérogations d'une fiche à celui qui la
  modifiait. La valeur est exacte à partir du déploiement.

---

<a id="s5"></a>

## 5. L'écran Journal

Une ligne de l'équipe se compose d'un **titre**, d'une **phrase à la voix
active** qui nomme l'auteur et la personne, et de la **date lisible** (« 18
septembre 2026 à 14:32 ») ; la méta ne répète pas « par … » quand la phrase
nomme déjà l'auteur (`shared/journal/phrases/team-phrases.ts`).

| Type                                | Titre                            | Phrase                                                                                                                                |
| ----------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `staff_user.created`                | Création d'un membre de l'équipe | Hugo Heynard a créé Cécile Martin, Commercial                                                                                         |
| `staff_user.invited`                | Invitation                       | Hugo Heynard a invité Cécile Martin à rejoindre le back-office                                                                        |
| — `kind: "password_reset"`          | Nouveau mot de passe             | Hugo Heynard a envoyé à Cécile Martin un lien pour choisir un nouveau mot de passe                                                    |
| `staff_user.password_link_issued`   | Lien remis à la main             | Hugo Heynard a fabriqué un lien d'accès pour Cécile Martin, à lui remettre en personne                                                |
| `staff_user.identity_edited`        | Fiche modifiée                   | Hugo Heynard a modifié la fiche de Cécile Martin : téléphone 06 11 22 33 44 → 07 55 66 77 88 ; fonction (vide) → Vendeuse             |
| `staff_user.role_changed`           | Changement de rôle               | Hugo Heynard a fait passer Cécile Martin de Commercial à Comptabilité                                                                 |
| `staff_user.overrides_changed`      | Droits individuels               | Hugo Heynard a changé les droits individuels de Cécile Martin — accordé : Tarification (écriture) — rendu au rôle : Alertes (lecture) |
| `staff_user.suspended`              | Accès suspendu                   | Hugo Heynard a suspendu l'accès de Cécile Martin                                                                                      |
| `staff_user.activated`              | Accès activé                     | Hugo Heynard a activé l'accès de Cécile Martin                                                                                        |
| `staff_user.reinstated`             | Accès activé ou rétabli          | Hugo Heynard a activé ou rétabli l'accès de Cécile Martin — vrai des lignes d'avant le 2026-09-19 comme d'après                       |
| `staff_user.deleted`                | Suppression d'un membre          | Hugo Heynard a supprimé la fiche de Cécile Martin (Commercial)                                                                        |
| `staff_role.created`                | Nouveau rôle                     | Hugo Heynard a créé le rôle Logistique                                                                                                |
| `staff_role.updated`                | Rôle modifié                     | Hugo Heynard a modifié le rôle Commercial : + Alertes (écriture)                                                                      |
| `staff_role.archived` / `.restored` | Rôle archivé / restauré          | Hugo Heynard a archivé le rôle Logistique                                                                                             |

- **Les mots des dérogations** : effet `allow` → « accordé », `deny` →
  « refusé », dérogation retirée → « rendu au rôle » — pas « retiré », qui se
  lirait comme un refus.
- **Un auteur sans nom** se dit selon sa nature : « Le système », « Un membre de
  l'équipe », « Un client » — jamais un identifiant.
- **Une reprise se dit reprise** : une charge `backfilled: true` termine la
  phrase par « (reprise) » ([§ 6 bis](#s6bis)).
- **La recherche** (barre en tête du journal, à partir de 2 caractères) trouve
  un fait par le nom de son auteur, par tout texte de sa charge — noms des
  personnes visées, valeurs avant/après, libellés — ou par l'identifiant exact
  de son sujet ; elle se combine au module, aux dates et à la pagination. Côté
  serveur, un seul constructeur de filtres (`activity-journal.where.ts`) sert
  toutes les requêtes du journal, avec ou sans recherche : `%`, `_` et `\` sont
  échappés, tout part en paramètres liés.
- **Le badge de module est un libellé** — « Équipe », « Comptes clients »,
  « Référentiel »… — pour tous les modules, et le filtre propose « Équipe ».

---

<a id="s6"></a>

## 6. Les dérogations ne se réécrivent plus

À l'édition d'une fiche, le dépôt compare les dérogations demandées aux
dérogations stockées, par couple (ressource, action) — `override-diff.ts` :

- les retirées sont supprimées ;
- les nouvelles sont créées, avec l'auteur et la date du jour ;
- celles dont l'effet change sont mises à jour, avec l'auteur et la date du jour ;
- **les autres ne sont pas touchées** : elles gardent leur auteur et leur date.

Ce diff est la matière de `staff_user.overrides_changed`. Avant, un
`deleteMany` puis un `create` réattribuaient toutes les dérogations à l'éditeur
du jour, pour un simple changement de téléphone.

---

<a id="s6bis"></a>

## 6 bis. L'histoire d'avant le journal : la reprise

**En simple.** Le journal de l'annuaire n'existe que depuis le 2026-09-18. Les
fiches créées avant n'avaient aucune trace : l'écran ne disait pas qui les
avait créées ni invitées. Hugo a **attesté** l'auteur (« tous les users ont été
créés par dev@lafoliedouce.com », « pour admin dev racine on l'attribue au
système, les rôles n'ont pas changé », 2026-09-18). Une migration SQL a écrit,
une seule fois, les faits qu'il atteste — marqués **reprise**, datés du jour de
l'acte et rangés à leur place dans le journal. L'écran les termine par
« (reprise) » : une trace reconstituée se distingue d'une trace vécue.

**Technique** — migration
`apps/lfd-api/prisma/migrations/20260918160000_reprise_du_journal_de_l_annuaire/migration.sql`,
éprouvée par `apps/lfd-api/test/staff-journal-backfill.e2e-spec.ts`.

| Fait repris          | Pour                                                                                                            | Daté de                                   | Auteur     |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ---------- |
| `staff_user.created` | chaque fiche sans `staff_user.created`, sauf la racine                                                          | `created_at`                              | la racine  |
| `staff_user.created` | la fiche racine (`dev@lafoliedouce.com`, la valeur de `BOOTSTRAP_ADMIN_EMAIL`)                                  | `created_at`                              | le système |
| `staff_user.invited` | chaque fiche sauf la racine, sans `staff_user.invited`, dont `invited_at` suit `created_at` de **60 s au plus** | `GREATEST(invited_at, created_at + 1 ms)` | la racine  |

- **La charge** : `{ person, roleLabel }` (rôle actuel) ou
  `{ person, kind: "invitation" }`, plus `backfilled: true` et
  `source: "reprise attestée par Hugo le 2026-09-18"`.
- **La règle des 60 s** : la création ouvre l'accès dans la foulée, donc un
  `invited_at` collé à `created_at` est l'invitation de la création. Un
  `invited_at` plus tardif est le **dernier** envoi — invitation ou changement
  de mot de passe, la base ne le sait pas — et n'est pas repris. La route fige
  `invited_at` avant l'`INSERT` qui pose `created_at` : d'où l'absence de borne
  basse, et le `+ 1 ms` qui garde créer puis inviter dans l'ordre.
- **Rangés à leur date** : l'`id` est un ULID fabriqué en SQL — 48 bits de
  millisecondes tirés de `created_at` sans passer par `timestamptz`, base 32
  de Crockford en majuscules, et 16 caractères dérivés de
  `md5(type || subject_id)` pour qu'un rejeu donne le même `id`. Le tri et la
  pagination (`id < before`) les intercalent avec les faits vécus.
- **L'auteur est nommé, pas identifié** : `actor_type = 'staff'`,
  `actor_id` NULL, `actor_name` et `actor_role` lus sur la fiche racine — aucun
  `sub` n'entre au journal ; contrepartie : le filtre par acteur ne trouve pas
  ces lignes. La racine elle-même : `actor_type = 'system'`, `actor_id` NULL.
- **Sans doublon, rejouable** : `NOT EXISTS` sur (`type`, `subject_id`), clé
  d'idempotence `…:reprise-2026-09-18` et `ON CONFLICT DO NOTHING`. Si la fiche
  racine manque, rien n'est repris, sans échec (une migration qui lève
  bloquerait tous les déploiements suivants).
- **Pas repris** : les envois d'invitation antérieurs au dernier, les
  changements de rôle, les dérogations et les suspensions (rien ne les date) ;
  `granted_by_staff_id` des dérogations sans auteur reste vide — leur donner la
  racine serait fabriquer un auteur.

<a id="s7"></a>

## 7. Ce qui le prouve

| Niveau   | Où                                                                                       | Ce qui est éprouvé                                                                                                                                  |
| -------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| domaine  | `override-diff.spec.ts`, `staff-facts.spec.ts`, `staff-role-facts.spec.ts`               | le diff exact ; un fait par changement réel, aucun pour une édition vide                                                                            |
| dépôt    | `prisma-staff-user.overrides.spec.ts`, `prisma-staff-user.repository.spec.ts`            | dérogations inchangées intactes ; `granted_by_staff_id` = id de fiche ; `isSelf` par id                                                             |
| handlers | specs des handlers de `staff/`, double `platform/journal/__tests__/recording-journal.ts` | journal en panne ⇒ geste annulé **et** aucun e-mail ; cache vidé hors transaction                                                                   |
| e2e      | `test/staff-journal.e2e-spec.ts`                                                         | chaque geste produit son fait, nom de l'auteur figé ; suspension mordante à la requête suivante ; journal cassé ⇒ invitation et suspension annulées |
| écran    | `admin/journal/__tests__/staff-line.spec.ts`                                             | une phrase par type, les replis de l'auteur, la marque « (reprise) », le badge                                                                      |

---

<a id="s8"></a>

## 8. Comment on en est arrivé là

Ouvert le 2026-09-18 sur trois demandes de Hugo : « qui a invité, créé,
suspendu : rien ne le dit, important » ; « granted by ne devrait pas stocker le
sub (fuite de donnée) mais l'identifiant staff id » ; « mes entrées de journal
[doivent être] lisibles avec des phrases humaines ».

| Déploiement | Fusion     | Ce qui est parti                                                                                         |
| ----------- | ---------- | -------------------------------------------------------------------------------------------------------- |
| 1           | `cd4cab2a` | les faits de l'annuaire, l'écran en phrases, les dérogations en diff, `granted_by_staff_id` rétro-rempli |
| 2           | `b2b8e729` | suppression de `granted_by`, après contrôle du rétro-remplissage en production (0 ligne manquée)         |
| 3           | `0adac7f4` | l'écran nomme le système et marque les reprises, préalable à la reprise                                  |

**Ce que `vitruve` a changé avant la construction** — trois objections
bloquantes : le journal pouvait bien être dans la transaction (l'`UnitOfWork`
existait, le plan disait le contraire) ; `granted_by` NOT NULL rendait la
bascule impossible ; la réécriture de l'historique du journal aurait effacé des
identités. Et parmi les sérieuses : l'acteur du contexte n'a pas été changé,
parce que cela aurait changé en silence l'unité de colonnes d'autres blocs ;
aucun e-mail d'invitation ne part derrière une erreur ; le cache se vide après
le commit ; la porte `journal-tracked` couvre `staff/`.

---

<a id="s9"></a>

## 9. En cours, et ce qui reste ouvert

### Déployé depuis

- **L'avant/après, la recherche et la reprise de l'histoire** sont partis
  ensemble le 2026-09-18 — la reprise : [§ 6 bis](#s6bis).
- **L'auteur est la fiche, plus le `sub`** — journal et colonnes d'auteur,
  déployé le 2026-09-18 (fusions `58b9c80e` et `bd11ff78`) :
  [`../../journalisation/architecture-journalisation.md`](../../journalisation/architecture-journalisation.md) §12.
- **Le départ d'un membre et les adresses de fonction** sont en plan :
  [`../plan-depart-et-adresses-de-fonction.md`](../plan-depart-et-adresses-de-fonction.md).

### Les points ouverts

Les phrases à relire et l'index de la recherche sont rangés avec tous les
points de journalisation :
[`../../journalisation/todo-journal-activite.md`](../../journalisation/todo-journal-activite.md).
La recherche ne voit plus les accents ni les clés de la charge depuis le
2026-09-19.

Le doublon du journal dans une transaction, qui figurait ici, est corrigé
depuis le 2026-09-18
([`../../journalisation/architecture-journalisation.md`](../../journalisation/architecture-journalisation.md) §6).
