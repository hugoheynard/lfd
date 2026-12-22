# La géométrie du plancher — l'assistant d'achat et le chargement

Une même brique de géométrie répond à deux questions : « combien de bacs de ce
format tiennent dans ce véhicule ? » (l'**assistant d'achat**) et « où poser
les piles de cette tournée ? » (le **plan de chargement**,
[`algorithme-de-chargement.md`](algorithme-de-chargement.md)). La bibliothèque
de véhicules et de bacs candidats qui nourrit l'assistant est dans
[`plan-bibliotheque-d-achat.md`](plan-bibliotheque-d-achat.md).

## Partie 1 — l'explication simple

Le plancher d'un véhicule est un rectangle, rétréci par deux **passages de
roue**. Un bac se pose debout, dans un sens ou dans l'autre ; une pile monte
jusqu'à sa limite d'empilage ou jusqu'au plafond. Au-dessus d'un passage de
roue, on peut encore empiler : la pile repose sur le passage et sur ses
voisines du milieu.

- **L'assistant d'achat** (Livraison › Assistant d'achat) cherche le
  **maximum** de bacs **identiques** : on lui donne des dimensions de
  plancher et jusqu'à dix formats de bac, il rend pour chacun le nombre de
  bacs, le volume utile et le dessin du plancher, rangée par rangée.
- **Le plan de chargement** doit poser **des** piles **données**, de types
  mélangés, dans un **ordre imposé** (le premier arrêt près des portes). Un
  maximum ne lui sert à rien : une disposition qui fait tout tenir mais oblige
  à tout vider au premier arrêt est fausse.

```mermaid
flowchart TB
  subgraph geo["delivery/domain/services/floor/ — pur, sans Nest"]
    F["CargoFloor : longueur, largeur, hauteur, passages de roue"]
    W["largeur libre d'une tranche"]
    S["étages d'une pile"]
    F --> W
    F --> S
  end
  A["Stratégie A : maximiser un format (l'assistant)"]
  B["Stratégie B : poser ces piles dans l'ordre (le chargement)"]
  W --> A
  S --> A
  W --> B
  S --> B
```

On ne cherche pas l'optimum : ranger en 3D des boîtes mélangées sous
contrainte d'ordre est un problème difficile. Une règle **par rangées** donne
une réponse lisible, qu'on explique au chauffeur en une phrase.

## Partie 2 — technique

### G-D1 — Une géométrie, deux stratégies

La brique commune ne porte que ce que les deux stratégies partagent ; au-dessus,
deux stratégies qui ne se forcent pas à se ressembler : `maximize-format.ts`
(A) et `place-stacks.ts` (B), dans
`apps/lfd-api/src/delivery/domain/services/floor/`.

### G-D2 — `CargoFloor` et ses deux fonctions

- `CargoFloor` (`delivery/domain/value-objects/cargo-floor.ts`) étend l'espace
  utile du véhicule (`cargo-space.ts`, en cm) d'une paire symétrique de
  passages de roue (`wheel-arches.ts`) : longueur, saillie, distance depuis le
  fond, hauteur. Une seule paire : deux seraient une question le jour d'un
  porteur.
- **Les unités** : les types de bacs se mesurent au millimètre, le véhicule,
  ses passages et le jeu entre bacs en centimètres. Les calculs se font au
  millimètre, et c'est le **plancher** qu'on convertit (`floorInMm`,
  `floor-geometry.ts`) : ×10 est exact, ÷10 ne l'est pas (une manne à pain
  fait 66,5 cm).
- `freeWidthMm(floor, fromMm, depthMm)` (`floor-geometry.ts`) : la largeur
  posable sur la tranche `[x, x + d)` — toute la largeur, ou
  `largeur − 2 × saillie` si la tranche touche un passage. Au **sol**, aucun
  bac sur un passage.
- `stackLevels(floor, binOuterHeightMm, maxStack)` :
  `min(maxStack, ⌊hauteur ÷ hauteur extérieure⌋)`, zéro quand le bac est plus
  haut que le plafond. Le chargement s'en sert comme l'assistant.

### G-D2 bis — Empiler par-dessus un passage de roue

Décidé par Hugo le 2026-09-30 : « on doit pouvoir stacker par-dessus un
passage de roue, dans la mesure où la colonne centrale va tenir l'ensemble ».
Dans une rangée qui touche un passage, les colonnes centrales montent depuis
le sol ; les colonnes latérales commencent au premier étage au-dessus du
passage, `k₀ = ⌈hauteur du passage ÷ hauteur du bac⌉`, et montent jusqu'au
même étage (`overArchLevels`, `floor-geometry.ts`) :

```
compte d'une rangée sur passage =
    n_réduit × étages
  + (n_plein − n_réduit) × max(0, étages − k₀)
```

Sans hauteur de passage mesurée, rien ne monte par-dessus. **Hypothèse
retenue** : la colonne centrale tient l'ensemble ; ni le recouvrement minimal
d'un bac latéral, ni le poids ne sont vérifiés.

**On ne couche jamais un bac** (décidé par Hugo le 2026-09-30) : deux
orientations au sol, debout. Les formats modulaires (deux S de 40 × 30
couvrent un M de 60 × 40) remplissent le plancher sans qu'on les couche.

### G-D3 — Stratégie A, l'assistant d'achat

Une programmation dynamique par rangées transversales, au millimètre
(`maximizeFormat`, `maximize-format.ts`) :

```
f(x) = bacs posables à partir de x (mm, depuis le fond)
f(L) = 0
f(x) = max( f(x + 1),  pour chaque sens o : rangée(x, o) + f(x + d_o) )
```

Elle maximise le total **par rangée**, bacs au-dessus des passages compris,
puis, à égalité, les bacs au sol. Le jeu entre bacs s'ajoute à l'empreinte, en
longueur et en largeur. Le résultat est exact **parmi les rangements par
rangées**, pas parmi tous (un rangement « en moulinet » peut battre une rangée
sur certains planchers), et l'écran le dit. Par format : bacs au sol, étages,
total, volume intérieur utile, part du volume du véhicule, ce qui limite la
hauteur, et les rangées à dessiner.

- **Routes** : `POST admin/delivery/purchase-assistant` (le scénario est un
  corps, aucune écriture) et `POST admin/delivery/purchase-assistant/table`
  (le tableau croisé de la bibliothèque), toutes deux sous
  `delivery_rounds:read`, le droit du simulateur
  (`delivery/http/delivery-purchase-assistant.controller.ts`).
- **Contrat** : `packages/contracts/backoffice/src/delivery-purchase-assistant.ts`
  — dix formats au plus (`PURCHASE_ASSISTANT_MAX_FORMATS`), jeu de 0 à 10 cm,
  dimensions bornées par `CargoSpace` (1 à 1 000 cm) et `BinTypeDimensions`
  (10 à 3 000 mm).
- **Écran** : `apps/lfd-backoffice-frontend/src/app/livraison/purchase-assistant-page/`,
  pré-rempli par les véhicules et les types de bacs en service.
- **Tests** : `delivery/domain/services/floor/__tests__/`,
  `test/delivery-purchase-assistant.e2e-spec.ts`.

### G-D4 — Stratégie B, le chargement

Elle part des piles que `planLoading` rend, dans l'ordre de chargement, et
leur donne une place, rangée par rangée depuis le fond, sans jamais réordonner.
G-D4 ter : une pile se pose dès qu'elle s'ouvre, et un bac ne monte sur une
pile que si sa rangée est encore la rangée ouverte. Le détail, les révisions
G5a à G5c et les alertes : [`algorithme-de-chargement.md`](algorithme-de-chargement.md) § 3.

### G-D5 — Les données

| Donnée                                                          | Où                                                                                                                                                                                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| passages de roue : longueur, saillie, distance du fond, hauteur | `delivery.delivery_vehicle.wheel_arch_*_cm` (`prisma/schema/delivery.prisma`), tous nuls ou tous posés, jamais sans espace utile ; migration `20260930100000_les_passages_de_roue` ; test `test/delivery-vehicle-wheel-arches.e2e-spec.ts` |
| jeu entre bacs du chargement                                    | `delivery.delivery_routing_settings.bin_gap_cm` (0 à 10, défaut 1)                                                                                                                                                                         |
| jeu entre bacs de l'assistant                                   | dans la requête (`gapCm`)                                                                                                                                                                                                                  |

Un véhicule sans passages de roue se lit comme un rectangle ; sans cotes, le
chargement ne place rien (`unknown_cargo`).

## Reste à faire

| #        | Question                                                                                 | Position                                             |
| -------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **G-Q1** | Les **portes latérales** : un bac posé près d'elles est accessible sans vider l'arrière. | Non : on charge et on décharge par l'arrière.        |
| **G-Q3** | La **caisse réfrigérée** n'a que des litres : lui donner des dimensions ?                | Plus tard : le froid reste en litres.                |
| **G-Q4** | Le **poids** : la charge utile s'atteint parfois avant le volume.                        | Hors sujet tant qu'aucun poids par produit n'existe. |
| **G-Q5** | L'assistant compare-t-il des **mélanges** (des L, puis des S dans les trous) ?           | Non : un format à la fois.                           |

Les cotes réelles de la flotte restent à mesurer : l'assistant sert d'abord à
ça.
