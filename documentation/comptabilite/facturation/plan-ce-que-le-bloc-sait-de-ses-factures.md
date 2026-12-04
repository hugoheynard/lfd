# Plan — ce que le bloc sait de ses factures (les listes d'exclusion)

> 📐 **Plan v2.1, 2026-12-03, contredit deux fois par vitruve** — reste
> 0 bloquant, 0 sérieux (§ 9). Ouvert sur `feat/invoicing` après
> l'étape C de B6 (`8b2ecb15d`). Il suit le plan du bloc
> ([`le-bloc-invoicing.md`](le-bloc-invoicing.md), § 9.2) et ne se bâtit
> **qu'après son B8** (Hugo, 2026-12-03 : « note-le, mais on finit d'abord
> le plan d'origine »). Q1 tranchée par Hugo (§ 8).

## Partie 1 — en très simple

Le bloc `invoicing` garde les factures. L'application garde ce qui leur
arrive ensuite : un virement qui en règle une, un dépôt sur Chorus Pro.

Pour deux écrans, il faut les deux à la fois :

- **« À rapprocher »** (les factures au virement pas encore réglées) ;
- **« Chorus Pro »** (les factures d'un organisme public, à déposer ou
  déposées).

Depuis B5, l'application envoie au bloc la liste de **tout ce qu'il faut
écarter** — toutes les factures déjà réglées, toutes celles déjà
déposées. Ces listes ne font que grandir.

La correction : **le bloc tient lui-même ce qu'il lui faut pour répondre.**

```mermaid
flowchart LR
  subgraph Avant
    A1[application] -- "liste de toutes les réglées" --> B1[bloc]
    B1 -- "les autres" --> A1
  end
  subgraph Après
    A2[application] -- "ce virement règle ces factures, une fois" --> B2[bloc]
    A2 -- "les factures à rapprocher ?" --> B2
    B2 -- "réponse, une requête" --> A2
  end
```

- **Chorus** : le journal des dépôts ne parle que de factures. Il
  déménage dans le bloc, avec ses gestes, son écran et la transmission ;
  ce que l'application en affiche ailleurs (« Mes factures », le détail
  staff, le récapitulatif) se lit par une lecture du bloc, facture par
  facture de l'écran.
- **Réglée par virement** : quand le staff enregistre un virement reçu,
  l'application le dit au bloc dans la même transaction, et le bloc le
  range chez lui, pour toujours. Toutes les lectures de « réglée par
  virement » lisent alors ce registre.

L'existant est recopié une fois, par migration, après un essai à sec sur
la production.

## Partie 2 — technique

### 1. Ce qui existe (ouvert le 2026-12-03, `8b2ecb15d`)

**Le rapprochement des virements.**
`lafoliecoffee/accounting/infrastructure/prisma-unpaid-transfer-invoices.reader.ts` :

- `settledInvoiceIds()` lit **toutes** les factures `380` dont un bon cite
  un virement (`invoice_order × order_collection`,
  `bank_transfer_id IS NOT NULL`) et les passe en `exceptIds` à
  `TransferInvoiceCandidates`, qui en fait un `id NOT IN (…)`. **Liste 1.**
- `tracesOf()` rejuge sur les candidates `SETTLING_TRANSFER_OF_INVOICE_I`
  et `PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I` (`transfer-trace.sql.ts`), et
  lit le journal Chorus de chacune en SQL brut.

**Une seconde lecture de « réglée par virement ».**
`prisma-transfer-invoices.reader.ts:49` lit `SETTLING_TRANSFER_OF_INVOICE_I` :
c'est lui qui nourrit le refus de l'agrégat `ReceivedBankTransfer` de
citer une facture déjà réglée. Le contrôle de cohérence
(`bank-transfer-consistency.ts`, `prisma-bank-transfer-trace.reader.ts`)
compare les bons et les affectations du bloc `payment`.

**Qui règle par virement.** Un seul écrivain de `bank_transfer_id` :
`record-bank-transfer.handler.ts:152`, `collection.settleByTransfer(transfer.id, stamp)`
pour **chaque bon de chaque facture citée** par le virement ; aucun SQL
brut, aucun semis, aucune migration ne l'écrit (relevé par la
contradiction, 2026-12-03). `OrderCollection.settleByTransfer`
(`order-collection.ts:223`) est **terminal** : aucun geste n'accepte
`settled_by_transfer` en entrée, et le CHECK
`order_collection_settled_by_transfer_cites_it` lie l'état à la colonne.
Un bon n'appartient qu'à une facture `380` (index
`invoice_order_invoiced_once`), et `settleOrders` règle tous les bons ou
lève : « un bon cite un virement » ↔ « la facture est citée par ce
virement ».

**Le registre du bloc `payment`.** `payment.transfer_allocation`
(`transfer.prisma`) porte déjà « une facture, un virement »
(`@@unique([subjectType, subjectId])`, `subject_type = 'invoice'` seul).
`invoicing` ne peut pas le joindre (schéma d'un autre bloc), et le lire par
le canal `payment` rendrait une liste : le problème même.

**Chorus Pro.** Le journal `invoice_chorus_deposit` (`invoice_id` FK vers
`invoice`, `kind` `deposited | rejected | accepted`, `occurred_on`,
`reason`, `staff_id`, `staff_name`, `recorded_at`). Ses écrivains : trois
handlers `note-chorus-*`, par `prisma-chorus-deposit.repository.ts`. Ses
**lecteurs** (relevés le 2026-12-03) :

| Lecteur                                                                                                                                                                                                                                                      | Ce qu'il en fait                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `prisma-chorus-invoices.reader.ts`                                                                                                                                                                                                                           | l'écran : `toDeposit` (**liste 2**), `deposited` (**liste 3** : tous les déposés puis `InvoiceHeaders.byIds`) |
| le lecteur des états de dépôt (`prisma-chorus-standings.ts` depuis X1), par `issued-invoice-view-support.ts`, `my-invoices-view-support.ts` et cinq handlers de lecture (détail staff, factures d'une commande, d'une société, « Mes factures » et sa pièce) | l'état Chorus d'une page de factures                                                                          |
| `monthly-issued-invoices.ts`                                                                                                                                                                                                                                 | le récapitulatif                                                                                              |
| `prisma-unpaid-transfer-invoices.reader.ts` (`tracesOf`)                                                                                                                                                                                                     | l'état Chorus des candidates                                                                                  |
| `chorus-deposit-rows.ts` (`withChorusDeposits`, `chorusStandingOfRows`, `PUBLIC_LEGAL_FORMS`)                                                                                                                                                                | les briques des trois précédents et de l'écrivain                                                             |

Et l'abonné durable `TransmitPublicInvoice` (`transmit-public-invoice.handler.ts:26`,
`@DurableHandler({ type: INVOICE_ISSUED, subscriber: TRANSMIT_PUBLIC_INVOICE })`)
avec son port `EInvoiceTransport` / `ManualChorusDeposit`.

### 2. Chorus : le journal et la transmission déménagent dans le bloc

Transmettre une facture est le travail du bloc. Passent dans
`src/invoicing/transmission/`, **mêmes routes, mêmes corps de réponse** :
le journal (dépôt et mapper), les trois gestes, la route du PDF, l'écran
(`to-deposit`, `deposited`), `withChorusDeposits`,
`chorusStandingOfRows`, `PUBLIC_LEGAL_FORMS` (lue par ces seuls fichiers),
et l'abonné `TransmitPublicInvoice` avec son port.

- **L'abonné garde son nom.** `TRANSMIT_PUBLIC_INVOICE` est une valeur
  écrite dans la boîte d'envoi : une livraison en attente au déploiement
  retrouve son abonné. C'est déjà un `@DurableHandler` ; il écoute
  désormais un fait de **son** bloc (`invoice.issued`).
- **La table ne bouge pas** (nom, schéma `public`) : seul son propriétaire
  change. La clé `invoiceChorusDeposit → invoice` cesse de traverser et
  sort de `foreignKeys`.
- **L'auteur** se nomme par l'annuaire du staff (`StaffAuthorDirectory`) :
  `invoicing → staff` est admis.

**Les deux requêtes de l'écran**, dans le bloc, gardent **tous** les
filtres d'aujourd'hui :

- à déposer : `type = '380'`, forme publique, **aucun avoir**
  (`creditNoteCount = 0`), `NOT EXISTS` au journal, puis le second
  jugement `isPublicInvoice` ;
- déposées : `EXISTS` d'un `deposited`, même filtre de société, triées par
  date de dépôt.

`BuyerFormInvoices` disparaît du canal : son seul appelant est l'écran,
qui déménage (`prisma-chorus-invoices.reader.ts:33,44`). Une liste ne peut
plus être passée.

**Les lecteurs restés à l'application** lisent l'état Chorus par une
lecture nommée **par lot**, `ChorusStandings.of(invoiceIds)`, publiée par
le canal : la page de « Mes factures », le détail staff, le récapitulatif,
les candidates du rapprochement. Le lot est la page affichée, jamais
l'historique.

### 3. Le règlement par virement : le bloc le range

Une table du bloc, `invoice_transfer_settlement` :

| Colonne             | Sens                                                                     |
| ------------------- | ------------------------------------------------------------------------ |
| `invoice_id`        | PK et FK interne vers `invoice` ; une facture, un règlement              |
| `bank_transfer_ref` | l'identifiant du virement reçu, **opaque** (pas de FK : à l'application) |
| `settled_at`        | l'instant de l'enregistrement                                            |

- **Immuable** : un déclencheur refuse `UPDATE` et `DELETE`.
- **Écrite par une demande du canal**,
  `InvoiceSettlements.recordTransfer({ invoiceIds, bankTransferRef })`, un
  port à part d'`Invoices` (la porte unique ne s'élargit pas), dans l'unité
  de travail de l'appelant. Un seul appelant : `record-bank-transfer.handler.ts`,
  après `settleOrders`, avant `seal`. Une facture déjà réglée est refusée
  par code (`invoice_already_settled`) en TypeScript avant l'écriture.
- **C'est la seule lecture de « réglée par virement ».**
  `TransferInvoiceCandidates` perd `exceptIds` (retiré du type) et ajoute
  `NOT EXISTS`. `prisma-transfer-invoices.reader.ts` (le refus d'un second
  règlement) et `tracesOf` lisent le registre par une lecture nommée par
  lot (`InvoiceTransferSettlements.of(invoiceIds)`), et
  `SETTLING_TRANSFER_OF_INVOICE_I` disparaît : deux définitions de
  « réglée » ne restent pas en service.
- **La cohérence est vérifiée à trois.** `bank-transfer-consistency.ts`
  compare aujourd'hui les bons et `payment.transfer_allocation` ; il
  compare aussi le registre du bloc (lu par la même lecture par lot).
  Trois registres du même fait, chacun propriétaire du sien (les bons :
  l'encaissement de l'application ; `payment` : l'argent reçu ;
  `invoicing` : la facture) — et un contrôle qui dit quand ils divergent,
  **dans les deux sens** : depuis les bons (comme aujourd'hui,
  `settledOrdersSince`), et depuis le registre, parcouru par `settled_at`
  depuis la même date par une lecture que le bloc publie
  (`InvoiceTransferSettlements.since(date)`). Le sort neuf
  `settlement_without_orders` nomme une ligne du registre sans bon réglé :
  c'est l'écart qui retirerait en silence une facture impayée de « à
  rapprocher ». Dans l'autre sens, `orders_without_settlement` nomme un bon
  réglé dont la facture n'a pas sa ligne au registre (lu par
  `InvoiceTransferSettlements.of` sur les factures des bons réglés depuis la
  date) : l'écart que la fenêtre de transition peut créer.
- **Deux gardes contre un second règlement.** Le refus de l'agrégat lit le
  registre (`invoice_already_settled`) ; `OrderCollection.settleByTransfer`
  (`order-collection.ts:224`) refuse de toute façon un bon déjà réglé. Si
  le registre manquait une ligne (un retour arrière au-delà de X3 sans le
  déclencheur), c'est ce second refus qui tient, avec le message de
  l'agrégat des bons ; l'e2e de X2 fige ce cas.

### 4. La migration, l'essai à sec et la transition

**Avant le déploiement** : un outil `invoicing:transfer-settlements --dry-run`
(lecture seule, sur ordre de Hugo en production) rend ce que la recopie
écrirait et les factures que la vérification refuserait. Le déploiement
ne part que s'il rend zéro refus — contrôle humain, que l'étape 4 de la
migration double. L'outil lit `order_collection` et `invoice_order`, tables
de l'application : il vit sous `lafoliecoffee/accounting/` (inscrit dans
`lint/tools.json`), pas dans le bloc.

**La migration** (lot X2) :

1. crée `invoice_transfer_settlement` et son déclencheur d'immuabilité ;
2. pose les **deux déclencheurs de transition**, l'un sur `UPDATE`, l'autre
   sur `INSERT` :

   ```sql
   CREATE CONSTRAINT TRIGGER order_collection_settles_invoice
     AFTER UPDATE OF bank_transfer_id ON public.order_collection
     DEFERRABLE INITIALLY DEFERRED
     FOR EACH ROW
     WHEN (NEW.bank_transfer_id IS NOT NULL AND OLD.bank_transfer_id IS NULL)
     EXECUTE FUNCTION public.invoice_transfer_settlement_from_order();

   CREATE CONSTRAINT TRIGGER order_collection_settles_invoice_on_insert
     AFTER INSERT ON public.order_collection
     DEFERRABLE INITIALLY DEFERRED
     FOR EACH ROW
     WHEN (NEW.bank_transfer_id IS NOT NULL)
     EXECUTE FUNCTION public.invoice_transfer_settlement_from_order();
   ```

   Le second couvre le cas courant : un bon jamais mis en lot n'a pas de
   ligne `order_collection` (l'absence vaut `due`), et l'image d'avant le
   règle par un `upsert`, c'est-à-dire un `INSERT` (oubli de la v2.1, relevé
   au bâti de X2 et corrigé le 2026-12-04).

   `OLD … IS NULL` dit « vient d'être réglé » sans comparaison `<>` (qui
   vaudrait NULL) ; la clause `WHEN` évite d'empiler un événement différé à
   chaque sauvegarde d'un bon (`saveAll` réécrit toutes les colonnes). La
   fonction lit la facture `380` du bon (`invoice_order`), et insère
   `(invoice_id, NEW.bank_transfer_id, NEW.updated_at)`
   `ON CONFLICT DO NOTHING` — `updated_at`, comme la recopie ;

3. recopie l'existant, `DISTINCT ON (io.invoice_id) … ORDER BY io.invoice_id, oc.bank_transfer_id`,
   `settled_at = oc.updated_at` ;
4. **vérifie** et échoue si une facture a des bons réglés par deux
   virements, ou des bons réglés et d'autres non.

Le déclencheur est posé **avant** la recopie. Un script
`prisma/rollback/<migration>.sql` retire table, fonction et déclencheurs :
**manuel, sur ordre de Hugo**, commenté comme les scripts existants — une
table retirée en production est une suppression.
Dans le pipeline, `migrate deploy` précède la bascule du Worker
(`deploy_lfd_api.yml`) : une migration qui échoue arrête le déploiement
et l'ancienne image reste en service.

**Le nettoyage** (X3, déploiement suivant) : un **contrôle** d'abord —
la migration échoue si une facture a un bon réglé et pas de ligne au
registre (les lignes écrites par le déclencheur pendant la fenêtre sont
ainsi vérifiées ; un bon réglé sans facture `380` n'en attend pas, c'est
l'écart `order_without_invoice` que le contrôle connaît déjà) —, puis le retrait du déclencheur de transition.

**Le retour arrière.** Avant X3 : retour d'image ordinaire, le
déclencheur tient le registre à jour. **Après X3**, un retour à une image
d'avant X2 réglerait des virements sans écrire le registre : il impose de
reposer le déclencheur (le script de X3 en retour) et de rejouer la
recopie, qui est idempotente (`ON CONFLICT DO NOTHING`).

**Le calendrier** du plan du bloc (§ 10) vaut : aucun déploiement du
dimanche soir au lundi 13 h 45, ni le 31 décembre.

### 5. Les portes

- `prisma-model-ownership` : `invoice_chorus_deposit` et
  `invoice_transfer_settlement` à `invoicing` ; `invoiceChorusDeposit →
invoice` sort de `foreignKeys` ; les six lecteurs de l'application
  passent par `ChorusStandings` (sinon la porte rougit).
- `context-boundaries` : l'application n'atteint le bloc que par
  `invoicing/channels/`.
- `durable-cross-block` : `TransmitPublicInvoice` écoute son bloc.
- `controller-buses`, `write-idempotence`, `intent-key-gestures` : le
  contrôleur Chorus déménage avec ses décorateurs et ses clés d'intention,
  inchangés.
- `pdf-specimens` : la route du PDF Chorus garde son exemple, repointé.
- `journal-tracked` : les trois gestes restent tracés.

### 6. Les lots

| Lot                                                                 | Contenu                                                                                                                                                         | Preuve                                                                                                                                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~X1~~ ✅ bâti le 2026-12-04 sur `feat/listes`, commité `ffac0af77` | Chorus déménage (§ 2) : journal, gestes, routes, PDF, écran, abonné ; `ChorusStandings` par lot ; `exceptIds` retiré de la lecture de l'écran                   | e2e `chorus*`, « Mes factures », détail staff, récapitulatif, rapprochement inchangées ; une facture avec avoir semée reste hors de « à déposer » ; portes du § 5 vertes                                                      |
| ~~X2~~ ✅ bâti le 2026-12-04 sur `feat/listes`, non commité         | `invoice_transfer_settlement`, l'outil d'essai à sec, la migration (§ 4), `InvoiceSettlements.recordTransfer`, les deux lecteurs basculés, la cohérence à trois | e2e des déclencheurs (réglé par `UPDATE`, réglé par `INSERT`, sauvegarde sans règlement : rien) ; la recopie égale l'ancien prédicat sur un jeu semé (réglée, non réglée, deux factures d'un virement) ; e2e `bank-transfer*` |
| X3                                                                  | Contrôle du registre, puis retrait du déclencheur de transition                                                                                                 | la migration échoue sur un registre incomplet ; `schema-drift` vert                                                                                                                                                           |

X1 part seul (aucune migration) ; X2 dans le déploiement suivant ; X3
après. `invoicing:compare` reste à 0 : aucun lot ne touche au rendu.

### 7. Hors de ce plan

- `invoicedInCycle` : bornée par une clôture.
- Un règlement par virement **défait** : n'existe pas ; s'il venait, il
  s'écrirait comme un fait de plus dans chacun des trois registres, jamais
  comme un `DELETE`.
- `invoice_payment_declaration` (`paid`) : un règlement **déclaré** par le
  staff, que « à rapprocher » ne lit pas aujourd'hui. Ce plan ne change
  pas ce qu'affiche l'écran.

### 8. Les payeurs passés au virement (décidé par Hugo le 2026-12-03)

« À rapprocher » rend aussi les factures d'un payeur passé au virement
depuis l'émission (`alsoPayers`), et le bloc les rend **toutes**, prélevées
avant le changement comprises, avant que l'application les écarte en
mémoire (`PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I`). Même chose pour une
facture au virement réglée autrement (`settleOtherwise`). Cette croissance
reste, bornée par le nombre de ces payeurs et leur historique.

**Décision : on l'accepte et on la mesure** (choix (a) ; Hugo : « choix 1
mais on documente pour réfléchir au meilleur moyen après »). X2 ajoute au
journal de la lecture le nombre de candidates rendues et le nombre
gardées : l'écart dit ce que coûte ce tri.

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

### 9. Ce que la contradiction du 2026-12-03 a changé

- Chorus a **six** lecteurs, pas deux : `ChorusStandings` par lot, et
  l'abonné déménage sous son nom (bloquant).
- « À déposer » garde l'exclusion des factures avec avoir et le second
  jugement public (bloquant).
- Le déclencheur est écrit, avec `WHEN` et sans `<>` ; `settled_at` dit sa
  source.
- « Réglée par virement » n'a plus qu'une lecture, et la cohérence compare
  trois registres ; le registre de `payment` est nommé, et pourquoi on ne
  le lit pas.
- `alsoPayers` n'est pas borné par l'écran : question Q1.
- Le retour arrière après X3, le script de retour, l'essai à sec, le
  calendrier et le contrôle de fenêtre sont écrits.
- `PUBLIC_LEGAL_FORMS` et `chorusStandingOfRows` ont leur destination ; les
  portes touchées sont nommées.
- Seconde passe (0 bloquant, 2 sérieux, repris) : le contrôle voit l'écart
  dans les deux sens (`settlement_without_orders`) ; les deux gardes d'un
  second règlement sont dites ; `BuyerFormInvoices` disparaît ; l'outil
  d'essai a son bloc ; le script de retour est manuel.
