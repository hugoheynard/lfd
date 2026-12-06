# Exporter les prix d'un client

> ✅ Implémenté le 2026-12-03 (décidé par Hugo ce jour-là).

## Partie 1 — l'explication simple

Sur la page **Tarifs** d'un client, chaque mercuriale a un bouton
**« Exporter en CSV »**. Il ouvre un petit menu à deux choix :

| Choix                                                                   | Ce que le fichier contient                                                                                     |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **La mercuriale seule** — prix fermes et remise générale                | les articles dont **cette** mercuriale change le prix : ses prix fermes, puis ceux que sa remise générale fait |
| **Tout le catalogue au prix du client** — promotions en cours comprises | **chaque article** que le client voit dans sa boutique, au prix qu'il paierait **aujourd'hui**                 |

Le second fichier répond à « que paie ce client pour tout ce qu'on vend ? ».
Le prix y est celui de sa boutique, donc celui de la facture : sa mercuriale,
sa remise générale **et les promotions en cours**. Un article sans rien de
négocié y figure aussi, au tarif.

```mermaid
flowchart LR
  B["Exporter en CSV"] --> M["La mercuriale seule"]
  B --> C["Tout le catalogue au prix du client"]
  M --> F1["prix fermes + remise générale<br/>(déjà à l'écran)"]
  C --> S["rayon du client, aujourd'hui<br/>(lu au serveur)"]
  S --> F2["chaque article : prix HT, TTC,<br/>écart, origine, commandable"]
```

Ce qu'il faut savoir en le lisant :

- **les prix sont ceux du jour** de l'export, pas ceux de la mercuriale
  affichée : sur une mercuriale à venir ou terminée, le fichier dit quand
  même ce que le client paie aujourd'hui. La première ligne porte la date ;
- **à la quantité 1** : les paliers de volume ne sont pas repris ;
- la colonne **« Origine du prix »** dit : `Promotion : <nom>` quand une
  promotion en cours fait le prix, `Prix négocié` quand le prix est sous le
  tarif sans promotion (mercuriale, remise générale, palier), `Tarif
catalogue` sinon ;
- la colonne **« Commandable »** dit `non — <raison>` pour un article que le
  client voit sans pouvoir le commander (réservé à un autre compte, hors de la
  carte d'un site).

## Partie 2 — la technique

- **La lecture** : `GET admin/pricing/companies/:companyId/catalogue-prices`
  (`AdminCompanyPricingController`, surface `b2b_pricing`, donc `:read`).
  Elle exécute `ReadCustomerCataloguePricesQuery`
  (`apps/lfd-api/src/lafoliecoffee/orders/application/queries/read-customer-catalogue-prices.ts`),
  qui lit le **rayon reconnu** du client (`RecognisedShelf.read`) : la même
  clé et le même cache que sa boutique et que la saisie de l'équipe
  (`ReadCustomerShelfPricesQuery`). Rien n'est recalculé — une seule
  arithmétique. Société inconnue → 404, résiliée ou supprimée → 409
  (`servedServiceForStaff`, partagé avec la saisie).
- **La forme** : `CustomerCataloguePricesView` (`packages/contracts/backoffice/src/admin-order-estimate.ts`)
  — `at` (l'instant des prix), `audience`, et par article le prix HT
  (millicentimes), TTC (centimes), le tarif barré, la TVA, l'unité, le
  minimum, les promotions, le verrou. Rangés par rayon (`cataloguePricesOf`).
- **Le fichier** : `catalogueCsv` (`apps/lfd-backoffice-frontend/src/app/fiche-client/tarifs/catalogue-csv.ts`),
  mêmes choix que la mercuriale : `;`, virgule décimale, BOM UTF-8, HT à cinq
  décimales. L'origine se tire des seuls faits du serveur (`priceOrigin`).
- **Le menu** : un `fold-dropdown` dans `posed-mercuriale.html` ; la
  mercuriale seule reste fabriquée dans le navigateur (`mercurialeCsv`).
- **Tests** : `read-customer-catalogue-prices.handler.spec.ts`,
  `catalogue-csv.spec.ts`, `posed-mercuriale.spec.ts`, et l'e2e
  `customer-catalogue-prices.e2e-spec.ts` (même prix que la boutique du
  client SKU par SKU, 404, 403 sans le droit des tarifs).
