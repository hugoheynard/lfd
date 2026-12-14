# Le prévisionnel et les tranches de production

L'écran du Prod manager qui dit **quoi produire, quel jour, et pour quelle
heure** (`/prod-manager/previsionnel`). L'arrêt du plan qui s'y pilote :
[`arret-du-plan.md`](arret-du-plan.md) ; le papier qui s'y imprime :
[`dossier-prod-du-jour.md`](dossier-prod-du-jour.md).

## En bref

Trois vues sur la même page :

- **la matrice** — les produits en lignes, les jours en colonnes (sept par
  défaut), la quantité dans chaque case, rangée par catégorie racine. Le pied
  dit combien de pièces et en combien de commandes ;
- **par tranche horaire** — pour une journée, ce qu'il faut avoir sorti avant
  chaque heure (« 400 avant 05:00, 800 de plus avant 07:00 ») ;
- **le dossier du jour** — l'aperçu du papier.

Une colonne **arrêtée** montre le compte figé à l'arrêt — un fait. Une colonne
**ouverte** montre la demande du commerce — elle bougera encore. La colonne dit
laquelle des deux elle porte.

Sous chaque produit, une ligne **« dont planifié »** en italique atténué montre
ce que les pros ont posé dans leur planificateur sans l'avoir encore commandé,
et le pied dit **« Planifié, non commandé : +N »** par jour. C'est une couche à
part, pour se faire une idée : elle n'entre jamais dans le total, l'arrêt du
plan, le dossier du jour ni les tranches. Une colonne planifiée ne devient de
la production qu'en devenant une commande, à sa propre fermeture. Une journée
arrêtée ne la montre pas.

```
                  lun. 1   mar. 2
Croissant          320      280
  dont planifié    +40      +40      ← italique, encre atténuée
──────────────────────────────────
Total pièces       980      910
Planifié, non commandé  +70  +70
```

```mermaid
flowchart LR
  C[Commerce : chaque commande et son heure, moins une marge] -->|seuils par produit| R[Fournil : rangement en tranches fixes ou calculées]
  S[Réglages › Production : mode et heures] --> R
  R --> V[Prévisionnel, dossier du jour, paliers de la fiche d'atelier]
```

---

## Partie technique

### La matrice

`GET admin/production/forecast?from=&to=` (`GetProductionForecastHandler`,
contrat `packages/contracts/backoffice/src/production-forecast.ts`).

- `ServiceRange` (`day/domain/value-objects/service-range.value-object.ts`) refuse
  une fin avant le début et plus de 31 jours ; l'arithmétique des jours se fait
  en UTC, à minuit, pour ne jamais redoubler un jour au changement d'heure.
- Par jour : **arrêté** → `production_count` (lu par `ProductionPlanReader`,
  sans charger l'agrégat) ; **ouvert** → `ExpectedProductionReader`
  (`channels/commerce/`, implémenté par le commerce). Les commandes encore
  `placed` d'une journée arrêtée ne sont **pas** additionnées : rien ne
  distingue une commande tardive d'un abonné en retard, et l'écart a son
  compteur (`pendingInCommerce`). Le retirage les fait entrer.
- Chaque jour porte `totalUnits`, `orderCount` (du même côté que les pièces),
  `resupplyUnits`, `closed`, `state` et `closesAt` ; chaque ligne ses
  `quantities` (toujours de la longueur de `days`, un trou vaut 0),
  `resupplyQuantities` et `saleUnit`. `peakDate` vient du serveur. Aucun
  montant.
- L'état d'une colonne (en retard, arrêtée, passée, fournil fermé) est calculé
  au serveur (`domain/services/forecast-day-state.ts`) — détail dans
  [`arret-du-plan.md`](arret-du-plan.md).

#### La couche « planifié, non commandé »

Les colonnes du planificateur des pros encore en brouillon
(`recurring.planned_columns`, `status = 'draft'`,
[`plan-planificateur-de-commandes.md`](../commandes/planificateur/plan-planificateur-de-commandes.md))
se lisent à part de la demande :

```mermaid
flowchart LR
  P["recurring : PlannedQuantitiesReader (déclaré et fait par le bloc)"] --> C["commerce : ProductionPlannedQuantities (nom et unité au miroir du catalogue)"]
  C -->|"ExpectedPlannedReader (déclaré par le fournil)"| H[GetProductionForecastHandler]
  H --> L["withPlannedLayer : plannedQuantities, plannedUnits"]
```

- `PlannedQuantitiesReader` (`recurring/channels/commerce/`) est déclaré et
  implémenté par le bloc des paniers (`PrismaPlannedQuantitiesReader`) : une
  requête qui déroule le `jsonb` des lignes et somme par jour et par SKU, sur
  les seules colonnes `draft` de la plage. Une colonne convertie est déjà une
  commande ; refusée, manquée ou retirée, elle ne sera pas produite.
- Le commerce l'appelle dans `ProductionPlannedQuantities`
  (`lafoliecoffee/catalog/infrastructure/`), qui nomme les articles et lit
  leur unité au miroir du catalogue (le nom d'aujourd'hui : un brouillon n'a
  rien de figé). Un article inconnu du miroir garde son SKU pour nom et se lit
  à la pièce. Le fournil le lit par `ExpectedPlannedReader`
  (`production/channels/commerce/`), un port à part d'`ExpectedProductionReader` :
  la production ne lit jamais `recurring`.
- `withPlannedLayer` (`apps/lfd-api/src/production/plan/domain/services/forecast-planned-layer.ts`) pose la
  couche sur la matrice déjà calculée : chaque ligne gagne `plannedQuantities`
  (longueur de `days`, trou = 0), chaque jour `plannedUnits` (un article au
  poids y compte pour une pièce). `totalUnits`, `orderCount`, `peakDate`,
  `quantities` et l'état des colonnes sont ceux de la matrice sans brouillon.
  Une journée **arrêtée** porte `0` partout. Un article seulement planifié a
  sa ligne, à zéro dans `quantities`.
- Les deux champs sont facultatifs dans le contrat : absents, ils valent `0`.
  L'écran ne recalcule rien : `forecastRayons` met en forme
  `plannedQuantities` (`+40`, vide pour zéro) et la table pose la ligne
  `data-forecast-planned` sous le produit qui en a ; le pied `planned` lit
  `plannedUnits`.

Le **rangement en rayons se fait à l'écran** (`forecastRayons`,
`previsionnel/previsionnel-matrix.ts`), avec les mêmes règles que la fiche
d'atelier (catégorie racine, intertitres si `showSubcategories`,
[`la-fiche-d-atelier.md`](la-fiche-d-atelier.md)) : le rayon est un fait du
catalogue d'aujourd'hui. Une lecture du catalogue en échec donne un groupe
« Rayon inconnu » et un encadré qui le dit, jamais « Hors catalogue ».

`forecast-table/` dessine la matrice et ne charge rien : repli d'un rayon par
un clic, densité réduite au-delà de 24 références (`DENSE_ABOVE`), une seule
boîte défilante tête et pied compris, chiffres en chasse fixe. La plage vit
dans l'URL (`?from=`) ; la page se relit toutes les 60 secondes.

### Les tranches

**Les besoins** viennent du commerce : `deadline-thresholds.ts`
(`apps/lfd-api/src/lafoliecoffee/orders/domain/services/`) donne à chaque
commande une heure « prêt avant » — le **début** du créneau s'il y en a un,
sinon sa fin —, moins la marge de livraison ou de retrait (réglages du
commerce, page « Disponibilité de la livraison » ; une marge non réglée vaut
zéro), et cumule par produit. Un retrait servi par transfert prend le départ
du transfert. Le fournil les lit par `DueThresholdsReader`
(`channels/commerce/`).

**Le rangement** est une règle du fournil, `rangeInTranches`
(`day/domain/services/production-tranches.ts`) :

| Mode                   | Les tranches sont…                                                      |
| ---------------------- | ----------------------------------------------------------------------- |
| **fixes**              | des heures réglées une fois : 05:00, 07:00, 12:00…                      |
| **calculées** (défaut) | les heures des besoins eux-mêmes                                        |
| **vagues** (`waves`)   | des tranches nommées (« Matin ») rangées comme les fixes sur leur début |

🔴 En mode fixe, un besoin va dans la **dernière tranche qui tombe au plus tard
à son heure** : on arrondit toujours vers plus tôt. Un besoin d'avant la
première tranche y va, signalé (`before_first`) ; un besoin sans échéance va
dans la dernière, signalé (`undated`). Sans aucune heure réglée : une seule
tranche, la journée, et l'écran mène au réglage.

`GET admin/production/batch/:date/due-thresholds` rend
`ProductionDueThresholdsView` (`packages/contracts/backoffice/src/production-due-thresholds.ts`),
déjà rangée, avec `trancheMode`, `fixedTranches` (les heures qui rangent :
fixes, ou débuts de vague) et `trancheLabels` (le nom de chaque heure de
début, en mode vagues seulement). Les écrans :
`previsionnel/day-tranches-section/`, `day-tranche-wall/`,
`due-thresholds-section/` ; la fiche d'atelier en tire ses paliers ; le
dossier du jour, son calendrier par rayon.

**Une pièce sert toujours l'échéance la plus proche** : il n'y a pas de stock
par tranche, une fournée ne se déclare pas « pour » une tranche, la
répartition se calcule.

**Le réglage** — Réglages › Production, carte « Tranches de production »
(`production/production-tranches-card/`) : un interrupteur Fixes / Calculées,
la liste des heures (`HH:mm`, triées, uniques, 8 au plus,
`MAX_FIXED_TRANCHES`). Le mode fixe demande au moins une heure (décidé par
Hugo le 2026-11-18) : sans elle, il n'y aurait pas d'heure de sortie ; un
réglage fixe sans heure déjà en base se relit tel quel, et le prochain
enregistrement en porte une. Table `production_tranche_settings`, une ligne
`house`, ligne absente = calculé ; `PUT admin/production/settings/tranches`
sous `production_settings` ; agrégat `ProductionTrancheSettings`. Les mêmes
heures tous les jours.

**Les vagues** (décidé par Hugo le 2026-12-14,
[`plan-tranches-nommees.md`](plan-tranches-nommees.md)) : une vague a un nom
(1 à 30 caractères) et une heure de début ; noms et heures uniques, 8 au
plus, triées par heure ; le mode vagues en demande au moins une. Colonne
`waves` (JSONB) de la même ligne, gardée hors de son mode comme les heures
fixes. Le `PUT` sans `waves` garde celles en vigueur. Toute lecture qui range
(prévisionnel, fiche d'atelier, dossier du jour) passe par
`ProductionTrancheSettings.rangingMode()` / `rangingTimes()` : en vagues, le
rangement fixe sur les heures de début, sans règle neuve. Les écrans qui
affichent les noms viennent avec le lot S2.

## Reste à faire

- **Figer les tranches à l'arrêt** : aujourd'hui elles se recalculent à chaque
  lecture, sur les échéances et les réglages du moment, y compris pour une
  journée arrêtée. Migration de données : `vitruve` d'abord.
- **L'écart après composition des tournées**, alerté au fournil.
- **Les marges mesurées** (dernière fournée → bac fermé), montrées à côté de la
  marge réglée avant d'automatiser.
- **La capacité du four** (Hugo : « plus tard »).
- Revoir le calcul des échéances (arrondi, regroupement, marges par
  catégorie) — Hugo, « on verra plus tard ».
- Le mode mural, et un tirage papier de la matrice : non demandés à ce jour.
