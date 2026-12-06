# Plan — les commandes à zéro se facturent, les offertes se corrigent

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-30, v8 le 2026-12-05 après
> les réponses de Hugo et les contradictions des v3 à v7, sans bloquant à
> la relecture de la v8 ; chemins cités revérifiés le 2026-12-05). Aucune ligne
> n'est bâtie. Il touche la facturation (ce qui entre dans la facture du mois) :
> il passe par `vitruve` avant Hugo (CLAUDE.md, § 9 bis).
>
> Décisions de Hugo le 2026-11-30 :
>
> - une commande au compte **à total nul** (une remise, un bon de fidélité)
>   reste **une vraie vente** : elle entre dans la facture du mois et se
>   pointe ;
> - une commande **offerte** (un geste commercial, une dégustation) n'est pas
>   facturée et ne se pointe pas, **mais son contenu se corrige** : ce qui est
>   parti doit être juste ;
> - une commande **interne** (nos restaurants) se refacture : elle se corrige
>   et se pointe.
>
> Décisions de Hugo le 2026-12-05 :
>
> - **les internes se pointent** : pointer, c'est d'abord corriger l'absence
>   des gestes d'acheminement (ce qui est parti l'a-t-il été ?), et ça vaut
>   pour toute commande qui est partie, refacturée chez nous ou non ;
> - **une facture à total nul s'émet** dès qu'elle porte des commandes : une
>   vente ramenée à zéro par une remise ou un bon de fidélité est une vente,
>   et sa facture prend un numéro légitimement. Sans commande, pas de
>   facture — ce qui est déjà le cas ;
> - une commande à zéro par un bon de fidélité **ne se corrige pas** pour
>   l'instant ;
> - une facture à zéro est **« rien à payer »** : ni échéance ni moyen,
>   « rien à régler » dès l'émission, et l'avoir à zéro devient permis pour
>   l'annuler (§ 2.4) ;
> - Chorus : **la question part au cabinet** ; d'ici sa réponse, une facture
>   à zéro d'un acheteur public se dépose comme les autres ;
> - le pointage des internes est **un geste à part**, dernier lot (§ 2.3).

# Partie 1 — En simple

Deux trous, une même racine : les rattrapages et la facture ne connaissent
qu'**une** sorte de commande, la commande au compte à montant positif.

| Commande                   | Facture du mois         | Pointage              | Corriger le contenu (livré, remplacement, annulation) |
| -------------------------- | ----------------------- | --------------------- | ----------------------------------------------------- |
| au compte, montant positif | oui                     | oui                   | oui                                                   |
| au compte, **à zéro**      | **non → oui**           | **non → oui**         | **non → oui**                                         |
| **offerte**                | non (inchangé)          | affichée, pas pointée | **non → oui**, depuis le pointage, sans argent        |
| **interne** (restaurant)   | non (son récapitulatif) | **non → oui**         | **non → oui** ; le récapitulatif se réémet            |
| payée par carte, caisse    | non (inchangé)          | non (inchangé)        | non (inchangé)                                        |

```mermaid
flowchart LR
  Z["Au compte à zéro"] --> F["Facture du mois<br/>(lignes et remise, total 0)"]
  Z --> P["Pointage"]
  O["Offerte"] --> C["Corriger le contenu<br/>sans argent"]
  I["Interne"] --> C
  I --> R["Récapitulatif réémis<br/>(existe déjà)"]
```

# Partie 2 — Technique

## 1. Ce qui bloque (vérifié le 2026-11-30)

- **La facture** : `accountOrderWhere()`
  (`accounting/infrastructure/billable-order-criterion.ts:152-159`) exige
  `totalCents > 0`. Ce n'est pas une optimisation : `Order.deferPayment()`
  passe **toute** commande à zéro en `not_required`, terme ou pas (commentaire
  l. 65-68). Le filtre est la traduction SQL du régime `account` de
  `settlementRegimeOf` (`orders/domain/services/settlement-regime.ts:62-63` :
  `not_required` + total nul → `free`). Il est partagé par la facture,
  l'aperçu du lot de prélèvement, la constitution du lot et l'état
  d'encaissement.
- **Les rattrapages de contenu** : `DeliveredCorrectionJudge`
  (`delivery-notes/application/services/delivered-correction-judge.ts:38`)
  n'admet que le régime `account` ; `DeliveredSupplementJudge`
  (`orders/supplement/application/services/delivered-supplement-judge.ts`)
  de même. Le remplacement passe par les deux.

## 2. Ce qui change

### 2.1 La commande au compte à zéro

**Le régime se fige à la passation, il ne se déduit plus.** `settlementRegimeOf`
déduit aujourd'hui le régime à chaque lecture (`not_required` + total nul →
`free`). Rendre `account` toute commande de société à zéro serait faux :
`deferPayment()` (`order-settlement.ts:45-50`) efface le choix fait par
`requiresCardFor` (`:79-109`) — un client qui avait choisi la carte
deviendrait « au compte », et une révision qui monte sa commande de 0 à 30 €
serait acceptée en silence et prélevée (`revisionOf`,
`order-revision.ts:267-272`, ne refuse aujourd'hui que parce que la commande
était `free`).

- **Une colonne** `orders.intended_settlement` (`account` | `card`), posée à
  la passation par le résultat de `requiresCardFor`, comme `settlement_venue`
  l'est déjà (`order.ts:146`, posé `:569`). Migration **additive**, nullable.
- **Le régime** : `not_required`, total nul et `intended_settlement =
'account'` → `account` ; sinon `free` comme aujourd'hui.
- **Pas de rétroactivité** : une commande d'avant la colonne (`NULL`) reste
  `free`. Rien ne bascule le jour du déploiement ; aucun cycle clos ne bouge.
- **La révision** garde sa règle : `account` → `account` n'est accepté que si
  la commande était **voulue** au compte.

**La facture.** `accountOrderWhere`
(`billable-order-criterion.ts:152-159`) perd `totalCents > 0`, mais gagne
**explicitement** ce que ce filtre écartait sans le dire : `offerNature: null`
(les offertes et les internes sont à 0, `orders_offered_is_free`) et
`settlementVenue ≠ shop_till`, et lit `intended_settlement = 'account'` pour
un total nul. Ses lecteurs — **quinze fichiers** hors tests citent `accountOrderWhere` ou ses
dérivés `billableOrderWhere`, `unsettledWhere` (sans appelant),
`billableSinceWhere`, critère compris (compté par `vitruve` le 2026-12-05 ;
à recompter au bâti) — se relisent un par un, avec un test chacun. Parmi
eux : la facture du mois (`prisma-monthly-invoicing.reader.ts`), les
candidats et la constitution du lot (`prisma-collection-candidates.reader.ts`,
`prisma-order-collection.repository.ts`), `prisma-billable-orders.reader.ts`,
`invoicing-base.reading.ts`, le relevé du cycle
(`prisma-cycle-orders.reader.ts`), le dossier, l'historique du payeur, les
livraisons non confirmées, les bons non facturés, la procédure.
`pending-order-cycle.ts` ne le cite qu'en commentaire : il n'est pas un
lecteur.

**Le prélèvement : un état, pas une absence** (décidé par Hugo le
2026-12-05). Écarter le bon à zéro « à la lecture » échoue (§ 8) : chaque
lecteur interprète l'absence de ligne `order_collection` à sa façon. Le bon à
zéro reçoit donc **une ligne `order_collection` à l'état `nothing_due`**,
`amount_cents = 0`, écrite **dans la transaction de l'émission** de sa
facture (là où la facture lie ses bons).

- **Un seul critère de « zéro »** : le montant facturable — `billable_total_cents`
  une fois le bon soldé, `total_cents` avant. Le même partout : l'émission,
  les gestes, le relevé du cycle. Un bon à total positif mais à facturable
  nul (tout retourné, rien remis) **est** un bon à zéro.
- **L'agrégat porte la transition vers zéro.** Aujourd'hui seul le CHECK
  refuse un montant nul (`OrderCollection.due`, `order-collection.ts:68`, ne
  valide rien). `due`, `closedAtCancellation`, `revalue` et
  `alignOnSettlement` gagnent un garde « montant > 0 ». Une **seule** voie
  mène à zéro : `OrderCollection.nothingDue(orderId)` (fabrique, bon sans
  ligne) et `collection.becomeNothingDue()` (transition depuis **toute ligne
  ouverte**, `due` ou `excluded` — y compris une `due` rendue par `release`,
  `releaseRejected` ou `represent`, `order-collection.ts:151-186`). Aucune
  ligne n'est supprimée (§ 3 de CLAUDE.md) : la ligne change d'état et son
  montant passe à 0 ; le passage depuis `excluded` remet `exclusion_reason`
  à null (`excluded_has_reason`). `nothing_due` est terminal : toute transition depuis
  lui lève (« Cette commande n'a rien à régler : son montant facturable est
  nul. »).
- **Qui appelle la transition** : la révision vers zéro
  (`account-order-revaluing.ts:28`, appelée par
  `order-revision-recording.ts:72`) et le solde à zéro
  (`order-billing-closer.ts:217`, dont le `catch` de `:195` n'a alors plus
  rien à avaler) appellent `becomeNothingDue()` au lieu de `revalue(0)` /
  `alignOnSettlement(0)`. Une révision qui remonterait un bon `nothing_due`
  au-dessus de zéro est refusée par le terminal (le message dit d'annuler et
  de repasser la commande). **Ces deux appelants sont défensifs** (vérifié
  par `vitruve` le 2026-12-05) : une ligne ouverte n'existe que pour un bon
  déjà facturé, et la facture refuse en amont la révision
  (`engagementFrom` lit `invoiced` d'abord, `account-order-engaging.ts:64-70`)
  et gèle le solde (`orders_billable_frozen`). Leurs tests sont des tests
  d'agrégat, pas des parcours. L'annulation d'un bon à zéro **sans ligne** n'en
  écrit pas (`order-cancellation.service.ts:284-287`) ; avec une ligne
  `nothing_due`, elle la laisse. Un test par chemin.
- **L'écrivain à l'émission** : la méthode partagée
  `OrderInvoiceRequests.invoice` (`order-invoice-requests.ts:96-104`), que
  prennent **les trois** émetteurs — mensuel
  (`issue-monthly-invoices.handler.ts:261`), devis de période
  (`period-quote-invoicing.ts:99`), carte (`issue-card-invoice.handler.ts:108`).
  Elle reçoit un paramètre explicite `collection: 'account' | 'none'` ; la
  carte passe `none` et n'écrit rien ; le mensuel et le devis de période
  passent `account`. L'écrivain ne connaît aujourd'hui que des références
  (`CitedOrder`, `guarded-order-references.ts:42`) : il **relit dans la
  transaction**, dans son bloc, le montant facturable de chaque bon cité
  (critère unique) plutôt que d'ajouter un montant à `CitedOrder` que trois
  émetteurs devraient porter. Le devis de période
  (`period-quote-invoicing.ts:80-104`) facture `liveOrdersOf`, peut-être
  avant le solde : un bon à zéro y est jugé sur `total_cents` ; **à vérifier
  au bâti** que `orders_billable_frozen` gèle aussi ces bons — sinon un
  solde postérieur positif sur une ligne `nothing_due` terminale serait
  refusé par l'agrégat, et le refus doit nommer le cas. Pour `account`, chaque bon à facturable
  nul passe par l'agrégat — `nothingDue()` sans ligne, `becomeNothingDue()`
  avec une ligne ouverte, rien s'il est déjà `nothing_due` — **jamais** un
  `upsert` brut qui écraserait une ligne
  (`prisma-order-collection.repository.ts:63-68`). Même transaction que la
  facture (à vérifier au bâti : une transaction par payeur,
  `issue-monthly-invoices.handler.ts:89`). Jamais `link()`, que l'avoir
  emprunte aussi (`:114`).
- **Deux migrations, dans cet ordre** : la valeur `nothing_due` à l'enum
  (`collection.prisma:33-45`), puis le CHECK `order_collection_amount`
  (`20261005140000_le_lot_de_prelevement_fige`, l. 122) supprimé et reposé en
  `amount_cents > 0 OR (state = 'nothing_due' AND amount_cents = 0)` —
  Postgres refuse d'employer une valeur d'enum dans la transaction qui
  l'ajoute (`20261112170000_la_commande_reglee_par_virement/migration.sql:9`).
- **L'assemblage du lot** (`collection-assembly.ts:263-265`) compare au
  nombre de bons **à prélever** : `CollectableInvoice`
  (`prisma-collection-candidates.reader.ts:228-229`) gagne
  `collectableOrderIds` (bons hors `nothing_due`), lu par `invoicesOf`.
  Une facture mixte (50 € + 0 €) part au lot pour 50 €. `collectionOf`
  (`collection-batch-building.ts:102-104`) ne voit jamais un bon à zéro.
- **L'imputation d'un virement** (`record-bank-transfer.handler.ts:175-181`)
  parcourt les bons de la facture et **saute** ceux à `nothing_due` ;
  `settleByTransfer` n'est appelé que sur les autres. Test : virement de
  50 € sur la facture mixte, imputé.
- **Les traces du virement ignorent `nothing_due`** :
  `PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I` (`transfer-trace.sql.ts:31-35`, lu
  par `prisma-unpaid-transfer-invoices.reader.ts:125` et
  `prisma-transfer-invoices.reader.ts:48`) admet `nothing_due` à côté de
  `due` et `excluded` ; le contrôle de cohérence
  (`prisma-bank-transfer-trace.reader.ts:72-75`,
  `bank-transfer-consistency.ts:109-111,164-166`) et l'outil
  `prisma-transfer-settlement-dry-run.ts:64-73` (`tornInvoices`) ne comptent
  que les bons hors `nothing_due`. Test : facture mixte d'un payeur **passé
  au virement**, relancée, imputable, imputée, sans écart
  `allocation_order_not_settled`.
- **« Bloquée » ne voit pas `nothing_due`** : `blockedOf`
  (`prisma-invoice-settlement-facts.reader.ts:116-124`) gagne
  `AND oc.state <> 'nothing_due'`. Test : la facture mixte reste
  `collection_planned` avant le lot, pas `processing`.
- **Les gestes sur un bon à zéro** : « régler autrement »
  (`settle-order-otherwise.handler.ts:43-46`) et l'imputation
  (`record-bank-transfer.handler.ts:177-179`) lisent d'abord le montant
  facturable du bon (le critère unique) ; à zéro, ils lèvent `NothingDueOrderError` (`BusinessError`, le
  message ci-dessus) **avant** `load`, au lieu du 404 actuel. Test sur
  chacun.
- **L'engagement** (`account-order-engaging.ts:69-93`) gagne un cas
  `nothing_due` explicite au lieu du `default` → `free`.
- **Le relevé du cycle** (`prisma-cycle-orders.reader.ts:71-87`) lit l'état ;
  un bon à zéro **pas encore facturé** (sans ligne) s'y lit aussi
  `nothing_due` d'après le critère unique, pas « à prélever » (l. 86, `?? "due"`).
  `OrderCollectionStateView` (`cycle-statement.ts:88`) gagne `nothing_due`,
  lu en `Record` exhaustif par le back-office (`cycle-statement-card.ts:230`), libellés dans
  `packages/contracts/src/collection-batch.ts:81` (même commit)
  : **contrat servi, deux déploiements** (N0 puis Z1). Le journal du
  back-office (`accounting-values.ts:73-74`) gagne le libellé.
- **Après un avoir à zéro**, le bon reste `nothing_due` et reste lié à sa
  facture (`invoice_order_invoiced_once`, `20261008190000…:105-110`) : une
  refacturation sera un geste explicite, futur, qui devra relâcher cet
  index, remplacer la ligne `nothing_due` **et** défaire le gel des montants
  (`orders_billable_frozen`, `20261025160000…:51-52`, qui voit la ligne).
  Irréversible
  aujourd'hui, comme tout bon facturé puis annulé par avoir.
- **Au bâti** : un `grep` exhaustif de `order_collection.state` et
  `OrderCollectionState` (SQL brut compris) avant d'écrire, chaque lecteur
  relu ; et la ligne `nothing_due` éprouvée en e2e contre les CHECK
  `order_collection_in_a_line_or_returned`, `excluded_has_reason`, `settled_is_signed`
  et le déclencheur `orders_billable_frozen`.

**Les relances** : la facture `nothing_due` sort des impayés au virement
(§ 2.4).

**Le bon de fidélité.** `termsRefusalOf` (`shortfall-decidability.ts`)
refuse toute correction d'un bon qui porte un bon de fidélité (motif
`voucher`) ; changer le régime ne lève pas ce refus. Une commande à zéro
**par un bon de fidélité** reste **non corrigible** (décidé par Hugo le
2026-12-05) ; elle se facture et se pointe. Lever ce refus est un autre
chantier (la remise du bon de fidélité à répartir après correction).

**Les lecteurs de `free`** à relire dans le lot : la révision, l'annulation
(`order-cancellation*.ts`, `customer-cancellability.ts`), les courriels
(`mail-templates.ts`, `order-cancelled-mail.ts`), les contrats
(`order-sheet.ts`), le rendu des documents (`packages/mailer`). Le `kind:
"free"` de l'engagement (`orders/domain/entities/order-budget-commitment.ts`) est **un autre
mot** : il ne change pas.

### 2.2 Les offertes se corrigent, sans argent

- Les juges du livré corrigé et du complément admettent `offered` (un nouveau
  motif de refus remplace `not_account` pour ce qui reste refusé) : le bon
  remis se corrige, une nouvelle version figée le dit, le geste reste une
  **proposition validée à deux**.
- **Le complément d'une offerte** ne peut pas naître par `Order.supplement` :
  il lève sur un total nul (`order.ts:245`), et une offerte exige cinq
  colonnes que la fabrique ne pose pas (`orders_offer_together` : la note
  d'offre, le total et la TVA offerts, leurs parts, la notification). Il faut
  une fabrique **`Order.offeredSupplement`** qui recopie l'offre de l'origine
  (sa nature, sa note) et calcule les valeurs offertes du complément.
- **La valeur gardée** de l'offre (`offered_total_cents`, `offered_vat_*`) :
  aucun code ne la réécrit aujourd'hui. Le livré corrigé d'une offerte la
  **recalcule** sur la nouvelle version du bon, dans la même transaction. Utile
  au régime fiscal des cadeaux (à confirmer par le cabinet).

### 2.3 Les internes se corrigent et se pointent

- Les juges admettent `in_house`, comme `offered` : sans argent.
- **Le récapitulatif** sait déjà réémettre un BL révisé après coup
  (`restaurants-maison.md`, § 3 : `content_version` au-delà de la figée,
  « Réémettre » fabrique un rectificatif) : rien à bâtir.
- **Le pointage d'une interne** (décidé par Hugo le 2026-12-05) : elle se
  pointe. Pointer, c'est d'abord constater que ce qui est parti est parti —
  corriger l'absence des gestes d'acheminement. La refacturation reste
  **hors du système** (`restaurants-maison.md`, § 4).
- **Un geste à part, pas l'assiette de facturation.** Le pointage
  d'aujourd'hui est tout entier rangé par payeur : la lecture
  (`PrismaClosureBoardReader.ordersBetween` → `readInvoicingBase`,
  `prisma-closure-board.reader.ts:24-38`) comme le geste
  (`PointOrdersHandler` relit par `PointableOrdersReader.amongIds` →
  `readInvoicingBaseAmong`, filtré par `accountOrderWhere()` ; il exige un
  `payerCompanyId`, l. 105-110, juge contre les suivis de facturation, l. 143,
  et publie `OrdersPointedEvent({payer}, closesAt, …)`, l. 114-119). Une
  interne y serait « introuvable », et l'y faire entrer la ferait facturer.
- Le lot **I** bâtit donc « pointer les commandes d'un restaurant » : sa
  lecture (un port étroit, distinct des deux que `PrismaClosureBoardReader`
  implémente), son geste, son fait (`in_house_orders.pointed`, par
  restaurant et fenêtre, sans clôture de facturation), son écran rangé à
  part dans le pointage. Il n'emprunte ni `readInvoicingBase` ni
  `PointOrdersHandler`. Sa conception détaillée s'écrit à l'ouverture du lot.
- **Les livraisons non confirmées** (`prisma-unconfirmed-deliveries.reader.ts:43-44`,
  surface staff par société) ne changent pas de forme : les internes non
  pointées sont lues par le lot I, dans son propre écran.

### 2.6 L'offerte au pointage, sous son client (décidé par Hugo le 2026-12-05)

Les gestes d'une offerte s'ouvrent depuis le pointage, comme le reste. Elle y
**entre à côté de l'assiette, jamais dedans** :

- **Sa lecture est à part.** Un port étroit, `OfferedOrdersReader`
  (`handedOverBetween(du, au)`), lit les offertes d'une société — `offer_nature`
  posée et différente de `in_house` (les internes restent au lot I), pas
  annulées, remises (`received_on` posé), comptes du comptoir écartés. Il
  n'emprunte ni `readInvoicingBase`, ni `accountOrderWhere`, ni
  `PointableOrdersReader` : `facts.orders` de la vue par clôture ne change
  pas, donc ni la facture, ni le lot, ni les comptes, ni les verdicts, ni les
  écarts qui retiennent une facture.
- **Sa clôture** est celle de son client : le payeur (`billedPayerOf`, le
  principal d'un site), la clôture où il clôt (`closesFor`), et le jour de
  remise dans sa période (`payerPeriodOf`, `[début, clôture[`), sans la
  reprise des bons en retard — une offerte n'est jamais facturée, il n'y a
  rien à rattraper. Pur : `offeredOrdersAt`.
- **Elle est affichée, pas pointée.** Aucune ligne `order_pointage` ne la
  vise, elle ne compte dans aucun « à pointer », et la vue par jour ne compte
  pas ses jours. Elle porte sa valeur offerte (`offered_total_cents`), ses
  brouillons, la proposition qui l'attend, et les trois gestes d'O2 — pas
  « Constater l'annulation ».
- **Le contrat s'étend** : `PointageClosureView.offered` (facultatif), une
  ligne `PointageOfferedOrderView` par offerte, qui reprend la forme d'un bon
  (`PointageOrderView`, total et écarts à zéro sauf `proposal_pending`) et y
  ajoute le payeur et la valeur. L'écran les range sous la carte de la
  clôture, client par client, marquées « Offerte ».
- **La proposition le dit.** `AdjustmentProposalView.withoutMoney`
  (facultatif) porte le régime d'une commande offerte ou interne, lu à la
  liste ; la carte et la confirmation de validation disent « sans argent ».

Vérifié en lisant `closureBoard`, `ClosureBoardSource.read`,
`PointOrdersHandler` et l'émission (2026-12-05) : aucun d'eux ne lit la
nouvelle liste, aucun montant facturé, aucune clôture ni aucun prélèvement
ne change.

### 2.7 Lot I — pointer les commandes d'un restaurant (conçu le 2026-12-05)

Un restaurant n'a pas de clôture de facturation : sa fenêtre est le **mois
civil de Paris**, celle du récapitulatif des BL (`restaurants-maison.md`, § 3).

- **Le stockage ne change pas.** `order_pointage` ne porte que l'identifiant
  opaque de la commande, sans payeur ni clôture (vérifié le 2026-12-05,
  `accounting-adjustments.prisma`) : une interne s'y pointe comme un bon.
  Aucune migration. Le dépointage (`RetractPointageHandler`, par
  `liveOf([orderId])`) et la chute d'un pointage après un rattrapage
  validé valent tels quels.
- **La lecture** : un port étroit, `InHouseOrdersReader.servedBetween(du, au)`
  — les commandes `offer_nature = 'in_house'`, pas annulées, dont le jour de
  service tombe dans `[du, au[` (jours de Paris), remises ou non, avec le
  restaurant (le payeur figé, sinon la société), la valeur gardée et le jour
  de remise (`null` : pas encore remise). Il n'emprunte ni
  `readInvoicingBase`, ni `accountOrderWhere`, ni `PointableOrdersReader`,
  ni `OfferedOrdersReader`.
- **La requête** `GetInHousePointageQuery(month)` → par restaurant, ses
  commandes, chacune avec son pointage vivant, ses brouillons, sa
  proposition qui attend et ses écarts d'acheminement (arrêt ouvert, non
  remise) ; un compte « à pointer » par restaurant.
- **Le geste** `PointInHouseOrdersCommand(restaurantCompanyId, month,
orderIds, note, intentKey)`, une fois par intention : sous le verrou des
  lignes `orders` (`OrderRowsLock`), le lot relu par le port, et refusé EN
  ENTIER si une commande n'est pas une interne de ce restaurant dans ce mois,
  n'est pas remise, est sur un arrêt ouvert ou attend une proposition — la
  phrase nomme chaque commande fautive (le modèle de `pointageFaults`) ; les
  déjà pointées ignorées.
- **Le fait** `in_house_orders.pointed` (sujet : la société du restaurant ;
  charge : le mois, les numéros, la note). Pas de `periodClosesAt` : aucune
  clôture de facturation n'est en jeu.
- **L'écran** : un onglet « Restaurants » du pointage, par mois, un
  restaurant par carte, ses commandes avec « Pointer », « Dépointer », et les
  gestes d'O2 (corriger le livré, complément, remplacement — pas « Constater
  l'annulation ») ; les gestes d'acheminement après coup s'y ouvrent s'ils
  admettent une interne, sinon le bâti le note ici sans les élargir.
- **Rien ne touche l'argent** : aucune lecture de l'assiette, du lot, des
  suivis de facturation, du blocage par le pointage. Un e2e le vérifie : une
  interne pointée ne fait naître ni facture, ni ligne d'encaissement, et
  `PointOrdersHandler` la refuse toujours (« introuvable »).
- **Droits** : la ressource du pointage, déjà accordée (pas de ressource
  neuve).

### 2.5 Z2 — le pointage et les clôtures

Relu au bâti (2026-12-05) : **tous les lecteurs suivent déjà, par Z1**, parce
qu'ils lisent le régime ou le critère que Z1 a changés, jamais un total. Z2
n'ajoute aucune ligne de production ; il éprouve le chemin.

| Lecteur                                                                                | Ce qu'il lit                                                            | Pourquoi il suit                                                                                                                   |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| « À constater » (`prisma-unconfirmed-deliveries.reader.ts`)                            | `accountOrderWhere()`                                                   | le critère admet `intended_settlement = 'account'` à total nul                                                                     |
| Pointage, vue par clôture et par date (`readInvoicingBase`, `PointageClosuresReading`) | l'assiette                                                              | même critère                                                                                                                       |
| Le geste « Pointer » (`point-orders.handler.ts`, `pointageFaults`, `pointageGapsOf`)   | l'assiette, puis `isBillable`                                           | un bon à zéro est cohérent pour le simulateur (la facture N1 l'émet) ; aucun écart n'est un montant                                |
| Le juge du livré corrigé (`DeliveredCorrectionJudge`)                                  | `settlementRegime` du sujet (`prisma-shortfall-decision.repository.ts`) | le lecteur passe `intendedSettlement` à `settlementRegimeOf` : `account`                                                           |
| Le juge du complément (`DeliveredSupplementJudge`)                                     | `regime` de l'origine (`prisma-supplement-origin.reader.ts`)            | idem                                                                                                                               |
| L'annulation constatée (`cancellation-rule.ts`, `order-cancellation.ts`)               | le régime                                                               | idem ; l'écriture conditionnée (`prisma-order-cancellation.repository.ts`) prend la branche « total nul », qui pose le même tampon |
| Le solde et sa correction (`OrderBillingCloser`, `AccountOrderSettling`)               | le facturable                                                           | à zéro : `becomeNothingDue()` sur une ligne ouverte, rien sans ligne (Z1)                                                          |
| L'engagement (`isEngaged`)                                                             | `engagementFrom`                                                        | sans facture ni ligne engagée : `free` (au sens de l'engagement), donc corrigeable                                                 |
| La clôture de facturation (émission du mois)                                           | l'assiette                                                              | Z1 : ligne `nothing_due` à l'émission, aucun lot                                                                                   |
| Back-office (onglet Pointage, gestes)                                                  | le contrat servi                                                        | aucun filtre sur le montant ni sur le régime ; rien à changer                                                                      |

Aucune règle d'argent ne change ; aucun contrat ne gagne de valeur.

### 2.4 Une facture « rien à payer »

Le bloc `invoicing` suppose aujourd'hui que toute facture du mois a une
échéance et un moyen (relu par `vitruve` le 2026-12-05) : `Invoice.issue`
exige `dueOn` (`invoicing/invoice/domain/entities/invoice.ts:54,142`), et
`dueOn === null` y signifie « avoir » (`public-invoice-due.ts:17`,
`facturx-mentions.ts:49,56`) ; `monthly-invoice-issuance.ts:79,86,133` pose
mandat ou virement et une échéance à toute facture ; l'état d'encaissement
(`accounting/domain/services/invoice-settlement.ts:96-115`) n'a aucune
branche « total nul ».

- **Une colonne `invoice.nothing_due`** (booléen, défaut `false`, migration
  additive), pas une forme du JSON `payment_means` : `invoiceCollectionMeansOf`
  (`accounting/infrastructure/invoice-collection-means.ts:17-21`) lit tout ce
  qui n'est pas un moyen 58 lisible — `NULL` compris — comme du
  prélèvement, et une facture sans moyen entrerait au lot. Un CHECK tient
  `nothing_due ⇒ total TTC = 0 ∧ due_on IS NULL ∧ payment_means IS NULL ∧
type = 380`. **Le canal** : l'émission vit dans `lafoliecoffee`
  (`monthly-invoice-issuance.ts:70-122`, qui bâtit l'`OrderInvoiceRequest`),
  l'invariant dans `invoicing` ; `nothing_due` traverse donc
  `invoicing/channels/requests/invoices.ts` (la demande), la lecture
  `channels/readings/invoice-headers` (que lit `invoiceCollectionMeansOf`,
  `prisma-collection-candidates.reader.ts:219,230`) et les
  `InvoiceSettlementFacts` de `settlementOf` — jamais une lecture Prisma
  de `public.invoice` depuis `lafoliecoffee` (`lint:prisma-model-ownership`).
  Les **31 fichiers** qui lisent `paymentMeans` ou
  `invoicePaymentMeansSchema` (compté par `vitruve` le 2026-12-05) se
  relisent ; `invoiceCollectionMeansOf` lit `nothing_due` d'abord.
- **`Invoice.issue`** accepte `nothing_due` si et seulement si le TTC est
  nul, et refuse alors échéance et moyen. **L'émission du mois** le pose au
  lieu du mandat ou du virement quand le total du payeur est nul.
- **« Pas d'échéance » cesse de vouloir dire « avoir »** : chaque lecteur de
  `dueOn === null` lit le type (380/381) ou `nothing_due` — l'avis
  (`invoice-notice-wording.ts:47`, qui sinon ne partirait pas), les mentions
  Factur-X (`facturx-mentions.ts:49,56`, « Avoir : sans échéance »),
  `public-invoice-due.ts:17`, les impayés au virement
  (`prisma-unpaid-transfer-invoices.reader.ts:136`), l'état
  (`invoice-settlement.ts:113`), et ceux qui propagent `null`
  (`prisma-monthly-invoices.reader.ts:212`, `monthly-issued-invoices.ts:73`).
  **Non-régression** : un test par lecteur sur un avoir réel (rendu, avis,
  état) inchangé, octet pour octet pour le Factur-X d'un avoir.
- **L'état d'encaissement** : un état neuf **`nothing_due`** (« rien à
  régler »), pas `settled` — dans le code, « soldé » veut déjà dire
  `billable_total_cents` posé (`billable-order-criterion.ts:5-15`). Il
  sort des impayés au virement et des relances. Le contrat servi
  `MyInvoiceSettlementStatus` (`packages/contracts/src/my-issued-invoices.ts:36-46`)
  est lu en `Record` exhaustif par la boutique seule
  (`mes-factures/invoice-format.ts:54,86`, `invoice-dialog.ts:54`) : **deux
  déploiements** (§ 0) — d'abord le contrat et la boutique qui savent dire
  « rien à régler », ensuite l'API qui l'envoie. Le « montant dû » du
  registre (`my-invoices-ledger.ts:32-37`, ensemble `DUE`) n'inclut pas
  `nothing_due` : un test. Le back-office, lui, lit l'état des **bons**
  (§ 2.1, relevé du cycle), pas celui de la facture.
- **Les documents** : l'avis (`invoice-notice-wording.ts:47-56`) et le PDF
  (`invoice-pdf-summary.ts:173`) disent « Net à payer : 0 € — rien à
  régler » ; le Factur-X (`facturx-settlement.ts:69-110`) n'écrit ni moyen,
  ni IBAN, ni RUM, ni échéance. Conformité EN 16931 (BR-CO à net nul)
  **vérifiée au validateur avant de bâtir le rendu** — non vérifiée à ce
  jour.
- **Chorus** (décidé par Hugo le 2026-12-05) : la question part au cabinet —
  le dépôt est une obligation envers l'acheteur public, pas une modalité de
  paiement. D'ici sa réponse, une facture `nothing_due` d'un acheteur public
  **se dépose comme les autres** ; aucun filtre dans
  `prisma-chorus-invoices.reader.ts`.
- **Le geste de sortie** : `assertWithinCorrected` (`invoice-invariants.ts:118`)
  refuse un avoir nul ; l'avoir **à zéro** devient permis contre une facture
  `nothing_due`, et seulement elle.
- **Irréversible, deux fois** : la facture à zéro consomme un numéro ; si
  elle était une erreur, l'avoir à zéro en consomme un second. Deux pièces
  définitives, sans argent, pour une facture qui ne devait rien (accepté par
  Hugo le 2026-12-05).
- **Les exports** : l'export des ventes et l'export comptable (VE3, plan
  d'une autre session) acceptent une facture et des ventes à zéro ; un test
  chacun, à coordonner avec VE3.

## 3. Lots

| Lot                                   | Contenu                                                                                                                                                                      | Touche                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| N0 ✅ (2026-12-05, bâti, non déployé) | Les contrats et les fronts savent dire « rien à régler » : `MyInvoiceSettlementStatus` (boutique), `OrderCollectionStateView` (relevé du cycle, back-office) — déploiement 1 | contrats, boutique, back-office |
| N1 ✅ (2026-12-05, bâti, non déployé) | La facture `nothing_due` (§ 2.4) : colonne, émission, lecteurs de `dueOn === null`, état, documents, avoir à 0                                                               | `invoicing`, `accounting`       |
| Z1 ✅ (2026-12-05, bâti, non déployé) | Le régime « au compte à zéro » (colonne figée), le critère et ses lecteurs, l'état `nothing_due` des bons (migration, agrégat, assemblage, gestes), les exports              | API, contrats                   |
| Z2 ✅ (2026-12-05, bâti, non déployé) | Le pointage et les clôtures suivent (§ 2.5) : aucun lecteur à changer, des tests aux trois niveaux                                                                           | API, back-office                |
| O1 ✅ (2026-12-05, bâti, non déployé) | Les juges admettent `offered` et `in_house`, sans argent ; le complément offert                                                                                              | API                             |
| O2 ✅ (2026-12-05, bâti, non déployé) | Les dialogues : le récapitulatif d'une offerte ou d'une interne                                                                                                              | back-office                     |
| I ✅ (2026-12-05, bâti, non déployé)  | Pointer les commandes d'un restaurant (§ 2.3, § 2.7)                                                                                                                         | API, back-office                |
| D                                     | La doc d'état ; ce plan retiré                                                                                                                                               | doc                             |

N0 précède N1 (contrat étendu avant d'être servi). N1 précède Z1 : sans lui,
la première commande à zéro facturée produirait une facture lue comme un
prélèvement. **N1 touche des pièces réelles** — le sens de « pas
d'échéance » pour les avoirs, `assertWithinCorrected` — d'où ses tests de
non-régression avoir par avoir ; il ne produit aucune facture `nothing_due`
tant que Z1 n'est pas déployé.

Tests aux trois niveaux : le régime (domaine), les juges (handler), e2e —
une commande au compte à zéro facturée et non prélevée ; une offerte dont le
livré est corrigé, validé, sans aucune ligne d'argent ; une interne corrigée
dont le récapitulatif se réémet.

## 4. Questions ouvertes

Aucune (tranchées par Hugo le 2026-12-05, cf. l'en-tête).

## 5. Ce que `vitruve` a contredit (2026-11-30)

Trois bloquants sur la v1 : déduire `account` d'une commande de société à
zéro ouvrait un prélèvement que personne n'a accepté (le choix de la carte
est effacé à la passation, et la révision d'une commande montée de 0 à 30 €
serait passée) — d'où la colonne figée ; le complément d'une offerte ne peut
pas naître par la fabrique actuelle ; le bon de fidélité reste refusé à la
correction. Et : le critère écartait aussi les offertes sans le dire ; le lot
lève sur un montant nul ; neuf lecteurs du critère, pas quatre ;
rétroactivité ; la valeur offerte jamais recalculée ; un numéro de facture
consommé à jamais.

## 6. Ce que `vitruve` a contredit sur la v3 (2026-12-05)

Trois bloquants : « aucune échéance, soldée à l'émission » n'avait pas de
mécanisme dans `invoicing` (d'où le § 2.4) ; pointer une interne la faisait
entrer dans l'assiette de facturation (d'où la seconde source, § 2.3) ;
l'exclusion du lot était décrite sur les factures alors que le lot part des
bons (résolu par la facture soldée et ses bons). Et : Chorus, l'avoir à zéro
refusé, quatorze lecteurs et non neuf, les exports, des numéros de ligne
périmés.

## 7. Ce que `vitruve` a contredit sur la v4 (2026-12-05)

Trois bloquants : « ses bons soldés » n'avait pas de forme en base (d'où le
bon à zéro écarté à la lecture du lot) ; `nothing_due` sans lieu aurait été
lu comme un prélèvement (d'où la colonne et son CHECK) ; le geste de
pointage refusait une interne (d'où le lot I, geste à part). Et : le
contrat servi des statuts, six lecteurs de `dueOn === null` et non trois,
Chorus comme obligation légale, la double pièce de l'avoir à zéro, N1 qui
touche des avoirs réels, « soldé » à deux sens.

## 8. Ce que `vitruve` a contredit sur la v5 (2026-12-05)

Écarter le bon à zéro « à la lecture » échouait trois fois : une facture
mixte sortait du lot en silence (`collection-assembly.ts:263-265`), le
relevé du cycle lisait l'absence comme « à prélever »
(`prisma-cycle-orders.reader.ts`), et le repli `load` fabriquait `due(0)`
que la base refuse (500 sur deux gestes). D'où l'état `nothing_due` sur la
ligne d'encaissement du bon. Et : le canal `invoicing` à chiffrer dans N1,
le back-office qui lit les bons et non la facture, le montant dû du
registre, quinze lecteurs et non quatorze.

## 9. Ce que `vitruve` a contredit sur la v6 (2026-12-05)

Quatre bloquants : l'imputation d'un virement levait sur le bon
`nothing_due` d'une facture mixte ; `blockedOf` passait la facture mixte en
« en traitement » ; l'annulation d'un bon au compte à zéro écrivait une
ligne `cancelled` à 0 (500) ; l'enum et le CHECK ne tiennent pas dans une
même migration. Et : le garde de `due(0)` n'existait pas, l'écrivain n'était
pas nommé (`link()` sert aussi l'avoir), `CollectableInvoice` n'avait pas
l'information, les gestes rendaient un 404, le sort du bon après l'avoir.
La frontière, elle, tient : `order_collection` et `link()` sont tous deux à
`lafoliecoffee/accounting`.

## 10. Ce que `vitruve` a contredit sur la v7 (2026-12-05)

Trois bloquants : deux lecteurs en SQL brut des virements
(`transfer-trace.sql.ts`, la cohérence des imputations) se trompaient sur une
facture mixte ; « retirer une ligne `excluded` » était un DELETE sans
mécanisme ni droit ; le garde de `revalue` refusait la révision vers zéro
d'une ligne `due`. D'où la transition `becomeNothingDue()` depuis toute
ligne ouverte, sans suppression. Et : le solde à facturable nul d'un bon
positif, l'écrivain partagé par trois émetteurs (paramètre explicite), un
critère de « zéro » unique, le gel des montants à défaire par une
refacturation future.

## 11. La relecture de la v8 (2026-12-05)

**Aucun bloquant.** Une ligne dans un lot est `batched`, jamais `due` : la
transition ne la touche pas. Le critère se lit dans `lafoliecoffee` seul. Le
refus de la révision montante ne casse aucun parcours (un bon à zéro non
facturé n'a pas de ligne). Corrigés : les deux appelants de la transition
dits défensifs ; l'écrivain relit les montants dans sa transaction ; le
devis de période passe `account`, son gel à vérifier au bâti ; le motif
d'exclusion remis à null ; le nom du CHECK des lignes.

## 12. Ce que le bâti de N1 a appris (2026-12-05)

- **L'avoir à zéro n'a pas encore de geste.** L'invariant le permet contre
  une facture `nothing_due` (`assertWithinCorrected`), mais le seul émetteur
  d'avoir, `Invoices.credit`, ne sert que le remboursement et refuse avant
  (`credit_not_prepaid`). Le geste « annuler une facture rien à payer » est à
  concevoir — avec la facture libre, qui a le même besoin.
- **Le filet « payeur public au prélèvement »** aurait refusé toute facture
  publique à zéro (un moyen absent y vaut « autre ») : `settlementKindOf`
  rend désormais `nothing_due`, ce qui tient la décision Chorus.
- **Le sens inverse n'est pas refusé** : une facture à TTC nul sans
  `nothing_due` passe encore l'agrégat. Le refuser pourrait casser une
  émission vivante ; à reprendre avec Z1, quand une commande à zéro entrera
  dans l'assiette.
- **Le récapitulatif du staff** (`invoice-recap-support.ts`) dit « payée »
  pour une facture `nothing_due` : vrai en substance, à préciser avec Z1.
- **Conformité** : le Factur-X d'une facture à zéro passe le Schematron
  EN 16931, le XSD et le Schematron Factur-X du dépôt ; veraPDF et Mustang
  non lancés.

## 13. Ce que le bâti de Z1 a appris (2026-12-05)

- **Migrations** : `20261205150000_le_reglement_voulu` (l'énumération
  `IntendedSettlement`, la colonne nullable et le déclencheur
  `orders_intended_settlement_frozen`, qui la fige comme le lieu de
  règlement), `20261205150100_l_encaissement_rien_a_regler` (la valeur seule)
  et `20261205150200_le_montant_d_un_bon_rien_a_regler` (le CHECK
  `order_collection_amount` retiré et reposé sous le même nom, dans une seule
  transaction). Retours arrière dans `prisma/rollback/`.
- **Le règlement voulu est posé par deux chemins**, pas un :
  `requiresCardFor` (boutique, passation sans personne devant l'écran) et le
  choix de l'équipe dans `staff-order-placement.ts` (`account` → `account`,
  `link` → `card`, `offered` → rien). Le complément d'un bon au compte naît
  `account`. Le particulier de la boutique et l'offerte restent `NULL`.
- **`accountOrderWhere` met sa disjonction sous `AND`** : un appelant
  (`prisma-payer-uninvoiced-orders.reader.ts`) étale le critère à côté de son
  propre `OR`, qui l'aurait écrasée en silence.
- **Les gestes refusent par l'agrégat, pas avant `load`** : `load` rend
  `OrderCollection.nothingDue()` pour un bon soldé à zéro sans ligne, et tout
  geste d'argent sur `nothing_due` lève `NothingDueOrderError` (409, le
  message du § 2.1) avant toute écriture. Même effet que « lire le montant
  avant `load` », sans second port. **L'imputation d'un virement ne lève pas** :
  elle saute le bon `nothing_due` (§ 2.1, paragraphe de l'imputation) — le
  paragraphe des gestes, qui la citait parmi ceux qui lèvent, contredisait
  l'autre ; la facture mixte imputée l'a tranché.
- **Le gel `orders_billable_frozen` ne couvre pas le devis de période avant
  le solde** : il ne se déclenche que si `billable_total_cents` était déjà
  posé. Un bon à zéro facturé par devis puis soldé une PREMIÈRE fois au-dessus
  de zéro n'est pas gelé par la base ; l'agrégat le refuse
  (`alignOnSettlement` sur `nothing_due` → `NothingDueOrderError`), le solde
  n'est pas posé et le refus est journalisé par `OrderBillingCloser`
  (« Solde non posé »). Un facturable qui dépasse un total commandé nul n'a
  pas de chemin connu ; le cas reste à surveiller.
- **Le contrôle de cohérence des virements** filtre `nothing_due` dans la
  lecture (`PrismaBankTransferTraceReader.invoicesOf`), pas dans
  `bank-transfer-consistency.ts` : les fonctions pures ne voient que les bons
  à régler.
- **La facture 380 à TTC nul sans `nothing_due` est refusée par l'agrégat**
  (§ 12) : aucune émission vivante ne la produit — le mensuel et le devis de
  période posent `nothing_due` à total nul, la facture carte d'un bon tout
  remboursé n'est pas émise (`card-invoicing.ts`, `fully_refunded`).
- **Le récapitulatif du staff n'est pas fait** (§ 12) : dire « rien à
  régler » demande une valeur neuve de `InvoiceRecapSettlement`, un contrat
  servi que le back-office lit. Il lui faut son propre premier déploiement
  (contrat et écran), comme N0 l'a été pour les deux autres — ce plan ne
  l'avait pas ordonné. D'ici là, une facture `nothing_due` y reste « payée ».
- **L'export comptable (VE3)** n'est pas bâti par ce lot : il appartient au
  plan d'une autre session. L'export des ventes ne filtrait déjà pas le
  total : une vente à zéro y figure à 0 € (un test).

## 14. Ce que le bâti de Z2 a appris (2026-12-05)

- **Z1 avait déjà tout fait suivre** : le pointage, « À constater », les deux
  juges, l'annulation constatée et la clôture lisent le régime ou
  `accountOrderWhere`, que Z1 a changés. Aucun ne lisait un total. Z2 n'est
  que des tests : `pointage-batch.spec.ts` (domaine : un bon à zéro sans
  écart), `delivered-correction-desking.spec.ts` (application : à zéro voulue
  au compte, corrigeable ; sans règlement voulu, refusée « sans montant »),
  `account-order-at-zero-pointage.e2e-spec.ts` (pointée, corrigée en livré,
  close, facturée à zéro, jamais prélevée ; un bon positif dont la correction
  rend le facturable nul passe sa ligne `due` en `nothing_due`).
- **La colonne « Touche » du lot (« API, back-office ») était large** :
  le back-office n'a aucun filtre de montant ni de régime sur ces écrans.
- **Deux refus restent, et ce sont des règles d'argent** (non touchées) :
  le remplacement « au prix d'origine » d'une commande à zéro est refusé
  (`no_target`, `substitution-invoice-target.ts` : la base qui baisse est
  nulle) ; « au prix du remplacement » passe. Et un complément sur une
  origine ramenée à zéro par une promotion de panier encore ouverte se
  chiffre à zéro et est refusé (`SupplementNothingToBillError`) — lu dans le
  code, pas éprouvé par un test. À trancher
  par Hugo s'il le faut, hors de ce plan.
- **Le pointage tombe à la correction** d'un bon à zéro, comme d'un autre :
  la chute ne lit pas le montant.

## 15. Ce que le bâti d'O1 a appris (2026-12-05)

- **Le bon recomposé d'une offerte se payait.** La recomposition sur le
  livré (`departingSourceOf`) compte chaque article à son prix : l'offre n'est
  pas une règle figée de la commande, elle n'est pas rejouée. Appliquée telle
  quelle, la correction aurait fait d'un bon à zéro un bon à payer, et posé un
  facturable positif sur une commande qui ne doit rien. Le livré corrigé
  d'une offerte ou d'une interne applique donc l'offre au bon recomposé
  (`delivery-notes/domain/services/offered-departure.ts`, même règle que `offeredAmountsOf` à la
  passation) : les termes de la composition restent, la TVA, ses parts, le
  total et les parts TTC tombent à zéro. Ce que la recomposition comptait
  devient la valeur offerte (`OrderOfferedValueRevaluation`, écriture
  conditionnée `offer_nature IS NOT NULL`, dans l'unité de la correction).
  « Recalculée sur la nouvelle version du bon » se lit donc ainsi : sur le
  livré de cette version, avant l'offre — la version figée, elle, dit zéro.
- **Le même trou existe déjà, hors de ce lot** : la décision de départ
  incomplet (`termsRefusalOf` n'écarte pas l'offerte) recompose le bon d'une
  offerte au prix, sans offre, et le solde la somme. Non touché ; à trancher
  avec le reste du départ incomplet.
- **Aucune ligne d'argent en aval, vérifié par l'e2e** : le solde de
  l'offerte reste à zéro, `alignOnSettlement(0)` ne trouve aucune ligne
  d'encaissement, le fait `order.billing_settled` n'atteint ni la facture
  carte ni le remboursement du reste (pas de carte), aucune facture ni lot.
  Aucune migration : `orders_after_the_fact_shape` et
  `orders_offer_together` admettent déjà un complément offert.
- **Le motif de refus** : `regime_refused` remplace `not_account` dans les
  deux juges (codes `delivery_notes.correction.regime_refused`,
  `orders.supplement.regime_refused`). Le code n'est lu par aucun front ni
  par `@lfd/contracts` (le refus de l'aperçu y est une chaîne libre) :
  rien à déployer en deux temps.
- **Le complément offert** (`Order.offeredSupplement`) recopie l'offre
  entière de l'origine — nature, texte, choix de prévenir — et ne pose aucun
  règlement voulu ; il refuse un complément qui ne vaut rien
  (`orders.supplement.offered_without_value`). Son aperçu montre un total
  nul : la valeur n'y est pas, l'écran (O2) aura à la dire.
- **Pas de fait `order.offer_revalued`** à la correction : il est clé par
  révision, et une correction n'en est pas une. La valeur réécrite n'est
  donc pas au fil d'activité ; à décider avec O2 si l'écran en a besoin.
- **Le remplacement** passe par les deux juges et compose son complément par
  la même fonction : il suit, sans test dédié à une offerte.

## 16. Ce que le bâti d'O2 a appris (2026-12-05)

- **Aucun écran n'ouvre ces dialogues pour une offerte ou une interne.**
  Les trois gestes (« Corriger le livré », « Des articles en plus », « Un
  article remplacé ») ne s'ouvrent que depuis la ligne d'un bon dans
  l'onglet des clôtures du pointage (`order-adjustment-gestures`, seul hôte,
  vérifié le 2026-12-05), et ce pointage est rangé par payeur : une offerte
  n'y est « pas concernée », une interne n'y entre qu'avec le lot I. L'API
  admet le geste, les dialogues savent le dire, mais personne ne peut encore
  les ouvrir sur une offerte. **Décision à prendre** : où s'ouvrent les
  gestes d'une offerte (la page de la commande ? un onglet du pointage ?) —
  pour une interne, l'écran du lot I est l'endroit naturel. O2 n'a posé
  aucune entrée : l'emplacement d'un écran dit le modèle, il ne se choisit
  pas au détour d'un lot.
- **La valeur dans l'aperçu, par extension.** Les trois aperçus portent un
  champ facultatif `withoutMoney` (`@lfd/contracts` : `DeliveredCorrectionPreviewView`,
  `DeliveredSupplementPreviewView`, `SubstitutionPreviewView`), absent pour
  une commande qui paie : le régime (`offered` ou `in_house`) et la valeur
  TTC, avant et après pour une correction ou un remplacement, seule pour un
  complément. `seen` n'a pas changé : le geste compare toujours les mêmes
  totaux, à zéro.
- **« Avant » se lit au même calcul qu'« après »**, pas sur la valeur gardée
  (`offered_total_cents`) : le livré du bon remis recomposé, avant l'offre
  (`offeredValueBefore` de `deliveredCorrectionOutcomeOf`). La valeur gardée
  d'une offerte jamais corrigée est celle de la passation, et la comparer à
  une recomposition ferait dire à l'écart autre chose que la correction.
  Conséquence assumée : « Valeur offerte, bon remis » peut différer de la
  valeur affichée sur la fiche de la commande ; elle ne diffère que si la
  recomposition ne rend pas la passation.
- **Le dialogue de validation ne le sait pas.** La carte d'une proposition
  et la confirmation (`PROPOSAL_GESTURE_WORDS.*.confirmMessage`) disent
  encore « la facture suivra » et montrent `seen` (0 € → 0 €) : la vue d'une
  proposition (`AdjustmentProposalView`) ne porte pas le régime. À étendre
  avec le lot qui ouvrira les gestes d'une offerte — tant qu'aucun écran ne
  les ouvre, aucune proposition d'offerte n'existe.
- **Le fil d'activité de la valeur réécrite** (§ 15) : aucun fait n'est
  posé. **Décision à prendre** : le récapitulatif de l'aperçu suffit-il, ou
  la fiche de la commande doit-elle dire « valeur offerte réécrite par la
  correction du … » ? Si oui, un fait par correction (pas par révision),
  et son lecteur côté croissance (`on-order-offer-revalued` existe déjà, clé
  par révision).
- **Le remplacement d'une offerte** a son récapitulatif côté écran et un
  aperçu qui le sert, sans test d'API dédié (comme O1) : la valeur d'après
  additionne le bon corrigé et le complément offert.

## 17. Ce que l'entrée des offertes au pointage a appris (2026-12-05)

- **Elle ne touche aucun montant.** La lecture est un troisième port
  (`OfferedOrdersReader`), branché dans `PointageClosuresReading` à côté de
  `ClosureBoardSource` : `closureBoard`, `PointOrdersHandler`, l'émission et
  le lot n'en savent rien. L'e2e `offered-order-at-pointage` le vérifie : la
  clôture garde ses comptes, la facture du client vaut la somme de ses bons
  non offerts, l'offerte n'a ni ligne d'encaissement, ni ligne de facture, ni
  pointage.
- **La vue par jour la suit, le calendrier non.** `closuresOfDay` garde une
  clôture qui n'a qu'une offerte ce jour-là ; `daysOfMonth` ne compte pas ses
  jours : un jour « pointé » ne doit pas devenir « à pointer » à cause d'une
  commande qui ne se pointe jamais.
- **Pas de reprise des retards.** Une offerte remise dans une période déjà
  close n'apparaît sous aucune clôture à venir : elle n'est jamais facturée,
  rien n'est à rattraper. Une offerte remise il y a plus d'une période ne
  s'ouvre donc plus depuis le pointage — la fiche de la commande reste le
  seul chemin pour la retrouver, sans geste.
- **Le panneau d'un payeur (`GetPointageClosurePayerHandler`) ne la sert pas** :
  aucun écran n'appelle `closurePayer` (vérifié le 2026-12-05 : seul le
  service le déclare), et l'étendre aurait doublé la lecture sans écran pour la montrer.
- **La proposition dit « sans argent » par sa commande, pas par son geste.**
  `withoutMoney` se lit à la liste (`WithoutMoneyRegimesReader`, une lecture
  par page), pas figé dans la proposition : une offerte reste une offerte, la
  révision refuse de changer le régime (`settlementRegimeOf`). Le sort d'une
  validée (« Mes propositions ») le dit aussi.
- **Reste du § 16, inchangé** : le fil d'activité de la valeur réécrite
  (aucun fait), et le remplacement d'une offerte sans test d'API dédié.

## 18. Ce que le bâti du lot I a appris (2026-12-05)

- **Le jour de service est la date demandée** (`requested_delivery_date`) :
  `InHouseOrdersReader.servedBetween` filtre dessus, `received_on` dit la
  remise. Les arrêts ouverts se lisent sur la même fenêtre de jours
  (`OpenStopOrdersReader.orderIdsServedBetween(début, fin du mois)`).
- **Le lot se relit par le mois entier**, sous le verrou des lignes : le
  port n'a qu'une méthode (`servedBetween`), et « interne de ce restaurant
  dans ce mois » est exactement ce qu'il rend. Pas de `amongIds`.
- **Les écarts sont ceux de l'acheminement seulement** — `delivery_unknown`
  (pas remise), `open_stop`, `proposal_pending` —, réutilisant les codes et
  les libellés du pointage par clôture ; aucun écart d'argent.
- **Le fait** `in_house_orders.pointed` est au catalogue (`month` en chaîne
  libre, comme le `month` des faits de la facture : un motif y casse la
  clôture des phrases du back-office), rangé sous « comptabilité » au fil
  d'activité (préfixe `in_house_orders.`), avec sa phrase.
- **L'écran** est un onglet de page « Restaurants », après « Pointage » (et
  non une troisième vue de l'onglet « Pointage », qui est par entité
  émettrice) : un mois, un restaurant par carte, « Pointer »,
  « Dépointer » (route commune) et les trois gestes du livré.
- **Les gestes d'acheminement après coup** (`record-handover-after-the-fact`,
  `resolve-stop-after-the-fact`) n'ont aucun juge de régime : ils admettent
  une interne (vérifié le 2026-12-05 en lisant
  `AttestingHandoverAdjustmentDesk` et `ResolvingStopAdjustmentDesk`). Ils ne
  s'ouvrent pas encore depuis l'onglet « Restaurants » : leurs dialogues
  vivent dans « À constater » et « Arrêts ouverts ». À brancher si Hugo le
  veut.
- **Aucune migration** ; aucune lecture de l'assiette, du lot ni des suivis
  de facturation. L'e2e `in-house-orders-pointage` vérifie qu'une interne
  pointée ne fait naître ni facture ni ligne d'encaissement, et que
  `PointOrdersHandler` la refuse (« dans aucune facture à venir »).
