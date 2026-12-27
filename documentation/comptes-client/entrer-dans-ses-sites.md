# Le détenteur d'un compte principal entre dans ses sites

> **État : bâti et en production** (lot S6 de [`sous-comptes.md`](sous-comptes.md)).
> Décrit le code vérifié le 2026-12-25. Frontière de sécurité : le mur tenant
> et la résolution d'accès. La part « commandes » est dans
> [`commandes-des-sites.md`](commandes-des-sites.md).

## Partie 1 — l'explication simple

Un compte **principal** (une holding, un groupe) a des **sites** (ses
sous-comptes). Une personne membre du principal peut **entrer** dans chacun de
ses sites depuis la boutique, sans y être invitée : elle y a le rôle qu'elle a
au principal, plafonné à `admin`. Une fois dans le site, elle commande **comme
le site** : son payeur, son prix, ses adresses, son heure limite.

L'héritage ne va que dans un sens : un membre d'un site ne voit **ni** le
principal **ni** les sites frères. Il se coupe dès la requête suivante quand le
site est détaché, quand le principal n'est plus actif ou quand le site est
suspendu.

Le **détenteur** du principal voit en plus, dans le site, ses factures, ses
impayés et sa carte RIB (Hugo, 2026-10-23, Q1) ; un `admin` hérité, non. Ni
l'un ni l'autre ne gère le RIB ni le mandat d'un site, ni ne fait un geste
réservé au détenteur du site (transfert, second détenteur).

Une personne du principal **aussi rattachée en direct** à un site n'y vaut
jamais moins qu'au principal, plafonné à `admin` (Hugo, 2026-12-25) : le
détenteur ou l'`admin` du principal ajouté en « commandes » à un site y est
`admin`, et y lit donc les factures. Le rôle enregistré ne change pas : la règle
se calcule à chaque lecture, et tombe avec le rattachement au principal. Le RIB
et le mandat, eux, ne se gèrent que par le rôle enregistré dans le site.

```mermaid
flowchart LR
    P[Principal] -->|membre| M((Personne))
    M -->|rôle hérité, plafonné admin| S1[Site A]
    M -->|rôle hérité, plafonné admin| S2[Site B]
    S1 -. jamais .-> P
    S1 -. jamais .-> S2
```

**L'espace par défaut ne change pas** : « le seul rattachement sert d'office »
ne compte que les rattachements **propres**. Entrer dans un site passe toujours
par le sélecteur d'espace, qui le déclare ; un principal qui n'avait qu'un
rattachement garde son prix sans rien déclarer.

## Partie 2 — technique

### Une seule requête de rôle effectif

- `apps/lfd-api/src/lafoliecoffee/shared/company-standing/` :
  `domain/effective-role.ts` (`effectiveRole` : max du rôle propre et du rôle
  du principal plafonné à `admin`), `domain/standing-role.ts` (les gestes),
  `domain/company-standing.ts` (dont `billingReadingRole`, Q1), et
  `infrastructure/read-company-standing.ts` (`readCompanyStanding`,
  `inheritedSiteWhere`, `readReachableSites`). Conditions tenues dans la
  requête : rattachement accepté, principal **actif**, site lié au principal,
  site non suspendu.
- Tous les lecteurs de rôle la lisent : `PrismaMembershipReader` (les
  handlers de `account/`), la garde de passation et de devis, l'accès aux
  commandes des sites, l'annulation, le mur des commandes, les impayés
  (`accounting/infrastructure/prisma-unpaid-access.reader.ts`), le compte
  bancaire (gestes, et lecture :
  `payments/infrastructure/prisma-bank-account-reading-guard.ts`), la
  conversion de fidélité, les alertes.
- 🔴 **La porte `company-role-readers`**
  (`dev-toolbox/gates/company-role-readers.mjs`, décidée par Hugo le
  2026-10-23) refuse toute lecture de rôle d'une personne dans une société hors
  de cette requête, en nommant la requête à utiliser.

### La saisie par l'équipe

`GET /admin/companies/:companyId/members` et le client du Comptoir
(`GET /admin/counter/customers/:companyId`) rendent aussi les personnes du
principal, avec `via` (le principal) et leur rôle hérité : la passation les
accepte au nom du site, la liste « Commande portée par » les propose donc.
`readSiteHeirs` (`company-standing/infrastructure/read-site-heirs.ts`) les lit
par la même règle, `standingFromRow` ; un compte désactivé n'y est pas. Qui est
aussi rattaché en direct n'apparaît qu'une fois. Preuve :
`apps/lfd-api/test/site-order-bearers.e2e-spec.ts`.

### Le `Principal` et la société servie

- `Principal.reachableCompanyIds` (`apps/lfd-api/src/platform/auth/principal.ts`)
  à côté de `memberships`, calculé par le résolveur du client.
- `resolveCompany` (`platform/auth/resolve-company.ts`) sert un site atteint
  **s'il est déclaré** par l'en-tête d'espace ; la société par défaut ne compte
  que les rattachements propres.
- `PATCH /me/nav-prefs` admet un site atteint comme espace mémorisé.

### Ce que sert `GET /me`

`AccountView.reachableSites: ReachableSiteView[]`
(`packages/contracts/shared/src/account.ts`) :
`{ company: CompanyView; via: { companyId, name }; canReadBilling }`.
`company` a la forme exacte d'une société propre (même mapper,
`account/infrastructure/company-view.mapper.ts`) et son `role` est le rôle
**effectif** ; `canReadBilling` porte Q1, que le rôle ne peut pas dire (il vaut
`admin` dans les deux cas). Les fiches sont lues en une requête par lot.

`AccountView.companies` porte aussi le rôle **effectif** (`standingsAmongOwn`,
sans requête de plus : le principal est dans la même liste), avec
`canReadBilling` et `canManageBank`, jugés par `readsBilling` et `managesBank`
de `company-standing.ts`. La fiche du client au back-office montre, elle, le rôle
**enregistré**.

### La boutique

- `ClientWorkspace` (`apps/lfc-ecommerce-frontend/src/app/client/client-workspace.service.ts`)
  propose le perso, les sociétés propres, puis les sites (`WorkspaceOption.via`).
  Un site mémorisé est l'espace, déclaré par l'intercepteur existant ; sa
  `CompanyView` est la société de l'espace pour toute la boutique.
- Un site absent du `/me` suivant fait retomber l'espace sur la règle par
  défaut.
- `ClientCompany.readsBilling` (par `canReadBilling` : factures, carte RIB) et
  `ClientCompany.managesBank` (par `canManageBank` : RIB et mandat jamais gérés
  par héritage) — `client/client-company.service.ts`.

### Les courriels

Les avis « aux membres » d'un site vont à ses rattachements **propres** :
l'héritier ne les reçoit pas. Les avis au principal
(`lafoliecoffee/sub-account-notices/`) se règlent par principal, côté staff
seulement (`/admin/companies/:id/sub-account-notices`).

### Tests

`company-standing.spec`, `standing-from-row.spec`, `resolve-company.spec` ;
e2e `apps/lfd-api/test/company-standing-readers.e2e-spec.ts` (pour chaque
lecteur : l'héritier entre, un frère non, un membre de site n'entre pas au
principal, plus rien après détachement ou principal inactif),
`company-standing-workspace.e2e-spec.ts` (R4 : le prix servi sans en-tête ne
change pas pour un principal existant) et `site-orders-from-principal.e2e-spec.ts`.

## Questions ouvertes

- Un site suspendu ferme l'héritage, **lecture comprise** ; les commandes des
  sites (`commandes-des-sites.md`) le laissaient lire. À confirmer par Hugo.
- La page client d'un sous-compte n'a aucun réglage des courriels ; l'héritier
  ne reçoit pas ceux des membres du site. À trancher par Hugo s'il le veut.
- Les gestes d'équipe côté client (inviter, détenteur, rattacher un site)
  n'existent que côté staff ; ils feront un lot à part.
