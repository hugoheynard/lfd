# Folie Shop — plan du catalogue textile et goodies

> 📝 **Plan, 2026-12-13. Rien n'est bâti.** Il fait suite à
> [`inventaire-des-blocs.md`](inventaire-des-blocs.md) et à ses quatre décisions
> de Hugo (2026-12-12). Les choix de ce plan ont été tranchés avec Hugo le
> 2026-12-13, sauf les deux questions ouvertes du § 9.

## 1. En deux mots

La Folie Shop vend du **textile** (t-shirts, sweats, bodies, casquettes) et des
**goodies** (mugs, tote bags, café en sachet…). Son catalogue est **neuf** : il ne
partage pas de code avec le référentiel de La Folie Coffee (`pim`), il peut en
copier des idées.

Il vit **dans la même API**, dans un dossier à lui, une partie de la base à lui
et des adresses à lui. Il se branche sur les services communs (encaisser,
facturer, envoyer des e-mails, gérer l'équipe, ranger les images) sans toucher à
La Folie Coffee, et de façon à pouvoir un jour partir dans sa propre application.

```mermaid
flowchart LR
  subgraph FS["Folie Shop (src/folie-shop)"]
    REF["Tailles et couleurs"]
    CAT["Catégories et gabarits"]
    PROD["Produits et déclinaisons"]
    CH["Ce que le catalogue publie"]
    ST["Stock (plus tard)"]
    CO["Commande (plus tard)"]
  end
  REF --> PROD
  CAT --> PROD
  PROD --> CH
  CH --> ST
  CH --> CO
  PROD -- images --> MEDIA["Médiathèque"]
  CO -- encaisser --> PAY["Encaissement"]
  CO -- facturer --> INV["Facture"]
```

Un produit a des **déclinaisons** : un t-shirt en M / Noir est une déclinaison,
avec son code (SKU), son prix TTC et son poids. Un mug n'en a qu'une. La
**catégorie** dit ce qu'un produit doit avoir pour être mis en ligne : un textile
exige une taille, une couleur et une composition ; un goodie n'exige rien.

---

## 2. Dans le monolithe, et extractible

Une deuxième application dans le même processus est la forme normale d'un
monolithe modulaire : les services qui ne savent pas ce qu'on vend (`payment`,
`invoicing`, `legal-entities`, `mail`, `staff`, `media`) se consomment par
appel de méthode, dans une transaction, sans réseau entre services à versionner
et authentifier.

Ce qu'on accepte en échange, c'est un **rayon d'impact commun** : un textile qui
empêche le démarrage arrête aussi le café, une migration textile ratée bloque le
déploiement du café, un pic de soldes occupe les mêmes conteneurs et la même
base. Le jour où une équipe distincte, une charge très différente ou une
exigence d'isolement de la société textile le demandera, le bloc partira. Ce
plan tient dès le premier lot ce qui rend ce départ facile :

| Tenu dès le lot 1                                                          | Ce que ça permet le jour du départ                      |
| -------------------------------------------------------------------------- | ------------------------------------------------------- |
| un dossier `src/folie-shop/`, une ligne de matrice                         | on sait exactement ce qui part                          |
| un schéma Postgres `folie_shop`, aucune clé étrangère sortante ni entrante | on déplace un schéma, pas des morceaux de tables        |
| des routes sous `/folie-shop`                                              | la passerelle redirige un préfixe vers un autre backend |
| un module racine `FolieShopModule` qui monte tout                          | on le monte dans un autre `main.ts`                     |

---

## 3. Les noms

| Niveau            | Règle                                                   | Exemple                                    |
| ----------------- | ------------------------------------------------------- | ------------------------------------------ |
| Dossier           | un bloc `src/folie-shop/`, un sous-contexte par dossier | `src/folie-shop/catalogue/product/`        |
| Schéma Postgres   | **un** schéma pour tout le bloc, `folie_shop`           | `folie_shop.product`, `folie_shop.variant` |
| Table             | sans préfixe : le schéma le porte                       | `@@map("size_chart")`                      |
| Modèle Prisma     | **préfixé** `FolieShop`                                 | `FolieShopProduct`, `FolieShopVariant`     |
| Entité du domaine | sans préfixe                                            | `Product`, `Variant`, `SizeChart`          |
| Route HTTP        | sous `/folie-shop`, admin compris                       | `/folie-shop/admin/products`               |

**Le schéma est unique pour le bloc.** La règle du dépôt est un schéma par
bloc, pas par sous-contexte : tout le commerce La Folie Coffee (comptes,
commandes, tarifs) vit dans `public`, et `pim` porte le catalogue, les
révisions et les options du référentiel. Si le café a plusieurs schémas, c'est
qu'il a plusieurs **métiers** (fournil, colisage, tournées, retrait), chacun
en bloc. La Folie Shop est plus simple : un seul métier, vendre et expédier
des articles en stock. Le catalogue, le stock, la commande, l'expédition et
les comptes sont des sous-contextes du même bloc, chacun avec son dossier et
ses agrégats, dans le même schéma. Un sous-contexte ne sort en bloc à lui
(avec son schéma) que le jour où un deuxième métier réel s'en sert, par
exemple le café qui expédierait par transporteur. L'underscore suit `legal_entities` : un tiret
imposerait des guillemets dans tout le SQL.

**Le préfixe des modèles Prisma n'est pas un choix de style.** Il n'y a qu'un
client Prisma pour toute la base, et ses noms de modèles et d'enums sont
globaux quel que soit le schéma. `pim` déclare déjà `Product`
(`prisma/schema/pim/product.prisma`) et `Category`
(`prisma/schema/pim/categories.prisma`) : un second `model Product` ne compile
pas. Le préfixe ne sort pas de `infrastructure/` (CLAUDE.md, § 3) : le domaine
dit `Product`.

**Le préfixe des routes protège d'une collision muette.** Le commerce est monté
à plat : `admin/…` (355 contrôleurs), `shop/…` (21), `catalogue` (11), `me`
(10), `orders` (6), comptés le 2026-12-13. Nest ne refuse pas deux routes
identiques : la première enregistrée gagne, l'autre se tait. Le bloc monte son
préfixe par `RouterModule`, comme `pim/pim.module.ts`. L'admin vit sous
`/folie-shop/admin/…` : le préfixe dit l'application, `admin` dit l'audience.
`/folie-shop/me` résout un client textile, jamais un client La Folie Coffee (le
compte est distinct, décision 1 de l'inventaire). Côté passerelle, rien ne
change tant que le bloc reste dans l'API : tout ce qui commence par `/api/lfd`
y est transmis (`gateway/src/routes.ts`, `API_PREFIXES`).

**La commande textile aura ses propres tables.** La commande du café (`public`)
est construite autour du jour servi, du créneau et de l'heure limite ; la
partager imposerait des colonnes à moitié vides, un discriminant d'application
dans l'agrégat, et l'écriture d'une table de `lafoliecoffee` par un autre bloc
(`prisma-model-ownership`). Ce qui est réellement commun passe déjà par les
services : sujet opaque de `payment`, application émettrice de `invoicing`. Une
vue « toutes les commandes du groupe » se bâtira sur les faits publiés.

---

## 4. Le découpage

```
src/folie-shop/
├── folie-shop.module.ts        monte tout le bloc sous /folie-shop
└── catalogue/
    ├── reference/
    │   ├── size-chart/         agrégat SizeChart
    │   └── colour/             agrégat Colour
    ├── category/               agrégat Category et son gabarit
    ├── collection/             agrégat Collection : mise en avant, ordre à la main
    ├── product/                agrégat Product, déclinaisons comprises
    │   ├── lifecycle/          créer, renommer, classer, archiver
    │   ├── variants/           générer la grille, ajouter, arrêter, prix, colis, EAN
    │   ├── pricing-history/    l'historique des prix, le prix de référence
    │   ├── garment/            composition, entretien, coupe, traçabilité
    │   ├── media/              images par couleur ; implémente media/channels/carriers/
    │   ├── seo/                adresse (slug), redirections, titre et description
    │   └── publication/        publier, dépublier, « est-il publiable ? »
    ├── listing/                la projection des produits en ligne, et ses filtres
    └── channels/               ce que le catalogue sait répondre, ses faits
```

Les quatre couches du § 3 dans chaque contexte (`domain/`, `application/`,
`infrastructure/`, `http/`), le style **colocalisé** du PIM (un fichier par cas :
la commande ou la requête et son handler), les tests dans `__tests__/` à côté.

Aucun contexte n'est un CRUD : chacun porte ses règles dans un agrégat, chargé,
muté par une méthode métier, puis enregistré (§ 3.1).

---

## 5. Les agrégats et leurs règles

### 5.1 `SizeChart` — la grille de tailles

Un t-shirt adulte, un body bébé et une casquette n'ont pas la même échelle
(« XS → XXL », « 3 mois → 24 mois », « Taille unique »).

| Geste                             | Ce que l'agrégat refuse                                    |
| --------------------------------- | ---------------------------------------------------------- |
| `SizeChart.declare(nom, tailles)` | une grille vide, un code de taille en double, un nom vide  |
| `addSize(code, après)`            | un code déjà présent, même archivé                         |
| `reorder(codes)`                  | une liste qui n'est pas une permutation exacte des tailles |
| `retireSize(code)`                | rien : la taille est **archivée**, jamais supprimée        |
| `setMeasurements(code, mesures)`  | une mesure négative ou sans unité                          |

Deux grilles peuvent porter le même nom : contrairement à une couleur, une
grille se choisit dans une liste courte, sur le produit, par son contenu.

L'ordre appartient à la grille : c'est lui que la boutique affiche. Une taille
archivée garde son sens pour les déclinaisons qui l'utilisent ; on ne peut plus
en créer avec. Le **guide des mesures** (tour de poitrine, longueur) vit dans
la grille, pas dans le produit.

### 5.2 `Colour` — une couleur

| Geste                      | Ce que l'agrégat refuse                     |
| -------------------------- | ------------------------------------------- |
| `Colour.declare(nom, hex)` | un nom vide, un hex mal formé (`HexColour`) |
| `rename(nom)`              | un nom vide                                 |
| `archive()`                | rien : archivage, jamais de suppression     |

L'unicité du nom se dit dans le domaine pour un refus lisible (« La couleur
« Noir » existe déjà : modifiez-la plutôt que d'en créer une autre ») et se
tient en base par une contrainte unique, pour la course entre deux saisies.

### 5.3 `Category` — la catégorie et son gabarit

Le **gabarit** dit ce que la catégorie exige d'un produit pour qu'il soit mis
en ligne : quels axes (taille, couleur, format), une composition ou non. Il
ne porte pas de taux de TVA : il est unique (§ 9.1). Il porte aussi le **colis par défaut** de la catégorie
(dimensions et poids d'un t-shirt plié, d'un mug emballé), que chaque
déclinaison reprend tant qu'elle n'en déclare pas un à elle.

| Geste                                            | Ce que l'agrégat refuse                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `Category.declare(nom, parent, gabarit)`         | un parent archivé, un nom vide                                                                                    |
| `move(parent)`                                   | un cycle (une catégorie sous l'une de ses descendantes)                                                           |
| `changeTemplate(gabarit)`                        | rien ; les produits déjà en ligne ne sont pas dépubliés, la règle s'applique à la prochaine publication           |
| `archive()`                                      | une catégorie qui a encore des sous-catégories actives ; à partir de C4, des produits non archivés                |
| `restore()`                                      | une catégorie dont le parent est archivé                                                                          |
| `changeSlug(slug)`, `setSeo(titre, description)` | les mêmes règles que le produit (§ 5.9) : la page d'une catégorie a son adresse, et une ancienne adresse redirige |
| `setRank(rang)`                                  | un rang négatif ou non entier                                                                                     |

Le cycle se vérifie sur l'arbre : le port d'écriture charge les ancêtres du
nouveau parent, la méthode refuse. De même, `archive()` reçoit ce que le port
de lecture sait des sous-catégories : la règle reste dans l'agrégat, le port ne
fait que lui apporter les faits.

**L'ordre du menu** : chaque catégorie a un **rang** parmi ses sœurs, et la
boutique les range par rang puis par nom. Un rang plutôt qu'une liste ordonnée
tenue par le parent : l'ordre des sœurs ne protège aucune règle, et le tenir
dans un agrégat parent ferait charger tout l'arbre pour déplacer une
catégorie.

### 5.4 `Product` — le produit, déclinaisons comprises

**Les déclinaisons sont dans l'agrégat**, parce que les règles qui comptent
portent sur leur ensemble. Un t-shirt en 5 tailles et 6 couleurs, c'est 30
lignes à charger : rien de lourd.

Le produit déclare ses **axes** : aucun, une grille de tailles, une liste de
couleurs, ou les deux. Les deux axes sont indépendants :

| Produit                  | Axes                               | Déclinaisons             |
| ------------------------ | ---------------------------------- | ------------------------ |
| t-shirt                  | grille « XS → XXL », couleurs      | une par taille × couleur |
| casquette ajustable      | grille « Taille unique », couleurs | une par couleur          |
| mug en noir ou blanc     | couleurs                           | une par couleur          |
| tote bag, café en sachet | aucun                              | une seule                |

**« Taille unique » est une grille, pas une absence d'axe.** Pour un textile,
elle dit quelque chose au client (la casquette s'ajuste, de 54 à 60 cm de tour
de tête) et porte un guide des mesures ; le gabarit « Textile » exige un axe
taille, et la casquette le remplit. Un goodie n'a **pas d'axe taille** : la
boutique n'affiche pas de choix là où il n'y en a pas, et un mug n'a rien à
mesurer. Un produit sans axe a exactement une déclinaison, créée avec lui :
c'est elle qui porte le SKU, le prix et le poids, comme pour un t-shirt.

| Geste                                                        | Ce que l'agrégat refuse                                                                                                                                                                             |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Product.draft(nom, catégorie, axes?)`                       | un nom vide, une catégorie archivée ; avec des axes, le produit naît sans déclinaison, sans axe avec sa déclinaison unique                                                                          |
| `declareAxes(grille?, couleurs?, formats?)`                  | le retrait d'un axe qu'une déclinaison utilise                                                                                                                                                      |
| `addVariant(taille?, couleur?, format?, prix, poids)`        | une combinaison déjà présente, une taille hors de la grille, une taille ou couleur archivée, une valeur pour un axe non déclaré, un axe déclaré laissé vide, un prix négatif                        |
| `setDefaultVariant(id)`                                      | une déclinaison arrêtée ; l'unicité tient par construction (`defaultId`, § 3.1)                                                                                                                     |
| `changePrice(id, prix)`                                      | un prix négatif ; le prix est **TTC en centimes**                                                                                                                                                   |
| `discontinue(id)`                                            | la déclinaison par défaut tant qu'une autre n'a pas pris sa place                                                                                                                                   |
| `generateVariants(tailles, couleurs, formats, prix, poids?)` | rien d'invalide en entrée (mêmes refus que `addVariant`) ; crée **seulement les combinaisons absentes**, laisse les existantes intactes, rend la liste créée. Rejouer le geste ne crée rien de plus |
| `changePrices(déclinaisons, prix)`                           | une déclinaison d'un autre produit, un prix négatif ; un seul geste, un fait par déclinaison                                                                                                        |
| `setPackage(id, poids, dimensions)`                          | un poids ou une dimension nuls ou négatifs                                                                                                                                                          |
| `setBarcode(id, gtin)`                                       | un GTIN dont la clé de contrôle est fausse ; l'unicité dans tout le catalogue se tient en base                                                                                                      |
| `setProductionReference(référence de modèle, atelier?)`      | une référence vide ; pour ce que la Folie Shop **produit** : la référence de son modèle (patron, fiche technique)                                                                                   |
| `setSupplierReference(id, fournisseur, référence)`           | une référence vide ; pour ce qui s'achète : un goodie, un vêtement sous-traité, ou un modèle fait chez un façonnier. Les deux références coexistent, chacune facultative                            |
| `setGarment(composition, entretien, traçabilité)`            | une composition invalide (§ 5.5)                                                                                                                                                                    |
| `setFit(coupe, mannequin?)`                                  | une coupe hors de la liste fermée ; une taille portée par le mannequin hors de la grille du produit                                                                                                 |
| `setColourMedia(couleur, images)`                            | une couleur que le produit ne déclare pas ; une image en double                                                                                                                                     |
| `setGalleryMedia(images)`                                    | une image en double                                                                                                                                                                                 |
| `changeSlug(slug)`                                           | un slug mal formé ; l'unicité se tient en base, anciens slugs compris (§ 5.9)                                                                                                                       |
| `setSeo(titre, description)`                                 | un titre ou une description au-delà des longueurs que les moteurs affichent                                                                                                                         |
| `archive()`                                                  | un produit en ligne : il se dépublie d'abord                                                                                                                                                        |

**Le parcours d'un t-shirt** : un brouillon qui déclare ses axes dès sa
création, puis la génération de la grille ; la première déclinaison créée
devient la déclinaison par défaut d'elle-même. Un produit né sans axe (un
mug) peut en recevoir un ensuite : ses déclinaisons existantes restent sans
valeur pour ce nouvel axe, et la règle de publication les refuse tant qu'elles
ne sont pas arrêtées. Un produit change de catégorie par `moveToCategory`,
sous le verrou de l'arbre des catégories, et une catégorie qui range encore
des produits non archivés ne s'archive pas.

**Générer la grille est le geste courant.** Un t-shirt en 5 tailles et 6
couleurs se crée en un geste, avec un prix commun ; les exceptions (le XXL plus
cher) se corrigent ensuite par `changePrice`. Ajouter une couleur plus tard,
c'est rejouer le geste avec la couleur de plus : seules les 5 nouvelles
combinaisons naissent.

Le **SKU** est assigné à la création de la déclinaison, par un générateur du
domaine (copie assumée de l'idée de `pim/catalogue/product/domain/services/`,
sans import), et ne change plus : la commande et le stock le portent en
snapshot. Sa forme : `FS-K7M3QT-M-03`, la racine du produit (unique, suffixée
en cas de collision, jamais réécrite), le code de taille et le rang de
création. La couleur et le format n'y entrent pas : leurs noms se modifient,
et un SKU figé mentirait.

**L'unicité d'une combinaison** taille × couleur × format parmi les
déclinaisons non supprimées est tenue par l'agrégat et par la base, sur une
colonne dérivée `combination_key` qu'un `CHECK` empêche de mentir. Une
déclinaison arrêtée garde sa combinaison : la réactiver ne peut donc pas
entrer en conflit.

### 5.5 Les value objects

| Value object        | Règle                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Composition`       | des fibres et leurs pourcentages entiers ; somme = 100 ; pas deux fois la même fibre ; fibre dans une liste fermée                                                                                |
| `CareInstruction`   | un code de la liste fermée des symboles d'entretien (lavage, blanchiment, séchage, repassage, nettoyage professionnel)                                                                            |
| `CountryCode`       | un code ISO 3166-1 alpha-2                                                                                                                                                                        |
| `Traceability`      | les pays de tissage ou de tricotage, de teinture ou d'impression, de confection (`CountryCode`) ; la part de matière recyclée, en pourcentage entier de 0 à 100 ; chaque champ facultatif (§ 9.5) |
| `Fit`               | une coupe d'une liste fermée (ajustée, droite, ample, oversize)                                                                                                                                   |
| `ModelWearing`      | la taille que porte le mannequin et sa hauteur en centimètres, entier positif                                                                                                                     |
| `Gtin`              | 8, 12, 13 ou 14 chiffres, clé de contrôle juste (EAN-13 le plus souvent)                                                                                                                          |
| `PackageDimensions` | longueur, largeur, hauteur en millimètres, entiers positifs                                                                                                                                       |
| `Slug`              | minuscules, chiffres et tirets, sans tiret en tête ni en fin, 80 caractères au plus                                                                                                               |
| `SeoText`           | un titre de 70 caractères au plus, une description de 160 au plus                                                                                                                                 |
| `HexColour`         | `#RRGGBB`                                                                                                                                                                                         |
| `Money`             | centimes, entier, positif ou nul                                                                                                                                                                  |
| `Sku`               | la forme produite par le générateur                                                                                                                                                               |

Les symboles d'entretien et les pays ne sont **pas** des tables : une liste
fermée par une norme n'a aucune écriture qu'une règle puisse refuser. Ce serait
une donnée qui ne devrait pas exister.

### 5.6 La règle de publication

`publication/` porte un service de domaine pur : « ce produit est-il
publiable ? ». Il confronte le produit au gabarit de sa catégorie et rend la
liste des manques, pas un booléen :

- au moins une déclinaison active, avec un prix ;
- les axes exigés par le gabarit déclarés et remplis ;
- une composition si le gabarit l'exige ;
- un poids sur chaque déclinaison active (le sien ou celui du colis par défaut
  de la catégorie) : l'expédition en a besoin ;
- au moins une image ; et si le produit a un axe couleur, **au moins une image
  pour chaque couleur active** : le client qui choisit « vert » voit du vert ;
- un slug.

`product.publish()` refuse avec cette liste (`BusinessError`, 409, chaque
manque nommé en clair dans le message). Les manques en données structurées
se lisent par `GET …/publication-gaps` : une erreur HTTP ne porte que des
faits numériques (`PublicErrorFacts`), ici leur nombre. Un brouillon
incomplet s'enregistre : la règle ne s'applique qu'au moment de publier. Une
déclinaison active doit avoir une valeur pour **chaque axe déclaré**, exigé
par le gabarit ou non.

**Un produit en ligne reste modifiable, sans se casser.** Tout geste sur un
produit publié relève ses manques avant et après : il refuse
(`PublishedProductWouldBreakError`, 409) ce qui en ajoute un (la dernière
image d'une couleur active retirée, la composition exigée effacée…). Il
compare avant et après plutôt que d'exiger zéro manque : un gabarit de
catégorie changé après la publication ne fige pas le produit (§ 5.3).

### 5.7 Dépublier, archiver, restaurer, supprimer

Quatre gestes distincts, avec la même sémantique que le référentiel du café
(`ProductStatus` : `draft`, `published`, `archived`, `deleted` ;
[`pim/plan-effacer-une-fiche-archivee.md`](../pim/plan-effacer-une-fiche-archivee.md)).
**Aucun ne détruit une ligne** (CLAUDE.md, § 3 : pas de DELETE physique) : un
SKU ne revient jamais, et la commande garde son snapshot.

```mermaid
stateDiagram-v2
  [*] --> Brouillon: draft
  Brouillon --> EnLigne: publier
  EnLigne --> Brouillon: dépublier
  Brouillon --> Archivé: archiver
  Archivé --> Brouillon: restaurer
  Archivé --> Supprimé: supprimer
```

| Geste         | Ce que ça veut dire                                                                                                                                      | Réversible                                                         | Ce que l'agrégat refuse                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------- |
| **Dépublier** | une pause : le produit sort de la boutique, reste dans le catalogue courant, se republie quand on veut                                                   | oui, en republiant                                                 | un produit qui n'est pas en ligne            |
| **Archiver**  | une fin de vie : le produit sort du catalogue courant, se consulte dans l'onglet « Archivés »                                                            | oui, par **restaurer**                                             | un produit en ligne : il se dépublie d'abord |
| **Restaurer** | l'archivé revient en **brouillon**, jamais directement en ligne : gabarit, prix ou images ont pu changer, il repasse par la règle de publication (§ 5.6) | —                                                                  | un produit qui n'est pas archivé             |
| **Supprimer** | il disparaît de tous les écrans du back-office ; seul le journal le garde (`product.deleted`, SKU et nom)                                                | pas depuis l'écran : par un geste d'entretien, à partir du journal | un produit qui n'est pas archivé             |

**Archiver ou restaurer ce qui l'est déjà ne fait rien** (ni écriture, ni
fait) : un geste rejoué n'est pas une erreur. Dépublier un produit qui n'est
pas en ligne, ou supprimer hors de l'archive, sont en revanche refusés : ils
désignent un autre état que celui qu'on voit.

**Supprimer ne se fait que depuis l'archive.** C'est le seul garde-fou, comme
au PIM : on ne supprime pas par erreur un produit vivant, et il n'y a pas de
condition « jamais vendu » (les commandes portent leur snapshot). Les quatre
gestes relèvent du droit d'écriture du catalogue ; la confirmation de
suppression répète le SKU et le nom.

**Les autres agrégats suivent la même grammaire**, sans l'étape « en ligne » :

| Agrégat             | Archiver                                                                            | Restaurer                                                        | Supprimer                      |
| ------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------ |
| Déclinaison         | `discontinue` : plus vendable, reste visible sur le produit                         | `reactivate` : revendable, sa combinaison doit être encore libre | depuis l'état arrêté seulement |
| Taille d'une grille | `retireSize` : plus utilisable pour une nouvelle déclinaison                        | `restoreSize`                                                    | non : elle vit dans la grille  |
| Grille, couleur     | `archive` : plus proposée ; les déclinaisons existantes la gardent                  | `restore`                                                        | depuis l'archive seulement     |
| Catégorie           | `archive` : refusé tant qu'une sous-catégorie ou un produit non archivé y est rangé | `restore` : refusé si son parent est archivé                     | depuis l'archive seulement     |

Chaque geste émet son fait (`product.unpublished`, `product.archived`,
`product.restored`, `product.deleted`, `variant.discontinued`,
`variant.reactivated`…), avec la richesse du § 6.

**Laissé au plan du stock** : archiver un produit dont il reste du stock. Le
catalogue ne connaît pas le stock et ne refuse donc pas ; le stock écoute
`product.archived` et dira, dans son plan, s'il signale ce reliquat.

### 5.8 Les images par couleur

Le produit a une **galerie générale** (photos d'ambiance, détails communs) et
une **galerie par couleur**, ordonnée. La boutique montre, pour la couleur
choisie, sa galerie puis la galerie générale ; la première image d'une
couleur sert de vignette dans les listes, et la pastille de la couleur prend
le `HexColour` de l'agrégat `Colour`. Les images vivent dans la médiathèque :
le produit ne garde que leurs adresses (l'URL est l'identité d'une image à
la médiathèque) et vérifie qu'elles y sont déposées avant de les accrocher, et implémente
`media/channels/carriers/` pour dire à la médiathèque qui les affiche.

### 5.9 L'adresse de la page

Chaque produit a un **slug** (`/t-shirt-folie-noir` → `t-shirt-folie`), unique
dans le catalogue. Le changer sur un produit déjà publié garde l'ancien dans
l'historique de l'agrégat : la boutique répond une **redirection permanente**
de l'ancienne adresse vers la nouvelle, et un lien partagé ou un résultat de
recherche ne meurt pas. Un slug, ancien ou courant, n'est **jamais repris**
par un autre produit, même supprimé : une contrainte unique en base sur
l'ensemble des slugs le tient. Le titre et la description pour les moteurs de
recherche ont des longueurs bornées ; sans eux, la boutique prend le nom et le
début de la description.

### 5.10 L'historique des prix et le prix de référence

Chaque changement de prix d'une déclinaison s'inscrit dans son historique
(instant du `Clock`, ancien prix, nouveau prix), écrit dans la même
transaction que le prix. Le catalogue sait alors répondre au **prix de
référence** d'une déclinaison à un instant : le plus bas pratiqué pendant les
30 jours qui précèdent. C'est ce que la réglementation des annonces de
réduction de prix demande d'afficher à côté d'un prix barré (directive
Omnibus) ; la règle exacte, et ses exceptions, sont à faire confirmer avant le
premier prix barré. Le catalogue ne barre rien lui-même : il fournit la
lecture, la promotion l'utilise (§ 7).

### 5.11 `Collection` — la mise en avant

La catégorie **range** (un t-shirt est un t-shirt), la collection **met en
avant** (« Nouveautés », « Capsule été », « Édition limitée Noël »). Un
produit a une catégorie et peut être dans plusieurs collections.

| Geste                                           | Ce que l'agrégat refuse                        |
| ----------------------------------------------- | ---------------------------------------------- |
| `Collection.declare(nom, slug)`                 | un nom vide, un slug mal formé                 |
| `addProduct(produit, position?)`                | un produit déjà dans la collection             |
| `removeProduct(produit)`                        | un produit absent                              |
| `reorder(produits)`                             | une liste qui n'est pas une permutation exacte |
| `schedule(début?, fin?)`                        | une fin avant le début                         |
| `setCover(image)`, `setSeo(titre, description)` | mêmes règles que le produit                    |
| `archive()`, `restore()`, supprimer             | la grammaire du § 5.7                          |

**L'ordre est celui que l'équipe choisit**, pas un tri : c'est le geste du
merchandising. Une collection programmée s'affiche entre ses deux instants,
lus au `Clock`. La collection référence des produits par identifiant ; sa
lecture publiée ne rend que ceux qui sont en ligne, dans l'ordre choisi. Un
produit archivé n'en est pas retiré : restauré et republié, il reprend sa
place.

La collection a aussi un nom qui se change (`rename`) et une adresse qui se
change comme celle du produit (§ 5.9) : l'ancienne est gardée, et une adresse
n'est jamais reprise par une autre collection, même supprimée
(`collection_slug`). Un produit **supprimé** cesse de compter : les lectures
l'écartent dans la requête, et l'agrégat ne le voit plus (sa ligne d'ordre
part à la prochaine écriture de la collection). La couverture est une URL de
médiathèque vérifiée déposée, et fait de la collection un porteur de l'image
(`folie_shop_collection` dans `media/channels/carriers/`).

## 6. Ce que le catalogue publie (`channels/`)

Le propriétaire parle de ce qui est à lui (CLAUDE.md, § 3) : un port étroit par
lecture, rangés dans l'`index.ts` du canal sous « ce que le catalogue sait
répondre ».

| Lecture                     | Pour qui            | Ce qu'elle rend                                                                                                                                        |
| --------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PublishedProductReader`    | la boutique         | par slug : le produit en ligne, ses déclinaisons, ses galeries par couleur, sa fiche, sa coupe ; ou la redirection si le slug est ancien               |
| `ListingReader`             | la boutique         | une catégorie ou une collection, filtrée et triée, **avec le compte de chaque filtre**, en quatre requêtes quel que soit le nombre de produits (§ 6.3) |
| `PublishedCollectionReader` | la boutique         | une collection montrée maintenant (en service et dans sa fenêtre, au `Clock`), ses produits en ligne dans l'ordre choisi                               |
| `ReferencePriceReader`      | la promotion        | par lot de SKU et un instant : le prix le plus bas des 30 jours précédents (§ 5.10)                                                                    |
| `VariantSnapshotReader`     | la commande         | par lot de SKU : nom, taille, couleur, prix TTC, taux de TVA, poids, dimensions, GTIN                                                                  |
| `SellableVariantsReader`    | le panier, le stock | par lot de SKU : existe, actif, produit en ligne                                                                                                       |

| Fait                    | Émis quand                                   |
| ----------------------- | -------------------------------------------- |
| `product.published`     | le produit passe en ligne                    |
| `product.unpublished`   | il sort de la boutique                       |
| `variant.added`         | une déclinaison est créée (le stock s'ouvre) |
| `variant.price_changed` | le prix TTC change                           |
| `variant.discontinued`  | une déclinaison est arrêtée                  |
| `product.slug_changed`  | l'adresse change (ancien et nouveau slug)    |
| `collection.reordered`  | l'ordre choisi d'une collection change       |

**Pas de `collection.published`** (décidé par Hugo le 2026-12-14) : une
collection n'a pas de geste « publier ». Elle se montre quand elle est en
service et que le `Clock` est dans sa fenêtre, et c'est la lecture publiée qui
le déduit (`isCollectionOnShow`). Un fait daté par l'horloge — « elle paraît
maintenant » — demanderait un planificateur pour l'écrire à l'instant du début.

**Un fait porte ce que ses lecteurs voudront, pas seulement un
identifiant.** Un fait de déclinaison porte son SKU, son produit, sa
catégorie, ses trois valeurs d'axe par identifiant **et** par libellé (code
de taille, nom français de la couleur, libellé français du format) et, s'il y
a lieu, son prix TTC. Un fait de
produit porte sa catégorie. L'analytics (§ 6.2) se bâtit sur ces faits sans
relire les tables du catalogue ; un fait trop maigre obligerait plus tard à
relire l'état courant, qui a changé depuis, ou à rejouer l'histoire.

Les faits sont écrits dans la boîte d'envoi dans la même transaction que
l'état : dans le module du catalogue, le jeton `Journal` est lié au journal
annonceur (`CatalogueAnnouncer.alongside`), qui inscrit aussi dans la boîte
d'envoi les faits que `CATALOGUE_DURABLE_FACTS` déclare, avec la même charge. Tout
geste du catalogue en profite sans le savoir : aucun ne peut l'oublier. Un fait s'écrit `sujet.verbe`, avec un seul point (le catalogue des
faits du journal le refuse autrement) ; le sujet porte le préfixe du bloc :
`folie_shop_product.published`, `folie_shop_colour.archived`. Les noms du
tableau ci-dessus sont dits sans ce préfixe pour la lecture. Ce sont des
valeurs écrites : elles ne se renommeront pas.

### 6.1 Le journal : le port de la plateforme

Le catalogue n'a pas de journal à lui. Chaque geste écrit son fait par le port
`Journal` de `platform/journal/`, celui que le référentiel, l'annuaire staff
et le commerce utilisent, dans la transaction du geste : l'écriture est
bloquante, une panne du journal annule le geste. Chaque fait appartient au
module `folie_shop` du journal, et l'écran Journal du back-office le filtre et
le dit en phrase comme les autres.

**Le sujet d'un fait est un texte libre.** `JournalFact.subjectType` est une
`string`, la colonne `subject_type` de `growth.activity_events` n'a pas de
`CHECK`, et la table porte déjà bien plus que des clients (`order`,
`delivery_round`, `production_day`…). Un client textile s'écrit
`folie_shop_customer` le jour où la commande et les comptes l'émettront, sans
rien réserver avant (vérifié au lot C1, le 2026-12-13). La seule liste fermée
voisine est celle des **modules** du journal (`activityModuleSchema`,
`packages/contracts/backoffice/`) : elle porte `folie_shop` depuis C2.

**Ce que le journal coûte à chaque famille de faits** : sa déclaration dans
`packages/contracts/backoffice/src/journal-facts/`, le préfixe de son sujet
rangé sous le module `folie_shop` (`lafoliecoffee/growth/domain/activity-module.ts`,
où vit la table du journal), et une phrase par fait au back-office
(`shared/journal/phrases/`). Les tests de clôture refusent un fait sans module
ou sans phrase.

La table vit dans `growth`, un schéma du café. Ce n'est pas un obstacle à
l'extraction : le bloc ne connaît que le port, et le jour du départ
l'adaptateur se rebranche sur une table à lui. Même chose pour la boîte
d'envoi (`platform`), reprise telle quelle.

### 6.2 L'analytics : à écrire, dans le bloc

`lafoliecoffee/growth` et `lafoliecoffee/reporting` sont taillés pour le café
B2B (prospects, codes NAF, zones de marché, élan d'un compte société) : ils ne
se reprennent pas. Les questions du textile sont autres : ventes par
déclinaison, taille et couleur, rotation du stock et ruptures, paniers
abandonnés, retours par motif.

Elles vivront dans un sous-contexte `folie-shop/reporting/`, tenu par une
**projection** des faits du bloc, jamais par une lecture des tables du
catalogue ou de la commande. Il n'est pas dans ce plan : le catalogue n'en
doit que la richesse de ses faits (ci-dessus). Dans le back-office, ce sera
une entrée de plus dans l'espace Analytics. Le trafic, les Web Vitals et la
santé de la boutique passent par `ops`, qui n'a besoin que de connaître les
fronts textile.

### 6.3 Les filtres de la boutique

La liste d'une catégorie ou d'une collection se filtre par **taille, couleur,
matière principale, format, coupe et fourchette de prix**, se trie (nouveautés, prix,
ordre choisi pour une collection), et rend avec les produits **le compte de
chaque valeur de filtre** (« M (12) », « Vert (4) »).

Elle se sert d'une **projection** que le catalogue tient lui-même, dans son
schéma (`folie_shop.listing_variant`) : une ligne par déclinaison en ligne
(produit publié, déclinaison active pourvue d'un prix), avec les champs
filtrables dénormalisés. Elle est réécrite par le dépôt du produit, dans la
transaction de **chaque** enregistrement du produit : publier, dépublier, un
prix, un arrêt, une coupe, une composition, un déplacement, une archive, une
suppression la suivent sans qu'aucun geste y pense. La taille et la couleur y
restent des identifiants : leurs codes et leurs noms se lisent au référentiel
au moment de la lecture, un renommage ne récrit rien. Une liste filtrée se lit
en **quatre** requêtes (le périmètre, les comptes, la page, les vignettes),
quel que soit le nombre de produits, et non une lecture par produit (§ 8.2, la
base facturée à l'opération).

La table naît vide : les produits déjà en ligne y entrent par la
reconstruction (`POST /folie-shop/admin/listing/rebuild`, idempotente), à
lancer une fois après le déploiement qui la crée — au back-office, « Reconstruire
la vitrine » sur la liste des produits, après confirmation.

Une valeur cochée filtre sur **une** déclinaison (« M et vert » : un produit qui
a une déclinaison M verte) ; le compte d'une valeur applique tous les autres
filtres, pas le sien. Une catégorie liste ses produits à elle, **sans** ceux de
ses sous-catégories (tranché au lot C8 : rien ne le demande, et une page de
catégorie parente peut composer les listes de ses enfants). « Nouveautés »
trie par l'identifiant du produit, un ULID : le plus récemment créé d'abord.

« Disponible seulement » n'est pas un filtre du catalogue : il ne connaît pas
le stock. La boutique compose la liste du catalogue avec la lecture du stock,
par lot de SKU.

---

## 7. Ce qui reste hors du catalogue

- **Le stock** : sous-contexte `folie-shop/stock/`, clé = SKU, abonné à
  `variant.added` et `variant.discontinued`. Plan à part :
  [`plan-stock.md`](plan-stock.md).
- **Les prix promotionnels et les remises** : côté commande ou boutique. La
  déclinaison ne porte que le prix public TTC ; la promotion lit le prix de
  référence (§ 5.10) pour afficher un prix barré conforme.
- **Le coût de revient et la marge** : la Folie Shop produit ses vêtements, le
  coût d'un modèle (tissu, façon, impression) appartient à la production ou au
  stock, pas à la fiche. Plan à part.
- **Les produits liés** (« complétez la tenue », « vous aimerez aussi ») : une
  lecture tirée de l'analytics quand elle existera, ou une liste choisie à la
  main sur le produit. Après la v1.
- **Les révisions et la publication programmée** : pas au départ ; le journal
  suffit. On copiera le mécanisme du PIM quand le besoin sera là.
- **La commande, l'expédition, les comptes clients** : un plan chacun, des
  sous-contextes du bloc `folie-shop` (§ 3).

---

## 8. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                                                                                                         | Agent       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| C1  | ✅ 2026-12-13, `18a8d184f` — **Socle** : `src/folie-shop/`, `FolieShopModule` et son `RouterModule`, schéma `folie_shop` au `datasource`, lignes de la matrice du § 3 et de `context-boundaries` / `prisma-model-ownership` **avant** tout autre fichier, ressource de droit `folie_shop_catalogue` (migration ; accordée à l'écran), les portes du § 8.1       | `batisseur` |
| C2  | ✅ 2026-12-13, `bcfd7110c` — `SizeChart` (guide des mesures compris) et `Colour` : agrégats, adaptateurs, routes admin, tests aux trois niveaux                                                                                                                                                                                                                 | `batisseur` |
| C3  | ✅ 2026-12-13 — `Category`, son gabarit et son colis par défaut                                                                                                                                                                                                                                                                                                 | `batisseur` |
| C4  | ✅ 2026-12-13 — C4a `0681da81d` (produit, axes, grille, SKU, prix et historique), C4b (colis, GTIN, références ; supprimer un produit libère ses codes) — `Product` et ses déclinaisons : axes, génération de la grille, SKU, prix et changement en lot, historique des prix, colis, GTIN, référence de modèle et référence fournisseur ; la grammaire du § 5.7 | `batisseur` |
| C5  | ✅ 2026-12-13 — Fiche textile : composition (ordre normalisé par part décroissante), entretien, coupe et mannequin, traçabilité ; images générales et par couleur, par URL de médiathèque (`product_media`), porteur `folie_shop_product` de `media/channels/carriers/` ; la galerie d'une couleur retirée reste rattachée sans paraître                        | `batisseur` |
| C6  | ✅ 2026-12-13 — Adresse et SEO : slug, anciens slugs, redirection ; règle de publication complète (§ 5.6)                                                                                                                                                                                                                                                       | `batisseur` |
| C7  | ✅ 2026-12-14 — `Collection` : mise en avant, ordre choisi, programmation ; `collection.published` reste à trancher en C8 (geste ou fait déduit)                                                                                                                                                                                                                | `batisseur` |
| C8  | ✅ 2026-12-14 — `channels/` : les lectures du § 6, la projection des filtres (§ 6.3), le prix de référence, les faits durables                                                                                                                                                                                                                                  | `batisseur` |
| C9  | ✅ 2026-12-14 — C9a à C9d (§ 8.0) — écrans du back-office dans l'espace Folie Shop : grille en un geste, galeries par couleur glissées-déposées, prix en lot, aperçu de la fiche, collections, reconstruction de la vitrine                                                                                                                                     | `pablo`     |

Chaque lot ajoute ses migrations (additives) et passe `lecteur-de-migrations`.
Le plan ne touche ni à l'argent facturé, ni à des données vivantes, ni à une
frontière de sécurité existante : il ne passe pas par `vitruve`. Le lot qui
ouvrira l'encaissement ou la facture textile, lui, y passera.

### 8.0 Le lot C9, découpé

Les écrans vivent dans un espace de premier niveau du back-office,
`apps/lfd-backoffice-frontend/src/app/folie-shop/`, route `/folie-shop`, sous
le droit `folie_shop_catalogue` : la Folie Shop est une application, pas une
rubrique du PIM du café (dont aucun composant n'est repris, § 1). fold-ng
d'abord, un dossier par composant. La porte axe n'existe aujourd'hui que pour
la boutique (`lfc-ecommerce-frontend`) : le back-office n'en a pas, et les écrans
de C9 ne sont donc vérifiés par aucune passe axe (question ouverte à Hugo).

**Les contrats.** Les vues que l'API d'administration rend sont décrites une
fois, dans `packages/contracts/backoffice/src/folie-shop/` (l'audience du
back-office, § 8.2) ; le front les lit, et chaque contrôleur annote sa
réponse avec le type du contrat, pour qu'une vue qui dérive ne compile plus.

**Le compte des lectures.** Chaque écran dit, avant d'être bâti, combien
d'appels il fait à l'ouverture : **deux** au plus, la page et les vocabulaires.
Les écrans des collections n'en font qu'**un** : la collection porte le nom et
le statut de ses produits, et la liste des produits à ajouter n'est lue qu'au
premier geste « Ajouter un produit ». Une
route d'administration `GET /folie-shop/admin/vocabularies` rend en une
lecture tout ce qu'un écran propose de choisir : grilles et couleurs en
service, arbre des catégories en service, vocabulaire textile fermé. La vue
d'un produit porte le nom de sa catégorie, ses manques de publication et, par
déclinaison, le prix le plus bas des 30 jours (§ 5.10) : la fiche n'a rien à
relire à côté (décidé le 2026-12-14, au bâti de C9b).

| Sous-lot | Écrans                                                                                                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C9a      | L'espace et sa navigation ; grilles de tailles (et guide des mesures), couleurs ; arbre des catégories, gabarit et colis par défaut ; archiver, restaurer, supprimer                                    |
| C9b      | Liste des produits (filtrée par catégorie et statut) ; création ; fiche : identité, axes, **grille en un geste**, déclinaisons, **prix en lot**, colis, GTIN, références                                |
| C9c      | Fiche textile (composition, entretien, coupe, traçabilité) ; **galeries par couleur glissées-déposées** depuis la médiathèque ; adresse et SEO ; publication et ses manques                             |
| C9d      | **Aperçu de la fiche** — son contenu tel que la boutique le servira, tiré de la vue d'administration sans appel ; collections (ordre glissé-déposé, fenêtre, couverture) ; reconstruction de la vitrine |

### 8.1 Les portes

- `context-boundaries` connaît le bloc dès C1 : un dossier qu'elle ne nomme pas
  est rangé « inconnu ». Ligne : `folie-shop` importe `staff` (autorisation),
  `platform`, et les canaux de `media` ; personne ne l'importe hors
  `appBootstrap` et `dev` ; `lafoliecoffee ↔ folie-shop` interdit dans les deux
  sens.
- **Nommage** : un modèle déclaré `@@schema("folie_shop")` commence par
  `FolieShop`, et un modèle préfixé `FolieShop` est dans `folie_shop`. Extension
  de `prisma-schema-layout` ou porte neuve, au choix du lot.
- **Collision de routes** : une porte qui refuse deux contrôleurs résolvant la
  même méthode et le même chemin, sur toute l'API. Elle protège le bloc et tout
  le reste ; elle s'écrit en C1.

### 8.2 Ce que le café nous a appris

Chaque règle ci-dessous a coûté au café une bascule, un incident ou une
reprise. Sur le textile, elle coûte une ligne dans un lot. Celles qui ne
concernent pas le catalogue sont rattachées au plan qui les portera.

| Leçon du café                                                                                                                     | Ce que fait la Folie Shop                                                                                                                                              | Où            |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Le prix a été saisi HT, puis ancré au TTC (`ProductVariant.priceCents`, `pricing/centime-et-tva/architecture-prix-ancre-ttc.md`). | Prix public TTC en centimes dès la première colonne. Une seule arithmétique : panier, commande et facture lisent le même calcul.                                       | C4 ; commande |
| Des contextes en « transaction script » ont dû passer en agrégats (§ 3.1).                                                        | Aucun CRUD : chaque contexte, référentiel compris, est un agrégat chargé, muté par une méthode métier, enregistré.                                                     | C2 à C6       |
| Des frontières ont été franchies avant que les portes existent, deux fois en SQL (CLAUDE.md, § 1).                                | Les portes connaissent le bloc avant son premier fichier ; nommage `FolieShop*` et collision de routes en plus (§ 8.1).                                                | C1            |
| Des métiers ont lu les tables d'un autre avant la règle « le propriétaire parle de ce qui est à lui ».                            | Lectures nommées et faits publiés dès le catalogue (§ 6), faits riches pour ne jamais relire les tables.                                                               | C6            |
| Un abonné en mémoire laisse deux blocs en désaccord après un redémarrage (`durable-cross-block`).                                 | Boîte d'envoi et `@DurableHandler` dès le premier abonné (le stock sur `variant.added`).                                                                               | C6 ; stock    |
| Une période « pré-release » où l'on cassait, puis une remise à blanc de la production (CLAUDE.md, § 0).                           | Les règles du § 0 dès le premier client réel ; aucun outil de remise à blanc, même pour le dev.                                                                        | toujours      |
| `@lfd/contracts` a dû être découpé par audience après coup.                                                                       | Un paquet de contrats par audience dès le premier écran.                                                                                                               | C7            |
| La boutique du café se déploie sous un budget de poids, et une valeur du baril de contrats y a fait entrer zod.                   | Un budget mesuré sur le bundle servi, dès la première version de la boutique textile.                                                                                  | boutique      |
| L'accessibilité est arrivée en pré-audit sur une boutique déjà en ligne.                                                          | La porte axe sur chaque écran dès C7 ; fold-ng d'abord.                                                                                                                | C7 ; boutique |
| La base est facturée à l'opération, et c'est l'écran qui multiplie les lectures.                                                  | Une fiche produit se sert en une lecture publiée (`PublishedProductReader`), jamais une par déclinaison ; le nombre de lectures par écran se compte avant de le bâtir. | C6, C7        |
| E-mails de la finance partis trop tôt, IBAN à tenir hors des e-mails, adresses en rebond dur perdues.                             | Interrupteur auto/manuel sur chaque e-mail d'argent, manuel par défaut ; IBAN sur la facture seulement ; essai sur une adresse de test avant tout envoi réel.          | commande      |
| De l'observabilité et du cache bâtis à la main.                                                                                   | Les outils standards d'abord (Sentry, OpenTelemetry, `lru-cache`).                                                                                                     | toujours      |
| Des fixtures datées en dur sont passées au rouge d'elles-mêmes (CLAUDE.md, § 5).                                                  | Port `Clock` partout, fixtures relatives (`daysAgo`).                                                                                                                  | toujours      |

**Ce que l'expérience du café ne couvre pas** : le stock (réservation au
panier, deux paniers sur la dernière pièce), les retours et échanges, et
l'expédition par transporteur. Le café n'a jamais eu ces problèmes. Ce sont
les trois plans qui passeront par `vitruve` : ils touchent l'argent et des
données vivantes.

## 9. Questions ouvertes

### 9.1 La TVA — tranché

**Décidé par Hugo le 2026-12-13 : 20 % sur tout le catalogue.** Le taux n'est
ni sur la catégorie ni sur le produit : c'est une constante du domaine
(`FOLIE_SHOP_VAT_RATE`), et le prix TTC de la déclinaison s'entend à ce taux.
Un goodie alimentaire à 5,5 % n'est pas vendu ; s'il l'était un jour, le taux
passerait sur la catégorie par une migration additive.

**Vendre à l'étranger : la règle de Hugo est « la TVA française
s'applique ». À faire confirmer par l'expert-comptable avant la première vente
hors de France**, parce que la règle générale que je connais est plus fine :

- vers un **particulier de l'Union européenne**, la TVA française s'applique
  tant que les ventes à distance vers toute l'Union restent sous un seuil
  annuel (10 000 € depuis 2021) ; au-delà, c'est la TVA du pays de livraison,
  déclarée par le guichet unique (OSS) ;
- vers une **entreprise de l'Union** avec un numéro de TVA valide : facture
  hors taxe, autoliquidation par l'acheteur ;
- **hors de l'Union** : exportation exonérée de TVA française, droits et taxes
  du pays d'arrivée à la charge de l'acheteur.

Rien de cela ne touche le catalogue, qui affiche le prix TTC français. Le taux
appliqué à une vente se décide à la **commande**, d'après le pays de livraison
et l'acheteur : c'est son plan qui le portera, avec la question qu'il pose (à
taux étranger, garde-t-on le TTC affiché ou le hors taxe ?).

### 9.2 La personnalisation — tranché

**Exclue de la v1** (décidé par Hugo le 2026-12-13). Ni flocage ni broderie
d'un prénom. Si elle vient, ce seront des options à supplément sur le produit,
qui ne touchent pas la clé des déclinaisons ; elle touchera la commande et la
facture, et aura son plan.

### 9.3 L'axe « format » — tranché

**Un troisième axe, dès C4** (décidé par Hugo le 2026-12-13). Certains
goodies se déclinent sur autre chose qu'une taille ou une couleur : la
contenance d'un mug (30 cl, 45 cl), le format d'une affiche (A3, A2), le poids
d'un sachet (250 g, 1 kg). Le format est une **liste ordonnée de libellés
déclarée par le produit** (traduisibles, § 9.4), au même rang que la taille et
la couleur, exigée ou non par le gabarit. Une déclinaison est une combinaison
de trois valeurs facultatives ; la clé d'unicité les porte toutes les trois
dès la première migration de C4. La génération de la grille croise les trois
axes déclarés, et la boutique filtre aussi par format (§ 6.3).

### 9.4 La langue — tranché

**Traduisible dès C4** (décidé par Hugo le 2026-12-13). Les textes d'une
fiche (nom, description, libellés de format, titre et description
SEO), d'une catégorie, d'une collection et d'une couleur sont des
`LocalizedText` : le français obligatoire, les autres langues facultatives.
La boutique retombe sur le français quand une traduction manque. Le **slug**
reste unique et non traduit en v1 : une adresse par langue serait un sujet de
référencement à part. Les listes fermées (fibres, symboles d'entretien,
coupes, pays) ne sont pas des textes saisis : leurs libellés sont servis en
français par le vocabulaire du catalogue, et leur traduction viendra avec
la boutique en langue étrangère.

### 9.6 « Biologique » et les labels

La composition n'emploie que les noms de fibres du règlement européen (« coton »,
jamais « coton biologique ») : « biologique » et « recyclé » sont des
**allégations**, pas des fibres. La part recyclée est portée par la
traçabilité (`recycledPercent`). « Biologique », et les labels qui le
prouvent (GOTS, OEKO-TEX…), ne sont pas modélisés : une allégation affichée
doit pouvoir se justifier, et la forme de cette preuve (certificat, numéro,
date de validité) reste à décider avec Hugo avant qu'un produit l'affiche.

### 9.7 Un prix de 0 € est publiable — tranché

Décidé par Hugo le 2026-12-14 : 0 est un prix (un goodie offert), et la règle
de publication ne refuse qu'une déclinaison **sans** prix. Une erreur de saisie
à 0 passe donc aussi : c'est la relecture de la fiche qui la rattrape, pas la
publication.

### 9.5 Les obligations du producteur textile

La Folie Shop **fabrique ses vêtements** et les met elle-même sur le marché :
elle est « producteur » au sens de la réglementation, ce qui pèse plus qu'un
revendeur. Trois sujets, **à faire vérifier, non tranchés ici** :

- **la composition et l'étiquetage** (règlement européen sur les noms de
  fibres) : couverts par `Composition` et `CareInstruction` ;
- **l'information environnementale de la loi AGEC** (pays de tissage, de
  teinture, de confection, part recyclée…) : obligatoire au-delà de seuils de
  chiffre d'affaires et de volume dont je n'ai pas vérifié la valeur en
  vigueur. `Traceability` porte les champs dès C5, facultatifs ; les rendre
  exigés par le gabarit est un réglage, pas un chantier ;
- **la filière de responsabilité élargie du producteur (REP) textile** :
  adhésion à l'éco-organisme, éco-contribution par pièce mise sur le marché,
  identifiant unique à afficher. Si elle s'applique, l'identifiant est une
  donnée de la société (`legal-entities`) et l'éco-contribution une donnée de
  la commande ou de la facture, pas du catalogue ; le catalogue n'en doit que
  la catégorie de chaque produit.

Ces trois points touchent l'affichage légal de la fiche produit : ils se
confirment avant la mise en ligne de la boutique, pas avant C1.
