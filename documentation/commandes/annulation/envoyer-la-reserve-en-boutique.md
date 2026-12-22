# Envoyer en boutique le pain de la réserve

## Partie 1 — l'explication simple

Quand une commande est annulée après l'arrêt du plan, son pain est déjà
fabriqué : il revient dans la **réserve du colisage**
([`verrous-de-l-annulation.md`](verrous-de-l-annulation.md)). Plutôt que de le
perdre, le superviseur l'**envoie en boutique**, où il se vend à la caisse de
la boutique. Rien ne s'encaisse par notre système.

Envoyer en boutique est une **sortie de réserve**, pas un réassort lancé
(décidé par Hugo le 2026-10-25) : le pain est déjà fait, il ne passe ni par le
plan, ni par le four, ni par le transfert. La boutique le reçoit pourtant
comme un réassort, dans « Réceptionner les réassorts » (« Pain rendu, envoyé
par la réserve »), et le réceptionne comme les autres. Le même mouvement
servira à tout surplus du colisage.

```mermaid
flowchart LR
  A["commande annulée après l'arrêt"] --> R["réserve du colisage"]
  R -->|"Envoyer en boutique (Supervision)"| S["réassort d'origine réserve, envoyé"]
  S --> B["réception au comptoir de la boutique"]
```

Les règles :

- seulement la réserve **du jour** ;
- jamais au-delà de ce qui est libre dans la réserve ;
- un envoi ne s'annule pas : le pain est physiquement parti ;
- le transport se fait avec le prochain passage vers la boutique, hors
  système (l'écran le dit).

## Partie 2 — technique

- **La réserve** : `PackingStock`
  (`apps/lfd-api/src/packing/domain/entities/packing-stock.ts`) porte un
  compteur `sentToShop` ; `free = reçu − rendu au fournil − au bac − envoyé en
boutique − réservé`. `sendToShop(quantity, productName)` refuse si le libre
  manque. Migration `20261025220000_envoyer_la_reserve_en_boutique`, additive
  (colonne `sent_to_shop`, origine `reserve` admise par le CHECK de
  `site_resupply`).
- **Le canal** : le colisage déclare et implémente `ReserveShopRelease`
  (`packing/channels/commerce/reserve-shop-release.ts`, adaptateur
  `packing/application/shop-release/packing-reserve-shop-release.ts`), appelé
  **dans la transaction** de l'appelant. Il verrouille la réserve par SKU,
  triés, et publie `packing_stock.sent_to_shop`
  (`packing/domain/events/packing-stock-sent-to-shop.events.ts`).
- **La commande** : `SendReserveToShop`
  (`lafoliecoffee/resupply/application/send-reserve-to-shop.handler.ts`), en une
  unité de travail : crée le `SiteResupply` d'origine `reserve`, envoyé, visée
  « au plus tôt », jamais lancé, puis sort la réserve — un refus annule tout.
  Route `POST /admin/reserve-shop-releases/:serviceDay`
  (`resupply/http/admin-reserve-shop-releases.controller.ts`), sous
  `production_resupply:write`, avec une clé d'intention fournie par l'écran :
  un second envoi de la même clé rend la même réponse sans rien refaire (deux
  envois simultanés : le second bute sur la clé primaire du réassort,
  `SiteResupplyAlreadyWrittenError`).
- **Les refus** (`resupply/domain/site-resupply-gate-errors.ts`) :
  `resupply.order.reserve_not_today` (409) pour une autre journée que celle du
  geste, à l'heure de Paris ; `resupply.order.reserve_not_cancellable` (409) à
  l'annulation.
- **Ce qui l'écarte** : `asapToLaunch`, « Réassorts à produire » et l'onglet
  de Prod manager écartent l'origine `reserve` ; colisage et livraison ne
  voient un « au plus tôt » que lancé ; la réception ne lit pas le lancement.
- **L'écran** : panneau « Envoyer en boutique » à la Supervision, sur la ligne
  « rendu par une annulation », quantités pré-remplies avec ce qui a été
  rendu, bornées au libre.
- **E2E** : `apps/lfd-api/test/reserve-sent-to-shop.e2e-spec.ts`.

## Reste à faire

- Une commande annulée **avant** le tirage n'a rien rendu : son pain, fabriqué
  quand même, arrive en réserve comme du libre, sans geste dédié pour l'envoyer
  (laissé de côté, décidé le 2026-10-25).
- Attacher l'envoi au transfert du point.
