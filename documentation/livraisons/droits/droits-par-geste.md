# Des droits par geste, et des rôles réglés à l'écran

Hugo, le 2026-10-01 : « `b2b_orders` doit être découpé en actions granulaires,
et il faut que j'arrête de hardcoder des bouts de rôle dans la base, ça doit
être du paramétrage admin ». La feuille de réglage qu'on applique à l'écran
est [`tableau-droits-livraison.md`](tableau-droits-livraison.md) ; le stockage
et la résolution des droits,
[`../../droits-et-permissions/stockage-et-resolution-des-droits.md`](../../droits-et-permissions/stockage-et-resolution-des-droits.md).

## Partie 1 — l'explication simple

Un droit est une **ressource** et un **niveau** (lire, ou écrire — écrire
emporte lire). Une ressource nomme un **geste** de l'équipe : passer une
commande pour un client, tenir la fiche d'atelier, coliser, remettre au
comptoir, tenir la procédure d'une adresse. Ainsi un poste reçoit ce dont il
a besoin, et rien d'autre.

- **Qui a quel droit se règle à l'écran** (`/admin/staff-roles`), rôle par
  rôle, avec des dérogations par personne sur sa fiche (« Hérite / Autorisé /
  Refusé », droit effectif affiché).
- **Une migration ajoute une ressource, jamais un droit à un rôle.** Une
  ressource neuve s'accorde à l'admin à l'écran tant que l'admin n'est pas
  calculé ; seule la fiche racine les résout toutes d'office.
- Un onglet ouvert garde l'ancien jeu de droits jusqu'au rechargement de la
  page (et le cache serveur, 30 s) : « rechargez la page » est la consigne.

## Partie 2 — technique

### DG-D1 — Les ressources par geste

| Ressource               | Ouvre                                                                                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `b2b_orders`            | les commandes du commerce : liste, détail, bon, traçabilité tarifaire, rappel de retrait, le catalogue vendable et l'historique d'un client                                                          |
| `b2b_place_order`       | passer une commande pour un client (`POST admin/orders`), son devis (`POST admin/orders/quote`, qui sert aussi le simulateur de tarification), son brouillon (`admin/order-drafts`) ; écriture seule |
| `production_plan`       | l'état de la journée, le lot du jour, le prévisionnel, le compte à produire                                                                                                                          |
| `production_count_stop` | arrêter et rouvrir le plan ([`../../fournil/arret-du-plan.md`](../../fournil/arret-du-plan.md))                                                                                                      |
| `production_worksheet`  | la fiche d'atelier, la reprise d'une journée, les contenants du four                                                                                                                                 |
| `production_packing`    | le colisage (`packing/http/*`), la fiche derrière le QR, le panneau « Bacs »                                                                                                                         |
| `handover_counter`      | la file de retrait, la remise, le scan                                                                                                                                                               |
| `delivery_procedures`   | les procédures de livraison côté staff ([`../clientele/procedure-de-livraison.md`](../clientele/procedure-de-livraison.md))                                                                          |

- `admin/production/version` s'ouvre à **n'importe laquelle** des ressources
  du fournil (`@RequireAnyPermission`) : un numéro technique dont tout poste a
  besoin. `GET admin/orders/day-version` accepte aussi `handover_counter:read`,
  pour que le poste de retrait relise sa file.
- Le panneau « Bacs » et la proposition de colisage s'ouvrent à
  `production_packing:write` **ou** `delivery_loading:write` ; la fiche d'un
  bac et les tournées vues du poste, à la lecture de l'un ou de l'autre. On
  élargit la porte, on ne fusionne aucun droit : chaque ressource n'a qu'une
  source, et une dérogation ne peut entrer en collision avec aucune autre.
- Le préfixe (`b2b_*`, `production_*`, `delivery_*`, `handover_*`) nomme
  l'**outil** du geste (« la ressource porte son OUTIL »,
  `packages/contracts/backoffice/src/staff-access.ts`), pas le bloc de `src/`
  qui sert la route : `production_plan` garde aussi des routes de
  `lafoliecoffee/orders/` (`admin-production.controller.ts`),
  `delivery_procedures` une de `lafoliecoffee/account/`.
- Le rail du back-office suit : **Exploitation** (dès qu'une de ses vues est
  visible), **Fournil** (`production_worksheet:read`), **Colisage**
  (`production_packing:read`), **Comptoir** (`handover_counter:read`, ou
  `b2b_counter:read` avec `b2b_place_order:write`)
  (`shared/workspace-rail/workspaces.ts`). Chaque atterrissage a son entrée
  dans `LANDINGS` (`auth/permission.guard.ts`).

### DG-D2 — Une migration n'accorde rien

La porte `no-role-grants-in-migrations` (`dev-toolbox/gates/no-role-grants-in-migrations.mjs`)
refuse `staff_role_definitions` et `staff_permission_overrides` dans tout
`migration.sql`, avec une seule exception datée : la bascule
`20261001130200_la_bascule_des_droits_par_geste` (CLAUDE.md § 3). Cette
bascule a donné, depuis l'état de la base et non depuis une liste écrite, à
chaque rôle qui tenait `b2b_orders` les ressources qui en sortaient, au même
niveau, et à chaque rôle qui tenait `b2b_companies` la ressource
`delivery_procedures` ; chaque dérogation a été recopiée une pour une, `deny`
compris (un `deny` qui cesse de jouer est un élargissement silencieux) —
`test/gesture-rights-switchover.e2e-spec.ts`.

### DG-D4 et DG-D5 — `ROLE_GRANTS` n'est qu'une graine

`staff_users.role_key` est `NOT NULL` (`20261001130000_la_cle_de_role_est_obligatoire`),
et `held-role.ts` (`staff/permissions/infrastructure/`) ne retombe plus sur
`ROLE_GRANTS` : aucun droit ne vient du code. `ROLE_GRANTS` sème la base des
e2e (`legacyRoleSeeds()`, appelé par `test/e2e-harness.ts`) et, à la main, la
base de dev (`pnpm --filter lfd-api db:seed:roles`, `src/dev/seeding/roles.seed.ts`) ; les
tests qui figeaient « une migration accorde » ont été réécrits sur une
graine valide (`test/staff-role-seed.e2e-spec.ts`).

### DG-D6 — Le livreur naît à l'écran

Pas de migration de rôle : « Livreur » est un rôle créé à l'écran avec
`delivery_driving` et `delivery_doorstep`
([`../livreur/app-coursier-ma-tournee.md`](../livreur/app-coursier-ma-tournee.md), MT-D1 v2).
L'e2e `delivery-driver-role` sème son rôle lui-même (`test/delivery-driver-scene.ts`).

### DG-D7 — Le réglage d'Hugo

[`tableau-droits-livraison.md`](tableau-droits-livraison.md) est la feuille
qu'Hugo applique à l'écran ; rien de ce réglage n'est dans le code.

### DG-D8 — La procédure masquée

La feuille de route sert la procédure seulement à qui lit
`delivery_procedures:read` ; le carnet d'adresses masque de même
`procedureStepCount` ; le panneau « Procédure » de la fiche client suit
`delivery_procedures`.

### DG-D9 — Les dérogations à l'écran

Sur la fiche d'un membre du staff : `PATCH /admin/staff-users/:id` sous
`staff_access`, grille « Hérite / Autorisé / Refusé », droit effectif par
`resolveHeldRole`, fait `staff_user.overrides_changed`
(`test/staff-access.e2e-spec.ts`).

### Les tests

`test/gesture-rights.e2e-spec.ts` (chaque route sous son geste),
`test/gesture-rights-switchover.e2e-spec.ts` (la bascule et la recopie des
dérogations), `staff/permissions/__tests__/prisma-staff-access.resolver.spec.ts`,
et côté écran `auth/__tests__/permission.guard.spec.ts` et
`__tests__/app.routes.spec.ts`.

## Reste à faire

- **L'admin calculé** : le rôle `admin` ne résout pas encore tout par calcul ;
  une ressource neuve doit lui être accordée à l'écran. Ce calcul croise la
  garde anti-verrouillage (`keepsDirectory`, `staff-access.policy.ts`) et
  ferait de `"admin"` une clé magique : il demande son propre plan.
- **Après le réglage à l'écran, la bascule n'est plus réversible** :
  revenir à `b2b_orders` seul ne se ferait plus automatiquement.
