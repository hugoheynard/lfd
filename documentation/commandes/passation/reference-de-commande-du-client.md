# La référence de commande donnée par le client

> **Doc d'état**, écrite le 2026-12-01 à partir du code bâti le même jour
> (commits `1b9022773` à `158bda968`), **déployée en production le
> 2026-12-01** (les cinq migrations appliquées). Elle remplace
> le plan « numéro de commande externe » (supprimé ; il reste dans
> l'historique git, avec les objections de `vitruve`). Touche la **facture** :
> tout changement de conception repasse par `vitruve` (CLAUDE.md § 9 bis).

# Partie 1 — En simple

## Pourquoi cette référence existe

**Pour s'adapter aux clients qui ont leur propre système de commande.**
Certains pros (une chaîne, un groupe, un établissement équipé d'un logiciel
d'achats) ne nous commandent pas « à leur façon » mais à la façon de leur
logiciel. Celui-ci émet un bon de commande avec **sa** référence
(« PO-2026-0778 ») et l'enregistre comme une dépense attendue.

À réception de nos documents, le client **repointe** : il rapproche chaque
livraison et chaque facture de son bon de commande, souvent à l'aide du
logiciel ou d'un outil automatique. Sans sa référence sur nos papiers, il
doit retrouver à la main quelle commande de chez nous correspond à quel bon
de chez lui. C'est lent, source d'erreurs, et ça retarde le paiement : une
facture qu'on ne sait pas rapprocher reste en attente.

Notre numéro de commande (ORD-…) reste la référence chez nous. La référence
du client est **la sienne** : on la recopie partout où il en a besoin pour
repointer, sans rien changer à notre façon de travailler. Elle ne partage
rien avec le numéro d'engagement des organismes publics (Chorus) : un client
peut avoir l'un, l'autre, ou les deux.

## Ce que ça fait

```mermaid
flowchart LR
  R["Fiche client<br/>☑ donne une référence de commande<br/>☑ concerne aussi ses sites<br/>sauf Chalet B"] --> S["Saisie<br/>boutique ou équipe<br/>champ facultatif"]
  S --> O["La commande<br/>ORD-1042 · réf. PO-778"]
  O --> M["E-mail de commande"]
  O --> B["Bon de commande"]
  O --> F["Feuille du fournil"]
  O --> L["Bon de livraison"]
  O --> I["Facture du mois<br/>+ page de correspondance"]
```

- **Un réglage par client**, sur sa fiche : « Ce client donne une référence
  de commande ». Sur un compte principal, la case « Concerne aussi ses
  sites » fait **hériter** tous ses sites, y compris ceux qu'il ouvrira plus
  tard. Un site peut déroger (oui ou non pour lui seul), ou revenir
  « Comme le principal ». La référence étant facultative, un champ affiché
  en trop gêne moins qu'un champ oublié (Hugo, 2026-12-01).
- **Le champ n'apparaît que là où le réglage vaut oui** : au panier de la
  boutique, à la saisie de l'équipe (comptoir compris). Il est
  **facultatif** ; une commande sans référence passe comme avant.
- **La référence se recopie** sur l'e-mail de commande et de modification,
  le bon de commande, le BL, la feuille de la commande au fournil, la fiche
  commande du back-office, la liste des commandes (qui la cherche),
  « Mes commandes » et la facture.
- **Elle se corrige**, par l'équipe ou par le client depuis « Mes
  commandes », tant que la comptabilité n'a pas pris la commande (facture,
  lot de prélèvement ou règlement). Un BL déjà émis prend une nouvelle
  version qui la porte.
- **Une commande qui naît d'une autre la garde** : le complément (article en
  plus, remplacement) et le reliquat reprennent celle de leur origine.
- **La facture du mois** garde sa première page ; la ligne « Commandes : … »
  cite la référence entre parenthèses. Elle gagne une **page de
  correspondance des bons**, seulement si un bon porte une référence.

### La page de correspondance des bons

Sa propre page, après les totaux et les mentions, avant l'annexe bancaire :

```
Correspondance des bons — facture F-2026-11-0042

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

Le total de la page **est** le HT de la facture : une facture dont les bons
ne retombent pas dessus ne s'émet pas. Sur un avoir, la page donne les
références sans montant.

### Les mots

| Où              | Libellé                                      |
| --------------- | -------------------------------------------- |
| Côté client     | « Votre référence de commande : PO-… »       |
| Côté équipe     | « Réf. de commande donnée par le client »    |
| Page de facture | « Votre référence PO-… », « Sans référence » |

Jamais « n° de commande » (nos ORD-…) ni « bon de commande » (notre PDF) ni
« référence client » (l'encart en tête du dossier société). Constantes :
`EXTERNAL_ORDER_NUMBER_LABELS` (`@lfd/contracts`).

# Partie 2 — Technique

Chemins sous `apps/lfd-api/src/` sauf mention ; `lafoliecoffee/` abrégé.

## 1. Le réglage (contexte `account`)

- **Table** `company_external_order_number` : `company_id` (PK, FK
  `companies`), `enabled` (nullable : la valeur **propre** ; `NULL` = aucune),
  `sites_inherit` (« concerne aussi ses sites », sur un principal
  seulement), trace de l'agent (au registre RGPD). Les déclencheurs
  `record_company_change` la font compter au journal des comptes.
- **La règle**, une fonction pure que la passation et l'écran lisent tous
  deux — `effectiveExternalOrderNumber(own, parentSitesInherit)`
  (`account/domain/services/external-order-number-resolution.ts`) : la valeur
  propre, sinon `sites_inherit` du principal **au moment de la lecture**
  (héritage vivant, profondeur 1), sinon non.
- **Le geste** `SetExternalOrderNumberScope { companyId, own, sitesInherit,
siteOverrides: { siteId, enabled | null }[] }`, agrégat
  `ExternalOrderNumberScope` :
  - `own: null` retire la dérogation d'un **site** ; refusé sur un principal
    ou une société seule (400 `external_order_number.own_required`) ;
  - `siteOverrides[].enabled = null` rend un site à l'héritage depuis le
    principal ; un site absent de la liste n'est pas touché ;
  - refusés : un site d'une autre société (409 `foreign_site`), un site cité
    deux fois (400 `repeated_site`), `sitesInherit` sur un site (409
    `sites_inherit_on_site`) ;
  - rejoué à l'identique, il n'écrit rien ; sinon un fait
    `company.external_order_number_set`. Rien ne se supprime.
- **Routes** : `GET` / `PUT /admin/companies/:companyId/external-order-number`
  (`b2b_companies`), et pour la saisie, sous `b2b_place_order:write`,
  `GET /admin/orders/external-order-number-policy/:companyId` → `{ accepted }`
  (le comptoir n'a pas la fiche client). La boutique lit
  `GET /me/external-order-number` sur la société du contexte.
- **Le port** déclaré par `orders`, `ExternalOrderNumberPolicy.acceptsFor`,
  implémenté par `account` en une requête et relié dans
  `appBootstrap/wiring/lafoliecoffee/external-order-number-policy.module.ts`.

## 2. La commande et la passation (contexte `orders`)

- **Colonne** `orders.external_order_number`, nullable, CHECK
  `orders_external_order_number_shape` (1 à 50 caractères, rognée). Value
  object `ExternalOrderNumber` (refuse aussi les caractères non imprimables).
  Aucune unicité : un bon du client peut couvrir plusieurs livraisons.
- **Deux portes de passation** la prennent, par l'aide commune
  `takeExternalOrderNumber` : la boutique (`place-order.handler.ts`) et la
  saisie de l'équipe (`staff-order-placement.ts`, qui sert aussi « à la place
  du client »). Vide passe toujours ; une référence posée exige le réglage
  (409 `external_order_number.not_accepted`), pour que rien ne se perde en
  silence. `PlaceShopOrder` n'a pas de société et n'en porte pas.
- **L'héritage**, sans le refus : le complément (`supplement()` d'`Order`,
  `delivered-supplement-judge.ts`) et le reliquat converti
  (`convert-backorder.handler.ts`, `StaffPlacementRequest.inherited`)
  reprennent la référence de l'origine, même si le réglage a été décoché
  depuis.
- **Les paniers récurrents** : l'échéance naît sans référence ; l'équipe ou
  le client l'ajoute ensuite (§ 3). Décidé par Hugo le 2026-12-01.
- **Rien n'est rattrapé** : une commande passée avant n'en a pas.
- **Les vues** : `SheetCommon.externalOrderNumber` (feuille du client et de
  l'équipe), `OrderView`, `CustomerOrderView`, `AdminOrderRow`. La recherche
  texte de la liste admin la trouve.

## 3. Corriger la référence

- `CorrectExternalOrderNumber`, agrégat `OrderExternalOrderNumber`, un geste à
  part de la révision (qui refuse dès la préparation, alors qu'une référence
  manquante se découvre souvent à la livraison).
- Sous le verrou de la ligne `orders` ; refusé dès que
  `AccountOrderEngagementReader` dit la commande engagée (409
  `already_invoiced`), ou qu'elle attend son engagement sur un devis de
  période (409 `in_period_quote`). Effacer est toujours permis ; poser exige
  le réglage.
- **Deux auteurs** : l'équipe, `PUT /admin/orders/:orderId/external-order-number`
  (`b2b_place_order:write`) ; le client, `PUT /orders/:id/external-order-number`,
  membre de la société de la commande (`readCompanyStanding`), `company_id`
  dans le `where` du verrou, 404 hors du mur. Les deux en `@Idempotent` (état
  posé, aucun e-mail).
- Fait durable `order.external_number_corrected`, qui nomme l'auteur ; le
  témoin du journal (`OnOrderExternalNumberCorrected`) et la réédition des
  BL (§ 4) l'écoutent.

## 4. Les papiers

- **Une ligne, jamais coupée** : `platform/pdf/paper-one-line.ts` baisse la
  taille au quart de point jusqu'à ce qu'elle tienne ; déterministe.
- **E-mails** : `recapExternalOrderNumber` ouvre le récapitulatif de
  `customer.order-placed` et `customer.order-revised` quand la référence
  existe (`mail/templates/mail-templates.ts`, `recapRows`).
- **Bon de commande et BL** : `order-sheet-pdf-header.ts`
  (`externalOrderNumberLine`), `delivery-note-pdf-parts.ts`,
  `NoteCommon.externalOrderNumber?` (absent sans référence : les versions
  figées avant se relisent) ; version texte `packages/b2b-ui/src/order/
order-sheet-text.ts`.
- **Le BL corrigé prend une version** :
  `delivery-notes/application/handlers/reissue-notes-on-external-number-corrected.handler.ts`
  écoute le fait, verrouille la commande et appelle
  `DeliveryNote.reissueForCorrectedExternalNumber()` sur chaque bon **non
  annulé** (prévu, préparé ou remis), cause `external_number_corrected`. Un
  BL déjà imprimé passe donc « à réimprimer ». La version naît juste après la
  correction, par la boîte d'envoi.
- **Le fournil** : `OrderSheetDetails.externalOrderNumber`, colonne
  `production.production_order.external_order_number`, **figée à l'arrêt du
  plan** comme le reste de la feuille ; imprimée par `atelier-sheet-pdf.ts`
  (via `external-order-number-pdf.ts`), `day-dossier-order-sheet-pdf.ts` et
  `dossier-sheet-head.ts`. Limite : une référence corrigée après l'arrêt ne
  réimprime pas la feuille (elle ne change pas la fabrication), et une fiche
  d'atelier déjà rangée n'est pas redessinée.
- **Les empreintes ne bougent pas sans référence** :
  `printed-order-fingerprint.ts` et `periodQuoteFigures` ne la prennent que
  présente. Aucune commande déjà tirée n'est marquée « Modifiée », aucun
  devis en attente ne devient périmé.
- **La planche des documents** montre une référence sur le bon, le BL, la
  feuille du fournil, les e-mails et la facture.

## 5. La facture

- **Figé à l'émission** : `invoice_order.external_order_number` et
  `invoice_order.pretax_cents`, tenus par `invoice_order_immutable`. CHECK
  `invoice_order_credit_note_without_pretax` : un avoir n'a jamais de HT par
  bon.
- **Relue sous le verrou** : l'émission lit les bons hors transaction puis
  verrouille les lignes `orders` ; `liveGroupUnderLock` relit alors les
  références (`withCurrentExternalNumbers`, port
  `OrderExternalNumbersReader`) et le bon part avec la valeur relue. Une
  correction passée entre les deux n'est jamais perdue. La facture carte lit
  la référence après `OrderInvoicingLock`. La référence n'entre dans aucune
  clé : elle ne découpe jamais une facture.
- **Une seule arithmétique** : `orderPretaxCents(frozen)`
  (`accounting/domain/services/invoice-order-consistency.ts`) donne le HT
  d'un bon figé ; le contrôle de cohérence et la facture le lisent tous deux.
  `Invoice.issue` refuse une pièce dont Σ `pretax_cents` ne vaut pas la base
  imposable (`InvoiceOrdersPretaxMismatchError`, à côté d'`assertTotals`).
  Tout le HT d'une facture du mois appartient à un bon (lignes, remises
  bornées, bon d'achat, port, surtaxe) : l'égalité tient par construction,
  et l'invariant la garde. Homonyme : `orderPretaxCents(gestures)` de
  `@lfd/money` est le HT imprimé sur le bon ; les deux coïncident sur un bon
  cohérent, l'e2e le vérifie.
- **La page de correspondance** : regroupement pur
  (`invoice-order-correspondence.ts`), dessin
  (`invoice-pdf-correspondence.ts`), appelé entre les mentions et les pieds.
  Groupes dans l'ordre de la première commande, « Sans référence » en
  dernier ; débordement avec « (suite) » et l'en-tête des colonnes ; PDF/A-3
  conforme (veraPDF).
- **L'avoir** (`creditedOrdersOf`) recopie les références et laisse tomber
  le HT : sa page ne donne que les références.
- **Une facture sans référence garde ses octets** : les sha256 du XML et du
  PDF de treize pièces témoins sont tenus par
  `invoice-bytes-before-reference.spec.ts`.

## 6. Factur-X

- **La note** : `ordersText` (BG-1, et le paragraphe « Commandes facturées »
  du PDF, la même phrase) dit « ORD-1042 (votre référence PO-778, reçue le
  …) » ; sans référence, la phrase est celle d'avant, au caractère près.
- **BT-13** (`buyerOrderReferenceOf`, `invoice-buyer-order-reference.ts`, lu
  par `headerAgreement`) : l'engagement public s'il y en a un ; sinon la
  référence du client quand **tous** les bons de la pièce portent la même
  (toujours vrai d'une facture carte, qui n'a qu'un bon) ; sinon vide.
  Décidé par Hugo le 2026-12-01 : le logiciel du client rapproche alors la
  facture tout seul, et la case peut être remplie un mois et vide le
  suivant. Le dépôt Chorus (`chorus-deposit-rows.ts`) ne lit que
  l'engagement.

## 7. Données et retour arrière

| Migration                                                     | Ce qu'elle fait                                       |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `20261201100000_le_reglage_du_numero_de_commande_externe`     | table du réglage                                      |
| `20261201100100_le_numero_de_commande_externe_de_la_commande` | `orders.external_order_number`                        |
| `20261201100200_la_cause_de_la_reference_corrigee`            | cause `external_number_corrected` des versions de BL  |
| `20261201100300_la_reference_du_client_au_fournil`            | `production_order.external_order_number`              |
| `20261201100400_la_reference_du_client_sur_la_facture`        | `invoice_order.external_order_number`, `pretax_cents` |

Toutes additives, chacune avec son script `prisma/rollback/`. **La dernière
devient irréversible à la première facture émise** : le PDF se rend après
l'émission, hors transaction, en relisant `invoice_order`. Retirer ces
colonnes effacerait la page de correspondance d'une pièce remise au client et
casserait le rendu d'une pièce pas encore rangée.

## 8. Les écrans

- **Back-office** :
  - fiche client, Informations › Facturation et paiement, carte
    `fiche-client/external-order-number-card/` (principal : deux cases et la
    liste des sites « Comme le principal / Oui / Non » ; site : sa valeur et
    son choix ; société seule : une case) ;
  - saisie (`nouvelle-commande/`, comptoir compris) : le champ paraît selon
    la route de la saisie (`order-entry-sources.ts`) ;
  - fiche commande : carte `order-external-order-number-card/` dans le rail
    droit, dialogue de correction ;
  - liste : « réf. PO-… » sous notre numéro, et la recherche ;
  - journal : « a réglé « donne une référence de commande » », avec
    « comme le principal ».
- **Boutique** : service `cart/external-order-number.service.ts` (brique
  rangée par espace), champ au panier, rappel sur la confirmation, section
  et dialogue de correction dans « Mes commandes ».

## 9. Ce qui reste

- **Non vu à l'écran** : les deux fronts sont construits et testés, pas
  ouverts dans un navigateur.
- **Aucune facture n'a encore été émise avec une référence** : jusque-là, le
  retour arrière de la dernière migration reste sûr (§ 7).
- **Un numéro sur le panier récurrent**, recopié sur chaque échéance, pour
  les bons de commande ouverts : pas fait (§ 2).
