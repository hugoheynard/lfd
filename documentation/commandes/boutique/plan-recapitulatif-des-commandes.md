# Plan — filtrer par date et récapituler des commandes dans la boutique

> **Doc-first, 2026-10-21.** R1, R2 et R3 bâtis le 2026-10-21 (§7–§9) ; les bons inclus le même jour (§10). Demandé par Hugo le 2026-10-21 :
> « filtrer aussi par date, sélectionner les rows de commande et demander un
> récapitulatif avec une agrégation des skus ». Touche à l'argent (HT, TVA,
> TTC) : contredit par `vitruve` avant d'être soumis. **Contredit le 2026-10-21 :
> trois BLOQUANTS ; le §6 l'emporte sur les §1 à §4 là où ils divergent.**

## 0. Ce qui existe (ouvert le 2026-10-21)

- **« Mes commandes »** de la boutique
  (`apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/`) : la liste
  `GET /companies/:companyId/orders?site=…` (`CompanyOrderListItemView`,
  [`plan-commandes-des-sites.md`](../../comptes-client/plan-commandes-des-sites.md),
  C1–C2) — un principal y voit les commandes de ses sites.
- **Une ligne de commande** (`order_lines`) porte un instantané figé à la
  passation : `sku`, `product_name_snapshot`, `quantity`,
  `unit_price_millicents` (HT), `vat_rate`, `line_total_cents` (HT),
  `unit_price_ttc_cents`, `line_total_ttc_cents`.
- **La TVA d'une commande** se calcule sur la commande entière
  (`computeOrderTotals`, `orders/domain/entities/order.ts` : `vatCents`,
  `vatShares`, `totalCents`) — pas comme la somme des TVA de ses lignes.
- **La date de remise** : `orders.requested_delivery_date`.

## 1. Ce qu'on bâtit

- **Filtre par date** de retrait/livraison (`requested_delivery_date`), du…
  au…, relu au serveur, combiné au filtre site (Hugo, 2026-10-21).
- **Sélection** de lignes dans la table (cases à cocher), « tout sélectionner
  ce qui est affiché ».
- **Récapitulatif** des commandes sélectionnées : par produit (SKU), la
  quantité totale, le HT, la TVA et le TTC ; en bas, les totaux. À l'écran
  (panneau), en PDF A4 et en tableur CSV (Hugo, 2026-10-21).

## 2. Les règles

- **Calculé au serveur**, jamais au front : une route
  `POST /companies/:companyId/orders/summary` (corps : ids de commandes ;
  formats JSON, PDF, CSV) relit les commandes par le MÊME mur que la liste
  (`wallOf` de C1 : la société, ou ses sites pour owner/admin du principal),
  en une lecture. Un id non visible → refus qui le nomme, jamais un
  récapitulatif partiel.
- **Les montants viennent des instantanés**, jamais d'un prix d'aujourd'hui.
- **Par produit** : quantité = somme des `quantity` ; HT = somme des
  `line_total_cents` ; TTC = somme des `line_total_ttc_cents`. Un même SKU
  vendu à deux prix reste UNE ligne (prix unitaire moyen non affiché, ou
  affiché « moyen »).
- **Les totaux** du bas = somme des totaux des COMMANDES (`vatCents`,
  `totalCents`), qui font foi — et non la somme des lignes produit, qui peut
  s'en écarter d'un centime par arrondi. L'écart, s'il existe, est dit.
- **Commandes annulées** : exclues du récapitulatif (et dites exclues).
- **Plafond** de commandes sélectionnables, refus nommé au-delà.

## 3. Les lots

| Lot    | Contenu                                                                                                                                                                                                                                   | Agent     |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **R1** | Serveur : filtre de date sur la liste ; route du récapitulatif (JSON) sous le mur de C1 ; agrégation pure dans le domaine, testée (deux prix pour un SKU, plusieurs taux, annulée, écart d'arrondi, sites mêlés) ; e2e (mur, refus nommé) | batisseur |
| **R2** | Serveur : PDF A4 (même trousse et même logo que la matrice et le bon) et CSV                                                                                                                                                              | batisseur |
| **R3** | Boutique : filtre de date, sélection, panneau du récapitulatif, boutons PDF et Tableur                                                                                                                                                    | pablo     |

## 4. Questions ouvertes

- **Q1** — Récapitulatif d'un principal sur plusieurs sites : une seule table,
  ou une table par site puis le total ?
- **Q2** — Un particulier (commande personnelle) a-t-il ce récapitulatif ?

## 5. Décisions (Hugo, 2026-10-21)

- Quantités + HT + TVA + TTC ; à l'écran, PDF et CSV ; filtre sur la date de
  retrait/livraison.

## 6. Révision après `vitruve`, tranchée par Hugo (2026-10-21) — l'emporte

**Ce que le §0 taisait** : une commande porte aussi `discount_cents`,
`voucher_discount_cents`, `delivery_fee_cents`, `late_fee_cents`,
`vat_shares` (TVA ventilée par taux après remise, port selon
`deliveryVatMode`) et `principal_sees_amount`. `line_total_ttc_cents` est
NULL pour toute commande pro (`orders.prisma`) : il n'existe pas de TTC par
ligne pour un pro.

**6.1 Comme une facture (Hugo)** : par produit, la quantité et le HT
seulement (somme des `line_total_cents`) ; un même SKU à deux prix reste une
ligne, sans prix unitaire affiché. Sous les produits : sous-total HT, puis
remises, bons, livraison, surtaxes (sommes des colonnes des commandes), puis
la TVA PAR TAUX (somme des `vat_shares`) et le TTC = somme des `totalCents`.
Le bas est donc EXACTEMENT la somme des commandes ; aucun écart à expliquer.

**6.2 Une table par site, puis le total (Hugo, Q1)** : pour un principal,
chaque société (lui-même, chaque site) a sa table et son bas ; un total
général par produit et par ligne de bas suit.

**6.3 Les montants des sites (Hugo)** : le détenteur et l'admin du principal
voient TOUS les montants de ses sites, dans la liste, le détail et le
récapitulatif — ils y agissent comme admin du site. `principal_sees_amount`
ne règle que les MAILS aux contacts du principal (N1–N4e) ; il n'entre pas
dans ce mur.

**6.4 « Montants à la commande »** : l'en-tête de l'écran, du PDF et du CSV
le dit — les remboursements et avoirs postérieurs ne sont pas déduits ; le
relevé comptable, ce sont les factures.

**6.5 La route** : une QUERY (aucune écriture), `POST
/companies/:companyId/orders/summary` parce que la sélection va dans le corps
(ids), format par champ du corps (`json` | `pdf` | `csv`). Plafond : 200
commandes, refus nommé ; l'écran dit le plafond quand « tout sélectionner »
le dépasse. Sont exclues ET listées comme telles : annulées, paiement en
attente ou refusé. Un id hors du mur → refus qui le nomme.

**6.6 Les dates** : bornes `AAAA-MM-JJ` validées par Zod, incluses, comparées
au jour de `requested_delivery_date` (`@db.Date`) ; une commande sans date
est exclue du filtre daté et le résultat le compte (« N sans date »).

**6.7 CSV** : les règles de cellule (BOM, `;`, virgule décimale) passent dans
`platform/` pour les deux contextes qui les écrivent (`accounting` et
`orders`), au lieu d'une cinquième copie ; une cellule qui commence par `=`,
`+`, `-` ou `@` est neutralisée (injection de formule).

**6.8 Q2** : non — une commande personnelle n'a pas de société ; le
récapitulatif des particuliers serait une autre route, en TTC. Hors de ce plan.

## 7. Ce qui est bâti

**R1 — serveur, bâti le 2026-10-21 (non commité à l'écriture de ces lignes).**

- **Filtre de jour** sur `GET /companies/:companyId/orders?from=&to=` :
  `AAAA-MM-JJ` par Zod (`companyOrdersQuerySchema`), jour existant et
  début ≤ fin vérifiés au handler (`apps/lfd-api/src/lafoliecoffee/orders/application/queries/company-order-day-range.ts`), bornes
  incluses sur `requested_delivery_date`, en `AND` sous le mur. Une borne
  posée exclut les commandes sans date. ⚠️ **« N sans date » n'est PAS
  servi** : la réponse de la liste est un tableau (servi à C2), et le compter
  demande de changer sa forme ou d'ajouter un canal — à trancher.
- **Le mur** de C1 est sorti dans `apps/lfd-api/src/lafoliecoffee/orders/infrastructure/company-order-wall.ts`,
  partagé par la liste et le récapitulatif.
- **Récapitulatif** `POST /companies/:companyId/orders/summary` (corps
  `{ orderIds, format: "json" }`, `companyOrderSummaryRequestSchema`) : query
  `SummarizeCompanyOrdersQuery`, port `CompanyOrderSummaryReader` (une
  lecture, sous le mur, SANS `CUSTOMER_VISIBLE` pour pouvoir nommer les
  exclues). Membre puis plafond (`ORDER_SUMMARY_MAX_ORDERS` = 200, 400) avant
  toute lecture ; id hors mur → 404 qui le nomme.
- **Agrégation pure** `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary.ts` : une table par
  société (la société listée, puis les sites par nom), par SKU quantité + HT
  (`line_total_cents`) ; bas = sommes des colonnes (sous-total, remise, bon,
  livraison, surtaxe, TVA par taux depuis `vat_shares`, TTC = `total_cents`) ;
  une commande sans `vat_shares` voit sa TVA sommée dans
  `unventilatedVatCents`, sans taux inventé ; `amountsAt: "placement"`.
- Tests : domaine (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary.spec.ts`), handler
  (`apps/lfd-api/src/lafoliecoffee/orders/application/queries/__tests__/summarize-company-orders.handler.spec.ts`, `list-company-orders.handler.spec.ts`),
  e2e `apps/lfd-api/test/company-order-summary.e2e-spec.ts`, contrat
  (`packages/contracts/shared/src/__tests__/company-orders.spec.ts`).

## 8. R2 — bâti le 2026-10-21 (non commité à l'écriture de ces lignes)

- **Trois formats, une route** : `format` vaut `json` | `pdf` | `csv`
  (`ORDER_SUMMARY_FORMATS`, `packages/contracts/shared/src/company-orders.ts`). Les
  trois passent par `loadCompanyOrderSummary`
  (`apps/lfd-api/src/lafoliecoffee/orders/application/queries/company-order-summary-support.ts`) :
  mêmes refus (membre, plafond, id hors mur), une seule lecture des commandes.
  Le PDF et le CSV sont des queries à part (`ExportCompanyOrderSummaryPdfQuery`,
  `ExportCompanyOrderSummaryCsvQuery`) qui dessinent le `CompanyOrderSummaryView`
  calculé, sans relecture des commandes ; seule lecture de plus, le nom de la
  société demandeuse (`OrderSummaryRequesterReader`), qu'aucune commande comptée
  ne porte forcément.
- **PDF A4 portrait** (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-pdf.ts`, `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-pdf-frame.ts`) :
  quatre colonnes y tiennent. Trousse `platform/pdf/paper-pdf-kit.ts`, logo
  `BrandLogoSource`, date de génération au `Clock` (heure de Paris). En-tête,
  société demandeuse, « Sélection de N commandes — M comptées, K exclues »,
  §6.4 ; une table par société, son bas (les gestes nuls sont tus) ; le total
  général — produits répétés seulement s'il y a plusieurs sociétés, sinon son
  seul bas ; les exclues et pourquoi ; titre et barre de titres repris sur
  page neuve (« (suite) »), « Page x/N » en pied.
- **CSV** (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-csv.ts`) : une ligne par (société, produit),
  puis toutes les lignes du bas (même à zéro), le total général sous la même
  forme, puis les exclues. Les cellules viennent de
  `apps/lfd-api/src/platform/csv/csv-cells.ts`, montée de `lafoliecoffee/accounting/` (les quatre CSV comptables
  la lisent) : un texte qui commence par `=`, `+`, `-`, `@` prend une
  apostrophe, sauf s'il est un nombre (`-12,50`) ; `csvEuros` n'est jamais
  neutralisé. Les tests comptables (unitaires et e2e) passent inchangés.
- **Fichiers** : `recapitulatif-<société>-<AAAA-MM-JJ>.pdf|csv`, jour de Paris,
  `Content-Disposition` exposé au CORS comme les autres exports.
- ⚠️ **La période n'est pas imprimée** : le corps ne porte que des ids, et la
  vue aucune date. Le document dit la SÉLECTION ; dire « du … au … » demande
  d'envoyer les bornes du filtre dans le corps, ou de lire les jours — à trancher.
- Tests : `apps/lfd-api/src/platform/csv/__tests__/csv-cells.spec.ts`,
  `apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary-papers.spec.ts` (texte du PDF lu),
  `apps/lfd-api/src/lafoliecoffee/orders/application/queries/__tests__/export-company-order-summary.handlers.spec.ts`,
  e2e `apps/lfd-api/test/company-order-summary.e2e-spec.ts` (les trois formats sous le même mur).

## 9. R3 — bâti le 2026-10-21 (non commité à l'écriture de ces lignes)

- **La période, informative (serveur)** : le corps de `POST
/companies/:companyId/orders/summary` accepte `period: { from?, to? }`
  (`AAAA-MM-JJ`, `companyOrderSummaryRequestSchema`). Mêmes vérifications que
  le filtre de la liste — jour existant, début ≤ fin
  (`summaryPeriodOf`, `apps/lfd-api/src/lafoliecoffee/orders/application/queries/company-order-summary-support.ts`),
  avant toute lecture. Elle n'élargit ni ne restreint la sélection : les ids
  font foi. Le PDF et le CSV l'impriment en plus de « Sélection de N
  commandes » (`periodSentence`, `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-period.ts`) :
  « Retraits et livraisons du 1er au 15 octobre 2026 », « le … », « à partir
  du … », « jusqu'au … ». Le format `json` l'ignore — l'écran affiche la sienne.
  Ce qui était laissé à trancher au §8 (« la période n'est pas imprimée ») est
  tranché ainsi.
- **Boutique — filtre** : `app-order-day-filter` (deux `fold-date`, bornes
  croisées `min`/`max`, une paire inversée n'est pas émise), relu au serveur
  `?from=&to=` par `ClientOrderHistory.chooseDays`, combiné à `?site=` ; une
  borne posée affiche « les commandes sans date de retrait n'apparaissent
  pas ». Les sites au choix ne se relisent que sur une liste sans site ni
  borne. Visible dans une société seulement (§6.8).
- **Sélection** : cases de `fold-data-table` (`selectable`, `[(selected)]`,
  par référence) ; la case d'en-tête coche ce qui est affiché. Seules les
  lignes cochées ET affichées partent. `app-order-selection-bar` dans la barre
  d'outils de la table : « N sélectionnées », le plafond (200) dit d'avance,
  et au-delà un `fold-callout` qui dit combien retirer, bouton grisé.
- **Panneau** `app-order-summary-panel` (`panelSide()` : une consultation) :
  le JSON du serveur, une table par société (produit, SKU, quantité, HT), son
  bas comme une facture (gestes nuls tus, comme au PDF), le total général
  (produits répétés seulement s'il y a plusieurs sociétés), les exclues et
  leur motif, la mention §6.4. « PDF » et « Tableur » renvoient la même
  sélection et la période affichée ; nom par `Content-Disposition`, repli
  `recapitulatif.pdf|csv`. Un refus (id hors mur, plafond) s'affiche avec le
  message du serveur. Service `OrderSummaryService`
  (`apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-summary.service.ts`).
- **Textes** : `apps/lfc-ecommerce-frontend/src/app/client/copy/screens/order-summary.copy.ts` (fr/en/it), sous
  `orders.summary`, rangé dans `dev-toolbox/shop-copy/spaces.mjs` ; recueil
  régénéré (`pnpm tool copy:digest`).
- ⚠️ **« N sans date » n'est toujours pas servi** (§7) : la phrase de l'écran
  dit la règle, pas le compte.
- Tests : `apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary-period.spec.ts`,
  `apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary-papers.spec.ts`,
  `apps/lfd-api/src/lafoliecoffee/orders/application/queries/__tests__/export-company-order-summary.handlers.spec.ts`,
  e2e `apps/lfd-api/test/company-order-summary.e2e-spec.ts` (période imprimée
  sans retirer de commande, période mal formée → 400), contrat ; boutique, sous
  `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/` : `client-order-history.service.spec.ts`,
  `history-table/history-table.spec.ts`, `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-day-filter/order-day-filter.spec.ts`,
  `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-selection-bar/order-selection-bar.spec.ts`,
  `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-summary-panel/order-summary-panel.spec.ts`, `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-summary.service.spec.ts`.

## 10. Les bons de commande inclus — bâti le 2026-10-21 (non commité à l'écriture de ces lignes)

Demandé par Hugo le 2026-10-21 : « il me faudrait les bons de commande
associés » ; « les bons sont toujours HT pour la question de l'arrondi
final ».

- **Le HT d'un bon est celui que le bon imprime**, par UNE règle sortie du
  bon (`packages/money/src/order-pretax.ts`, lue par
  `order-sheet-pdf-totals.ts` et par le récapitulatif) : articles moins remise
  et bon de fidélité, plancher à zéro, plus livraison et surtaxe — le « Total
  HT » d'un bon au compte (F5), le « Total avant TVA » d'un bon réglé à la
  commande. Aucune TVA ni TTC par bon.
- **La vue** (`packages/contracts/shared/src/company-orders.ts`) : chaque table de
  société porte `orders` — ses commandes COMPTÉES (`OrderSummaryOrderView` :
  référence, jour `AAAA-MM-JJ` ou `null`, mode `pickup | delivery`, auteur
  comme la liste C1, `pretaxCents`), par jour croissant, sans date en
  dernier, puis référence. Chaque table, le total général compris, porte
  `ordersPretax` : la somme des bons, l'écart signé avec son sous-total HT, et
  la part de cet écart due à une remise plafonnée par le bon. Le site est la
  table elle-même : la liste suit l'ordre des tables.
- **L'écart n'est jamais muet** : sous la somme, une ligne « Écart avec le
  sous-total HT : remises, livraison… » nomme les gestes qui ont eu lieu, et
  « remise plafonnée au montant des articles » quand un bon s'est arrêté à
  zéro. Sans écart, pas de ligne.
- **PDF** : en ANNEXE, sur page neuve après les exclues
  (`apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-pdf-orders.ts`) — le récapitulatif garde sa lecture d'une
  traite, la liste (jusqu'à 200 lignes) sert à pointer. Une sous-section par
  société (son nom en titre), barre de titres reprise sur chaque page avec
  « (suite) », la somme et l'écart sous chaque société, puis « Total HT des
  bons — total général » s'il y a plusieurs sociétés. Mots communs au PDF et
  au tableur : `apps/lfd-api/src/lafoliecoffee/orders/domain/services/order-summary-orders.ts`.
- **CSV** : un bloc « Bons de commande inclus » après les exclues — une ligne
  par bon (bon, société, jour `JJ/MM/AAAA`, mode, auteur, montant HT), puis
  la somme et l'écart par société, puis le total général s'il y en a
  plusieurs.
- **Boutique** : `app-order-summary-orders`
  (`apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-summary-orders/`),
  un `fold-disclosure` replié sous les exclues ; textes `orders.summary.*`
  (fr/en/it) dans `order-summary.copy.ts`, recueil régénéré, libellés du
  glossaire du back-office (`glossary-orders-summary.ts`).
- **La ligne « Livraison » du bas** : vérifiée avec une commande livrée, au
  domaine→PDF et en e2e (`Livraison 7,50` lu dans le PDF servi).
- Tests : `apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary-included-orders.spec.ts`,
  `apps/lfd-api/src/lafoliecoffee/orders/domain/services/__tests__/order-summary-included-orders-papers.spec.ts`,
  les deux specs de handlers, e2e `apps/lfd-api/test/company-order-summary.e2e-spec.ts` ;
  boutique `apps/lfc-ecommerce-frontend/src/app/client/mes-commandes/order-summary-orders/order-summary-orders.spec.ts` et `order-summary-panel.spec.ts`.
