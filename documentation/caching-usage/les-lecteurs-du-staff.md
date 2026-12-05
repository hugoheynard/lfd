# Les lecteurs du staff — qui passe par la mémoire, qui reste

> **Suivi tenu au fil des chantiers**, ouvert le 2026-12-05. Il dit, pour
> chaque lecture des tables du staff (`staff_users`, `staff_role_definitions`,
> `staff_permission_overrides`, `staff_subject_aliases`) et de la cloche
> (`staff_notifications`), si elle passe par la mémoire sous l'estampille
> `staff` et, sinon, ce qui la débloquerait. Plan :
> [`plan-l-ecoute-et-les-droits-du-staff.md`](plan-l-ecoute-et-les-droits-du-staff.md).
> Relevé le 2026-12-05 : Sentry (visite des 47 sections du back-office,
> 14 h 13–14 h 18 UTC, production `9a523e7`) et lecture du code.

## En bref

Le gros du coût est réglé : la **vérification des droits**, faite à chaque
requête du back-office, ne relit plus rien tant qu'aucun droit ne change
(0 lecture par appel de la porte des versions, contre 0,8 avant). Sur la même
visite, les lectures des tables du staff sont passées de **168 à 30**.

Les 30 qui restent viennent de **quatre endroits**, aucun n'est la
vérification des droits :

| Ce qui lit                                            | Lectures sur la visite | Ce qui le débloque                                              |
| ----------------------------------------------------- | ---------------------- | --------------------------------------------------------------- |
| La **cloche** (`staff_notifications`)                 | ~17                    | un sujet à elle — ce n'est pas une table des droits (§ 2.1)     |
| **`GET /admin/me`** (mon profil : rôle, droits)       | 6                      | composer la fiche déjà gardée par la résolution d'accès (§ 2.2) |
| La **liste des accès en attente**                     | 3                      | une liste gardée sous l'estampille `staff` (§ 2.3)              |
| Les **livreurs** des tournées (titulaires d'un droit) | 5                      | une liste gardée sous l'estampille `staff` (§ 2.3)              |

## 1. Ce qui passe par la mémoire

- **La résolution d'accès** (`staff/permissions/prisma-staff-access.resolver.ts`) :
  la fiche lue par `sub`, avec son rôle et ses dérogations ; la décision se
  rejoue à chaque requête (`828890429`).
- **L'index des auteurs** (`staff/directory/infrastructure/staff-author-index.ts`) :
  les noms « fait par … » (`828890429`).

## 2. Ce qui reste

### 2.1 La cloche — `staff_notifications`

Ce n'est pas une table des droits, et elle n'est pas sous l'estampille
`staff`. Deux lecteurs :

- **la porte des versions** lit le numéro de la cloche (un agrégat) au plus
  toutes les 15 s, quel que soit le nombre d'onglets — c'est le sujet
  `staff-notifications` de la porte, un coût fixe par fenêtre de temps ;
- **la cloche elle-même** (`GET /admin/notifications`,
  `GET /admin/me/notifications`) se relit quand ce numéro change.

**Ce qui la débloquerait** : un sujet d'estampille `staff-notifications`,
poussé, que la porte des versions lirait au lieu de son agrégat. C'est le
chantier « la porte des versions lit `cache_stamps` » du plan générique, pas
un chantier du staff.

### 2.2 `GET /admin/me` — mon profil

`staff/directory/application/get-staff-me.handler.ts` recharge le **rôle**
par le dépôt de l'agrégat (`PrismaStaffRoleRepository.load`) et les
**dérogations** de la personne : deux lectures par appel, alors que la
résolution d'accès vient de lire et de garder exactement ces données pour la
même personne, dans la même requête.

**Ce qui le débloque** : que la lecture du profil compose la fiche gardée de
la résolution d'accès (une lecture nommée du propriétaire, `staff/permissions`)
au lieu du dépôt de l'agrégat. Petit chantier, même sujet, aucune table
nouvelle. ⚠️ Le dépôt reste pour l'écriture : un agrégat se charge pour être
modifié, jamais depuis une mémoire.

### 2.3 Les listes

- **Les accès en attente** (`staff/invitations/prisma-pending-staff-access.reader.ts`,
  `GET /admin/staff-access-pending`) : la liste des fiches invitées.
- **Les livreurs** (`staff/directory/infrastructure/prisma-staff-permission-holders.ts`,
  lu par la livraison : tournées, chauffeurs) : les fiches actives qui
  tiennent un droit, avec les définitions de rôle.

**Ce qui les débloque** : une liste peut se garder sous l'estampille du sujet
dont elle lit les tables — ici `staff`, déjà en place. Toute écriture du
staff la rend périmée, et c'est acceptable : le staff s'écrit rarement. Le
gain est petit (quelques lectures par affichage).

### 2.4 Ce qui ne se garde jamais

- **Les dépôts d'agrégats** (`prisma-staff-role.repository.ts`,
  `prisma-staff-user.repository.ts`) : on charge un agrégat pour l'écrire,
  souvent dans une transaction.
- **Les destinataires d'une notification** (`prisma-staff-notice-recipients.ts`,
  `prisma-staff-notice-targets.ts`, `prisma-staff-notice-audience.reader.ts`) : lus au moment d'émettre une
  notification, rarement, et la justesse du destinataire prime.
- **Les écritures d'entrée** de la résolution d'accès (`recordEntry`).

## 3. Les secondaires — à noter au fil de l'eau

- 2026-12-05 — Le premier déploiement de l'écoute a fait tomber la production
  une heure (`pg` en dépendance de développement) ; la porte
  `prod-dependencies` est prête sur la branche `porte-prod-dependencies`, pas
  encore poussée.
- 2026-12-05 — L'état de l'écoute (saine, douteuse, éteinte) est exposé par
  l'API (`PgStampFeed.status()`) mais pas encore affiché à la Santé : ses
  compteurs paraissent dans l'onglet Cache.
