# L'export comptable (journal VE3)

> ✅ **En production depuis le 2026-12-17.** Le cabinet Necoh importe un
> fichier d'écritures plutôt que les PDF un par un dans INGENEO. Comptes décidés
> par Hugo le 2026-12-04 ; une pièce ne part qu'une fois, décidé par lui le
> 2026-12-17.
>
> ✅ **En production depuis le 2026-12-23** : les ventes aux particuliers et la
> colonne « Canal » (décidées par Hugo le 2026-12-22). La colonne est dans tout
> fichier généré depuis ; prévenir Necoh avant le premier. Aucune vente ne
> s'enregistre tant que la date de départ de la société n'est pas choisie.

## 1. En deux mots

Dans le back-office, **Finance › Récap des factures**, un clic sur « Export
comptable » génère le fichier de toutes les factures et de tous les avoirs
**jamais exportés**, puis de toutes les ventes aux particuliers, et le
télécharge. Le fichier va dans **« Fichiers
générés »**, d'où il se retélécharge à l'identique. Pas de mois à choisir, pas de
confirmation, pas d'annulation : c'est ce qui garantit qu'une pièce ne part pas
deux fois.

```mermaid
flowchart LR
    B["Export comptable"] --> Q["Les pièces jamais exportées"]
    Q --> F["Un fichier, téléchargé aussitôt"]
    F --> H["Fichiers générés<br/>retélécharger le même"]
    Q -->|"un code manque"| C["Export bloqué<br/>créer le code d'abord"]
    C --> B
    Q -->|"autre raison"| R["Reste à exporter<br/>avec sa raison"]
    R -->|"une fois corrigée"| Q
```

- **Le premier fichier d'une société** demande où il s'arrête : on choisit la
  dernière pièce que le cabinet a déjà. Pour la société `CRZ`, c'est
  `FA-CRZ-2026-000029` (Hugo, 2026-12-17). C'est un vrai fichier, gardé comme les
  autres ; le suivant commence à la pièce d'après.
- **Ce premier fichier ne contient aucune vente à un particulier** ; elles partent
  dans le suivant. Ensuite, un fichier peut n'en contenir que.
- **Une pièce émise tard**, ou avec une date antérieure, part dans le fichier
  suivant.
- **Un code comptable qui manque arrête tout l'export** (Hugo, 2026-12-21) : le
  bouton est grisé, l'écran nomme les pièces et mène à « Codes comptables ». Le
  compte « clients divers » compte aussi. Une fois les codes créés, tout part dans
  un seul fichier.
- **Une pièce retenue pour une autre raison** (taux sans compte) ne bloque pas
  les autres : l'écran la nomme avec sa raison.

Ce que le système n'empêche pas : que le cabinet importe deux fois le même
fichier. Son numéro unique le rend reconnaissable. Une erreur dans un fichier
parti se corrige avec le cabinet.

Chaque pièce devient une **écriture équilibrée** : le client au TTC, le produit
au HT par taux, la TVA par taux.

Exemple, une facture de 100 € HT à 20 % :

| Journal | Date       | N° pièce         | Compte        | Libellé            | Débit  | Crédit | Canal    |
| ------- | ---------- | ---------------- | ------------- | ------------------ | ------ | ------ | -------- |
| VE3     | 02/12/2026 | FA-…-2026-000123 | CJACQUESCHIRA | JACQUES CHIRAC SAS | 120,00 |        | virement |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 701400        | JACQUES CHIRAC SAS |        | 100,00 | virement |
| VE3     | 02/12/2026 | FA-…-2026-000123 | 445700        | JACQUES CHIRAC SAS |        | 20,00  | virement |

Un avoir (type 381) inverse débit et crédit, sous son propre numéro.

Une vente à un particulier, 21,00 € à 5,5 %, payée par carte :

| Journal | Date       | N° pièce | Compte        | Libellé              | Débit | Crédit | Canal      |
| ------- | ---------- | -------- | ------------- | -------------------- | ----- | ------ | ---------- |
| VE3     | 05/01/2027 | ORD-1234 | CLFCCLIENPART | Particulier ORD-1234 | 21,00 |        | stripe_lfc |
| VE3     | 05/01/2027 | ORD-1234 | 701412        | Particulier ORD-1234 |       | 19,90  | stripe_lfc |
| VE3     | 05/01/2027 | ORD-1234 | 445702        | Particulier ORD-1234 |       | 1,10   | stripe_lfc |

## 2. Les règles

### 2.1 Les comptes

| Taux  | BTOB - ventes PF | BTOC - ventes PF | TVA collectée |
| ----- | ---------------- | ---------------- | ------------- |
| 20 %  | 701400           | 701410           | 445700        |
| 10 %  | 701401           | 701411           | 445701        |
| 5,5 % | 701402           | 701412           | 445702        |

- **Compte client** : le code figé du payeur
  ([`codes-comptables-des-clients.md`](codes-comptables-des-clients.md)), jamais
  recalculé de la raison sociale, 13 caractères au plus. Un client sans
  code bloque l'export.
- **Particuliers** : un compte commun, `CLFCCLIENPART`, constante de l'application.
  Aucun client ni « clients divers » ne peut le prendre.
- **Livraison** : dans le 70140x de son taux, avec les marchandises.
- Les tables sont une constante du domaine
  (`lafoliecoffee/accounting/domain/services/ledger-accounts.ts`). Rien ne les
  aligne sur les taux du référentiel : un taux vendu sans compte **retient la
  pièce**, nommée avec son taux, jusqu'à ce que le compte existe. Jamais de compte par défaut. Le taux se
  compare en pourcentage tel qu'écrit (`20`, `10`, `5.5`).
- **Qui décide de quel compte** :

  | Compte                   | Décidé par                 | Constante                    |
  | ------------------------ | -------------------------- | ---------------------------- |
  | `44570x` (TVA collectée) | la société                 | `ENTITY_VAT_ACCOUNTS`        |
  | `VE3` (journal)          | la société et le cabinet   | `ENTITY_VAT_ACCOUNTS`        |
  | `70140x`                 | l'application              | `LFC_BTOB_SALES_ACCOUNTS`    |
  | `C…` (client)            | la comptabilité, à l'écran | table `payer_ledger_account` |

  `invoicing` n'en porte aucun. **Dette datée du 2026-12-04** : le jour où une
  seconde application émet sous la même entité, la TVA et le journal passent
  à `legal-entities`, chaque application déclare ses comptes, et un export
  par société les assemble.

- **L'export lit les pièces d'une société ET d'une application.** Chaque
  pièce porte l'application qui l'a vendue (`invoice.issuing_application`,
  figée à l'émission, recopiée par l'avoir) ; `EntityLedger.idsByEntity(application)` filtre en
  base, et l'export ne demande que `lafoliecoffee` (`LAFOLIECOFFEE_ISSUING_APPLICATION`) : les
  comptes `LFC_BTOB_SALES_ACCOUNTS` ne valent que pour ses pièces, qui
  partent toutes en « BTOB - ventes PF ». Une seule application émet
  aujourd'hui (le `CHECK invoice_issuing_application_known` n'en admet
  qu'une) : l'écran ne propose pas de choix.

### 2.2 Les montants

Lus sur la pièce figée, jamais recalculés : HT d'un taux =
`taxableBaseCents` (remises et frais compris), TVA = `vatCents`, TTC =
`total_ttc_cents`. Chaque pièce est contrôlée au centime (Σ HT, Σ TVA,
HT + TVA = TTC) ; une pièce qui ne le tient pas, ou dont
le jour est illisible, reste à exporter et se signale à l'équipe technique. Une
pièce dont la ventilation est illisible refuse tout l'export (500, nommée).

- Une ligne produit ou TVA à 0 n'est pas écrite.
- Une pièce à 0 € écrit sa seule ligne client, à 0,00 au débit.
- Un avoir, rangé en positif, inverse débit et crédit sans changer de signe.
- Ordre des lignes d'une pièce : client, puis les produits par taux, puis les
  TVA par taux. Les pièces suivent l'ordre des rangs.

### 2.3 Les ventes aux particuliers

- **Une vente passée, enregistrée à la main** (commande d'avant la date de départ,
  [`plan-factures-des-particuliers.md`](plan-factures-des-particuliers.md), § 2.6) part
  dans le fichier suivant, datée de son vrai jour de retrait ou de livraison : une
  écriture peut donc être antérieure à celles des fichiers déjà partis.
- **Une écriture par vente** et une par mouvement, après les pièces, dans l'ordre
  où elles ont été enregistrées. Les montants se lisent sur la vente.

| Écriture             | Sens    | Date                         | Libellé                                 |
| -------------------- | ------- | ---------------------------- | --------------------------------------- |
| vente                | facture | jour du retrait ou livraison | `Particulier <n°>`                      |
| remboursement        | avoir   | jour de son enregistrement   | `Particulier <n°> remboursement`        |
| remboursement échoué | facture | jour de son enregistrement   | `Particulier <n°> remboursement annulé` |

- Le n° de pièce est le numéro de commande. Aucun nom de client ne sort.
- **Un taux sans compte** retient la vente seule, nommée, et ses mouvements avec elle.
- **La facture d'un particulier n'entre jamais**, ni son avoir : sa vente y est déjà.
  Son acheteur porte `ledger_choice = retail` ; l'export l'écarte et en donne le
  nombre, et la base la refuse. « Établir la facture » le crée
  ([`facture-carte-et-remboursements.md`](facture-carte-et-remboursements.md), « La
  facture d'un particulier »), avant comme après l'export de la vente.
- **À l'écran**, sous la barre « Export comptable » : la date de départ de chaque
  société (`company_finance:write`), et « Ventes à reprendre » avec « Réessayer »
  (`b2b_accounting:write`). La barre dit combien de factures à des particuliers sont
  écartées.

### 2.4 Le canal

| Pièce                              | Canal                                    |
| ---------------------------------- | ---------------------------------------- |
| payée par carte, ou vente en ligne | `stripe_lfc` ou `ce_lfc`, le compte réel |
| facture à prélever                 | `prelevement`                            |
| facture à régler par virement      | `virement`                               |
| facture à payer par lien           | `lien`                                   |
| rien à payer, ou sans moyen        | vide                                     |

- Le compte d'une facture carte se lit sur les paiements de ses commandes, au bloc
  `payment`. Plusieurs comptes se joignent par `+` ; un compte sans abréviation
  s'écrit sous son nom ; aucun paiement connu laisse la colonne vide.
- `lien` reste écrit même si le lien est payé ensuite : c'est le moyen prévu.
- Un avoir prend le canal de la facture qu'il corrige.

### 2.5 Le périmètre

- Les pièces 380 et 381 d'une société, émises par La Folie Coffee, qui ne sont
  dans aucun fichier. Le suivi se fait par identifiant, jamais par date.
- Un fichier peut couvrir deux mois : le mois en cours part aussi.
- **Le premier fichier doit être complet** jusqu'à la pièce choisie : une pièce
  retenue en sortirait, et repartirait plus tard en double.
- **Le nom** : le numéro unique, la première référence, la dernière (facture ou
  commande) —
  `VE3-2026-0001_FA-CRZ-2026-000001_FA-CRZ-2026-000029.csv`. Une suite par année,
  toutes sociétés confondues. Une pièce retenue peut manquer entre les deux.

### 2.6 Le format

`;`, virgule décimale, UTF-8 avec BOM, fins de ligne CRLF, date `JJ/MM/AAAA`,
en-tête `Journal;Date;N° pièce;Compte;Libellé écriture;Débit;Crédit;Canal`. Les
fichiers déjà partis se retéléchargent à l'identique, à sept colonnes.

## 3. Où ça vit

```mermaid
sequenceDiagram
    participant BO as Back-office (ledger-export-bar)
    participant H as GenerateLedgerExportHandler
    participant P as LedgerPending
    participant I as EntityLedger (invoicing)
    participant DB as ledger_export
    BO->>H: POST /admin/accounting/ledger-exports
    H->>DB: verrou des exports
    H->>P: ce qui n'est dans aucun fichier
    P->>I: les pièces, ventilées par taux
    H->>DB: le fichier et ses pièces, dans la même transaction
    H-->>BO: son identifiant
    BO->>DB: GET /admin/accounting/ledger-exports/{id}/file
```

- **L'interdit est en base** : `ledger_export_piece.invoice_id` est une clé
  primaire, comme `ledger_export_retail_entry.entry_id` pour une vente ou un
  mouvement, et des déclencheurs refusent toute modification et tout effacement des
  trois tables. Le texte du fichier est gardé tel quel dans `ledger_export.csv`.
- **Lecture** : `invoicing/channels/readings/entity-ledger.ts`. Le commerce
  retranche ce qu'il a déjà exporté (`application/ledger-pending.service.ts`) :
  aucune jointure ne traverse les deux blocs.
- **Ventes** : `retail-sales/domain/ports/retail-ledger.reader.ts` rend celles qui ne
  sont dans aucun fichier ; `application/retail-ledger-documents.ts` les écrit.
- **Calcul** : `domain/services/ledger-entries.ts` et `ledger-csv.ts`, purs. Le tri
  entre pièces prêtes et retenues est dans
  `application/ledger-export-documents.ts`.
- **HTTP** : `admin-ledger-export.controller.ts`, `company_finance` : lire
  l'historique demande la lecture, générer demande l'écriture. Un double clic
  rend le fichier déjà généré (clé d'intention).
- **L'ancienne route** `GET ledger-export`, par mois, refuse toujours (409,
  « recharger la page ») : elle ressortirait des pièces déjà parties.
- **Back-office** : `comptabilite/recap-des-factures/ledger-export-bar/`.

## 4. Les tests

Unitaires du calcul et du CSV (`domain/services/__tests__/ledger-*.spec.ts`), du
geste (`generate-ledger-export.handler.spec.ts`), e2e
`test/accounting-ledger-export.e2e-spec.ts` (deux gestes simultanés, relecture à
l'octet près, immuabilité en base) et `accounting-ledger-retail-export` (fichier
mêlé, ventes seules, refus d'un second départ par la base), spec de la barre.

## 5. Reste à faire

- **Au premier déploiement** : générer le premier fichier de `CRZ` jusqu'à
  `FA-CRZ-2026-000029`, avant tout autre.
- **Necoh** : confirmer qu'un fichier peut couvrir deux mois.
- Retirer l'ancienne route `GET ledger-export` au déploiement suivant.
- La liste des pièces émises et celle des pièces parties se relisent en entier à
  chaque ouverture de l'écran : à borner quand elles compteront des milliers de
  lignes.
- **Necoh** : son logiciel importe-t-il la huitième colonne, et le numéro de commande
  comme n° de pièce ?
- Un taux ajouté après coup à une activité ne s'antidate pas : une vente ou une pièce
  déjà datée à ce taux resterait retenue.
- Le code « clients divers » d'une société n'est pas comparé à ceux des clients :
  un client nommé « Divers » pourrait recevoir le même.
- Les autres exports CSV posés par `@Header("Content-Type", "text/csv")`
  (dont `admin-cycle-statements.controller.ts`) étiquettent aussi leurs
  erreurs en CSV : à corriger à part.
