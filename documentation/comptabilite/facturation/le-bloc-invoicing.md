# Le bloc `invoicing` — la facture, émise pour qui la demande

> ✅ **Doc d'état**, étape 2 de la [carte cible](carte-cible-facturation.md).
> **En production depuis le 2026-12-04** : le bloc, la conversion des
> pièces v1 et le nettoyage (B8, `83bf92bd2`) ; la transmission Chorus et le
> registre des règlements par virement (X1, X2, `c0f5180d3`). Le retrait des
> déclencheurs de transition (X3) l'est aussi, le même jour (`52179b32a`,
> § 3.1).

# Partie 1 — En simple

La loi impose **une seule suite de numéros sans trou par société
émettrice**, quelle que soit l'application qui vend. La facture vit donc
dans un bloc à part, `invoicing`, sans métier propre — comme `mail` et
`payment`. Une application ne fabrique plus une facture : elle **en
demande une**.

```mermaid
flowchart LR
  LFC["La Folie Coffee<br/>facture du mois, facture carte,<br/>avoir de remboursement, devis de période"] -->|demande une facture ou un avoir| INV
  EV["demain : d'autres applications"] -.->|demandera| INV
  INV["invoicing<br/>préfixe et compteur, facture, avoir,<br/>PDF, Factur-X, règlement déclaré,<br/>dépôt sur Chorus Pro"]
  INV -->|lit la société| LE["legal-entities"]
  INV -->|sujet « invoice »| PAY["payment"]
  INV -.->|faits invoice.*| LFC
  LFC -->|lit| R["lectures nommées<br/>du bloc"]
```

- **L'application dit quoi facturer et quand** : la société choisie,
  l'acheteur figé, les lignes déjà chiffrées, les pièces à citer (commandes,
  bons), les notes, le moyen de paiement. Elle reçoit la pièce numérotée.
- **Le bloc lit lui-même la société** (nom, SIREN, adresse) dans
  `legal-entities`, et ses propres réglages (préfixe, mentions, échéance du
  virement) dans sa table `invoice_issuer`.
- **Ce qui reste à l'application** : la constitution d'une facture à partir
  des bons, les gardes de bons (livré, soldé, pointé, rattrapage en attente),
  le sens de ses mots (« remplacement d'article »), l'e-mail « Votre
  facture » et ses destinataires, et **qui a le droit de voir quelle
  facture**.
- **Rien n'a changé pour un client** : mêmes numéros, mêmes PDF, mêmes
  e-mails, mêmes adresses d'API. Un outil le prouve, PDF contre PDF, à
  l'octet (`pnpm tool invoicing:compare <ref>`, § 8).

**Ce qui reste à faire** : convertir une fois, en production et sur ordre
de Hugo, les quelques factures déjà émises dans l'ancienne forme du corps
(« v1 »), puis retirer cette ancienne forme (§ 9).

# Partie 2 — Technique

Tout ce qui suit a été relu dans le code le 2026-12-03.

## 1. L'arborescence

```
apps/lfd-api/src/invoicing/
├── issuer/      invoice_issuer : préfixe et son gel, mentions, échéance au
│                virement — l'agrégat InvoiceIssuerSettings, ses gestes, ses routes
├── numbering/   le compteur, la prise de numéro sous FOR SHARE
├── invoice/     l'agrégat Invoice (380 / 381), l'émission (InvoiceIssuer),
│   │            l'avoir et sa ventilation, les pièces citées, le règlement
│   │            déclaré, les téléchargements
├── documents/   PDF, Factur-X (XML, XMP, PDF/A-3), polices, stockage, rendu
├── transmission/ le dépôt sur Chorus Pro : le journal, ses trois gestes, la
│                file de l'écran, le PDF à déposer, l'abonné qui transmet (§ 4.1)
└── channels/    la seule surface qu'un autre bloc atteint (§ 2)
```

Le bloc n'importe que `staff` (l'autorisation de ses routes), `platform`, et
les canaux de `legal-entities` (`PrintableIdentity`, le logo) et de
`payment` (le règlement du sujet `"invoice"`). Il n'envoie aucun e-mail et
n'importe aucun bloc métier ; `lafoliecoffee` ne l'atteint que par
`invoicing/channels/` (`lint:context-boundaries`).

**Ses tables**, toutes dans `public` : `invoice`, `invoice_number_counter`,
`invoice_issuer`, `invoice_payment_declaration`, `invoice_document_download`,
`invoice_reference` (§ 4), `invoice_body_conversion` (§ 5) et
`invoice_chorus_deposit` (§ 4.1). Les six premières sont déclarées au bloc
dans `dev-toolbox/gates/prisma-model-ownership-debt.json` (`declaredOwners`) ;
le journal Chorus lui revient parce qu'il est seul à l'écrire. Aucun fichier
hors du bloc ne les lit (la liste `files` est vide). `invoice_order` reste à
l'application.

**Ses routes**, aux adresses d'avant :

| Route                                                                                                                            | Contrôleur                                              |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `PUT admin/accounting/legal-entities/:id/{invoice-prefix,invoice-payment-terms,transfer-due-days}`                               | `issuer/http/admin-invoice-issuer.controller.ts`        |
| `GET admin/accounting/invoices/:invoiceId/pdf`, `POST …/payment-declarations`, `POST admin/accounting/invoice-downloads`         | `invoice/http/admin-issued-pieces.controller.ts`        |
| `GET admin/accounting/chorus/invoices/{to-deposit,deposited,:invoiceId/pdf}`, `POST …/:invoiceId/{deposit,rejection,acceptance}` | `transmission/http/admin-chorus-deposits.controller.ts` |

La liste, la fiche et la déclaration d'une société
(`admin/accounting/legal-entities`) restent à l'application ; la fiche lit
les réglages par `IssuerSettings` et les refus par `IssuanceReadiness`.

## 2. Le canal

| Dossier               | Ce qu'il porte                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `channels/requests/`  | `Invoices` (`check`, `issue`, `credit`), `IssuerOpening` (`openIssuer`), `InvoiceSettlements` (`recordTransfer`), les demandes et les refus par codes |
| `channels/readings/`  | les lectures nommées (§ 3)                                                                                                                            |
| `channels/facts/`     | les faits du bloc                                                                                                                                     |
| `channels/body/`      | les types du corps d'une pièce ; l'agrégat `Invoice` n'en sort qu'en **type**                                                                         |
| `channels/documents/` | `InvoiceDocuments` (`ensureRendered`), le vocabulaire imprimé, les briques de mise en page (le devis de période s'en sert), `specimenInvoice`         |
| `channels/issuer/`    | les réglages de l'émetteur en lecture, leurs bornes et leurs erreurs                                                                                  |

### 2.1 Les demandes

`Invoices` s'exécute **dans l'unité de travail de l'appelant** :
`UnitOfWork.run` rejoint la transaction en cours, et la numérotation refuse
d'être appelée hors d'une transaction. Un échec de l'appelant annule la
pièce, numéro compris.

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

- **`InvoiceRequest`** ne connaît ni commande ni vendeur : société,
  jour, acheteur figé (sa sorte et un `payerRef` opaque), lignes, pièces
  citées, notes, moyen de paiement, échéance, prépaiement, engagement
  budgétaire, adresse de livraison, et **l'application émettrice**
  (`issuingApplication`, requise). Le **vendeur** est composé par le bloc,
  dans la transaction. Le **logo** est lu au rendu (sa clé est unique par
  société et écrasée à chaque dépôt : la figer ne figerait pas l'image).
- **L'application émettrice** est une valeur opaque que le bloc recopie
  sans l'interpréter, dans la colonne `invoice.issuing_application`
  (`lafoliecoffee`, posée par `OrderInvoiceRequests` ; `folie-event`, posée
  par `EventInvoiceRequests`). Le value object
  `IssuingApplication` n'en juge que la forme ; la liste admise est le
  `CHECK invoice_issuing_application_known`, qu'une application nouvelle
  étend par migration. Ni imprimée ni dans le Factur-X : c'est une donnée
  de gestion, que l'export comptable lit (`EntityMonthLedger`). Un avoir
  porte celle de la facture qu'il corrige. La colonne n'a pas de défaut : une
  émission qui l'oublierait échoue en base, au lieu d'être classée en
  silence.
- **`issueStandalone`** (la facture sans bon, corps v3) sert ce qui se vend
  sans bon : la facture libre de La Folie Coffee et la commande de billets
  de Folie Event (`folie-event/plan-e5.md`, § 12.5) ; son avoir passe par
  `StandaloneCreditNotes.credit`.
- **`IssuanceReadiness`** juge les parties sans rien écrire ; la requête
  porte la sorte d'acheteur (`buyerKind`, absente = une société) — un
  particulier n'a ni SIREN ni TVA à fournir. `isSellerRefusal` trie les
  refus du vendeur de ceux de l'acheteur.
- **Les refus** sont des codes (`seller_incomplete:vat_number`…), tous
  ensemble, dans une `InvoiceRequestRefusedError` (409). Les phrases sont à
  l'application, qui les traduit.
- **`credit`** (l'avoir) recopie le vendeur et l'acheteur de la pièce
  corrigée, retire la livraison offerte des références recopiées, et
  ventile au bloc (`refundCreditNote`). Les avoirs antérieurs sont relus
  dans la transaction de l'appelant. Un débordement est un code
  (`credit_exceeds_remaining`, `credit_not_prepaid`,
  `CreditNoteRequestRefusedError`), levé avant toute écriture et avant de
  prendre un numéro.
- **`IssuerOpening.openIssuer`** : la déclaration d'une société ouvre sa
  ligne `invoice_issuer` dans la même transaction. Port à part : celui qui
  déclare une société n'émet rien.
- **`InvoiceSettlements.recordTransfer({ invoiceIds, bankTransferRef })`**
  (§ 3.1) : « ce virement reçu règle ces factures ». Port à part
  d'`Invoices`, dans l'unité de travail de l'appelant ; une facture déjà
  réglée est refusée par code (`invoice_already_settled`,
  `InvoiceSettlementRefusedError`) avant toute écriture.

### 2.2 Une porte unique par application, et les gardes de bons

Chaque application a **une seule** classe qui injecte `Invoices` (et,
pour Folie Event, `StandaloneCreditNotes`), tenue par son propre test de
porte, borné à ses modules :

| Application     | Porte                                                                                              | Test                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| La Folie Coffee | `OrderInvoiceRequests` (`lafoliecoffee/accounting/application/services/order-invoice-requests.ts`) | `order-invoice-requests-door.spec.ts`, sur `AccountingModule` et ses imports |
| Folie Event     | `EventInvoiceRequests` (`folie-event/ticketing/invoices/application/event-invoice-requests.ts`)    | `event-invoice-requests-door.spec.ts`, sur `FolieEventModule` et ses imports |

Une porte pose l'application émettrice de chaque pièce qu'elle demande :
l'application ne peut pas l'oublier. Les gardes de bons ci-dessous sont
celles du commerce ; une commande de billets n'a pas de bon.

Ses demandes de facture prennent des `GuardedOrderReferences`, type à
constructeur privé que seul `guardOrders` fabrique
(`domain/services/guarded-order-references.ts`). Chaque émetteur garde
exactement ses gardes :

| Chemin                                             | Gardes                                                                                                                                   |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| bons au compte (facture du mois, devis de période) | `ACCOUNT_ORDER_GUARDS` : reçu, soldé, pointé, rattrapage en attente — drapeaux obligatoires, `false` / `null` écrits par leur producteur |
| facture carte                                      | `CARD_ORDER_GUARDS` : reçu seul                                                                                                          |
| facture d'une vente à un particulier               | `CARD_ORDER_GUARDS`, par `invoiceIndividual` : acheteur `one_off_person`, jamais automatique                                             |

L'avoir ne passe pas par les gardes, comme avant le déménagement. Les refus
restent dits tous ensemble : si une garde échoue, l'application lit
`IssuanceReadiness` et réunit les deux listes dans la même
`InvoiceIssuanceBlockedError`, dans le même ordre ; un
`InvoiceRequestRefusedError` du bloc est traduit de même.
`OrderInvoiceRequests` intercepte les deux codes de l'avoir et rend le
signal de l'application (`exceeds_invoice`, `account_invoice`).

## 3. Les lectures nommées

Un port étroit par capacité, chacun implémenté par la requête qu'aurait
écrite l'appelant (`channels/readings/index.ts`) :

| Lecture                      | Ce qu'elle répond                                                          |
| ---------------------------- | -------------------------------------------------------------------------- |
| `InvoiceById`                | le corps entier d'une ou plusieurs pièces                                  |
| `InvoiceHeaders`             | la tête de plusieurs pièces, par identifiant                               |
| `PayerInvoices`              | les pièces d'un payeur ∪ les identifiants que l'appelant ajoute            |
| `EntityYearInvoices`         | la suite des pièces d'une société pour une année                           |
| `EntityMonthLedger`          | les pièces d'une société et d'une application pour un mois (l'export VE3)  |
| `InvoiceRecap`               | les pièces émises entre deux jours                                         |
| `IssuedCreditNotes`          | les avoirs émis dans une période (l'export des ventes)                     |
| `IssuerSettings`             | les réglages d'émission de plusieurs sociétés                              |
| `IssuanceReadiness`          | ce qui manque aux parties d'une facture, sans émettre                      |
| `InvoiceDownloads`           | qui a téléchargé chaque pièce, et quand                                    |
| `TransferInvoiceCandidates`  | les factures au virement à rapprocher, sans règlement au registre          |
| `InvoiceTransferSettlements` | les règlements par virement, par lot (`of`) ou depuis un instant (`since`) |
| `ChorusStandings`            | l'état du dépôt Chorus d'une page de pièces, par lot                       |

S'y ajoutent `InvoicePaymentDeclarationsReader`, `invoicesOfRecords`, qui
rebâtit l'agrégat depuis un enregistrement pour le lire par ses getters, et
`chorusStatusViewOf`, l'état Chorus d'une pièce tel que toutes les vues le
servent.

**Une jointure entre une table du bloc et une table de l'application se
coupe en deux** : l'application lit ses tables (`invoice_order`,
`order_collection`…), en tire des identifiants, et demande au bloc.

**Le mur de « Mes factures »** reste à l'application : une société voit une
pièce dont elle est le payeur, **ou** dont un bon est passé par elle (un
sous-compte). L'application calcule les identifiants visibles par sa
jointure `invoice_order` × `orders`, demande la liste à `PayerInvoices`, et
ne sert le détail ni le PDF qu'après la même fonction.

### 3.1 Le règlement par virement, rangé par le bloc

Quand le staff enregistre un virement reçu, l'application le dit au bloc
dans la même transaction, et le bloc le range pour toujours. C'est la
seule lecture de « réglée par virement ».

```mermaid
sequenceDiagram
  participant A as application (virement reçu)
  participant P as payment
  participant I as invoicing
  A->>A: verrouille les bons, juge (InvoiceTransferSettlements.of)
  A->>A: règle chaque bon (settleByTransfer)
  A->>P: BankTransfers.record
  A->>A: écrit les bons
  A->>I: InvoiceSettlements.recordTransfer
  I->>I: refuse une facture déjà réglée, écrit invoice_transfer_settlement
  A->>A: le fait, le sceau, validation
```

- **La table** `invoice_transfer_settlement` (`invoice_id` clé primaire et
  clé étrangère interne, `bank_transfer_ref` opaque, `settled_at`) est
  immuable (déclencheur `invoice_transfer_settlement_immutable`).
- **« À rapprocher »** : `TransferInvoiceCandidates` écarte lui-même les
  factures réglées (`NOT EXISTS`) ; l'application ne passe plus de liste.
  Elle donne encore les payeurs passés au virement depuis l'émission, et le
  bloc rend toutes leurs factures, prélevées avant comprises : l'application
  les rejuge et journalise le nombre de candidates rendues et gardées
  (décision de Hugo du 2026-12-03 : on accepte cette croissance et on la
  mesure).
- **Le refus d'un second règlement** a deux gardes : l'agrégat
  `ReceivedBankTransfer` lit le registre (`InvoiceTransferSettlements.of`) ;
  `OrderCollection.settleByTransfer` refuse de toute façon un bon déjà
  réglé.
- **Le contrôle de cohérence de nuit** compare trois registres du même
  fait : les bons (l'application), les parts du bloc `payment`, le registre
  du bloc. Les règlements rangés depuis le début de la fenêtre
  (`InvoiceTransferSettlements.since`) dont un bon n'est pas réglé par le
  même virement sonnent `settlement_without_orders` : l'écart qui retirerait
  en silence une facture impayée de « à rapprocher ». Dans l'autre sens, un
  bon réglé dans la fenêtre dont la facture n'a pas sa ligne au registre
  (`InvoiceTransferSettlements.of`) sonne `orders_without_settlement`. Une
  facture libre n'a pas de bon : ses deux registres doivent nommer le même
  virement, sinon `standalone_without_settlement` ou
  `standalone_without_allocation`.
- **Où on en est** : le registre (X2) et le déménagement de Chorus (X1)
  sont en production depuis le 2026-12-04 (`c0f5180d3`). Le retrait des
  déclencheurs de transition (X3) est en production le même jour
  (`52179b32a`).
- **La mise en place** : la migration
  `20261204180000_le_registre_des_reglements_par_virement` a posé deux
  déclencheurs différés, `order_collection_settles_invoice` (un bon qui
  passe de « sans virement » à « avec virement ») et
  `order_collection_settles_invoice_on_insert` (un bon sans ligne
  d'encaissement réglé d'emblée, par l'`upsert`), `ON CONFLICT DO NOTHING`
  — ils rangeaient au registre ce que l'image d'avant réglait pendant la
  fenêtre de déploiement —, puis a recopié l'existant, et échoue sur une
  facture dont les bons citent deux virements ou sont réglés en partie.
  L'essai à sec, `pnpm tool invoicing:transfer-settlements --dry-run`
  (lecture seule, cible locale ou `--production <base>` retapé), rend ce
  que la recopie écrirait et les factures que la vérification refuserait ;
  il vit sous `lafoliecoffee/accounting/`, parce qu'il lit les tables de
  l'application.
- **Le retrait** : `20261204200000_le_retrait_des_declencheurs_de_transition`
  contrôle d'abord que toute facture `380` dont un bon est réglé par
  virement a sa ligne au registre (un bon réglé sans facture `380` n'en
  attend pas : c'est l'écart `order_without_invoice` du contrôle de
  cohérence), et échoue en nommant les factures sinon — le geste est de
  rejouer la recopie de la migration du registre, idempotente. Puis il
  retire les deux déclencheurs et leur fonction. Le règlement n'est plus
  écrit que par `InvoiceSettlements.recordTransfer`.
- **Le retour arrière** est manuel, sur ordre de Hugo
  (`prisma/rollback/`, un script par migration). Revenir à une image
  d'avant le registre, une fois les déclencheurs retirés, réglerait des
  virements sans écrire le registre : on repose d'abord les déclencheurs
  (le script du retrait), puis on rejoue la recopie. Le script du registre
  retire ces déclencheurs : il ne se joue qu'après celui du retrait. Si une
  ligne manquait malgré tout, `OrderCollection.settleByTransfer` refuse
  encore un second règlement du même bon.
- **Calendrier** : aucun déploiement du dimanche soir au lundi 13 h 45, ni
  le 31 décembre.

#### Les payeurs passés au virement (décidé par Hugo le 2026-12-03)

« À rapprocher » rend aussi les factures d'un payeur passé au virement
depuis l'émission (`alsoPayers`), et le bloc les rend **toutes**, prélevées
avant le changement comprises, avant que l'application les écarte en
mémoire (`PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I`). Même chose pour une
facture au virement réglée autrement (`settleOtherwise`). Cette croissance
reste, bornée par le nombre de ces payeurs et leur historique.

**Décision : on l'accepte et on la mesure** (Hugo : « choix 1 mais on
documente pour réfléchir au meilleur moyen après »). Le journal de la
lecture porte le nombre de candidates rendues et le nombre gardées : l'écart
dit ce que coûte ce tri.

**À réfléchir ensuite** — le meilleur moyen, ouvert, pas décidé :

- **étendre le registre à tout règlement** d'une facture (virement,
  prélèvement encaissé, réglée autrement) : le bloc sait « ouverte ou
  soldée », et « à rapprocher » devient « ouvertes, au virement ». Le
  candidat naturel, mais il touche le prélèvement : avec son chantier
  (étape 4 de la carte) ;
- **figer le moyen à la date du changement** : un payeur passé au virement
  n'entraîne que ses factures émises après, ce que le bloc peut filtrer
  par `issuedOn` si l'application lui donne la date ;
- **ne rien faire** tant que la mesure reste petite.

Hors du registre : un règlement par virement **défait** n'existe pas ; s'il
venait, il s'écrirait comme un fait de plus dans chacun des trois
registres, jamais comme un `DELETE`. `invoice_payment_declaration` (un
règlement déclaré par le staff) n'est pas lu par « à rapprocher ».

## 4. Les faits et le rendu

Par la boîte d'envoi, dans la transaction de l'émission
(`channels/facts/`). Les valeurs sont des valeurs écrites et ne se
renomment pas :

- `invoice.issued`, `invoice.credit_note_issued`,
  `invoice.document_rendered`, `invoice.document_render_failed` ;
- les réglages de l'émetteur, sous le sujet `legal_entity` :
  `legal_entity.invoice_payment_terms_changed`,
  `legal_entity.transfer_due_days_changed`,
  `legal_entity.invoice_prefix_set`.

L'abonné `accounting.send-invoice-notice` reste à l'application : il
appelle `InvoiceDocuments.ensureRendered(invoiceId)` (idempotent) **avant**
d'envoyer l'e-mail. Il ne traite que les pièces de La Folie Coffee
(`issuing_application = 'lafoliecoffee'`) : une pièce d'une autre application
est ignorée, sans `invoice.notice_failed`. Folie Event rend les siennes
après la validation de l'émission, et n'envoie aucun e-mail de facture (la
facture se télécharge par « mes billets »). Le rendu des avoirs est au bloc
(`render-credit-note-document.handler.ts`), sous son nom d'abonné
d'origine, `accounting.render-credit-note-document` : une livraison en
attente retrouve son abonné.

### 4.1 La transmission : le dépôt sur Chorus Pro

Une facture d'organisme public (une `380` dont l'acheteur figé a une forme
juridique publique) se dépose sur Chorus Pro. Le bloc tient tout ce
chemin, dans `transmission/` :

- **L'abonné `TransmitPublicInvoice`** écoute `invoice.issued`, un fait de
  son propre bloc, par un `@DurableHandler` sous le nom d'abonné
  `accounting.transmit-public-invoice` — une valeur écrite, gardée pour
  qu'une livraison en attente retrouve son abonné. Il passe la facture
  publique au port `EInvoiceTransport` ; l'adaptateur branché,
  `ManualChorusDeposit`, n'envoie rien : la facture attend dans la file
  « À déposer ».
- **Le journal** `invoice_chorus_deposit` est append-only (déclencheur
  `invoice_chorus_deposit_append_only`). L'agrégat `ChorusDeposit` juge
  l'ordre et les dates ; les trois gestes (« Déposée le … », « Rejetée par
  Chorus », « Mise en paiement ») écrivent une ligne et un fait
  `invoice.chorus_deposited` / `_rejected` / `_accepted` dans la même
  transaction. L'auteur est nommé par l'annuaire du staff.
- **L'écran** lit deux listes, une requête chacune, la pièce et son
  journal ensemble : « À déposer » (`380`, forme publique, **aucun avoir**,
  aucune ligne au journal, puis le second jugement `isPublicInvoice`) et
  « Déposées » (une ligne `deposited`, même filtre de société, triées par
  date de dépôt). Aucune liste d'identifiants ne passe de l'application au
  bloc.
- **Le PDF à déposer** est la pièce redessinée sans le XML Factur-X : le
  portail refuse une Factur-X déposée à la main. Rendu à la demande, jamais
  rangé.
- **Ce que l'application en affiche ailleurs** (le détail staff, les
  factures d'une commande et d'une société, « Mes factures » et sa pièce,
  la facture du mois d'une clôture, les virements à rapprocher) se lit par
  `ChorusStandings.of(invoiceIds)` : le lot est la page affichée.

Les codes d'erreur (`accounting.chorus_deposit.*`) et les faits gardent les
valeurs écrites.

## 5. Le corps v2

**Les pièces citées : `invoice_reference`** (migration
`20261203120000_les_pieces_citees_de_la_facture`) — une ligne par pièce
citée : `invoice_id`, `position`, `reference`, `buyer_reference`,
`received_on`, `pretax_cents`, `despatch_advice_numbers`, `free_delivery`.
Figée par `invoice_reference_immutable`. La page de correspondance et les
mentions Factur-X des bons s'en rendent ; la livraison offerte y est une
donnée du bloc, imprimée avec le libellé par défaut quand `label` manque.

L'émission écrit ses pièces citées dans sa propre transaction. Le
déclencheur de transition `invoice_reference_from_order`, qui servait
l'image du premier déploiement, est retiré par le nettoyage (migration
`20261204140000_le_nettoyage_des_pieces_v1`).

**Les lignes** : la remise de prix est une remise de ligne EN 16931
(`grossUnitPriceMillicents`, `allowanceReasons`) ; le remplacement
d'article arrive en deux textes composés par l'application
(`printedGroupMention` avec `group`, et `note`) ; `sku` devient
`itemReference`, facultatif.

**Les versions** : l'émission écrit `body_version = 2`, et c'est la seule
forme qui existe — `CHECK invoice_body_version_v2` (migration
`20261204140000_le_nettoyage_des_pieces_v1`) refuse une pièce v1, et le
mapper (`invoice/infrastructure/invoice.mapper.ts`) tient toute autre
forme pour illisible. Le rendu ne connaît que la v2.

### 5.0 Le corps v3 : la facture sans bon

Une facture sans bon (`Invoice.issueStandalone`, demandée par
`Invoices.issueStandalone`, que seule la facture libre appellera) porte le
**corps v3** ; toute autre pièce garde le v2, rendu à l'identique. Le
`CHECK invoice_body_version_known` admet 2 et 3. Le v3 ajoute :

- les **groupes** : un intitulé par ligne (`heading`), lignes contiguës, un
  sous-total HT imprimé ; le Factur-X n'en sait rien, chaque ligne reste une
  ligne ;
- la **remise de ligne en montant** (BG-27 : BT-136 et son motif BT-139), à
  côté du rabais unitaire BT-147 ;
- les **motifs des remises et frais de document** (BG-20, BG-21), rangés par
  la clé de leur part dans la ventilation.

Une ligne qui porte une BG-27 doit tomber juste au centime :
`BT-131 = arrondi(BT-129 × BT-146) − BT-136`, l'arrondi pris avant la
soustraction (`facturx-arithmetic.ts`). Une ligne sans BG-27 n'y est pas
soumise : le HT d'un bon tiré d'une étiquette TTC s'écarte par conception du
produit quantité × prix net (tolérance R120).

### 5.1 La conversion des pièces v1

La facture légale est le PDF/A-3 archivé (`document_key`,
`document_sha256`) ; les colonnes du corps sont la copie qui sert à le
rendre. Les pièces v1 se convertissent **une fois** en v2 (décidé par Hugo
le 2026-12-03), **depuis le back-office** (décidé par Hugo le 2026-12-04),
page Comptabilité › Conversion des factures, sous la ressource
`invoicing_v1_conversion`. **Elle est faite** : 16 pièces converties le
2026-12-04 (§ 9.1). Le nettoyage (B8) retire la page, ses routes
(`admin/accounting/v1-conversion`), ses cas, le canal du calendrier
(`invoicing/channels/calendar/`) et son implémentation au commerce, l'outil
`invoicing:convert-v1` et tout `legacy-v1/` ; la ressource passe aux
ressources retirées. Les faits `invoice.v1_conversion_opened` et
`invoice.body_converted` restent lisibles au journal du staff : plus rien
ne les émet. Ce qui suit décrit ce qu'elle a fait.

Pour chaque pièce `body_version = 1`, l'essai et la conversion traduisent,
rendent en mémoire et prouvent :

1. **`sha`** — le rendu du corps converti a l'empreinte du document archivé ;
2. **`contenu`** — sinon, les deux PDF décompressés ont les mêmes flux de
   contenu, le même XML Factur-X, le même XMP ; seules peuvent différer la
   compression et les données d'une image de mêmes dimensions et même mode
   (le logo) ;
3. **`sans_document`** — une pièce jamais rendue est convertie sans preuve
   d'archive, et nommée comme telle.

**Une seule pièce non prouvée, et rien n'est écrit** : la conversion
reprouve tout avant d'écrire, efface l'essai et nomme la pièce. Un logo de
proportions différentes depuis l'émission donne « non prouvée — logo
changé » ; le geste de sortie : la page propose le logo ressorti du PDF
archivé (`GET admin/accounting/v1-conversion/:invoiceId/logo`), on le
dépose sur la fiche de la société, on relance l'essai, on convertit, puis
on remet le nouveau logo — hors des heures d'émission du § 9, car tout
document rendu entre-temps garde l'ancien logo pour toujours.

La conversion écrit **toutes les pièces dans une seule transaction** (30 s
au plus, un dépassement est un refus nommé) : chaque corps sous
`body_version = 1` (une pièce déjà convertie annule tout), sa ligne au
journal `invoice_body_conversion` (migration
`20261203160000_la_conversion_des_pieces_v1`, sans auteur ni donnée
personnelle), et un fait `invoice.body_converted` par pièce au journal
d'activité, qui porte l'auteur. La même migration remplace
`invoice_immutable` par une version qui admet **un seul** geste : la
transaction a posé `SET LOCAL lfd.invoice_body_conversion = 'v1-to-v2'`,
la pièce passe de 1 à 2, et rien d'autre que `lines` et `body_version` ne
change. Le nettoyage rend à `invoice_immutable` sa forme stricte : sous ce
réglage, une mise à jour est refusée comme toute autre. Le journal reste,
c'est la trace de ce qui a été fait à chaque pièce ; la ligne d'état de la
conversion (`invoice_v1_conversion_run`, migration
`20261204100100_l_etat_de_la_conversion_v1`) reste aussi en base,
déclarée au schéma et inerte.

## 6. Ce qui traverse en base

- **Vers `legal_entities`** : rien.
- **Vers `invoice`**, six clés étrangères depuis l'application,
  `ON DELETE RESTRICT`, inscrites et datées dans
  `prisma-model-ownership-debt.json` (`foreignKeys`) :
  `invoiceOrder`, `invoiceMonthlyOutcome`, `cardInvoiceOutcome`,
  `refundCredit.creditNote`, `periodQuote`,
  `collectionBatchLineInvoice`. Celle du journal Chorus est interne au bloc. Une pièce ne se supprime jamais ; en
  contrepartie, `invoice.id` et `invoice.type` ne changent pas.
- `lint:prisma-model-ownership` compte les clés déclarées qui traversent un
  propriétaire : une nouvelle sans entrée échoue, une entrée qui ne
  traverse plus aussi.

## 7. Les portes qui tiennent le bloc

`context-boundaries` (la matrice), `prisma-model-ownership` (tables,
relations suivies, SQL écrit, clés déclarées), `journal-tracked`,
`durable-cross-block` (l'application écoute `invoice.issued` par un
`@DurableHandler` ; `TransmitPublicInvoice` l'écoute dans son bloc), et le test de la porte unique (§ 2.2).

## 8. L'outil de comparaison

`pnpm tool invoicing:compare <ref>` (`dev-toolbox/invoicing/invoicing-compare.mjs`)
fait un worktree de `<ref>` (un commit qui porte la spec
`test/invoicing-compare.e2e-spec.ts`, à partir de `7155adc81`), recrée les
bases de test des deux côtés (le `setup` ne remet pas à zéro une base
existante), émet le même jeu de factures des deux côtés le même jour, et
compare chaque PDF à l'octet ; une différence est dépliée (flux, XML
Factur-X). Le jeu couvre la facture du mois à plusieurs bons, le
remplacement, la livraison offerte sans libellé, les remises, une
correspondance sur deux pages, la facture carte acquittée, l'avoir et le
payeur public au virement.

La spec et ses fabriques (`invoicing-compare-scene.ts`,
`invoicing-compare-cases.ts`, `order-factory.ts`, `served-order.ts`,
`factories.ts`) sont figées : une fabrique changée d'un seul côté ferait
une fausse différence. Un changement qui doit les toucher recommence la
comparaison depuis son propre commit. Une comparaison ne franchit pas
minuit.

## 9. Ce qui reste à faire

### 9.1 Le déploiement, en quatre temps — faits tous les quatre

**Le calendrier d'émission** (relu en production le 2026-12-03) : une
clôture émet ses factures **la veille à 23 h 55**, et le lot de
prélèvement se dépose le jour de la clôture avant 13 h 45. En décembre
2026 : clôtures hebdomadaires les lundis 7, 14, 21 et 28 (factures les
dimanches à 23 h 55), clôture mensuelle le 1er janvier 2027 (factures le
jeudi 31 décembre à 23 h 55). **Aucun déploiement du dimanche soir au lundi
13 h 45, ni le 31 décembre.**

1. ✅ **En production le 2026-12-04** (`dd8480bf0`). **Le préalable** (le code jusqu'au rendu de la v2 compris : bloc vide et
   portes, outil de comparaison, `invoice_reference`, lecteur v2) : il lit
   v1 et v2, n'écrit que v1. Avant lui, `invoicing:convert-v1 --dry-run`
   passe sur la production, sur ordre de Hugo. Sans lui, l'image d'avant
   recevrait `invoice.issued` d'une pièce v2, échouerait à la lire, et
   l'e-mail « Votre facture » ne partirait jamais (l'abonné acquitte puis
   avale).
2. ✅ **En production le 2026-12-04** (`bc4a2c5c1`, avec la page de conversion). **Le reste** (émission v2, porte unique, lectures nommées, déménagement) :
   l'image du préalable lit les pièces v2 et écrit déjà
   `invoice_reference`. Sa migration pose l'exception de conversion.
3. ✅ **Faite le 2026-12-04 à 11 h 53** : 16 pièces (`FA-CRZ-2026-000001` à `000016`), toutes prouvées à l'octet, essai en 9 s ; plus aucune pièce v1. **La conversion (C)**, depuis le back-office (Comptabilité › Conversion des factures, § 5.1), sur ordre de Hugo, une fois le second déploiement
   stable, depuis le back-office : l'essai à sec, puis « Convertir ». Preuve : plus aucune pièce
   `body_version = 1`, chacune comparée à son document.
4. ✅ **Le nettoyage (B8)** — en production le 2026-12-04 (`83bf92bd2`). Déploiement ordinaire (hors des
   heures d'émission ci-dessus). Migration
   `20261204140000_le_nettoyage_des_pieces_v1` (retour arrière manuel :
   `prisma/rollback/` du même nom) : elle échoue s'il reste une pièce
   `body_version = 1` en renvoyant à Comptabilité › Conversion des factures
   (image d'avant le nettoyage), puis pose `CHECK invoice_body_version_v2`,
   rend `invoice_immutable` stricte et retire `invoice_reference_from_order`.
   Le journal de conversion et la ligne d'état restent. Le code v1
   (traducteur, lecture et types v1, mots figés, `legacy-v1/`, l'outil
   `invoicing:convert-v1`) et la conversion au back-office (routes, cas,
   canal du calendrier, écran, ressource retirée) sont supprimés. La preuve
   par le contenu survit comme outil de test de la fixture v2
   (`documents/infrastructure/__tests__/pdf-proof.ts`). Preuve :
   `test/invoice-v1-cleanup-migration.e2e-spec.ts` (la migration refuse une
   base qui a une pièce v1, passe sur une base toute v2 ; une pièce v1 et
   une mise à jour sous le réglage de conversion sont refusées).

**Ce que l'image du préalable rend est ce que rendra l'image finale** : le
PDF d'une pièce v2 est gardé pour toujours (`keepOnce` refuse d'écraser des
octets différents). Aucun changement ne touche au rendu d'une pièce v2 sans
un déploiement de plus.

**Le retour arrière** du second déploiement est un retour à l'image du
préalable, qui lit les pièces v2 ; celui du préalable revient à l'image
d'avant tant qu'aucune pièce v2 n'existe. Si l'on revient au préalable
**après** la conversion, il écrit de nouveau des pièces v1 : la conversion
se relance avant B8.

**Ce qui fige le rendu jusqu'à la conversion** : `pdfkit` épinglé exact,
l'empreinte des polices gardée par un test, Node 22 jusqu'à B8.

### 9.2 Les autres restes

- **Le retrait des déclencheurs de transition** (§ 3.1) : bâti sur
  `feat/listes`, à déployer.
- **Les payeurs passés au virement** : « à rapprocher » rend toutes leurs
  factures, et la mesure est journalisée ; le meilleur moyen de la borner
  reste ouvert (§ 3.1, « Les payeurs passés au virement »).
- **`partyRefusals`** est encore publié par `channels/requests/`, pour le
  spécimen de l'application (`invoice-from-dossier.ts`) : à remplacer par
  `IssuanceReadiness` ou par le spécimen du bloc.
- **Un fichier dépasse 300 lignes** : `invoice/domain/entities/invoice.ts`
  (302).
- **Hors de l'étape** : le prélèvement (étape 4 de la carte), le logo figé
  par pièce (il demande une clé versionnée dans `legal-entities`), l'abonné
  « Votre facture » qui avale ses erreurs (`sendLogged`, rien ne relance),
  un schéma Postgres `invoicing`.

La facture libre ([`plan-facture-libre.md`](plan-facture-libre.md)) se
bâtit sur ce bloc, comme une source de l'application (étape 3 de la carte).
