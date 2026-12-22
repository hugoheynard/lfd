# Plan — l'analytics produit de La Folie Coffee

> **État : doc-first** (2026-12-18), rien n'est bâti. Demandé par Hugo :
> ventes par produit, évolution d'un produit, santé du catalogue.

## 1. En deux mots

Une page de plus dans l'espace Analytics du back-office, **Produits**, à côté
du chiffre d'affaires. Elle répond à trois questions :

```mermaid
flowchart LR
  A[Lignes des commandes<br/>qui comptent dans le CA] --> V[Ventes par produit<br/>classement]
  A --> E[Évolution d'un produit<br/>jour, semaine, mois + ses clients]
  C[Catalogue servi<br/>catalog_items] --> S[Santé du catalogue<br/>jamais ou plus commandés]
  A --> S
```

1. **Qu'est-ce qui se vend ?** Sur une période (le mois, 30, 90 ou 365 jours),
   chaque produit avec ses commandes, sa quantité et son chiffre HT, trié du plus
   vendu au moins vendu, avec la période précédente en regard. Un regroupement
   par famille (catégorie) en tête.
2. **Comment évolue un produit ?** En cliquant un produit : ses barres par jour,
   semaine ou mois (la forme de l'évolution de l'adoption), et les clients qui
   le commandent, du plus gros au plus petit.
3. **Qu'est-ce qui dort ?** Les produits servis au catalogue qui n'ont **jamais**
   été commandés, et ceux qui l'ont été mais **plus depuis N jours** (30 par défaut).

## 2. Partie technique

### 2.1 Où ça vit

- **Backend** : `src/lafoliecoffee/growth/`, comme le chiffre d'affaires
  (`admin-revenue-report.controller.ts`, `prisma-revenue-report.reader.ts`).
  Les lignes de commande et le catalogue servi (`catalog_items`) sont dans le
  schéma `public`, au commerce : **aucune lecture du PIM**, aucune frontière
  franchie. Le nom affiché est le `product_name_snapshot` de la ligne la plus
  récente, puis le nom courant de `catalog_items` s'il existe.
- **Routes**, sous `@AdminSurface("b2b_growth")` comme toute l'analytics, un
  contrôleur `AdminProductSalesController` (`admin/growth/products`) qui
  n'injecte que le `QueryBus` :
  - `GET /admin/growth/products?period=&month=` → le classement (Q1) ;
  - `GET /admin/growth/products/:sku/bars?grain=` → l'évolution (Q2), **404** si
    le SKU n'a ni ligne ni entrée de catalogue (§ « une lecture refuse un sujet
    inconnu ») ;
  - `GET /admin/growth/products/:sku/clients?period=` → ses clients (Q2) ;
  - `GET /admin/growth/products/dormant?days=` → la santé (Q3).
- **Contrats** dans `@lfd/backoffice-contracts`, schémas Zod stricts réutilisant
  `period`, `month` et `grain` du chiffre d'affaires.
- Un port `ProductSalesReader` (domaine), un adaptateur Prisma en SQL `GROUP BY`
  (une année de lignes ne se charge jamais en mémoire), une `Query` + un handler
  par route.
- **Front** : `apps/lfd-backoffice-frontend/src/app/analytics/produits/`, une
  entrée de plus dans le rail `analytics`, fold-ng.

### 2.2 Le périmètre : le même que le chiffre d'affaires

Les commandes retenues sont celles de `revenueScope` (statut, règlement, pas
de règlement en boutique, pas de commande offerte, jour de passation à Paris).
Le prédicat est **extrait** du lecteur du CA vers un fichier partagé du même
contexte, pas recopié : deux pages qui ne comptent pas les mêmes commandes se
contrediraient.

### 2.3 Ce que vaut le chiffre d'un produit — à dire sur la page

`line_total_cents` est le HT de la ligne **avant** les remises portées par la
commande (`discount_cents`, `voucher_discount_cents`) et hors livraison. Donc
**la somme des produits ne fait pas le CA de la page Chiffre d'affaires**, et
c'est voulu : répartir une remise de commande sur les lignes inventerait une
précision qu'on n'a pas. La page l'écrit sous le total (« avant remises de
commande et livraison ») et affiche à côté l'écart avec le CA marchandises de la
même période.

### 2.4 Les quantités

Une ligne `sale_unit = weight` compte des **grammes**. Les quantités ne
s'additionnent donc que par unité : le classement porte `pieces` et
`weightGrams` séparés, et le front affiche « 12 pièces » ou « 3,4 kg ».

### 2.5 La santé du catalogue

- **Servis** : `catalog_items` avec `withdrawn_at IS NULL` et
  `operation_only = false`.
- **Jamais commandés** : aucun `order_lines.sku` correspondant, **toutes
  commandes du périmètre confondues, sans borne de date**, avec leur date
  d'arrivée au catalogue (`received_at`) pour ne pas accuser un produit arrivé hier.
- **Endormis** : dernière commande plus vieille que `days`.
- Hypothèse à vérifier au bâti : `order_lines.sku` porte le SKU de la
  **déclinaison**, le même que `catalog_items.sku`. Si une ligne porte un SKU
  détaché (`detached_from_sku`), il se rattache à son origine.

### 2.6 Coût

La base de prod est facturée à l'opération : chaque écran fait au plus deux
requêtes agrégées. `order_lines(sku)` est déjà indexé (`orders.prisma`,
vérifié le 2026-12-18) : aucune migration.

### 2.7 Tests

Domaine (agrégation des unités, comparaison des périodes), handlers à ports
doublés, et un e2e : une commande offerte, une commande réglée en boutique et une
commande annulée ne comptent pas ; une ligne au poids ne s'ajoute pas aux pièces ;
un SKU inconnu rend 404. Fixtures en `daysAgo(n)`.

## 3. Lots

1. Backend Q1 + extraction du périmètre partagé.
2. Backend Q2 (barres, clients) et Q3 (santé).
3. Front : la page, le classement, le panneau d'un produit, la liste « qui dort ». ✅ bâti le 2026-12-19.
