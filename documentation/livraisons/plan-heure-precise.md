# Livrer à heure précise

> 📐 **Doc-first, 2026-12-11. Rien n'est bâti.** Demandé par Hugo : « certains
> clients ont besoin d'une livraison à heure précise, exemple 7 h 00 pile ».
> Décisions de Hugo le 2026-12-11 : **zéro marge**, un **troisième mode** avec
> une ou plusieurs heures par jour, posé **par l'équipe seulement**. Chaque
> affirmation sur le code a été ouverte le 2026-12-11 ; ni argent, ni migration
> de données, ni frontière de sécurité : pas de `vitruve` (CLAUDE.md § 9 bis).

## 1. En deux mots

Aujourd'hui, une adresse de livraison se règle de deux façons :

| Mode                     | Ce que le client obtient   | Le livreur                             |
| ------------------------ | -------------------------- | -------------------------------------- |
| Créneau                  | « entre 6 h 00 et 8 h 00 » | arrive dans la plage                   |
| Échéance                 | « avant 7 h 00 »           | arrive quand il veut, mais avant 7 h   |
| **Heure précise** (neuf) | « à 7 h 00 »               | **ni avant, ni après** : il attend 7 h |

```mermaid
flowchart LR
  A["Fiche client - adresse"] -->|"l'équipe choisit Heure précise<br/>et pose 07:00 le lundi"| B["delivery_specs<br/>windowMode = exact<br/>deadlines = 07:00"]
  B --> C["Commande du lundi<br/>fenêtre 07:00 - 07:00"]
  C --> D["Tournée<br/>attend 07:00, en retard après 07:00"]
  C --> E["Bon, feuille de route<br/>« à 07:00 »"]
```

L'heure précise est une fenêtre **dont le début et la fin sont la même
heure**. Le moteur de tournée sait déjà faire attendre le livreur jusqu'au
début d'une fenêtre ; il n'y a rien à lui apprendre, seulement à lui donner
une fenêtre de largeur nulle.

## 2. La technique

### 2.1 Ce qui existe (ouvert le 2026-12-11)

- `WINDOW_MODES = ["slot", "deadline"]`
  (`packages/contracts/shared/src/delivery-availability.values.ts`) ; le mode
  d'une adresse est `DeliverySpecs.windowMode`, dans le **JSON**
  `addresses.delivery_specs` ; `null` = hérite du réglage global
  (`resolveWindowMode`).
- Le réglage global est une colonne enum `delivery_settings.window_mode`
  (`DeliveryWindowMode`, migration `20261003090000_creneau_ou_echeance`).
- Les échéances d'une adresse : `DeliverySpecs.deadlines`
  (`preferredDeadlinesSchema`, tous les jours ou par jour, plusieurs heures).
- La fenêtre d'une commande : `fulfillmentWindowSchema` `{ start | null, end }`,
  rangée dans le **JSON** `orders.fulfillment`. Le schéma refuse
  `start >= end` (`address.ts`, `.refine(start < end)`).
- Les règles de la passation : `orders/domain/services/delivery-window.ts`
  (`preferredWindowOf`, `ensureDeliveryWindow`, `ensureRegisteredWindow`,
  `agreeWithWindow`) ; un pro ne demande qu'une fenêtre inscrite sur son
  adresse.
- Les tournées : `route-timing.ts` et `vehicle-plan.ts` font
  `at = max(at, window.start)` (le livreur patiente) ; la fin moins la marge
  borne l'arrivée. `insert-cheapest.ts` classe par largeur de fenêtre.
- L'impression : `windowPaperLabel` (`round-paper.ts`) dit `avant HH:mm` ou
  `HH:mm – HH:mm`.

### 2.2 La forme retenue

- **`WINDOW_MODES` gagne `exact`**, pour l'**adresse seulement**. Le réglage
  global reste `slot | deadline` : un défaut « tout le monde à heure précise »
  n'a pas de sens, et l'enum Postgres ne bouge pas. Deux listes :
  `ADDRESS_WINDOW_MODES` (les trois) et `WINDOW_MODES` (le global, inchangé).
- **Les heures précises se rangent dans `deadlines`**, la même liste par jour.
  Le mode dit comment la lire : en échéance, `{ start: null, end: t }` ; en
  heure précise, `{ start: t, end: t }`. Pas de nouvelle clé dans
  `delivery_specs`, donc **aucune migration** : passer une adresse d'échéance à
  heure précise garde ses heures.
- **`fulfillmentWindowSchema` admet `start === end`** (`<=` au lieu de `<`).
  `deliverySlotSchema` reste strict : un créneau inscrit garde une durée. Une
  fenêtre de largeur nulle n'est acceptée **qu'en mode `exact`** :
  `ensureDeliveryWindow` la refuse sinon (`ExactWindowOutsideExactModeError`,
  400), y compris pour le particulier et l'équipe, libres de l'heure.
- **Zéro marge** : la fenêtre est `t–t`, telle quelle. Aucun réglage de
  tolérance.
- **Lecture compatible** : un front en ligne qui ne connaît pas `exact` reçoit
  `windowMode: "exact"` sur une adresse. Le champ est une chaîne ; les écrans
  qui comparent à `"slot"` / `"deadline"` tombent dans leur branche par défaut.
  Le lot E1 le vérifie écran par écran avant d'écrire la première adresse.

### 2.3 Les lots

| Lot    | Ce qu'il fait                                                                                                                                                                                                                                                                                                                                                                 | Touche                                      |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **E1** | Contrat : `ADDRESS_WINDOW_MODES`, `windowModeSchema` de l'adresse à trois valeurs, `fulfillmentWindowSchema` en `<=`, `windowLabel` partagé (`à 07:00` / `avant 07:00` / `07:00 – 08:00`). Relever chaque lecteur de `windowMode` (une trentaine de fichiers) et dire ce qu'il fait d'une valeur inconnue                                                                     | `packages/contracts`                        |
| **E2** | Passation : `preferredWindowOf` et `ensureRegisteredWindow` lisent `exact` comme les échéances, en `{ start: t, end: t }` ; refus d'une fenêtre nulle hors du mode ; le panier récurrent garde la sienne (`SUBSCRIPTION_WINDOW`). Une zone qui génère ses fenêtres ne génère pas d'heure précise : l'adresse en `exact` y garde **ses** heures (convenues avec le commercial) | `orders/domain/services/delivery-window.ts` |
| **E3** | Carnet d'adresses : l'équipe choisit « Heure précise » dans `delivery-specs` (`@lfd/b2b-ui`) ; l'écran de la boutique ne le propose pas, et une adresse déjà en `exact` s'y affiche sans pouvoir changer de mode                                                                                                                                                              | `packages/b2b-ui`, `lfc-ecommerce-frontend` |
| **E4** | Saisie et boutique : le choix de la fenêtre dit « à 07:00 » ; la vue d'un pro sur une adresse `exact`                                                                                                                                                                                                                                                                         | `acheminement-commande`, boutique           |
| **E5** | Tournées et papiers : `windowPaperLabel`, feuille de route, « Ma tournée », proposition de tournée. Vérifier par un test que `route-timing` et `vehicle-plan` attendent `t` et marquent le retard après `t` (aucun changement attendu)                                                                                                                                        | `delivery/`                                 |

Tests : unitaire domaine (`delivery-window`, schéma), e2e
`order-window-mode.e2e-spec.ts` étendu (une adresse `exact`, une commande à
07:00, le refus de 07:00–07:00 en créneau), et un test de `route-timing` avec
une fenêtre nulle.

### 2.4 Ouvert

- **La marge de livraison** (`deliveryMarginMinutes`) est retranchée de la fin
  d'une échéance pour dire au fournil avant quelle heure sortir. Avec `t–t`,
  elle s'applique pareil : le fournil sort à `t` moins la marge. À confirmer
  au lot E2 en lisant `production` (plan des vagues), pas supposé.
- **Le journal** : le fait qui trace un changement de mode d'adresse doit
  nommer `exact` (« Heure précise ») — la clôture du journal le refusera
  sinon, comme pour `company.activated` le 2026-12-10.
