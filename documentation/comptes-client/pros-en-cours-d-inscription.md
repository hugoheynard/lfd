# Les pros en cours d'inscription

> **État : bâti et en production.** Décidé par Hugo le 2026-11-05 : « le seul
> truc qu'on ne peut pas faire sur un pending, c'est au compte ». La société
> suspendue a sa propre doc :
> [`plan-suspendue-au-prix-pro.md`](plan-suspendue-au-prix-pro.md) (une
> suspendue est toujours servie au prix pro).

## Partie 1 — l'explication simple

Une société qui vient de s'inscrire attend la validation de l'équipe : elle
est **en attente** (`pending`). Elle est **pro partout** : prix pro,
mercuriale, remise de retrait des pros, frais de livraison pros, CGV pro,
contact et affichage de la boutique en pro. Elle **commande**, par carte. La
seule chose qu'elle ne peut pas faire est régler **au compte** : le crédit
attend la validation commerciale (« si il paye à carte, on ne refuse pas un
client », Hugo, 2026-11-05).

| Statut de la société agissante | Commande au nom de la société | Moyen         | Tarif  |
| ------------------------------ | ----------------------------- | ------------- | ------ |
| `active`                       | oui                           | carte, compte | pro    |
| `pending`                      | oui                           | carte seule   | pro    |
| `suspended`                    | oui                           | carte seule   | pro    |
| `counter_opened`               | oui                           | —             | pro    |
| `terminated`                   | **non** — refus nommé         | —             | —      |
| aucune (espace perso)          | en particulier                | carte         | public |

Une société close refuse la commande : « Ce compte est clos. Contactez-nous. »
La personne peut toujours commander en particulier, dans son espace perso.

Une promotion qui vise « les pros » inclut les sociétés en attente ; celle qui
vise « pros actifs » les exclut, par choix de qui la crée.

Les commandes déjà passées ne bougent pas : prix, audience et CGV sont figés à
la passation. La validation (`pending → active`) ne réévalue rien, elle ouvre
seulement « au compte » pour les commandes suivantes.

## Partie 2 — technique

### Une seule décision « pro ou pas »

`companyServiceOf(status)` (`apps/lfd-api/src/lafoliecoffee/catalog/domain/company-service.ts`)
rend `pro` pour `active`, `pending`, `suspended` et `counter_opened`, `closed`
pour `terminated`, `public` sans société lue ; `servedCompanyServiceOf` y
ajoute la suppression (`isCompanyClosed`). La décision se prend une fois, dans
`CatalogViewers` (`catalog/application/catalog-viewers.service.ts` :
`forCompany`, `forBilling`, `forKeptLines`), sur le statut relu en base à
chaque requête par `readServedCompany`
(`lafoliecoffee/shared/company-standing/`, port
`catalog/domain/ports/served-company.reader.ts`), dans la même requête que
les porteurs de réservation (`read-reservation-holders.ts`). Aucun appelant
ne relit le statut : rayon, devis, passation, habituels, suggestions, « achetés
avec » et liste staff des SKU la suivent.

Le tarificateur reçoit la **société de tarification** (`pricingCompanyOf(viewer)`,
`catalog/domain/catalog-viewer.ts`) et jamais le `companyId` brut : une
société servie au public ne charge ni mercuriale ni tarif de canal.

La passation au nom d'une société close est refusée par
`CompanyClosedOrderRefusedError`
(`catalog/domain/errors/company-closed-order-refused.error.ts`, 409).

Éprouvé par `apps/lfd-api/test/served-company-status.e2e-spec.ts`.

### L'audience

`audienceOf` (`packages/contracts/shared/src/customer-audience.ts`) rend `b2b`
pour toute société qui n'est pas `terminated`, `b2c` sans société. Une seule
fonction, lue par le serveur (qui décide) et par la boutique
(`client-audience.service.ts`, qui n'affiche que ce que le serveur
appliquera). Ses lecteurs : le devis, la composition, la caisse, les points de
retrait (`CustomerAudiences`), le contact, l'annonce de retrait, l'affichage
de la boutique et la saisie du back-office. `mail-copy` a un `audienceOf`
homonyme sans rapport (l'audience d'un texte).

### « Au compte »

Réservé à `active` par construction (`accountStanding`,
`orders/application/services/order-settlement.ts`) : aucun réglage ne peut
l'ouvrir. Un site dont le payeur suivi n'est pas actif est refusé
(`orderPayerOf`, `orders/domain/services/order-payer.ts`,
`OrderPayerNotActiveError`) ; les réservations héritées d'un principal non
actif restent fermées.

### Les promotions

`pros_active` et `everyone_but_active_pros` se lisent sur le **statut**
(société active ou suspendue), pas sur l'audience
(`promotions/domain/promotion-targeting.ts`, `audienceAdmits`) : une
promotion « pros actifs » n'admet pas une société en attente. `pros_pending`
lit aussi le statut.

L'annonce de la remise de retrait garde un acheteur type `b2bPending`
(`promotions/domain/pickup-discount-announcement.ts`) : l'annonce `b2b` est
calculée pour une société active, et lui lire `b2b` annoncerait une remise
« pros actifs » que la caisse ne retire pas. La boutique choisit l'annonce par
`pickupAnnouncementOf(statut)`.

### Outillage

`dev-toolbox/audits/suspended-companies.mjs` liste les sociétés suspendues.

## Reste à faire

- L'écran de révision d'une commande au back-office propose le coursier pro
  pour une commande passée avant que les sociétés en attente deviennent pro,
  et le serveur la refuse.

## Questions ouvertes

- Il n'existe pas de refus d'une inscription : `activate` exige `pending`,
  `terminate` exige `active`, `suspended` ou `counter_opened`
  (`account/domain/entities/company.ts`).
  Une demande refusée reste `pending`.
