# Analyse — commander au compte sans moyen d'encaisser

> 🔍 **Analyse, rien n'est bâti ni décidé.** Relevée dans le code le
> 2026-12-10 sur `dev` (`e98751601`). Question de Hugo : « on autorise à peu
> près tout compte activé à commander, même s'il y a des trous SEPA, de régime
> de prélèvement ».

## 1. En clair

Un compte actif à qui l'on a **accordé un règlement différé** (le « mensuel »)
peut commander **au compte** sans qu'on ait de quoi l'encaisser : ni mandat
SEPA actif, ni virement déclaré. La commande passe, le fournil la fabrique, on
la livre — et on découvre qu'on ne sait pas la prélever **à la facturation**,
en fin de cycle.

Ce qui tient bien : un compte non actif, un principal suspendu, un crédit non
accordé ou un prélèvement bloqué ne commandent pas au compte.

Ce qui manque : **personne, au moment de commander, ne demande « avec quoi
va-t-on encaisser ? »**.

```mermaid
flowchart LR
  A[Compte activé] --> B[Crédit accordé]
  B --> C[Commande au compte]
  C --> D[Fabriquée et livrée]
  D --> E[Facturation du cycle]
  E -->|mandat actif ou virement| F[Encaissé]
  E -->|ni l'un ni l'autre| G[Facture sans moyen de paiement]
  G --> H[Lot de prélèvement bloqué]
```

Le trou est entre **B** et **C** : rien n'exige le mandat quand on accorde le
crédit, ni quand on commande. Le signal existe (la carte « Prélèvement
impossible » de « À traiter »), mais c'est un avertissement, pas un refus.

## 2. Ce que le code vérifie, et où

### 2.1 À la commande — `settleOrder`

`apps/lfd-api/src/lafoliecoffee/orders/application/services/order-settlement.ts`,
appelé par `place-order.handler.ts` (et les autres portes de passation).

| Vérifié                                                                                                 | Où                                                         |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| La société qui commande est `active`, puis le **payeur** quand c'en est un autre                        | `accountStanding` → `settlingStatusOf`                     |
| Le payeur a au moins un terme accordé                                                                   | `PrismaOrderGuardReader.settlesOnAccount` (`grantedTerms`) |
| Le prélèvement du payeur n'est pas bloqué (`directDebitBlocked` → `"blocked"`)                          | idem                                                       |
| « Au compte » demandé sans crédit → `TermsNotGrantedError`                                              | `requiresCardFor`                                          |
| Rien demandé (back-office) et pas de crédit ou prélèvement bloqué → **carte, sans le dire**             | `requiresCardFor`, dernière ligne                          |
| Organisme public : jamais la carte, refus si le compte ne règle pas ; nos restaurants : jamais la carte | `publicBuyerRequiresCard`, `inHouseBuyerRequiresCard`      |

**Non vérifié** : un mandat SEPA actif, ou un règlement par virement, chez le
payeur. `settlesOnAccount` ne lit que `grantedTerms` et `directDebitBlocked`.

### 2.2 À l'activation et à l'accord du crédit

- `account/domain/services/activation-gate.ts` : les pièces bloquantes sont
  la TVA, l'adresse de facturation, l'identité légale, le détenteur, le
  téléphone. **Aucune pièce de règlement.**
- `Company` (`account/domain/entities/company.ts`), accord des termes : refuse
  seulement de retirer tous les termes d'un payeur public
  (`PublicPayerTermsRequiredError`). **Accorder le différé n'exige pas de
  mandat.**

### 2.3 Le signal qui existe déjà — `mandat_absent`

`account/domain/services/company-warnings.ts` : un payeur (pas un site facturé
chez son principal) avec un terme accordé, **sans mandat actif et sans
virement** reçoit `mandat_absent`, en tête d'urgence. C'est exactement la
population du trou, déjà calculée pour la liste des comptes.

### 2.4 Ce qui rattrape, en aval

- **Facturation** — arbitrage A5
  ([`arbitrages-en-absence.md`](../../comptabilite/arbitrages-en-absence.md)) :
  les bons d'un payeur sans mandat prélevable forment **leur propre facture,
  sans moyen de paiement**, pour ne pas bloquer celle des autres.
- **Prélèvement** —
  [`lot-de-prelevement-fige.md`](../../comptabilite/prelevement/lot-de-prelevement-fige.md) :
  une commande sans mandat est écartée `no_mandate`, la société inscrite dans
  `unmandated_companies`, et le dépôt du lot refusé
  (`BatchHasUnmandatedCompaniesError`) tant qu'elle y est.

Le rattrapage protège les **fichiers bancaires** ; il ne protège pas de la
**marchandise livrée** qu'on ne sait pas encaisser, ni du délai (un cycle).

## 3. Les pistes, sans décision

| Piste                                                                                               | Ce qu'elle ferme                          | Ce qu'elle coûte                                                                                      |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **A. Refuser « au compte »** sans mandat actif ni virement, avec le geste de sortie dans le message | le trou, au seul endroit où c'est gratuit | des clients bloqués le jour du déploiement : les compter d'abord (`mandat_absent` les donne)          |
| **B. Basculer en carte** dans ce cas                                                                | le trou                                   | le repli silencieux que `requiresCardFor` refuse ailleurs ; un client « au compte » prélevé par carte |
| **C. Exiger le mandat (ou le virement) pour accorder le différé**                                   | l'entrée du trou                          | ne couvre pas un mandat révoqué ensuite ; il faut A en plus                                           |
| **D. Ne rien bloquer, compter** : une carte « au compte sans moyen d'encaisser » au portefeuille    | rien, rend visible                        | le risque reste, mais se voit chaque matin                                                            |

**Avant toute piste** : compter les payeurs `mandat_absent` en production, et
combien ont commandé au compte sur le dernier cycle — c'est la taille du
risque et celle de la casse d'une piste A.

Toute piste touche l'argent : elle passe par `vitruve` avant Hugo (CLAUDE.md
§ 9 bis).

## 4. Hors du périmètre relu

- Le **régime de prélèvement** (forme groupée ou par site, § 2.1 ter de
  [`sous-comptes.md`](../../comptes-client/sous-comptes.md)) n'est pas lu à
  la commande ; il ne décide que du fichier. Non analysé ici en détail.
- Les autres portes de passation lisent la **même** règle, donc le même
  trou : la passation sans personne (`services/unattended-order-placement.ts`)
  appelle `settleOrder`, et les saisies du staff passent par
  `services/staff-settlement-refusal.ts`, qui appelle `accountStanding`.
  Leurs chemins propres (refus nommés, comptoir) n'ont pas été relus un par un.
