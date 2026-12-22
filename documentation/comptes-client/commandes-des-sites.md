# Les commandes des sites dans la boutique du principal

> **État : bâti et en production.** Demandé par Hugo le 2026-10-21 : « voir la
> page mes commandes avec les sites ». C'est la part COMMANDES du côté client
> des [sous-comptes](sous-comptes.md) ; la règle du rôle effectif est décrite
> dans [`entrer-dans-ses-sites.md`](entrer-dans-ses-sites.md), « Une seule requête de rôle effectif ».

## Partie 1 — l'explication simple

- **Le principal** voit dans « Mes commandes » ses commandes ET celles de ses
  sites, avec une colonne « Site » et un filtre par site. Il ouvre une commande
  d'un site et y fait les mêmes gestes qu'un membre du site : annuler, régler,
  signaler un problème, télécharger le bon (Hugo, 2026-10-21 : « lecture et
  gestes »). Depuis le 2026-11-27 (Hugo), tout membre accepté du principal en
  hérite, quel que soit son rôle — plafonné à `admin` dans le site.
- **Un site** ne voit que ses commandes, y compris celles que le principal a
  passées pour lui. Ni les commandes des autres sites, ni celles du principal.
- Chaque ligne dit **qui a passé la commande** : « passée par Prénom N. » ou
  « par l'équipe ».
- **Détacher un site coupe** : le parent est relu à chaque requête.

```mermaid
flowchart TD
  P["Membre accepté du principal (actif)"] -->|"Mes commandes"| L["commandes du principal + de ses sites actuels"]
  P -->|"geste sur une commande d'un site"| A["accessToOrder : rôle effectif dans la société de la commande"]
  S["Membre d'un site"] -->|"Mes commandes"| LS["commandes du site seulement"]
  A --> G["détail, bon, PDF, règlement, abandon, annulation, signalement"]
```

## Partie 2 — technique

### Deux murs

- **`OrderGuardReader.roleOf`** reste la membership PROPRE : il garde la
  passation, le devis, la passation par l'équipe et l'entrée de la liste.
  Commander pour un site depuis le principal n'en fait pas partie.
- **`OrderAccessReader.accessToOrder(userId, order)`**
  (`apps/lfd-api/src/lafoliecoffee/orders/domain/ports/order-access.reader.ts`,
  adaptateur `orders/infrastructure/prisma-order-access.reader.ts`) porte
  l'héritage, pour les gestes sur une commande EXISTANTE : détail, bon, PDF,
  règlement, abandon, signalement
  (`contact/infrastructure/order-reportable-order.reader.ts`). Il lit
  `readCompanyStanding`
  (`lafoliecoffee/shared/company-standing/infrastructure/read-company-standing.ts`),
  la seule requête du rôle effectif : membership propre qui ouvre, ou
  membership ACCEPTÉE au principal ACTUEL, principal `active`, site non
  suspendu. Une invitation non acceptée au principal n'ouvre rien sur les
  sites. La combinaison des deux rôles est `effectiveRole`
  (`shared/company-standing/domain/effective-role.ts`).

Tout geste futur sur une commande existante passe par `accessToOrder`.

Restent sur leur propre mur, et c'est voulu : factures et impayés (le principal
ne voit pas les factures d'un site), RIB et mandat, abonnements.

### La société d'un geste

Pour un geste sur une commande existante, la société qui fait foi est celle de
la COMMANDE, jamais l'espace de travail : le signalement prend l'audience et le
`companyId` sur la commande (`ReportOrderProblemCommand` ne reçoit pas de
société). Les routes `/orders/:id/…` ne lisent pas `ActingCompany`.

### L'annulation par le principal

Le mur d'annulation (`CancellingMemberReader.standingOn`) applique ses
conditions à la chaîne effective : société de la commande `active`,
rattachement propre accepté, ou membre accepté d'un principal `active`. Un site
suspendu se lit mais ne s'annule pas.

Quand c'est le principal qui annule, le fait `order.cancelled` porte
`cancelledFromPrincipal` ; le courriel au site dit « annulée par [Prénom N.],
du compte principal [enseigne] » (Hugo, 2026-10-21), et le journal staff le
porte aussi. Une annulation par un membre du site garde son texte.

### La liste

`GET /companies/:companyId/orders?site=…` → `CompanyOrderListItemView`
(`packages/contracts/shop/src/company-orders.ts`) : `CustomerOrderView` +
`site` (`null` pour la société listée) + `author` (`team` ou nom du client,
lu sur `placed_by_user_id`, un fait figé).

Port `CompanyOrderListReader` (`orders/domain/ports/company-order-list.reader.ts`),
adaptateur `orders/infrastructure/prisma-company-order-list.reader.ts`. Le mur
est DANS le `where` (`orders/infrastructure/company-order-wall.ts`,
`companyOrderWallOf`) : la société listée, OU une société dont elle est le
parent actuel et où le demandeur hérite (`inheritedSiteWhere`). Le filtre de
site et celui des jours s'ajoutent en `AND` : ils ne peuvent que rétrécir. La
liste n'a ni pagination ni `count` ; une pagination devra reprendre le même mur.

Éprouvé par `apps/lfd-api/test/site-orders-from-principal.e2e-spec.ts`.

### La boutique

- `client/mes-commandes/client-order-history.service.ts` lit la liste ; le
  filtre est relu au serveur (`?site=`) ; les choix de sites sont ceux de la
  dernière liste NON filtrée, pour que filtrer ne les fasse pas disparaître.
- La colonne « Site » et le filtre (`fold-listbox` : « Tous les sites », le
  principal, chaque site) n'apparaissent que si la liste nomme des sites : la
  donnée décide, aucun rôle n'est lu.
- L'auteur se lit sous la référence de chaque ligne ; le site figure sur la
  carte de suivi et dans le tiroir de détail.

## Reste à faire

- Afficher au site, dans le suivi de la commande, la mention « annulée par …
  du compte principal » : aucun champ du contrat client ne la porte ; elle vit
  dans le courriel et le journal staff.
