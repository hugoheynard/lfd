# Plan — le numéro de commande externe

> 🔨 Plan du 2026-12-01, en cours de bâti, demandé par Hugo : « certains comptes pros nous
> envoient des bons de commande de leur logiciel et nous donnent un numéro de
> commande ». Touche la **facture** : contredit par `vitruve` avant d'être
> soumis (CLAUDE.md § 9 bis).

# Partie 1 — En simple

## Pourquoi ce numéro existe

**Pour s'adapter aux clients qui ont leur propre système de commande.**
Certains pros (une chaîne, un groupe, un établissement équipé d'un logiciel
d'achats) ne nous commandent pas « à leur façon » mais à la façon de leur
logiciel. Celui-ci émet un bon de commande avec **son** numéro
(« PO-2026-0778 ») et l'enregistre comme une dépense attendue.

À réception de nos documents, le client **repointe** : il rapproche chaque
livraison et chaque facture de son bon de commande, souvent à l'aide du
logiciel ou d'un outil automatique. Sans son numéro sur nos papiers, il doit
retrouver à la main quelle commande de chez nous correspond à quel bon de
chez lui. C'est lent, source d'erreurs, et ça retarde le paiement : une
facture qu'on ne sait pas rapprocher reste en attente.

Notre numéro de commande (ORD-…) reste la référence chez nous. Le numéro
externe est **le sien**, qu'on recopie partout où il en a besoin pour
repointer, sans rien changer à notre façon de travailler.

## Ce que ça fait

On recopie le numéro du client partout où la commande est écrite.

```mermaid
flowchart LR
  R["Fiche client<br/>☑ ce client donne un n° de commande<br/>☑ concerne aussi ses sites<br/>sauf Chalet B"] --> S["Saisie de la commande<br/>boutique ou équipe<br/>champ « Votre référence de commande », facultatif"]
  S --> O["La commande<br/>ORD-1042 · externe PO-778"]
  O --> M["E-mail de confirmation"]
  O --> B["Bon de commande du client"]
  O --> F["Feuille de la commande au fournil"]
  O --> L["Bon de livraison"]
  O --> I["Facture du mois<br/>+ page de correspondance des bons"]
```

- **Un réglage par client**, sur sa fiche : « Ce client donne un numéro de
  commande ». Sur un compte principal qui a des sites, une seconde case
  « Concerne aussi ses sites » fait **hériter** tous ses sites, y compris
  ceux qu'il ouvrira plus tard. Un site peut déroger (oui ou non pour lui
  seul), dans la liste des sites. Le champ étant facultatif, l'afficher en
  trop gêne moins que l'oublier (Hugo, 2026-12-01).
- **Le champ n'apparaît que là où le réglage est coché.** Il est
  **facultatif** : une commande sans numéro passe comme aujourd'hui.
- **Un système à part** (Hugo, 2026-12-01). Il ne partage rien avec le
  numéro d'engagement des organismes publics (Chorus) : un client peut avoir
  l'un, l'autre, ou les deux. Le numéro externe **ne découpe jamais** la
  facture.
- **Le numéro se recopie** sur l'e-mail de confirmation, le bon de commande
  du client, la feuille de la commande au fournil, le bon de livraison, la
  fiche commande du back-office, le détail de la commande en boutique et la
  facture.
- **La facture du mois** garde sa première page telle qu'aujourd'hui. Elle
  gagne une **page de correspondance des bons**, en annexe : une ligne par
  bon, avec sa date, notre commande, son BL, **le numéro du client** et son
  HT. Les bons sont regroupés par numéro du client, avec un sous-total par
  numéro (c'est le montant que son logiciel attend en face de chaque bon de
  commande). Le total de la page est le HT de la facture. On n'empile rien
  sur la facture elle-même (décidé par Hugo le 2026-12-01).
- **Corriger le numéro** est possible, pour l'équipe comme pour le client
  (depuis « Mes commandes »), tant que la
  comptabilité n'a pas pris la commande (facture, lot de prélèvement ou
  règlement). Après, la facture l'a figé. Un BL déjà remis prend une
  nouvelle version qui porte le bon numéro.
- **Une commande qui naît d'une autre garde son numéro** : le complément
  (article en plus, remplacement) et le reliquat reprennent celui de la
  commande d'origine.

### La page de correspondance des bons

Dernière page du PDF, après les totaux et les mentions :

```
Correspondance des bons — facture F-2026-11-0042                    page 2/2

Votre référence PO-2026-0778
  Reçue le     Notre commande   Bon de livraison                     HT
  04/11/2026   ORD-1042         BL-1042-1                      231,50 €
  12/11/2026   ORD-1050         BL-1050-1                      180,80 €
                                         Sous-total              412,30 €

Votre référence PO-2026-0791
  19/11/2026   ORD-1063         BL-1063-1                      198,00 €
                                         Sous-total              198,00 €

Sans référence
  26/11/2026   ORD-1071         BL-1071-1                       54,10 €
                                         Sous-total               54,10 €

                                         Total HT de la facture    664,40 €
```

La page n'existe que sur une facture dont au moins une commande porte un
numéro externe. Les autres factures ne changent pas. La ligne « Commandes :
… » de la première page reste comme aujourd'hui.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-01)

- **Aucun numéro externe** : `purchaseOrder` et `poNumber` ne donnent rien
  dans `apps/`, `packages/` ni `documentation/`. `customerReference` existe
  avec un autre sens (`accounting/domain/value-objects/rum.ts:66`) : le nom
  neuf est donc `externalOrderNumber`, jamais « référence client », qui
  désigne déjà l'encart en tête du dossier société.
- **L'engagement budgétaire** (Chorus, `plan-clients-publics-chorus.md`,
  § 6 quater) est le modèle à copier pour la mécanique, **pas** pour les
  données :
  - colonnes `orders.budget_commitment_number` et `_service_code` ;
  - geste de correction à part, `CorrectOrderBudgetCommitmentHandler`
    (verrou de la ligne `orders`, `AccountOrderEngagementReader`, fait au
    journal) ;
  - service boutique `cart/budget-commitment.service.ts` et `confirmation-page` ;
  - back-office `commandes/budget-commitment-dialog/` et
    `order-budget-commitment-card/`.

  Il **découpe** la facture : (payeur, mandat, numéro, code service) est la
  clé de `invoice_monthly_outcome`. Le numéro externe n'entre dans aucune
  clé.

- **Le papier de la commande** : `ClientSheet` (`@lfd/contracts`) est lu
  par l'e-mail de confirmation (`mail/templates/mail-templates.ts`,
  `recapRows`), par le bon de commande du client
  (`orders/domain/services/order-sheet-pdf.ts`) et par le BL
  (`delivery-notes/application/services/delivery-note-documents.ts`,
  `orderPartsOf` → `clientSheetOf`). Un champ dans `ClientSheet` atteint
  les trois.
- **Le fournil** : la feuille d'une commande (`production/shared/print/
domain/services/atelier-sheet-pdf.ts`) lit `ProductionOrderSnapshot.
sheetDetails`. Celui-ci vient de `OrderSheetDetails`, déclaré par la
  production (`production/channels/commerce/day-orders.reader.ts:99`) et
  servi par le commerce (`prisma-day-orders.source.ts`). Il est **figé à
  l'arrêt du plan** (`production-order-sheet.columns.ts`). La fiche d'atelier
  (`/fournil`) est par produit et ne nomme aucune commande : elle n'est pas
  concernée.
- **La facture du mois** : ses lignes sont regroupées par produit, prix et
  taux, avec **Σ des `lineTotalCents` des bons** (F6,
  `bons-et-facture-concordants.md`). Chaque bon arrive figé
  (`InvoiceableOrder.frozen: FrozenInvoiceOrder`, avec ses lignes, ses
  remises, ses frais et son bon d'achat). Les commandes ne sont citées que
  par la ligne de référence (`facturx-mentions.ts`, `ordersText`), sur le
  PDF et en note BG-1. `invoice_order` fige par bon sa réception, ses BL et
  sa livraison offerte ; le déclencheur `invoice_order_immutable` tient ces
  colonnes.
- **Les sites** : un site est une `Company` (`sous-comptes.md`, § 1), et
  une commande porte `company_id` = le site qui commande.

## 2. Décisions

- **X1 — Le réglage est par société qui commande, et les sites héritent**
  (Hugo, 2026-12-01). Table du contexte `account`,
  `company_external_order_number` : `company_id` (PK), `enabled` (la valeur
  propre de la société), `sites_inherit` (sur un principal seulement :
  « concerne aussi ses sites »), `recorded_at` et la trace de l'agent.
  La valeur effective d'une société se lit dans cet ordre :
  1. sa propre ligne, si elle en a une (pour un site, c'est une
     **dérogation**) ;
  2. sinon, `sites_inherit` de son principal, **au moment de la lecture**
     (héritage vivant, profondeur 1) : un site ouvert plus tard suit ;
  3. sinon, non.
     _Pourquoi l'héritage plutôt qu'un choix site par site_ : la référence est
     facultative à la commande. Un champ affiché et laissé vide ne bloque
     personne ; un champ absent oblige à rappeler l'équipe.
- **X2 — Un geste**, `SetExternalOrderNumberScope { companyId, own,
sitesInherit, siteOverrides: { siteId, enabled | null }[] }` (staff,
  droit de la fiche client en écriture). `null` rend le site à
  l'héritage. Il refuse un site qui n'est pas un site de ce principal, et
  `sitesInherit` sur une société qui a un principal. Rejoué à l'identique,
  il n'écrit rien. Sur un site, l'écran du site règle sa dérogation.
- **X3 — La commande porte le numéro** : colonne
  `orders.external_order_number`, nullable, `NULL` = aucun. Value object
  `ExternalOrderNumber` : texte rogné, de 1 à 50 caractères imprimables,
  sans retour à la ligne. Aucune unicité : un même bon du client peut
  couvrir plusieurs livraisons.
- **X4 — Le numéro se saisit à la passation**, par les deux portes qui
  prennent l'engagement aujourd'hui : la boutique
  (`place-order.handler.ts:192`) et la saisie de l'équipe
  (`staff-order-placement.ts:141`, qui sert aussi « à la place du
  client »). `PlaceShopOrder` n'a pas de société et ignore le champ. Le
  handler lit le réglage de la société qui commande par un port étroit
  déclaré dans `orders` (`ExternalOrderNumberPolicy`, implémenté par
  `account`). Si le réglage est **décoché**, un numéro envoyé est refusé
  (« Ce client n'a pas de numéro de commande externe : cochez-le sur sa
  fiche »), pour que rien ne se perde en silence. Coché, le champ vide
  passe.
- **X5 — Corriger le numéro est un geste à part**, de l'équipe ou du
  client (Q3), comme E3′ : commande
  `CorrectExternalOrderNumber`. On le fait sous le verrou de la ligne
  `orders`, refusé dès que la comptabilité a engagé la commande
  (`AccountOrderEngagementReader`), avec un fait au journal
  `order.external_number_corrected`. Effacer est permis, même réglage
  décoché. Ajouter demande le réglage coché.
- **X6 — Les papiers** : `ClientSheet.externalOrderNumber: string | null`.
  - E-mail de confirmation et e-mail de modification : une ligne « Votre référence de commande » en tête du récapitulatif (clé de texte neuve, `pnpm tool
mail-copy:digest`).
  - Bon de commande du client et BL : une ligne sous la référence, « Votre référence de commande : PO-778 ».
  - Feuille de la commande au fournil :
    `OrderSheetDetails.externalOrderNumber`, colonne neuve
    `production_order.external_order_number`, à côté de `trade_name … recurring`
    (`production-order-sheet.columns.ts`), figée à l'arrêt comme le
    reste. **Limite assumée** : un numéro corrigé après l'arrêt ne
    réimprime pas la feuille (il ne change pas la fabrication). Le BL et
    la facture, eux, lisent la commande.
  - La planche des documents (`pdf-specimens`) montre un numéro sur chaque
    exemple concerné.
- **X7 — Les écrans** : fiche commande du back-office (carte « N° de
  commande externe », modifiable tant que non facturée), liste des
  commandes (recherche par numéro externe : le client appelle avec **son**
  numéro), détail de la commande en boutique, page de confirmation.
- **X8 — La facture du mois fige le numéro par bon** : colonne
  `invoice_order.external_order_number`, nullable, posée à l'INSERT et
  tenue par `invoice_order_immutable`, plus le HT du bon (`pretax_cents`, X9). Une facture
  rendue une fois (`document_sha256`) se relit à l'identique.
- **X9 — La page de correspondance des bons** (Hugo, 2026-12-01 : une page
  à part plutôt que d'empiler sur la facture). Dernière page du PDF, après
  les totaux et les mentions ; la première page ne change pas. Une ligne par
  bon (date de réception, notre commande, BL, HT), regroupée par numéro du
  client dans l'ordre de la première commande, « Sans numéro » en dernier,
  un sous-total par numéro et le total HT de la facture en pied. Le **HT
  net du bon** (lignes, moins remises, plus frais) est **lu sur le calcul
  qui facture** (la même fonction qui produit les lignes et les remises de
  la facture, pas un second calcul) ; le total de la page est le HT de la
  facture, et un test le tient. **Si l'égalité ne peut pas tenir** (une
  remise de période qui n'appartient à aucun bon, par exemple), la page ne
  porte pas de montant, seulement la correspondance. Pas de chiffre qui ne
  retombe pas sur le total. La page s'imprime seulement quand un bon porte
  un numéro externe ; le PDF/A-3 de Factur-X l'admet comme n'importe quelle
  page de plus.
- **X10 — Factur-X** : la note des commandes (`ordersText`) cite le numéro
  du client entre parenthèses, « ORD-1042 (votre référence PO-778, reçue le …) ».
  **BT-13 va d'abord à l'engagement public.** Sans engagement, il porte
  la référence du client quand la pièce n'en a qu'une : une facture
  **carte** (un bon ; jamais un organisme public, qui ne paie pas par
  carte), ou une facture du mois dont tous les bons portent la même
  référence (Q2). Elle passe par un champ **distinct** de l'état de la facture
  (`InvoiceState.externalOrderNumber`). `headerAgreement` le lit quand
  l'engagement est absent. Le dépôt Chorus ne lit que l'engagement et
  n'est pas touché.
- **X11 — Rien n'est rattrapé** : une commande passée avant n'a pas de
  numéro, et une facture déjà émise ne change pas.

### Après contradiction (`vitruve`, 2026-12-01) — ce qui précise X1 à X11

- **X12 — L'émission relit le numéro sous le verrou** (bloquant). Elle lit
  les bons hors transaction, puis prend le verrou des lignes `orders`
  (`live-invoice-group.ts`). Une correction X5 qui passe entre les deux
  ferait figer l'ancien numéro sur `invoice_order`, que plus rien ne
  corrige. `liveGroupUnderLock` relit donc les numéros externes avec les
  annulations et les engagements, et le bon part avec la valeur relue. Le
  numéro n'entre dans aucune clé : il ne sort jamais un bon du groupe. Un
  test de course, comme celui de E4″. La facture carte suit la même règle.
- **X13 — Le HT d'un bon est une fonction, et l'égalité un invariant.** Le
  HT de la facture est déjà une somme bon par bon : les lignes, les remises
  bornées, le bon d'achat, le port et la surtaxe se découpent par bon, et
  `draftOf` ne passe que les bons figés. Rien n'existe au niveau de la
  facture seule. Le calcul est aujourd'hui privé
  (`recomposedTotalCents`, `invoice-order-consistency.ts:35`) : on en
  extrait `orderPretaxCents`, qui sert aux deux usages (une seule
  arithmétique). `Invoice.issue` refuse une pièce dont Σ `pretax_cents` ne
  vaut pas la base imposable, à côté d'`assertTotals`. **Le repli « sans
  montant » de X9 est retiré** : il ne décidait rien.
- **X14 — L'héritage.** Le complément (article en plus, remplacement,
  `delivered-supplement-judge.ts:222`, qui hérite déjà de l'engagement) et
  le reliquat converti (`convert-backorder.handler.ts:130`) reprennent le
  numéro de la commande d'origine, sans passer par le refus X4. Sans quoi
  le complément d'ORD-1042 tomberait dans « Sans numéro ». Les paniers
  récurrents restent la question Q1.
- **X15 — Le BL corrigé prend une version.** Le BL client est composé et
  rangé à chaque montée de contenu (`delivery-note-version-recorder.ts`).
  Une correction X5 après la remise enregistre une version neuve avec la
  cause `external_number_corrected`, ajoutée au CHECK
  `delivery_note_version_cause_known` par la migration de N4. Le client
  qui repointe reçoit donc un BL qui dit le bon numéro, et la version
  d'avant reste lisible. _Pourquoi pas refuser X5 après la remise_ : un
  numéro manquant se découvre souvent à la livraison, comme pour
  l'engagement.
- **X16 — Les empreintes ne bougent pas pour une commande sans numéro.**
  - L'empreinte du devis de période (`period-quote-fingerprint.ts`) et
    celle des tirages du fournil (`printed-order-fingerprint.ts`) ne
    prennent le numéro **que s'il est présent**, comme `optionsOf`. Sans
    cela, chaque devis en attente lèverait
    `PeriodQuoteCommitmentOutdatedError`, et chaque commande déjà tirée
    serait marquée « Modifiée ».
  - X5 refuse une commande qui attend son numéro d'engagement sur un devis
    de période (`QuotedOrdersReader.awaitingQuoteOf`), comme E3′.
  - Les versions du plan ne portent pas `sheetDetails` : rien à faire.
- **X17 — L'avoir porte les numéros, jamais le HT par bon.** Il recopie
  les bons de la facture (`creditedOrdersOf`). Un HT par bon hérité serait
  faux sur un avoir partiel : `pretax_cents` vaut `NULL` sur un avoir, et
  sa page de correspondance ne donne que les numéros.
- **X18 — Le papier.**
  - Le champ va sur `SheetCommon` (`packages/contracts/src/order-sheet.ts`),
    lu par la feuille du client et celle de l'équipe.
  - Au fournil, il y a aussi l'en-tête du dossier envoyé
    (`dossier-sheet-head.ts`) et la fiche de production du back-office,
    qui promettent « le même papier que l'écran ».
- **X19 — Le réglage.**
  - X2 écrit un fait au journal (`company.external_order_number_set`).
  - La dérogation d'un site est sa propre ligne ; la retirer rend le site
    à l'héritage. Sans ligne et sans héritage, c'est non.
  - La colonne de trace entre au registre RGPD (porte 42) ; les textes de
    la boutique passent par `copy:digest` (porte 43).

## 3. Données (migrations additives)

| Table                           | Colonne                                                       | Défaut                 |
| ------------------------------- | ------------------------------------------------------------- | ---------------------- |
| `company_external_order_number` | neuve : `company_id`, `enabled`, `recorded_*` (registre RGPD) | —                      |
| `orders`                        | `external_order_number TEXT NULL`, CHECK de longueur          | `NULL`                 |
| `production.production_order`   | `external_order_number TEXT NULL`                             | `NULL`                 |
| `invoice_order`                 | `external_order_number TEXT NULL`, `pretax_cents INT NULL`    | `NULL` (pièce d'avant) |

Retour arrière : N1 à N4 se défont par un script
`prisma/rollback/*.sql`, comme les migrations voisines, tant que les
colonnes valent `NULL`. **N5 devient irréversible à sa première facture
émise** : le PDF se rend après l'émission, hors transaction, et relit
`invoice_order` (`invoice-document-renderer.ts`). Retirer la colonne
casserait le rendu d'une pièce en attente et effacerait une donnée de
facture. Le déclencheur `invoice_order_immutable` refuse déjà tout
`UPDATE` d'une ligne de `invoice_order` (`20261008190000_la_facture_emise`) :
il tient les deux colonnes neuves sans changement, comme pour la livraison
offerte.

## 4. Lots

| Lot | Contenu                                                                                                              | Qui           |
| --- | -------------------------------------------------------------------------------------------------------------------- | ------------- |
| N1  | Le réglage : table, geste X2, lecture, port `ExternalOrderNumberPolicy` ; carte de la fiche client (cases et sites)  | back + BO     |
| N2  | La commande : colonne, VO, refus X4 aux deux portes, héritage X14, geste X5, fait au journal ; `SheetCommon`, vues   | back          |
| N3  | La saisie : champ boutique (panier, confirmation, détail), saisie de l'équipe, carte de la fiche commande, recherche | boutique + BO |
| N4  | Les papiers : e-mails, bon du client, BL et sa version X15, feuille et dossier du fournil, planche des documents     | back          |
| N5  | La facture : `invoice_order` figé, page de correspondance X9, note X10, BT-13 de la facture carte                    | back          |

N1 → N2 → (N3 ∥ N4) → N5. N5 seul touche l'argent. `packages/contracts`
bouge dès N2 : les tests se lancent alors à la racine.

## 5. Tests

- **Domaine** : `ExternalOrderNumber` (bornes, rognage, retours à la
  ligne) ; le geste X2 (site étranger refusé, rejeu muet) ; X4 (décoché et
  numéro = refus, coché et vide = accepté) ; X5 (facturée = refus, effacer
  décoché = accepté).
- **Facture** : deux numéros, trois bons et un bon sans numéro → trois
  groupes sur la page de correspondance et **Σ = HT de la facture**, avec remise de
  panier, frais de livraison et bon d'achat ; aucune commande numérotée →
  aucune page de plus ; le PDF rendu deux fois donne les mêmes octets ; le XML
  passe le Schematron et le XSD.
- **E2E** : principal coché avec un site sur deux → la boutique du site
  coché accepte le numéro, celle de l'autre site le refuse ; le numéro
  traverse la passation, le BL et la facture du mois ; la correction est
  refusée après émission.
- **Papiers** : un numéro de 50 caractères tient sur une ligne du bon, du
  BL et de la feuille du fournil.

## 6. Questions pour Hugo

- **Q1 — Les paniers récurrents** (tranché par Hugo le 2026-12-01). Une
  échéance se passe toute seule : la commande naît **sans** numéro, et
  l'équipe ou le client l'ajoute ensuite (X5). Un numéro posé sur le panier
  et recopié sur chaque échéance pourra venir plus tard, pour les bons de
  commande permanents.
- **Q2 — La référence de commande lue par les logiciels (BT-13)**
  (tranché par Hugo le 2026-12-01 : oui). Le fichier Factur-X n'a qu'une
  case structurée « référence de commande de l'acheteur », que le logiciel
  du client lit tout seul. Quand **tous** les bons d'une facture du mois
  portent la même référence et qu'aucun engagement Chorus n'est posé, elle
  y va. Sinon la case reste vide (ou à l'engagement), et les références
  sont dans la note et sur la page de correspondance. Le même client peut
  donc avoir la case remplie un mois et vide le suivant, selon ses bons.
- **Q3 — Le client corrige lui-même** (tranché par Hugo le 2026-12-01 :
  oui). Depuis « Mes commandes », un membre de la société qui a passé la
  commande ajoute, change ou efface le numéro. Les règles sont celles de
  X5 (verrou, refus dès que la comptabilité a pris la commande, BL
  re-versionné, fait au journal qui nomme l'auteur), et le mur tenant porte
  `company_id` dans la requête. Le champ n'apparaît que si le réglage est
  coché pour cette société.
- **Q4 — Le libellé** (Hugo, 2026-12-01 : « ça risque de se mélanger avec
  nos identifiants »). Nos documents disent déjà « Commande n° ORD-1042 »,
  « BL-1042-1 », et notre PDF s'appelle « bon de commande ». « Votre n° de
  commande » ou « votre bon de commande » se confondraient avec eux.
  Proposé :
  - côté client : **« Votre référence de commande : PO-2026-0778 »** ;
  - côté équipe : **« Réf. de commande donnée par le client »** (Hugo,
    2026-12-01) ;
  - jamais « référence client », qui désigne déjà l'encart en tête du
    dossier société.
