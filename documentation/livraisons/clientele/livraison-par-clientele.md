# La livraison, par clientèle

## Partie 1 — l'explication simple

La boutique sert deux **clientèles** : les **pros** (une société agit) et les
**particuliers** (un visiteur, ou une personne dans son espace perso). L'équipe
décide, dans E-commerce LFC › Réglages › Livraison, à laquelle des deux la
livraison est proposée : deux cases, **B2B** et **B2C**, enregistrées par un
bouton, avec un avertissement avant de retirer une clientèle.

- Une clientèle fermée ne voit plus la porte du coursier : la carte « On vous
  l'apporte » reste à sa place, grisée, marquée « Bientôt ».
- Si une demande passe quand même (un écran resté ouvert, un appel direct), le
  serveur la refuse, au devis comme à la commande : « La livraison n'est pas
  proposée pour cet espace. Choisissez le retrait. »
- L'équipe qui saisit une commande suit la même règle que le client (Hugo,
  2026-09-15 : « même règle pour tous ») : « Coursier » est grisé quand la
  livraison est fermée à la clientèle de la société.
- Ce réglage est **la seule clé** de la livraison : il n'y a pas de seconde
  clé pour les particuliers (Hugo, 2026-10-09 : deux réglages pour une même
  porte se contredisaient).

La **remise d'un point de retrait**, qui se réglait elle aussi par clientèle,
est devenue une promotion : [`../../promotions/promotions.md`](../../promotions/promotions.md)
(Partie 1, « Remise d'un point de retrait », et § 2.17).

```mermaid
flowchart LR
  R["requête : visiteur, perso ou société"] --> A["audienceOf : b2b ou b2c"]
  S["Réglages › Livraison : B2B, B2C"] --> D["deliveryOpenTo"]
  A --> D
  D -->|ouverte| OK["la porte du coursier, le devis, la commande"]
  D -->|fermée| NO["porte grisée, refus 409 au serveur"]
```

## Partie 2 — technique

### La clientèle d'une requête : `audienceOf`

`packages/contracts/shared/src/customer-audience.ts`, une seule fonction lue
par le serveur (qui décide) et par la boutique (qui n'affiche que ce que le
serveur appliquera, `client/client-audience.service.ts`). Elle se **déduit**
de ce que le serveur résout, jamais d'un corps ni d'un en-tête :

- **B2B** pour une société agissante qui n'est pas close : `active`,
  `suspended` et `pending` (Hugo, 2026-11-05 : « le seul truc qu'on ne peut pas
  faire sur un pending, c'est au compte » —
  [`../../comptes-client/pros-en-cours-d-inscription.md`](../../comptes-client/pros-en-cours-d-inscription.md) § 0) ;
- **B2C** sans société agissante (visiteur, espace perso) et pour une société
  `terminated`.

### Le réglage : `DeliveryAvailability`

- Table `delivery_settings` (modèle `DeliveryAvailability`,
  `prisma/schema/public/settings.prisma`, migration additive
  `20260915200000_remise_et_livraison_par_clientele`), **une ligne** à clé
  naturelle `delivery` : `open_to_b2b`, `open_to_b2c`, l'instant du geste lu
  du `Clock`, et son auteur figé (fiche staff). La même ligne porte le mode
  créneau / échéance (`window_mode`,
  [`../fenetres-de-livraison.md`](../fenetres-de-livraison.md)) et les deux
  marges de production.
- **Ligne absente = ouverte aux deux**, sans semis ; la vue rend alors
  `updatedAt: null`, `updatedBy: null`.
- Propriétaire : `apps/lfd-api/src/lafoliecoffee/delivery-availability/`.
  Routes `GET` et `PATCH admin/delivery-availability`
  (`@AdminSurface("delivery_availability")`), `GET delivery-availability`
  public. Fait journalisé `delivery_availability.updated`, classé sous
  `commandes` (`growth/domain/activity-module.ts`).
- Contrats : `packages/contracts/backoffice/src/delivery-availability.ts`,
  `packages/contracts/shared/src/delivery-availability.values.ts`
  (`deliveryOpenTo`, sans zod, pour que la boutique le lise au démarrage).

### Le refus, à un seul endroit

`CartAdjustments.deliveryRoute(codePostal, audience)`
(`orders/application/services/cart-adjustments.service.ts`) lève
`DeliveryClosedForAudienceError` (`BusinessError`, 409,
`orders/domain/errors/order-errors.ts`) avant de résoudre la zone, au devis
comme aux deux passations (`POST /orders`, `POST /shop/orders`). Un seul
message, sans condition : aucun chemin qui le lève ne connaît les
rattachements, donc aucun ne pourrait composer « basculez sur votre
société ». Le devis de la boutique montre ce refus au lieu de garder
l'ancien décompte.

### Les écrans

- **Back-office** : E-commerce LFC › Réglages › Livraison
  (`b2b/reglages/delivery-availability-page/`, la carte
  `delivery-audiences-card/`, puis les zones). L'écran de commande staff tient
  la clientèle du statut de la société (`audienceOf`), comme le serveur, et
  dit la raison quand « Coursier » est grisé (`acheminement-commande`).
- **Boutique** : `OrderDoors.deliveryOpen` (`client/shop/order-doors.ts`)
  applique `deliveryOpenTo(réglage, clientèle)`, la règle du devis et de la
  commande ; un mode « livraison » mémorisé devenu interdit s'efface
  (`order-context.store.ts`) ; les préférences d'acheminement de Mon compte
  lisent le même réglage (`mon-compte/preferences/`). Tant que le réglage
  n'est pas lu, il vaut son défaut ouvert, et le serveur garde le refus.

### Ce que le réglage ne fait pas

- Pas de clientèle par zone, ni de livraison par point.
- Une commande passée ne se recalcule pas.
- Pas de lien avec `PickupAccess` (`public` / `pro`, les créneaux d'un point
  de retrait) : deux oppositions voisines, pas la même.

## Reste à faire

- **La livraison accordée avant l'activation** d'une société :
  [`todo-livraison-accordee-avant-activation.md`](todo-livraison-accordee-avant-activation.md).
