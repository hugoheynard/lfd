# Plan — l'export comptable du mois (journal VE3)

> 📐 **Plan du 2026-12-04, contredit par `vitruve` le même jour** (aucun
> bloquant, six sérieux intégrés, § 7).
> Demande du DAF et du cabinet Necoh (fil « MATRICE — Pour Hugo », 2–3
> décembre 2026) : ne plus intégrer les PDF de factures un par un dans
> INGENEO, mais un fichier d'écritures par mois. Décisions de Hugo le
> 2026-12-04 : comptes de produit et de TVA par taux (tableaux ci-dessous),
> livraison dans les 70140x, BTOC à part, code client laissé au cabinet.

## 1. En deux mots

Chaque mois, le staff télécharge un CSV. Chaque facture ou avoir émis par
l'entité ce mois-là y devient une **écriture équilibrée** : le client au TTC,
le produit au HT par taux, la TVA par taux. Le cabinet l'importe tel quel.

```mermaid
flowchart LR
    F[Factures et avoirs émis du mois] --> E[Une écriture par pièce]
    E --> C["CLFCBTOB : TTC"]
    E --> P["70140x : HT par taux"]
    E --> T["44570x : TVA par taux"]
    C --> X[CSV VE3]
    P --> X
    T --> X
```

Exemple, une facture de 100 € HT à 20 % :

| Journal | Date       | N° pièce         | Compte   | Libellé            | Débit  | Crédit |
| ------- | ---------- | ---------------- | -------- | ------------------ | ------ | ------ |
| VE3     | 02/12/2026 | FA-…-2026-000123 | CLFCBTOB | JACQUES CHIRAC SAS | 120,00 |        |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 701400   | JACQUES CHIRAC SAS |        | 100,00 |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 445700   | JACQUES CHIRAC SAS |        | 20,00  |

Un avoir (type 381) inverse débit et crédit, sous son propre numéro.

## 2. Les règles

### 2.1 Les comptes (décidés le 2026-12-04)

| Taux  | Produit (BTOB - ventes PF) | TVA collectée |
| ----- | -------------------------- | ------------- |
| 20 %  | 701400                     | 445700        |
| 10 %  | 701401                     | 445701        |
| 5,5 % | 701402                     | 445702        |

- **Compte client** : `CLFCBTOB`, unique (proposition Necoh du 2026-12-02).
  Le compte par client que voulait le DAF est laissé au cabinet (Hugo,
  2026-12-04) : le libellé porte la raison sociale pour qu'il ventile.
- **Livraison** : dans le 70140x de son taux, avec les marchandises.
- Ces tableaux sont une **constante du domaine** de l'export. Rien ne les
  aligne sur les taux du référentiel : `pim.tva_rate` est créé et archivé
  par le staff. Un taux ajouté au référentiel puis vendu **refuse l'export
  du mois entier**, en nommant la pièce et le taux, jusqu'à ce que le cabinet
  donne les comptes et qu'un commit ajoute la ligne. Jamais un compte par
  défaut (« pas de valeur inventée »). La comparaison se fait sur le taux en
  pourcentage tel qu'écrit (`20`, `10`, `5.5`).
- **Qui décide de quel compte** (Hugo, 2026-12-04). Les comptes n'ont pas
  tous le même propriétaire :

  | Compte                   | Décidé par               | Place cible           |
  | ------------------------ | ------------------------ | --------------------- |
  | `44570x` (TVA collectée) | la société               | `legal-entities`      |
  | `VE3` (journal)          | la société et le cabinet | à trancher avec Necoh |
  | `70140x`, `CLFCBTOB`     | l'application            | `lafoliecoffee`       |

  `invoicing` n'en porte aucun : il émet pour toutes les applications sans
  connaître leur métier. Tant qu'une seule application émet, tout est rangé
  dans `lafoliecoffee/accounting/`, mais les comptes de TVA et le journal
  sont une **constante séparée**, nommée comme une règle de la société
  (`ENTITY_VAT_ACCOUNTS`), distincte des comptes de l'application
  (`LFC_BTOB_SALES_ACCOUNTS`). **Dette datée du 2026-12-04** : le jour où une
  seconde application émet sous la même entité, la TVA et le journal passent
  à `legal-entities`, chaque application déclare ses comptes, et un export
  par société les assemble (un bloc `ledger` au bas des flèches, comme
  `invoicing`). Le bâtir aujourd'hui pour une seule application serait de
  la cérémonie.

- **Une entité émettrice = une seule application.** La suite des pièces
  appartient à l'entité, et une pièce ne dit pas quelle application l'a
  vendue. Aujourd'hui seule La Folie Coffee émet ; le jour où une autre
  application émet sous la même entité, cet export doit d'abord apprendre à
  les distinguer, sans quoi ses ventes partiraient en « BTOB - ventes PF ».

### 2.2 Les montants

Tout est lu sur la pièce figée (`invoice`, immuable par déclencheur), jamais
recalculé :

- **HT d'un taux** = `vatBreakdown.categories[i].taxableBaseCents` (marchandises
  − remises + frais, dont la livraison) ;
- **TVA d'un taux** = `vatBreakdown.categories[i].vatCents` ;
- **TTC** = `total_ttc_cents`.

Invariant vérifié pièce par pièce, au centime : Σ HT = `total_ht_cents`,
Σ TVA = `total_vat_cents`, HT + TVA = TTC. Une pièce qui ne le tient pas
refuse l'export entier, nommée. Ces égalités sont déjà imposées à
l'émission (`assertTotals`, `invoice-invariants.ts`) : le contrôle de
l'export garde la porte si une pièce ancienne y avait échappé.

- Une ligne produit ou TVA à 0 (taux présent, base nulle) n'est pas écrite.
- **Une pièce à 0 € (commande offerte) écrit sa seule ligne client, à 0,00
  au débit** : la suite des numéros reste sans trou chez le cabinet. À faire
  confirmer par Necoh en X0.
- Un avoir est rangé en positif en base : l'écriture inverse débit et
  crédit, elle ne change pas de signe.

### 2.3 Le périmètre

- **Les pièces émises** (380 et 381) dont `issued_on` tombe dans le mois
  civil, pour **une entité émettrice**. Une entité = un fichier : chaque
  société a sa comptabilité.
- **BTOC à part** : l'émission refuse un acheteur sans SIREN ni numéro de
  TVA (`buyer_siren_missing`, `buyer_vat_missing`,
  `invoice-request-refusals.ts`, vérifié le 2026-12-04). Aucun particulier
  n'a donc de facture émise, et l'export n'a rien à exclure. **À dire au
  cabinet** : le chiffre d'affaires des particuliers n'est dans aucun
  fichier aujourd'hui. Son journal (comptes 70141x) est un chantier à part,
  non décidé.
- Un mois déjà exporté se réexporte à l'identique : les pièces sont figées,
  l'ordre est celui des rangs. Pas de marque « déjà exporté » : le doublon
  à l'import se juge chez le cabinet, sur le numéro de pièce.

### 2.4 Le format

Celui de Necoh, sept colonnes, à confirmer sur un premier fichier de test :

- séparateur `;`, décimales à la virgule, deux décimales, UTF-8 avec BOM
  (Excel français) — **à confirmer par Necoh** ;
- date `JJ/MM/AAAA` ;
- une ligne d'en-tête : `Journal;Date;N° pièce;Compte;Libellé écriture;Débit;Crédit` ;
- le libellé est la raison sociale de `buyer.name`, échappée CSV.

## 3. Où ça vit

- **Lecture** : une lecture nommée neuve du bloc `invoicing`,
  `EntityMonthLedger.of(legalEntityId, year, month)` dans
  `invoicing/channels/readings/`. Elle rend, pour chaque pièce du mois dans
  l'ordre des rangs, l'en-tête **et la ventilation par taux typée**, relue
  par le bloc lui-même (`invoice-json.schema.ts`). Le propriétaire parle de
  ce qui est à lui : l'application ne relit pas le JSON avec une seconde
  définition (`vatBreakdownSchema` d'`accounting/infrastructure` n'est pas
  réutilisé). Une seule requête filtrée sur `issued_on`.
- **Calcul** : un service pur `ledger-entries` (pièce → lignes d'écriture,
  refus nommés) dans `lafoliecoffee/accounting/domain/services/`, testé sans
  Nest. Le CSV réutilise `src/platform/csv/csv-cells.ts` (`CSV_BOM`,
  `CSV_SEPARATOR`, `csvEuros`, `csvQuoted`), comme `cycle-statement-csv.ts`.
- **HTTP** : `GET /admin/accounting/ledger-export?entity&month` derrière une
  query, rendu `text/csv` en pièce jointe, sous
  `@AdminSurface("b2b_accounting")` en lecture, comme l'écran des factures
  émises (`admin-issued-invoices.controller.ts`).
- **Back-office** : un bouton « Export comptable du mois » sur l'écran des
  factures émises : choix de l'entité et du mois, téléchargement.

## 4. Les lots

| Lot | Contenu                                                                                                                                                                                                      | Vérification                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| X0  | CSV de test généré à la main sur les pièces de dev, envoyé à Necoh pour valider le format dans INGENEO. **Généré le 2026-12-04** (septembre et octobre, 14 factures, aucun avoir en dev) ; pas encore envoyé | retour du cabinet                                                                                                                                                                                            |
| X1  | Service pur pièce → écriture, tables des comptes, refus nommés, CSV                                                                                                                                          | unitaires : facture, avoir, avoir de remboursement proratisé, trois taux, livraison, taux inconnu, pièce déséquilibrée, base nulle, pièce à 0 €                                                              |
| X2  | Lecture nommée du mois, query, route, permission                                                                                                                                                             | e2e : sans `b2b_accounting` → 403 ; entité inconnue → 404 nommé ; entité sans pièce ou mois vide → CSV d'en-tête seul ; deux entités ne se mélangent pas ; avoir dans le mois de la facture et dans un autre |
| X3  | Bouton du back-office                                                                                                                                                                                        | spec du composant                                                                                                                                                                                            |
| X4  | Doc d'état, ligne d'index                                                                                                                                                                                    | `lint:doc-orphans`                                                                                                                                                                                           |

## 5. Ce qui n'est pas vérifié

- Le format exact attendu par INGENEO (séparateur, encodage) : X0 le tranche.
- Les pièces converties du corps v1 au v2 : que toutes aient une ventilation
  lisible par la relecture du bloc. À ouvrir en X2 ; une pièce illisible
  refuse l'export, nommée.
- Le nombre d'entités émettrices en production.

## 6. Questions encore ouvertes

1. Le fichier des particuliers (BTOC) : quand, et sous quels comptes ?
2. Une pièce à 0 € : une ligne client à 0,00 convient-elle au cabinet ?

## 7. Ce que `vitruve` a objecté (2026-12-04)

Aucun bloquant : les montants de la pièce sont déjà cohérents par taux,
remises et frais compris. Sérieux, tous intégrés : une entité porte une
seule application (§ 2.1) ; la pièce à 0 € (§ 2.2) ; les taux ne sont pas
tenus par un mécanisme (§ 2.1) ; la ventilation lue par le bloc qui l'écrit
(§ 3) ; l'exclusion du BTOC nommée par son mécanisme (§ 2.3) ; les refus de
la route définis (§ 4). Mineurs intégrés : unité du taux, permission
`b2b_accounting`, réutilisation de `csv-cells`, avoir en positif, avoir de
remboursement testé.
