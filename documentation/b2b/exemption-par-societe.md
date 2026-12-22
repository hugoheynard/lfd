# L'exemption d'une fonctionnalité par société

> **État : bâti et en production.** Décidé par Hugo le 2026-11-27 : « en prod
> l'exemption concernera la company, pas un membre ». Seule clé concernée :
> `orderPlanner`, le
> [planificateur de commandes](../commandes/planificateur/plan-planificateur-de-commandes.md).
> L'ensemble des accès aux fonctionnalités est décrit dans
> [`architecture-feature-flags.md`](architecture-feature-flags.md).

## Partie 1 — l'explication simple

Une fonctionnalité fermée pour tous peut s'ouvrir à quelques-uns : c'est une
**exemption**. Pour le planificateur, l'exemption vise **un client**, c'est-à-dire
une société : tous ceux qui agissent pour elle le voient, et personne d'autre.
L'équipe l'accorde depuis l'écran « Accès aux fonctionnalités ».

L'accès se juge **dans l'espace où l'on agit** : la même personne peut voir le
planificateur dans l'espace d'une société exemptée et ne pas le voir dans un
autre. Exempter un principal n'ouvre pas ses sites, et exempter un site n'ouvre
ni son principal ni ses frères.

```mermaid
flowchart LR
  S["Staff : Accès aux fonctionnalités"] -->|"exempte la société X"| E["feature_access_company_exemptions"]
  P["Une personne agit pour X<br/>(espace déclaré, vérifié par le serveur)"] --> R["accès au planificateur ?"]
  E --> R
  R -->|"ouvert"| A["menu, page et routes du planificateur"]
```

## Partie 2 — technique

### Le catalogue dit par quoi une clé s'exempte

`FEATURE_CATALOGUE` (`packages/contracts/shared/src/feature-access.levels.ts`)
porte `exemptBy?: "email" | "company"` ; absent, la clé n'est pas exemptible.
`orderPlanner` y est `exemptBy: "company"`, et c'est la seule clé exemptible
par société. Le chemin par adresse e-mail prouvée (`feature_access_exemptions`)
reste en place pour une clé qui se testerait avant toute société.

### La table

`public.feature_access_company_exemptions`
(`apps/lfd-api/prisma/schema/public/feature-access.prisma`) : clé primaire
`(key, company_id)`, `company_name` figé à l'ajout, auteur figé (`created_at`,
`created_by_staff_id`, `created_by_name`, `created_by_role`), sans clé
étrangère ni colonne nullable. Les colonnes de l'auteur staff sont au registre
RGPD (`documentation/legal/rgpd-registre.json`) ; `company_id` et
`company_name` désignent une personne morale, hors registre.

Le retrait **supprime la ligne**, comme pour les exemptions par adresse ; le
fait du journal garde qui, quoi et quand. Une société inconnue ou archivée est
refusée à l'ajout.

### Le domaine et l'adaptateur

Dans `apps/lfd-api/src/lafoliecoffee/feature-access/` :

- `domain/feature-company-exemption.ts` — l'exemption d'une société ;
- `domain/feature-level-resolution.ts` — le niveau résolu : exempté (adresse
  prouvée ou société de l'espace, selon `exemptBy`), sinon le niveau global ;
- `infrastructure/prisma-feature-company-exemption.repository.ts`,
  `prisma-exemption-company.lookup.ts`, `prisma-exemptible-companies.reader.ts`
  (les sociétés proposées à l'écran) ;
- `http/admin-feature-access.controller.ts` — ajouter, retirer, lister.

### Où l'accès se juge

`GET /me` calcule ses niveaux sans l'en-tête d'espace, une fois par
chargement : il ne peut pas dire si l'espace affiché est exempté. Il sert donc
le niveau **global** d'`orderPlanner`, sans exemption
(`lafoliecoffee/account/http/me.controller.ts`).

- **Serveur** : le port `PlannerAccess` (`recurring/channels/commerce/planner-access.ts`),
  implémenté par `feature-access/infrastructure/feature-access-planner-access.ts`,
  répond pour la société du mur (`recurring/planned/application/services/planner-wall.ts`,
  `@ActingCompany`, qui refuse une société que la personne n'atteint plus).
  Ouvert si le niveau global est `open`, ou si la société est exemptée.
- **Lecture** : `GET /planner/access` → `{ open: boolean }`
  (`recurring/planned/http/planner.controller.ts`,
  `get-planner-access.handler.ts`) ; un particulier reçoit `false`, pas un 403,
  puisque le menu la lit dans tous les espaces.
- **Boutique** : `client/planner/planner-access.store.ts` la lit par la brique
  `client/context-keyed/` (rangée par espace, relue au changement d'espace) ;
  le menu (`client/nav/client-nav.service.ts`) et la garde
  (`client/planner/planner-open.guard.ts`) lisent ce même magasin.
- **Back-office** : `admin/feature-access/` — pour une clé `company`, un
  sélecteur de société non archivée et la liste des sociétés exemptées
  (`feature-access-cards.ts`).

### Les lignes par adresse d'une clé passée à la société

La production n'a jamais porté d'exemption `orderPlanner` par adresse. Ailleurs,
une telle ligne est sans effet : l'écran la montre « ignorée, sorte retirée »,
et le staff la supprime.
