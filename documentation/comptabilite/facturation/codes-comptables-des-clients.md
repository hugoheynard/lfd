# Les codes comptables des clients

> ✅ En production depuis le 2026-12-11 (demandé par Hugo le même jour) : les
> codes se figent à l'écran et l'export VE3 les porte. Necoh n'a pas encore
> répondu sur la forme d'un compte (§ 4).

## 1. En deux mots

Chaque client facturé a son compte dans l'export VE3 : `CLAFOLIEDOUCE`.

Le système **propose** le code à partir de la raison sociale, la comptabilité
le **valide** une fois, et il est **figé**. L'export relit le code figé et ne
le recalcule jamais. Si la raison sociale change ensuite, le libellé des
nouvelles factures change, pas le code.

```mermaid
flowchart LR
    F[Client facturé sans code] --> P["Proposition : CLAFOLIEDOUCE"]
    P -->|la comptabilité valide ou corrige| C[Code figé]
    R[La raison sociale change] -.->|aucun effet| C
    C --> X[Exports du journal VE3]
```

## 2. Les règles

### 2.1 La proposition

`C` puis la raison sociale de la **plus ancienne facture** du client :
majuscules, accents et ligatures convertis (`É→E`, `Œ→OE`, `Æ→AE`, `ß→SS`),
forme juridique retirée, seulement `A-Z` et `0-9`.

| Raison sociale         | Proposition        |
| ---------------------- | ------------------ |
| La Folie Douce SAS     | `CLAFOLIEDOUCE`    |
| S.A.R.L. L'Étoile & Co | `CLETOILECO`       |
| Cœur des Alpes         | `CCOEURDESALPES`   |
| Commune de Megève      | `CCOMMUNEDEMEGEVE` |

- La forme juridique se retire comme **mot entier**, une fois au début et une
  fois à la fin, avec ou sans points : `SAS`, `SASU`, `SARL`, `EURL`, `SA`,
  `SNC`, `SCI`, `SCOP`, `EI`, `EIRL`, `SELARL`. « Sasha » garde son « sa ».
- Un nom déjà pris reçoit `-2`, puis `-3`.
- Un nom vide ou sans caractère latin n'a pas de proposition : la comptabilité
  saisit le code. Rien n'est inventé, et rien ne bloque définitivement.

### 2.2 La validation

Un écran « Codes comptables », dans Finance, montre les clients facturés sans
code (raison sociale, SIREN, référence, proposition modifiable) puis les codes
figés. « Figer les codes », après confirmation,
fige toutes les lignes remplies ; une ligne vide reste à faire. La saisie suit la même forme :
`C` puis `A-Z0-9`, avec un suffixe facultatif, dans la longueur admise.

- **Avertissements**, sur la ligne et rappelés à la confirmation : un autre
  compte au même SIREN (figé ou à valider), cité avec son code ; un autre
  client au même nom avec un SIREN différent ou manquant. Ils ne bloquent pas,
  les deux cas peuvent être voulus (Hugo, 2026-12-11).
- Droit : `company_finance:write`. Qui n'a que la lecture voit la liste, sans
  le bouton, avec la phrase qui dit quel droit il faut.
- Chaque code validé écrit un fait au journal dans la même transaction : le
  client, le code, la personne.
- Le `POST` porte une clé d'intention (`@IntentKey`, porte
  `write-idempotence`) et prend un verrou global avant de lire les codes pris.
- L'écran exporte la correspondance code, raison sociale, SIREN, référence :
  c'est elle qui dit au cabinet qui est `-2`.

### 2.3 Qui porte le code

Le **payeur** de la facture (`invoice.payer_company_id`), pas le site livré :
un sous-compte facturé à son principal va dans le compte du principal. Un avoir
recopie l'acheteur de la facture qu'il corrige, donc prend le même code.
Deux comptes clients distincts au même SIREN ont deux codes (« un identifiant
par compte », Hugo, 2026-12-11) ; le SIREN affiché permet de les voir.

Seules les pièces de `lafoliecoffee` comptent. Les particuliers n'ont pas de
facture dans cet export et n'ont donc pas de code.

Le code n'est pas la référence du compte (`C-9P2X4B`), que l'écran montre à côté :
il écrit toujours « Code comptable ».

### 2.4 Le code ne bouge plus

Table `public.payer_ledger_account`, écrite par `lafoliecoffee/accounting`
seule : `payer_company_id` (clé primaire), `code` (unique), `source_name`,
`siren`, `assigned_at`, `assigned_by_staff_id`. Un déclencheur refuse `UPDATE`
et `DELETE`. Corriger un code validé par erreur demande donc une migration et
l'accord du cabinet.

### 2.5 À l'export

Un client sans code refuse le mois entier (409, code d'erreur dédié) ; le
message nomme les clients et renvoie à l'écran « Codes comptables ». Aucun
compte par défaut. L'émission des factures n'est pas touchée.

## 3. Où ça vit

- **Calcul** : `lafoliecoffee/accounting/domain/value-objects/ledger-code.ts`
  (la proposition et la forme), `domain/entities/ledger-code-register.ts`
  (un client, un code).
- **Lectures** : `InvoicedPayers` (canal `invoicing`) rend les payeurs facturés
  sous le nom de leur plus ancienne pièce ; `EntityMonthLedger` rend le payeur
  de chaque pièce ; l'export joint les deux en mémoire.
- **HTTP** : `admin-ledger-accounts.controller.ts` (`GET`, `POST`, `GET export`).
- **Écran** : `comptabilite/codes-comptables/`, sous Finance.
- **Tests** : `ledger-code.spec.ts`, `ledger-code-register.spec.ts`,
  `assign-ledger-accounts.handler.spec.ts`, e2e `accounting-ledger-accounts` et
  `accounting-ledger-export`.

## 4. Reste à faire

- **Necoh** : la longueur maximale d'un compte dans INGENEO, si le tiret est
  accepté, et si les comptes doivent exister avant l'import. La borne actuelle
  (`LEDGER_CODE_MAX_LENGTH`, 32 caractères) est technique. Pas de tiret après
  le `C` (Hugo, 2026-12-11, migration `20261211190000`) ; le rang d'un homonyme
  garde le sien (`CLECHALET-2`). Des codes sont déjà figés : si la réponse les contredit, les corriger demande une migration.
- **Le cabinet a importé jusqu'à `FA-CRZ-2026-000029`** (Hugo, 2026-12-17) : les
  codes de ces pièces sont chez lui, en changer un ouvre un second compte.
- **Une borne de 13 caractères, `C` compris** (Hugo, 2026-12-17), pas encore
  bâtie : [`plan-export-comptable-sans-doublon.md`](plan-export-comptable-sans-doublon.md), § 5.
