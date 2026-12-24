# Le panier moyen — ce qui le fait monter ou baisser

> 🟦 **Sur dev depuis le 2026-12-23**, pas encore en production (demandé par
> Hugo : « voir les évolutions du panier moyen », avec les produits).

## Partie 1 — l'idée, simplement

Sur Analytics › Chiffre d'affaires, la carte « Panier moyen HT » a un bouton
**« Voir plus »**. Les trois chiffres et la période restent en haut ; dessous, le
contenu change. L'adresse porte `?vue=panier` : elle se partage.

```mermaid
flowchart LR
  C["Carte « Panier moyen »<br/>Voir plus"] --> A["Est-ce que ça monte ?"]
  C --> B["De quoi est-il fait ?"]
  C --> D["Dans quels paniers<br/>finissent les produits ?"]
  C --> E["Petits, moyens<br/>et gros paniers"]
  B --> F["Un clic sur une catégorie :<br/>ses articles"]
```

| Diagramme                                 | Ce qu'il montre                                            | Ses dates             |
| ----------------------------------------- | ---------------------------------------------------------- | --------------------- |
| Est-ce que ça monte ?                     | le panier moyen et le panier du milieu                     | 8 semaines ou 12 mois |
| De quoi est fait le panier moyen ?        | ce que chaque catégorie y apporte, en euros ou en part     | 8 semaines ou 12 mois |
| Dans quels paniers finissent les produits | un flux des catégories vers les tailles de commande        | la période de la page |
| Petits, moyens et gros paniers            | la part des commandes sous 20 €, 50 €, 100 €, et au-dessus | 8 semaines ou 12 mois |

Le filtre **Tous / Pros / Particuliers** vaut pour toute la vue, pas pour les
trois chiffres du haut : leurs paniers ne se comparent pas, et une baisse peut
venir de ce qu'il y a plus de particuliers.

- **Le panier du milieu** : la moitié des commandes est en dessous. Quelques
  grosses commandes tirent la moyenne, pas lui.
- **Les catégories additionnées redonnent le panier moyen**, au centime. Une
  remise de commande est répartie sur ses articles, au prorata de leur montant.
- **La catégorie est celle du catalogue d'aujourd'hui**, comme dans la page
  Produits. Un article qui n'y est plus est « Hors catalogue ».
- **Une catégorie très présente dans les gros paniers ne les fait pas forcément
  grossir** : le diagramme montre ce qui va ensemble, pas la cause.
- **La dernière semaine ou le dernier mois est en cours** : il peut encore bouger.
- Un complément de rattrapage est une commande de plus, souvent petite : il
  fait baisser la moyenne, ici comme sur la carte.

## Partie 2 — technique

- **Routes**, sous `b2b_growth:read`, contrat
  `packages/contracts/backoffice/src/basket-report.ts` :
  - `GET /admin/growth/revenue/basket?period=…[&month=AAAA-MM][&clientele=pro|public]` :
    les périodes du chiffre d'affaires, les flux et les articles ;
  - `GET /admin/growth/revenue/basket/trend?grain=week|month[&clientele=…]` :
    les fenêtres des barres du CA (`barSpansOf`).
- **Périmètre et définition** : ceux de la carte
  ([`le-chiffre-d-affaires.md`](le-chiffre-d-affaires.md)) — marchandises HT,
  remises de commande et bons déduits, sans livraison ni surtaxe.
- **Deux requêtes par lecture**, additionnées en base
  (`growth/infrastructure/prisma-basket.reader.ts`) : les commandes par taille
  avec leur médiane (`percentile_cont`), et les lignes ramenées à leur part du
  panier.
- **Arrondi** : la base rend des fractions de centime, et le domaine partage le
  panier moyen arrondi au plus fort reste (`shareCents`,
  `growth/domain/basket/basket-tallies.ts`). Un article, lui, est arrondi pour
  lui seul : ses lignes peuvent s'écarter d'un centime de leur catégorie.
- **Tailles** : `BASKET_TIER_FLOORS_CENTS`, dans le contrat.
- **Écran** : `apps/lfd-backoffice-frontend/src/app/analytics/chiffre-d-affaires/panier/`.
  La couleur d'une catégorie suit son nom, pas son rang.
- **Tests** : `apps/lfd-api/test/basket-report.e2e-spec.ts` tient l'égalité avec
  la carte et la répartition d'une remise.

## Reste à faire

- Le flux des **clients** d'une taille à l'autre, d'un mois au suivant : il
  demande deux mois pleins de commandes, donc pas avant fin janvier 2027.
