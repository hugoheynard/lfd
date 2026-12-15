# L'adoption de la marketplace

> 🟦 **Sur `dev`** (demandé par Hugo le 2026-12-15). Pas encore en production.

## Partie 1 — l'idée, simplement

Analytics › Adoption marketplace répond à une question : **les clients
commandent-ils seuls, ou passent-ils encore par l'équipe ?**

```mermaid
flowchart LR
  O["Commande passée"] --> Q{"Pour quand ?"}
  Q -->|"lendemain ou après"| A["Taux pris par l'équipe"]
  Q -->|"jour même"| J["Sa ligne au tableau"]
  Q -->|"Retrait immédiat"| I["Compté à part, en nombre"]
```

- **Le chiffre qui compte** : sur les commandes pour le lendemain ou après,
  la part saisie par l'équipe. Plus il baisse, plus les clients commandent seuls.
- **Le retrait immédiat est à part** : seule l'équipe peut le saisir. Son taux est
  toujours de 100 %, et il gonflerait l'autre. On en montre donc le nombre.
- **Le jour même** (hors retrait immédiat) a sa ligne, pour ne se confondre ni
  avec l'un ni avec l'autre.
- **Automatiques** : nées d'un panier récurrent ou planifié. Elles comptent dans
  le total, mais ni pour l'équipe ni pour le client.

Les périodes et leur comparaison sont celles du
[chiffre d'affaires](le-chiffre-d-affaires.md), sans le choix d'un mois passé.

**Comptées** : les commandes passées, pros et particuliers, y compris réglées à la
caisse de la boutique ou jamais retirées. **Pas comptées** : les annulées, les
cartes non encaissées, les offertes, les compléments constatés après coup. Le
nombre de commandes diffère donc de celui du chiffre d'affaires.

## Partie 2 — technique

- **Route** : `GET /admin/growth/order-adoption?period=month|30|90|365`, sous
  `b2b_growth:read`, contrat `packages/contracts/backoffice/src/order-adoption.ts`.
- **Par l'équipe** : `orders.placed_by_staff_id` renseigné ; il l'emporte sur la
  provenance récurrente (`from_subscription_id`, `from_planned_column_id`).
- **Retrait immédiat** : `entry_shortcut = immediate_pickup`. **Jour même** : prise
  en vitrine (`supply = shelf`), ou jour demandé égal au jour de passation à Paris.
  Le reste est « lendemain ou après », y compris une commande sans jour demandé.
- **Une requête**, comptée en base
  (`apps/lfd-api/src/lafoliecoffee/growth/infrastructure/prisma-order-adoption.reader.ts`), sans migration.
- **Écran** : `apps/lfd-backoffice-frontend/src/app/analytics/adoption-marketplace/`.
