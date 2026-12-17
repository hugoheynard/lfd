# Les postes du fournil

**État : ✅ en production depuis le 2026-11-17** (`71915a045`), essayé dans
Chrome sur le dev le même jour. Décisions de Hugo des 2026-11-16 et 17.
Après le déploiement : accorder `production_workstations` dans
`/admin/roles` (écran « Rôles »), sans quoi les pages Postes et Simulation restent
fermées.

Un produit peut avoir **plusieurs postes** — un qui finit, les autres font une
étape : [`un-produit-sur-plusieurs-postes.md`](un-produit-sur-plusieurs-postes.md).

---

## 1. En simple

La boutique range ses produits en **rayons**, pour le client. Le fournil
s'organise en **postes**, pour l'équipe : boulangerie, tourier, pâtisserie…
La quiche est au rayon « Traiteur salé », et c'est la pâtisserie qui la fait.

Le fournil tient deux choses, et rien d'autre :

- **sa liste de postes**, que l'on nomme et ordonne à l'écran
  (Réglages › Production › Plan de production › Postes du fournil, `/reglages/production/plan/postes`) ;
- **le poste de chaque produit**. Toutes ses déclinaisons (quiche 6 parts,
  8 parts) en héritent.

Un réglage choisit le rangement : **mode boutique** (par rayon, le défaut) ou
**mode prod** (par poste). Le réglage vaut pour tout le fournil : la fiche
d'atelier devient des **fiches de poste**, et le dossier du jour, le
prévisionnel, le récapitulatif et les filtres des réassorts du fournil sont
rangés par poste. Le réassort du comptoir, écran de la boutique, ne change
pas.

```mermaid
flowchart LR
    A["Une ligne du jour<br/>(quiche 8 parts)"] --> M{"Mode ?"}
    M -- boutique --> R0["Son rayon"]
    M -- prod --> B{"Son produit<br/>a-t-il un poste ?"}
    B -- oui --> P["Fiche de son poste"]
    B -- non --> R["Son rayon,<br/>marqué « à ranger »"]
```

- **On ne bascule pas à vide.** Le passage en mode prod est refusé tant
  qu'aucun produit n'a de poste. S'il en reste sans poste parmi les produits
  commandés, une confirmation en donne le compte.
- **On contrôle avant de basculer.** La page « Simuler le dossier de prod »
  (Réglages › Production, `/reglages/production/plan/simulation`) sort un dossier
  avec une pièce de chaque article vendable, rangé par le vrai code du
  dossier. On y choisit le rangement (mode boutique ou mode prod) et
  l'affichage des sous-catégories, pré-réglés sur le réglage en vigueur. Rien
  n'est enregistré, et chaque page porte « SIMULATION — ne pas produire ». Une
  page à part plutôt qu'une simulation par option (décidé par Hugo le
  2026-11-17) ; la carte du rangement de la page Postes y mène par un lien.
  En mode prod sans aucun produit placé, tout ressort « à ranger » : c'est
  voulu.
- **Un produit oublié ne disparaît pas.** Il reste sous son rayon, marqué « à
  ranger ». La page Postes du fournil le compte, et le Prod manager affiche
  « N produits du jour à ranger » dès qu'il est commandé, avant l'arrêt ; son
  lien « Les ranger » ouvre `/reglages/production/plan/postes?filtre=a-ranger`.
- **« Partir des rayons »** crée un poste par rayon racine et y place les
  produits sans poste : un premier jeu de noms à corriger.
- **Tout ce qui est commandé est « à produire »** : un article revendu tel quel
  prend un poste comme les autres (« Revente », « Réserve »).
- **La boutique et le référentiel n'en savent rien.**

Ce qui n'est pas traité : un produit fait par deux postes, ou une déclinaison
faite ailleurs que son produit (il faudrait la recette) ; la distinction
fabriqué / revendu (une propriété de l'article, un autre chantier).

---

## 2. Partie technique

### Le métier `production/workstations/`

Un métier du fournil, avec son `index.ts` (« ce que les postes savent
répondre ») et son module Nest. Il lit le partagé (`day/`, `shared/print/`,
`channels/`), et `atelier/` et `plan/` le lisent : ce sont les seules arêtes
entre métiers qu'il ajoute (`dev-toolbox/gates/lib/production-subcontexts-graph.mjs`).

| Publié                  | Ce qu'il répond                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `WorkstationOfProducts` | le poste de chaque produit, et les postes vivants dans l'ordre                                                                           |
| `PlacedProducts`        | combien de produits ont un poste (la garde de bascule)                                                                                   |
| `GroupingSourceReading` | la seule lecture « articles puis postes, avec repli par rayon », que la fiche, le dossier, la simulation et le rangement servi partagent |

### Les tables

```
production.production_workstation           id, name, position, archived_at, updated_*
production.production_workstation_product   product_sku (pk), workstation_id → RESTRICT, position (nullable)
production.production_display_settings      + grouping 'shelf' | 'workstation'
```

Aucune clé ne sort du schéma `production` : la référence produit est opaque,
comme le SKU des lignes. Les deux tables sont des réglages, pas des faits du
jour (`UNWATCHED` de `test/day-change-triggers.e2e-spec.ts`). La ressource de
droits est `production_workstations`, accordée à l'écran.

### L'agrégat `WorkstationMap`

La carte entière, parce que trois règles refusent une écriture et se jugent
sur l'ensemble : deux postes vivants ne portent pas le même nom (sans casse),
un poste qui porte des produits ne s'archive pas, et rien ne va sur un poste
archivé. L'adaptateur écrit la différence sous un verrou consultatif. Remettre
un produit « à ranger » efface sa ligne de placement : c'est un réglage, et
l'historique reste dans le journal.

Six gestes, tous par intention (`@IntentKey`, `runSealed`), chacun avec son
fait : `production_workstation.declared`, `.renamed`, `.reordered`,
`.archived`, `.products_placed`, `.products_reordered`.

### La pile d'un poste

🟨 **Bâti, pas encore déployé (décidé par Hugo le 2026-11-25).** Chaque produit a une
place dans son poste : c'est l'ordre dans lequel le poste le voit, sur la
fiche, le dossier, le prévisionnel, le récapitulatif et les réassorts — partout
où le **mode prod** range. Le mode boutique ne change pas.

- `production_workstation_product.position` est **nullable**. Un produit sans
  position vient **après** ceux qui en ont une, dans l'ordre reçu : la pile
  d'avant ne bouge pas tant que personne ne la règle (aucune recopie de
  données).
- `WorkstationMap.reorderProducts(workstationId, skus)` refuse une liste qui
  n'est pas exactement l'ensemble des produits du poste
  (`WorkstationOrderMismatchError`) et un poste archivé ou inconnu.
- Placer un produit, ou le changer de poste, le met **en bas** de la pile de
  son nouveau poste : la place qui suit la dernière si toute la pile est
  réglée, sinon aucune place (il rejoint la queue des produits sans place, ce
  qui est aussi le bas) — `WorkstationMap.bottomOf` ; le remettre « à ranger » efface sa ligne, position
  comprise.
- Les déclinaisons suivent leur produit, comme elles suivent son poste.
- Sixième geste : `PUT :id/products/order` `{ skus }`, par intention, fait
  `production_workstation.products_reordered`.
- À l'écran, la carte « La pile d'un poste » de la page Postes
  (`workstations-page/workstation-stack-card/`) : on choisit le poste ;
  chaque produit est une petite carte qu'on glisse (curseur main, appui long
  au toucher), avec à gauche une poignée à six points. Au clavier, la poignée
  se focalise et les flèches haut / bas déplacent le produit d'une place ; le
  focus le suit et sa nouvelle place est annoncée au lecteur d'écran. Chaque
  déplacement envoie toute la pile ; un refus remet la pile d'avant et la
  relit. La poignée est partagée avec la carte des postes
  (`workstations-page/reorder-handle/`).

### Le produit d'une ligne

Le fournil déclare `ProductionArticlesReader` (`channels/commerce/`), que le
commerce implémente sur son miroir `CatalogItem`, **sans les filtres de
vente** : une déclinaison masquée suit le poste de son produit, et un produit
masqué mais fabriqué peut recevoir un poste.

**La production est agnostique de l'état de vente** (décidé par Hugo le
2026-11-17). `articlesOf` est la seule lecture du rayon pour le fournil, dans
les deux modes : en mode boutique, `GroupingSourceReading` en tire la table
SKU → famille que `rootShelvesOf` range. Un article masqué, réservé à une
clientèle, sans taux ou **retiré** se range sous son vrai rayon — une commande
passée avant le retrait se fabrique encore (exception inscrite à
`lint:withdrawn-filter`). `allArticles` (la page Postes, la simulation) écarte
les retirés (`STILL_SOLD`) : ce sont les articles à ranger, et la simulation
garde en plus son filtre `sellable`. Seul un SKU **absent du miroir** va dans
« Hors catalogue » (« — à ranger » en mode prod), et ne peut pas recevoir de
poste. `SellableArticlesReader` (les raccourcis de fournées) ne change pas.

### Le rangement

Une fonction pure de l'imprimerie, `groupingOf`
(`shared/print/domain/services/production-grouping.ts`) :

- **mode boutique** : exactement `rootShelvesOf`, sans lire les postes ;
- **mode prod** : un groupe par poste dans l'ordre des postes, puis les rayons
  « — à ranger », puis « Hors catalogue — à ranger ». Un poste n'a **pas
  d'intertitre de boutique** (décidé par Hugo le 2026-11-17) : « afficher les
  sous-catégories » ne vaut qu'en mode boutique.

Toute ligne qui entre ressort une fois. La fiche et le dossier la traduisent
dans leur forme d'aujourd'hui : un poste prend la place d'un rayon, et la mise
en page ne change pas. Dans le contrat, `WorkshopGroup` porte `kind`,
`workstation` et `unplaced`, et `key` vaut `ws:<id>` pour un poste.

**Une panne des postes** en mode prod range comme le mode boutique, se
journalise, et la fiche le dit (`workstationsKnown: false`). Le dossier n'est
alors pas archivé : il est gardé au premier tirage **archivable**, avec le mode
de ce tirage.

### Le rangement servi aux écrans

```
POST /admin/production/workstations/grouping   { skus } (500 au plus)
```

Une lecture (`@Idempotent`, `@HttpCode(200)`), ouverte à
`production_plan:read` et `production_resupply:read`. Le prévisionnel, le
récapitulatif et les réassorts du fournil y envoient les SKU qu'ils affichent,
et ne rangent plus eux-mêmes. Si le rangement ne se lit pas, les réassorts le
disent dans un encadré.

### Les autres routes (`admin/production/workstations`)

| Route                                                                                               | Ce qu'elle fait                                                                                                                          |
| --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`                                                                                               | la page Postes : les postes, et les produits (miroir, journées arrêtées de J−30, demande des 14 prochains jours, commandes et réassorts) |
| `POST`, `PUT order`, `PUT :id/name`, `POST :id/archive`, `PUT placements`, `PUT :id/products/order` | les six gestes                                                                                                                           |
| `GET unplaced?date=`                                                                                | l'alerte : avant l'arrêt sur la demande du jour, après sur les lignes du jour (`KnownArticles`, publié par `day/`)                       |

La simulation a sa propre adresse, hors des postes, parce qu'elle simule tout
le dossier (rangement et sous-catégories) : `GET /admin/production/simulation.pdf?mode=&showSubcategories=`,
sous `production_workstations` en lecture, rendue par `plan/` ;
`showSubcategories` (`true`/`false`) absent : celui du réglage ; elle refuse
sur panne au lieu de se dégrader.

La bascule passe par `PUT /admin/production/settings/display` (`grouping`),
refusée tant que `PlacedProducts.count()` vaut 0.

### Le cache de la fiche

`WorksheetContents` suit, en plus des journaux de la journée, le `updated_at`
du réglage d'affichage et le plus grand `updated_at` de la carte des postes.
Un geste des postes ou du mode fait servir une fiche à jour à sa prochaine
relecture.

### Les écrans

- `production/production-simulation-page/` : « Simuler le dossier de prod »,
  `/reglages/production/plan/simulation`, sous `production_workstations:read`
  comme sa route, au rail comme aux tuiles. Le réglage se lit sous
  `production_settings:read` ; sans lui, les choix partent du mode boutique
  sans sous-catégories, et la page le dit. Le PDF s'ouvre dans un onglet, un
  lien de téléchargement le remplace si le navigateur le bloque.
- `production/workstations-page/` : quatre onglets horizontaux, fixés en
  haut au défilement (`fold-tabs`, faits pour le mobile) :
  - **Postes** — chacun une carte qu'on glisse par sa poignée à six points, ou
    qu'on déplace au clavier par les flèches sur celle-ci. La carte dit
    « Poste n » en surtitre, le nom, le nombre de produits rangés ; à droite,
    un crayon (le renommage, en popover) et une corbeille (l'archivage,
    confirmé), absents sans le droit d'écrire. Dessous, « Produits du poste »
    et « Organiser les lignes » ouvrent les onglets Produits et Pile sur ce
    poste. « Ajouter un poste », en tête de la carte, ouvre un popover (le
    nom, puis Ajouter ou Annuler) ;
  - **Pile de poste** — la pile du poste choisi, ou de celui qu'une carte de
    Postes a demandé ; le choix reste réglable ;
  - **Produits** — un `fold-listbox` par ligne et les filtres, dont le poste
    (effaçable ; arriver sur un poste éteint « à ranger ») ; le compte des
    produits « à ranger » en badge, et `?filtre=a-ranger` ouvre cet onglet ;
  - **Général fournil** — le rangement (le mode, et un lien vers la
    simulation).

  Elle vit aux Réglages (`/reglages/production/plan/postes`,
  décidé par Hugo le 2026-11-17), au rail comme aux tuiles du menu mobile ;
  l'ancienne adresse `/prod-manager/postes` y redirige, filtre compris.

- `production/fiche-atelier/` : les fiches de poste, `/fournil?poste=<id>`
  (l'adresse suit la fiche choisie), le choix retenu par personne dans
  `nav_prefs.worksheetCategory`.
- `production/prod-manager/unplaced-products-alert/` : relue au retour sur
  l'onglet et au changement de jour.
- « Poste fixe » s'appelle « tablette » : « poste » ne désigne plus que le
  métier de l'atelier.

---

## 3. Reste à faire

- Recompter les SKU en production avant de basculer : la borne de 500 a été
  calculée sur le dev (99 SKU non retirés).
- Mesurer en production le coût de la page Postes (quatre sources), de
  l'alerte et du rangement servi, la base étant facturée à l'opération.
- Accorder `production_workstations` dans `/admin/roles` (écran « Rôles ») après le
  déploiement, sinon la page Postes reste inaccessible.
- Le calendrier de la simulation n'a qu'une colonne « Sans heure » : une
  commande fictive n'a pas d'échéance.
