# Plan — les articles des catalogues dans la facture libre, au prix du client

> 🟡 **Validé par Hugo le 2026-12-29**, réponses par défaut du § 5. **Bâtis** :
> A1, A3 avec la part de A2 qu'il demande (§ 2.9), le choix « hors circuits »
> (§ 2.10), le devis signé (§ 2.11) et la liste commune (A4, § 3). **Restent** : le contrôle du prix par le
> serveur et la duplication au prix du jour (A2), et Folie Shop (A5). Contredit
> deux fois par `vitruve` le même jour ; le § 6 dit ce que ça a changé.
> Il prolonge [`plan-facture-libre.md`](plan-facture-libre.md) (§ 2.8, les
> articles) et ne change ni l'émission, ni la numérotation, ni l'avoir.

# Partie 1 — En simple

Aujourd'hui, une ligne de facture libre se tape à la main, ou se prend dans une
petite liste d'articles tenue par la comptabilité. On veut y prendre **les
articles de nos catalogues**, et d'abord ceux de La Folie Coffee.

- **On cherche** « croissant » sur la ligne : les articles du catalogue sortent.
- **Le prix proposé est celui de l'acheteur**, comme s'il commandait : ses
  tarifs, ses paliers de quantité, les promotions de l'article.
- **Le prix se modifie.** Un prix tapé à la main ne bouge plus tout seul.
- **Le devis fige le prix, et la facture le reprend** (décidé par Hugo le
  2026-12-29 : « le prix de la commande, il se basera sur son devis »).

```mermaid
flowchart LR
  A["Acheteur choisi"] --> B["Article du catalogue<br/>et quantité"]
  B --> C["Prix de cet acheteur,<br/>aujourd'hui"]
  C --> D["Devis : prix figé"]
  D --> E["Facture : recopiée<br/>du devis"]
  C -->|"sans devis"| E
```

**Exemple.** Le croissant vaut 1,20 € HT au catalogue. Le client a négocié
1,08 €. Le 29 décembre, on lui fait un devis de 100 croissants : la ligne
propose 1,08 €. Le 5 janvier, son tarif passe à 1,12 €. Le 10, on facture le
devis : la facture dit **1,08 €**.

| Moment                          | Prix                                                              |
| ------------------------------- | ----------------------------------------------------------------- |
| Saisie du devis                 | celui de l'acheteur ce jour-là, pour la quantité                  |
| Devis envoyé, puis facturé      | figé, recopié au centime                                          |
| Brouillon rouvert un autre jour | gardé ; seule une quantité changée ou une ligne neuve se retarife |
| Devis dupliqué                  | les lignes du catalogue se retarifent, les prix tapés restent     |
| Facture sans devis              | celui de l'acheteur le jour de la saisie                          |

| Acheteur                  | Prix proposé                               |
| ------------------------- | ------------------------------------------ |
| Client de La Folie Coffee | le sien                                    |
| Professionnel ponctuel    | le prix pro du catalogue, sans négociation |
| Particulier ponctuel      | le prix public, hors taxe                  |

**Ce que ça ne fait pas.** Pas de commande, pas de fournil, pas de stock. Les
quantités facturées ici ne comptent pas dans l'engagement de volume du client.
Les remises de **panier** (retrait, promotions de panier, bon) ne s'appliquent
pas : la remise sur la facture se saisit, comme aujourd'hui.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-29)

Chemins depuis `apps/lfd-api/src/lafoliecoffee/`.

- **La ligne fait foi.** `manualInvoiceInputOf`
  (`accounting/manual-invoicing/application/manual-invoice-input-mapping.ts`)
  ne lit d'un article que son code et son activité ; intitulé, prix et taux
  viennent de la ligne.
- **Le devis fige.** `manual_quote.amounts` garde le calcul, et
  `InvoiceManualQuoteHandler` le passe à l'émission sans recalculer.
  `manual_quote.entry` garde la saisie, prix unitaires compris.
- **La duplication ne retarife rien.** `DuplicateManualQuoteHandler` rejoue la
  saisie gardée, donc le prix écrit sur chaque ligne ; son commentaire
  (« prend les articles et les taux du jour ») dit autre chose que ce qu'il fait.
- **La porte du prix**, `Pricer.load` (`pricing/application/pricer.ts`), rend le
  prix d'un lot pour un acheteur, « maintenant » se disant par l'absence de
  date. Elle prend des articles **scellés** (`CatalogArticle`), refuse un lot
  vide et un SKU en double.
- **La remise générale d'un client** est une règle de sa mercuriale
  ([`../../pricing/mercuriales/la-remise-generale.md`](../../pricing/mercuriales/la-remise-generale.md)) :
  elle est **déjà dans le prix de l'article**. Aucune remise de facture n'est à
  préremplir ; l'ajouter la compterait deux fois.
- **Les règles de commande** — minimum, multiple, tarif convenu, heure limite —
  sont dans `OrderLinePricing` et la passation, pas dans `Pricer`.
- **Le catalogue** : `ProductCatalogReader.all` et `resolveMany` rendent le prix
  HT, le taux et l'article scellé pour un lecteur (`CatalogViewer`) ;
  `CatalogViewers.forBilling` donne ce lecteur pour une société, et refuse une
  société fermée. `CatalogModule` exporte les deux, `PricerModule` exporte
  `Pricer`.
- **Au poids**, le prix est au kilo et la quantité en grammes. La facture libre
  compte en millièmes d'unité : un millième de `KGM` est un gramme.
- **Une facture libre porte une activité**, et l'écran ne propose que les taux
  qui y ont un compte.

## 2. Ce qu'on bâtit

### 2.1 Un port, des sources

La comptabilité déclare `BillableArticles`
(`accounting/manual-invoicing/domain/ports/`) :

```ts
interface BillableArticle {
  readonly source: "folie_coffee"; // « folie_shop » viendra (§ 4)
  readonly reference: string; // le SKU, imprimé en BT-155
  readonly label: string;
  readonly unitCode: "H87" | "KGM";
  readonly vatRatePercent: number;
}
abstract class BillableArticles {
  abstract search(buyer: PricedManualBuyer, text: string): Promise<readonly BillableArticle[]>;
  abstract priced(
    buyer: PricedManualBuyer,
    lines: readonly { reference: string; quantityThousandths: number }[],
  ): Promise<ReadonlyMap<string, PricedBillableArticle | BillableArticleRefusal>>;
}
```

`PricedBillableArticle` ajoute `unitPriceMillicents` et
`listPriceMillicents`. L'adaptateur de La Folie Coffee vit dans
`accounting/manual-invoicing/infrastructure/` et appelle le catalogue puis
`Pricer`, jamais leurs tables. Les articles saisis par la comptabilité
(`manual_invoice_article`) restent tels quels, à côté.

**Aucune copie** du catalogue : une copie serait un second prix à tenir.

### 2.2 L'acheteur donne le lecteur

| Acheteur           | Lecteur du catalogue                                         | Acheteur du lot                                        |
| ------------------ | ------------------------------------------------------------ | ------------------------------------------------------ |
| `company`          | `CatalogViewers.forBilling(id, "served", staffEntry = true)` | `pricingCompanyOf(lecteur)`, `buyerKind: "registered"` |
| ponctuel, pro      | `PRO_ANONYMOUS_VIEWER`                                       | `companyId: null`, `buyerKind: "previewed"`            |
| ponctuel, personne | `PUBLIC_VIEWER`                                              | `companyId: null`, `buyerKind: "guest"`                |

- **Client** : les mêmes réglages que la commande saisie par l'équipe, articles
  « Équipe seulement » compris ; un article verrouillé n'est pas proposé. Une
  société servie au public se tarife au public, sans négociation.
- **Pro ponctuel** : `previewed`, comme le rayon pro sans connexion. `unknown`
  lui donnerait les promotions des **particuliers** : sans société, son statut
  se lit « pas pro ». Seules jouent les promotions « tout le monde ».
- **Ponctuel existant** : sa sorte (pro ou personne) se relit en base, jamais
  dans la demande.
- **Société fermée** : elle se facture encore, mais ne se tarife plus. La
  lecture rend un refus nommé, et la ligne se saisit à la main.

### 2.3 Tarifer

- Les lignes `buyer` d'un même SKU **s'additionnent** avant l'appel : 60 et 60
  croissants ouvrent le palier de 100, comme à la commande. Une ligne au prix
  tapé (`manual`) ne compte pas dans le palier.
- `KGM` : la quantité en millièmes **est** la quantité en grammes. `H87` : les
  millièmes se divisent par 1 000 ; une fraction de pièce est refusée.
- `at` n'est **jamais** passé : un instant explicite fait juger la question
  comme une relecture datée.
- Minimum, multiple et tarif convenu **ne s'appliquent pas** : on ne commande
  pas. `PricingCaller` gagne `manual-invoice`, pour que la sonde ne compte pas
  ces lectures en passation.
- Les deux lectures posent `withCatalogueSnapshot`, sinon chaque frappe relit le
  catalogue en base ; les écritures ne la posent pas. La brique entre dans la
  liste `PRICING` de la porte `pricing-snapshot-scope`, qui ne la verrait pas.

### 2.4 Les routes et le droit

Sous `admin/accounting/manual-invoices/articles/`, en `POST` et `@Idempotent`,
comme l'aperçu :

| Route                              | Droit                                        |
| ---------------------------------- | -------------------------------------------- |
| `company/search`, `company/prices` | `manual_invoices:read` et `b2b_pricing:read` |
| `one-off/search`, `one-off/prices` | `manual_invoices:read`                       |

Deux familles, parce que la première **montre le tarif négocié d'un client** et
que le droit d'une route est fixe. Sans `b2b_pricing:read`, on saisit le prix à
la main, comme aujourd'hui (Q4). La recherche rend 20 articles au plus.

L'aperçu (`preview`) ne change pas : il calcule des lignes dont le prix est
connu, et ne lit toujours pas l'acheteur.

### 2.5 La ligne garde d'où vient son prix

`manualLinePayloadSchema` gagne un champ facultatif, exclusif de `articleId` :

```ts
catalogue: z.object({
  source: z.literal("folie_coffee"),
  reference: z.string().min(1),
  priceOrigin: z.enum(["buyer", "manual"]),
}).optional();
```

**La référence imprimée (BT-155) est celle que porte la ligne.** Une ligne
`manual` ne relit jamais le catalogue : un article retiré, réservé à un autre ou
une société fermée ne bloquent donc aucun geste.

**Une ligne `buyer` se contrôle** sur trois valeurs ensemble : prix, taux,
unité. Un écart, ou un article qu'on ne sait plus tarifer, est refusé ; le refus
nomme **toutes** les lignes en cause, **sans donner le prix du jour**, qui ne
sort que par les routes du § 2.4. L'écran propose « Prendre le prix du jour » ou
« Garder ce prix », qui passe la ligne en `manual`.

| Geste                     | Ce que le serveur fait des lignes `buyer`                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Créer un devis            | contrôle                                                                                                                                                                        |
| Émettre sans devis        | contrôle                                                                                                                                                                        |
| Modifier un brouillon     | contrôle les lignes neuves, ou dont l'article, la quantité totale ou l'acheteur change ; les autres gardent leur prix                                                           |
| Envoyer, refuser, expirer | rien : la validité est le garde-fou                                                                                                                                             |
| Facturer le devis         | rien : les montants figés passent                                                                                                                                               |
| Dupliquer                 | prend le prix **et le taux** du jour ; si l'unité a changé, ou si l'article ne se tarife plus **pour quelque raison que ce soit**, la ligne passe en `manual` à son ancien prix |

Le brouillon dupliqué montre les lignes qui ont bougé. Le commentaire du handler
de duplication et le § 2.12 decies de `plan-facture-libre.md` se corrigent dans
le même commit.

**L'activité.** Une source déclare la sienne : `folie_coffee` vaut
`BTOB_SALES_ACTIVITY_ID`. Le serveur refuse une ligne de catalogue sur une autre
activité, comme il le fait déjà pour un article de la comptabilité ; sans ce
refus, un croissant partirait au mauvais compte de produit. Une ligne de
catalogue dont le taux n'a pas de compte dans l'activité est refusée aussi.

### 2.6 La base et le déploiement

**Aucune migration** : la saisie est dans `manual_quote.entry` (jsonb), relue par
`manualQuotePayloadSchema`. Le champ est facultatif, donc les devis d'avant se
relisent. L'image d'avant ignore le champ au lieu de refuser : un retour arrière
lit tout, mais un brouillon modifié pendant ce temps perd l'origine de ses
prix — ses montants restent justes. L'API se déploie **avant** l'écran. Un onglet
resté sur l'ancien écran efface l'origine de la même façon.

### 2.7 L'écran

- **Une seule liste** sur la ligne : catalogue, puis articles de la
  comptabilité, avec leur provenance.
- **Changer d'acheteur** ou de quantité retarife les lignes `buyer` et montre
  l'ancien et le nouveau prix. Une ligne `manual` ne bouge pas ; elle affiche
  « Prix de ce client : 1,08 € » et « Le reprendre ».
- L'activité et le taux sont signalés dès la sélection ; le serveur les rejuge.
- Les prix se demandent en un lot, 400 ms après la dernière frappe, comme
  l'aperçu, qui part ensuite.

## 3. Devis et factures au même endroit (Hugo, 2026-12-29)

« On aurait pu regrouper devis et facture, c'est le même concept. » La saisie et
le calcul sont **déjà** communs. Ce qui sépare : deux entrées de menu, deux
listes, deux fiches.

**Un écran, deux objets (bâti le 2026-12-29).** Une entrée de menu « Devis /
Factures libres », une liste à états, une saisie qui bascule de l'un à l'autre. Un
devis facturé et sa facture tiennent sur **une ligne** (`manual-documents.ts`).
`/finance/factures-libres` mène à cette liste ; les fiches gardent leur adresse.

Dessous, `ManualQuote` et `Invoice` ne fusionnent pas : un devis se modifie,
expire et se refuse ; une facture est figée, prend un numéro dans une suite sans
trou, et appartient au bloc `invoicing`, commun à toutes les applications. Un
objet unique obligerait ce bloc à connaître des brouillons.

### 2.8 Le premier cas réel : Crazy, avec de la restauration (Hugo, 2026-12-29)

Des articles du catalogue **et** des lignes libres de restauration sur une même
facture, émise au besoin par une **autre entité** (Tommeuses).

- **Le prix du client ne dépend pas de l'entité** : aucune route de prix ne la
  reçoit, et un e2e le tient. Ses tarifs jouent quelle que soit l'entité.
- **Mêler les deux est permis** : une ligne libre ne cite aucun article, elle
  suit donc l'activité de la facture. À confirmer par le cabinet : le compte de
  vente de la restauration, et celui d'une vente portée par Tommeuses (Q6).
- **La restauration servie sur place** serait une prestation, que la facture
  libre n'admet pas encore (`plan-facture-libre.md`, Q7).
- **Des promotions sur un article ou un groupe** : la remise saisie sur une
  ligne ou un groupe existe déjà, en % ou en montant. Choisir une promotion
  existante et l'imprimer sous son nom est une question ouverte (Q7).

### 2.9 Sans activité à choisir (décidé par Hugo le 2026-12-29)

« Je voudrais que facture et devis libre ne soient pas reliés à un plan
comptable. » **Prime sur le paragraphe « L'activité » du § 2.5.**

- La saisie n'a **plus d'activité** : `activityId` est facultative au contrat.
  Absente, la pièce prend l'activité semée `unclassified`, « À ranger » : aucune
  colonne ne devient nullable, et une image d'avant relit ces pièces.
- Tous les taux et tous les articles sont proposés, sans refus de mélange.
- **L'export comptable la retient, elle seule** (`LedgerPieceUnclassifiedError`) :
  les autres pièces partent. Lui donner le compte des commandes serait deviner.
- **Elle se range ensuite** depuis sa fiche (§ 2.10), même si le cabinet donne le
  compte après la vente : le **premier** compte d'un taux dans une activité peut
  remonter dans le passé. Aucune pièce à ce taux n'est partie sans lui, donc
  aucun mois exporté ne change. Les suivants ne s'antidatent toujours pas.
- **Exception : le premier fichier d'une société** doit être complet jusqu'à sa
  borne. Une pièce « À ranger » avant cette borne l'arrête : la ranger d'abord.
- Un devis d'avant garde son activité, ses taux et ses articles.

**Ce que l'écran fait du prix** : il le redemande quand l'acheteur, l'article ou
la quantité change, et interdit d'enregistrer tant que la réponse n'est pas là.
Un prix tapé passe en `manual` ; « Reprendre le prix de l'acheteur » le rend. Un
brouillon rouvert garde ses prix. **Le serveur ne compare pas encore** le prix
d'une ligne `buyer` au prix du moment (A2) : la ligne fait foi.

### 2.10 Dans nos circuits, ou hors circuits (décidé par Hugo le 2026-12-29)

« Il me faut une option pour ne pas ajouter la facture à l'export comptable ni à
nos circuits de prélèvement, au cas où, ça doit être un choix. »

Le choix porte sur la **facture** : il se fait en la saisissant, ou en
**transformant le devis** (§ 2.11). La saisie d'un devis ne le demande pas. Trois
cartes, chacune disant ce qu'elle entraîne (`ledger-choice-cards/`) :

| Choix                           | Export comptable                                          | Prélèvement et lien automatique |
| ------------------------------- | --------------------------------------------------------- | ------------------------------- |
| **À ranger plus tard** (défaut) | retenue, seule ; les autres partent, sauf premier fichier | selon le moyen choisi           |
| **une activité**                | part, sur les comptes de cette activité                   | selon le moyen choisi           |
| **Hors circuits**               | jamais ; son numéro s'affiche à l'écran d'export          | jamais : « Au compte » refusé   |

- **Hors circuits est une activité semée de plus**, `outside-ledger`, sur le modèle
  de `unclassified` : migration additive, aucune colonne nullable. La saisie
  l'envoie dans `activityId`, comme une autre.
- **Ni l'une ni l'autre n'a jamais de compte ni d'article** : le geste le refuse
  (`ActivityWithoutAccountsError`) et la base aussi
  (`accounting_activity_accounts_ledger_only`), donc pour une image d'avant.
- **L'export l'écarte avant tout tri** (`LedgerPending.byEntity`). Triée, elle
  arrêterait l'export entier quand son client n'a pas de code comptable
  (`LedgerExportCodesMissingError`), et bloquerait le premier fichier d'une
  société. Pour la même raison, « À ranger » se juge **avant** le code du client.
- **Elle ne disparaît pas** : l'écran d'export liste chaque pièce tenue hors
  circuits, avec sa date, son client, son HT, sa TVA et son TTC. **La comptabilité
  transmet cette liste au cabinet** : la facture garde son numéro légal, et sa TVA
  reste due.
- **Le prélèvement** ne prend déjà aucune facture libre : un lot se compose de
  commandes. « Au compte » est refusé hors circuits, parce qu'il ouvrirait seul un
  lien de paiement pour un client réglé par carte.
- **Ce qui reste** : le récap des factures, « Mes factures », le suivi des
  virements en retard et, pour un acheteur public, le dépôt Chorus. On attend
  l'argent, on le suit. Le récap ne dit pas encore qu'une pièce est hors circuits.
- **Changer d'avis après l'émission** : `POST manual-invoices/:invoiceId/activity`,
  sous `manual_invoices:write`, depuis la fiche. Permis tant que ni la facture ni
  un de ses avoirs n'est dans un fichier ; il s'applique à la facture **et** à ses
  avoirs, sous le verrou des exports. Une facture dont le lien de paiement est
  ouvert ne sort pas des circuits : avoir total, puis nouvelle facture. Revenir
  dans l'export se confirme, le cabinet ayant pu la recevoir à part. Au journal :
  `invoice.manual_activity_changed`.
- **Un avoir** hérite du choix de sa facture ; un devis l'envoie en se
  transformant (`POST manual-quotes/:quoteId/invoice`, `activityId` facultative :
  absente, celle que le devis porte).
- ⚠️ **Avant la mise en production** : vérifier qu'aucune activité ne s'appelle déjà
  « À ranger » ou « Hors circuits », le nom est unique et la migration échouerait.

**Devis ou facture (bâti le 2026-12-29).** La saisie est une seule page : une
bascule en haut change de pièce sans rien perdre de ce qui est tapé, et l'aperçu
calculé par le serveur reste visible à droite. Sur sa fiche, un brouillon
**passe en facture** d'un geste, aux montants figés, sans être envoyé. L'inverse
n'existe pas : une facture émise a son numéro, seul un avoir la corrige.

Les listes disent d'où vient ce qu'elles proposent : « Pain au chocolat —
VIE-002-1 (La Folie Coffee) », et de même pour les clients.

### 2.11 Transformer le devis en facture, avec le devis signé (Hugo, 2026-12-29)

Sur la fiche d'un devis, brouillon ou envoyé, une carte **« Transformer en
facture »** réunit le devis signé, le choix comptable et le geste.

- **Le devis signé est facultatif** : un PDF ou une photo, 10 Mo au plus, jugé sur
  ses octets (`ScannedDocument`). `PUT` et `GET manual-quotes/:quoteId/signed`.
- **Il fige un brouillon** : le client l'a reçu, donc le devis passe `sent`, sans
  e-mail. La base le tient aussi (`manual_quote_signed_not_draft`).
- **Il se joint encore après coup**, sur un devis expiré ou déjà facturé ; jamais
  sur un devis refusé.
- **Un exemplaire remplacé reste rangé** au stockage des pièces client, qui n'a pas
  de suppression : chaque dépôt a sa clé. Au journal :
  `manual_quote.signed_received`.
- « Hors circuits » est fermé à un devis réglé au compte, et la carte dit pourquoi.

## 4. Les lots

| Lot   | Contenu                                                                                                                                                                                                                                   | Dépend de |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| A1 ✅ | Le port, l'adaptateur Folie Coffee, les quatre routes ; le cumul des quantités en unitaire (le palier de volume reste à éprouver en e2e) ; e2e : mercuriale, poids, ponctuels, promotion « Particuliers » refusée au pro ponctuel, droits | —         |
| A2    | `catalogue` sur la ligne, le contrôle, l'activité, la modification et la duplication du devis                                                                                                                                             | A1        |
| A3    | L'écran de saisie                                                                                                                                                                                                                         | A2        |
| A4 ✅ | « Devis et factures » en une liste                                                                                                                                                                                                        | —         |
| A5    | **Folie Shop** : une source de plus, prix public TTC ramené en HT, branchée par `appBootstrap`                                                                                                                                            | A2, Q2    |

**Hors plan.** Les billets de Folie Event : a priori des prestations, que la
facture libre n'admet pas (`plan-facture-libre.md`, Q7). Le bloc `events` n'a ni
article ni prix.

**Preuves principales.** Le prix d'une ligne est celui que la commande du même
client donnerait pour la même quantité ; un tarif changé après le devis ne
change pas la facture ; un prix tapé survit à un changement d'acheteur ; la
remise générale n'est comptée qu'une fois ; un article réservé à un autre compte
ne sort pas ; un devis d'avant ce plan se relit, se modifie et se facture.

## 5. Questions

| #   | Question                                                                                                         | Qui           | Défaut du plan                    |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------------- |
| Q1  | Les **promotions** en cours entrent-elles dans le prix proposé ?                                                 | Hugo          | oui, comme à la commande          |
| Q2  | Folie Shop : quelle société facture, sur quels comptes ? Rien ne lie aujourd'hui une activité à une société      | Hugo, cabinet | A5 attend                         |
| Q3  | Une seule entrée « Devis et factures » (§ 3) ?                                                                   | Hugo          | oui, deux objets dessous          |
| Q4  | Quel droit pour voir le prix d'un client dans une facture libre ?                                                | Hugo          | `b2b_pricing:read`                |
| Q5  | Un croissant facturé à un **particulier** ponctuel va-t-il sur « BTOB - ventes PF » ?                            | Hugo, cabinet | oui, la seule activité semée      |
| Q6  | Sur quels comptes vont la restauration, et une vente du catalogue facturée par Tommeuses ?                       | cabinet       | l'activité choisie sur la facture |
| Q7  | Une promotion sur un article ou un groupe : une remise saisie, ou une promotion choisie, imprimée sous son nom ? | Hugo          | la remise saisie, qui existe      |

## 6. Ce que la contradiction a changé

- **Bloquant** : un pro ponctuel recevait les promotions des particuliers (§ 2.2).
- **Bloquant** : un article disparu bloquait un devis même à prix tapé (§ 2.5).
- **Sérieux** : taux et unité suivent le prix à la duplication ; l'activité est
  imposée par la source ; le tarif d'un client ne sort plus par un refus ; les
  réglages du lecteur sont écrits ; les lectures du catalogue sont bornées.
- **Éprouvé en A1** : aucun cycle d'import comptabilité → catalogue → prix. En
  revanche, une facture à un particulier **ne retombe pas toujours** sur le TTC
  de la boutique : à 5,5 %, un article seul sur vingt environ s'en écarte d'un
  centime (258 prix sur 4 951 entre 0,50 € et 50 €), parce que la facture libre
  part du hors taxe. À traiter avant de proposer le prix public à l'écran (A3).
- **Seconde contradiction, sur les § 2.9 et 2.10** : une facture « À ranger »
  restait retenue pour toujours si le compte arrivait après elle ; les deux
  activités pouvaient recevoir un compte ; l'écran d'export ne donnait que des
  numéros ; un avoir pouvait partir d'un autre côté que sa facture. Corrigé.
