# Plan — la facture libre d'un client prélevé, dans son prochain prélèvement

> 📝 **Plan validé par Hugo le 2026-12-30** (deux factures, un seul débit). **Lots P0 et P1 faits**
> (le relevé, § 7, et la table, branchée sur rien) ; rien ne change à l'écran. Demandé le 2026-12-29 : « comment je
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
| P2a | Le lot, le nouveau CHECK, l'aperçu, le CSV, et les gestes du lot, de la banque et des retours                                                                                                                                          |
| P2b | Virement reçu, « réglée autrement » par facture, factures écartées, « Mes factures », récap                                                                                                                                            |
| P3  | L'émission et l'avoir : le refus tombe ; la carte et la fiche                                                                                                                                                                          |

C'est une **seconde machine d'état**, avec tous ses gestes : un gros chantier.

**Déploiement** : migrations additives. P2a et P2b sont en production **avant** P3, sinon
une facture émise au prélèvement ne serait jamais encaissée, ou le serait deux fois.

**Retour arrière après P3** : l'image d'avant ignore les factures `due` sans les perdre.
Tant qu'un lot vivant en contient, elle ne doit faire **aucun** geste sur lui : ni dépôt,
ni envoi, ni annulation, ni rejet, ni retour. Le dépôt laisserait la facture `batched`
pour toujours. La requête de réparation s'écrit avec P2a.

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

| #   | Question                                                                       | Pour            | Défaut              |
| --- | ------------------------------------------------------------------------------ | --------------- | ------------------- |
| Q1  | Deux factures et un seul débit ?                                               | Hugo            | ✅ oui (2026-12-30) |
| Q2  | Une facture libre émise après la clôture attend-elle le prélèvement suivant ?  | Hugo            | oui                 |
| Q3  | Le mandat signé couvre-t-il ce qui n'est pas une commande (buffet, location) ? | cabinet, banque | à vérifier avant P3 |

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
| `bank-transfer-consistency.ts` (contrôle de nuit)                                                                | 🔴 « aucun bon » y est un écart. **Déjà vrai aujourd'hui**, voir § 7.4                                                             | P2b |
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

### 7.4 Vu en chemin : une fausse alerte déjà en production

Lu dans le code le 2026-12-30, **non reproduit**. Une facture libre au virement n'a pas de
bon. Quand son virement est saisi, le contrôle de nuit y voit deux écarts
(`allocation_order_not_settled` et `settlement_without_orders`) et sonne « Virement reçu
incohérent » deux fois. L'argent est juste, seule l'alerte est fausse. Le code est sur `main`.
La correction ne dépend pas de ce plan : reconnaître une facture libre (`manual_invoice`)
et ne pas lui demander de bons.
