# Les fenêtres de livraison, par zone

> ✅ **Bâti le 2026-12-02** (Z1 `8b6ff998d`, Z2 `710f62fee`, Z3 `68888f73c`, Z4 : commit suivant), non poussé. Décisions de Hugo du
> 2026-12-02 ; affirmations sur l'existant vérifiées dans le code le même jour.

## 1. En deux mots

Aujourd'hui, les créneaux et les échéances qu'un client pro peut demander sont
**inscrits par le commercial** sur chaque adresse. Pour certaines zones, on
veut au contraire les **générer** depuis une grille, comme les créneaux du
retrait en boutique.

Chaque zone de livraison choisit donc sa **source** :

| Source       | D'où viennent les fenêtres                                       |
| ------------ | ---------------------------------------------------------------- |
| `commercial` | de l'adresse, comme aujourd'hui (défaut de toute zone existante) |
| `generated`  | de la grille de la zone, découpée à pas constant                 |

Le **mode** (créneau ou échéance) ne bouge pas : il reste celui de l'adresse,
sinon le global. La même grille rend l'un ou l'autre :

```
règle : 06:00 → 09:00, pas de 60 min

compte en créneau  : 06:00–07:00 · 07:00–08:00 · 08:00–09:00
compte en échéance : avant 06:00 · avant 07:00 · avant 08:00 · avant 09:00
```

En échéance, **toutes les bornes** sont des échéances : le début du premier
créneau et la fin du dernier compris (Hugo, 2026-12-02).

## 2. Décisions

- **D1 — La source est portée par la zone.** Hors de toute zone, rien ne change.
- **D2 — Une zone générée REMPLACE les fenêtres de l'adresse**, pour le pro
  comme pour le particulier : dans une zone générée, chacun choisit parmi les
  fenêtres générées. L'équipe qui saisit ou révise pour un pro passe par la
  même règle (E1/É12 inchangés).
- **D3 — Rien ne s'efface quand on change de source.** Les fenêtres inscrites
  sur l'adresse (`addresses.delivery_specs`) ne sont ni lues ni touchées tant
  que la zone est générée ; repasser la zone en `commercial` les retrouve
  telles quelles. Les règles d'une zone repassée en `commercial` restent en
  base, elles aussi, prêtes pour un retour.
- **D4 — Pas de capacité par créneau.** Une capacité logistique, si elle vient,
  sera un calcul sur le volume, ailleurs. La table n'a donc aucune colonne de
  capacité.
- **D5 — Pas de fermetures datées par zone** dans ce plan (Hugo sans avis) :
  laissé au TODO de la livraison.
- **D6 — Les paniers récurrents restent honorés** tels qu'ouverts
  (`SUBSCRIPTION_WINDOW`, décision du 2026-11-24) : une zone qui change de
  grille ne refuse pas leurs échéances.
- **D7 — Seules la passation et la révision jugent** : une commande déjà
  passée n'est jamais relue d'office ; une révision repasse par la même
  composition et se juge contre la grille du moment, comme É12 la juge
  contre l'adresse (confirmé par Hugo le 2026-12-02).

## 3. Partie technique

### 3.1 Ce qui existe (vérifié le 2026-12-02)

- `DeliveryZone` (`prisma/schema/public/settings.prisma`) : préfixes postaux,
  frais ; propriétaire `src/lafoliecoffee/delivery-zones/`.
- Le mode global : `DeliveryAvailability.windowMode` (`slot` | `deadline`,
  défaut `deadline`) ; remplaçable par `delivery_specs.windowMode` de l'adresse
  (`packages/contracts/shared/src/address.ts`).
- Les fenêtres inscrites : `delivery_specs` (créneaux et
  `deadlines`, `everyday` ou `perDay`).
- Le juge : `ensureRegisteredWindow` dans
  `src/lafoliecoffee/orders/domain/services/delivery-window.ts`, qui ne juge
  aujourd'hui que le requérant `pro` ; il reçoit `deadlines` et `slots` du jour
  servi, lus par `DeliveryDefaults`.
- Le modèle à copier : `PublicPickupSlotRule` (jour ou tous les jours, début,
  fin, pas) et l'agrégat `PickupSchedule` qui refuse le chevauchement.

### 3.2 Schéma (migration additive)

```prisma
enum DeliveryWindowSource { commercial generated }

model DeliveryZone {
  // …
  windowSource DeliveryWindowSource @default(commercial) @map("window_source")
  windowRules  DeliveryZoneWindowRule[]
}

model DeliveryZoneWindowRule {
  id          String  @id            // ULID préfixé `dzwin_`
  zoneId      String  @map("zone_id")
  zone        DeliveryZone @relation(fields: [zoneId], references: [id], onDelete: Cascade)
  weekday     String?                // null = tous les jours ; `mon`…`sun`
  startTime   String  @map("start_time")   // HH:MM, Europe/Paris
  endTime     String  @map("end_time")
  slotMinutes Int     @map("slot_minutes")
  badge       String?
  createdAt   DateTime @default(now()) @map("created_at")
  updatedAt   DateTime @updatedAt @map("updated_at")
  @@index([zoneId, weekday])
  @@map("delivery_zone_window_rules")
  @@schema("public")
}
```

`CHECK` en base : `start_time < end_time`, `slot_minutes > 0`, et la plage
divisible par le pas (un dernier morceau tronqué serait un créneau que personne
n'a voulu). Le chevauchement de deux règles d'un même jour est refusé par
l'agrégat (comme `PickupSchedule`).

⚠️ Porte `lint:context-version-columns` : vérifier au bâti si l'instantané du
catalogue lit `delivery_zones` ; si oui, ranger les deux colonnes neuves.

### 3.3 Domaine

- **Agrégat `DeliveryZoneSchedule`** (`delivery-zones/domain/`) : la source et
  les règles d'une zone ; `generate()`, `keepCommercial()`, `addRule()`,
  `removeRule()`, refus du chevauchement et d'un pas qui ne divise pas.
- **Fonction pure `windowsOf(rules, day, mode)`** :
  - `slot` → les morceaux `[start + k·pas, start + (k+1)·pas]` ;
  - `deadline` → toutes les bornes, `start` et `end` compris, dédoublonnées et
    triées (deux règles bout à bout partagent une borne).

### 3.4 La lecture qui juge

Le propriétaire de la zone publie une lecture nommée
`ZoneWindowsReader.forZone(zoneId, day)` (déclarée par les commandes, implémentée par les zones ; la zone est celle que la règle des frais a déjà résolue depuis le code postal livré, ce qui couvre le particulier sans carnet) :
`{ source: "commercial" } | { source: "generated", slots, deadlines }`.

La fonction pure `windowsOfDay(defaults, zone)` la compose : en `generated`, ses `slots` et
`deadlines` remplacent ceux de `delivery_specs`. Dans `ensureRegisteredWindow`,
le requérant jugé devient **`pro`, ou tout requérant d'une zone générée**
(D2) ; `subscription` reste exempté (D6).

La fenêtre préférée (`preferredWindowOf`) suit la même liste : une seule
échéance générée ce jour-là est proposée, plusieurs ne le sont pas.

### 3.4 bis La lecture servie à la boutique (Z3)

`GET /delivery-zones/windows?postalCode=…&day=YYYY-MM-DD`, publique et
aveugle à l'appelant, sans cache partagé (l'enregistrement d'une grille ne
purge pas Workers Cache) : la zone du code postal par
`DeliveryZoneOfPostalCodeReader` (la règle des frais), puis
`ZoneWindowsReader.forZone` — les deux lectures mêmes que la passation.
Réponse `DeliveryDayWindowsView` : `{ zoneId, source: "commercial" }` ou
`{ zoneId, source: "generated", slots, deadlines }`. En zone générée, la
porte du coursier (`delivery-address-dialog`) ne propose que cette liste,
saisie libre du particulier comprise ; une lecture en échec se lit comme
`commercial` (la passation juge de toute façon).

### 3.5 Écran

Réglages de livraison → zones : un sélecteur « Fenêtres : du commercial /
générées » ; en « générées », la grille des règles, reprise de celle des
créneaux publics du retrait, avec un aperçu des deux rendus (créneaux et
échéances) du jour choisi. Sur la fiche d'adresse, en zone générée, les
fenêtres du commercial s'affichent grisées avec la mention « remplacées par la
zone ».

Droits : `delivery_fee`, comme le reste des zones.

## 4. Lots

| Lot | Contenu                                                                   |
| --- | ------------------------------------------------------------------------- |
| Z1  | Migration, agrégat, `windowsOf`, routes du back-office (lecture/écriture) |
| Z2  | `ZoneWindowsReader` branché dans `DeliveryDefaults` et le juge ; e2e      |
| Z3  | Boutique : proposer les fenêtres générées au choix du créneau             |
| Z4  | Back-office : sélecteur, grille, aperçu, mention sur la fiche d'adresse   |

## 5. Questions ouvertes

- Q1 — ✅ Tranchée oui par Hugo le 2026-12-02. Un particulier dans une zone générée, en mode global `deadline` : on
  lui propose des échéances, comme aux pros ? (Défaut proposé : oui, le mode
  global vaut pour lui comme pour une adresse sans réglage.)

## 6. Reste à faire (relevé au bâti, 2026-12-02)

- ~~La liste des zones du back-office ne montre pas leur source~~ — fait le
  2026-12-02 (non commité) : `GET /admin/delivery-zones` rend
  `AdminDeliveryZoneListView` (`windowSource` en plus, lu par le port étroit
  `DeliveryZoneWindowSourcesReader` ; `AdminDeliveryZoneView`, que le frais lit,
  ne bouge pas) ; pastille « Fenêtres générées » dans la liste, relue après
  l'enregistrement d'une grille.
- ~~Le back-office lit la zone d'un code postal par la route publique de Z3~~ —
  fait le 2026-12-02 : `GET /admin/delivery-zones/window-sources?postalCodes=…`
  (plusieurs codes en un appel, `delivery_fee:read` **ou**
  `b2b_companies:read`, le droit de la fiche client), par
  `DeliveryZoneOfPostalCodeReader` + `ZoneWindowsReader`.
- ~~Boutique : la ligne d'une adresse du carnet affiche encore sa fenêtre du
  commercial~~ — fait le 2026-12-02 : le dialogue lit la zone de chaque code
  postal du carnet par la route publique de Z3 (une réponse gardée cinq
  minutes par `DeliveryDayWindowsGateway`, `DAY_WINDOWS_FRESH_MS`) et tait la
  fenêtre en zone générée.
- ~~Fiche client : « pas utilisable pour les commandes »~~ — fait le
  2026-12-02 : `isUsable` (`company-addresses-card`) tient une adresse en zone
  générée pour utilisable. « Mon compte » de la boutique
  (`legacy/profil/adresses-section`) lui passe aussi
  `replacedWindowsAddressIds`, lu par la route publique de Z3 pour aujourd'hui
  (fait le 2026-12-02, non commité). La règle n'existe qu'à l'écran (ni
  `isOrderable`, qui juge la carte des sites, ni la passation, qui juge la
  grille depuis Z2).
- ~~Rejouer la même grille dans un autre ordre la réécrivait~~ — fait le
  2026-12-02 (non commité) : `DeliveryZoneSchedule` tient ses règles dans un
  ordre canonique (« tous les jours », puis du lundi au dimanche, puis par
  début) ; la même grille réordonnée n'écrit rien et ne publie aucun fait.
- ~~La saisie de commande du back-office proposait les fenêtres du carnet~~ —
  fait le 2026-12-03 : en zone générée, la passation refusait le créneau du
  commercial (« 07:25–07:30 n'est pas inscrit sur cette adresse »).
  `AcheminementCommande` (saisie, modification d'une commande, conversion d'un
  reliquat) lit la grille du jour par la route publique de Z3, jeton
  `ZONE_DAY_WINDOWS` fourni dans `app.config.ts`, et ne propose qu'elle — ni
  « une autre heure », ni créneau tapé. Une lecture en échec se lit comme
  `commercial`.
- Le comptoir (`comptoir/particular-offer-draft.ts`, la commande d'un
  particulier livrée) fait encore taper un créneau libre : en zone générée, la
  passation le refusera s'il n'est pas l'un de la grille.
- `pnpm gate e2e-durations` : trois suites neuves sans durée ;
  `pnpm tool e2e:durations-from-ci` après un passage vert de la CI.
