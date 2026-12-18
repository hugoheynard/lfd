# Les créneaux du retrait public

## Partie 1 — l'explication simple

Un visiteur ou un particulier qui vient chercher sa commande choisit une
**heure** de retrait. Ces heures ne sont pas une liste saisie à la main : elles
sont **déduites de règles** que l'équipe pose par point de retrait (décidé par
Hugo le 2026-09-16) — « de 7 h à 9 h, toutes les 15 minutes, avec la pastille
“Sortie du four” ». Changer un horaire change une règle, et rien d'enregistré ne
peut diverger de l'horaire réel.

Le retrait **pro** n'est pas concerné : il garde ses heures d'ouverture
(`opening`, deux fenêtres, heures pleines). Les créneaux publics vivent **à
côté**, et la mise en commun pro/public est remise à plus tard (Hugo,
2026-09-16).

Une règle porte :

- un jour de la semaine (ou tous les jours), une plage, un **pas** (la durée
  d'un créneau) ;
- une **pastille** facultative, texte libre — un argument commercial ;
- une **capacité de service** facultative, par créneau : combien de personnes
  on sert. Vide = aucune limite, et c'est le défaut voulu : **on ne refuse
  jamais un client** (Hugo, 2026-09-16). Une capacité atteinte ne refuserait
  pas, elle fermerait une heure et proposerait la suivante.

Des **fermetures datées** (un jour, des congés, une demi-journée) priment sur
toute règle. Deux règles d'un même point ne se chevauchent pas.

```mermaid
flowchart LR
  R["règles du point : plage, pas, pastille, capacité"] --> G["créneaux du jour"]
  F["fermetures datées"] --> G
  G --> B["la boutique propose les heures"]
```

Un point sans règle publique garde le comportement du retrait ordinaire.

À ne pas confondre : `publicOpening` de `PickupOpening` est l'**amplitude
d'ouverture** du comptoir au public, pas les créneaux réservables. La structure
des créneaux s'appelle toujours « créneaux », jamais « heures ».

## Partie 2 — technique

- **Tables** (migration `20260916100000_creneaux_publics_de_retrait`, additive,
  `prisma/schema/public/settings.prisma`) : `public_pickup_slot_rules`
  (`pickup_address_id`, `weekday` nullable, `start_time`/`end_time`,
  `slot_minutes`, `badge`, `service_capacity`) et `public_pickup_closures`
  (intervalle `from_day` → `to_day`, bornes horaires facultatives, motif).
- **La règle pure** : `publicPickupSlotsFor(day, rules, closures, taken, now)`
  (`packages/contracts/shared/src/public-pickup-slots.ts`) — découpe, applique
  les fermetures, retire les heures déjà commencées, rend pour chaque créneau
  `badge`, `serviceCapacity` et `open`. Le même calcul sert la commande sur
  stock (`lafoliecoffee/orders/domain/services/shelf-circuit.ts`).
- **L'agrégat** : l'horaire public d'un point, chargé et sauvé en entier
  (`lafoliecoffee/pickup-addresses/domain/public-pickup-slot-rule.ts`,
  `public-pickup-closure.ts`, `pickup-schedule.repository.ts`). Les refus de
  forme sont portés par chaque règle (`PublicPickupSlotRangeError`,
  `PublicPickupSlotStepError`, `PublicPickupBadgeEmptyError`,
  `PublicPickupServiceCapacityError`, `PublicPickupClosurePeriodError`) ; le
  seul invariant entre règles, le chevauchement, par l'agrégat
  (`PublicPickupSlotRulesOverlapError`, 409). Deux administrateurs qui
  éditent le même point en même temps : la seconde écriture gagne, course
  assumée pour un geste rare.
- **Les routes** : `GET/PUT /admin/pickup-addresses/:id/creneaux-publics`
  (`pickup-addresses/http/admin-pickup-addresses.controller.ts`) et leurs
  sœurs sous `/admin/sites/:id/creneaux-publics` (`sites/http/admin-sites.controller.ts`) ;
  la lecture publique `GET /pickup-addresses/:id/creneaux?jour=` (`pickup-addresses.controller.ts`),
  calculée avec le `Clock` du serveur. Les segments sont en français : une
  valeur de contrat, pas un identifiant.
- **Le journal** : `public_pickup_schedule.updated`
  (`pickup-address.events.ts`), classé côté serveur (`growth/domain/activity-module.ts`)
  et phrasé côté back-office (`shared/journal/phrases/settings-phrases.ts`).
- **Les écrans** : la carte des créneaux publics du réglage d'un site
  (`apps/lfd-backoffice-frontend/src/app/reglages/sites/site-page/public-slots-card/`),
  à côté des heures de retrait ; la boutique lit les créneaux par
  `client/shop/public-slots.gateway.ts` (dialogue d'heure, portes du parcours,
  planificateur).

## Reste à faire

- **Les réservations ne sont pas comptées.** Aucune table ne les tient :
  `ListPublicPickupSlotsHandler` passe `taken = []`. Donc aucun créneau n'est
  jamais complet (`open` toujours vrai, `nextOpenTime` toujours `null`), et la
  capacité de service ne borne rien. La forme prévue : une table
  `public_pickup_reservations` (`order_id` unique, point, jour, heure), écrite
  dans la transaction de `PrismaOrderRepository.place`, et, sur un point réglé,
  un créneau obligatoire pour le public — sans quoi une capacité ne compte pas
  ce qu'on n'exige pas. La course sur la dernière place serait tolérée (un
  créneau à 11 sur 10), le verrou restant additif.
- Changer le pas d'un point qui a des réservations à venir les rendrait
  invisibles au comptage : l'écran devra le dire, le jour où elles existent.
- La **capacité de stock** est nommée, pas portée : elle attend que le fournil
  sache dire ce qu'il a sorti.
- La mise en commun pro/public ; la livraison.
