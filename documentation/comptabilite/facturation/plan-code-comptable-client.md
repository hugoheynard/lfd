# Plan — un code comptable par client dans l'export VE3

> 🟡 Demandé par Hugo le 2026-12-11. **C1 est bâti, pas encore déployé** : la
> table, les propositions, l'écran Finance › Codes comptables et la
> correspondance. **C2 reste à faire** : l'export VE3 porte toujours
> `CLFCBTOB` ([`export-comptable-ve3.md`](export-comptable-ve3.md), § 2.1).

## 1. En deux mots

Aujourd'hui toutes les factures de l'export vont dans un seul compte client,
`CLFCBTOB`. Demain chaque client facturé a le sien : `C-LAFOLIEDOUCE`.

Le système **propose** le code à partir de la raison sociale, la comptabilité
le **valide** une fois, et il est **figé**. L'export relit le code figé et ne
le recalcule jamais. Si la raison sociale change ensuite, le libellé des
nouvelles factures change, pas le code.

```mermaid
flowchart LR
    F[Client facturé sans code] --> P["Proposition : C-LAFOLIEDOUCE"]
    P -->|la comptabilité valide ou corrige| C[Code figé]
    R[La raison sociale change] -.->|aucun effet| C
    C --> X[Exports du journal VE3]
```

## 2. Les règles

### 2.1 La proposition

`C-` puis la raison sociale de la **plus ancienne facture** du client :
majuscules, accents et ligatures convertis (`É→E`, `Œ→OE`, `Æ→AE`, `ß→SS`),
forme juridique retirée, seulement `A-Z` et `0-9`.

| Raison sociale         | Proposition         |
| ---------------------- | ------------------- |
| La Folie Douce SAS     | `C-LAFOLIEDOUCE`    |
| S.A.R.L. L'Étoile & Co | `C-LETOILECO`       |
| Cœur des Alpes         | `C-COEURDESALPES`   |
| Commune de Megève      | `C-COMMUNEDEMEGEVE` |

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
`C-` puis `A-Z0-9`, avec un suffixe facultatif, dans la longueur admise.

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

Le code n'est pas la référence du compte (`C-9P2X4B`), qui commence aussi par
`C-` : l'écran écrit toujours « Code comptable ».

### 2.4 Le code ne bouge plus

Table `public.payer_ledger_account`, écrite par `lafoliecoffee/accounting`
seule : `payer_company_id` (clé primaire), `code` (unique), `source_name`,
`siren`, `assigned_at`, `assigned_by_staff_id`. Un déclencheur refuse `UPDATE`
et `DELETE`. Corriger un code validé par erreur demande donc une migration et
l'accord du cabinet.

### 2.5 À l'export

Un client sans code refuse le mois entier (409, code d'erreur dédié) ; le
message nomme les clients et renvoie à l'écran « Codes comptables ». Jamais de
repli sur `CLFCBTOB`. L'émission des factures n'est pas touchée.

Les colonnes du CSV ne changent pas : le code remplace `CLFCBTOB` dans
« Compte ». Les comptes de produit et de TVA ne changent pas.

## 3. Les lots, dans cet ordre

1. ✅ **C1** : la table (migration additive et son retour arrière), la
   proposition, l'écran de validation et l'export de la correspondance. Une
   lecture nommée du canal `invoicing` rend les payeurs facturés d'une
   application avec le nom et le SIREN de leur plus ancienne pièce.
   L'export VE3 garde `CLFCBTOB`.
2. **En production** : la comptabilité et le cabinet relisent, puis valident
   tous les codes.
3. **C2** : `LedgerPiece` gagne `payerCompanyId`, l'export lit les codes en une
   requête, `CLFCBTOB` disparaît. Déployé quand aucun client facturé n'est sans
   code : l'export ne s'interrompt pas.

Tests : la proposition cas par cas, les homonymes, deux validations
simultanées, le rejeu, le refus d'`UPDATE` en base, et : **raison sociale
corrigée entre deux exports, le même mois ressort à l'identique**. Les specs
`ledger-*`, `export-ledger.handler` et l'e2e `accounting-ledger-export`
attendent `CLFCBTOB` et changent avec C2.

## 4. À décider

- ✅ **Aucun fichier VE3 n'est importé chez Necoh** (Hugo, 2026-12-11) : en C2,
  tous les mois sortent avec les nouveaux codes, sans mois de bascule ni
  écriture de reprise.
- **Necoh, avant la validation des codes** : la longueur maximale d'un compte
  dans INGENEO, si le tiret est accepté, et si les comptes doivent exister
  avant l'import.
  La borne posée en C1 (`LEDGER_CODE_MAX_LENGTH`, 32 caractères) est technique :
  elle se règle sur la réponse de Necoh **avant** de figer le premier code.
