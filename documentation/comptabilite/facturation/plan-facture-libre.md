# Plan — la facture libre (et son devis)

> 🧭 **Rattaché à la [carte cible](carte-cible-facturation.md)**, qui prime
> sur ce plan là où ils divergent (§ 4 de la carte).

> 📝 **Plan à valider par Hugo** (écrit le 2026-12-02). Aucune ligne n'est
> bâtie. Il touche l'argent, la TVA et une migration : il passe par `vitruve`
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
vise le B2B ; une facture à un particulier relève de l'e-reporting. Question
au cabinet comptable : faut-il quand même le Factur-X (PDF/A-3 + XML) pour un
particulier, ou un PDF simple ? Par défaut du plan : on garde le Factur-X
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

| Lot | Contenu                                                                                                                                                                                                                                                             | Dépend de            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| F0  | Recenser les lecteurs qui joignent `company` sur `invoice.payer_company_id` (le B0 du bloc le fait déjà)                                                                                                                                                            | B0                   |
| F1  | Domaine (bloc : sortes d'acheteur dans l'instantané, ligne sans référence article, moyen « carte par lien » ; application) : sortes d'acheteur, acheteur ponctuel, bloqueurs par sorte, ligne sans référence article (+ Factur-X), moyen « carte par lien » ; tests | B5                   |
| F2  | Migration additive (`buyer_kind`, `one_off_buyer`, réglages de l'entité) ; lecteurs de F0 lisent le `buyer` figé                                                                                                                                                    | F1                   |
| F3  | Émission par le staff : handler, entité choisie, virement / au compte (virement) / offerte ; route ; e2e                                                                                                                                                            | F2                   |
| F4  | Le lien : `InvoiceLinkable`, `InvoiceSettlement`, ouverture après validation ; e2e                                                                                                                                                                                  | F3, B6, cabinet (Q1) |
| F5  | Le devis libre : agrégat, migration, routes, « facturer ce devis »                                                                                                                                                                                                  | F3                   |
| F6  | Back-office : saisie, aperçu, listes, réglages, e-mails                                                                                                                                                                                                             | F3 (F4, F5 au fil)   |

## 4. Hors plan, nommé

- **La facture libre au prélèvement** : faire entrer une facture sans bon
  dans un lot de prélèvement (arrêté sans bons). Chantier à part.
- **L'acompte sur devis** : déjà au § 1 de `payment/feuille-de-route.md`,
  suspendu à l'avis du cabinet.
- **L'entité choisie pour la facture du mois** : ce plan n'ouvre le choix
  que pour la facture libre.

## 5. Questions

| #   | Question                                                                         | Qui     | Défaut du plan           |
| --- | -------------------------------------------------------------------------------- | ------- | ------------------------ |
| Q1  | Code Factur-X d'une facture **à payer** par carte                                | cabinet | `48`, sans prépaiement   |
| Q2  | Factur-X ou PDF simple pour un particulier                                       | cabinet | Factur-X                 |
| Q3  | Une facture offerte à 0 € : utile, ou un simple bon suffit ?                     | Hugo    | facture à 0 €            |
| Q4  | ~~Échéance par défaut~~ — tranché le 2026-12-02 : réglage par entité (§ 2.6 ter) | Hugo    | —                        |
| Q5  | Un acheteur ponctuel qui revient : proposer de le créer comme client ?           | Hugo    | non, saisi à chaque fois |
