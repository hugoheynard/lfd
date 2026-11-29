# Plan — le pointage avant facture

> **Plan, 2026-11-29.** Rien n'est bâti. Demandé par Hugo le 2026-11-29 : « une
> page pour réconcilier les commandes avant la facturation, pointer les états,
> marquer les réajustements faits à la main, dire si ça a été livré, à quelle
> heure en optionnel, annuler un doublon, dire qu'une commande n'a pas été
> honorée ». Chaque fichier cité a été ouvert le 2026-11-29, sauf mention.
>
> **Le nom.** Le mot « réconciliateur » est déjà pris : c'est la passe horaire
> qui aligne les BL sur les commandes
> (`lafoliecoffee/delivery-notes/application/commands/reconcile-delivery-notes.handler.ts`,
> [`../../commandes/bon-de-livraison.md`](../../commandes/bon-de-livraison.md)).
> Deux choses sous un même nom, c'est le piège de « remise » : la page s'appelle
> donc **le pointage**.

## Partie 1 — l'explication simple

Avant la facture du mois, quelqu'un de la comptabilité ouvre **une page, une
ligne par commande de la période**. Chaque ligne met côte à côte ce qui a été
commandé, ce qui est parti au bac, ce que dit le BL, si c'est livré ou retiré,
et ce qui est payé. Quand tout concorde, la ligne est verte. Quand ça ne
concorde pas, la page dit **ce qui cloche**, et propose le geste qui le règle.

```mermaid
flowchart LR
  C["commandé"] --> K["colisé"] --> B["BL"] --> L["livré / retiré"] --> P["payé"]
  L --> E{"tout concorde ?"}
  E -->|oui| V["à pointer en masse"]
  E -->|non| G["un geste, avec son motif"]
  G --> V
  V --> F["facture du mois"]
```

Les gestes possibles depuis une ligne :

| Ce qu'on dit                                             | Ce qui se passe                                                                                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **« Elle a été livrée / retirée »**, heure facultative   | un vrai retrait est enregistré, marqué « déclaré à la main », avec son motif                                                        |
| **« Elle n'a pas été honorée »**                         | la commande sort de la facture, avec sa cause (client absent, pas livrée par nous)                                                  |
| **« C'est un doublon de… »**                             | la commande est annulée en nommant sa jumelle, même si elle était déjà prête                                                        |
| **« En vrai, on a livré… »** (quantité, article en plus) | un BL rectifié, et le montant à facturer suit, tant que rien n'est facturé ; la commande, elle, ne bouge plus après l'arrêt du plan |
| **« Déjà facturée, il faut corriger »**                  | un avoir, le geste qui existe déjà                                                                                                  |
| **« Vu, c'est bon »**                                    | la commande est pointée                                                                                                             |

**Une règle tient tout le reste : la page ne possède presque rien.** Dire
« livrée », c'est demander au **retrait** d'enregistrer un retrait. Dire
« doublon », c'est demander à la **commande** de s'annuler. La page ne coche
pas une case à elle, sinon on aurait deux vérités : la livraison dirait « pas
livrée », la page dirait « livrée », et la prochaine personne ne saurait pas
laquelle croire. La seule chose que la page possède, c'est **le pointage**, la
marque « vu par untel, tel jour, avec cette note ».

## Partie 2 — la technique

### 0. Ce qui existe déjà (ouvert le 2026-11-29)

| Pièce                                                                                                                                   | Ce qu'elle fait aujourd'hui                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConfirmManualHandoverCommand(reference, staffUserId)` — `handover/application/commands/`                                               | le retrait saisi par numéro, `via = manual`. **Pas d'instant** (l'attestation prend `clock.now()`), **pas de motif**                                             |
| `handoverBlocker` — `handover/domain/services/handover.ts:120`                                                                          | refuse annulée, `no_show`, brouillon, déjà retirée, **pas préparée** (bac non fermé), non réglée, retenue qualité. Le mode ne bloque pas                         |
| `receivedOnOrDayOf` — `lafoliecoffee/accounting/domain/services/monthly-invoicing.ts`                                                   | la date de réception : jour de tournée à la porte, sinon jour de Paris de la remise. **Gelée une fois posée** (déclencheur `orders_received_on_frozen`)          |
| « Bons à constater » — `ListUnconfirmedDeliveriesHandler`                                                                               | les bons servis avant aujourd'hui que personne n'a constatés                                                                                                     |
| Bloqueurs de facture — `accounting/domain/services/invoice-issuance-blockers.ts`                                                        | `order_delivery_unknown`, `order_unsettled`… : un bon qui bloque est nommé, avec le geste de sortie                                                              |
| `DeclareOrderNoShowHandler` — `orders/application/commands/`                                                                            | « le client n'est pas venu » : **réservé à la commande réglée en boutique**, créneau fini, pas retirée. Statut `no_show`, fait `order.no_show`                   |
| Annulation staff — [`../../commandes/annulation/annulation-par-le-staff.md`](../../commandes/annulation/annulation-par-le-staff.md)     | refuse « prête, retirée, déjà annulée » (« trop tard »)                                                                                                          |
| `OrderBilling` (`billable_*`, `settled_on`) — `orders/domain/entities/order-billing.ts`                                                 | le montant facturable ; `correctBilling` existe, **ouvert seulement par le réconciliateur des BL**. Gel `orders_billable_frozen` dès que la commande est engagée |
| Avoir — `Invoice.creditNote` ([`facture-emise.md`](facture-emise.md))                                                                   | corrige une facture émise, plafonné par taux                                                                                                                     |
| Dossier de facturation ([`simulateur-dossier-de-facturation.md`](simulateur-dossier-de-facturation.md))                                 | par payeur et par mois : la facture, ses bons, la frise de retrait et de livraison, les écarts au centime                                                        |
| Visa des commandes ([`../../commandes/back-office/plan-visa-des-commandes.md`](../../commandes/back-office/plan-visa-des-commandes.md)) | un plan non bâti (2026-11-21) : une trace « vu », qui ne bloque rien                                                                                             |

**Ce qui manque**, et c'est tout le plan : un instant et un motif sur le retrait
déclaré, une déclaration de retrait « après coup » pour une commande dont le bac
n'a jamais été fermé, « non honorée » au-delà de la boutique, l'annulation d'un
doublon prêt, un geste du staff sur le montant facturable, et la page qui
assemble.

### 1. La page — une lecture composée, pas un modèle

`GET admin/accounting/pointage?from=&to=` (droit `b2b_accounting:read`), dans
`lafoliecoffee/accounting/`. Une ligne par commande **servie** dans la période
(date demandée dans `[from, to[`, non brouillon), avec :

- commandé (lignes et total de la commande) ;
- colisé (lecture que le colisage publie, comme `PackedResuppliesReader`) ;
- BL courant (numéro, état, montants) ;
- retrait (`OrderHandoverHistoryReader`) et livraison (`OrderDeliveryHistoryReader`), déjà lus par le dossier de facturation ;
- paiement (règlement de la commande, encaissement au compte) ;
- le facturable (`billable_*`), et s'il est **engagé** ;
- le pointage (§ 6).

**Les écarts sont calculés par une fonction pure** (une fonction pure `pointageGapsOf`, à créer,
domaine), une liste fermée :

| Code                         | Constat                                                        | Geste proposé                  |
| ---------------------------- | -------------------------------------------------------------- | ------------------------------ |
| `not_handed_over`            | jour passé, aucun retrait (= « Bons à constater »)             | déclarer, non honorée, doublon |
| `packed_differs_from_note`   | colisé ≠ BL                                                    | BL rectifié (§ 5)              |
| `note_differs_from_order`    | BL ≠ commande sans départ incomplet décidé                     | BL rectifié (§ 5)              |
| `unsettled`                  | remise, solde non posé (= bloqueur `order_unsettled`)          | réconcilier les BL             |
| `paid_differs_from_billable` | carte payée ≠ facturable                                       | remboursement / avoir          |
| `backorder_open`             | reliquat ouvert                                                | décider le reliquat            |
| `possible_duplicate`         | même payeur, même jour, même mode, mêmes articles et quantités | doublon, ou « pas un doublon » |
| `engaged_with_gap`           | un écart sur une commande déjà engagée                         | avoir                          |

Un écart n'est **jamais réparé par la lecture**. Une ligne sans écart se pointe
en masse (§ 6).

### 2. Déclarer le retrait — chez le retrait

Nouvelle commande du bloc `handover` : `DeclareHandoverAfterTheFactCommand
{ orderId, staffUserId, intentKey, reason, handedOverAt? }`, route sous
`/admin/handover/…`. Le front l'appelle directement : le contrôleur du pointage
n'a pas à la relayer.

- **Motif obligatoire**, liste fermée plus texte : scan raté, livreur sans
  réseau, remis sans passer au comptoir, autre.
- **Heure facultative.** Absente : l'instant du geste, et la frise affiche
  « heure non connue ». Présente : **dans le passé**, et **pas avant le jour
  demandé de la commande**. On n'invente jamais une heure.
- **Le jour de réception suit l'heure déclarée.** `receivedOnOrDayOf` prend
  déjà le jour de Paris de `command.at` en repli : le fait porte l'instant
  déclaré, et la règle existante fait le reste. Le gel de `received_on` reste
  entier : la déclaration pose la date, une seule fois.
- **Un `via` à part : `declared`.** `manual` dit « saisi au comptoir pendant
  le retrait, une seule partie » ; `declared` dit « constaté après coup, sans
  personne en face ». C'est encore plus faible, et le mapper
  (`handover-via.mapper.ts`) doit le relire tel quel au lieu de le ramener à
  `manual`. Sinon, le dossier de facturation présenterait une déclaration
  comme une saisie au comptoir.
- **La règle relâche une seule garde, « pas préparée ».** Un bac jamais fermé
  au colisage arrive précisément quand le flux a raté une étape. Les autres
  refus tiennent : annulée, non honorée, déjà retirée, non réglée, retenue
  qualité. Le relâchement se code comme une **autre fonction**
  (`declaredHandoverBlocker`), pas comme un drapeau sur `handoverBlocker`.
- **Le colisage n'est pas oublié** : il écoute déjà `handover.handed_over` et
  sort la fiche (`PackingSheet.leaveAtHandover`, reliquat § 10).
- **Droit dédié** `b2b_handover_declare`, accordé à l'écran des rôles (aucune
  migration n'accorde de droit).

### 3. Non honorée — généraliser `no_show`

Aujourd'hui `OrderNoShow.declare` n'accepte que la commande réglée en boutique.
Le pointage en a besoin pour tout client, avec **la cause**, parce qu'elle
change l'argent :

| Cause                 | Qui a manqué | Proposé pour l'argent                                            |
| --------------------- | ------------ | ---------------------------------------------------------------- |
| `customer_absent`     | le client    | **à trancher** (Q2) : facturée quand même, ou pas                |
| `not_delivered_by_us` | nous         | non facturée ; carte payée → remboursement par le geste existant |

- Statut `no_show` inchangé (les lecteurs le connaissent déjà : la file du
  comptoir, la croissance, le réconciliateur des BL), plus une colonne `cause`
  et un motif. Le fait `order.no_show` porte la cause.
- Refusée sur une commande retirée, annulée ou engagée.
- Le BL non remis passe `voided` par la règle d'alignement existante, à
  vérifier au bâti (le réconciliateur des BL connaît `no_show`, ouvert le
  2026-11-29, sans lire sa branche).

### 4. Le doublon — une annulation qui nomme sa jumelle

`CancelDuplicateOrderCommand { orderId, keptOrderId, staffUserId, intentKey,
note? }`, dans `lafoliecoffee/orders/`.

- **Avant « prête »** : c'est l'annulation staff normale (C3), avec la jumelle
  écrite en plus dans la trace.
- **Prête, pas retirée** : l'annulation staff refuse « trop tard ». Le doublon
  est le cas où ce refus se trompe : rien ne partira, puisque la jumelle part.
  Le geste ouvre donc cette étape, et la feuille du colisage se retire par le
  geste A1 (`plan-a1-retirer-une-commande-inscrite.md`), le surplus partant en
  réserve.
- **Retirée** : refusé. Deux commandes remises ne sont pas un doublon,
  physiquement les deux sont parties. On corrige par le facturable (§ 5) ou par
  un avoir.
- **Garde** : la jumelle existe, n'est pas annulée, a le **même payeur**, et
  n'est pas elle-même déclarée doublon de celle-ci.
- Une carte payée → remboursement par le chemin C4 existant.
- « **Pas un doublon** » sur un `possible_duplicate` : une marque au pointage
  (§ 6), qui éteint l'alerte pour cette paire.

### 5. Corriger ce qui a été livré — après l'arrêt du plan

**Le besoin (Hugo, 2026-11-29)** : « mon système bloque ça à l'arrêt de la
production, donc j'ai besoin de corriger après ». C'est exact
([`../../commandes/modification/modifier-une-commande.md`](../../commandes/modification/modifier-une-commande.md),
§ 2.3–2.4) : après l'inscription au fournil, l'équipe ne change plus que les
**quantités** d'un **pro au compte**, et seulement **jusqu'à « prête »**.
Après, plus rien ne bouge. Or c'est justement après que le réel s'écarte :
un article ajouté au comptoir, un produit remplacé, une quantité donnée au
téléphone.

**La correction ne touche pas la commande.** La commande dit ce qui a été
demandé et garde ses verrous : la production a besoin qu'elle ne bouge plus à
l'arrêt. On corrige **ce qui a été livré**, c'est-à-dire le BL, et le
facturable en découle.

`CorrectDeliveredCommand { orderId, lines, reason, staffUserId, intentKey }` :

- **Ce qu'elle permet** : changer une quantité livrée (zéro compris), **ajouter
  un article** livré hors système, retirer un article jamais parti.
- **Le prix** : une ligne déjà dans la commande garde **son prix figé**, la
  règle R3 de la modification. Un article ajouté prend **le prix du payeur au
  jour de la livraison**, résolu par la même porte qu'à la passation
  (`lint:price-door`). Jamais un prix saisi à la main (Q4).
- **Quand** : la commande est **retirée** (ou non honorée, § 3), et le
  facturable n'est **pas engagé**. Avant le retrait, ce n'est pas une
  correction : on attend le retrait, ou on passe par le départ incomplet.
- **La forme** : une **nouvelle version du BL remis**, « BL rectifié », par le
  mécanisme des versions figées que le reliquat a posé (reliquat § 7, porte
  `lint:delivery-note-version-readers`). Le facturable se recalcule depuis ce
  BL par `OrderBilling.correctBilling` et `splitOrderByRate`. Une seule
  arithmétique : celle du BL, que la facture somme déjà.
- **Le client voit le BL rectifié** dans ses documents. Un e-mail ? (Q6)
- ⚠️ **À ouvrir au bâti** : la version figée d'un BL a été conçue pour
  l'historique du reliquat, pas pour une rectification après remise. Je n'ai pas
  lu son écrivain le 2026-11-29. Si elle refuse un BL déjà remis, il faudra la
  rouvrir avant de bâtir P6.
- **Engagée → refusé**, en nommant la sortie : « déjà facturée : faire un
  avoir ». Le gel `orders_billable_frozen` le refuserait de toute façon. Le
  refus applicatif sert à dire la sortie.
- **Pas de montant libre** (« geste commercial de 5 € ») dans ce plan : il
  faudrait une nouvelle nature de ligne sur la facture, ventilée par taux, et
  ce serait un autre chantier (Q4).
- **Une trace par correction** : avant, après, motif, auteur. C'est elle que
  la ligne du pointage montre.

### 6. Le pointage — la seule chose que la page possède

Table `order_pointage` dans le schéma `public` (bloc `lafoliecoffee`, contexte
`accounting`) : `order_id`, `pointed_at`, `pointed_by`, `note`, `retracted_at`,
`retracted_by`. **En ajout seulement** : dépointer écrit `retracted_*`, et
repointer écrit une nouvelle ligne. Index unique partiel sur `order_id` où
`retracted_at IS NULL`.

- **Pointer refuse** une ligne qui a encore un écart non résolu. « Pas un
  doublon » est une note typée, qui résout `possible_duplicate`.
- **Pointer en masse** : `PointOrdersCommand { orderIds }`, une seule
  transaction, refusée **en entier** si l'une des lignes a un écart. La
  réponse nomme les lignes fautives.
- **Une commande change après son pointage** (un retrait déclaré, une
  correction) : le pointage tombe tout seul. On le relit comme « pointée avant
  le dernier changement », en comparant `pointed_at` à l'instant du dernier
  geste, sans abonné.

### 7. Ce que ça fait à la facture

Deux options, à trancher en Q1 :

- **(a) Une trace, rien ne bloque** (proposé, comme le visa). La facture de
  23h55 part comme aujourd'hui ; les bloqueurs existants tiennent ce qui est
  faux (`order_delivery_unknown`, `order_unsettled`).
- **(b) Bloquant** : nouveau bloqueur `order_not_pointed`. Une commande non
  pointée glisse à la facture suivante (l'assiette la reprend, `plan-zero-faille.md`
  § 12). Risque : un mois où personne ne pointe, aucune facture ne part.

### 8. Les lots

| Lot | Contenu                                                                                                   | Dépend de                    |
| --- | --------------------------------------------------------------------------------------------------------- | ---------------------------- |
| P1  | la page en lecture : lecteurs, une fonction pure `pointageGapsOf`, à créer, écran Comptabilité › Pointage | —                            |
| P2  | le pointage (table, pointer, dépointer, en masse)                                                         | P1                           |
| P3  | déclarer le retrait après coup (`declared`, heure, motif, droit)                                          | —                            |
| P4  | non honorée avec cause                                                                                    | Q2                           |
| P5  | le doublon                                                                                                | —                            |
| P6  | corriger ce qui a été livré (BL rectifié, facturable recalculé)                                           | ouverture des versions de BL |
| P7  | le bloqueur, si Q1 = (b)                                                                                  | Q1, P2                       |

Chaque lot a ses trois niveaux de tests. Un e2e par geste prouve le mur : une
commande d'une autre société n'est ni lue ni touchée. P3 a son e2e « heure
déclarée la veille → `received_on` de la veille ».

### 9. Questions pour Hugo

- **Q1** — Le pointage bloque-t-il la facture ? (a) une trace, proposé ;
  (b) bloquant.
- **Q2** — Une commande **non honorée parce que le client était absent** :
  facturée quand même, ou non ? Faut-il un réglage par clientèle (pro au
  compte / particulier) ?
- **Q3** — Le retrait déclaré après coup relâche « pas préparée ». D'accord,
  ou le colisage doit-il d'abord fermer le bac ?
- **Q4** — Le **geste commercial en montant libre** : un chantier à part
  (nouvelle nature de ligne de facture), ou l'avoir suffit-il ?
- **Q5** — Qui pointe : un droit dédié `b2b_accounting_pointage`, ou le
  droit d'écriture de la comptabilité ?
- **Q6** — Un BL rectifié part-il au client par e-mail, ou seulement dans ses documents ?

### 10. Ce qui est assumé

- Un retrait déclaré **ne se défait pas**, comme tout retrait (`date-de-reception.md`,
  « Une remise ne se défait plus »). Une déclaration fausse se corrige par la
  facture (facturable, puis avoir), pas par le retrait.
- `possible_duplicate` est une heuristique : elle propose, elle ne décide
  jamais.

## 11. Contredit (`vitruve`, 2026-11-29) — l'emporte sur les §§ 2 à 6

Trois objections ont été revérifiées dans le code le 2026-11-29
(`order-billing.ts:174-186`, `orders-production.ts:342`,
`order-cancellation.ts:234-238`). Les autres sont reprises sur la foi du
rapport, avec leur `fichier:ligne`.

### BLOQUANT

**B1 — § 5 : le BL rectifié n'a pas de mécanisme, et le facturable ne le suivrait pas.**

- Un BL remis ne se réécrit pas : `replanFrom` refuse hors `planned`.
- Ses lignes recopient la commande, et il n'existe pas de « ligne livrée » distincte.
- Les causes de version sont fermées par un CHECK : `born`, `departure_decided`, `replanned`.
- Surtout, `OrderBilling.settlementOf` **recopie les totaux de la commande** quand elle n'a qu'un BL complet. Rectifier le BL laisserait donc `billable_*` inchangé.
- Il exige `fulfilled` : une commande non honorée ne produit jamais de facturable.

→ **« Ce qui a été livré » est un modèle neuf** : une quantité livrée distincte de la commande, qui alimente le solde. Il demande **son propre plan**, contredit avant tout bâti. P6 sort de ce plan.
Piste à y étudier : la poser comme un « départ incomplet constaté après coup », dont le solde passe déjà par la somme des BL (`sumsNotes`).

**B2 — § 3 : généraliser `no_show` est faux.**

- Une commande au compte en `no_show` reste dans l'assiette (`billable-order-criterion.ts:156` n'exclut que `cancelled`). Elle resterait pour toujours dans « Bons à constater », sans date.
- Son BL est annulé (`delivery-note-alignment.ts:118`), donc « facturée quand même » (Q2) n'a pas de chemin.
- La cause « pas livrée par nous » serait comptée contre le client (`prisma-particular-no-show-counts.reader.ts:22`) et racontée par la croissance comme son absence.

→ **« Non honorée » n'est pas `no_show`.** Il faut une issue à part, dont chaque lecteur de statut décide explicitement. Q2 se tranche avant le bâti, et « facturée quand même » demande son mécanisme.

**B3 — § 4 : le doublon prêt ne passe pas par A1.**

A1 refuse un bac fermé et toute livraison inscrite (`order-cancellation.ts:234-238`), et `statusBlock` refuse `ready` d'abord.

→ Il faut écrire le geste qui défait un bac fermé, côté colisage (`PackingSheet`) et côté livraison (`BinDesk`), et le cas `partially_handed_over`. Sinon, **P5 se limite aux doublons pas encore prêts** : l'annulation staff existante, plus la jumelle dans la trace.

**B4 — § 2 : `declared` casse des contrats.**

- Les faits du journal fixent `via` dans un `z.enum` (`packages/contracts/src/journal-facts/orders-production.ts:342`, `:563`).
- Le type est recopié dans `order-handover.ts`, `invoice-dossier.ts`, `orders/domain/services/handover.ts` et `invoice-dossier-history.ts`.

→ P3 liste ces cinq endroits et passe `pnpm test` à la racine. Variante moins chère : garder `manual`, et porter « déclaré après coup » dans une colonne à part du retrait.

### SÉRIEUX

- **§ 6** : comparer `pointed_at` à l'instant du geste rate le retrait déclaré **à une heure passée**. Il faut l'instant d'**enregistrement** de chaque geste, publié par chaque propriétaire (retrait, commande, BL). Le plan doit nommer ces lectures.
- **§ 2, l'instant passé** : il se pose dans l'attestation (`handover-attestation.service.ts:203` prend `clock.now()`). `receivedOnOf` suit alors `handedOverAt` (`monthly-invoicing.ts:247-257`), et non le repli sur `command.at`. Une livraison partie en tournée mais au scan raté perd son jour de tournée : à décider.
- **§ 2, les rangs** : on déclare un **envoi** (`rank`), pas une commande, à cause du reliquat.
- **§ 2 et § 10, l'irréversible** : une mauvaise heure fixe le mois de facture et la TVA. L'écran doit le dire avant de confirmer.
- **§ 5, le prix d'un article ajouté** : instantané du PIM, remise du payeur, découpage par taux. C'est une passation partielle, pour le plan de B1.

### Ce qui reste bâtissable tel quel

P1 (la page en lecture), P2 (le pointage, après correction du § 6), P3 (le retrait déclaré, après B4), et P5 réduit (doublon pas encore prêt). P4 et P6 attendent leur conception.
