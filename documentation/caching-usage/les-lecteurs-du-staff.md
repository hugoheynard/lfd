# Les lecteurs du staff — l'écoute des estampilles, qui passe par la mémoire, qui reste

> Cette doc dit comment l'API garde les droits du staff en mémoire (l'écoute
> des estampilles, le sujet `staff`) et, pour chaque lecture des tables du
> staff (`staff_users`, `staff_role_definitions`, `staff_permission_overrides`,
> `staff_subject_aliases`) et de la cloche (`staff_notifications`), si elle
> passe par la mémoire et, sinon, ce qui la débloquerait. Relevé du
> 2026-12-05 : Sentry (visite des 47 sections du back-office, production
> `9a523e7`) et lecture du code. La primitive des estampilles :
> [`plan-l-estampille-generique.md`](plan-l-estampille-generique.md).

## Partie 1 — l'explication simple

À chaque requête du back-office, l'API vérifie les droits de la personne
(fiche, rôle, dérogations). Ces droits sont gardés en mémoire sous une
**estampille** `staff` : un compteur en base que toute écriture de ces tables
fait monter. Une connexion directe à Postgres **écoute** chaque nouvelle
estampille (`NOTIFY`) : tant que l'écoute est saine, l'API ne relit **rien**
quand rien ne change, et un droit retiré l'est en quelques millisecondes
(≈ 10 s au pire, écoute coupée : chaque requête relit alors l'estampille).

```mermaid
flowchart LR
  W[Écriture staff_users / rôle / dérogation] -- déclencheur --> S[(cache_stamps : staff +1)]
  S -- NOTIFY à la validation --> L[API : écoute directe]
  L --> K[estampille staff connue en mémoire]
  R[Requête du back-office] --> D{droits de la personne}
  D -- même estampille --> M[(droits gardés : 0 lecture)]
  D -- estampille changée --> B[relecture des 3 tables]
```

Sur la visite relevée, les lectures des tables du staff sont passées de
**168 à 30** (0 lecture par appel de la porte des versions, contre 0,8). Les
30 qui restent viennent de quatre endroits, aucun n'est la vérification des
droits :

| Ce qui lit                                            | Lectures sur la visite | Ce qui le débloque                                          |
| ----------------------------------------------------- | ---------------------- | ----------------------------------------------------------- |
| La **cloche** (`staff_notifications`)                 | ~17                    | un sujet à elle — ce n'est pas une table des droits (§ 4.1) |
| **`GET /admin/me`** (mon profil : rôle, droits)       | 6 → 1                  | ✅ profil gardé ; reste `nav_prefs`, volontairement (§ 4.2) |
| La **liste des accès en attente**                     | 3                      | une liste gardée sous l'estampille `staff` (§ 4.3)          |
| Les **livreurs** des tournées (titulaires d'un droit) | 5                      | une liste gardée sous l'estampille `staff` (§ 4.3)          |

## Partie 2 — technique

### 1. L'écoute

**L'adresse** : le secret `DATABASE_LFD_LISTEN_URL` et lui seul (décidé par
Hugo le 2026-12-05 : une adresse explicite, aucune déduction). Chez Prisma
Postgres, c'est la chaîne « connection pooling » coupée (serveur
`db.prisma.io` au lieu de `pooled.db.prisma.io`) : le pooler ne relaie pas
`LISTEN`. Lue par `optionalListenUrl`
(`apps/lfd-api/src/platform/config/env-readers.ts`, refuse ce qui n'est pas
`postgresql://…`). Le workflow `.github/workflows/deploy_lfd_api.yml` échoue
**avant tout déploiement** si le secret est vide ; l'API, elle, démarre sans
lui (`ListenUrlMissingError` : écoute éteinte, tout sujet poussé relit par
requête). Le démarrage ne dépend jamais de l'écoute.

**La connexion** : un seul `pg.Client` par instance, hors du pool Prisma, sur
le canal `cache_stamps` (`apps/lfd-api/src/platform/cache/pg-stamp-feed.ts`).
La porte `database-clients` (`dev-toolbox/gates/database-clients.mjs`) refuse
tout autre client de base hors de `platform/database/` et de ce fichier ; `pg`
est classé `network` (`lint/dependency-network-class.json`).

**L'état** (`apps/lfd-api/src/platform/cache/stamp-listener.ts`) :

- (re)connexion dans cet ordre : `LISTEN` **d'abord**, puis relecture de
  toutes les estampilles, puis seulement « saine » — dans l'autre ordre, une
  notification émise entre la relecture et le `LISTEN` serait perdue ;
- **saine** : un battement `SELECT 1` réussi sur la connexion d'écoute il y a
  moins de `HEALTHY_WINDOW_MS` (battement toutes les 10 s, délai 2 s, plus une
  demi-seconde de jeu). Le battement passe sur la connexion d'écoute parce
  qu'une connexion à moitié ouverte ne lève aucune erreur ;
- **douteuse** : battement manqué, erreur, fermeture ; reconnexion de 1 s
  doublée jusqu'à 30 s ; une alerte au journal si l'écoute n'est pas saine
  30 s après le démarrage ;
- une estampille connue ne fait que **monter**, comparée en `BigInt` (en
  chaîne, `"9" > "10"` ferait manquer une révocation).

**Les régimes** (`apps/lfd-api/src/platform/cache/cache-subjects.ts`) : un
sujet `pushed` prend l'estampille connue si l'écoute est saine, sinon relit
par requête ; `per-request` relit toujours.

**Sa propre écriture, d'une requête à l'autre**
(`apps/lfd-api/src/platform/cache/request-stamps.ts`) : après une écriture, la
première lecture d'un sujet `pushed` relit son estampille en base. Si
l'estampille connue est déjà ≥, rien ne reste ; sinon l'instance retient un
**minimum exigé** pour ce sujet, et toute requête relit en base jusqu'à ce que
la notification arrive ou qu'une relecture le montre atteint. Une écriture
étrangère au sujet ne laisse donc aucune marque durable.

**Visibilité** : Postgres ne délivre un `NOTIFY` qu'après la validation, et le
pooler mène à la même base primaire ; une relecture lancée après réception
voit la donnée validée. `apps/lfd-api/test/stamp-feed.e2e-spec.ts` l'éprouve
avec deux connexions distinctes.

### 2. Le sujet `staff`

Migration `20261205130000_le_staff_sous_estampille`, déclaration dans
`cache-subjects.ts`, régime `pushed` :

| Table                        | Colonnes suivies                                                                                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `staff_users`                | `id`, `first_name`, `last_name`, `email`, `job_title`, `role`, `role_key`, `status`, `auth0_id`, `invited_at` — **pas** `nav_prefs`, `phone`, `created_at`, `updated_at` |
| `staff_role_definitions`     | toutes                                                                                                                                                                   |
| `staff_permission_overrides` | toutes                                                                                                                                                                   |
| `staff_subject_aliases`      | toutes                                                                                                                                                                   |

`nav_prefs` s'écrit au fil des clics : le suivre ferait tout relire.
`apps/lfd-api/test/staff-access-stamp.e2e-spec.ts` éprouve qu'un rôle modifié
est vu à la requête suivante, que `nav_prefs` n'invalide rien et que la
première entrée fonctionne.

### 3. Ce qui passe par la mémoire

- **La résolution d'accès**
  (`apps/lfd-api/src/staff/permissions/prisma-staff-access.resolver.ts`) :
  garde la fiche lue **par `sub`**, avec son rôle et ses dérogations — la
  lecture, pas la décision. La décision (statut, invitation vivante, secours)
  se rejoue à chaque requête sur la fiche gardée. Ne se gardent pas : un `sub`
  introuvable, la recherche par e-mail du premier contact, l'écriture d'entrée
  (`recordEntry`), qui fait monter l'estampille.
- **L'index des auteurs**
  (`apps/lfd-api/src/staff/directory/infrastructure/staff-author-index.ts`) :
  toutes les fiches et tous les `sub`, une seule entrée sous le sujet `staff` ;
  un `sub` inconnu relit encore.
- **Le profil de `/admin/me`**
  (`apps/lfd-api/src/staff/directory/infrastructure/staff-profiles.ts`).

### 4. Ce qui reste

#### 4.1 La cloche — `staff_notifications` ✅ pour son numéro

- **Le numéro de la cloche** (`PrismaStaffNotificationsVersionReader`), que la
  porte des versions demande au plus toutes les 15 s : gardé sous
  l'estampille `staff-notifications`, poussée
  (`20261205160000_la_cloche_sous_estampille`). Aucune lecture tant qu'aucune
  notification n'arrive, ne disparaît ni n'est lue.
- **La cloche elle-même** (`GET /admin/notifications`,
  `GET /admin/me/notifications`) se relit quand ce numéro change : deux
  lectures par onglet, seulement au changement. Elle reste en base : la
  cloche personnelle filtre par les droits de la personne.

#### 4.2 `GET /admin/me` — mon profil ✅

Le profil (identité, rôle, dérogations) passe par `StaffProfiles`, gardé sous
l'estampille `staff`. Il reste **une** lecture par appel : `nav_prefs`, que
l'estampille ne suit pas. ⚠️ Le dépôt reste pour l'écriture : un agrégat se
charge pour être modifié, jamais depuis une mémoire.

#### 4.3 Les listes

- **Les accès en attente** (`staff/invitations/prisma-pending-staff-access.reader.ts`,
  `GET /admin/staff-access-pending`) : la liste des fiches invitées.
- **Les livreurs** (`staff/directory/infrastructure/prisma-staff-permission-holders.ts`,
  lu par la livraison : tournées, chauffeurs) : les fiches actives qui
  tiennent un droit, avec les définitions de rôle.

**Ce qui les débloque** : une liste peut se garder sous l'estampille du sujet
dont elle lit les tables — ici `staff`, déjà en place. Toute écriture du
staff la rend périmée, et c'est acceptable : le staff s'écrit rarement. Le
gain est petit (quelques lectures par affichage).

#### 4.4 Ce qui ne se garde jamais

- **Les dépôts d'agrégats** (`prisma-staff-role.repository.ts`,
  `prisma-staff-user.repository.ts`) : on charge un agrégat pour l'écrire,
  souvent dans une transaction.
- **Les destinataires d'une notification** (`prisma-staff-notice-recipients.ts`,
  `prisma-staff-notice-targets.ts`, `prisma-staff-notice-audience.reader.ts`) :
  lus au moment d'émettre une notification, rarement, et la justesse du
  destinataire prime.
- **Les écritures d'entrée** de la résolution d'accès (`recordEntry`).

## Reste à faire

- **L'état de l'écoute à la Santé** : `PgStampFeed` expose son état et ses
  issues paraissent dans l'onglet Cache (`STAMP_FEED_OUTCOMES`), mais
  « saine / douteuse / éteinte, depuis quand, combien de reconnexions »
  n'est pas affiché tel quel.
- Garder les deux listes du § 4.3 sous l'estampille `staff`.

## Questions ouvertes

- Le temps de délivrance d'une notification à travers Prisma Postgres n'est
  pas mesuré.
- L'e2e de visibilité ne reproduit ni le pooler de Prisma ni un réplica en
  retard (il n'y en a pas aujourd'hui).
- Une coupure d'écoute en production ne s'est jamais produite : le filet n'est
  éprouvé qu'en test.
