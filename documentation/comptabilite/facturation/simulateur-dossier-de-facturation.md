# Le dossier de facturation (simulateur)

> **Doc d'état**, écrite le 2026-10-08 à partir du code et du plan bâti le même
> jour (DF1 à DF4, puis F6). Elle remplace le plan « simulateur de dossier de
> facturation » (supprimé ; il reste dans l'historique git, avec ses trois
> versions et les objections de `vitruve`).

**Pour un payeur et un mois, le dossier montre la facture qu'on émet, les
bons qu'elle couvre, l'historique de retrait et de livraison de chacun, et
les écarts au centime entre la facture et la somme des bons** — pour que le
comptable vérifie nos calculs dans son espace Comptabilité.

Depuis E4, la facture **réellement émise** est construite par le même calcul
(`invoice-from-dossier.ts`) : le dossier n'est plus seulement une
simulation, c'est l'explication de la facture.

```mermaid
flowchart LR
  B["Bons du mois<br/>(figés)"] --> S["simulateInvoiceDossier<br/>(domaine pur)"]
  H["Historique retrait / livraison<br/>(handover, delivery)"] --> S
  S --> F["Facture : lignes, remises, frais,<br/>ventilation par taux"]
  S --> E["Écarts : arrondi de la TVA,<br/>TVA non ventilée, bons incohérents"]
  F --> X["Écran, 3 CSV<br/>facture émise (E4)"]
```

## 0. Une ou plusieurs factures

Le dossier fait **une simulation par facture réelle** (`billedDossiersOf`,
`invoice-dossier-bills.ts`) : un client en reçoit plusieurs quand une commande
est facturée à part ou sous deux engagements, et chacune arrondit sa TVA sur ses
seuls bons. L'écran et les CSV « facture » et « écarts » les donnent l'une après
l'autre, l'habituelle d'abord, avec leur somme.

- **Facture émise** : la pièce fait foi, son numéro est affiché.
- **Facture à venir** : la commande à part et l'engagement, comme à l'émission.
- **Limite** : deux mandats chez un même payeur se lisent en une facture tant
  qu'elle n'est pas émise.

## 1. La facture

- **Une ligne par produit, par prix et par taux** (D2) : clé `(sku,
unitPriceMillicents, taux normalisé)` ; quantité = Σ, prix unitaire à cinq
  décimales, **montant HT = Σ `lineTotalCents` des bons** (F6 : le client
  retrouve le HT de ses bons au centime ; la norme l'admet), période =
  première → dernière date demandée, libellé le plus récent (« vendu aussi
  sous… » si un autre).
- **Remises** par nature (remise de retrait, bon de fidélité) et **frais**
  (surtaxe, livraison) : **découpés bon par bon** depuis le 2026-10-22
  ([`plan-remises-ventilees-bon-par-bon.md`](plan-remises-ventilees-bon-par-bon.md)).
  Chaque bon découpe, dans l'ordre de `ventilateVat`, sa remise de retrait sur
  ses lignes éligibles, son bon de fidélité sur le net laissé, son port qui
  suit la marchandise sur ses bases brutes — en centimes, aux **plus forts
  restes**, égalité au taux le plus bas (`splitOrderByRate`,
  `packages/money/src/order-vat-split.ts`). La facture additionne ces parts
  par motif et par taux ; elle ne répartit plus rien.
- **La TVA se calcule une fois, sur la facture** (EN 16931, BR-S-09) :
  `invoiceVatBreakdown` (`packages/money/src/invoice-vat.ts`) pose par taux la
  base imposable, puis TVA d'un taux = `arrondi(base imposable × taux)`.
  `ventilateVat`, celle des bons, n'a pas changé.

## 2. Les écarts

Total facture − Σ `totalCents` des bons = la somme, exacte, de :

| Écart                 | Ce que c'est                                                         |
| --------------------- | -------------------------------------------------------------------- |
| **Arrondi de la TVA** | TVA de la facture par taux − Σ des parts figées des bons ventilés    |
| **TVA non ventilée**  | TVA des bons d'avant le 2026-09-07, sans répartition par taux        |
| **Bons incohérents**  | `totalCents ≠ lignes − remises + port + surtaxe + TVA` : écart nommé |

L'« arrondi des lignes » n'existe plus depuis F6 (nul par construction).

## 3. Les bons et leur historique

- Chaque bon tel que figé : référence, dates, lieu (retrait ou adresse),
  lignes, totaux, TVA ; « TVA non ventilée » s'il date d'avant le 2026-09-07.
- **La frise** : retiré au comptoir (scan / saisie), remis à la porte,
  déposé, parti en tournée, rapporté, replacé. Lue par deux ports que
  `handover` et `delivery` déclarent **et** implémentent dans leur canal vers
  le commerce (`OrderHandoverHistoryReader`, `OrderDeliveryHistoryReader`).
- **Signalés en tête** : les bons jamais retirés, ceux livrés un autre mois,
  ceux sans date demandée. Un complément (remplacement, article en plus) est
  remis avec sa commande d'origine et n'a aucun fait de retrait à lui : sans
  retrait ni arrêt de tournée propre, il prend ceux de l'origine, et n'est
  signalé que si l'origine elle-même ne l'est.
- **Les lignes des bons** (`lines.csv`) : une ligne par article et par bon,
  avec son jour (celui de l'envoi pour un reste livré à part), sa quantité,
  son prix, son taux, son montant, et le **chemin du prix** lu dans la trace
  figée : prix catalogue, puis chaque étage (mercuriale, volume, promotion,
  geste) et le prix qu'il a rendu. C'est le chaînon entre un bon et une ligne
  de facture : un même article à deux prix ou deux taux s'y retrouve bon par
  bon. Une trace absente ou illisible laisse les deux colonnes vides.

## 4. Où c'est

| Quoi    | Où                                                                                                                                                     |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Calcul  | `lafoliecoffee/accounting/domain/services/invoice-dossier.ts`, `invoice-order-consistency.ts`                                                          |
| Lecture | port `InvoiceDossierReader` (même critère de facturation que le lot)                                                                                   |
| Route   | `GET admin/accounting/invoice-dossiers/companies/:companyId?month=` + `invoice.csv`, `orders.csv`, `lines.csv`, `gaps.csv`, sous `b2b_accounting:read` |
| Écran   | Comptabilité › Dossier de facturation (`comptabilite/invoice-dossier/`)                                                                                |
| Contrat | `packages/contracts/backoffice/src/invoice-dossier.ts` (interfaces seulement)                                                                          |

Le périmètre est celui du relevé et du prélèvement : la société et les sites
qu'elle réglait à la date du bon (`billedPayerOf`), bons **passés** dans le
mois.

## 5. Ce qui reste ouvert

- **Au cabinet** : la liste des bons jointe suffit-elle à identifier chaque
  livraison d'une facture récapitulative ?
- Une remise agrégée supérieure aux bases n'est pas bornée ; une remise sans
  marchandise est refusée.
- Les sociétés proposées à l'écran sont celles au crédit mensuel ; une
  société qui en est sortie n'y figure plus, même avec d'anciens bons.
