# Les ventes par produit — ce qui se vend, ce qui change, qui y revient

> **La page Produits est en production depuis décembre 2026.** Ce qui est marqué
> 🟦 est sur dev depuis le 2026-12-24, pas encore en production (demandé par Hugo).

## Partie 1 — l'idée, simplement

Analytics › **Produits** répond à cinq questions, de haut en bas :

```mermaid
flowchart LR
  R["Recherche de l'en-tête<br/>« Statistiques »"] --> P["Panneau d'un produit"]
  A["Ce qui monte,<br/>ce qui baisse"] --> P
  B["L'évolution<br/>des ventes"] --> P
  C["Qui achète quoi,<br/>et qui y revient ?"] --> P
  D["Le classement"] --> P
  P --> E["Ses chiffres, ses barres,<br/>ses clients, achetés ensemble"]
  Z["Ce qui dort"]
```

| Bloc                                   | Ce qu'il montre                                                          | Ses dates             |
| -------------------------------------- | ------------------------------------------------------------------------ | --------------------- |
| Ce qui monte, ce qui baisse 🟦         | les huit plus fortes hausses et baisses, en euros ; les premières ventes | la période de la page |
| L'évolution des ventes 🟦              | les familles empilées, puis les produits de celle qu'on choisit          | 8 semaines ou 12 mois |
| Qui achète quoi, et qui y revient ? 🟦 | une bulle par produit : ses clients, et la part qui en reprend           | la période de la page |
| Par famille                            | la somme de ses produits, comparée à la période précédente               | la période de la page |
| Classement (recherche, famille 🟦)     | clients, commandes, quantité, HT et part du total, évolution             | la période de la page |
| Ce qui dort                            | les produits servis jamais commandés, ou plus depuis 30, 60 ou 90 jours  | aujourd'hui           |

- **Trouver un produit** 🟦 : taper son nom dans la recherche de l'en-tête et
  choisir « Statistiques ». Son panneau s'ouvre sur **90 jours**, toutes
  clientèles. Un produit sorti du catalogue s'y trouve encore.
- **Tous / Pros / Particuliers** 🟦 vaut pour toute la page et le panneau, sauf
  « Ce qui dort », qui regarde toutes les commandes.
- **Les quatre groupes de la carte** 🟦 se séparent aux moyennes de la période :
  les piliers, à faire découvrir, essayés peu repris, discrets. « Beaucoup » veut
  dire plus que les autres produits. En reprendre, c'est en prendre dans au moins
  deux commandes **de la période** : sur un mois, peu de clients en ont le temps.
- **Cerclé d'orange** 🟦 : un seul client fait plus de la moitié des ventes.
- **Achetés ensemble** 🟦 met deux parts face à face : « dans 78 % des commandes
  avec ce produit, contre 42 % d'habitude ». Sans la seconde, un croissant
  paraîtrait lié à tout. Le nombre de commandes est écrit : deux ne prouvent rien.
- **Le chiffre d'un produit** est le HT de ses lignes, **avant** les remises
  portées par la commande et sans la livraison. La somme des produits n'est donc
  pas le chiffre d'affaires ; la page montre l'écart.
- **La page ne dit pas ce qui rapporte** : elle ne lit aucun coût de revient.

## Partie 2 — technique

- **Routes**, sous `b2b_growth:read`, contrats `product-sales.ts`,
  `product-trend.ts`, `product-insights.ts` et `dormant-products.ts` de
  `packages/contracts/backoffice/src/` :

| Route                                           | Rend                                                       |
| ----------------------------------------------- | ---------------------------------------------------------- |
| `GET /admin/growth/products`                    | le classement, les familles, les clients de chaque produit |
| `GET /admin/growth/products/trend` 🟦           | HT par famille et par produit, à chaque pas                |
| `GET /admin/growth/products/search?q=` 🟦       | cinq produits au plus, les servis d'abord                  |
| `GET /admin/growth/products/:sku/bars`          | un produit par jour, semaine ou mois                       |
| `GET /admin/growth/products/:sku/clients`       | ses cent premiers clients                                  |
| `GET /admin/growth/products/:sku/companions` 🟦 | les dix articles le plus souvent avec lui                  |
| `GET /admin/growth/products/dormant`            | ce qui dort                                                |

- **`clientele=pro|public`** 🟦 filtre toutes ces lectures sauf `search` et
  `dormant` ; absente, toutes les commandes comptent.
- **Un SKU inconnu rend 404** sur les trois routes `:sku`.
- **Le périmètre est celui du chiffre d'affaires** : `revenueScope`
  (`growth/infrastructure/revenue-scope.sql.ts`), écrit une fois. Deux pages qui
  ne compteraient pas les mêmes commandes se contrediraient.
- **Un client** est la société, sinon la personne (`CLIENT_KEY`). Un sous-compte
  est une société : il compte pour un.
- **Les quantités** ne s'additionnent que par unité : une ligne au poids compte
  des grammes, jamais des pièces.
- **La famille** est celle du catalogue servi aujourd'hui ; un SKU qu'il ne connaît
  plus est « Hors catalogue ». Aucune lecture du référentiel.
- **`firstSale`** : aucune vente avant la période, pour la clientèle demandée.
- **L'adresse `/analytics/produits?produit=SKU`** ouvre le panneau, puis se vide :
  redemander le même produit depuis l'en-tête doit le rouvrir.
- **Les graphiques se lisent sans la souris** : sous chacun, les mêmes produits
  sont des boutons, et le classement les porte tous.

### Ce que la page coûte

Tout s'additionne en base, aucune ligne de commande n'est chargée. La page fait
quatre requêtes pour le classement, une pour l'évolution, et celles de « Ce qui
dort » ; changer de famille ou chercher dans le classement n'en fait aucune. Le
panneau fait trois lectures. Aucune migration, aucun index ajouté. Le coût réel en
production n'a pas été mesuré.
