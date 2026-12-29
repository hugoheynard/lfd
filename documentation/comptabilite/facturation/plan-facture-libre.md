# Plan — la facture libre (et son devis)

> 🧭 **Rattaché à la [carte cible](carte-cible-facturation.md)**, qui prime
> sur ce plan là où ils divergent (§ 4 de la carte).

> **État (vérifié le 2026-12-18)** : L1 à L6d et L9 bâtis et commités, sur `main` (la facture libre, son avoir, le devis, leurs e-mails et le PDF) ; restent L7 (le rapprochement), L8 (le lien, Q1 au cabinet) et les prestations (Q7).

> 📝 **Plan à valider par Hugo** (écrit le 2026-12-02 ; **v5 le 2026-12-11** :
> biens seulement, articles, activités, groupes, remises et frais, acheteur ponctuel au
> journal VE3 et son rapprochement — § 2.8 à § 2.11, qui priment sur le reste
> du plan là où ils divergent ; § 2.12 dit ce que la contradiction du
> 2026-12-11 a changé). Il touche l'argent, la TVA et une migration : il passe par `vitruve`
> avant Hugo (CLAUDE.md, § 9 bis). **v3 (même jour)** : posée sur le bloc
> `invoicing` ([`le-bloc-invoicing.md`](le-bloc-invoicing.md)), dont elle
> attend le lot B5 ; v3.1 : elle vit dans l'application, pas dans le bloc
> (§ 7.4 du plan du bloc). **v2 après `vitruve`** (même jour) :
> trois bloquants corrigés — l'acheteur ponctuel a un identifiant au lieu
> d'un payeur nul (§ 2.3), le lien a son propre moyen (§ 2.5), le type
> acheteur de la facture se sépare de celui de l'arrêté (§ 2.3).
>
> Demande de Hugo le 2026-12-02 : une facture saisie à la main (libellé,
> PU HT, taux de TVA), l'**entité émettrice choisie**, le **moyen de
> paiement choisi** — lien, au compte, virement, offerte —, un **devis**, et
> un acheteur qui peut être **inconnu, particulier ou pro**. Découpler ce
> qu'il faut pour rendre la facturation générique.

# Partie 1 — En simple

Aujourd'hui, une facture naît **toujours** de bons de commande : la facture
du mois, la facture carte. On veut pouvoir en écrire une **à la main**, comme
on le ferait dans un tableur, mais avec tout ce que le système garantit déjà :
la numérotation sans trou, les mentions légales, la TVA juste, le PDF, le
Factur-X, l'avoir, le récap du mois et son règlement.

L'écran, dans Comptabilité › Factures libres :

1. **Qui facture** : l'entité, choisie dans la liste des entités en service.
2. **À qui** : un client existant, **ou** un acheteur saisi sur place —
   professionnel (raison sociale, SIREN, TVA, adresse) ou particulier (nom,
   adresse).
3. **Quoi** : des lignes libres — libellé, quantité, PU HT, taux de TVA, et
   une remise si besoin. Le HT, la TVA et le TTC se calculent en direct.
4. **Comment c'est payé** :

| Choix         | Ce que dit la facture                           | Ce qui se passe ensuite                                      |
| ------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| **Virement**  | « à régler par virement », IBAN, échéance       | le virement reçu se rapproche comme ceux des autres factures |
| **Lien**      | « à régler par carte », échéance                | un lien `/payer/…` est ouvert ; payé → la facture est réglée |
| **Au compte** | le moyen par défaut du client et son échéance   | client existant seulement ; voir § 2.6 pour le prélèvement   |
| **Offerte**   | les lignes à leur prix, remise 100 %, total 0 € | rien à encaisser ; la pièce existe et se compte              |

5. **Devis ou facture** : on peut d'abord **émettre un devis** (numéroté,
   PDF, sans valeur comptable), puis le **transformer en facture** en un
   geste. La facture recopie le devis ; le devis dit « facturé ».

```mermaid
flowchart LR
  S["Saisie : entité, acheteur, lignes, moyen"] --> D{"Devis d'abord ?"}
  D -- oui --> Q["Devis DV-…<br/>PDF, envoyé"]
  Q -- accepté --> F
  D -- non --> F["Facture FA-…<br/>numéro, PDF, Factur-X"]
  F --> M{"Moyen"}
  M -- virement --> V["Rapprochement du virement"]
  M -- lien --> L["Lien /payer — carte"]
  M -- au compte --> C["Échéance et moyen du client"]
  M -- offerte --> O["Rien à encaisser"]
```

Ce que ça **ne** fait **pas** : une facture libre ne crée pas de commande,
ne passe pas au fournil, ne compte pas au chiffre d'affaires des commandes.
Elle entre au récap des factures (c'est une facture) et à l'export
comptable.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-02)

- **L'agrégat `Invoice`** (`invoicing/invoice/domain/entities/invoice.ts`) : deux
  fabriques, `issue` (380) et `creditNote` (381). `issue` exige au moins un
  bon : `assertIssuedOrders` refuse une liste vide (« une facture couvre au
  moins un bon (BT-13) », `invoice-shape.ts:53`), et `assertOrdersPretax`
  exige que la somme des HT des bons fasse la base imposable.
- **La ligne** (`InvoiceLineInput`, `invoice.types.ts`) porte un `sku`
  obligatoire, une unité, une quantité en millièmes, un PU en millicentimes,
  un taux, un HT en centimes, une remise facultative (`priceDiscount`).
- **L'acheteur** (`StatementBuyer`, `billing-statement.ts:58`) porte un
  `companyId` obligatoire et un SIREN que `buyerRefusals` exige
  (`invoice-request-refusals.ts:144`) ; la TVA intracom l'est selon la forme
  juridique (`vatNumberRequired`). En base, `invoice.payer_company_id` est
  `NOT NULL` (migration `20261008190000_la_facture_emise`) : c'est la clé de
  « ses factures ».
- **Le vendeur** : toute émission prend l'entité **unique** en service
  (`soleSeller`, `soleIssuer` de `CreditorReader`) ; plusieurs entités en
  service → bloqueur `several_issuers`. Aucune émission ne choisit l'entité.
- **Le moyen** (`InvoicePaymentMeans`) : `59` prélèvement (avec RUM), `48`
  carte (facture déjà acquittée, `prepayment`), `58` virement. Décision de
  Hugo du 2026-11-23 (`payment/feuille-de-route.md`, « I0 → I2 ») : **le moyen
  appartient à la facture, le payeur n'en donne que le défaut**.
- **Le lien** : le bloc `payment` ouvre un lien sur un sujet opaque
  (`PayLinks.open(subject, request)`) ; le bloc propriétaire implémente
  `LinkableSubject` (combien, pour qui) et `SubjectSettlement` (payé,
  échoué…). La demande de paiement libre le fait déjà
  (`payments/application/free-charge/free-charge-linkable.ts`,
  `free-charge-settlement.ts`) : c'est le modèle à copier. Une facture ne se
  paie pas encore par lien (`les-liens-de-paiement.md`, partie 1).
- **Le virement reçu** règle déjà une facture sous le sujet
  `INVOICE_PAYMENT_SUBJECT = "invoice"` (`invoice.types.ts`).
- **Le règlement déclaré** par le staff (`invoice_payment_declaration`,
  `unpaid` / `paid`) et le récap des factures existent (commits `cbdc76358`,
  `4b809170e`).
- **Le devis de période** (`period_quote`, numéro `D-<AAAAMMJJ>-<rang>`)
  existe, mais il est taillé pour les payeurs publics : il range des
  **commandes** d'une clôture. Ce n'est pas un devis libre.
- **Les commandes offertes** : [`commandes-a-zero-et-offertes.md`](commandes-a-zero-et-offertes.md)
  traite la commande offerte, pas une facture.

## 2. Sur le bloc `invoicing`

**La facture libre est une source de l'application**
(`lafoliecoffee/accounting/manual-invoicing/`), qui appelle le canal du bloc
`invoicing` après son lot B5
([`le-bloc-invoicing.md`](le-bloc-invoicing.md)). Le bloc émet alors une
facture **sans connaître de commande** : la facture libre n'a pas besoin
d'une fabrique à part ni d'une colonne `origin`. Elle est une demande comme
une autre, dont l'appelant est le staff (`issuer = "staff"`) et qui ne cite
aucune pièce. Les chemins `accounting/…` cités au § 1 sont ceux d'avant le
déménagement.

Ce qui suit est ce que la facture libre **ajoute** au bloc.

### 2.1 Pas de bon, pas de garde de bon

Rien à faire dans le bloc : après B3, les gardes de bons vivent dans
l'application qui facture des bons, et une demande sans `references` est
valide. Ce que le bloc refuse toujours : entité, acheteur, lignes, totaux,
moyen.

### 2.2 La ligne sans produit

Aujourd'hui `assertLines` refuse un `sku` vide pour toute pièce, avoirs
compris (`invoice-invariants.ts:66`), et le Factur-X l'écrit sans condition
(`facturx-xml.ts:131`, `ram:SellerAssignedID`). Donc :

- `sku` devient `string | null` dans `InvoiceLineInput` ; `assertLines`
  n'exige plus la référence article (le bloc ne sait pas ce qu'est un
  produit ; une application qui facture des produits la fournit toujours) ;
- `facturx-xml.ts` n'écrit `ram:SellerAssignedID` (BT-155, facultatif) que
  si le `sku` est présent ;
- l'unité par défaut d'une ligne libre est la pièce (`C62`).

Une ligne **offerte** garde un PU brut strictement positif : la remise
exige `grossUnitPriceMillicents > 0` (`invoice-invariants.ts:94-104`). La
saisie refuse un PU nul sur une facture offerte.

### 2.3 L'acheteur : trois sortes

```ts
type InvoiceBuyerKind = "company" | "one_off_business" | "one_off_person";
```

- `company` : un client de l'annuaire, comme aujourd'hui (`companyId`,
  mêmes bloqueurs).
- `one_off_business` : un pro **hors annuaire**, saisi sur la facture.
  SIREN, TVA selon la forme, adresse et pays obligatoires — les **mêmes**
  bloqueurs que `company`, appliqués aux faits saisis.
- `one_off_person` : un particulier. Nom, adresse et pays ; **ni SIREN ni
  TVA**. `buyerBlockers` reçoit la sorte et n'exige le SIREN que d'un pro.

**`payer_company_id` reste `NOT NULL`.** Le rendre nullable a été écarté
après contradiction : une vingtaine de lecteurs d'`accounting/` le lisent
comme une chaîne (virements reçus, récap, factures d'une société, contacts
des sites, avoirs), la garde « factures de deux payeurs » du virement reçu
(`received-bank-transfer.ts:258`) laisserait un seul virement régler deux
particuliers (`null !== null` est faux), et le récap rangerait tous les
inconnus du mois sous une même clé (`invoice-recap-support.ts:118`). Et une
facture émise est figée ligne entière (`invoice_immutable`) : un mauvais
choix ici ne se défait pas sans contourner ce déclencheur.

À la place, **l'acheteur ponctuel a une identité** :

- table `public.one_off_buyer` (propriétaire `lafoliecoffee/accounting/manual-invoicing/` ; le bloc ne
  reçoit que l'instantané et sa sorte) : `id` (ULID),
  `kind` (`business` | `person`), l'identité saisie (nom, forme, SIREN,
  TVA, lignes d'adresse, **pays** en champ), `legal_entity_id`, créé par le
  staff ; jamais supprimé ;
- `invoice.payer_company_id` porte **cet** id pour une facture ponctuelle ;
  la colonne `invoice.buyer_kind` (`company` | `one_off_business` |
  `one_off_person`, défaut `company` pour l'existant) dit où le relire.
  Le nom de colonne reste (une valeur écrite ne se renomme pas) ; son sens
  devient « l'identifiant opaque du payeur », et le JSDoc le dit ;
- une application qui facture des bons passe toujours `company` : c'est sa
  garde à elle, pas celle du bloc.

Ce que ça garde intact, sans toucher aux lecteurs : le typage `string`,
la garde des deux payeurs (deux particuliers ont deux ids), la clé du récap,
le `payerRef` transmis au bloc `payment` (`bank-transfer-recording.ts:15`).
Un ULID ne rencontre jamais l'id d'une société : « Mes factures » et le mur
tenant ne montrent jamais une facture ponctuelle.

Ce qu'il faut changer :

- **Séparer le type acheteur de la facture de celui de l'arrêté.**
  Aujourd'hui `InvoiceBuyer = StatementBuyer` (`invoice.types.ts:31`). La
  facture prend son propre type, `InvoiceBuyer = StatementBuyer & { kind }`
  avec `siren` / `vatNumber` vides admis pour `one_off_person` ;
  `billing_statement` et le prélèvement ne bougent pas. Le schéma Zod de
  relecture (`invoice-json.schema.ts:20`) gagne `kind` avec défaut
  `company`, pour relire les pièces déjà émises.
- **Les lecteurs qui JOIGNENT `company` sur `payer_company_id`** (noms
  affichés, `transfer-trace.sql.ts:30,37`, `prisma-invoice-recap.reader.ts`)
  ne trouvent rien pour un ponctuel : ils lisent le nom dans le `buyer` figé
  de la facture. Le recensement est un **préalable de F2**, pas une tâche du
  bâti : la liste exacte des fichiers (≈ 20 dans `accounting/`, plus
  `reporting/` à vérifier) entre dans le plan avant validation.

⚠️ **Particulier et Factur-X** : la réforme de la facturation électronique
vise le B2B ; une facture à un particulier relève de l'e-reporting. Toutes les
pièces sont en Factur-X, particuliers compris (décidé par Hugo le
2026-12-11) : on garde le Factur-X
(EN 16931 n'exige pas de SIREN acheteur ; BR-10/BR-11 n'exigent que nom et
pays), ce qui ne coûte rien et reste valide. Le pays est aujourd'hui
**deviné** dans les lignes d'adresse (`facturx-parties.ts:100-108`,
`parseAddress`) ; pour l'acheteur ponctuel il est saisi en champ (ISO 3166),
et la garde `buyer_address_missing` l'exige.

### 2.4 L'entité choisie

Les émissions existantes gardent `soleSeller`. La facture libre reçoit
l'entité **en paramètre** : le handler charge **cette** entité et lui
applique les mêmes `sellerBlockers` (qui refusent une entité archivée,
`seller.archived`, `invoice-issuance-blockers.ts:121`). Le numéro vient du
compteur de **cette** entité (`invoice_number_counter`, clé
`(legal_entity_id, year)`) : une facture libre et la facture du
mois d'une même entité partagent la même suite sans trou, comme la loi le
veut.

Ce paramètre est le premier pas vers l'entité choisie partout ; il ne
touche pas `soleSeller` ailleurs (rayon d'impact petit).

### 2.5 Le moyen choisi

| Choix     | `paymentMeans`                        | `prepayment` | Échéance                 |
| --------- | ------------------------------------- | ------------ | ------------------------ |
| virement  | `58`                                  | `null`       | saisie, défaut J+30      |
| lien      | `48` — **à confirmer par le cabinet** | `null`       | saisie, défaut J+30      |
| au compte | le défaut du payeur (`58` ou `59`)    | `null`       | les conditions du payeur |
| offerte   | `null`                                | `null`       | aucune (total 0)         |

- **Lien** : le code `48` désigne aujourd'hui une facture **déjà acquittée**,
  et l'agrégat le tient : `assertPrepayment` exige carte ⇔ prépaiement
  (`invoice-invariants.ts:210`), `settlementKindOf` rend `"card"`
  (`invoice-request-refusals.ts:116`) et le récap affiche « carte »
  (`invoice-recap-support.ts:34`). Desserrer cette garde rendrait
  indiscernables une facture payée et une facture à payer. Donc un
  **moyen à lui** : `CardByLinkMeans { code: "48", byLink: true }`, dans
  l'union `InvoicePaymentMeans` ; `assertPrepayment` exige un prépaiement
  pour la carte **acquittée** et l'interdit pour la carte **par lien** ;
  `settlementKindOf` rend `"card_link"`, que le récap et les vues nomment
  « par lien ». Le code Factur-X reste la question du cabinet (Q1). Côté
  code : `InvoiceLinkable` et `InvoiceSettlement` dans
  `invoicing/invoice/`, sujet `"invoice"` (que le bloc implémente depuis B6), sur le modèle de
  `FreeChargeLinkable` / `FreeChargeSettlement` ; ouverture du lien après
  l'émission (après validation, jamais dans la transaction : porte
  `network-outside-transaction`). Payé → une déclaration `paid` est écrite
  par le système. Un avoir total révoque le lien (`PayLinks.revoke`).
- **Au compte** : réservé à un acheteur `company`. **Prélèvement** : le lot
  de prélèvement se bâtit sur des **arrêtés** (`billing_statement`) qui
  portent des bons (`orderIds`, `ordersTotalCents`) ; y faire entrer une
  facture sans bon est un chantier à lui seul (§ 4, lot hors plan). Dans ce
  plan, « au compte » sur un payeur au prélèvement est **refusé** avec un
  message qui dit le geste de sortie (choisir virement ou lien) ; au
  virement, il prend le `58` et l'échéance du payeur.
- **Offerte** : chaque ligne garde son PU et porte une remise de 100 %
  (`priceDiscount`) ; le HT, la TVA et le TTC valent 0. Le PDF dit
  « Facture offerte ». Aucune échéance, aucun moyen : le CHECK
  `invoice_due_on` admet déjà `due_on` nul sur un `380`, et
  `invoice_totals` admet 0 (`20261008190000_la_facture_emise`, l. 63-70).
- **Le sujet `"invoice"`** sert déjà aux virements reçus
  (`INVOICE_PAYMENT_SUBJECT`). Avant F4, vérifier que les registres de
  `payment/channels/subjects/` admettent un `LinkableSubject` et un
  `SubjectSettlement` de ce type sans doublon (un seul implémenteur par
  type et par registre).

### 2.6 Le devis libre

Un agrégat à lui, **`Quote`**, dans `lafoliecoffee/accounting/manual-invoicing/` : mêmes
entité, acheteur, lignes et moyen que la facture, plus une date de validité.
États `draft` → `sent` → `invoiced` | `declined` | `expired` ; un état final
ne se quitte pas. Numéro `DV-<préfixe>-<année>-<rang>`, compteur à part
(un devis n'a pas d'obligation de suite sans trou, mais un numéro stable
évite deux devis homonymes). PDF sans mentions de facture.

« Facturer ce devis » appelle `Invoice.issueStandalone` avec le contenu du
devis, le passe `invoiced` avec l'id de la facture, **dans une transaction** ;
le devis est verrouillé (pas de double facture d'un même devis : index
unique sur `invoice_id`). Le rendu du PDF et son stockage se font **après**
la validation, comme pour toute émission (porte
`network-outside-transaction`). Le devis de période (`period_quote`) n'est
pas touché.

### 2.6 bis L'avoir d'une facture libre

`Invoice.creditNote` recopie les parties de la facture corrigée
(`invoice.ts:196`) : l'avoir hérite donc de
`buyer_kind` et de `payer_company_id`, et le CHECK passe. Il faut une
**route** : l'avoir de l'équipe (`plan-avoir-de-l-equipe.md`) est le geste à
réutiliser s'il est bâti ; sinon, F3 ajoute un « Émettre un avoir » limité
aux factures libres. Un avoir total sur une facture par lien révoque le
lien.

### 2.6 ter Les réglages de la facture libre

Décidé par Hugo le 2026-12-02 : l'échéance est réglable. Des réglages **par
entité** (Comptabilité › Entités juridiques › Facture libre) : délai
d'échéance par défaut en jours (virement, lien), moyen proposé par défaut,
validité par défaut d'un devis. CRUD honnête sur l'entité (aucune règle ne
refuse l'écriture, CLAUDE.md § 3.1) ; la saisie part de ces défauts et
l'échéance reste modifiable facture par facture. Une facture fige son
échéance à l'émission : changer le réglage ne réécrit rien.

### 2.6 quater La date de livraison ou de prestation

Mention obligatoire quand elle diffère de la date de facture (CGI, art. 242
nonies A ; BT-72 en Factur-X). Une facture de bons la tire des bons
(`receivedOn`) ; une facture libre n'a pas de bons : la saisie porte une
**date (ou une période) de livraison / prestation**, obligatoire, défaut le
jour de la facture. Sans elle, la facture libre serait moins juste que celle
du mois.

### 2.8 Les articles et les activités (décidé par Hugo le 2026-12-11)

> **Depuis le 2026-12-29, l'activité ne se choisit plus à la saisie** (décidé par
> Hugo) : [`plan-articles-de-la-facture-libre.md`](plan-articles-de-la-facture-libre.md),
> § 2.9, prime sur ce qui suit.

**L'article** : un code article, un intitulé, une unité, un prix unitaire HT
par défaut, un taux de TVA et une **activité**. Choisi sur une ligne, il la pré-remplit ; la ligne reste
modifiable, et la facture fige ce qu'elle imprime. Le code article est la
référence de la ligne (`itemReference`, BT-155, déjà facultative dans le
corps v2). Un article s'archive, il ne se supprime pas. Table
`manual_invoice_article`, propriétaire `lafoliecoffee/accounting/manual-invoicing/`.

**Des biens seulement, pour commencer** (décidé par Hugo le 2026-12-11).
La facture libre ne vend que des biens : ses mentions restent celles des
factures de bons (`operationCategory: "goods"`, `vatOnDebits: false`,
`invoice.types.ts:68-71`), et l'article n'a pas encore de nature. Le module
de facturation et l'export ne changent pas sur ce point.

**Les prestations, plus tard — ce qu'il faudra.** Un article portera une
nature (`goods` | `services`) et la facture dérivera ses mentions de ses
lignes : biens, prestation ou mixte. `goods` est écrit en dur à cinq
endroits, à élargir ensemble : le type (`invoice.types.ts:69`), le cadre de
facturation BT-23 (`facturx-xml.ts:79-81` : B pour des biens, S pour une
prestation, M pour du mixte), les libellés (`facturx-mentions.ts:31-33`), le
schéma de relecture persisté (`invoice-json.schema.ts:64-65`) et ses
fixtures. Le schéma de relecture s'élargit dans un déploiement **qui
précède** la première pièce de prestation, sinon une pièce émise devient
illisible au déploiement suivant ou après un retour arrière.

🔴 **Ce qui bloque les prestations : Q7, au cabinet.** Une TVA exigible à
l'encaissement ne se passe pas au 4457 à l'émission : elle va en TVA en
attente (4458x) et bascule au règlement, alors que l'export VE3 l'écrit
aujourd'hui sans condition au 44570x (`ledger-entries.ts:100-101`). Si
l'entité a opté pour la TVA sur les débits, l'export ne change pas ; sinon,
il apprend la TVA en attente par taux et l'écriture de bascule au
règlement. Tant que Q7 n'est pas tranchée, la saisie n'offre pas de
prestation.

**L'activité a ses propres comptes de produit** (Hugo, 2026-12-11). Table
`accounting_activity`, propriétaire `lafoliecoffee/accounting/` : un nom, et
ses comptes de produit **par taux** (`70xxxx`). La TVA collectée et le
journal restent ceux de l'entité (`ENTITY_VAT_ACCOUNTS`). L'activité
d'aujourd'hui, « BTOB - ventes PF » (`LFC_BTOB_SALES_ACCOUNTS`,
`ledger-accounts.ts`), devient la première ligne de la table, et les
factures de bons y vont toujours.

- **Une activité par facture libre**, pas par ligne : l'écran refuse de mêler
  deux activités. L'activité est figée sur la pièce dans une table de
  l'application, `manual_invoice` (`invoice_id` → `activity_id`), écrite dans
  la transaction de l'émission. Le corps de la facture ne la porte pas : ce
  n'est pas une mention.
- **Un avoir porte l'activité de la facture qu'il corrige**, écrite dans la
  même table à l'émission de l'avoir.
- **L'export VE3** demande au commerce l'activité de chaque pièce du mois
  (une lecture nommée par lot d'identifiants de pièce, jamais une jointure
  avec le schéma de la facture) ; une pièce absente de `manual_invoice` est
  une pièce de bons et prend « BTOB - ventes PF ». `categoryAccounts`
  (`ledger-entries.ts:100`) reçoit les comptes de l'activité au lieu de lire
  la constante. Un taux sans compte refuse le mois, comme aujourd'hui.
- **L'application émettrice** reste `lafoliecoffee` : l'activité est un
  découpage comptable dans l'application, pas une application qui émet.
- Ajouter une activité ou ses comptes se fait à l'écran (Finance). **Les
  comptes d'une activité sont datés** (`effective_from`) et ne se modifient
  pas : un changement ajoute une version, et l'export prend la version en
  vigueur au jour d'émission de la pièce. Un mois réexporté reste donc
  identique. Un déclencheur refuse UPDATE et DELETE, comme sur
  `payer_ledger_account`.

### 2.9 Les groupes, les remises et les frais

**Le corps v3.** Le corps v2 est figé par sa fixture
(`invoice-document.types.ts`, en tête) : un sous-total de groupe, une remise
de groupe et un frais libre imprimés sont un nouveau format. Le lot F1
déclare un **corps v3**, sa fixture et son rendu ; les pièces v2 se rendent
toujours en v2.

**Les groupes** : un intitulé, ses lignes, un sous-total HT imprimé. Le
Factur-X n'en sait rien : chaque ligne reste une ligne.

**Les remises, en % ou en montant, dans cet ordre de calcul :**

1. **la ligne** : le rabais unitaire BT-147 existant (prix brut, prix net) ;
2. **le groupe** : la remise est répartie **par ligne** au prorata de leur HT
   après l'étape 1, par une fonction neuve indexée par ligne
   (`splitCents` est indexé par taux et ne convient pas). Le reste de
   l'arrondi va à la ligne de plus fort reste, puis à la première. Chaque
   ligne la porte en **remise de ligne en montant** (BG-27, BT-136), et non
   en prix net : une part en centimes divisée par une quantité en millièmes
   ne tombe pas juste. Le bloc écrit BG-27 avec son motif
   (BT-139, « Remise du groupe … ») et contrôle, pour toute pièce,
   `BT-131 = arrondi(BT-129 × BT-146) − BT-136`, l'arrondi au centime demi
   vers le haut étant pris **avant** la soustraction (BR-DEC-23). Le contrôle
   vit dans `facturx-arithmetic.ts`, qui apprend à lire les BG-27 de ligne ;
   une fixture porte une ligne à la fois BT-147 et BG-27 ;
3. **la facture** : une remise de document par taux (BG-20), au prorata de la
   base de chaque taux après les étapes 1 et 2. Un pourcentage s'applique
   **par taux**, puis s'arrondit par taux : le total de la remise est la
   somme des parts.

**Les frais** (BG-21), après les remises :

- **la livraison** : au prorata de la base de chaque taux après les étapes 1
  à 3, le reste d'arrondi au taux de plus fort reste (`splitCents`) ;
- **un frais libre** (intitulé, montant HT) : à un **taux choisi**, ou **au
  prorata** de la même assiette.

Un frais au prorata sur une assiette nulle (aucune marchandise, ou tout
remisé à 100 %) est **refusé** : la saisie demande un taux.

**Les refus, nommés.** Un value object `ManualAmount` (pourcentage ou montant)
refuse une valeur ≤ 0, et l'assemblage refuse une remise qui rendrait une
ligne, un groupe ou un taux négatif, par une `BusinessError` qui nomme la
ligne, le groupe ou le taux. Rien ne passe par `splitOrderByRate`, qui borne
une remise en silence.

**Le devis fige des montants.** Un devis enregistre les montants calculés de
chaque étape, pas seulement les pourcentages saisis. « Facturer ce devis »
recopie ces montants sans rien recalculer, même si un article ou un taux a
changé depuis ; l'agrégat de la facture revérifie que lignes, remises,
frais et totaux s'accordent, et refuse en le nommant sinon. Le devis envoyé
et la facture tombent donc au centime.

### 2.10 L'acheteur ponctuel au journal VE3 (décidé par Hugo le 2026-12-11)

L'export refuse le mois si un payeur n'a pas de code comptable figé
(`MissingLedgerCodeError`). Un acheteur ponctuel a un identifiant propre
(§ 2.3) : à sa création, la comptabilité choisit

- **« clients divers »**, un compte commun aux ponctuels, réglé sur l'entité
  (son code est à confirmer avec Necoh, Q8) ; défaut pour un particulier ;
- **ou un code à lui**, proposé depuis son nom par la même règle que les
  clients (`LedgerCode.propose`). `payer_ledger_account` exige un SIREN, qu'un
  particulier n'a pas : la colonne `siren` devient nullable pour un payeur
  ponctuel (migration additive : un `CHECK` l'exige toujours d'une société).
  Le code reste unique parmi tous les payeurs.

Le choix est fait avant l'émission : une facture libre ne part pas sans que
son acheteur ait un compte. L'export lit le code du payeur, ou le compte
commun pour un ponctuel qui l'a choisi.

### 2.11 Le rapprochement d'un acheteur ponctuel (décidé par Hugo le 2026-12-11)

Un acheteur ponctuel qui devient un compte client se **rattache** à ce
compte. Rien n'est réécrit : ses factures sont figées.

- Ses factures passées s'affichent sur la fiche du compte client et dans
  « Mes factures » : ces lectures prennent aussi les pièces des ponctuels
  rattachés.
- Les factures suivantes sont émises au nom du compte client.
- **Code à lui** : le code appartient au payeur ponctuel et ne bouge pas.
  Si le compte client n'a pas encore de code, une table d'**alias**
  `ledger_account_alias` (`payer_company_id` → `source_payer_id`) lui fait
  utiliser celui du ponctuel : l'export lit le code du payeur, sinon celui de
  son alias. Le cabinet garde un seul compte, avant et après. S'il a déjà un
  code, les deux restent, et l'écran le dit.
- **Clients divers** : le passé y reste, son lettrage est fait. Les factures
  suivantes partent sur le code du client.
- **Le rattachement est historisé** : table `one_off_buyer_link`
  (`one_off_buyer_id`, `company_id`, `linked_at`, `unlinked_at`, auteur,
  motif), faits `one_off_buyer.linked` / `one_off_buyer.unlinked` au journal,
  sous un droit Finance. Détacher retire les pièces du ponctuel de la vue de
  la société : c'est pourquoi le geste exige un motif. Un alias créé par le
  rattachement ne se retire pas : le code a pu être exporté.
- **Le mur de « Mes factures »** : une pièce de ponctuel porte l'id du
  ponctuel dans `payerCompanyId` (§ 2.3). La lecture murée fait deux
  lectures, jamais une jointure : le commerce lit les ponctuels rattachés à
  la société de l'appelant (`company_id` = celle du `Principal`, dans le
  `where`), puis demande au bloc les pièces de cette société **et** de ces
  ponctuels. Un e2e prouve que la société A ne voit pas un ponctuel rattaché
  à B.

### 2.12 bis Tranché en bâtissant L1 (2026-12-11)

- **Le contrôle d'arrondi exact** ne vise que les lignes qui portent une
  remise en montant (BG-27) : les lignes de bons gardent leur tolérance R120.
- **Les motifs des remises et frais de document** sont rangés dans le corps
  v3 par la clé de leur part ; `@lfd/money` ne change pas.
- **L'unité par défaut d'une ligne libre** est `H87` (la pièce), déjà admise ;
  `KGM` l'est aussi, pour une quantité fractionnaire ; `C62` n'est pas
  ajoutée. Une pièce en quantité fractionnaire est refusée.

### 2.12 ter Tranché en bâtissant L2 (2026-12-11)

- Une **remise de ligne en montant** est un rabais unitaire (BT-147), en
  millicentimes par unité ; une remise de groupe ou de facture en montant est
  en centimes.
- Un **pourcentage de groupe** s'applique au sous-total du groupe, arrondi une
  fois, puis se répartit sur ses lignes.
- Une remise qui vaut 0 € une fois arrondie est **refusée**, jamais ignorée.
- Une ligne à prix nul, sans remise, est admise.
- **La facture offerte** ne passe pas par les remises (le § 2.9 refuse un taux
  remis à zéro) : elle a son propre chemin en L4, une facture « rien à payer »
  (`nothing_due`), ses lignes à leur prix et une remise de 100 % qui ne
  s'applique qu'à elle.
- Les motifs imprimés : « Remise de 10 % », « Remise du groupe … », « Remise
  sur la facture (5 %) », « Livraison » ; un frais libre porte son intitulé.
  Clés des parts : `document_discount`, `delivery`, `fee_<n>`.

### 2.12 quater Tranché en bâtissant L3, et le recensement des lecteurs (2026-12-11)

**Les tables** (migrations `20261212090000` à `20261212090200`, additives) :

- `accounting_activity` et `accounting_activity_accounts` (clé
  `activity_id, vat_rate_percent, effective_from`, compte `70xxxx`,
  déclencheur `accounting_activity_accounts_immutable`). L'activité semée a
  l'identifiant `btob-sales-pf` (`BTOB_SALES_ACTIVITY_ID`), ses trois comptes
  datés du 2000-01-01. Le harnais e2e préserve les deux tables, comme les
  allergènes : un `TRUNCATE` passe sous le déclencheur.
- `manual_invoice_article` **sans** `legal_entity_id` : l'article et son
  activité sont de l'application, l'entité se choisit à la saisie. Une
  colonne nullable s'ajoutera si un article devient propre à une entité.
- `manual_invoice` (`invoice_id` opaque → `activity_id`), `one_off_buyer`
  (CHECK : un pro porte un SIREN de neuf chiffres, un particulier ni SIREN,
  ni TVA, ni forme ; déclencheur `one_off_buyer_kept` contre le DELETE),
  `manual_invoice_settings` (une ligne par entité, absente = défauts J+30,
  virement, devis à 30 jours ; `sundry_customers_ledger_code` nullable).
- `invoice.buyer_kind`, défaut `company` : porté par la **tête** de la pièce
  (`InvoiceHead.buyerKind`, comme `issuingApplication`), écrit en colonne et
  relu de la colonne ; le JSON `buyer` ne change pas. `OrderInvoiceRequests`
  et le spécimen posent `company` ; l'avoir hérite de sa facture.
- `payer_ledger_account.payer_kind` (`company` | `one_off`, défaut `company`)
  et `siren` nullable, avec `CHECK payer_ledger_account_company_siren` : la
  table ne sait pas qui est une société, la colonne le lui dit.

**Le recensement** — les lecteurs qui prennent `invoice.payer_company_id`
(ou `payerCompanyId` d'une pièce) pour l'id d'une société, dans
`apps/lfd-api/src` entier (vérifié le 2026-12-11) :

| Lecteur                                                                                                                                                                                                                                          | Ce qu'il en fait                                                               | Une pièce de ponctuel                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accounting/infrastructure/prisma-invoice-recap.reader.ts` (`tradeNamesOf`)                                                                                                                                                                      | enseigne de `company`                                                          | aucune enseigne : `null`, le nom figé du `buyer` reste                                                                                                    |
| `accounting/infrastructure/transfer-trace.sql.ts`, `prisma-unpaid-transfer-invoices.reader.ts`, `prisma-transfer-invoices.reader.ts`                                                                                                             | moyen du payeur et mandat actif (`payer_collection_means`, `payment_mandates`) | aucun moyen ni mandat : « passé au virement » est faux ; la pièce au `58` doit y entrer par son propre moyen — **à vérifier en L4**                       |
| `invoicing/invoice/infrastructure/prisma-invoiced-payers.ts` → `accounting/application/queries/list-ledger-accounts.handler.ts`                                                                                                                  | payeurs à coder, noms et références de société                                 | un ponctuel apparaît à coder, `common` compris ; noms et référence absents (repli sur le nom figé). **L4** filtre par `buyer_kind` et `ledger_choice`     |
| `accounting/application/commands/assign-ledger-accounts.handler.ts`                                                                                                                                                                              | inscrit le code avec le SIREN du `buyer`                                       | un particulier écrirait un SIREN vide sous `payer_kind = 'company'`. **L4** inscrit `one_off` et `siren` nul                                              |
| `accounting/infrastructure/prisma-ledger-code-register.repository.ts` (`all`)                                                                                                                                                                    | relit les codes, SIREN compris                                                 | un code sans SIREN lève `LedgerAccountWithoutSirenError` (aucun n'existe avant L4) ; **L4** élargit `LedgerAccount` et la vue `@lfd/backoffice-contracts` |
| `invoicing/invoice/infrastructure/prisma-entity-ledger.ts` → `accounting/application/ledger-pending.service.ts`                                                                                                                                  | code comptable du payeur                                                       | un ponctuel `common` n'a pas de code : `MissingLedgerCodeError`. **L4** lit le compte « clients divers » de l'entité                                      |
| `accounting/application/issued-invoice-view-support.ts`, `accounting/infrastructure/prisma-company-invoices.reader.ts`                                                                                                                           | factures d'une société, mur de « Mes factures »                                | invisible (un ULID ne rencontre pas l'id d'une société) ; **L7** ajoute les ponctuels rattachés                                                           |
| `reporting/application/queries/get-sales-export.handler.ts`, `sales-export-orders.mapping.ts`                                                                                                                                                    | nom de société d'un avoir (`identitiesOf`)                                     | `companyName` nul pour l'avoir d'un ponctuel. **L5** le lit dans le `buyer` figé                                                                          |
| `accounting/application/queries/get-closure-invoices-table.handler.ts`, `accounting/infrastructure/prisma-collection-batch.reader.ts`, `prisma-invoice-site-contacts.reader.ts`, `invoicing/transmission/domain/events/chorus-deposit.events.ts` | noms d'une clôture, lot de prélèvement, contacts des sites, dépôt Chorus       | hors d'atteinte : une facture libre n'entre ni dans une clôture, ni au prélèvement (§ 2.5), n'a pas de bon ni de dépôt Chorus                             |
| `accounting/domain/entities/received-bank-transfer.ts`, `accounting/application/bank-transfer-recording.ts`, `accounting/application/invoice-recap-support.ts`, `invoicing/invoice/infrastructure/prisma-transfer-invoice-candidates.ts`         | chaîne opaque (garde des deux payeurs, `payerRef`, clé du récap)               | inchangé, comme le § 2.3 le prévoit                                                                                                                       |

`dev/seeding/invoices.seed.ts` lit aussi la colonne, pour le semis seulement.

**Tranché à la relecture de L3 (2026-12-12).** Une version de comptes d'une
activité ne s'antidate pas : `effective_from` est au plus tôt aujourd'hui
(heure de Paris, `Clock`), sinon un mois déjà exporté changerait. Le refus
vit avec le geste qui crée une version (L4, L6). `buyerKind` est porté par
la tête de la pièce, en colonne, comme `issuingApplication`, et non dans le
JSON de l'acheteur : une seule source. Le registre RGPD recevra les données
d'un particulier (`one_off_buyer`) avant la première saisie (L4).

### 2.12 quinquies Tranché en bâtissant L4 (2026-12-12)

- **La porte unique** : l'émission passe par `OrderInvoiceRequests.issueStandalone`
  (le test d'architecture n'admet qu'une classe sur le canal des demandes).
- **Le particulier** : `buyerRefusals` n'exige de `one_off_person` ni SIREN
  ni numéro de TVA (une forme vide se lit « assujetti » : la TVA aurait été
  exigée). Son pays s'imprime en dernière ligne d'adresse, là où le
  Factur-X le relit.
- **L'offerte** : lignes à leur prix, BT-147 de 100 % (prix net nul), sans
  autre remise ni frais (refusés, nommés) ; `nothingDue`.
- **Au compte** : un client de l'annuaire au virement seulement ; échéance de
  sa forme publique, sinon le délai de virement de l'entité.
- **Le code d'un ponctuel `own`** s'inscrit au registre sans fait propre
  (`payer.ledger_code_assigned` a pour sujet une société) : le fait
  `invoice.manually_issued` le trace (confirmé par Hugo le 2026-12-12).
- **Le schéma de la saisie** vit dans les contrats du back-office
  (`packages/contracts/backoffice/src/manual-invoices.ts`, depuis L6a).
- **La date de livraison** (§ 2.6 quater) est au corps v3 (décidé par Hugo le
  2026-12-12 : aucune pièce v3 n'existait) : `deliveryPeriod { start, end }`,
  requis, un seul jour admis ; BT-72 pour un jour, BG-14 (BT-73, BT-74) pour
  une période ; « Livraison le … » ou « Livraison du … au … » sur le PDF. La
  saisie la donne par `deliveredOn` et, pour une période, `deliveredUntil` ;
  l'offerte aussi.

### 2.12 sexies Tranché en bâtissant L5 (2026-12-12)

- **La ventilation vit dans le bloc `invoicing`**, agnostique :
  `standaloneCreditNoteBodyOf` (`apps/lfd-api/src/invoicing/invoice/domain/services/standalone-credit-note.ts`)
  et la demande `StandaloneCreditNotes.credit` du canal des demandes, à
  part de `Invoices.credit` (l'avoir d'un remboursement carte, qui rend un
  signal et dont le chemin ne change pas). `OrderInvoiceRequests` reste la
  seule porte (`creditStandalone`). Refus par codes
  (`StandaloneCreditNoteRefusedError`), traduits par la comptabilité.
- **Un montant** se ventile au prorata de ce qui reste sur chaque taux
  (`refundCreditNote`, réutilisé) : bases imposables, donc remises et frais
  compris ; une ligne « Avoir sur la facture … » par taux, sans remise ni
  frais de document ; le solde prend le reste exact.
- **L'avoir total** d'une facture encore entière (aucun avoir avant, ou un
  montant égal à son TTC) reprend la pièce à l'identique : lignes, groupes,
  remises de ligne, remises et frais de document et leurs motifs,
  ventilation. **Après un avoir partiel**, « total » est le solde du reste,
  taux par taux : la pièce entière n'est plus à reprendre.
- **Le corps v3 d'un avoir** : ses lignes, ses motifs de document, et
  `creditReason`, le motif imprimé (« Motif de l'avoir : … » en tête du PDF
  et en note BG-1 `AAI`) ; **pas** de `deliveryPeriod` — l'avoir cite la
  facture (BT-25), qui la porte. Les deux champs sont facultatifs au schéma
  v3 : une pièce v3 déjà écrite se relit à l'identique.
- **La concurrence** : la facture et ses avoirs sont relus une seconde fois
  APRÈS la prise du numéro, qui verrouille le compteur de l'entité ; un
  second avoir concurrent voit le reste du premier, et un refus à ce moment
  défait la transaction, numéro compris.
- **« Facture libre »** se lit sur `manual_invoice` : une pièce sans
  activité est une facture de bons (refus 404, comme une pièce inconnue).
  L'avoir reçoit l'activité de sa facture dans la même transaction.
- **Le fait** `invoice.manual_credit_note_issued` (sujet : l'avoir ;
  `invoice`, `buyerName`, `scope` total | partiel, `reason`, `totalCents`),
  à côté de `invoice.credit_note_issued` que le bloc pose. Geste
  `accounting.manual-invoice.credit`, route
  `POST /admin/accounting/manual-invoices/:invoiceId/credit-notes`,
  corps `{ amountCents, reason } | { total: true, reason }`, droit
  `manual_invoices`.
- **L'export des ventes** nomme l'avoir d'un ponctuel par le `buyer` figé
  (`IssuedCreditNote.oneOffBuyerName`), comme le recensement de L3 le
  prévoyait.
- **Un avoir total sur une facture par lien révoque le lien** (§ 2.6 bis) :
  hors L5, le lien n'existe pas encore (L8).

### 2.12 septies Tranché en bâtissant L6a (2026-12-12)

Les routes que l'écran lira (L6b). Toutes sous `/admin/accounting/`, le
contrôleur n'injecte que les bus.

| Route                                                                         | Droit                  | Rejeu                  | Fait au journal                                              |
| ----------------------------------------------------------------------------- | ---------------------- | ---------------------- | ------------------------------------------------------------ |
| `GET activities`, `POST activities`                                           | `company_finance`      | intention              | `accounting_activity.opened`                                 |
| `POST activities/:activityId/accounts`                                        | `company_finance`      | intention              | `accounting_activity.account_added`                          |
| `GET manual-invoice-articles?archived=true`, `POST`                           | `manual_invoices`      | intention              | `manual_invoice_article.created`                             |
| `PUT manual-invoice-articles/:id`, `POST …/:id/archive`, `POST …/:id/restore` | `manual_invoices`      | intention              | `manual_invoice_article.revised` / `.archived` / `.restored` |
| `GET` / `PUT manual-invoice-settings/:legalEntityId`                          | `company_finance`      | `@Idempotent` (PUT)    | `legal_entity.manual_invoice_settings_changed`               |
| `POST manual-invoices/preview`                                                | `manual_invoices:read` | `@Idempotent` (calcul) | —                                                            |
| `GET manual-invoices`, `GET manual-invoices/:invoiceId`                       | `manual_invoices`      | —                      | —                                                            |
| `GET one-off-buyers?q=&legalEntityId=`                                        | `manual_invoices`      | —                      | —                                                            |

- **Une version de compte ne s'antidate pas** : `AccountingActivity.scheduleAccount(version, today)`
  refuse une date d'effet antérieure au jour de Paris de l'horloge
  (`accounting.activity.account_backdated`, 400) ; la même version du même
  taux le même jour reste refusée (409). `addAccount` reste le geste bas
  niveau, sans garde de date, pour la relecture et les semis.
- **Un nom d'activité est unique** (index existant) : 409 nommé. L'identifiant
  d'une activité ouverte à l'écran est un ULID.
- **Un article se modifie** (`revise`) sauf son code ; un article archivé se
  restaure avant d'être modifié ; restaurer un article proposé est refusé.
- **Les réglages** : des valeurs reposées à l'identique n'écrivent ni ne
  journalisent rien (d'où `@Idempotent`). Le code « clients divers » saisi à
  l'écran a la forme d'un code comptable (`C…`, `LedgerCode`,
  `enteredManualInvoiceSettings`) ; le dépôt, lui, garde la garde de forme de
  L3 (délais, moyen) — un e2e de L3 y écrit `C-DIVERS`, que la forme refuse.
- **L'aperçu** prend l'activité, les lignes, les remises et les frais, et
  `offered` ; il rend le calcul de l'émission (lignes, remises et frais de
  document tous taux confondus avec leur motif, ventilation, totaux) ou le
  refus nommé. L'acheteur, l'entité et le moyen ne changent pas les montants :
  leurs refus restent ceux de l'émission.
- **La liste** lit les pièces libres dans `manual_invoice`, puis leurs têtes au
  bloc par une lecture neuve, `SelectedInvoiceHeaders` (parmi des
  identifiants : sorte, société, période incluse, payeur, avoirs de telles
  factures), en une requête. Filtres : société, `from`/`to`, `buyerId`
  (client ou ponctuel), activité. « Reste avoirable » = TTC − Σ TTC des
  avoirs ; 0 pour une offerte. Le détail ajoute la livraison et le calcul
  figé ; une pièce de bons ou un avoir répond 404.
- **La recherche d'acheteur ponctuel** rend les 20 plus récents dont le nom
  contient le texte. **Réutiliser un ponctuel, c'est reprendre le même
  acheteur** (décidé par Hugo le 2026-12-12, Q5) : la saisie d'émission
  accepte `{ kind: "one_off_existing", oneOffBuyerId }` ; le handler relit
  l'acheteur (404 `one_off_buyer_not_found` s'il est inconnu ou d'une autre
  entité), émet à son identifiant comme payeur, ne crée rien et garde son
  choix comptable et son code — un client qui revient ne prend jamais un
  code homonyme.

### 2.12 octies Tranché en bâtissant L6b (2026-12-12)

> **Depuis le 2026-12-29**, la liste des factures libres et celle des devis n'en
> font qu'une, à `/finance/devis` :
> [`plan-articles-de-la-facture-libre.md`](plan-articles-de-la-facture-libre.md), § 3.

Les écrans, dans Comptabilité (`apps/lfd-backoffice-frontend/src/app/finance/manual-invoicing/`) :

| Écran                           | Adresse                             | Garde                                            |
| ------------------------------- | ----------------------------------- | ------------------------------------------------ |
| Factures libres (liste)         | `/finance/factures-libres`          | `manual_invoices:read`                           |
| Nouvelle facture libre          | `/finance/factures-libres/nouvelle` | `manual_invoices:write` + `company_finance:read` |
| Une facture libre, PDF et avoir | `/finance/factures-libres/:id`      | `manual_invoices:read`                           |
| Articles                        | `/finance/articles`                 | `manual_invoices:read` + `company_finance:read`  |
| Activités                       | `/finance/activites`                | `company_finance:read`                           |
| Réglages de la facture libre    | carte de la fiche d'une entité      | `company_finance` (lire, écrire)                 |

- **La garde suit les routes lues.** La saisie et les articles lisent les
  entités ou les activités, servies sous `company_finance:read` : la garde
  le demande en plus. La liste n'offre ses filtres d'entité et d'activité
  que sous ce droit, et la recherche d'un client sous `b2b_companies:read` ;
  sans lui, la saisie ne propose pas « client existant ». `manual_invoices:read`
  ouvre l'espace Comptabilité (`FINANCE_GATE`).
- **Le PDF** d'une facture libre et de ses avoirs se lit sous le droit de
  l'écran (§ 2.12 nonies).
- **Aucun montant n'est calculé à l'écran.** La saisie traduit ses champs en
  entiers sans flottant (millièmes, millicentimes, centimes, points de base)
  et nomme le premier champ illisible ; l'aperçu part 400 ms après la
  dernière frappe, et c'est lui qui affiche lignes, remises, frais,
  ventilation et totaux. « Émettre » n'est cliquable que sur un aperçu rendu.
- **La clé d'intention de l'émission est celle de son contenu** : la même
  saisie rejouée est la même intention, une saisie modifiée en est une neuve.
- **Les taux proposés** (ligne, article, frais à taux choisi) sont ceux pour
  lesquels l'activité a un compte ; une ligne ne propose que les articles de
  l'activité choisie, qui se choisit avant les lignes.
- **Un nouveau ponctuel** part en « clients divers » s'il est particulier,
  en « un code à lui » s'il est pro ; la comptabilité change l'un ou l'autre
  avant d'émettre.
- **Au compte** n'est proposé que pour un client de l'annuaire ; un réglage
  d'entité dont le moyen par défaut est le lien propose le virement, le lien
  n'étant pas encore offert (L8).
- **La facture offerte** masque remise, livraison et frais (refusés par le
  serveur, § 2.12 quinquies) et demande l'aperçu avec `offered`.

### 2.12 nonies Tranché en bâtissant L6c (2026-12-12)

L'e-mail « Votre facture » et le PDF de la facture libre (décidé par Hugo le
2026-12-12).

| Route (sous `/admin/accounting/manual-invoices`) | Droit                   | Rejeu     | Ce qu'elle fait                                              |
| ------------------------------------------------ | ----------------------- | --------- | ------------------------------------------------------------ |
| `GET :invoiceId/pdf`                             | `manual_invoices:read`  | —         | le PDF rangé d'une pièce libre (facture ou avoir), sinon 404 |
| `POST :invoiceId/notice`                         | `manual_invoices:write` | intention | « Envoyer la facture » d'une facture retenue (204, 409)      |

- **L'adresse d'un acheteur ponctuel** : `one_off_buyer.email`, facultative,
  au registre RGPD ; l'entité refuse une adresse mal formée et range le vide
  en `null`. Reprendre un ponctuel (`one_off_existing`) garde la sienne : elle
  ne se modifie pas après la saisie.
- **Le réglage** `manual_invoice_settings.notice_sending`, `automatic` |
  `manual`, défaut `manual` en base et dans le code (une entité sans ligne de
  réglages est en manuel). Absent du `PUT` (un écran d'avant), le réglage en
  place est gardé ; changé, il entre au fait
  `legal_entity.manual_invoice_settings_changed` (champ facultatif pour les
  faits déjà écrits).
- **Le chemin est celui des factures de clôture** : en manuel, l'émission
  écrit une retenue dans `invoice_notice_hold` dans sa transaction, **sans
  clôture** (`period_closes_at` devient nullable : la liste d'une clôture lit
  l'égalité, qu'un `NULL` ne satisfait jamais) ; l'abonné de `invoice.issued`
  ne fait que rendre le PDF. « Envoyer la facture » pose la demande sous
  `sent_at IS NULL` et publie `invoice.notice_send_requested` ; l'abonné
  `SendHeldInvoiceNotice` envoie, PDF joint par référence, et journalise
  `invoice.notice_sent`. En automatique, l'abonné de `invoice.issued` envoie
  comme pour toute facture. Aucun nouveau fait au journal.
- **À qui** (`InvoiceNoticeAddressees`, partagé par l'envoi et le détail) :
  un client → ses destinataires habituels (tous ses contacts de facturation, à défaut
  le détenteur) ; un ponctuel → son adresse, sous la clé
  `one_off_buyer:<id>`. Un ponctuel sans adresse : rien ne part et **rien
  n'est journalisé** (ce n'est pas un échec) ; son e-mail ne porte ni le lien
  « Mes factures » (il n'a pas d'espace client) ni de sujet `company`.
- **L'état au détail** (`notice` de `ManualInvoiceDetailView`) : `sent` dès
  qu'une demande `customer.invoice-issued` existe au suivi des e-mails (sa
  première date), sinon `no_recipient`, sinon `held` (retenue), sinon
  `pending` (automatique en cours). Les adresses montrées sont celles que
  l'envoi viserait aujourd'hui : le suivi ne rend jamais une adresse.
- **Le bouton** : « Envoyer la facture » sur une retenue, sous
  `manual_invoices:write` ; sans adresse, désactivé avec « Pas d'adresse
  e-mail : télécharger le PDF ». Refus nommés :
  `accounting.manual_invoice.notice_no_recipient`,
  `accounting.manual_invoice.notice_not_held` (déjà partie, ou émise en
  automatique).
- **Le PDF** se télécharge depuis le détail (facture et chaque avoir) sous
  `manual_invoices:read` ; la route ne sert que les pièces de `manual_invoice`.
- **« Votre avoir »** (décidé par Hugo le 2026-12-12) : un modèle du bloc
  mail, `customer.credit-note-issued`, calqué sur « Votre facture » (objet
  « Votre avoir {numéro} », la facture corrigée, le TTC, le motif, le PDF
  joint par référence), aux mêmes destinataires. Un avoir libre est
  **toujours** retenu à son émission (`ManualCreditNoteNotice`, dans la
  transaction de l'avoir) ; en automatique, la demande d'envoi et le fait
  `invoice.notice_send_requested` partent avec lui, et `SendHeldInvoiceNotice`
  l'envoie ; en manuel, le détail porte « Envoyer l'avoir » (même route
  `POST :invoiceId/notice`, sur l'avoir). La retenue est ce qui distingue
  l'avoir libre : un avoir de facture de bons n'a ni retenue ni fait qui le
  fasse partir, et n'envoie rien. L'état s'affiche par avoir
  (`creditNotes[].notice` du détail).
- **Le pied sans espace client** (décidé par Hugo le 2026-12-12) : pour un
  acheteur ponctuel, « Votre facture » et « Votre avoir » finissent par
  « Pour toute question, répondez à cet e-mail. » (`accountlessFooter`,
  fr/en/it) ; le texte des clients ne change pas.

### 2.12 decies Tranché en bâtissant L9 (2026-12-12)

Le devis libre, biens seulement. Agrégat `ManualQuote`
(`apps/lfd-api/src/lafoliecoffee/accounting/manual-invoicing/domain/entities/manual-quote.ts`),
tables `manual_quote` et `manual_quote_counter` (migration
`20261213090000_le_devis_libre`, additive, retour arrière dans
`prisma/rollback/`).

| Route (sous `/admin/accounting/manual-quotes`) | Droit                   | Rejeu     | Fait au journal                                       |
| ---------------------------------------------- | ----------------------- | --------- | ----------------------------------------------------- |
| `GET`, `GET :quoteId`, `GET :quoteId/pdf`      | `manual_invoices:read`  | —         | —                                                     |
| `POST` (brouillon)                             | `manual_invoices:write` | intention | `manual_quote.created`                                |
| `PUT :quoteId` (brouillon seulement)           | `manual_invoices:write` | intention | `manual_quote.revised`                                |
| `POST :quoteId/send`                           | `manual_invoices:write` | intention | `manual_quote.sent`                                   |
| `POST :quoteId/notice` (envoi manuel)          | `manual_invoices:write` | intention | `manual_quote.notice_requested`                       |
| `POST :quoteId/decline` `{ reason }`           | `manual_invoices:write` | intention | `manual_quote.declined`                               |
| `POST :quoteId/invoice` → id de la facture     | `manual_invoices:write` | intention | `manual_quote.invoiced` (+ `invoice.manually_issued`) |
| `POST :quoteId/duplicate` → id du brouillon    | `manual_invoices:write` | intention | `manual_quote.created` (`duplicatedFrom`)             |

- **Le numéro** `DV-<préfixe des factures>-<année>-<rang sur six chiffres>`
  est pris **à la création du brouillon** (le préfixe se lit au canal
  `IssuerSettings`, le rang à `manual_quote_counter`, sous verrou). Une
  société sans préfixe ne crée pas de devis (`prefix_missing`, 409).
  L'année est celle du jour de Paris de la création.
- **L'acheteur** : un nouveau ponctuel est créé avec le brouillon (comme à
  l'émission d'une facture, code compris) ; le devis garde ensuite un client
  ou un ponctuel existant. « Au compte » est refusé pour un ponctuel dès le
  devis. La société d'un devis ne change pas (son numéro porte son préfixe).
- **Un brouillon passe en facture** par le même geste, sans être envoyé (décidé
  par Hugo le 2026-12-29) : `sent_at` prend l'instant du geste, aucun e-mail de
  devis ne part. Un brouillon ne se refuse pas.
- **Le moyen** n'a pas d'échéance : elle se calcule le jour de la
  facturation, au délai de l'entité (ou de la forme publique au compte).
- **La validité** : saisie, sinon `quoteValidityDays` de l'entité comptés du
  jour de création ; jamais avant aujourd'hui (à la création, à la
  modification, à l'envoi). Un devis envoyé dont la validité est passée se
  **lit** `expired` (jour de Paris de l'horloge) ; rien ne l'écrit.
  `expired` est un état final : ni facturé, ni refusé, ni son e-mail ; le geste
  de sortie est « Dupliquer ».
- **Les montants figés** : `amounts` (jsonb) est la sortie de L2 telle quelle
  — lignes du corps v3, motifs, ventilation — relue sous un schéma de
  contrôle. « Facturer ce devis » la passe à l'émission **sans rien
  recalculer** (`ManualInvoiceEmission`, partagée avec l'émission d'une
  saisie) ; l'agrégat de la facture revérifie. Devis verrouillé
  (`SELECT … FOR UPDATE`), `invoice_id` unique, refus avant le numéro de
  facture. La duplication, elle, **recalcule** (articles et taux du jour).
- **Le PDF** : un PDF ordinaire (ni Factur-X, ni PDF/A, ni pénalités), par les
  briques de la facture ; « BROUILLON » en filigrane sur un brouillon. Rangé
  par l'envoi de l'e-mail sous `manual-quotes/<société>/<numéro>-r<révision>.pdf` ;
  la route du PDF lit le rangé, sinon rend en mémoire sans rien écrire. Sur la
  planche des documents (`manual-quote.pdf`).
- **L'e-mail « Votre devis »** (`customer.quote-sent`, fr/en/it) : sans
  bouton (un devis n'est pas dans l'espace client) ; pied client « Pour
  accepter ce devis, répondez à ce message… », pied d'un ponctuel
  `accountlessFooter`. Destinataires : les contacts de facturation du client
  (à défaut son détenteur), ou l'adresse du ponctuel. En automatique, l'envoi
  du devis pose `notice_requested_at` et le fait durable
  `manual_quote.notice_requested` ; l'abonné `SendManualQuoteNotice` range le
  PDF puis demande l'e-mail. En manuel, « Envoyer l'e-mail du devis » sur le
  détail, une fois (`notice_already_requested`), refusé sans destinataire.
  Sujet d'e-mail neuf : `manual_quote`. État au détail : `sent` (suivi des
  e-mails), `no_recipient`, `pending` (demandé), `held`.
- **Les écrans** : Finance › Devis (`/finance/devis`, liste filtrée par
  état), le détail (`/finance/devis/:id`), la saisie de la facture libre en
  mode devis (`/finance/devis/nouveau`, `/finance/devis/:id/modifier`), avec
  « Valable jusqu'au ». Le refus se saisit sur le détail avec son motif.

### 2.12 Ce que la contradiction du 2026-12-11 a changé

- **Le bloc refuse aujourd'hui une facture sans bon** : `Invoice.issue`
  appelle `assertIssuedOrders` et `assertOrdersPretax` (`invoice.ts:91-94`,
  `invoice-shape.ts:52-57`). F1 ajoute une fabrique `Invoice.issueStandalone`
  sans bon : ni BT-13, ni bons de livraison ; l'adresse de livraison est
  celle saisie.
- **L'avoir d'une facture libre au virement** n'a pas de chemin :
  `creditNoteVentilationOf` refuse une facture non acquittée
  (`credit-note-request.ts`). F3 ajoute l'avoir d'une facture libre : un
  montant TTC ventilé au prorata des bases de chaque taux, remises et frais
  compris ; un avoir total reprend la pièce à l'identique.
- **Ce qui est déjà bâti** sort de F1 : la ligne sans référence
  (`itemReference` facultatif, `facturx-xml.ts`), et le type `InvoiceBuyer`
  propre à la facture (`invoice.types.ts`). Les numéros de ligne cités aux
  § 1 à § 2.6 datent du 2026-12-02 ; ceux des § 2.8 à § 2.12 ont été
  vérifiés le 2026-12-11.

### 2.7 L'écran et l'API

- Routes `POST /admin/accounting/manual-invoices` (émettre),
  `POST /admin/accounting/manual-quotes` (+ `…/:id/send`,
  `…/:id/invoice`, `…/:id/decline`). Toutes par intention
  (`@IntentKey()`, `runSealed`) : un double clic n'émet pas deux factures —
  une facture émise ne se retire pas.
- Ressource de droit neuve (`StaffResource`), accordée **à l'écran**, jamais
  par la migration.
- Back-office : un écran de saisie (fold-ng), un aperçu du PDF avant
  émission (le rendu existe déjà pour les factures), la liste des factures
  libres dans la liste des factures existante, avec un filtre « libres ».
- E-mail : « votre facture » (et « votre devis ») par la porte `Mail`, la
  pièce jointe par `pdfStored`.

## 3. Les lots

Découpage du 2026-12-11 (v5, biens seulement). Un lot à la fois, chacun
vérifié (tests ciblés, portes, typechecks) et commité avant le suivant. Les
anciens lots F0 à F6 y sont redistribués.

| Lot    | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                  | Dépend de |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| L1 ✅  | **Bâti le 2026-12-11.** **Le bloc `invoicing` émet une facture sans bon.** `Invoice.issueStandalone` (ni BT-13 ni garde des bons, § 2.12) ; le **corps v3** : groupes et sous-totaux, remise de ligne en montant (BG-27 + motif), motifs des remises et frais de document ; le contrôle `BT-131` dans `facturx-arithmetic.ts` ; fixtures v3 ; les pièces v2 se rendent toujours en v2                                                    | —         |
| L2     | **Le calcul de la facture libre**, pur, dans l'application : lignes, groupes, remises en % ou montant aux trois niveaux, livraison au prorata, frais à taux choisi ou au prorata, refus nommés (`ManualAmount`) ; il rend la demande que L1 émet ; tests de tous les arrondis                                                                                                                                                            | L1        |
| L3     | **Les tables**, migrations additives : `manual_invoice_article`, `accounting_activity` et ses comptes datés (première ligne « BTOB - ventes PF »), `manual_invoice` (pièce → activité), `one_off_buyer`, `invoice.buyer_kind`, `payer_ledger_account.siren` nullable pour un ponctuel, réglages de l'entité ; recensement des lecteurs qui joignent `company` sur `payer_company_id` (ex-F0)                                             | L2        |
| L4     | **L'émission par le staff** : handler par intention, entité choisie, acheteur client ou ponctuel (clients divers ou code à lui), virement / au compte au virement / offerte ; route ; **l'export VE3 par activité** et pour les ponctuels ; e2e                                                                                                                                                                                          | L3        |
| L5 ✅  | **Bâti le 2026-12-12.** **L'avoir d'une facture libre** : montant TTC ventilé au prorata des bases, remises et frais compris ; il porte l'activité de sa facture ; e2e                                                                                                                                                                                                                                                                   | L4        |
| L6a ✅ | **Bâti le 2026-12-12.** **Les routes de l'écran** (§ 2.12 septies) : contrats de la saisie et des vues dans `@lfd/backoffice-contracts`, activités et comptes datés (Finance), articles, réglages de l'entité, aperçu, liste et détail des factures libres, recherche d'acheteur ponctuel ; e2e                                                                                                                                          | L4        |
| L6b ✅ | **Bâti le 2026-12-12** (§ 2.12 octies). **Le back-office** : les écrans de L6a — articles et activités (Finance), saisie avec aperçu, liste, détail et avoir, réglages de l'entité. L'e-mail « votre facture » n'y est pas : il reste à faire                                                                                                                                                                                            | L6a       |
| L6c ✅ | **Bâti le 2026-12-12** (§ 2.12 nonies). **L'e-mail « votre facture » et le PDF** (décidé par Hugo le 2026-12-12) : l'adresse e-mail d'un acheteur ponctuel (facultative) ; un réglage par entité, envoi **automatique ou manuel** ; en automatique, l'e-mail part à l'émission, l'avoir aussi ; en manuel, le détail porte « Envoyer la facture », par intention ; le PDF se télécharge depuis le détail sous le droit `manual_invoices` | L6b       |
| L7     | **Le rapprochement** d'un ponctuel avec un compte client : lien historisé, alias de code, « Mes factures » muré ; e2e du mur                                                                                                                                                                                                                                                                                                             | L4        |
| L8     | **Le lien de paiement** d'une facture libre                                                                                                                                                                                                                                                                                                                                                                                              | L4, Q1    |
| L9 ✅  | **Bâti le 2026-12-12** (§ 2.12 decies). **Le devis libre** — biens seulement : brouillon, envoi, refus, facturation aux montants figés, duplication, PDF, e-mail « Votre devis » automatique ou manuel, écrans Finance › Devis                                                                                                                                                                                                           | L4        |

## 4. Hors plan, nommé

- **La facture libre au prélèvement** : faire entrer une facture sans bon
  dans un lot de prélèvement (arrêté sans bons). Chantier à part.
- **L'acompte sur devis** : déjà au § 1 de `payment/feuille-de-route.md`,
  suspendu à l'avis du cabinet.
- **L'entité choisie pour la facture du mois** : ce plan n'ouvre le choix
  que pour la facture libre.

## 5. Questions

| #   | Question                                                                                                                                                 | Qui     | Défaut du plan           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------ |
| Q1  | Code Factur-X d'une facture **à payer** par carte                                                                                                        | cabinet | `48`, sans prépaiement   |
| Q2  | ~~Factur-X ou PDF simple pour un particulier~~ — tranché le 2026-12-11 : Factur-X pour toutes les pièces                                                 | Hugo    | —                        |
| Q3  | Une facture offerte à 0 € : utile, ou un simple bon suffit ?                                                                                             | Hugo    | facture à 0 €            |
| Q4  | ~~Échéance par défaut~~ — tranché le 2026-12-02 : réglage par entité (§ 2.6 ter)                                                                         | Hugo    | —                        |
| Q5  | ~~Un acheteur ponctuel qui revient~~ — tranché le 2026-12-12 : on reprend le même acheteur (§ 2.12 septies) , son rattachement à un compte client est L7 | Hugo    | —                        |
| Q6  | ~~Une activité, une application ?~~ — tranché le 2026-12-11 : des comptes de produit dans l'application (§ 2.8)                                          | Hugo    | —                        |
| Q7  | Bloque les prestations (pas la facture libre de biens) : l'entité a-t-elle opté pour la TVA sur les débits ? Sinon, TVA en attente au VE3                | cabinet | biens seulement d'ici là |
| Q8  | Le code du compte « clients divers »                                                                                                                     | Necoh   | à recevoir               |
