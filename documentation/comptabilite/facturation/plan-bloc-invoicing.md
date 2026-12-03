# Plan — le bloc `invoicing` : la facture sort de l'application

> 🧭 **Étape 2 de la [carte cible](carte-cible-facturation.md)**, qui prime
> sur ce plan là où ils divergeraient. L'étape 1
> ([`plan-legal-entities.md`](plan-legal-entities.md)) est bâtie sur
> `feat/invoicing` : ce plan s'appuie sur elle telle qu'elle est.

> 📝 **v3.3, questions tranchées par Hugo le 2026-12-03 ; la conversion des pièces v1 (Q3) remplace le lecteur permanent** (réécrit le 2026-12-03 d'une seule
> pièce, d'accord avec la carte et l'étape 1 ; les versions du 2026-12-02
> sont dans git). Contredit **deux fois** par `vitruve` le 2026-12-03 :
> trois bloquants et sept sérieux, puis un bloquant et quatre sérieux, tous
> levés dans le corps (§ 13 dit où). Rien n'est bâti. Tout se bâtit sur
> `feat/invoicing`. **Un écart à la consigne « pas de bouts d'update en
> production »** est proposé, et seulement un : un premier déploiement sans
> effet visible, qui prépare le second (§ 10, Q1).

# Partie 1 — En simple

Aujourd'hui, la facture appartient à l'application La Folie Coffee
(`src/lafoliecoffee/accounting/`), et elle sait ce qu'est une commande.
Demain, d'autres applications vendront — les événements, les restaurants.
La loi impose **une seule suite de numéros sans trou par société
émettrice**, quelle que soit l'application qui vend : une facture par
application est exclue, et une facture qui passerait par La Folie Coffee
aussi (la matrice des blocs l'interdit).

La réponse est celle de `mail` et de `payment` : un **bloc sans métier
propre**, qui émet des factures pour qui le lui demande.

```mermaid
flowchart LR
  LFC["La Folie Coffee<br/>facture du mois, facture carte,<br/>avoir de remboursement, devis de période"] -->|demande une facture| INV
  EV["demain : événements,<br/>autres applications"] -->|demande une facture| INV
  INV["invoicing<br/>préfixe et compteur, facture, avoir,<br/>PDF, Factur-X, règlement déclaré"]
  INV -->|lit la société| LE["legal-entities<br/>(étape 1)"]
  INV -->|sujet « invoice »| PAY["payment"]
  INV -.->|faits invoice.*| LFC
```

- **Une application ne fabrique plus une facture, elle en demande une.**
  Elle donne la société choisie, l'acheteur figé, les lignes déjà chiffrées,
  les pièces à citer (commandes, bons de livraison), les notes à imprimer,
  le moyen de paiement. Elle reçoit la facture numérotée.
- **Le bloc lit lui-même la société** (nom, SIREN, adresse) dans
  `legal-entities`, et ses propres réglages (préfixe, mentions, échéance au
  virement) dans sa table `invoice_issuer`.
- **Ce qui reste à l'application** : **quoi** facturer et **quand**, ce que
  ses mots veulent dire (« remplacement d'article »), qui prévenir par
  e-mail, et **qui a le droit de voir quelle facture**.
- **Rien ne change pour un client** : mêmes numéros, mêmes PDF, mêmes
  e-mails, mêmes adresses d'API. Ça se **prouve** : un outil émet un jeu de
  factures représentatif sur le code d'avant et sur la branche, et compare
  les PDF octet pour octet.

**Deux points délicats.**

1. **Le corps de la facture** nomme aujourd'hui des choses de La Folie
   Coffee. Il devient générique (« v2 »). Les quelques factures déjà émises
   sont **converties une fois** dans la nouvelle forme (Hugo, 2026-12-03) :
   la facture légale est le PDF archivé, il ne bouge pas, et chaque
   conversion est refusée si le PDF refait depuis la copie convertie
   n'est pas identique, octet pour octet, à celui archivé. L'ancienne forme
   ne vit que le temps de la bascule.
2. **Le déploiement.** Pendant une minute, l'ancienne version de l'API
   répond encore. Si elle tombait sur une facture v2, elle ne saurait pas la
   lire : l'e-mail « Votre facture » ne partirait jamais. La parade est
   simple : **d'abord** une version qui sait lire la v2 mais n'en écrit
   aucune (les lots B1 à B4a, sans effet visible) ; **ensuite** le reste. C'est le seul écart à « une étape,
   un déploiement », et il te revient (Q1).

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-03, sur `feat/invoicing` après E6)

**Le code.** `src/lafoliecoffee/accounting/` compte 1 055 fichiers hors
tests ; il mêle la facture, sa **constitution** à partir des bons, et le
**prélèvement**. `invoice.js` ou `invoice.types.js` y sont importés par 68
fichiers hors tests (compte de `vitruve`) ; hors de lui, par un seul
(`orders/infrastructure/prisma-shortfall-refund-subject.ts`).
`orders/supplement/` est importé par au moins six fichiers de la
facturation (`invoice-lines`, `invoice-substitution-mentions`,
`invoice-discount-allowances`, `invoice-issuance-blockers`,
`frozen-invoice-order.mapper`, `prisma-invoice-dossier.reader`).

**L'émission.** `InvoiceIssuer.issue({ legalEntityId, issuedOn, draft })`
(`invoicing/invoice/application/invoice-issuer.ts`) prend le numéro, appelle
`draft(number)` qui construit l'agrégat, l'écrit, et pose le fait durable,
dans une unité de travail. **Quatre** appelants :
`issue-monthly-invoices.handler.ts`, `issue-card-invoice.handler.ts`,
`services/refund-reconciler.ts` (l'avoir, dont la ventilation est
`refundCreditNote(vat, prior, amount)`, pure, sur la TVA de la facture et
des avoirs antérieurs), `services/period-quote-invoicing.ts`.

**Le vendeur.** L'application le compose depuis le canal de l'étape 1 :
`invoiceSellerFactsOf` (`domain/services/entity-composition.ts`) assemble
`PrintableIdentity` et l'agrégat `InvoiceIssuerSettings` ;
`issuableParties` (`domain/entities/invoice-parties.ts:49`), appelé par
l'agrégat, juge le vendeur, l'acheteur **et** les quatre gardes de bons.
Les lectures de `legal-entities` passent par `PrismaService`, pas par la
transaction ambiante : elles lisent l'état validé, sans verrou.

**Le logo.** Une seule clé par société,
`legal-entities/<id>/logo` (`src/legal-entities/entity/application/legal-entity-support.ts:29`),
écrasée à chaque dépôt ; le rendu la lit au moment de rendre
(`invoice-document-renderer.ts:100`).

**Le préfixe** est dans `invoice_issuer` depuis E2
(`prisma/schema/public/accounting.prisma:86`), sans clé étrangère.
La numérotation y prend `FOR SHARE` (`prisma-invoice-numbering.ts:98`) et
refuse d'être appelée hors transaction (`:71`). Ses trois gestes sont servis
par `http/admin-legal-entities.controller.ts`, qui sert aussi la liste, la
fiche (`GET :id`, vue composite de la société et de ses réglages) et la
déclaration d'une société.

**Le corps figé** (`InvoiceState`, `invoice.types.ts:205`) parle de
commandes : `orders: InvoiceOrderReference[]` (avec `freeDelivery`,
`deliveryNoteNumbers`, `externalOrderNumber`, `pretaxCents`, et les champs
de garde `unsettled`, `notPointed`, `adjustmentPendingSince`) ; chaque
ligne porte `sku`, `priceDiscount`, `substitution`. Les pièces citées vivent
dans `invoice_order` (`invoice.prisma:123`). Une seule version, relue
strictement (`invoice.mapper.ts:114`). La livraison offerte sans libellé
propre est imprimée avec `INVOICE_FREE_DELIVERY_LABEL`, en français
seulement (`facturx-mentions.ts:164`).

**Le rendu et les faits.** Un 380 publie `invoice.issued`. L'abonné
`SendInvoiceNotice` (`accounting.send-invoice-notice`,
`send-invoice-notice.handler.ts:52-69`) acquitte la livraison tout de
suite, et programme pour l'après-validation : rendre le PDF, puis envoyer
l'e-mail ; toute erreur y est journalisée et avalée (`sendLogged`), **rien
ne relance**. Un échec de rendu envoie l'e-mail sans pièce ; un échec de
**lecture** de la pièce (`invoices.byId`, hors du `try` de
`invoice-document-renderer.ts:75`) n'envoie rien. `RenderCreditNoteDocument`
(381) a la même forme (`:39-55`). `TransmitPublicInvoice` (Chorus) relit
dans `handle`, et serait relancé.

**Les tables et leurs déclencheurs** (catalogue de la base de test, relu
le 2026-12-03) :

| Table                         | Déclencheurs                                                                 |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `invoice`                     | `invoice_immutable`, `invoice_prefix_of_entity`, `invoice_rank_from_counter` |
| `invoice_number_counter`      | `…_has_invoice` (différé), `…_starts_at_one`, `…_monotonic`                  |
| `invoice_issuer`              | `invoice_issuer_prefix_frozen`                                               |
| `invoice_order`               | `invoice_order_immutable`                                                    |
| `invoice_payment_declaration` | `…_append_only`                                                              |
| `invoice_document_download`   | `…_append_only`                                                              |

**Les dix clés étrangères qui visent `invoice`** (même relevé), toutes
`ON DELETE RESTRICT ON UPDATE CASCADE` : trois **internes** au futur bloc
(`invoice.corrects_invoice_id`, `invoice_payment_declaration.invoice_id`,
`invoice_document_download.invoice_id`) et **sept** depuis l'application
(`invoice_order.(invoice_id, invoice_type)`, `invoice_monthly_outcome`,
`card_invoice_outcome`, `refund_credit.credit_note_id`,
`invoice_chorus_deposit`, `period_quote`, `collection_batch_line_invoice`).
Aucune ne vise plus `legal_entities`.

**Les lecteurs des tables du futur bloc** (`invoice`,
`invoice_number_counter`, `invoice_issuer`, `invoice_payment_declaration`,
`invoice_document_download`), relevés par trois recherches — appels de
modèle Prisma, relations suivies (`invoice: { … }`), SQL écrit : **29
fichiers**, deux semis et 27 dans `accounting/infrastructure/`. Classés par
leur nom et leur requête ; chaque fichier est rouvert en tête de B5.

| Sort                                                  | Fichiers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **déménagent** (10)                                   | `invoice.mapper`, `prisma-invoice.repository`, `prisma-invoice.reader`, `prisma-invoice-numbering`, `prisma-invoice-issuer-settings.repository`, `prisma-invoice-download-log`, `prisma-invoice-downloads.reader`, `prisma-invoice-payment-declarations`, `prisma-issued-credit-notes.reader`, `prisma-invoice-recap.reader`                                                                                                                                                                                                    |
| **se coupent, la jointure reste à l'application** (2) | `prisma-order-invoices.reader`, `prisma-company-invoices.reader` (§ 4)                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **se coupe** (1)                                      | `entity-settings-rows` : `invoice_issuer` au bloc, `entity_collection_settings` reste                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **basculent sur une lecture nommée** (14)             | `chorus-deposit-rows`, `prisma-chorus-deposit.repository`, `prisma-chorus-invoices.reader`, `cycle-order-membership`, `prisma-bank-transfer-trace.reader` (et `transfer-trace.sql.ts`), `prisma-collection-batch.reader`, `prisma-collection-batch.repository`, `prisma-collection-candidates.reader`, `prisma-company-period-quotes.reader`, `prisma-monthly-invoices.reader`, `prisma-order-engagement.reader`, `prisma-procedure-orders.reader`, `prisma-transfer-invoices.reader`, `prisma-unpaid-transfer-invoices.reader` |
| **semis** (2)                                         | `invoice-entity.seed`, `invoices.seed` : par le canal                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

`invoice_order` est lue, en Prisma ou en SQL, par une vingtaine de fichiers
de l'application ; elle **reste** à l'application et ces lecteurs ne
bougent pas. `reporting/`, `payments/` et `orders/` ne lisent aucune table
du futur bloc (le seul `"invoice"` d'`orders/` est une valeur d'énuméré,
`revision-money-note.ts`).

**Les consommateurs des ports qui déménagent** : en plus des adaptateurs,
**21 fichiers** de l'application (hors adaptateurs, ports, modules et
tests) injectent `InvoiceReader` (11), `CompanyInvoicesReader` (4),
`OrderInvoicesReader` (3), `InvoiceRecapReader` (2), `InvoiceRepository`
(2) ou `IssuedCreditNotesReader` (1, `reporting/…/get-sales-export.handler.ts`).
Ils changent de port en B5 ; chacun est rouvert en tête de B5 et rangé
derrière une lecture du § 4.

**Le sujet de paiement** `"invoice"` (`invoice.types.ts:243`) sert aux
virements reçus : l'application l'écrit (`bank-transfer-recording.ts`) et
relit le règlement par `PaymentInvoiceTransferSettlementReader`.

**Les spécimens** (`accounting/application/document-specimens/`)
construisent l'agrégat en mémoire, et ne couvrent ni le remplacement, ni la
livraison offerte, ni la remise de prix.

**La preuve d'octets existe.** Le 2026-12-03, une facture émise par le vrai
chemin (`issued-invoices.e2e-spec.ts`, cas « PDF/A-3 »), l'une sur
`6c086eb9`, l'autre sur `71ef0279`, a rendu le **même PDF octet pour
octet** — XMP, Factur-X et dates compris (horloge fixe des e2e,
identifiants de pièce différents) : rien dans le PDF ne dépend d'autre
chose que du corps et de l'horloge.

## 2. La frontière

### 2.1 Ce que le bloc possède

```
src/invoicing/
├── issuer/       invoice_issuer : préfixe et son gel, mentions, échéance
│                 au virement — l'agrégat InvoiceIssuerSettings, ses gestes
├── numbering/    le compteur, la prise de numéro sous FOR SHARE
├── invoice/      l'agrégat Invoice (380 / 381), l'émission, l'avoir et sa
│   │             ventilation, les pièces citées, le règlement déclaré,
│   │             les téléchargements
│   └── legacy-v1/  le lecteur du corps v1, figé, qui ne grandit plus
├── documents/    PDF, Factur-X (XML, XMP, PDF/A-3), polices, stockage, rendu
└── channels/
    ├── requests/ ce que les autres blocs appellent (§ 3)
    ├── readings/ ce que le bloc sait répondre (§ 4)
    └── facts/    ce qu'il publie (§ 4)
```

**Tables dont il devient propriétaire** — elles restent dans `public`
(carte, § 5) : `invoice`, `invoice_number_counter`, `invoice_issuer`,
`invoice_payment_declaration`, `invoice_document_download`, et la nouvelle
`invoice_reference` (§ 5.1).

**Il lit** : `legal-entities` (`PrintableIdentity`, `EntityLogo`), `payment`
(le règlement du sujet `"invoice"`), `staff` (l'autorisation de ses
routes), `platform`. Il n'importe aucun bloc métier, et n'envoie aucun
e-mail (la carte est corrigée en ce sens : elle lui prêtait `mail`).

**Ses routes**, aux **mêmes adresses** (un contrat servi ne bouge pas) :

- `PUT admin/accounting/legal-entities/:id/{invoice-prefix,invoice-payment-terms,transfer-due-days}`
  — un contrôleur du bloc sous le même préfixe ; Nest route par chemin
  complet, deux contrôleurs se partagent un préfixe sans conflit.
- Le PDF d'une pièce **pour le staff** (`admin/accounting/invoices/:id/pdf`),
  son détail, la déclaration de règlement, le journal des téléchargements.

**Restent à l'application** : `GET`, `GET :id` et `POST` de
`admin/accounting/legal-entities`. La fiche composite lit les réglages de
l'émetteur par la lecture nommée `IssuerSettings` et les codes de refus
par `IssuanceReadiness` (§ 4).

### 2.2 Ce qui reste à La Folie Coffee

- **La constitution** : dossier, clôtures, facture du mois et son
  automatisme, facture carte, avoir de remboursement, devis de période,
  Chorus. Chacun compose une demande, et **une seule** classe la porte au
  canal (§ 3.3).
- **Les gardes de bons** (livré, soldé, pointé, rattrapage en attente).
- **`invoice_order`** et les issues : les liens entre une pièce et ce qui
  l'a produite, sous les sept clés étrangères du § 7.
- **L'e-mail « Votre facture »**, ses destinataires, et son abonné
  `accounting.send-invoice-notice`.
- **Le mur de « Mes factures »** (§ 4).
- **Le prélèvement**, en entier (étape 4 de la carte).

## 3. Le canal des demandes

```ts
/** Ce que les applications appellent. Dans LEUR unité de travail (§ 6). */
abstract class Invoices {
  abstract issue(request: InvoiceRequest): Promise<IssuedInvoice>;
  abstract credit(request: CreditNoteRequest): Promise<IssuedInvoice>;
}
```

### 3.1 La demande

`InvoiceRequest` ne connaît **ni commande, ni vendeur** :

| Champ                                                                             | Ce que c'est                                                                                                            |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `legalEntityId`                                                                   | la société choisie ; le bloc lit son identité et son `invoice_issuer`                                                   |
| `issuedOn`                                                                        | le jour ; son année choisit la séquence, jamais avant la dernière émise                                                 |
| `buyer`                                                                           | l'acheteur figé, sa sorte (`company`, `business`, `person`) et un `payerRef` opaque                                     |
| `lines`                                                                           | libellé, référence article facultative, unité, quantité, PU, taux, HT, remise de ligne générique, note de ligne, groupe |
| `references`                                                                      | les pièces citées (§ 5.1)                                                                                               |
| `notes`                                                                           | les notes de document (BT-22) composées par l'application                                                               |
| `paymentMeans`, `dueOn`, `prepayment`, `budgetCommitment`, `deliveryAddressLines` | comme aujourd'hui                                                                                                       |

**Le vendeur figé** (`seller`) est composé **par le bloc** dans la
transaction : `PrintableIdentity` (état validé, sans verrou — comme
aujourd'hui, où l'application le lit avant d'émettre) et `invoice_issuer`
(sous le `FOR SHARE` de la numérotation). **Le logo** reste lu au rendu,
comme aujourd'hui : sa clé est unique par société et écrasée à chaque
dépôt, la figer ne figerait pas l'image. Figer le logo d'une pièce
demanderait une clé versionnée par dépôt dans `legal-entities` ; ce n'est
pas dans ce plan (§ 11).

**Ce que le bloc refuse** — les invariants de toute facture : société en
service et complète, préfixe posé, acheteur complet pour sa sorte, séquence
datée, lignes bien formées, totaux qui se recomposent, « les HT des
références font la base » quand ils sont fournis, moyen cohérent avec le
prépaiement. Il refuse par **codes** (`seller_incomplete:vat_number`…),
tous ensemble, dans une `InvoiceRequestRefusedError` (409) qui les porte.
Les **phrases** (`invoice-issuance-blockers.ts`, qui renvoient aux écrans)
restent à l'application, qui traduit.

### 3.2 L'avoir

`CreditNoteRequest` : la pièce corrigée, le jour, le **montant TTC à
créditer**, les positions des références citées à recopier, et la raison.
Il reproduit `Invoice.creditNote` (`invoice.ts:177-215`) et le
rapprochement (`refund-reconciler.ts`) trait pour trait :

- **le vendeur et l'acheteur sont ceux de la pièce corrigée**, recopiés,
  jamais recomposés : une société renommée depuis ne change pas l'avoir de
  sa facture ;
- **la livraison offerte est retirée** des références recopiées, comme
  `creditedOrdersOf` (`invoice.ts:207`) ;
- **la ventilation est au bloc** : `refundCreditNote(vat, prior, amount)`
  déménage avec lui. Les avoirs antérieurs sont relus **dans la
  transaction de l'appelant** (le dépôt du bloc vise le client ambiant) :
  un second avoir émis dans la même unité de travail voit le premier,
  comme le `notes.push` d'aujourd'hui (`:84`) ;
- **le débordement est un code, pas une panne** : quand le montant dépasse
  ce qui reste à créditer, ou que la facture n'est pas prépayée, le bloc
  refuse avec `credit_exceeds_remaining` ou `credit_not_prepaid`, **en
  TypeScript, avant toute écriture et avant de prendre un numéro** — un
  refus venu d'un déclencheur avorterait la transaction de l'appelant. `OrderInvoiceRequests` intercepte ces deux codes et rend
  le signal d'aujourd'hui (`exceeds_invoice`, `account_invoice`) ; la
  boucle continue, comme aux lignes 76-81.

L'application recopie ses `invoice_order` dans la même unité de travail.

### 3.3 Une seule porte côté application : les gardes restent structurelles

Les gardes de bons sont aujourd'hui **dans l'agrégat** ; elles se jugent
sur des drapeaux **facultatifs** (`unsettled?`, `notPointed?`,
`adjustmentPendingSince?`, `invoice.types.ts:91-95`), où l'absence vaut
« passe ». Les déplacer chez chaque émetteur les ferait descendre d'un
cran. Elles deviennent au contraire **plus** structurelles qu'aujourd'hui :

- `OrderInvoiceRequests` (application, `accounting/application/`) est la
  **seule** classe qui injecte `Invoices`. Un test d'architecture à créer
  (« la porte unique des demandes ») parcourt les fournisseurs des modules
  et échoue si une autre classe en dépend.
- Ses demandes de **facture** prennent des `GuardedOrderReferences`, un
  type à constructeur privé que seul `guardOrders` fabrique. **Chaque
  émetteur garde exactement les gardes qu'il juge aujourd'hui** — aucune de
  plus, aucune de moins. Il y a deux chemins, relus le 2026-12-03 :

  | Chemin                                                           | Où les faits se composent aujourd'hui                                                                                                                                                                                                                                                              | Ce qui devient obligatoire                                                                                                                                                                                                                             |
  | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | **les bons au compte** : facture du mois **et** devis de période | `draftOf` (`monthly-invoice-issuance.ts:89-105`), que le devis appelle aussi (`period-quote-invoicing.ts:102`) : `receivedOn` du contexte d'émission, `unsettled` du `settlement` du mapper (`invoiceable-order.mapper.ts:67`), `notPointed` et `adjustmentPendingSince` du bon quand il les porte | `receivedOn`, `unsettled: boolean`, `notPointed: boolean`, `adjustmentPendingSince: Date \| null` sur le bon facturable ; ce qui est absent aujourd'hui s'écrit `false` / `null` par son producteur (le groupe sous verrou, le planificateur du devis) |
  | **la facture carte**                                             | `card-invoice-support.ts:143`, `receivedOn` seul                                                                                                                                                                                                                                                   | `receivedOn` seul                                                                                                                                                                                                                                      |

  `guardOrders` s'applique dans `draftOf` pour le premier chemin et dans
  `card-invoice-support.ts` pour le second. Rendre obligatoire un champ
  aujourd'hui facultatif, en écrivant `false` ou `null` là où il est
  absent, garde le comportement à l'identique ; un producteur qui oublie
  ne compile plus. Le type garantit la **présence** du champ, pas sa
  lecture : le mapper écrit `false` sans avoir lu le pointage, et la facture
  du mois compte, comme aujourd'hui, sur le groupe relu sous verrou pour le
  corriger. `invoice-group-under-lock.ts:104-122`, qui retire puis repose le
  drapeau, écrit désormais `notPointed: false` et
  `adjustmentPendingSince: null` explicitement. Étendre les gardes du compte à la carte serait un
  comportement neuf, hors de ce plan.

- Ses demandes d'**avoir** ne passent **pas** par les gardes : l'avoir
  d'aujourd'hui ne les a jamais jugées (`Invoice.creditNote` n'appelle pas
  `issuableParties`). Un remboursement sur un bon non pointé reste
  possible, comme aujourd'hui.

### 3.4 Les réglages de l'émetteur

Gestes du bloc sur sa table, par ses routes (§ 2.1) : `setPrefix` (refusé
une fois gelé, par le déclencheur comme aujourd'hui), `setPaymentTerms`,
`setTransferDueDays`. Personne d'autre ne les appelle.

### 3.5 Ce que le déménagement a tranché (2026-12-03, au bâti de B6)

Quatre décisions que les paragraphes précédents ne prenaient pas :

1. **Le canal porte une troisième demande, `openIssuer(legalEntityId)`**,
   dans l'unité de travail de l'appelant. La déclaration d'une société
   (`declare-legal-entity.handler.ts`, application) ouvre la ligne
   `invoice_issuer` dans la même transaction, comme aujourd'hui ; ce n'est
   pas un réglage (§ 3.4) mais la naissance de la ligne, et le bloc reste
   seul à l'écrire.
2. **Les refus restent dits tous ensemble.** L'application juge ses gardes
   de bons ; si l'une échoue, elle lit `IssuanceReadiness` (les codes du
   vendeur et de l'acheteur, sans écrire) et réunit les deux listes dans la
   même `InvoiceIssuanceBlockedError` qu'aujourd'hui, dans le même ordre.
   Si les gardes passent, un refus du bloc (`InvoiceRequestRefusedError`)
   est traduit de même. Le staff lit les mêmes phrases.
3. **Le corps ne connaît pas la commande.** L'agrégat `Invoice` du bloc
   cite des références (§ 5.1), sans `orderId` ; il ne reçoit plus
   `GuardedOrderReferences`, qui reste à l'application (la porte le
   déroule en `references`). L'application recopie ses `invoice_order`
   par rang, dans la même unité de travail (§ 3.2). L'arête
   `invoice.ts → order-*-blocker` est coupée.
4. **Le bloc possède ses types de parties.** `InvoiceSeller` et
   `InvoiceBuyer` sont publiés par le canal ; le relevé de l'application
   (`billing-statement.ts`) les réutilise ou garde les siens, au choix du
   bâti, mais le bloc n'importe rien de l'application.
   `InvoiceLineSubstitution`, propre à la v1, est copié figé dans
   `legacy-v1/`.

## 4. Ce que le bloc sait répondre, et ce qu'il publie

**Lectures nommées**, chacune avec la requête qu'aurait écrite l'appelant,
déduites des 14 fichiers qui basculent et des 2 coupés :

| Lecture                  | Qui la lit                                                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `InvoiceById`            | le corps v2 entier d'une pièce : le détail client (`get-my-company-invoice`), la fiche client du staff (`list-company-invoices`), l'e-mail et son renvoi (`invoice-notice-sender`, `resend-invoice-notice`), l'archive (`export-my-company-invoices-archive`) |
| `InvoiceHeaders`         | par lot d'ids : numéro, type, société, jours, totaux, payeur, prépayé, pièce corrigée — Chorus, lots, devis de période, facture du mois, engagement, procédure, cycle                                                                                         |
| `PayerInvoices`          | « Mes factures » et la fiche client : `payerRef` **∪** des ids fournis (ci-dessous)                                                                                                                                                                           |
| `InvoiceDocument`        | le PDF stocké d'une pièce (le contrôle d'accès est à l'appelant)                                                                                                                                                                                              |
| `UnpaidTransferInvoices` | le rapprochement des virements (lit les déclarations de règlement, au bloc)                                                                                                                                                                                   |
| `InvoiceRecap`           | le récap du mois                                                                                                                                                                                                                                              |
| `IssuedCreditNotes`      | l'export des ventes (`reporting/`), qui change de port                                                                                                                                                                                                        |
| `IssuerSettings`         | la fiche de la société                                                                                                                                                                                                                                        |
| `IssuanceReadiness`      | les codes de refus d'une société, sans émettre                                                                                                                                                                                                                |
| `InvoiceForTransmission` | Chorus : le corps v2 et le document                                                                                                                                                                                                                           |

**Une jointure entre une table du bloc et une table de l'application se
coupe en deux** : l'application lit ses tables (`invoice_order`,
`order_collection`, `invoice_chorus_deposit`…), en tire des ids, et
demande `InvoiceHeaders` par lot. C'est le sort de
`prisma-bank-transfer-trace.reader` et de
`prisma-unpaid-transfer-invoices.reader`.

**Le mur de « Mes factures »** reste celui d'aujourd'hui
(`prisma-company-invoices.reader.ts:9-54`) : une société voit une pièce
dont elle est le payeur, **ou** dont un bon est passé par elle (un
sous-compte). L'application garde une fonction, `visibleInvoiceIds(company)`,
qui lit sa jointure `invoice_order` × `orders` ; la liste se demande à
`PayerInvoices({ payerRef, alsoIds })`, et le détail comme le PDF ne sont
servis qu'après la **même** fonction (`oneVisibleTo` aujourd'hui).

**Faits**, par la boîte d'envoi, dans la transaction de l'émission. Les
**valeurs** ne changent pas — ce sont des valeurs écrites (CLAUDE.md § 8) :
`invoice.issued`, `invoice.credit_note_issued`, `invoice.document_rendered`,
`invoice.document_render_failed`, et ceux de la déclaration de règlement.
Les **noms d'abonnés** non plus : une livraison en attente au déploiement
doit retrouver son abonné.

**Le rendu** : l'abonné `accounting.send-invoice-notice` reste à
l'application et appelle `InvoiceDocuments.ensureRendered(invoiceId)`
(idempotent) **avant** d'envoyer l'e-mail — le même ordre qu'aujourd'hui.
Le rendu des avoirs déménage au bloc avec son nom d'abonné.

## 5. Le corps v2

### 5.1 Les pièces citées : `invoice_reference`

Table du bloc, **une ligne par pièce citée**, à l'image d'`invoice_order` :
`invoice_id`, `position`, `reference`, `buyer_reference`, `received_on`,
`pretax_cents`, `despatch_advice_numbers text[]`, `free_delivery jsonb`
(`{waivedCents, waivedTtcCents, label?}`). Pas de colonne de sorte : la
référence d'une commande porte ses BL en tableau, comme aujourd'hui (BT-13
et BT-16 se rendent de la même ligne). Un déclencheur la fige.

- La page de correspondance et les mentions Factur-X des BL se rendent
  depuis elle : des **pièces citées** au sens d'EN 16931.
- **La livraison offerte est une donnée du bloc** (une remise de frais
  affichée), imprimée en français, avec le libellé par défaut quand `label`
  manque — comme aujourd'hui.
- `invoice_order` **reste**, inchangée : le lien métier de l'application.

### 5.2 Les lignes

- **La remise de prix** : une remise de ligne EN 16931 (BT-148, BT-147),
  sous des noms génériques (`grossUnitPriceMillicents`, `allowanceReasons`).
- **Le remplacement d'article** : l'application passe les **deux** textes
  que le rendu imprime aujourd'hui — la mention sous la dernière ligne d'un
  groupe (`printedGroupMention`, avec `group`) et la note BT-127 (`note`).
  Le plafond se calcule dans l'application par la même arithmétique
  (`@lfd/money`) ; l'égalité avec la ventilation est un test de B4b.
- **`sku`** devient `itemReference`, facultatif.

### 5.3 La conversion des pièces v1 (décidée par Hugo le 2026-12-03)

**La facture légale est le document envoyé et archivé** — le PDF/A-3
Factur-X, rangé sous `document_key`, d'empreinte `document_sha256`. Les
colonnes de corps d'`invoice` sont la copie interne qui sert à le rendre.
Les pièces v1 sont donc **converties une fois** en v2, et le lecteur v1 ne
vit que pendant la bascule, au lieu d'un lecteur permanent.

**Pourquoi c'est faisable.** Le rendu est déterministe : sa seule date est
celle de l'émission (`CreationDate` tirée d'`issuedOn`,
`facturx-pdf-document.ts:81`), et deux rendus du même corps donnent les
mêmes octets (constaté le 2026-12-03, § 1). Il lit en revanche le logo
**courant**, et ses octets dépendent des outils (ci-dessous) : la preuve a
donc deux niveaux.

**Le traducteur v1 → v2** (`invoice/legacy-v1/`, B4a) garde une copie
figée de ce qu'il traduit avec des textes : la formulation du remplacement
(sans lien avec `orders/supplement/`) et `INVOICE_FREE_DELIVERY_LABEL`.
Il sert au rendu pendant la bascule, puis à la conversion, puis il est
supprimé (B8).

**Ce qui fige le rendu jusqu'à la conversion.** Les octets dépendent aussi
des outils : `pdfkit` (déclaré `^0.20.2`, `apps/lfd-api/package.json:79`)
et `fontkit` derrière lui, les polices de `fonts/`, et le zlib de Node
(22, `.nvmrc` et `engines`) qui compresse les flux. B4a **épingle `pdfkit`
exact**, et un test de B4a garde l'empreinte des polices ; Node reste en 22
jusqu'à B8. Mais la preuve ne repose pas sur ces seuls verrous (ci-dessous).

**La preuve, à deux niveaux**, calculée par l'outil pour chaque pièce :

1. **l'empreinte** — le rendu du corps converti a exactement l'empreinte
   `document_sha256` du document archivé. C'est la preuve attendue ;
2. **le contenu**, quand l'empreinte diffère — l'outil décompresse les deux
   PDF et compare, flux par flux : les flux de contenu de chaque page, le
   XML Factur-X joint et le XMP. Ils doivent être **identiques** ; seules peuvent différer la
   compression des flux (une autre version de zlib) et les **données
   d'une image de même dimensions et de même mode** (le logo remplacé par
   un autre de mêmes proportions, avec ou sans transparence comme
   l'ancien). Le seul `doc.image` du rendu d'une facture est le logo
   (`invoice-pdf-header.ts:106`), et le XMP ne porte aucune date
   (`facturx-pdf-document.ts:122`) : la tolérance n'ouvre rien d'autre.
   Toute autre différence — un caractère, un montant, une ligne de XML, la
   place d'un bloc — est un échec.

   **Un logo de proportions différentes, ajouté ou retiré** depuis
   l'émission déplace le texte (`fit`, et le vendeur s'écrit sous le logo,
   `invoice-pdf-header.ts:101-106`) : la pièce tombe en « non prouvée —
   logo changé », que l'outil nomme ainsi en comparant l'image archivée à
   la courante. **Le geste de sortie est écrit d'avance** : l'ancien
   fichier n'existe plus au stockage (clé unique, écrasée), l'outil
   **extrait** donc l'image du PDF archivé et la **ré-encode** en PNG, aux
   mêmes dimensions et dans le même mode ; on la dépose sur la fiche de la
   société, on relance, puis on remet le nouveau logo. Le ré-encodage change
   les octets de l'image, pas sa place : la tolérance l'absorbe. Pendant ce
   temps, tout document rendu (facture carte, mandat) prend l'ancien logo
   pour toujours (`keepOnce`) — un effet seulement visuel ; le geste se fait
   donc hors des heures d'émission du § 10, et le plus court possible.

**Ce que fait l'outil** `pnpm tool invoicing:convert-v1`, pour chaque
pièce `body_version = 1`, dans l'ordre :

- **avec document** : traduit, rend en mémoire, prouve (empreinte, sinon
  contenu) ; prouvée, la pièce est convertie ;
- **sans document** (rendu jamais réussi, aucun PDF envoyé) : convertie
  **sans preuve d'archive**, et nommée comme telle dans le rapport. Sa
  seule garantie est celle des tests de traduction (B2, B4a) : il n'existe
  aucun original à comparer, et le premier rendu se fera sur la v2 ;
- **non prouvée** : rien n'est écrit pour elle. L'outil **ne convertit
  aucune pièce** tant qu'une seule échoue, et rend pour chacune la
  première différence. On décide alors avec Hugo, pièce par pièce, et **B8
  attend** que la dernière soit résolue : il n'y a pas d'exception au
  `CHECK`.

Chaque conversion écrit une ligne au **journal de conversion**
(`invoice_body_conversion` : pièce, niveau de preuve — `sha`, `contenu` ou
`sans_document` —, empreintes comparées, flux d'image différents, instant)
dans la même transaction : ce qui a été fait à une pièce émise reste
lisible. Elle porte une clé étrangère vers `invoice`, **interne au bloc** (huitième
clé vers `invoice`, sans traversée, comptée par la porte étendue en B1). La table est créée par la migration du second déploiement, avec
l'exception ; son propriétaire est `invoicing`, déclaré dans
`prisma-model-ownership`. Elle ne garde **aucun auteur** (qui a ordonné la
conversion se lit dans le commit et l'ordre de Hugo) : aucune donnée
personnelle, la porte `rgpd-staff` n'est pas concernée.

**Son lancement** : `pnpm tool invoicing:convert-v1` ouvre un contexte Nest
dédié (`NestFactory.createApplicationContext`) sur les modules du bloc —
Prisma, rendu, polices, stockage —, sans serveur HTTP, comme les semis
rejouent les vrais handlers ; il pose `SET LOCAL` dans sa propre
transaction, une par pièce.

Deux modes : `--dry-run` (aucune écriture : c'est la relecture de Q2) et
`--apply`. **Les deux ne se lancent en production que sur ordre de Hugo.**
Le corpus est petit et récent : premières factures le 2026-12-01, toutes
après les BL (Hugo, 2026-12-03). Les variantes à surveiller sont les champs
facultatifs (`free_delivery`, `external_order_number`, remise, remplacement).

**L'exception à l'immuabilité, unique et datée.** `invoice_immutable`
(`20261008190000_la_facture_emise/migration.sql`) ne liste pas ce qu'elle
protège : elle compare la ligne entière moins la pose du document
(`to_jsonb(NEW) - 'document_key' - 'document_sha256'`), si bien que toute
colonne future est gelée d'office. L'exception garde cette forme. Une
migration du second déploiement remplace la fonction (`CREATE OR REPLACE
FUNCTION` dans une migration neuve) par une version qui, **avant** ses
tests actuels, admet un seul geste :

- la transaction a posé `SET LOCAL lfd.invoice_body_conversion =
'v1-to-v2'` ;
- `OLD.body_version = 1 AND NEW.body_version = 2` ;
- `(to_jsonb(NEW) - <colonnes de corps v2> - 'body_version') IS NOT
DISTINCT FROM (to_jsonb(OLD) - <les mêmes>)` : tout le reste, document
  compris, est identique.

Les **colonnes de corps v2** sont celles dont le format v2 change la forme,
figées en B4a et écrites dans la migration — `lines` au moins. **`seller`
et `buyer` n'y sont pas** : le vendeur garde sa forme (le logo n'est pas
figé, § 3.1), il reste donc gelé. Si B4a montrait qu'une autre colonne doit
changer, le plan est corrigé et recontredit avant d'écrire la migration.

La chaîne entière `lfd.invoice_body_conversion` (préfixe compris : le nom
nu est aussi celui de la table) n'apparaît que dans la migration et dans
l'outil, rangé à part (`src/invoicing/invoice/legacy-v1/conversion/`, qui
n'est branché à aucun module servi). Un test de B4a la cherche dans `src/`
et échoue s'il la trouve ailleurs, pour qu'aucun chemin de l'API ne puisse
ouvrir l'exception.

Le nettoyage (B8) rend à `invoice_immutable` sa forme stricte, ajoute
`CHECK (body_version = 2)`, et garde le journal de conversion.

## 6. La transaction de l'appelant

`UnitOfWork.run` rejoint une transaction en cours
(`platform/database/unit-of-work.ts:60`) ; le canal s'exécute **dans**
l'unité de travail de l'appelant et refuse d'être appelé hors d'elle, par
la garde de la numérotation.

```mermaid
sequenceDiagram
  participant A as application
  participant I as invoicing
  participant L as legal-entities
  A->>A: ouvre l'unité de travail, verrouille ses bons, guardOrders
  A->>I: Invoices.issue(demande)
  I->>I: FOR SHARE sur invoice_issuer, prend le numéro
  I->>L: PrintableIdentity (état validé)
  I->>I: compose le vendeur, juge, écrit invoice et invoice_reference
  I->>I: invoice.issued dans la boîte d'envoi
  I-->>A: la pièce numérotée
  A->>A: écrit invoice_order et ses issues
  A->>A: validation (un échec annule tout, numéro compris)
```

## 7. Ce qui traverse en base

- **Vers `legal_entities`** : rien (étape 1).
- **Vers `invoice`** : les **sept** clés de l'application restent, en
  **exception écrite** (carte, § 2). Une pièce ne se supprime jamais : le
  risque qu'elles couvrent est nul. Conséquence assumée : `invoice.id` et
  `invoice.type` ne changent pas.
- **Tenues par une porte** : `prisma-model-ownership` lit les relations
  suivies dans les requêtes, pas les clés étrangères déclarées. B1 l'étend :
  elle compte les clés déclarées qui traversent un propriétaire, refuse une
  nouvelle sans entrée datée, et échoue sur une entrée qui ne traverse plus.

## 8. Les portes

À armer **avant** le premier fichier déplacé (B1) : `context-boundaries`,
`prisma-model-ownership` (et sa dette), `journal-tracked`. À repointer au fil
des lots : `company-archived-views`, `intent-key-gestures`,
`mail-receipt-admitted`, `mail-through-block`, `write-idempotence`,
`pdf-specimens`. Le relevé exact se fait au début de B1, par la recherche des
chemins `lafoliecoffee/accounting/` dans `dev-toolbox/gates/` et `lint/`.

## 9. Les lots

| Lot | Contenu                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Preuve                                                                                                                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Bloc vide `src/invoicing/` ; matrice du CLAUDE.md et des portes ; `prisma-model-ownership` étendue aux clés déclarées (§ 7) et **resserrée** : une table se reconnaît à son nom qualifié (`"public"."invoice"`) ou après `FROM`, `JOIN`, `UPDATE`, `INSERT INTO` ou `DELETE FROM`, plus à la seule chaîne `"invoice"`, qui est aussi une valeur (`revision-money-note.ts:13`, `order-revised-mail.ts:18`, `my-invoices-ledger.ts:69`, `invoice-dossier-queries.ts:8`) | un import interdit et une clé étrangère ajoutés exprès rougissent                                                                                                                                                                           |
| B2  | **L'outil de comparaison** (§ 9.1) et sa spec dédiée                                                                                                                                                                                                                                                                                                                                                                                                                  | sur ce commit contre lui-même : tout identique ; une faute de rendu exprès : une différence                                                                                                                                                 |
| B3  | `invoice_reference` : **une** migration crée la table, recopie `invoice_order`, et pose le déclencheur de transition (§ 10) ; l'émission l'écrit aussi ; le rendu la lit                                                                                                                                                                                                                                                                                              | comparaison contre B2 : identique ; e2e facture du mois, carte, avoir                                                                                                                                                                       |
| B4a | **Le format v2 complet, lu ET rendu**, dans le code d'aujourd'hui : le mapper lit v1 et v2 ; le lecteur v1 traduit en v2 (copie figée) ; **le rendu ne connaît plus que la v2** (une pièce v1 est rendue par sa traduction) ; l'émission **écrit toujours v1** ; `invoicing:convert-v1` (seul `--dry-run` sert à ce stade). Le format est **figé** par une fixture v2 (un corps par cas du § 9.1) et ses PDF attendus                                                 | comparaison identique (les pièces v1, rendues par la v2, ne bougent pas d'un octet) ; `convert-v1 --dry-run` sur la base de dev : zéro différence ; la fixture v2 se lit et se rend                                                         |
| B4b | L'émission écrit v2 ; remise générique ; textes du remplacement composés par l'application ; `guardOrders` et `OrderInvoiceRequests` (§ 3.3) ; refus par codes                                                                                                                                                                                                                                                                                                        | comparaison identique ; égalité du plafond ; test de la porte unique ; **chaque corps émis valide contre la fixture v2 de B4a** (aucun champ neuf) ; la fixture rendue par le code de B4a et par celui de la branche donne les mêmes octets |
| B5  | **Les lectures nommées d'abord** : bâties dans `src/invoicing/channels/readings/` sur les tables d'aujourd'hui ; les 14 lecteurs et les 21 consommateurs de ports basculent, les 2 se coupent. `invoicing` est déclaré propriétaire des tables (`DECLARED_OWNERS`) : le bloc les lit librement, et les fichiers de l'application qui les écrivent encore sont comptés en **dette décroissante**                                                                       | e2e virement, récap, export, Chorus, « Mes factures » (sous-compte compris) ; comparaison identique                                                                                                                                         |
| B6  | **Le déménagement** : `invoice_issuer` et ses gestes et routes, compteur, agrégat, ventilation de l'avoir, documents, déclarations, téléchargements ; le canal `Invoices` ; `ensureRendered` ; les quatre émetteurs passent par `OrderInvoiceRequests`                                                                                                                                                                                                                | e2e inchangées ; comparaison identique ; dette de `prisma-model-ownership` pour ces tables à zéro ; le test de la fixture v2 vert                                                                                                           |
| B7  | Doc d'état, CLAUDE.md, carte ; ce plan supprimé                                                                                                                                                                                                                                                                                                                                                                                                                       | `doc-references`, `doc-orphans` verts                                                                                                                                                                                                       |
| C   | **La conversion** en production, après le second déploiement, sur ordre de Hugo : `--dry-run`, puis `--apply` (§ 5.3)                                                                                                                                                                                                                                                                                                                                                 | plus aucune pièce `body_version = 1` ; chaque pièce convertie a été comparée à son document                                                                                                                                                 |
| B8  | **Le nettoyage** (déploiement de suivi) : `invoice_immutable` rendue stricte, `CHECK (body_version = 2)`, déclencheur de transition retiré, traducteur v1 et mapper v1 supprimés                                                                                                                                                                                                                                                                                      | la migration échoue s'il reste une pièce v1 ; `prisma-model-ownership` et `doc-references` verts                                                                                                                                            |

La facture libre ([`plan-facture-libre.md`](plan-facture-libre.md)) se
bâtit après B6, comme une source de l'application (étape 3 de la carte).

### 9.1 L'outil de comparaison

`pnpm tool invoicing:compare <ref>` (dans `lint/tools.json`) :

- **la référence est le commit de B2**, ou un commit postérieur : la spec
  dédiée (une e2e `invoicing-compare`, à créer) n’existe pas avant. Elle émet
  par HTTP et les fabriques de test, récupère chaque PDF par sa route, et
  l'écrit dans le dossier que lui donne `test/setup-env.ts` (le seul fichier
  de test qui lit l'environnement) ;
- elle est **figée** : un lot qui doit la modifier recommence la
  comparaison depuis son propre commit, en le disant dans son message ;
- le gel couvre aussi les fabriques qu'elle appelle (`invoicing-compare-scene.ts`,
  `invoicing-compare-cases.ts`, `order-factory.ts`, `served-order.ts`,
  `factories.ts`) : chaque côté lance sa propre copie, et une fabrique changée
  d'un seul côté ferait une fausse différence ou en masquerait une ; une
  comparaison ne franchit pas minuit (décidé au bâti de B2, 2026-12-03) ;
- l'outil fait un worktree de `<ref>`, **recrée** les bases de test des deux
  côtés (le `setup` ne remet pas à zéro une base existante : constaté le
  2026-12-03), lance la spec des deux côtés le même jour, et compare chaque
  PDF à l'octet ; une différence est extraite (flux décompressés, XML
  Factur-X) et montrée.

Le jeu couvre : facture du mois au prélèvement avec plusieurs bons ; un
remplacement d'article ; une livraison offerte sans libellé ; remise de
prix et remise de panier ventilée ; correspondance des bons sur deux
pages ; facture carte acquittée ; avoir ; payeur public avec engagement
budgétaire, au virement. Les fabriques qui manquent pour un cas s'écrivent
en B2.

## 10. Le déploiement

**Le calendrier d'émission** (lu sur le tableau de bord de la
comptabilité en production le 2026-12-03) : une clôture fait émettre ses
factures **la veille à 23 h 55**, et le lot de prélèvement se dépose le
jour de la clôture avant 13 h 45. En décembre 2026 :

| Rythme                   | Clôtures                      | Factures émises                   |
| ------------------------ | ----------------------------- | --------------------------------- |
| hebdomadaire (2 clients) | lundis 7, 14, 21, 28 décembre | dimanches 6, 13, 20, 27 à 23 h 55 |
| mensuel (21 clients)     | 1er janvier 2027 (mutualisée) | jeudi 31 décembre à 23 h 55       |

Aucun des deux déploiements ne se fait **du dimanche soir au lundi
13 h 45**, ni le 31 décembre : ni pendant une émission, ni pendant la
préparation du lot qui la suit. Le reste de la semaine est libre.

**Deux déploiements, une conversion, un nettoyage** (Q1, Q3) :

1. **Le préalable, B1 à B4a** : le bloc vide et ses portes, l'outil,
   `invoice_reference`, le lecteur v2 tolérant. Il lit v1 et v2, n'écrit
   que v1, et aucun comportement ne change (la comparaison le prouve).
   Avant lui, `invoicing:convert-v1 --dry-run` passe sur la production
   (aucune écriture, sur ordre de Hugo). Pendant sa fenêtre, l'image d'aujourd'hui écrit
   `invoice_order` sans `invoice_reference` : le déclencheur de transition
   (`CREATE CONSTRAINT TRIGGER … AFTER INSERT ON invoice_order DEFERRABLE
INITIALLY DEFERRED`, créé dans la **même** migration que la recopie)
   écrit la référence quand elle manque à la validation ; la nouvelle image
   l'écrit elle-même et le déclencheur n'a rien à faire.
2. **Le reste, B4b à B7**. Pendant sa fenêtre, l'image du préalable
   **lit** les pièces v2 que la nouvelle émet (ses abonnés « Votre
   facture » et rendu des avoirs fonctionnent) et **écrit** déjà
   `invoice_reference`. Sa migration pose l'exception de conversion de
   `invoice_immutable` (§ 5.3).
3. **La conversion** (C), sur ordre de Hugo, une fois le second
   déploiement stable : elle convertit aussi les pièces v1 que l'image du
   préalable a pu écrire pendant la fenêtre.
4. **Le nettoyage** (B8), un déploiement ordinaire qui suit : il retire le
   déclencheur de transition, l'exception de conversion, l'ancienne forme,
   et interdit en base toute pièce v1.

**Ce que l'image du préalable rend est ce que rendra l'image finale.**
Pendant la fenêtre du second déploiement, c'est peut-être elle qui rend le
PDF d'une pièce v2, et ce PDF est gardé pour toujours (`keepOnce` refuse
d'écraser des octets différents, `invoice-document-renderer.ts`). D'où
B4a : le rendu de la v2 est livré entier dans le préalable, le format est
figé par sa fixture, et B4b prouve qu'une pièce v2 rendue par le code du
préalable et par celui de la branche donne les mêmes octets. Aucun lot
après B4a ne touche au rendu d'une pièce v2 ; s'il le fallait, ce serait
un troisième déploiement, pas une retouche.

**Le retour arrière** du second déploiement est un retour à l'image du
préalable, qui lit les pièces v2 : un retour d'image ordinaire. Celui du
préalable est un retour à l'image d'aujourd'hui, tant qu'aucune pièce v2
n'existe — c'est-à-dire tant que le second déploiement n'a pas émis et que
la conversion n'a pas tourné. Celui du nettoyage est un retour à l'image du
second déploiement, qui lit encore les deux formes. Si l'on revient du second
déploiement à l'image du préalable **après** la conversion, cette image
écrit de nouveau des pièces v1 : la conversion se relance avant B8. Les migrations de
l'étape sont additives et restent.

Sans le premier déploiement, l'ancienne image recevrait `invoice.issued`
d'une pièce v2, échouerait à la lire, et **l'e-mail « Votre facture » ne
partirait jamais** (§ 1, l'abonné acquitte puis avale) ; « Mes factures »
tomberait en entier pour la société concernée.

## 11. Ce qui n'est pas dans ce plan

- **Le prélèvement** (étape 4).
- **Le choix de la société** pour la facture du mois : le canal la prend en
  paramètre, l'application passe celle qu'elle passe.
- **Le logo figé par pièce** : il demande une clé versionnée dans
  `legal-entities`.
- **L'abonné qui avale ses erreurs** (`sendLogged`) : un e-mail perdu sur
  une erreur de lecture n'est relancé par rien, aujourd'hui déjà. C'est un
  défaut existant, que ce plan contourne au déploiement sans le corriger ;
  à ouvrir à part.
- **Un schéma Postgres** `invoicing` et **un service à part** (carte, §§ 4
  et 5).
- **Les deux listes d'exclusion qui grossissent** (constaté au bâti de B5,
  le 2026-12-03 ; Hugo : « note-le, mais on finit d'abord le plan
  d'origine »). Couper en deux la jointure facture × application fait passer
  au bloc, par `exceptIds`, les pièces déjà déposées sur Chorus
  (`BuyerFormInvoices`) et celles réglées par virement
  (`TransferInvoiceCandidates`) : deux listes qui croissent avec le temps.
  La forme visée : le bloc tient lui-même ce qu'il lui faut pour répondre —
  « réglée », dite par l'application par une demande du canal dans sa
  transaction et rangée chez le bloc ; « transmise », marquée par le bloc,
  dont c'est le travail (`InvoiceForTransmission`) —, l'existant recopié une
  fois par migration. Touche l'argent et une migration de données : plan
  écrit et `vitruve` avant de bâtir. À ouvrir après B8 :
  [`plan-ce-que-le-bloc-sait-de-ses-factures.md`](plan-ce-que-le-bloc-sait-de-ses-factures.md).

## 12. Questions

| #   | Question                                                                   | Qui  | Défaut                                                     |
| --- | -------------------------------------------------------------------------- | ---- | ---------------------------------------------------------- |
| Q1  | Deux déploiements (B1–B4a, puis B4b–B7) au lieu d'un (§ 10)                | Hugo | ✅ oui (Hugo, 2026-12-03)                                  |
| Q2  | Relire toutes les pièces réelles avant la bascule (`convert-v1 --dry-run`) | Hugo | ✅ oui (Hugo, 2026-12-03) ; lancé sur son ordre            |
| Q3  | Les pièces v1 : lecteur permanent, ou conversion une fois (§ 5.3)          | Hugo | ✅ conversion (Hugo, 2026-12-03) ; `--apply` sur son ordre |
| Q4  | Le nom du bloc                                                             | Hugo | ✅ `invoicing` (Hugo, 2026-12-03)                          |
| Q5  | Le devis de période reste à l'application                                  | Hugo | ✅ oui « pour l'instant » (Hugo, 2026-12-03)               |

## 13. Ce que la contradiction du 2026-12-03 a changé

| Objection de `vitruve`                                                                            | Levée                                                                                           |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| B — l'ancienne image perd l'e-mail d'une pièce v2                                                 | § 10 : B1–B4a déployés en avance, lecteur v2 tolérant                                           |
| B — le logo figé n'a pas de mécanisme (clé unique écrasée)                                        | § 3.1 : promesse retirée, § 11                                                                  |
| B — « Mes factures » perdait les factures des sous-comptes                                        | § 4 : `visibleInvoiceIds` ∪ payeur, même fonction pour détail et PDF                            |
| S — B5 dépendait de B6                                                                            | § 9 : lectures nommées d'abord (B5), déménagement ensuite (B6)                                  |
| S — l'inventaire des lecteurs était incomplet                                                     | § 1 : 29 fichiers classés ; § 4 : lectures fermées, jointures coupées                           |
| S — les gardes descendaient d'un cran                                                             | § 3.3 : porte unique, type à constructeur privé, test                                           |
| S — le déclencheur de transition sans lot, sans forme                                             | § 9 B3, § 10 : même migration, `CONSTRAINT TRIGGER` différé ; § 5.1 : une ligne par pièce citée |
| S — le lecteur v1 oubliait le libellé ; pas de relecture de prod                                  | § 5.3 : copie figée ; `invoicing:reread`                                                        |
| S — l'outil ne pouvait pas viser un commit antérieur                                              | § 9.1 : référence = B2, spec figée, environnement par `setup-env.ts`                            |
| S — irréversibilité non chiffrée                                                                  | § 10 : le retour d'image vise le préalable                                                      |
| S — la ventilation de l'avoir n'avait pas de propriétaire                                         | § 3.2 : au bloc                                                                                 |
| **Seconde passe**                                                                                 |                                                                                                 |
| B — l'image du préalable lirait la v2 sans la rendre à l'identique                                | § 9 B4a : rendu v2 livré entier ; fixture figée ; preuve croisée en B4b ; § 10                  |
| S — la porte unique se contournait par des drapeaux facultatifs ; l'avoir n'a pas de gardes       | § 3.3 : drapeaux obligatoires, un seul lecteur ; l'avoir hors gardes                            |
| S — `credit()` recomposait le vendeur, gardait la livraison offerte, levait au lieu de signaler   | § 3.2 : recopie, retrait, codes interceptés, avoirs relus dans la transaction                   |
| S — les lectures nommées oubliaient le corps complet et `reporting/`                              | § 1 : 21 consommateurs de ports ; § 4 : `InvoiceById`, `IssuedCreditNotes`                      |
| S — la dette de `prisma-model-ownership` ne pouvait pas atteindre zéro                            | § 9 B1 : test resserré ; B5 : la dette est côté application                                     |
| **Troisième passe**                                                                               |                                                                                                 |
| S — les gardes du mois auraient été imposées à la carte et au devis                               | § 3.3 : un jeu de gardes par émetteur, celui d'aujourd'hui, chacun avec son lecteur existant    |
| m — refus de l'avoir avant toute écriture ; porte aveugle aux écritures SQL                       | § 3.2 ; § 9 B1                                                                                  |
| **Quatrième passe**                                                                               |                                                                                                 |
| S — le devis juge aussi « non soldé » (il passe par `draftOf`) ; les lecteurs nommés étaient faux | § 3.3 : deux chemins, relus dans `draftOf` et `card-invoice-support.ts`                         |

Les troisième et quatrième passes ont chacune conclu « reste 0 BLOQUANT,
1 SÉRIEUX », levés ci-dessus. La cinquième conclut : « plus rien de
BLOQUANT ni de SÉRIEUX » ; ses deux remarques mineures sont reprises au
§ 3.3.
| **Conversion (v3.3)** | |
| S — la vérification « colonne par colonne » était plus faible que `invoice_immutable` | § 5.3 : même calcul `to_jsonb` avec une liste blanche, avant les tests actuels, `seller` gelé |
| S — l'empreinte dépendait de versions non figées | § 5.3 : `pdfkit` épinglé, polices gardées, Node 22 ; preuve par le contenu quand l'empreinte diffère |
| S — une différence bloquait tout sans issue | § 5.3 : niveaux `sha` / `contenu` / `sans_document`, journal de conversion, B8 attend sans exception |
| m — tautologie de la pièce sans document ; chaîne de session ouverte à l'API ; retour arrière après C | § 5.3 : « sans preuve d'archive » ; test sur `src/` ; § 10 : relancer C avant B8 |
| S — un logo de proportions différentes déplace le contenu | § 5.3 : tolérance réduite à une image de mêmes dimensions et mode ; « logo changé » nommé, geste de sortie écrit |
| m — journal sans migration ni propriétaire ; chaîne de garde ambiguë ; ancien logo introuvable ; lancement de l'outil | § 5.3 : migration du second déploiement, propriétaire `invoicing`, sans auteur ; chaîne préfixée, outil à part |

La dernière passe sur la conversion conclut : « reste 0 BLOQUANT, 0 SÉRIEUX » ;
ses trois remarques mineures (origine de l'ancien logo, fenêtre du geste,
lancement de l'outil) sont reprises au § 5.3.
