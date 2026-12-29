# Les fenêtres de livraison — de l'adresse, ou de la zone

Ce document dit **d'où viennent** les fenêtres qu'un client peut demander
pour une livraison : la liste de créneaux et d'échéances que le commercial
inscrit sur l'adresse, ou la grille que la zone de livraison génère. Le
troisième mode, l'heure précise posée par l'équipe, est dans
[`livrer-a-heure-precise.md`](livrer-a-heure-precise.md) ; ce que la
composition des tournées fait d'une fenêtre, dans
[`tournees/composition-automatique.md`](tournees/composition-automatique.md).

## Partie 1 — l'explication simple

Une fenêtre se lit en **créneau** (« entre 6 h et 7 h ») ou en **échéance**
(« avant 7 h ») : c'est le **mode**, celui de l'adresse, sinon le mode global
des réglages de livraison. La **source** des fenêtres, elle, est portée par la
zone de livraison :

| Source       | D'où viennent les fenêtres                                       |
| ------------ | ---------------------------------------------------------------- |
| `commercial` | de l'adresse, inscrites par le commercial (défaut de toute zone) |
| `generated`  | de la grille de la zone, découpée à pas constant                 |

La même grille rend l'un ou l'autre mode :

```
règle : 06:00 → 09:00, pas de 60 min

en créneau  : 06:00–07:00 · 07:00–08:00 · 08:00–09:00
en échéance : avant 06:00 · avant 07:00 · avant 08:00 · avant 09:00
```

En échéance, **toutes les bornes** sont des échéances, la première et la
dernière comprises (Hugo, 2026-12-02).

```mermaid
flowchart LR
  CP["code postal livré"] --> Z["zone de livraison"]
  Z -->|commercial| A["fenêtres de l'adresse"]
  Z -->|generated| G["grille de la zone"]
  A --> J["passation et révision : la fenêtre demandée est-elle proposée ?"]
  G --> J
```

Les décisions de Hugo (2026-12-02) :

- **Une zone générée remplace** les fenêtres de l'adresse, pour le pro comme
  pour le particulier ; l'équipe qui saisit pour un pro passe par la même
  règle. Hors de toute zone, rien ne change. **Seule exception** : l'équipe qui
  livre un particulier à une adresse libre choisit échéance, créneau ou heure
  fixe (Hugo, 2026-12-29, [`livrer-a-heure-precise.md`](livrer-a-heure-precise.md)).
- **Rien ne s'efface quand on change de source** : les fenêtres de l'adresse
  dorment tant que la zone est générée, et reviennent telles quelles ; les
  règles d'une zone repassée en `commercial` restent en base.
- **Pas de capacité par créneau**, **pas de fermeture datée par zone** (ce
  dernier point est au [`todo-livraison.md`](todo-livraison.md)).
- **Les paniers récurrents restent honorés** tels qu'ouverts : une zone qui
  change de grille ne refuse pas leurs échéances.
- **Seules la passation et la révision jugent** : une commande passée n'est
  jamais relue d'office ; une révision se juge contre la grille du moment.
- Un particulier dans une zone générée, en mode global échéance, se voit
  proposer des échéances, comme un pro.

## Partie 2 — technique

### Les fenêtres d'une adresse : une liste, `slotList`

Elles vivent dans `addresses.delivery_specs` (`jsonb`,
`prisma/schema/public/account.prisma`), sous la clé `slotList` :
`{ mode: "everyday", slots: [] }` ou `{ mode: "perDay", byDay: { mon: [] | null, … } }`,
plus les échéances (`deadlines`). Contrat :
`packages/contracts/shared/src/address.ts`.

- **Deux schémas** : la lecture des consignes rangées (`deliverySpecsSchema`)
  **exige** `slotList` ; la charge d'écriture (`deliverySpecsPayloadSchema`)
  l'accepte absente — une charge sans liste garde la liste rangée, une adresse
  neuve prend la liste vide (`withSlotList`,
  `apps/lfd-api/src/lafoliecoffee/account/domain/services/delivery-slot-list.ts`).
  L'ancienne clé `slots` est acceptée dans la charge et ignorée.
- **« Aucun créneau » s'écrit** `{ mode: "everyday", slots: [] }`, jamais
  `null`.
- **Un seul lecteur de la règle** : `slotsFor`
  (`packages/contracts/shared/src/preferred-slots.ts`) ne lit que `slotList`.
- La migration `20261007210000_une_liste_de_creneaux_pour_chaque_adresse` a
  donné une liste à chaque adresse qui n'avait que l'ancienne clé, et refuse
  de se terminer s'il en reste une (`RAISE EXCEPTION`) : une forme inconnue
  fait échouer le déploiement au lieu de mettre un carnet en 500.
- La clé `slots` dort dans les `jsonb` écrits avant la liste ; une écriture
  neuve ne la porte plus. La purger serait un geste en production, sur ordre
  de Hugo seulement.
- Tests : `account/domain/services/__tests__/delivery-slot-list.spec.ts`,
  `account/domain/entities/__tests__/delivery-address-slot-list.spec.ts`,
  `test/order-window-mode.e2e-spec.ts`.

### La source d'une zone et sa grille

Propriétaire : `apps/lfd-api/src/lafoliecoffee/delivery-zones/`.

- **Schéma** (`prisma/schema/public/settings.prisma`, migration additive
  `20261202120000_les_fenetres_de_livraison_par_zone`) :
  `DeliveryZone.windowSource` (`commercial` par défaut | `generated`) et
  `DeliveryZoneWindowRule` (`delivery_zone_window_rules` : jour ou `null` pour
  tous les jours, début, fin, pas en minutes). La base refuse un début après
  la fin, un pas nul, et une plage que le pas ne divise pas (un dernier
  morceau tronqué serait un créneau que personne n'a voulu).
- **Agrégat** `DeliveryZoneSchedule` (`domain/delivery-zone-schedule.ts`) :
  la source et les règles, refus du chevauchement de deux règles d'un même
  jour. Il tient ses règles dans un ordre canonique (« tous les jours », puis
  du lundi au dimanche, puis par début) : la même grille réordonnée n'écrit
  rien et ne publie aucun fait.
- **Fonction pure** (`domain/zone-windows.ts`) : en créneau, les morceaux
  `[début + k·pas, début + (k+1)·pas]` ; en échéance, toutes les bornes,
  dédoublonnées et triées (deux règles bout à bout partagent une borne).

### La lecture qui juge

Les commandes déclarent `ZoneWindowsReader.forZone(zoneId, day)`
(`lafoliecoffee/orders/domain/ports/zone-windows.reader.ts`), que les zones
implémentent : `{ source: "commercial" }` ou
`{ source: "generated", slots, deadlines }`. La zone est celle que la règle
des frais a résolue depuis le code postal livré, ce qui couvre le particulier
sans carnet. En `generated`, ses fenêtres remplacent celles de
`delivery_specs` ; le juge (`orders/domain/services/delivery-window.ts`)
juge le requérant **pro, ou tout requérant d'une zone générée** ; un panier
récurrent et l'équipe livrant un particulier (`staffChoosesTime`) sont exemptés. La fenêtre préférée suit la même liste : une seule
échéance générée ce jour-là est proposée d'office, plusieurs ne le sont pas.

### Les routes

| Route                                                    | Droit                                       | Rôle                                                                                                |
| -------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET`/`PUT admin/delivery-zones/:id/windows`             | `delivery_fee`                              | la source et la grille d'une zone (`admin-delivery-zone-windows.controller.ts`)                     |
| `GET admin/delivery-zones/window-sources?postalCodes=…`  | `delivery_fee:read` ou `b2b_companies:read` | la source de plusieurs codes postaux en un appel, pour la fiche client                              |
| `GET admin/delivery-zones`                               | `delivery_fee:read`                         | la liste, avec `windowSource` (`DeliveryZoneWindowSourcesReader`)                                   |
| `GET delivery-zones/windows?postalCode=…&day=YYYY-MM-DD` | publique                                    | `DeliveryDayWindowsView`, aveugle à l'appelant, sans cache partagé (`delivery-zones.controller.ts`) |

Contrats : `packages/contracts/shared/src/delivery-zone-windows.ts`,
`delivery-zone.ts`. E2e : `test/delivery-zone-windows.e2e-spec.ts`,
`delivery-zone-windows-placement.e2e-spec.ts`, `delivery-day-windows.e2e-spec.ts`.

### Les écrans

- **Réglages de livraison › zones** (back-office,
  `b2b/reglages/delivery-zones-section/`) : « Fenêtres : du commercial /
  générées », la grille des règles (`zone-window-rule-panel/`), l'aperçu des
  deux rendus du jour choisi (`zone-windows-preview.ts`), une pastille
  « Fenêtres générées » dans la liste.
- **Fiche client** : en zone générée, les fenêtres du commercial s'affichent
  grisées, « remplacées par la zone » (`fiche-client/informations/replaced-windows-addresses.ts`),
  et l'adresse reste utilisable pour les commandes (`isUsable`,
  `company-addresses-card`).
- **Saisie de commande du back-office** (`acheminement-commande`, aussi pour
  la modification d'une commande et la conversion d'un reliquat) : en zone
  générée, ne propose que la grille du jour, lue par la route publique (jeton
  `ZONE_DAY_WINDOWS`) — ni « une autre heure », ni créneau tapé.
- **Boutique** : la porte du coursier (`client/shop/delivery-address-dialog/`)
  ne propose que la grille, saisie libre du particulier comprise ; une adresse
  du carnet en zone générée tait sa fenêtre du commercial
  (`DeliveryDayWindowsGateway`, réponse gardée cinq minutes). « Mon compte »
  marque les adresses remplacées (`legacy/profil/adresses-section`).
- Partout, une lecture de la grille en échec se lit comme `commercial` : la
  passation juge de toute façon.

## Reste à faire

- Rien de connu.
