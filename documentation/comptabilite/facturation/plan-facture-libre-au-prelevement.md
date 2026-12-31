# Plan — la facture libre d'un client prélevé, dans son prochain prélèvement

> 📝 **Plan validé par Hugo le 2026-12-30** (deux factures, un seul débit). **Les cinq lots
> sont faits** ; le prélèvement reste fermé tant que la société ne l'a pas allumé (§ 10). Demandé le 2026-12-29 : « comment je
> fais pour une facture qui s'ajouterait au compte d'un client qui a une
> périodicité ? ». Touche **l'argent**. Il prolonge
> [`plan-facture-libre.md`](plan-facture-libre.md) (§ 2.6, « lot hors plan »).
>
> Une première version **fusionnait** les lignes dans la facture de période.
> `vitruve` l'a contredite : cinq bloquants (§ 4). Cette version-ci l'a été à son tour
> le même jour : cinq bloquants, corrigés ici (§ 6).

# Partie 1 — En simple

L'hôtel des Cimes est prélevé **chaque mois**. Le 12, il prend un buffet à 180 € HT
qui ne vient d'aucune commande.

- **Aujourd'hui** : « Au compte » est refusé, parce qu'il est prélevé.
- **Demain** : « Au compte » émet la facture du buffet tout de suite, à part. Elle
  **attend son prochain prélèvement**, qui la prend avec la facture du mois.

```mermaid
flowchart LR
  B["Facture libre du 12<br/>198 €"] --> P["Un seul prélèvement<br/>le mois suivant<br/>1 398 €"]
  M["Facture du mois<br/>1 200 €"] --> P
```

Le client reçoit **deux factures et un seul débit**, et son avis de prélèvement cite
les deux numéros. La facture libre reste exactement celle du devis : mêmes montants,
mêmes groupes. Elle est prélevée même s'il n'a rien commandé ce mois-là.

| Le client règle par… | « Au compte » aujourd'hui      | Après ce plan                                     |
| -------------------- | ------------------------------ | ------------------------------------------------- |
| virement             | facture à part, à son échéance | inchangé                                          |
| carte par lien       | facture à part, avec son lien  | inchangé                                          |
| prélèvement          | refusé                         | facture à part, **dans son prochain prélèvement** |

**Déjà possible sans rien bâtir** : pour des articles La Folie Coffee, une commande au
compte prise à la place du client rejoint sa facture de période. Elle passe au fournil.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-29)

| Fait                                                                                                     | Où                                                                 |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| « Au compte » sur un payeur prélevé est refusé                                                           | `manual-invoice-terms.ts`, `OnAccountDirectDebitPayerError`        |
| Une ligne de lot encaisse une **liste de factures** ; son montant est la somme de leurs TTC              | `collection-batch-line.ts` ; `collection-debit-drafts.ts`          |
| Un retour de banque se rattache à la **ligne**                                                           | `record-collection-return.handler.ts`                              |
| Le lot part des **commandes**, puis trouve leurs factures : une facture sans commande n'y est jamais vue | `prisma-collection-candidates.reader.ts`, `collection-assembly.ts` |
| L'état d'encaissement est tenu **par commande**                                                          | `order_collection`                                                 |
| « Mes factures » lit les débits par facture, mais « réglé autrement » par commande                       | `prisma-invoice-settlement-facts.reader.ts`                        |

## 2. Ce qu'on bâtit

### 2.1 Un état d'encaissement pour la facture sans commande

Table `public.invoice_collection`, une ligne par facture libre au prélèvement, sur le
modèle d'`order_collection` : mêmes états **sauf `cancelled`** (aucune commande à
annuler), même lien vers la ligne du lot, mêmes contraintes. Elle naît `due`, dans la transaction de l'émission.

**Elle ne concerne que les factures sans commande.** Une facture de bons garde ses
états par commande : deux sources pour une même facture finiraient par se contredire.

### 2.2 L'émission

« Au compte » pour un payeur prélevé fige le moyen `59` et la référence du mandat.
Cette référence est une mention imprimée : le lot rejugera le mandat du jour.

L'échéance est celle du lot de la **prochaine clôture du payeur** après l'émission.
`invoiceDueDay` attend la clôture d'une période et se rabat sur le calendrier de
l'entité : on lui donne la clôture du payeur.

Refusé, en nommant la sortie, si :

- aucun mandat actif et récurrent chez la **société qui facture** ;
- le client suit la facturation d'un principal : facturer le principal ;
- c'est un de nos restaurants ;
- le choix comptable est « Hors circuits » (déjà refusé).

### 2.3 Le lot

- **Quand** : une clôture **du payeur** tombe après l'émission, et au plus tard à la
  clôture du lot. Le calendrier du lot réunit celles de tous les payeurs : sans cette
  règle, un seul client à la semaine ferait débiter à part, dès le lundi, la facture
  libre d'un client au mois.
- **Candidates** : `due` **et** `excluded`, comme les commandes. Une facture écartée se
  représente au lot suivant.
- **Jugement** : le même que la facture du mois (`judged`), avec le client pour
  société : mandat effectif du jour, payeur passé au virement, restaurant maison.
- **Groupement** : la clé existante, `mandat#invoices`.
- **Une ligne sans commande** : la base la refuse (`collection_batch_line_orders`,
  `order_count >= 1`). Le nouveau CHECK exige au moins une commande **ou** une facture ;
  il se pose avant de retirer l'ancien. `NothingToCollectError` doit compter aussi les
  factures libres, sinon un lot qui n'a qu'elles serait annulé.
- **L'écart affiché** (facturé moins somme des bons) ne compte que les factures de
  bons, dans l'aperçu, le CSV et la vue du lot.
- **Une facture dont l'e-mail est retenu** (envoi manuel) se signale avant le dépôt :
  un client ne doit pas être débité d'une facture jamais reçue.

### 2.4 Tous les gestes qui changent l'état

Chacun s'applique aux factures libres dans la **même transaction** :

| Famille  | Gestes                                                                   |
| -------- | ------------------------------------------------------------------------ |
| Lot      | constitution, mise à l'écart, annulation, « Refaire le fichier »         |
| Banque   | dépôt, envoi, rejet du fichier, « jamais envoyé »                        |
| Retours  | saisie, import confirmé, nouvelle présentation, réglée autrement, perte  |
| Hors lot | « réglée autrement » (aujourd'hui par commande seulement), virement reçu |

- **Le virement reçu** boucle sur les commandes : sans elles, rien ne serait soldé et la
  facture resterait prélevable, donc **encaissée deux fois**. Il verrouille, juge et
  solde `invoice_collection`. Le suivi des virements attendus (`transfer-trace.sql.ts`)
  la lit aussi.
- **Un seul verrou** : lot, virement, « réglée autrement » et avoir verrouillent la même
  ligne `invoice_collection`, puis la relisent. Aujourd'hui l'avoir et le lot n'ont
  aucun verrou commun.
- **Les factures écartées s'affichent** avec les commandes écartées, et leur motif.

### 2.5 L'avoir

| État de la facture                            | Avoir                                                                                                                 |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `due`, `excluded`                             | total seulement : la facture sort du prélèvement (`nothing_due`). Partiel refusé : avoir total, puis nouvelle facture |
| `batched`                                     | refusé : annuler le lot d'abord                                                                                       |
| `collected`, réglée autrement ou par virement | permis ; le remboursement se fait hors du système                                                                     |
| `returned`                                    | refusé : résoudre d'abord le retour                                                                                   |
| `written_off`                                 | permis                                                                                                                |

### 2.6 L'écran

La carte « Au compte » dit ce qui arrivera à **ce** client :

- prélevé : « Une facture à part, émise maintenant. Elle sera prélevée le 8 janvier,
  avec ses autres factures. »
- virement ou carte : la phrase actuelle ;
- impossible : la carte est fermée et dit pourquoi.

La date vient du serveur, jamais d'un calcul à l'écran. Sur la fiche de la facture :
« En attente du prélèvement du 8 janvier », puis « Prélevée ».

## 3. Les lots

| Lot | Contenu                                                                                                                                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | ✅ 2026-12-30 — le relevé des lecteurs et des écrivains, § 7                                                                                                                                                                           |
| P1  | ✅ 2026-12-30 — `invoice_collection`, l'agrégat `InvoiceCollection` et son dépôt, qui verrouille ce qu'il charge ; **branchés sur rien**. Pas de service à part : les gestes ont déjà leurs fichiers partagés (§ 7.1), P2a s'y branche |
| P2a | ✅ 2026-12-30 — le lot (nouveau CHECK, aperçu, CSV, avertissements de date limite) et les gestes du lot, de la banque et des retours (§ 8). **Sans effet tant que P3 n'émet rien au prélèvement**                                      |
| P2b | ✅ 2026-12-30 — virement reçu et contrôle de nuit, « réglée autrement » par facture, factures écartées, « Mes factures », argent bloqué, e-mail retenu signalé avant le dépôt (§ 9)                                                    |
| P3  | ✅ 2026-12-31 — l'émission, l'avoir, la carte et la fiche (§ 10), derrière un réglage par société **éteint**                                                                                                                           |

C'est une **seconde machine d'état**, avec tous ses gestes : un gros chantier.

**Déploiement** : les cinq lots sont en production depuis le 2026-12-31, réglage éteint.
C'est lui qui garantit qu'aucune facture n'est émise au prélèvement avant que le lot sache
l'encaisser.

**Retour arrière après P3** : l'image d'avant ignore les factures `due` sans les perdre.
Tant qu'un lot vivant en contient, elle ne doit faire **aucun** geste sur lui : ni dépôt,
ni envoi, ni annulation, ni rejet, ni retour. Le dépôt laisserait la facture `batched`
pour toujours. La requête de réparation est au § 8.3.

**Tests** : client au mois à côté d'un client à la semaine ; lot avec et sans facture du
mois ; annulation puis nouvelle constitution ; mandat remplacé avant le lot ; écartée
puis reprise ; retour puis nouvelle présentation ; virement reçu avant et après le lot ;
avoir et lot concurrents (e2e, vrai SQL).

## 4. Pourquoi pas une seule facture

Fusionner les lignes dans la facture de période donnerait une seule pièce. Contredit
par `vitruve` le 2026-12-29 :

- **la TVA serait fausse** : une remise de bon se répartit sur tous les taux. 10 € de
  remise sur du vin à 20 %, à côté de 100 € à 5,5 %, donnent 24,23 € de TVA au lieu
  de 23,50 € ;
- frais et livraison d'une saisie libre n'ont **pas de place** dans un bon ;
- une ligne libre **fusionnerait** avec la ligne identique d'une commande ;
- l'émission exige que chaque bon cité soit une commande : la facture entière du
  client échouerait ;
- avec des commandes à zéro seulement, la facture ne serait **jamais prélevée**.

Tout se corrige, mais au cœur du calcul de **toutes** les factures de période, pour
gagner un document de moins. Prendre une fausse commande ferait passer le buffet au
fournil.

⚠️ **Vu en chemin, hors de ce plan** : la facture de période exige **une seule société
en service** (`closure-issuance.ts`, `NotTheInvoicingEntityError`). Ajouter Tommeuses
l'arrêterait pour tout le monde.

## 5. Questions

| #   | Question                                                                       | Pour            | Défaut                                       |
| --- | ------------------------------------------------------------------------------ | --------------- | -------------------------------------------- |
| Q1  | Deux factures et un seul débit ?                                               | Hugo            | ✅ oui (2026-12-30)                          |
| Q2  | Une facture libre émise après la clôture attend-elle le prélèvement suivant ?  | Hugo            | oui                                          |
| Q3  | Le mandat signé couvre-t-il ce qui n'est pas une commande (buffet, location) ? | cabinet, banque | à vérifier avant d'allumer le réglage (§ 10) |

## 6. Ce que la contradiction a changé

Par `vitruve`, le 2026-12-29, sur cette version :

- « le prochain prélèvement » se compte sur les clôtures **du payeur**, pas de l'entité ;
- l'avoir se décide état par état : la première règle interdisait à jamais celui d'une
  facture déjà prélevée ;
- le mandat se rejuge au jour du lot : figé, un nouveau mandat aurait bloqué la facture ;
- une facture écartée se représente, s'affiche et peut se régler autrement ;
- le virement reçu solde la facture libre, sans quoi elle était encaissée deux fois.

**Non vérifié** : la portée du mandat signé (Q3).

## 7. Le relevé (P0, ouvert le 2026-12-30)

Chemins sous `apps/lfd-api/src/lafoliecoffee/accounting/`.

### 7.1 Qui écrit l'état

| Geste                                                         | Passe par                                                           | Lot |
| ------------------------------------------------------------- | ------------------------------------------------------------------- | --- |
| Constituer un lot, écarter                                    | `collection-batch-building.ts` (`orderStates`)                      | P2a |
| Annuler un lot ; fichier rejeté ; « jamais envoyé »           | `collection-batch-release.ts`                                       | P2a |
| Déposer, envoyer                                              | `collection-batch-deposit.ts`                                       | P2a |
| Retour saisi ou importé                                       | `collection-return-support.ts` (`recordReturn`)                     | P2a |
| Retour : représenter, régler autrement, passer en perte       | trois handlers `*-collection-return`                                | P2a |
| Virement reçu                                                 | `record-bank-transfer.handler.ts`                                   | P2b |
| « Réglée autrement »                                          | `settle-order-otherwise.handler.ts`                                 | P2b |
| Avoir                                                         | `credit-manual-invoice.handler.ts` (n'écrit aucun état aujourd'hui) | P3  |
| Annulation, modification et solde d'une commande ; bon à zéro | `account-order-*.ts`, `nothing-due-recording.ts`                    | —   |

La dernière ligne ne concerne que des commandes : rien à y ajouter. Les gestes du lot et
des retours passent par **quatre fichiers partagés et trois handlers** : c'est là que P2a
se branche.

### 7.2 Qui lit l'état, et ce qui casserait

| Lecteur                                                                                                          | Avec une facture sans commande                                                                                                     | Lot |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --- |
| `transfer-trace.sql.ts` (payeur passé au virement)                                                               | 🔴 le garde « aucun bon engagé » est **toujours vrai** sans bon : une facture au lot, ou déjà prélevée, se proposerait en virement | P2b |
| `bank-transfer-consistency.ts` (contrôle de nuit)                                                                | juge déjà une facture libre sur ses deux registres (§ 7.4) ; y ajouter `invoice_collection`                                        | P2b |
| `prisma-collection-candidates.reader.ts`                                                                         | ne la voit pas : lecture à part, sur `invoice_collection`                                                                          | P2a |
| `prisma-invoice-settlement-facts.reader.ts` (« Mes factures »)                                                   | débits et virements justes ; `blocked` toujours faux : écartée ou réglée autrement, elle s'afficherait à prélever                  | P2b |
| `prisma-collection-batch.reader.ts` (`exclusions`)                                                               | invisible une fois écartée                                                                                                         | P2b |
| `collection-procedure-list.ts`                                                                                   | 🔴 « 0 commande » retire les **avertissements de date limite** : un lot de factures libres seules se manquerait en silence         | P2a |
| `prisma-invoice-recap.reader.ts`, `prisma-returnable-lines.reader.ts`, libellé du virement SEPA (`remittanceOf`) | justes : ils lisent les factures de la ligne                                                                                       | —   |
| `earlier-cycle.ts`                                                                                               | une facture libre n'a pas de clôture : pas de mention « cycle passé »                                                              | —   |
| `prisma-cycle-orders`, `prisma-detached-unpaid`, `prisma-order-engagement`, `prisma-invoice-order-states`        | lecteurs de commandes, ou de factures de période : sans objet                                                                      | —   |

### 7.3 Ce que le relevé précise

- **La clôture du payeur existe déjà** : `InvoicingCalendar.closesFor` et `payerPeriodOf`.
  Rien à inventer pour « son prochain prélèvement ». `invoiceDueDay` reçoit en revanche la
  suite de l'entité : lui passer celle du payeur.
- **L'ordre des verrous** : l'entité, puis les lignes `orders`, puis `invoice_collection`
  triées par identifiant (`COLLATE "C"`, comme `OrderRowsLock`). Virement, « réglée
  autrement » et avoir suivent le même ordre. L'avoir ne tient aujourd'hui que
  `manual_invoice` en `FOR SHARE`, que le lot ne prend pas.
- **Le contrat des exclusions** (`CollectionExclusionView`) exige `orderId`. Il est servi :
  les factures écartées arrivent dans une **liste à côté**, jamais dans celle-ci.
- **Écrans touchés** : `excluded-orders`, `month-preview`, `simplified-procedure`,
  `batch-lines`, `settle-panel` et la liste des procédures.

### 7.4 Le contrôle de nuit des virements

Une facture libre n'a pas de bon : `bank-transfer-consistency.ts` la reconnaît à sa ligne
`manual_invoice` et compare ses deux registres restants, l'argent reçu (`payment`) et la
facture (`invoicing`). Le virement qui la règle ne sonne donc plus, un vrai écart si
(`standalone_without_settlement`, `standalone_without_allocation`). Une facture au
prélèvement a un troisième registre, `invoice_collection` (§ 9).

## 8. Le lot et ses gestes (P2a, au présent)

### 8.1 Ce que le lot prend

- `ManualCollectionCandidatesReader` rend les factures `due` et `excluded` de **la société
  qui facture** ; en constitution, il les verrouille après les bons.
- `readAssembly` garde celles dont le payeur a eu une clôture depuis l'émission.
- `collectManualInvoice` (`collection-assembly.ts`) les juge au mandat du jour **chez la
  société qui facture**, et les range sur la ligne des factures du même mandat. Un mandat
  chez une autre société vaut « sans mandat » : la facture est écartée, jamais oubliée. Un
  client passé au virement ou à la carte, sans mandat, aussi : un bon quitterait le lot en
  silence, une facture libre reste affichée.
- La ligne garde leur nombre et leur somme (`manual_invoice_count`,
  `manual_invoices_cents`) : l'écart « facturé moins bons » les retire, à l'écran comme
  dans le CSV (nouvelle dernière colonne « Factures libres (€) »).
- Une facture suivie dans `invoice_collection` **est** au prélèvement : le lot ne relit pas
  le moyen imprimé.

### 8.2 Les gestes

Le port `LineCollections` rend et écrit ensemble les commandes et les factures libres d'un
lot ou d'une ligne. Annuler, déposer, envoyer, rejeter, « jamais envoyé », retour saisi ou
importé, représenter, régler et passer en perte ne lisent plus que lui. Le journal continue
de compter les **commandes** rendues ou écartées par un lot.

Un retour se résout sous le verrou de son lot (`lockReturnWithLine`) : deux gestes au même
instant se suivent, et le second est refusé.

### 8.3 Après un retour à l'image d'avant

L'ancienne image ne connaît pas `invoice_collection`. Si elle a fait un geste sur un lot qui
contient une facture libre, l'état de la facture ne suit plus celui du lot. **Lire d'abord**,
sans rien écrire :

```sql
SELECT ic."invoice_number", ic."state", b."id" AS lot, b."status",
       r."resolution"
  FROM "public"."invoice_collection" ic
  JOIN "public"."collection_batch_line" l
    ON l."batch_id" = ic."batch_id" AND l."rank" = ic."line_rank"
  JOIN "public"."collection_batch" b ON b."id" = ic."batch_id"
  LEFT JOIN "public"."collection_return" r ON r."end_to_end_id" = l."end_to_end_id"
 WHERE (ic."state" = 'batched' AND b."status" <> 'constituted')
    OR (ic."state" = 'collected' AND (b."status" <> 'deposited' OR r."resolution" IS NOT NULL))
    OR (ic."state" = 'returned' AND r."resolution" IS DISTINCT FROM 'pending');
```

Puis les factures qu'un virement a déjà payées, et qui seraient prélevées quand même :

```sql
SELECT ic."invoice_number", ic."state", ta."transfer_id"
  FROM "public"."invoice_collection" ic
  JOIN "payment"."transfer_allocation" ta
    ON ta."subject_type" = 'invoice' AND ta."subject_id" = ic."invoice_id"
 WHERE ic."state" IN ('due', 'excluded', 'batched', 'collected');
```

Aucune ligne dans les deux : rien à réparer. Sinon, remettre d'abord l'image récente, puis corriger facture
par facture avec Hugo : une facture remise `due` à tort serait prélevée deux fois.

## 9. Hors du lot (P2b, au présent)

- **Virement reçu** : après les bons, il verrouille les factures libres citées, les relit et
  les passe `settled_by_transfer` dans la même transaction. Déjà dans un lot : refusé.
  `transfer-trace.sql.ts` ne propose plus en virement une facture libre engagée.
- **« Réglée autrement »** : `POST …/collection/invoices/:invoiceId/settle-otherwise`, depuis
  la liste « Écartés du prélèvement », qui montre bons et factures. Fait au journal :
  `collection.invoice_settled_otherwise`.
- **Contrôle de nuit** : une facture réglée par un virement qui ne l'a pas sortie du
  prélèvement sonne `standalone_still_collectable`. Il part des virements enregistrés : une
  facture marquée réglée **sans** virement (correction à la main en base) ne sonne pas.
- **« Mes factures »** : écartée ou réglée autrement, « en cours de traitement », comme pour
  les bons ; réglée par virement, « réglée » au jour de réception. Une facture représentée
  puis réglée autrement n'annonce plus de prélèvement (bons compris).
- **Argent bloqué** : une facture libre écartée y compte, sauf celle d'un de nos restaurants.
- **Avant le dépôt** : la carte du lot nomme les factures libres dont l'e-mail est encore
  retenu. C'est un avertissement, le dépôt reste possible.

## 10. L'émission et l'avoir (P3, au présent)

### 10.1 Le réglage

« Prélever les factures libres « Au compte » des clients prélevés » : une case par société,
dans Comptabilité › Entités juridiques › Facture libre (`direct_debit_open`), **éteinte par
défaut**. À allumer quand la banque ou le cabinet a confirmé que le mandat couvre ce qui
n'est pas une commande (Q3). L'éteindre n'arrête pas les factures déjà émises : elles sont
prélevées. Pour en sortir une, avoir total ou « réglée autrement ».

### 10.2 L'émission

`ManualDirectDebit` juge, pour l'émission comme pour l'écran
(`GET …/manual-invoices/on-account-terms`) : réglage allumé, pas un de nos restaurants,
aucune autre société ne règle ses factures, mandat récurrent actif chez la société qui
facture. L'échéance est le jour du prélèvement de la prochaine clôture **du client**. La
facture (moyen `59`) et son suivi naissent dans la même transaction.

Un refus bloque l'émission et se dit sur la carte : l'écran n'émet jamais un autre moyen que
celui qu'il montre. Un devis se juge en devenant facture ; sa fiche annonce la date ou le
refus.

### 10.3 L'avoir

| État                                     | Avoir                                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `due`, `excluded`                        | total seulement : `nothing_due`, elle ne part plus                                            |
| `batched`, `returned`                    | refusé : annuler le lot, ou traiter le retour d'abord                                         |
| `collected`                              | permis ; le suivi **baisse d'autant** : renvoyée par la banque, elle ne redébite que le reste |
| réglée autrement, par virement, en perte | permis, le suivi ne bouge pas                                                                 |

Le remboursement d'une facture déjà prélevée se fait hors du système : sa fiche dit « à
rembourser au client ». ⚠️ Ne pas rembourser avant le jour du débit : si la banque rejette le
fichier entier, le client n'aura pas été débité.

Une facture au prélèvement ne se range pas « Hors circuits ».
