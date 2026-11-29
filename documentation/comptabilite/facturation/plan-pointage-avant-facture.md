# Plan — le pointage avant facture

> **Plan, 2026-11-29.** Bâti en partie : l'état des lots est au § 22, et ce
> qui attend Hugo (questions, choix par défaut, déploiement) au § 31. Demandé par Hugo le 2026-11-29 : « une
> page pour réconcilier les commandes avant la facturation, pointer les états,
> marquer les réajustements faits à la main, dire si ça a été livré, à quelle
> heure en optionnel, annuler un doublon, dire qu'une commande n'a pas été
> honorée ». Chaque fichier cité a été ouvert le 2026-11-29, sauf mention.
>
> **Ordre de lecture (2026-11-29).** Les gestes : § 13, révisé par § 18.
> La vue par clôture : § 17. Le blocage de la facture : § 16. Les lots :
> § 14. Les questions : § 15. Les §§ 2 à 9 sont la première version,
> gardée parce que les contradictions la citent ; là où ils divergent, le
> plus récent l'emporte.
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

| Ce qu'on dit                                             | Ce qui se passe                                                                                                                     | Où en est-on (2026-11-29)                                                                                                            |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **« Elle a été livrée / retirée »**, heure facultative   | un vrai retrait est enregistré, marqué « déclaré à la main », avec son motif                                                        | ✅ faisable : onglets « À constater » (comptoir) et « Arrêts ouverts » (tournée)                                                     |
| **« Elle n'a pas été honorée »**                         | la commande sort de la facture, avec sa cause (client absent, pas livrée par nous)                                                  | ✅ faisable : « Constater l'annulation » sur le client dans sa clôture, puis « À valider »                                           |
| **« C'est un doublon de… »**                             | la commande est annulée en nommant sa jumelle, même si elle était déjà prête                                                        | ✅ faisable : « Constater l'annulation » sur le client dans sa clôture, puis « À valider »                                           |
| **« En vrai, on a livré… »** (quantité, article en plus) | un BL rectifié, et le montant à facturer suit, tant que rien n'est facturé ; la commande, elle, ne bouge plus après l'arrêt du plan | ✅ faisable : « Corriger le livré », « Un article en plus », « Un article remplacé » sur un bon remis (Clôtures), puis « À valider » |
| **« Déjà facturée, il faut corriger »**                  | un avoir émis par l'équipe (il n'existe pas : seul l'avoir d'un remboursement carte existe)                                         | ⬜ à venir, avec son propre plan (P8)                                                                                                |
| **« Vu, c'est bon »**                                    | la commande est pointée                                                                                                             | ✅ faisable : onglet « Clôtures », et la facture attend le pointage                                                                  |

**Une règle tient tout le reste : la page ne possède presque rien.** Dire
« livrée », c'est demander au **retrait** d'enregistrer un retrait. Dire
« doublon », c'est demander à la **commande** de s'annuler. La page ne coche
pas une case à elle, sinon on aurait deux vérités : la livraison dirait « pas
livrée », la page dirait « livrée », et la prochaine personne ne saurait pas
laquelle croire. La seule chose que la page possède, c'est **le pointage**, la
marque « vu par untel, tel jour, avec cette note ».

### Où en est le chantier (2026-11-29)

Ce qui se répare **déjà**, à l'écran, dans Comptabilité › Rattrapages, et ce
qui vient. Le détail des lots est au § 22, et ce qui attend Hugo au § 31.

```mermaid
flowchart TD
  P["Commande passée"] --> A["Arrêt du plan"]
  A --> M{"Comment part-elle ?"}
  M -->|retrait| CPT["Comptoir"]
  M -->|livraison| TOU["Tournée"]
  CPT --> REM["Remise"]
  TOU --> REM
  REM --> SOL["Solde"]
  SOL --> PT["Pointage<br/>la facture attend"]
  PT --> FM["Facture"]

  CPT -.-> T2["T2 retrait jamais saisi<br/>« À constater »"]:::fait
  TOU -.-> T4["T4 arrêt resté ouvert<br/>« Arrêts ouverts »"]:::fait
  TOU -.-> T5["T5 remise au comptoir<br/>mais dans le van<br/>« Arrêts ouverts »"]:::fait
  PT -.-> PTG["Pointer, voir les clôtures<br/>« Clôtures »"]:::fait
  A -.-> T8["T8 ne partira jamais<br/>doublon, non honorée<br/>« Clôtures », puis « À valider »"]:::fait
  SOL -.-> T6["T6 livré moins<br/>« Clôtures », puis « À valider »"]:::fait
  SOL -.-> T7["T7 article en plus<br/>« Clôtures », puis « À valider »"]:::fait
  SOL -.-> T13["T13 article remplacé<br/>« Clôtures », puis « À valider »"]:::fait
  FM -.-> T9["T9 erreur après la facture<br/>avoir de l'équipe, à venir"]:::avenir
  REM -.-> T10["T10 mauvaise heure<br/>fermé, par décision"]:::ferme

  classDef fait fill:#e8f5e9,stroke:#2e7d32
  classDef avenir fill:#fff8e1,stroke:#f9a825
  classDef ferme fill:#eceff1,stroke:#546e7a
```

Vert : faisable aujourd'hui. Jaune : à venir. Gris : fermé par décision.

| Le cas                                                                                                                 | Le geste                                                                                       | Où, à l'écran                                                                            | État                                         |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| Un retrait au comptoir jamais saisi (T2)                                                                               | « Enregistrer le retrait », heure facultative, motif                                           | Rattrapages › À constater                                                                | ✅ faisable                                  |
| Un arrêt resté ouvert après la tournée (T4), une remise faite au comptoir alors que la commande était dans le van (T5) | « Constater l'arrêt » : remise, déjà retirée, rapportée, ou commande annulée                   | Rattrapages › Arrêts ouverts                                                             | ✅ faisable                                  |
| Voir ce qui part ensemble, pointer, retenir la facture                                                                 | « Pointer », « Dépointer », « Émettre la facture de cette clôture », l'interrupteur du réglage | Rattrapages › Clôtures                                                                   | ✅ faisable                                  |
| Suivre la part des commandes passées par le flux                                                                       | le taux, sa courbe, son détail par motif                                                       | Rattrapages, et la tuile du tableau de bord                                              | ✅ faisable                                  |
| Une commande qui ne partira jamais : doublon, non livrée par nous, client absent (T8)                                  | « Constater l'annulation », puis validée par une autre personne                                | Rattrapages › Clôtures (le client dans sa clôture), puis « À valider »                   | ✅ faisable                                  |
| Livré moins que commandé (T6)                                                                                          | « Corriger le livré » : le bon remis prend une nouvelle version, la facture suit               | Rattrapages › Clôtures (le client dans sa clôture, sur un bon remis), puis « À valider » | ✅ faisable                                  |
| Un article en plus (T7)                                                                                                | « Un article en plus » : une commande de complément sur la même facture                        | Rattrapages › Clôtures (le client dans sa clôture, sur un bon remis), puis « À valider » | ✅ faisable                                  |
| Un article remplacé (T13)                                                                                              | « Un article remplacé » : le remplacement en un seul geste                                     | Rattrapages › Clôtures (le client dans sa clôture, sur un bon remis), puis « À valider » | ✅ faisable                                  |
| Une erreur trouvée après la facture (T9)                                                                               | l'avoir émis par l'équipe                                                                      | à venir                                                                                  | ⬜ son propre plan (P8)                      |
| Une mauvaise heure sur un retrait déjà saisi (T10)                                                                     | —                                                                                              | —                                                                                        | fermé, par décision (`date-de-reception.md`) |

## Partie 2 — la technique

### 0. Ce qui existe déjà (ouvert le 2026-11-29)

| Pièce                                                                                                                                   | Ce qu'elle fait aujourd'hui                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ConfirmManualHandoverCommand(reference, staffUserId)` — `handover/application/commands/`                                               | le retrait saisi par numéro, `via = manual`. **Pas d'instant** (l'attestation prend `clock.now()`), **pas de motif**                                                                                                                                                                    |
| `handoverBlocker` — `handover/domain/services/handover.ts:120`                                                                          | refuse annulée, `no_show`, brouillon, déjà retirée, **pas préparée** (bac non fermé), non réglée, retenue qualité. Le mode ne bloque pas                                                                                                                                                |
| `receivedOnOrDayOf` — `lafoliecoffee/accounting/domain/services/monthly-invoicing.ts`                                                   | la date de réception : jour de tournée à la porte, sinon jour de Paris de la remise. **Gelée une fois posée** (déclencheur `orders_received_on_frozen`)                                                                                                                                 |
| « Bons à constater » — `ListUnconfirmedDeliveriesHandler`                                                                               | les bons servis avant aujourd'hui que personne n'a constatés                                                                                                                                                                                                                            |
| Bloqueurs de facture — `accounting/domain/services/invoice-issuance-blockers.ts`                                                        | `order_delivery_unknown`, `order_unsettled`… : un bon qui bloque est nommé, avec le geste de sortie                                                                                                                                                                                     |
| `DeclareOrderNoShowHandler` — `orders/application/commands/`                                                                            | « le client n'est pas venu » : **réservé à la commande réglée en boutique**, créneau fini, pas retirée. Statut `no_show`, fait `order.no_show`                                                                                                                                          |
| Annulation staff — [`../../commandes/annulation/annulation-par-le-staff.md`](../../commandes/annulation/annulation-par-le-staff.md)     | refuse « prête, retirée, déjà annulée » (« trop tard »)                                                                                                                                                                                                                                 |
| `OrderBilling` (`billable_*`, `settled_on`) — `orders/domain/entities/order-billing.ts`                                                 | le montant facturable ; `correctBilling` existe, **ouvert seulement par le réconciliateur des BL**. Gel `orders_billable_frozen` dès que la commande est engagée                                                                                                                        |
| Avoir — `Invoice.creditNote` ([`facture-emise.md`](facture-emise.md))                                                                   | corrige une facture émise, plafonné par taux. **Aucune route staff ne l'émet** : il ne naît que d'un remboursement carte, en montant TTC (`refund-reconciler.ts:62-88`, relevé le 2026-11-29). Une erreur sur une facture au compte émise n'a donc aucune sortie aujourd'hui (§ 13, R9) |
| Dossier de facturation ([`simulateur-dossier-de-facturation.md`](simulateur-dossier-de-facturation.md))                                 | par payeur et par mois : la facture, ses bons, la frise de retrait et de livraison, les écarts au centime                                                                                                                                                                               |
| Visa des commandes ([`../../commandes/back-office/plan-visa-des-commandes.md`](../../commandes/back-office/plan-visa-des-commandes.md)) | un plan non bâti (2026-11-21) : une trace « vu », qui ne bloque rien                                                                                                                                                                                                                    |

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
- **Aucune garde à relâcher.** Au rang 1, « préparée » est toujours vrai
  (`shipmentPrepared`, `handover/domain/services/handover-shipments.ts:12`,
  ouvert le 2026-11-29) : le retrait ne lit pas le colisage. Une commande
  jamais déclarée prête se retire déjà, et sa fiche se ferme d'office
  (`PackingSheet.leaveAtHandover`). La règle reste `handoverBlocker`, entière.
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

### 5. Corriger ce qui a été livré — remplacé par le § 13

Le § 13 (R3 et R4) conçoit la correction après coup. La version d'ici
supposait un « BL rectifié » que le code n'a pas (§ 11, B1).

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

**Précision (Hugo, 2026-11-29) : on facture DÉJÀ sur le livré, avant le retrait.**
L'objection ne vaut que pour le cas courant. Deux chemins existent :

- la modification jusqu'à « prête » change la commande elle-même, et le BL
  comme la facture la suivent ;
- le départ incomplet décidé fait partir ce qui est au bac, et le solde
  devient la somme des BL remis (`sumsNotes` : `partial` ou rang > 1,
  `order-billing.ts:174-176`).

Le trou est plus étroit : **après le retrait, plus aucun geste ne corrige ce
qui est parti**. La correction ne demande donc pas un modèle neuf : elle
étend le chemin qui facture déjà sur le livré. Elle est conçue au § 12, qui
remplace le § 5.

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

## 12. La chaîne, geste par geste : ce qu'un oubli bloque (relevé le 2026-11-29)

Demande de Hugo (2026-11-29) : « réparer toutes les erreurs liées à la fois à
l'absence de saisie des gestes par l'équipe pour débloquer des situations, et
réconcilier a posteriori ». Le relevé a été fait bloc par bloc : colisage,
livraison, retrait, commerce et BL, facture. Les points porteurs ont été
rouverts à la main : `shipmentPrepared`, `ReturnDeliveryRoundHandler`,
`causeOf` de la clôture d'arrêt, `OrderBilling`, `departingSourceOf`, la
garde de l'A1. Le reste est repris du relevé avec son `fichier:ligne`.

```mermaid
flowchart LR
  P["passée"] -->|arrêt du plan| C["confirmée"]
  C -->|« Déclarer prête »<br/>colisage| R["prête"]
  C -->|retrait / porte| F["remise"]
  R -->|retrait / porte| F
  F -->|solde| S["facturable posé"]
  S -->|facture, relevé, lot| E["engagée"]
  C -.->|"« Il manque » + décision"| F
```

La remise **n'exige pas « prête »**. `markFulfilled` ne lit ni `ready` ni
`confirmed` (`orders/infrastructure/prisma-order.repository.ts:429-433`). Le
retrait ne lit ni le colisage (rang 1), ni la tournée, ni la garde
(`handover.ts:120-145`). **La chaîne est donc permissive vers l'avant, et
fermée vers l'arrière** : un geste oublié en amont se rattrape en faisant le
geste d'après, mais un geste fait de travers ne se défait presque jamais.

| #   | Le geste oublié ou faux                                      | Ce qui reste coincé aujourd'hui                                                                                                                                                   | Sortie existante                                                                       |
| --- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| T1  | « Déclarer prête » jamais fait                               | rien pour la facture ; pas d'e-mail « prête » ; la fiche se ferme d'office au retrait, sans `order_packed`                                                                        | retirer ou remettre : ✅ suffit                                                        |
| T2  | Le retrait ou la remise jamais enregistrés                   | pas de `received_on`, donc pas de solde : la commande ne se facture **jamais** (« Bons à constater »)                                                                             | saisie au comptoir, mais **à l'instant présent**, sans motif                           |
| T3  | Livrée à la porte, scan raté, tournée encore en route        | l'arrêt reste ouvert                                                                                                                                                              | le livreur peut encore remettre                                                        |
| T4  | Idem, **tournée rentrée** (rentrée staff incluse)            | l'arrêt reste ouvert **pour toujours** : aucune route ne le clôt, ne rouvre la tournée, ni n'ouvre une décision ; la garde dit « partie » et le fournil refuse un verdict qualité | aucune                                                                                 |
| T5  | Remise au comptoir d'une commande qui est dans le van        | acceptée ; l'arrêt reste ouvert côté livraison                                                                                                                                    | le livreur clôt « sans remise », tournée en route seulement                            |
| T6  | Partie avec moins que commandé, sans « Il manque »           | facturée au commandé : le solde recopie la commande (`order-billing.ts:174-186`)                                                                                                  | aucune : la décision exige `confirmed` (`shortfall-decidability.ts:43-50`)             |
| T7  | Un article livré en plus, hors commande                      | jamais facturé                                                                                                                                                                    | aucune : la modification s'arrête à « prête », le plan arrêté refuse la passation      |
| T13 | Un article remplacé par un autre (rupture, produit voisin)   | facturé au commandé, le remplaçant jamais facturé                                                                                                                                 | aucune, avant comme après le retrait                                                   |
| T8  | Jamais partie, jamais remise : non honorée, ou doublon       | prête pour toujours, ou confirmée ; dans l'assiette au compte (`billable-order-criterion.ts:156`), sans date, donc en « Bons à constater » pour toujours                          | annulation jusqu'à « avant colisage » seulement ; `no_show` pour la boutique seulement |
| T9  | Erreur trouvée **après** la facture du mois                  | gelée (`orders_billable_frozen`)                                                                                                                                                  | **aucune** : pas d'avoir émis par le staff                                             |
| T10 | Une erreur d'heure ou de jour sur un retrait déjà enregistré | `received_on` gelé, à jamais                                                                                                                                                      | aucune, et c'est voulu (`date-de-reception.md`)                                        |
| T11 | « Rouvrir » un sac par erreur                                | aucune trace de qui (pas d'auteur ni de fait, `reopen-packing-order.handler.ts:22`)                                                                                               | —                                                                                      |
| T12 | Un « prête » tardif sur une commande non retirée en boutique | `markReady` ne refuse pas `no_show` : la commande redeviendrait prête                                                                                                             | — (à vérifier au bâti : le colisage peut-il encore emballer ?)                         |

**Ce qu'il faut retenir** : T1, T3 et T5 ont déjà leur sortie. Les vrais trous
sont **T2** (enregistrer, mais à l'instant présent), **T4** (l'arrêt
orphelin), **T6–T7** (le livré ≠ le commandé, après coup), **T8** (une
commande qui ne partira jamais), **T9** (l'avoir). T10 reste fermé, par
décision. T11 et T12 sont des défauts à corriger à part (§ 14).

### 12.1 Les modes de commande et leurs trous

Une commande se range sur deux axes : **comment elle part**, retrait au
comptoir ou tournée de livraison, et **comment elle se règle**, au compte
(facture du mois), par carte (facture acquittée, émise à la remise et au
paiement) ou en boutique (la caisse de la boutique encaisse au retrait, un
particulier seulement). Le reliquat est une commande à part, qui suit les
mêmes chemins.

```mermaid
flowchart TD
  P["Commande passée"] --> A["Arrêt du plan<br/>confirmée"]
  A --> K["Colisage<br/>« Déclarer prête »"]
  K --> M{"Comment part-elle ?"}
  A -.->|"T1 : prête jamais déclarée<br/>sortie existe"| M
  M -->|retrait| CPT["Comptoir<br/>scan ou saisie"]
  M -->|livraison| TOU["Tournée<br/>chargée, partie"]
  TOU --> POR["Porte<br/>remise, dépôt"]
  CPT --> REM["Remise<br/>date de réception"]
  POR --> REM
  REM --> SOL["Solde<br/>montant facturable"]
  SOL --> R{"Comment se règle-t-elle ?"}
  R -->|au compte| FM["Facture du mois<br/>relevé, prélèvement"]
  R -->|carte| FC["Facture acquittée"]
  R -->|en boutique| CAI["Caisse de la boutique<br/>hors de notre système"]
  FM --> ENG["Engagée, gelée"]
  FC --> ENG

  CPT -.-> T2["T2 : retrait jamais enregistré<br/>jamais facturée"]:::trou
  POR -.-> T4["T4 : scan raté, tournée rentrée<br/>arrêt ouvert pour toujours"]:::trou
  CPT -.-> T5["T5 : remise au comptoir,<br/>mais dans le van"]:::partiel
  SOL -.-> T6["T6 : livré moins que commandé<br/>facturée au commandé"]:::trou
  SOL -.-> T7["T7 : article livré en plus<br/>jamais facturé"]:::trou
  K -.-> T8["T8 : ne partira jamais<br/>doublon, non honorée"]:::trou
  ENG -.-> T9["T9 : erreur après la facture<br/>pas d'avoir du staff"]:::trou
  REM -.-> T10["T10 : mauvaise heure<br/>gelée, par décision"]:::ferme

  classDef trou fill:#ffebee,stroke:#c62828
  classDef partiel fill:#fff8e1,stroke:#f9a825
  classDef ferme fill:#eceff1,stroke:#546e7a
```

Rouge : aucune sortie aujourd'hui. Jaune : une sortie partielle. Gris :
fermé par décision.

Ce schéma et ce tableau disent les trous **tels qu'ils étaient** le
2026-11-29, avant les rattrapages. La dernière colonne dit, depuis, où en est
le geste qui les répare : ✅ faisable, 🟦 bâti côté serveur, ⬜ à venir. Le
schéma à jour est en tête, « Où en est le chantier ».

| Trou                               | Comptoir · au compte | Comptoir · carte                     | Comptoir · en boutique                                | Tournée · au compte  | Tournée · carte                      | Rattrapage              |
| ---------------------------------- | -------------------- | ------------------------------------ | ----------------------------------------------------- | -------------------- | ------------------------------------ | ----------------------- |
| T1 prête jamais déclarée           | sortie existe        | sortie existe                        | sortie existe                                         | sortie existe        | sortie existe                        | —                       |
| T2 retrait jamais enregistré       | 🔴 jamais facturée   | 🔴 facture acquittée jamais émise    | 🟡 « pas venu » existe, mais pas « venu, non scanné » | 🔴 (et T4)           | 🔴 (et T4)                           | R1 ✅, R2 ✅            |
| T4 arrêt orphelin                  | —                    | —                                    | —                                                     | 🔴                   | 🔴                                   | R2 ✅                   |
| T5 remise au comptoir, dans le van | —                    | —                                    | —                                                     | 🟡 livreur seulement | 🟡 livreur seulement                 | R2 ✅                   |
| T6 livré moins                     | 🔴                   | 🔴 (hors v1, Q8)                     | à vérifier : la caisse encaisse ce qui part           | 🔴                   | 🔴 (hors v1, Q8)                     | R3 🟦                   |
| T7 article en plus                 | 🔴                   | 🔴 (hors v1, Q8)                     | sans objet : la caisse encaisse                       | 🔴                   | 🔴 (hors v1, Q8)                     | R4 🟦                   |
| T13 article remplacé               | 🔴                   | 🔴 (hors v1, Q8)                     | à vérifier : la caisse encaisse                       | 🔴                   | 🔴 (hors v1, Q8)                     | R7 🟦                   |
| T8 ne partira jamais               | 🔴                   | 🔴 + remboursement                   | 🟡 « pas venu » existe                                | 🔴                   | 🔴 + remboursement                   | R5 ✅                   |
| T9 erreur après la facture         | 🔴 pas d'avoir       | 🟡 avoir sur remboursement seulement | sans objet                                            | 🔴 pas d'avoir       | 🟡 avoir sur remboursement seulement | R6 ⏸️ (P8, mis de côté) |
| T10 mauvaise heure                 | fermé                | fermé                                | fermé                                                 | fermé                | fermé                                | —                       |

Une commande **en boutique** ne part pas en tournée : la colonne n'existe pas
(le reliquat d'un particulier se propose au retrait, `reliquat.md` § 6.4).
Les cases « à vérifier » n'ont pas été ouvertes le 2026-11-29.

## 13. Les rattrapages — conception de P6

### 13.0 Les principes

1. **Chaque geste vit chez le propriétaire de ce qu'il change**, et le
   pointage les appelle. Le pointage n'écrit que le pointage (§ 6).
2. **Un rattrapage dit qu'il en est un** : un motif obligatoire, l'auteur,
   l'instant du geste **et**, s'il y a lieu, l'instant déclaré du fait. Rien ne
   se présente comme un geste fait à l'heure.
3. **Vers l'avant seulement.** On ne défait pas un retrait, une date de
   réception, une facture. On ajoute ce qui manque, ou on compense (avoir).
4. **Jusqu'à l'engagement, on corrige le facturable ; après, on émet un
   avoir.** C'est la frontière que le gel tient déjà en base.
5. **Une seule arithmétique.** Le livré corrigé passe par le chemin qui
   facture déjà sur le livré : la décision de départ, le BL, la somme des BL.

### 13.1 R1 — Enregistrer un retrait ou une remise oubliés (T2)

C'est le § 2, avec deux corrections :

- **Aucune garde à relâcher** (§ 2, corrigé). La règle reste
  `handoverBlocker`, entière.
- **Livrée à la porte : le geste vit chez la livraison**, pas au comptoir. Il
  clôt l'arrêt, atteste par `attestQuietly` et garde le **jour de la
  tournée**. Au comptoir, la saisie perdrait ce jour (`actualDeliveryDay`
  exige la preuve de porte). C'est R2. Le geste du retrait (§ 2) reste pour le
  comptoir.
- **Le `via`** : B4 tranche pour une marque à part, `declared_at` et
  `declared_reason` sur `order_handover`, avec `via = manual`. Aucun contrat
  du journal ne bouge, aucun lecteur de `via` non plus.
- **L'instant déclaré** est porté par l'attestation elle-même
  (`handover-attestation.service.ts:203` prend aujourd'hui `clock.now()`) :
  `attest` reçoit un instant optionnel, borné au passé et pas avant le jour
  demandé. `receivedOnOf` suit `handedOverAt`, rien d'autre ne change.
- **L'écran confirme en disant le mois** : « Reçue le 28 octobre — elle partira
  dans la facture d'octobre si elle n'est pas encore émise, sinon dans celle de
  novembre. Ce jour ne pourra plus changer. »

### 13.2 R2 — Clore un arrêt orphelin (T3, T4, T5)

Nouveau geste staff dans `delivery` : **« Constater l'arrêt »**,
`ResolveStopAfterTheFactCommand { stopId, outcome, reason, handedOverAt?,
staffUserId, intentKey }`, droit dédié `delivery_stop_resolve` (accordé à
l'écran).

| `outcome`             | Ce qu'il fait                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `handed_over`         | atteste la remise à la porte (`attestQuietly`, `via = manual`, marque « déclaré ») et clôt l'arrêt. Le jour de réception = **jour de la tournée** |
| `already_handed_over` | la commande est déjà remise (au comptoir, T5) : clôt seulement l'arrêt, comme « sans remise » le fait déjà (`causeOf`)                            |
| `brought_back`        | la marchandise est revenue : clôt l'arrêt et publie `delivery.orders_brought_back`, ce qui rend la garde au retrait                               |

- **Il passe sur une tournée rentrée.** C'est le seul geste qui le fait, et il
  ne rouvre pas la tournée : il ne touche que l'arrêt. `ensureOnTheRoad`
  (`delivery-round-base.ts:169`) reste la règle des gestes du livreur.
- **Refus** : arrêt déjà clos, tournée jamais partie (l'arrêt n'a pas existé
  dehors : c'est un retrait au comptoir), commande annulée. Pour
  `handed_over`, les refus du retrait aussi.
- **Ce qu'il ne fait pas** : il n'invente pas de preuve de porte (photo,
  signature). La frise du dossier dit « remise constatée après coup par … ».

### 13.3 R3 — Le livré était moindre (T6)

**Une décision de départ constatée après la remise.** C'est le geste qui
facture déjà sur le livré, ouvert après la remise, sans reliquat.

`RecordDeliveredShortfallCommand { orderId, delivered: [{ sku, quantity }],
reason, staffUserId, intentKey }`, dans `lafoliecoffee/orders/`.

- **Ce qu'il écrit** : une décision dans la table des décisions de départ,
  avec une **sorte** `after_handover` (colonne neuve, `at_departure` par
  défaut). Trois effets en découlent, tous par du code existant :
  - `partial` devient vrai (`prisma-order-billing.repository.ts:35` compte
    les décisions) ;
  - `departingSourceOf` réduit les lignes ;
  - le solde passe à la somme des BL.
- **Le BL remis reçoit une nouvelle version.** C'est une transition neuve de
  l'agrégat, `correctAfterHandover(source)` : `handed_over` → `handed_over`,
  version + 1. Elle demande une nouvelle cause au CHECK
  `delivery_note_version_cause_known`, `corrected_after_handover` : une
  migration additive (le CHECK s'élargit). Le BL d'origine reste lisible
  dans l'historique.
- **Puis `correctBilling`**, dans la même unité de travail. Il refuse si la
  commande est engagée : c'est la frontière du principe 4.
- **Refus** :
  - pas remise ;
  - engagée (« déjà facturée : émettre un avoir », R5) ;
  - une quantité au-delà de la commande (`DecisionOutsideOrderError`) ;
  - rien de changé ;
  - une décision au départ déjà posée (v1 : une seule décision par commande).
  - **Hors v1** : une commande payée par carte (sa facture acquittée est déjà
    émise à la remise, il faut un remboursement et un avoir, Q8), et une
    commande avec bon de fidélité (refusé aussi au départ, `termsRefusalOf`).
- **Pas de reliquat, pas de colisage.** Ce qui manque n'est pas à livrer :
  c'est constaté. `ShortfallDesk` n'est pas appelé, la fiche est close.
- **Le réconciliateur** relit la commande par `departingSourceOf` avec la
  décision : son contrôle concorde, et il ne réécrit pas un BL remis
  (`delivery-note-alignment.ts:204-228`).

### 13.4 R4 — Un article en plus a été livré (T7)

On n'ajoute pas de ligne à une commande remise, ni à son BL : toutes les
règles du prix, de la TVA et des promotions vivent à la passation.

**Une commande de complément, constatée remise.**
`PlaceDeliveredSupplementCommand { originOrderId, lines, reason, staffUserId,
intentKey }` :

- **Passée au nom du même acheteur, payeur, site, jour et mode** que
  l'origine, par la passation de l'équipe (« comme s'il commandait »). Le prix
  est **celui du jour de la livraison**, par la même porte (`lint:price-door`).
- **Sans production ni colisage** : elle ne s'inscrit pas au fournil. C'est
  une provenance neuve, à côté du reliquat (`supply = after_the_fact`). La
  passation refuse aujourd'hui un jour au plan arrêté (O5) : la provenance
  l'admet, **seulement pour le staff, seulement pour un jour passé**.
- **Remise au même instant que l'origine**, par R1. Son BL naît `handed_over`.
  Elle se facture comme toute commande : même facture, une ligne de plus.
- **Au compte seulement** en v1, comme R3.
- Le client la voit dans ses commandes, liée à l'origine : « complément de
  ORD-1042 ». E-mail : Q6.

### 13.4 bis R7 — Un article a été remplacé par un autre (T13)

Demandé par Hugo le 2026-11-29. Un produit manquait, on a mis un produit
voisin à la place. C'est **R3 et R4 en un seul geste**, dans une seule unité
de travail : on ne veut jamais une moitié faite (l'original retiré mais le
remplaçant pas facturé, ou l'inverse).

`RecordSubstitutionCommand { orderId, replaced: { sku, quantity }, by: [{
sku, quantity }], reason, staffUserId, intentKey }` :

- **La sortie** : la ligne remplacée baisse de `quantity` par une décision
  constatée (R3).
- **L'entrée** : le remplaçant entre par une commande de complément (R4),
  liée à l'origine **et** marquée « en remplacement de … ».
- **Le prix du remplaçant** (Q9) : son prix du jour pour le payeur (proposé,
  la règle de R4). Ou bien **au plus le prix de l'article remplacé**, si la
  maison ne veut pas qu'un remplacement coûte plus cher au client. Cette
  seconde option est une remise, à ventiler par taux.
- **Mêmes conditions que R3 et R4** : après la remise, avant l'engagement, au
  compte en v1.
- **Le BL et la facture** disent le remplacement : « Baguette tradition ×2,
  remplacée par Pain de campagne ×2 ». Le client ne doit pas lire une
  quantité baissée et un article ajouté sans lien.
- **Avant la remise**, au colisage, le remplacement n'existe pas non plus
  aujourd'hui. Il se ferait au même endroit que « Il manque », avec une
  ligne « remplacé par ». C'est **hors de ce plan** : le comptoir et le
  colisage ont leur propre chantier, et R7 rattrape ce qui leur a échappé.

### 13.5 R5 — Une commande qui ne partira jamais (T8)

**Une seule issue pour les trois cas** : non honorée par nous, client absent
non facturé, doublon. C'est une **annulation constatée**, avec une cause, qui
passe là où l'annulation normale s'arrête (prête, colisée, chargée), mais
jamais après une remise.

`CloseUndeliveredOrderCommand { orderId, cause, keptOrderId?, reason,
staffUserId, intentKey }`, dans `lafoliecoffee/orders/cancellation/`.

| `cause`               | Sens                                              | `keptOrderId` |
| --------------------- | ------------------------------------------------- | ------------- |
| `not_delivered_by_us` | nous ne l'avons pas livrée ni tendue              | —             |
| `customer_absent`     | le client n'est pas venu, et on ne la facture pas | —             |
| `duplicate`           | doublon de la commande gardée                     | obligatoire   |

- **Statut `cancelled`**, et non `no_show` (§ 11, B2). Tous les lecteurs
  savent déjà ce qu'est une commande annulée : l'assiette l'exclut, le BL
  passe `voided`, l'encaissement au compte se ferme (C5.4). La cause vit dans
  une colonne à part de l'annulation, que la croissance et le compte des
  absences **peuvent** lire. Aucun ne compte `not_delivered_by_us` contre le
  client.
- **Ce qu'elle ouvre de plus que l'annulation staff** : `ready`, un bac
  fermé, un bac de livraison. Il faut donc deux gestes neufs chez les
  propriétaires :
  - **colisage**, `PackingSheet.closeUndelivered()` : la fiche sort, **sans
    rendre la réserve** (la marchandise est perdue ou donnée, pas remise en
    rayon), avec un fait pour le journal ;
  - **livraison**, par `BinDesk` : un bac non chargé s'annule (le geste
    existe) ; un bac chargé sur une tournée au dépôt se décharge puis
    s'annule ; sur une tournée partie, l'arrêt se résout d'abord par R2
    `brought_back`.
- **Refus** :
  - remise (même partiellement) ;
  - engagée ;
  - un doublon dont la jumelle n'a pas le même payeur, est annulée, ou est
    elle-même doublon de celle-ci.
- **Une carte payée** : remboursement par le chemin C4 existant, dans le même
  geste. C'est l'ordre déjà écrit : la base d'abord, Stripe ensuite.
- **`customer_absent` facturé quand même** n'est pas offert (Q2) : facturer
  une commande non remise demande une mention que le cabinet doit valider, et
  un mécanisme de solde sans remise que rien n'a.

### 13.6 R6 — Après la facture : l'avoir émis par le staff (T9)

Aujourd'hui, aucune route. Une erreur trouvée après l'émission n'a pas de
sortie. C'est **un chantier à part** (Factur-X 381, numérotation, plafond par
taux, e-mail, Mes factures), avec son propre plan et `vitruve`. Le pointage
doit pourtant le connaître : la ligne d'une commande engagée avec un écart
dit « avoir à émettre », et renvoie au chantier.

Proposé : un avoir **par lignes** (quantités reprises, prix de la facture),
et non au montant. Il se lit comme le BL rectifié de R3, du côté de la facture.

### 13.7 Ce que le pointage montre de tout ça

Chaque geste R1–R5 écrit sa trace chez son propriétaire, avec motif et
auteur. Le pointage les lit par des lectures nommées, une par propriétaire
(`OrderHandoverHistoryReader` et `OrderDeliveryHistoryReader` existent ; à
ajouter : décisions, compléments, clôtures constatées). Chaque trace porte un
**instant d'enregistrement** (`recorded_at`), distinct de l'instant déclaré.
C'est lui que le § 6 compare à `pointed_at` (§ 11, SÉRIEUX 1).

## 14. Les lots, révisés — l'emportent sur le § 8

| Lot | Contenu                                                                                            | Demande                                    |
| --- | -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| P1  | la page en lecture, les écarts T1–T9 nommés                                                        | —                                          |
| P2  | le pointage, avec `recorded_at` lu chez chaque propriétaire                                        | P1                                         |
| P3  | R1 : retrait au comptoir enregistré après coup (instant, motif, marque)                            | migration additive `order_handover`        |
| P4  | R2 : constater un arrêt orphelin                                                                   | —                                          |
| P5  | R5 : l'annulation constatée (trois causes), gestes du colisage et de la livraison                  | migration additive (cause)                 |
| P6  | R3 : le livré moindre après coup                                                                   | migration additive (sorte, cause du CHECK) |
| P7  | R4 : la commande de complément                                                                     | Q7                                         |
| P7b | R7 : le remplacement, R3 + R4 en une unité de travail                                              | P6, P7, Q9                                 |
| P8  | R6 : l'avoir émis par le staff                                                                     | **plan à part**                            |
| P9  | le bloqueur, si Q1 = (b)                                                                           | Q1                                         |
| —   | T12 : `markReady` refuse `no_show` et `cancelled` ; T11 : « Rouvrir » prend son auteur et son fait | corrections isolées, chacune avec son test |

Ordre proposé : **P4 et P3 d'abord**. Ce sont les oublis du quotidien, et ce
sont eux qui retiennent des commandes hors de toute facture. Ensuite P5, P6,
puis P1 et P2 pour la page, qui n'a de sens qu'avec des gestes à proposer.
P7 et P8 en dernier.

## 15. Questions, révisées — l'emportent sur le § 9

- ~~**Q1**~~ — **tranchée par Hugo le 2026-11-29 : le pointage bloque la
  facture** (§ 16).
- **Q1 bis** — Bloquer **le payeur entier** (proposé), ou **sortir la commande
  non pointée** de la facture ? (§ 16)
- **Q2** — Une commande non honorée **parce que le client était absent** :
  non facturée (proposé, v1), ou facturée — à valider d'abord au cabinet ?
- **Q4** — Le geste commercial en montant libre : hors de ce plan (proposé),
  ou à ajouter à l'avoir de P8 ?
- **Q5** — Qui pointe : un droit dédié, ou l'écriture de la comptabilité ?
- **Q6** — Le client est-il prévenu (e-mail) d'une correction R3, d'un
  complément R4, d'une annulation constatée R5 ?
- **Q7** — R4 : un complément est-il acceptable comme une **commande à part**
  sur la même facture, ou faut-il une ligne dans la commande d'origine ?
- **Q9** — R7 : le remplaçant se facture à **son prix du jour** (proposé), ou
  **au plus au prix de l'article remplacé** ?
- **Q8** — Les commandes **payées par carte** (R3, R4) : hors v1 (proposé),
  ou à concevoir avec le remboursement du reste (E9) ?

## 16. Décision : le pointage bloque la facture (Hugo, 2026-11-29)

« Je pense que le pointage doit bloquer la facturation. » Q1 = (b). Le lot
P9 n'est plus optionnel : un bloqueur `order_not_pointed` rejoint
`invoice-issuance-blockers.ts`.

### Ce que « bloquer » veut dire ici — Q1 bis

Les bloqueurs existants retiennent **tout le groupe** payeur × mandat : la
facture de ce payeur ne part pas, les autres partent, rien n'est écrit, et
la commande est reprise à la clôture suivante (`issue-monthly-invoices.handler.ts:224-294`,
relevé le 2026-11-29). Deux façons de bloquer :

| Option                              | Ce qui se passe                                                                                | Le risque                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **(a) bloquer le payeur** (proposé) | une commande non pointée retient la facture de son payeur, comme `order_unsettled` aujourd'hui | la facture du payeur part en retard, mais **entière** : toutes les livraisons du mois, sur une seule facture                                                                            |
| (b) sortir la commande non pointée  | la facture part sans elle, et elle glisse au mois suivant                                      | une livraison d'octobre facturée en novembre. La facture récapitulative doit couvrir les livraisons du mois civil (`plan-zero-faille.md` § 12, art. 289-I-3) : **à valider au cabinet** |

(a) est proposé : c'est le comportement des bloqueurs d'aujourd'hui, et il
ne découpe pas un mois.

### Les deux conséquences à tenir

1. **L'échéance du pointage.** La facture du mois part le dernier jour à
   23h55 (Paris). Le pilote automatique **tente chaque clôture une seule
   fois et ne retente pas** (`run-invoice-autopilot.handler.ts:70-127`) ;
   le bouton « Émettre » de l'écran de facturation reprend les payeurs
   retenus. Donc :
   - la page de pointage affiche le décompte : « 12 commandes à pointer
     avant le 30 novembre, 23h55 » ;
   - un payeur retenu après 23h55 se reprend **à la main**, une fois pointé,
     par le bouton existant. Le message du bloqueur le dit : quelles
     commandes, et le geste de sortie (« pointer, puis émettre »).
2. **Ce qui doit être pointé.** Seules les commandes **soldées** du payeur
   pour la période, celles que la facture prendrait (`billableOrderWhere`).
   Une commande remise après son pointage, ou rattrapée par R1–R7, retombe
   « à pointer » (§ 6, `recorded_at`).

### Ce qui ne change pas

- La **facture carte** ne lit pas le pointage : elle naît à la remise et au
  paiement (`issue-card-invoice-on-*`), et la retenir laisserait un client
  qui a payé sans facture. Le pointage d'une commande carte reste une trace.
- Les commandes **en boutique** ne sont pas facturées par nous : hors du
  pointage.
- **Le jour du lancement** : le bloqueur ne vaut que pour les commandes
  soldées à partir de sa mise en service. Les mois passés ne se retrouvent
  pas retenus d'un coup.

## 17. La vue par période : ce qui part ensemble (Hugo, 2026-11-29)

« Comme la facturation est avec des périodicités différentes, il faut pouvoir
voir les ensembles de factures qui vont partir en même temps, avoir une vue
par période. »

### En simple

Le rythme se règle **par client** : au mois, deux fois par mois, ou chaque
semaine. Les dates viennent de l'entité émettrice, et **le 1er du mois clôt
tous les rythmes** (`plan-rythme-de-facturation.md`, § 16 et § 17). Une
**clôture** est donc un instant où un groupe de clients reçoit sa facture
d'un coup, à 23h55 la veille.

La page de pointage s'ouvre **sur la liste des clôtures**, pas sur une liste
de commandes :

```mermaid
flowchart TD
  L["Pointage › les clôtures à venir"] --> C1["Dimanche 30 novembre, 23h55<br/>mensuel + bimensuel + hebdomadaire<br/>18 clients, 214 commandes, 9 à pointer"]
  L --> C2["Dimanche 7 décembre, 23h55<br/>hebdomadaire<br/>4 clients, 31 commandes, tout pointé"]
  C1 --> P1["Un client<br/>sa période, ses commandes, ses écarts"]
  P1 --> O1["Une commande<br/>les gestes R1 à R7"]
```

- **Une clôture** se lit d'un coup : la date et l'heure d'émission, les
  rythmes qui y clôturent, le nombre de clients et de commandes, combien
  restent à pointer, combien de clients seront **retenus** si rien ne bouge.
- **Un client** dans une clôture : sa période exacte (du … au …), ses
  commandes soldées, leurs écarts. C'est l'ensemble que sa facture prendra.
- **Les clôtures passées** restent, avec leurs clients retenus : c'est là
  qu'on reprend un payeur bloqué, puis qu'on clique sur « Émettre » (§ 16).

### Ce qui existe et ce qui se réutilise (ouvert le 2026-11-29)

- **Le calendrier des rythmes** (`BillingRhythmsCalendarView`, frise
  `comptabilite/rhythm-lanes/` du tableau de bord) pose déjà, mois par mois,
  les clôtures de chaque rythme et le nombre de clients qui le suivent. Les
  dates viennent toutes du serveur. La liste des clôtures du pointage se lit
  **au même calendrier**, jamais recalculée à l'écran.
- **La période d'un payeur** à une clôture existe : le relevé de cycle
  (`GET admin/accounting/statements?periodClosesAt=&companyId=`), « la
  période suit le mode du payeur ».
- **L'assiette** d'une facture de période existe : `billableOrderWhere` sur
  `[plancher, clôture[` (§ 16).

### Ce qui est neuf

- `GET admin/accounting/pointage/closures?entityId=&from=&to=` : les
  clôtures de l'entité dans la fenêtre. Pour chacune : l'instant d'émission,
  les rythmes, et par client le compte de commandes, d'écarts, de « à
  pointer », et le verdict « partira » / « sera retenu » (même calcul que les
  bloqueurs, appelé sans émettre).
- `GET admin/accounting/pointage/closures/:closesAt/companies/:companyId` :
  la période du client, ses commandes et leurs écarts (§ 1). C'est la page de
  travail.
- **Plusieurs entités émettrices** : une liste par entité, l'entité choisie
  en tête de page. Deux entités ne clôturent pas forcément ensemble.
- **Le compte se fait côté serveur, par une lecture nommée**, jamais en
  chargeant toutes les commandes à l'écran. Une clôture du 1er peut toucher
  tous les clients.

Le § 8 et le § 14 changent en conséquence : **P1 devient « la liste des
clôtures, puis le client dans sa clôture »**.

## 18. Contredit une seconde fois (`vitruve`, 2026-11-29) — l'emporte sur le § 13

Les deux bloquants ont été rouverts à la main le 2026-11-29. Le reste est
repris du rapport, avec son `fichier:ligne`.

### B1 — R3 ne peut pas être une décision de départ

- La décision a une clé étrangère vers le signal du colisage,
  `order_shortfall(order_id, rank)`
  (`prisma/migrations/20261026110000_le_manque_par_envoi/migration.sql:100`).
- Et `signal_reported_at` est NOT NULL (`20261025140100`, l. 81).

Écrire R3 dans cette table obligerait à **inventer un signal du colisage**.
Une quinzaine de lecteurs le prendraient alors pour un vrai départ
incomplet : la fiche, la lettre au client, le colisage, le comptoir, la
croissance. C'est ce que l'agrégat refuse par principe (« jamais une
saisie »).

**R3 est révisé : son propre agrégat, sa propre table.**

- `DeliveredCorrection`, dans `lafoliecoffee/orders/`, table
  `order_delivered_correction`. Clé étrangère vers `orders` seulement. Une
  correction vivante par commande ; la refaire écrit une nouvelle ligne et
  marque l'ancienne remplacée, tant que rien n'est engagé (le principe 3
  tient : on ne défait pas, on remplace avant la facture).
- **Il produit la même forme qu'une décision** (`DecidedDeparture` : les
  quantités qui sont parties, ajustements recomposés). `departingSourceOf`
  prend « la décision, **ou** la correction ». Une commande ne peut pas
  porter les deux en v1 : refusé.
- **`OrderBilling.partial`** compte aussi la correction
  (`prisma-order-billing.repository.ts:35`). C'est l'unique point où le
  solde apprend qu'elle existe.
- **Son fait** `order.delivered_corrected`, avec son contrat. Il ne se
  présente jamais comme un départ incomplet.
- **Une porte publique de correction du solde** sous le verrou de la
  commande, au lieu de `repair` privé (`order-billing-closer.ts:139`). Elle
  **lève** quand `correctBilling` rend `false` sur une commande engagée,
  pour que le BL ne passe jamais en version + 1 sous un facturable resté
  faux. Le JSDoc « les deux seuls écrivains » (l. 44) se réécrit.
- **Le BL** : la transition neuve `correctAfterHandover` et la cause
  `corrected_after_handover`. Il faut aussi `DELIVERY_NOTE_VERSION_CAUSES`
  et `deliveryNoteVersionCauseSchema` (`packages/contracts/src/delivery-note-sheet.ts:197`),
  donc `pnpm test` à la racine.
- **L'écart du pointage** `packed_differs_from_note` est résolu par une
  correction : colisé ≠ BL corrigé est alors **expliqué**, pas un écart.
- **Refus ajoutés** : termes trop anciens pour être recomposés
  (`shortfall-decidability.ts:69-72`), tout à zéro (c'est R5).

### B2 — R2 n'a pas de « jour de tournée » sans preuve

`receivedOnOf` ne prend le jour de tournée qu'avec une preuve de porte
(`invoice-dossier-history.ts:85`), et la preuve porte une photo obligatoire
(`photo_key`, `handover.prisma:107`). R2 n'invente pas de preuve.

**R2 est révisé : l'instant déclaré par défaut est le départ de la
tournée.** Sans heure donnée, l'attestation prend l'instant où la tournée
est partie. Ce fait est vrai et déjà écrit (`round_departed`). Le jour de
réception est alors celui de la tournée par la règle simple, sans toucher
`receivedOnOf`. Une tournée partie avant minuit et livrée après est le seul
écart : l'écran laisse donner l'heure. La frise dit « remise constatée après
coup, heure non connue ».

### Les sérieux, et où ils vont

| Objection                                                                                                                                        | Ce qui change                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R2 : `closeStop` appelle `ensureOnTheRoad` dans l'agrégat (`delivery-round-on-the-road.ts:73`, I8)                                               | une méthode neuve de l'agrégat, `resolveAfterTheFact(stopId, outcome)`, qui ne vaut que sur une tournée partie, rentrée ou non. I8 reste la règle de tous les autres gestes                                                                                               |
| R2 : « Rapporter » exige une décision et refuse une tournée rentrée                                                                              | `brought_back` est écrit par la méthode neuve, qui publie elle-même `delivery.orders_brought_back`. Le geste du commercial reste tel quel                                                                                                                                 |
| R2 : `attestQuietly` est hors de portée de la livraison (matrice)                                                                                | une méthode neuve sur le canal que le retrait implémente, `delivery/channels/handover/`, `attestDeclared(…)`, sans preuve, dans l'unité de travail de la livraison                                                                                                        |
| R5 ↔ remise à la porte : ordre de verrous inverse (tournée puis commande, contre commande puis bac)                                              | R5 prend **la tournée d'abord** quand la commande est sur un arrêt, puis la commande. L'ordre s'écrit dans `verrous-de-l-annulation.md`, dans le même lot                                                                                                                 |
| R3 irréversible                                                                                                                                  | levé par B1 : une correction se remplace tant que rien n'est engagé                                                                                                                                                                                                       |
| P2 : `recorded_at` des BL heurte `lint:delivery-note-version-readers`                                                                            | le pointage lit l'instant de la **correction** (sa table), pas les versions du BL                                                                                                                                                                                         |
| R5 : `order.cancelled` envoie d'office « Votre commande a été annulée » et sonne la cloche                                                       | **Q6 devient bloquante pour P5.** Proposé : une annulation constatée n'écrit pas au client par défaut, et le geste propose de le faire                                                                                                                                    |
| R5 : irréversible ; un doublon déclaré à tort n'a plus de chemin                                                                                 | assumé et dit à l'écran avant de confirmer. La commande gardée doit exister et ne pas être annulée                                                                                                                                                                        |
| R5 : le commerce n'atteint pas `BinDesk` ; `voidBin` refuse un bac chargé ; le port n'a pas « décharger » ; un arrêt vivant bloque le départ     | R5 passe par `packing/channels/commerce/` (un guichet neuf du colisage), qui appelle `BinDesk`. Un bac chargé ou un arrêt vivant : **refus en v1**, avec le geste de sortie (« décharger le bac, puis… »). Seule la tournée partie se règle par R2 `brought_back` d'abord |
| R4 : la prémisse est fausse. La saisie de l'équipe sur un plan arrêté est reçue « hors plan », pas refusée (`order-drafting.service.ts:325-381`) | R4 **passe par la saisie hors plan existante**, plutôt qu'une provenance neuve. Reste l'heure limite, qui refuse un jour passé pour `planned`. À ouvrir au bâti : laquelle des deux s'applique au hors plan                                                               |
| R4 : le complément porte ses propres frais et ne reprend ni remise ni franco                                                                     | **Q7 bloquante pour P7 et P7b.** Le principe 5 ne tient pas pour une commande à part                                                                                                                                                                                      |

### Mineurs repris

- T12 : `markReady` refuse déjà `cancelled` ; seul `no_show` manque.
- R1 : « pas avant le jour demandé » refuse un retrait fait en avance. La
  borne devient « pas avant la passation ».
- R1 : un instant déclaré avant `ready_at` donnerait un BL préparé après sa
  remise. La borne s'ajoute : pas avant `ready_at` quand il existe.
- R5 : le compteur des absences ne lit que `no_show`. **Décision : un
  `customer_absent` constaté n'est pas compté** contre le client en v1. Il
  rejoindra le compteur quand le cabinet aura répondu sur Q2.
- R2 refuse « tournée jamais partie », ce qui laisse un arrêt vivant sur une
  tournée passée jamais partie. Ce cas va au geste existant : retirer l'arrêt
  au dépôt.
- § 14 : P4 dépend de la migration de P3 (la marque « déclaré »).

### Ce qui reste bâtissable sans nouvelle contradiction

**P3 (R1) et P4 (R2)**, avec les révisions ci-dessus. P6 (R3) l'est aussi
une fois `DeliveredCorrection` écrit. P5 attend Q6, P7 et P7b attendent Q7,
P8 a son propre plan.

## 19. La structure : une surcouche de la comptabilité qui prévient le superviseur (Hugo, 2026-11-29)

« On groupe tous les rattrapages dans un domaine de comptabilité ? »
« C'est une surcouche qui notifie le superviseur, en gros. »

### En simple

```mermaid
flowchart LR
  E["L'équipe<br/>page Rattrapages"] --> C["Comptabilité › rattrapages<br/>droit, motif, intention, journal"]
  C --> H["Retrait<br/>enregistre le retrait"]
  C --> D["Livraison<br/>constate l'arrêt"]
  C --> O["Commande<br/>corrige le livré, annule"]
  C --> B["La cloche<br/>prévient le superviseur"]
```

- **Une porte** : la page, les routes, un droit, le motif obligatoire, la
  clé d'intention, et la cloche. Tout vit dans
  `lafoliecoffee/accounting/catch-up/`.
- **Chaque fait reste écrit par son propriétaire.** La comptabilité appelle
  un guichet que chacun publie dans son canal vers le commerce. C'est la
  forme de `CounterHandoverDesk` (`handover/channels/commerce/`, relié par
  `appBootstrap/commerce-counter-handover.module.ts`). La matrice ne bouge
  pas : `lafoliecoffee → handover` et `lafoliecoffee → delivery` sont « port
  uniquement ».
- **Le superviseur est prévenu de chaque rattrapage**, à la cloche, avec le
  motif et un lien vers la commande. Aucune validation n'est attendue : le
  geste est fait, la cloche le rend visible. C'est la surcouche.

### Le droit et la cloche

- Une ressource neuve, `b2b_accounting_catch_up` (migration seule dans son
  fichier, `ADD VALUE … AFTER 'b2b_accounting'`, comme
  `20261128004000_ressource_comptes_du_comptoir`). **`:write`** fait les
  gestes, **`:read`** voit la page et **reçoit la cloche**. Rien n'est
  accordé par migration : l'admin accorde à l'écran des rôles.
- La notice : `kind = accounting.catch_up`, `audience =
b2b_accounting_catch_up:read`, une ligne qui dit le geste, l'auteur, la
  commande et le motif, un lien vers la commande. L'anti-doublon est la clé
  d'intention du geste. Forme à suivre : `payment/card/application/refunds/card-refund-bell.ts`.
- La cloche sonne **après validation** du geste : un geste refusé ne sonne
  pas.

### P3, précisé — enregistrer un retrait oublié

**Retrait (`handover`)**

- Migration additive sur `handover.order_handover` :
  - `recorded_after_the_fact_at`, nullable, du type de `handed_over_at` ;
  - `after_the_fact_reason TEXT`, nullable ;
  - `handed_over_time_known BOOLEAN NOT NULL DEFAULT true`.

  Les CHECK : les deux premières nulles ensemble ; un motif non vide ;
  `handed_over_time_known` n'est faux qu'avec un enregistrement après coup ;
  `handed_over_at <= recorded_after_the_fact_at`.

- `OrderHandover` porte `afterTheFact: { recordedAt, reason, timeKnown } |
null`. Factory `OrderHandover.attestAfterTheFact(subject, standing,
declaration, by)`, au rang 1, `via = manual`. La règle est celle du
  comptoir (`counterHandoverBlocker`) : un manque qui attend sa décision
  refuse, et le refus dit « décidez d'abord le départ ».
- Les bornes :
  - l'instant ne tombe pas après l'enregistrement, ni avant la passation
    (`placedAt`) ;
  - le motif est non vide, 500 caractères au plus ;
  - sans instant : `handedOverAt = recordedAt`, et `timeKnown = false`.
- `HandoverAttestation.attestAfterTheFact` : même verrou de la commande, même
  course et même fait que `attest`. Le fait porte l'instant déclaré ; le
  commerce le lit déjà (`MarkOrderFulfilledHandler`).
- **Guichet** `HandoverCatchUpDesk` dans `handover/channels/commerce/`,
  déclaré **et** implémenté par le retrait, relié dans `appBootstrap/`.
  Méthode `recordAfterTheFact(orderId, staffUserId, { handedOverAt | null,
reason })`, qui rend la référence et l'instant gravés.
- `OrderHandoverHistoryReader` expose `afterTheFact`. La frise du dossier
  de facturation dit « retrait enregistré après coup par …, le … — heure non
  connue » le cas échéant (contrat `packages/contracts/src/invoice-dossier.ts`).

**Comptabilité (`lafoliecoffee/accounting/catch-up/`)**

- `RecordHandoverAfterTheFactCommand { orderId, staffUserId, intentKey,
reason, handedOverAt | null }` et son handler. Il scelle l'intention
  (`runSealed`), appelle le guichet, puis la cloche.
- Route `POST admin/accounting/catch-up/orders/:orderId/handover`, sous
  `b2b_accounting_catch_up:write`, avec `@IntentKey()`.
- La lecture de la page, en P3 : **les bons à constater**, le lecteur
  existant (`ListUnconfirmedDeliveriesHandler`), sous
  `b2b_accounting_catch_up:read`. Aucun écran ne les montre aujourd'hui.

**Écran (back-office)**

- Comptabilité › **Rattrapages**, premier onglet « À constater » : la liste
  des bons servis que personne n'a constatés.
- Sur chaque ligne, « Enregistrer le retrait » ouvre un dialogue avec le
  motif (liste fermée et texte), l'heure facultative, et le jour de
  réception qui en découle, dit en toutes lettres avec le mois de facture.
- Il dit aussi : « Ce jour ne pourra plus changer. »

**Tests** : domaine (bornes, refus, sans heure), application (guichet
mocké, intention, cloche après validation seulement), e2e (une commande
servie et non constatée, enregistrée la veille : `received_on` de la
veille, frise « après coup », cloche à qui tient `:read`, rien à qui ne le
tient pas, mur tenant).

### P4, précisé — constater un arrêt orphelin

- **Livraison (`delivery`)** : la méthode de l'agrégat
  `resolveAfterTheFact(stopId, outcome)`, valable sur une tournée partie,
  rentrée ou non. `ensureOnTheRoad` reste la règle de tous les autres gestes.
- **Retrait** : sur le canal que le retrait implémente pour la livraison
  (`delivery/channels/handover/`), `attestDeclared(…)`, sans preuve, dans
  l'unité de travail de la livraison. Il réutilise le domaine de P3
  (`attestAfterTheFact`). Sans heure donnée : **l'instant du départ de la
  tournée** (§ 18, B2).
- **Guichet** `StopCatchUpDesk` dans `delivery/channels/commerce/`, déclaré
  et implémenté par la livraison. Il porte trois issues : `handed_over`,
  `already_handed_over`, `brought_back` (qui publie
  `delivery.orders_brought_back`).
- **Comptabilité** : `ResolveStopAfterTheFactCommand`, route `POST
admin/accounting/catch-up/stops/:stopId`, et la même cloche.
- **Écran** : onglet « Arrêts ouverts », les arrêts sans sort des tournées
  parties (le lecteur `GET admin/delivery/not-handed-over` existe, lu par la
  livraison : la comptabilité en lit l'équivalent par le canal).
- **Après P3**, puisqu'il en réutilise le domaine et la migration.

## 20. Le taux de commandes sans rattrapage (Hugo, 2026-11-29)

« J'ai besoin de traquer le nombre de gestes en rattrapage, pour voir en un
chiffre quelle est la part de commandes qui ont marché en utilisant le flux
d'exploitation. »

### En simple

**Un chiffre** : sur les commandes servies d'une période, la part qui est
allée du passage à la facture **sans aucun rattrapage**. C'est le _taux de
commandes parfaites_ des logisticiens.

```mermaid
flowchart LR
  S["Commandes servies<br/>de la période"] --> Q{"Au moins un rattrapage,<br/>ou encore à constater ?"}
  Q -->|non| OK["Passées par le flux<br/>le numérateur"]
  Q -->|oui| KO["Rattrapées ou en souffrance"]
  OK --> T["Taux = passées / servies"]
```

Sous le chiffre, **le détail qui dit où ça casse** :

- par geste : retrait oublié, arrêt orphelin, livré corrigé, complément,
  remplacement, annulation constatée, avoir ;
- par mode : comptoir ou tournée, au compte, carte ou en boutique ;
- par motif (« scan raté », « livreur sans réseau »…) : c'est lui qui dit
  quoi réparer dans l'exploitation ;
- la courbe semaine par semaine, pour voir si une correction de
  l'exploitation a porté.

### Ce qui compte comme « pas passée par le flux »

- **toute commande qui a reçu au moins un rattrapage**, quel qu'il soit. Une
  commande en compte une seule fois au taux, même si elle a reçu trois
  gestes. Les gestes, eux, se comptent tous dans le détail ;
- **toute commande encore en souffrance** à la fin de la période : servie
  mais jamais constatée, arrêt resté ouvert. Sinon, un oubli qu'on ne
  rattrape pas améliorerait le chiffre.

Le dénominateur est « **servies** » : une date demandée dans la période, ni
brouillon ni annulée par le flux normal (annulation du client ou de
l'équipe). Une **annulation constatée** (R5) reste au dénominateur et compte
comme un échec : c'est une commande que le flux n'a pas su mener au bout.

### Où il vit

- **La trace est à la surcouche**, et c'est ce qui rend le chiffre peu cher :
  une table `accounting_adjustment` (schéma `public`, contexte
  `lafoliecoffee/accounting/catch-up/`), **une ligne par geste** : la
  commande, le geste, le motif, l'auteur, l'instant d'enregistrement, la
  clé d'intention. Elle est écrite dans la même unité de travail que l'appel
  au guichet. En ajout seulement. Le journal et la cloche la lisent.
- **Le dénominateur** se lit au commerce (les commandes servies), **les
  souffrances** aux lecteurs déjà publiés (les bons à constater ; les arrêts
  ouverts, par le canal de la livraison).
- **Calcul côté serveur**, par une requête qui compte, jamais en chargeant les
  commandes. La base de production est facturée à l'opération.
- **Affiché** en tête de la page Rattrapages (la période choisie), et en
  tuile sur le tableau de bord de la Comptabilité, avec la tendance.

### Ce qui change aux lots

- **P3 pose la table `accounting_adjustment`** : c'est le premier geste qui
  l'écrit. P4 et les suivants y ajoutent une ligne chacun.
- **Un lot P10** : le chiffre, son détail, la tuile. Il se bâtit dès que P3
  et P4 écrivent la trace, sans attendre les autres gestes. Les gestes à
  venir s'ajoutent au détail d'eux-mêmes.
- Le taux n'est **juste qu'à partir de la mise en service de P3** : avant, aucun
  rattrapage n'était tracé. Les périodes précédentes s'affichent « non
  mesurées », jamais à 100 %.

## 21. Le nom dans le code (2026-11-29)

Décidé par l'assistant au lancement de P3, sur sa recommandation (§ 19, « Le
nom »), sans réponse de Hugo : **`adjustments`** dans le code, **« Rattrapages »**
à l'écran. Ce qui suit l'emporte sur les noms des §§ 19 et 20 :

| Ce qui était écrit                       | Ce qui est bâti                                |
| ---------------------------------------- | ---------------------------------------------- |
| `lafoliecoffee/accounting/catch-up/`     | `lafoliecoffee/accounting/adjustments/`        |
| `admin/accounting/catch-up/…`            | `admin/accounting/adjustments/…`               |
| `b2b_accounting_catch_up`                | `b2b_accounting_adjustments`                   |
| `kind = accounting.catch_up`             | `kind = accounting.adjustment`                 |
| `HandoverCatchUpDesk`, `StopCatchUpDesk` | `HandoverAdjustmentDesk`, `StopAdjustmentDesk` |

La table de trace garde son nom, `accounting_adjustment`. Renommer avant le
premier déploiement ne coûte qu'un commit ; après, c'est une migration.

## 22. Ce qui est bâti

| Lot                       | État                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P3 — backend              | ✅ bâti le 2026-11-29. Droit `b2b_accounting_adjustments`, marque « après coup » sur `handover.order_handover`, guichet `HandoverAdjustmentDesk`, contexte `lafoliecoffee/accounting/adjustments/`, table `accounting_adjustment` (avec `reason_code`, pour le détail par motif du § 20), cloche après validation, frise du dossier. Une commande **en livraison est refusée** : elle se rattrape par l'arrêt (P4), pour garder le jour de la tournée. Migrations lues par `lecteur-de-migrations` : additives                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P3 — écran                | ✅ bâti le 2026-11-29. Comptabilité › Rattrapages, onglet « À constater » : les bons servis non constatés, et « Enregistrer le retrait » (motif, heure facultative). Une ligne en livraison n'a pas de bouton, elle dit « par l'arrêt de sa tournée ». La phrase du dialogue ne nomme pas de mois, puisque les rythmes diffèrent : « elle entrera dans la facture du client qui couvre ce jour, ou dans la suivante si celle-ci est déjà émise ». La page vit dans l'espace Comptabilité, donc sous `b2b_accounting:read` en plus de son droit : le superviseur lit la Comptabilité                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| P4 — backend              | ✅ bâti le 2026-11-29. `DeliveryRound.resolveAfterTheFact`, la seule exception à I8 : une tournée partie, rentrée ou non ; jamais partie, arrêt clos, ou issue qui ne dit pas vrai de la commande refusent. Quatre issues : remise (le retrait atteste, règle de la porte, sans heure l'instant du départ — B2 —, une heure déclarée jamais avant ce départ), déjà remise, rapportée (la décision « rapporter » de l'arrêt s'écrit, source `adjustment`, au besoin sans signalement : la composition propose la commande à replacer ; la garde revient au retrait), commande annulée (s'ajoute au § 13.2, qui la refusait sans sortie). Guichet `StopAdjustmentDesk` et lecture `OpenStopsReader` (critère de « Non remis », compté et paginé) dans `delivery/channels/commerce/` ; `DeclaredHandoverAttestor` sur `delivery/channels/handover/`. Routes `POST admin/accounting/adjustments/stops/:stopId` et `GET …/open-stops` ; gestes `stop_handed_over`, `stop_already_handed_over`, `stop_brought_back`, `stop_order_cancelled` (`20261129110000`) ; `stop_decision` admet la source `adjustment` sans signalement (`20261129110100`) ; même liste de motifs ; la cloche dit l'issue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| P4 — écran                | ✅ bâti le 2026-11-29. Onglet « Arrêts ouverts » : les arrêts sans sort des tournées parties, paginés, et « Constater l'arrêt ». L'écran n'offre que l'issue vraie de la commande (annulée → « Commande annulée », retirée → « Déjà retirée au comptoir », sinon « Remise » ou « Rapportée ») et la choisit d'office quand elle est seule. L'heure ne vaut que pour la remise, bornée par le départ. Dans « À constater », une livraison renvoie à cet onglet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| P10 — backend             | ✅ bâti le 2026-11-29. Table `accounting_adjustment_measure`, une ligne `measure` posée par la migration (`20261129120000`, `now()`) : le jour de mesure. Domaine pur : `measuredPeriodOf` et `curveWeeksOf` (période bornée au jour de mesure et avant aujourd'hui, « non mesurée » si elle finit avant, douze semaines du lundi au dimanche) et `tallyOf` (taux arrondi, `null` sans commande servie). `OpenStopOrdersReader` dans `delivery/channels/commerce/`, sur le critère `openStopWhere` désormais partagé avec la liste de P4. `FlowRateReader` compte en SQL (`orders` × `accounting_adjustment`, par mode × règlement, gestes et motifs en `GROUPING SETS`, semaines en `date_trunc`). `GetFlowRateQuery`, route `GET admin/accounting/adjustments/flow-rate?from=&to=` sous `:read`, contrat `FlowRateView` (période de 400 jours au plus). Une commande `no_show` est passée par le flux                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P1, P2, P9 — backend      | ✅ bâti le 2026-11-29, selon le § 28. Réglage « Le pointage retient la facture » : table `order_pointage_hold` (une ligne, posée allumée à `now()` par `20261129130000`), routes `GET/PUT admin/accounting/settings/pointage` sous `b2b_accounting`, fait `accounting_settings.pointage_hold_set`. Table `order_pointage` (en ajout seul, déclencheur, index unique partiel), agrégat `OrderPointage`, `PointOrdersCommand` (verrou `OrderRowsLock`, 500 bons, refus en entier, déjà pointé ignoré) et `RetractPointageCommand`, `@IntentKey`, faits `order_pointage.pointed` / `.retracted`. La chute : P3 et P4 retirent le pointage vivant dans leur unité (`PointageFall`), l'abonné durable `lfc.accounting.drop-pointage-on-billing-settled` sur un solde corrigé. `PointageReader.unpointedAmong` lu par l'émission (marque `notPointed` avant le plan, relue sous le verrou du groupe, avant le devis) ; bloqueur `order_not_pointed`, un par groupe. Assiette partagée `readInvoicingBase`. Vue `GET admin/accounting/adjustments/closures` et `…/closures/:closesAt/companies/:companyId`. Écarts au plan : l'index partiel n'est pas inscrit dans `schema-drift-admitted.json` (la porte ne le voit pas comme un écart et refuse une entrée non constatée) ; le réglage a sa table plutôt qu'une colonne d'`accounting_settings` (propriété des paiements, `updated_by_staff_id` obligatoire). Droit de pointer (Q5, choix par défaut) : `b2b_accounting_adjustments:write`. Migration lue : additive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| P1, P2, P9 — écran        | ✅ bâti le 2026-11-29. Comptabilité › Rattrapages, onglet « Clôtures », en premier et par défaut (`closures-tab`) : l'entité choisie (`fold-listbox`, visible dès deux entités), les clôtures de cinq semaines en arrière à neuf en avant — titrées par l'instant où leur facture part (« Dimanche 30 novembre, 23h55 »), leurs rythmes, leurs comptes et le décompte (« 9 bons à pointer avant le 30 novembre, 23h55 ») —, les passées retenues en tête et marquées « Retenue », « Reprise le … » sur une facture reprise, la phrase rouge de la date limite sous chaque facture retenue (`retainedUntil`), la troncature à douze dite, et le réglage dit en tête (mise en service, ou « éteint : rien n'est retenu »). Le client dans sa clôture s'ouvre en panneau (`closure-payer-panel`, un seul sujet, la liste reste derrière) : ses factures (mandat, engagement), ses bons, leurs écarts en mots, leur pointage vivant (quand, note ; « par vous » ou « par un membre de l'équipe » : la vue ne nomme pas l'auteur), « Pointer » en masse avec une note (un bon qui a un écart ou déjà pointé ne se coche pas ; le refus du serveur, qui nomme les bons fautifs, s'affiche tel quel), « Dépointer », et « Émettre la facture de cette clôture » sur une facture passée retenue entièrement pointée, sous `b2b_accounting:write` (sinon une phrase le dit). « Émettre » appelle `POST admin/accounting/monthly-invoices`, qui émet la clôture ENTIÈRE : l'écran ne dit que ce qu'elle a fait pour ce client. Clés d'intention par `GestureIntents`, la clé du pointage suivant le contenu du geste. Mots dans `apps/lfd-backoffice-frontend/src/app/comptabilite/pointage-wording.ts`. L'interrupteur « Le pointage retient la facture » (`pointage-hold-card`) est au pied de l'onglet, pour qui tient `b2b_accounting:write` : la Comptabilité n'a pas d'écran de Réglages, et il vit à côté de ce qu'il retient ; un changement relit les clôtures. Les autres lisent la phrase du réglage en tête. **Reste** : un « Émettre » limité à ce client demanderait un paramètre neuf de l'émission ; l'auteur d'un pointage se dit « par vous » ou « par un membre de l'équipe », faute d'un nom dans la vue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P10 — écran               | ✅ bâti le 2026-11-29. Carte du taux dans Rattrapages (`flow-rate-card`), courbe de douze semaines (`flow-rate-curve`, sur `app-chart`), détail par mode, règlement, geste et motif (`flow-rate-detail`), et une tuile sur le tableau de bord de la Comptabilité (`flow-rate-tile`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| V1 — annulation constatée | ✅ bâti le 2026-11-29 (commit 5c7941420), sans route propre (le port est éprouvé par ses specs et trois e2e ; V2 l'appelle). Autorisation `observed` posée par `OrderCancellation.cancelObserved` seul (jamais par la porte des réglages) : `ready` et `in_production` franchissent l'écriture conditionnée, l'inscription ne refuse rien, les autres refus restent (remboursement en vol, engagement : la sortie est l'avoir). Les ternaires sur l'autorisation sont devenus des `switch` exhaustifs (`stageOfAllowance` → `ready`, `bakeryAllowanceOf` → `before_packing` livraison comprise, `cancellableStatusesUnder`, le refus « inscrite »). Migration `20261129140000_l_annulation_constatee` (additive) : `orders.cancellation_observed_cause` et `cancellation_kept_order_id` (clé étrangère vers `orders`), CHECK de la paire en `IS NOT DISTINCT FROM` plus « cause NULL ⇒ gardée NULL », gardée ≠ elle-même, cause seulement sur une annulation du staff. Doublon : les deux lignes `orders` verrouillées par `OrderRowsLock` (`COLLATE "C"`) avant la commande, garde relue dessous (même payeur facturé, gardée vivante, pas de doublon croisé). Colisage : `PackingWithdrawalDesk.closeUndelivered` et `PackingSheet.closeUndelivered` (feuille fermée admise, contenants annulés, fermeture effacée) ; bac à portée de main annulé par `BinDesk.voidBin`, sinon `delivery_bin_loaded` ; feuille de l'ancien poste → `counted_sheet` ; la marchandise est **rendue à la réserve** si le jour de service est aujourd'hui ou à venir, **mise de côté** (`packed` → `missing`, `PackingStock.setAsidePacked`) s'il est passé, jugé au jour de Paris de l'horloge du geste, sous le verrou (décidé avec Hugo le 2026-11-29, remplace le § 30 S2 sur les pièces) ; `packing.sheet_withdrawn` porte `undelivered: true` et ses lignes rendues (contrat du journal élargi). Un arrêt vivant refuse, lu par `OrderLiveStopReader` (`delivery/channels/commerce/`) : au dépôt « Retirer de la tournée » / « Décharger », partie « Arrêts ouverts ». `order.cancelled` gagne `observedCause` et `notifyCustomer` (défauts `null` / `true`) : l'e-mail et l'avis au compte principal se taisent, la croissance journalise la cause (contrat élargi). `seen = { regime, totalCents, capturedCents }` par `observedCancellationOutcomeOf`, jugé avant Stripe puis sous verrou (`ObservedSeenChangedError`, deux phrases). Port `ObservedOrderClosure` (`orders/cancellation/domain/ports/`) : `preview` (sans écriture ; l'issue, plus `workshop` — `not_produced`, `produced`, `packed` avec son instant — et `goods` — `returned_to_stock` ou `set_aside` —, informatifs, hors de `seen`, lus par l'inscription au fournil et la lecture neuve `UndeliveredClosurePreviewReader` du colisage) et `close` (scellé par `runSealed`, acteur et clé d'intention fournis par l'appelant, distincts de la fiche qui constate). Ordre des verrous : [`verrous-de-l-annulation.md`](../../commandes/annulation/verrous-de-l-annulation.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| V2 — validation à deux    | ✅ bâti le 2026-11-29, selon les §§ 26, 29 et 30 (B1, S4, S5, S6). Droits `b2b_accounting_adjustments_approval` et `b2b_accounting_adjustments_self_approval` (`20261129150000`, `20261129150100`, `ADD VALUE` seuls, rien d'accordé ; graine : l'administrateur seul), la phrase `write` de `b2b_accounting_adjustments` réécrite (rattraper, pointer, proposer). Table `accounting_adjustment_proposal` (`20261129150200`) : CHECK du geste, du sort, des motifs du geste, de `executing_*` (en `executing` seulement), du sort décidé (auteur et instant), de la note d'un refus, du message d'un échec, de la trace d'une validée ; index unique partiel `accounting_adjustment_proposal_live_unique` sur `pending` et `executing`, dont la violation devient `ProposalAlreadyPendingError`. La trace gagne `proposal_id` (unique), `approved_by_staff_id`, `self_approved` (tous ensemble ; `self_approved` = validateur ≡ auteur ; une annulation constatée n'est tracée que validée), et ses CHECK de gestes et de motifs admettent `observed_cancellation` et les trois causes, même migration. Agrégat `AdjustmentProposal` (`startExecution`, `approve`, `fail`, `backToPending`, `reject`, `withdraw`), chaque écriture conditionnée sur l'état lu. **Registre des gestes** (consigne du 2026-11-29) : `AdjustmentGestureExecutor` (geste, `payloadSchema`, `seenSchema`, `reasonOf`, `preview`, `execute` qui rend un résultat plat, `interrupts`, `actViewOf`) et `AdjustmentGestureExecutors`, composé dans `accounting-adjustments.providers.ts` ; l'annulation constatée est le premier exécuteur, qui enveloppe `ObservedOrderClosure` ; un geste inconnu est une `TechnicalError` ; `payload` et `seen` relus par les schémas de l'exécuteur. Le résultat du geste est gardé sur la proposition validée (colonne `result` jsonb, `20261129150300`, présente si et seulement si validée ; vide pour l'annulation constatée), rendu par la validation et à son rejeu. Valider : unité 1 (`pending`/`executing` → `executing`, reprise comprise), le geste hors unité sous l'intention `proposal:<id>` (acteur et clé), unité 2 (trace, `approved`, `PointageFall`, fait, cloche `:read` après validation) ; « déjà validée » rendue sans erreur ; erreurs d'intention sans transition, pannes (`TechnicalError`, hors modèle, ou ce que l'exécuteur déclare : prestataire indisponible, paiement en vol) → `pending`, autres refus → `failed`. Proposer refait l'aperçu et refuse un `seen` différent ; cloche `…_approval:write` après validation. Routes `GET orders/:orderId/observed-cancellation/preview`, `POST …/proposal`, `GET proposals?status=&mine=&page=&pageSize=`, `POST proposals/:id/approval` (rend `{ adjustmentId, alreadyApproved, result }`), `…/rejection`, `…/withdrawal`, toutes les écritures sous `@IntentKey` et `runSealed`, rejeu e2e compris. Bloqueur `adjustment_pending` (un par groupe, bons et jour de la proposition, relu sans verrou sous les lignes `orders`, devis compris, jamais la facture carte), écart `proposal_pending` (vue par clôture, refus de `PointOrdersCommand`), port `PendingProposalsReader`. Taux : `status NOT IN (…) OR EXISTS (trace)` pour `servedIn` et `gesturesBetween` ; une proposition vivante met en souffrance, même rattrapée. Cinq faits `accounting_adjustment_proposal.*` et leurs phrases au back-office. Registre RGPD : quatre colonnes. **Écarts** : colonne `order_reference` en plus (la cloche et le journal nomment la commande sans relire le commerce, comme `order_pointage`) ; l'auteur ne refuse pas sa propre proposition, il la retire (§ 25, « les propositions des autres ») ; l'auteur sans son droit propre reçoit un 403 nommé ; le bloqueur ne dépend pas du réglage du pointage ; l'index partiel n'est pas inscrit dans `schema-drift-admitted.json` (même raison que P2) ; `AccountingModule` importe `OrdersModule` (pas de cycle). Ordre des verrous : [`verrous-de-l-annulation.md`](../../commandes/annulation/verrous-de-l-annulation.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| P5 — écran                | ✅ bâti le 2026-11-29, selon le § 29 (« L'écran, après V2 ») et le § 32. **« Constater l'annulation »** sur un bon du client dans sa clôture (`closure-payer-panel`), pas pointé et sans proposition qui attend, sous `b2b_accounting_adjustments:write` : dialogue empilé (`observed-cancellation-dialog`) — la cause, la commande gardée d'un doublon choisie parmi les autres bons du même payeur dans cette clôture, le motif (400 caractères, facultatif), « Prévenir le client par e-mail » décochée, et l'aperçu relu à chaque cause ou commande gardée (une réponse arrivée après un autre choix est jetée) : l'étape de l'atelier (« Pas encore produite », « Produite, pas colisée », « Colisée le … »), la marchandise (revient au stock, ou mise de côté), le règlement et l'argent (ligne d'encaissement fermée, carte en attente close, montant remboursé, bon de fidélité), ou le refus tel que le serveur le rédige ; « Une annulation ne se défait pas. » avant « Proposer », qui envoie le `seen` de l'aperçu sous une clé `GestureIntents` tirée du contenu du geste ; au succès, « Proposée : une autre personne doit la valider. ». **Onglet « À valider »**, après « Clôtures » (`proposals-to-approve-tab`) : les validations en cours d'abord (« Validation en cours », « Recharger », « Valider de nouveau pour l'achever »), puis les propositions en attente, paginées ; une carte par proposition (`proposal-card` : cause, auteur et instant, sort, lien vers la commande et vers la commande gardée, motif, silence ou non envers le client, avant et après de `seen`) ; « Valider » (confirmation en ligne, « Une annulation ne se défait pas. ») et « Refuser » (dialogue, note obligatoire de 500 caractères, `reject-proposal-dialog`) sous `b2b_accounting_adjustments_approval:write` ; une proposition de l'appelant n'a « Valider » qu'avec `…_self_approval:write`, jamais « Refuser », et l'écran le dit ; « déjà validée » se dit sans erreur, les refus du serveur s'affichent tels quels. Le compteur de l'onglet est le `badge` de `fold-tabs` (en attente + en cours), lu à l'ouverture de la page pour qui peut valider (deux lectures d'une ligne), puis tenu par l'onglet. **Onglet « Mes propositions »** (`my-proposals-tab`), un onglet plutôt qu'une bascule : l'auteur n'a souvent pas le droit de valider, il y lit toutes ses propositions, décidées comprises, et le compteur de « À valider » ne compte que ce qui attend ; le sort en une phrase (note d'un refus, message d'un échec) et « Retirer » sur une proposition en attente. L'écart `proposal_pending` et le bloqueur `adjustment_pending` avaient déjà leurs mots ; la phrase des bloqueurs élide désormais (« Parce qu'un rattrapage… »). Mots : `adjustment-proposal-wording.ts`. Le client, le motif, l'étape de l'atelier et la marchandise s'y lisent, et la phrase de garde suit le geste : ligne « P6, P7, P7b — écran ». **Non fait** : saisir la commande gardée par son numéro — l'aperçu ne prend qu'un identifiant ; un doublon dont la jumelle est dans une autre clôture se constate depuis celle-ci                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| P6 — backend              | ✅ bâti le 2026-11-29 côté serveur, selon le § 33 révisé par le § 34 ; l'écran : ligne « P6, P7, P7b — écran ». **Dans `lafoliecoffee/delivery-notes/`** : agrégat `DeliveredCorrection` et table `delivery_note_correction` (`20261129160000` : `departing` jsonb, `reason_code`, `reason`, `recorded_by_staff_id`, `recorded_at`, `proposal_id` unique, `replaces_id` clé étrangère unique en NO ACTION, `replaced_at` ; index unique partiel `delivery_note_correction_live_unique` ; l'UPDATE de l'ancienne avant l'INSERT ; pas de colonne d'ajustements : la commande se relit par `FROZEN_ADJUSTMENT_SELECT`, derrière le port `OrderFrozenAdjustmentsReader` que les commandes publient) ; guichet `DeliveredCorrectionDesk` (`preview`, `close` scellé par `runSealed` sous l'intention de l'appelant), son juge `DeliveredCorrectionJudge` et ses écritures `DeliveredCorrectionWriting` (une unité : verrou `orders`, rejugement, `seen`, correction, bon v+1 et ses parts, solde, fait) ; fonctions pures `deliveredQuantitiesOf` (chaque article de la commande une fois et une seule, jamais au-delà) et `deliveredCorrectionOutcomeOf` (`seen` = les deux totaux du bon) ; entrée unique `DepartureSources.of` des trois écrivains du bon (`DepartureSourcesConflictError`, technique, sur une commande qui porte décision et correction). `DeliveryNote.correctAfterHandover` et la cause `corrected_after_handover` (CHECK élargi par `20261129160100`, `DELIVERY_NOTE_VERSION_CAUSES` et `deliveryNoteVersionCauseSchema`). `OrderBillingCloser.correctLocked` (pose ou corrige, lève sur une commande engagée ; JSDoc : trois écrivains). B1 : `SETTLES_ON_NOTES_SELECT` et `settlesOnNotesOf`, lus par le solde et par la facture. B2 : `DeliveryNoteDiscountWriter.replaceForNote`, appelé avant que le bon ne fige sa version. B3 : `termsRefusalOf` exporté. Refus, chacun avec sa phrase : pas remise, reliquat, bon remis absent, `received_on` incohérent, régime autre que `account`, décision de départ, bon de fidélité, termes trop anciens, devis de période en attente (nommé), engagée, tout à zéro, rien ne change ; la saisie fautive est un 400. Fait `order.delivered_corrected` (journal, contrat, phrase au back-office). Couverture des purges (`reset-coverage.ts`, `purge-coverage.ts`, `commerce.purge.ts`, `order-restricted-children.seed.ts`), registre RGPD (`recorded_by_staff_id`). **Dans la validation à deux** : `DeliveredCorrectionExecutor` au registre (`GestureExecution` porte désormais `proposalId`), `20261129160200` (CHECK des gestes et des motifs de la proposition et de la trace, `accounting_adjustment_delivered_correction_validated`), routes `POST admin/accounting/adjustments/orders/:orderId/delivered-correction/preview` (lecture, `:read`, `@Idempotent`) et `…/proposal` (`@IntentKey`), contrats `packages/contracts/src/accounting-delivered-correction.ts`, phrases du journal, scénario de rejeu. **Écarts** : les motifs `shortfall_not_declared` (« Manque non déclaré au départ ») et `other` sont un choix pris faute de liste au plan ; `proposal_id` (§ 33) est gardé, d'où le champ `proposalId` du guichet ; l'acte d'un livré corrigé ne fige que des références d'article, et la carte de « À valider » les écrit telles quelles ; la fiche du staff dit « à réimprimer » d'un bon imprimé puis corrigé : la règle partagée (`reprintNeededOf`) n'a pas été touchée, c'est à trancher (§ 34, mineurs). Les trois points non vérifiés du § 34 sont ouverts au § 34. Migrations à relire par `lecteur-de-migrations`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| P7 — backend              | ✅ bâti le 2026-11-29 côté serveur, selon le § 35 révisé par le § 36 (arbitrages de Hugo compris) ; l'écran : ligne « P6, P7, P7b — écran ». **Dans `lafoliecoffee/orders/`** : provenance `after_the_fact` (`20261129170000`, `ADD VALUE` seul), hors du type d'entrée de `Order.draft` ; fabrique `Order.supplement(input, origin)` (identité recopiée de l'origine, port offert, règlement différé, engagement budgétaire de l'origine, total strictement positif) ; `ensureSupplyFits` et `supplyMarkOf` en `switch` exhaustifs, et les lecteurs de `supply` sur deux prédicats nommés en `switch` (`takenFromShelf`, `goesThroughWorkshop`) ; l'avis d'heure limite ne reçoit que la marque d'une passation. Migration `20261129170100` : `orders_shelf_is_dated_pickup` réécrit en `supply <> 'shelf' OR …`, `orders_after_the_fact_shape`, table `order_supplement` (`kind` admet `supplement` et `substitution`, `proposal_id` unique, motif `surplus_not_declared` ou `other`), déclencheur différé `order_supplement_link_required` (un complément a son lien au COMMIT, un lien ne vise qu'un complément), lien écrit une fois. Sous-contexte `orders/supplement/` : guichet `DeliveredSupplementDesk` (`preview`, `close` scellé par `runSealed` sous l'intention de l'appelant, rend `{ supplementOrderId, supplementOrderNumber }`), juge `DeliveredSupplementJudge` (`examine`, `price`, `compose`), port `SupplementPricer` et son adaptateur `SupplementPricing`, écritures `DeliveredSupplementWriting` (`place`, `markFulfilled` à l'instant et au jour de réception de l'origine, bon né remis puis solde par `SupplementDeliveryNote.handOverBorn` strict, lien, fait), fonctions pures `supplementOutcomeOf` (`seen` : deux totaux et prix unitaires), `tierQuantitiesOf`, `supplementReplayOf`, `vatRateChangeOf`. Le geste tarife hors verrou et compare `seen`, puis, sous le verrou de la ligne `orders` de l'origine, relit l'origine, compare la base du chiffrage et `seen` de nouveau. Fait `order.supplement_recorded` (sujet : le complément ; son montant pour le journal de la croissance) ; ni `commerce.order_placed`, ni `order.fulfilled`. **Le prix** : `OrderLinePricing.resolveAsPlacedOn`, seule entrée datée (`at` retiré de `resolve` et `explain`), à `orders.created_at` de l'origine, au palier de la quantité totale (`LinePricingInput.tierQuantity` : bon remis de l'origine plus complément) ; variante datée `PricingContext.loadAsPlacedOn` (route de l'origine au seuil 0, barème, mode de TVA du port et clientèle figés, tarif convenu du payeur) ; remises de panier en pourcentage de l'origine rejouées comme le reliquat, aucune promotion jugée à neuf ; étiquette `adjustment` de la sonde. **Les bons de livraison répondent** (`appBootstrap/delivery-note-planning.module.ts`) : `OriginNotesReader`, `OrderEngagementReader` (la règle même du solde, sans copie), `SupplementDeliveryNote`. **Pas de terrain** : `expectedOnWhere` exclut `after_the_fact` (file du comptoir, feuille de route, livraisons du jour et « à répartir » que « Proposer » compose) ; `servedIn` du taux aussi. Refus, chacun avec sa phrase : complément d'un complément, pas remise, reliquat, sans bon remis, régime autre que `account`, sans payeur figé, sans CGV figées, solde pas posé ou pas daté de la réception, devis de période en attente (nommé), engagée (« l'avoir de l'équipe n'existe pas encore : voyez avec la comptabilité »), prix public, tarif inconnu à la date, taux de TVA changé, total nul ; `seen` changé (« le prix ou la commande d'origine ont changé »). **Dans la validation à deux** : `DeliveredSupplementExecutor` au registre, `20261129170200` (gestes et motifs de la proposition et de la trace, `accounting_adjustment_supplement_validated`), routes `POST admin/accounting/adjustments/orders/:orderId/supplement/preview` (`:read`, `@Idempotent`) et `…/proposal` (`@IntentKey`), contrats du complément dans `@lfd/contracts`, phrases du journal et carte de « À valider », scénario de rejeu. Couverture des purges et registre RGPD (`recorded_by_staff_id`). **Écarts** : motifs `surplus_not_declared` et `other` pris faute de liste ; la colonne `kind` d'`order_discounts` (§ 36, B2) est laissée à P7b, seul à écrire une remise de plafond, comme les colonnes propres au remplacement dans `order_supplement` ; un article absent de l'origine ne reçoit aucune remise de panier rejouée (règle du rejeu du reliquat). Migrations à relire par `lecteur-de-migrations` |
| P7b — backend             | ✅ bâti le 2026-11-29 côté serveur, selon le § 35 (partie 7) révisé par le § 36 ; l'écran : ligne « P6, P7, P7b — écran ». **Une intention, une unité** : le guichet `SubstitutionDesk` (dans `lafoliecoffee/delivery-notes/`, `preview` et `close` scellé une fois par `runSealed` sous l'intention de l'appelant, rend le complément créé) tarife le remplaçant hors verrou, puis, sous le verrou de la ligne `orders`, relit la commande, rejuge la correction et le complément, compare `seen` avant toute écriture, et écrit les moitiés de P6 et de P7 sans refaire leurs règles : `DeliveredCorrectionJudge.examine` / `judgeOn` et `DeliveredCorrectionWriting.record` / `apply` (extraits de `judge` et `write`, inchangés pour P6), et le port `DeliveredSupplementPlacing` que les commandes publient (`quote` hors verrou, `prepareLocked`, `placeLocked` ; `DeliveredSupplementPlacingService` sur le juge et l'écriture de P7, inchangés pour P7). Juge `SubstitutionJudge` ; fonctions pures `substitutionDepartingOf` (le livré = le bon remis moins l'article remplacé) et `substitutionOutcomeOf` (`seen` : les deux totaux de la correction, ceux du complément et ses prix unitaires, le plafond). **Le plafond** : `ceilingNetHtOf` traduit la baisse TTC du bon (`billableBeforeCents − billableAfterCents`) en HT par `ttcCentsOf`, au taux de l'article remplacé ; verdict `BasketVerdicts.ceiling` de `priceBasket`, appliqué en dernière étape après le rejeu (`cappedDiscountOf`) ; l'agrégat rejoue la chaîne (`lineHtCeilingStepsOf`) et fige l'étape sous `DraftOrderInput.ceilingDiscount`, sans promotion, libellé « Ramené au prix de l'article remplacé » ; `line_ht` seulement (`CeilingOutsideLineHtError`). Migration `20261129180000` : `order_discounts.kind` (`promotion` par défaut, `ceiling`), `order_discounts_kind_known`, `order_discounts_ceiling_without_promotion` ; la facture donne au plafond sa clé `substitution_ceiling` et son libellé. Migration `20261129180100` : `order_supplement` gagne `replaced_sku`, `replaced_quantity`, `replaced_sale_unit`, `correction_id` (clé étrangère unique RESTRICT vers `delivery_note_correction`), tous ensemble pour `substitution` (`order_supplement_substitution_shape`) ; le motif `substitution_not_declared` entre aux CHECK du lien et de la correction. Migration `20261129180200` : gestes et motifs de la proposition et de la trace, `accounting_adjustment_substitution_validated`. **Les bons le disent** : `UndeliveredLine.replacedBy` (« 2 × Croissant — remplacée par 2 × Pain au chocolat (BL …) ») sur le bon d'origine v+1, `RenderedClientNote.replacing` (« En remplacement de … ») sur le bon du complément, lus par `OrderSubstitutionsReader` que les commandes publient, et figés dans la version (schéma de `delivery_note_version.rendered` étendu). Refus, chacun avec sa phrase : ceux de P6 et de P7, puis l'article remplacé absent du bon ou en quantité moindre, le remplaçant égal à l'article remplacé, un autre taux de TVA, une baisse nulle ; `seen` changé. Faits : `order.delivered_corrected` (motif du remplacement) et `order.supplement_recorded` (`kind = substitution`, `replaced`, `correctionId`, `ceilingCents`). **Dans la validation à deux** : `SubstitutionExecutor` au registre, motif `SubstitutionReason`, routes `POST admin/accounting/adjustments/orders/:orderId/substitution/preview` (`:read`, `@Idempotent`) et `…/proposal` (`@IntentKey`), contrats du remplacement dans `@lfd/contracts`, phrases du journal et carte de « À valider », scénario de rejeu. Couverture des purges (la correction est tenue par le lien). L'ordre des verrous de P7 et de P7b est écrit dans `verrous-de-l-annulation.md`. **Écarts** : le bon d'origine et son solde s'écrivent APRÈS le complément (le § 35 les mettait avant) — sa version figée doit nommer le bon du complément ; l'ordre reste sans cycle ; le port `DeliveredSupplementPlacing` a trois méthodes (`quote`, `prepareLocked`, `placeLocked`) au lieu de deux, pour comparer `seen` avant toute écriture ; un seul remplaçant par geste ; motifs `substitution_not_declared` et `other` pris faute de liste. Migrations à relire par `lecteur-de-migrations`                                                                                                                                                                                                                                                                                                |
| P6, P7, P7b — écran       | ✅ bâti le 2026-11-29, selon les §§ 33 et 35 (« Dans la validation à deux ») et le § 36. **Dans le client dans sa clôture** (`closure-payer-panel`), les gestes d'un bon vivent dans un sous-composant (`order-adjustment-gestures`) : « Constater l'annulation » comme avant et, sur un bon remis (sa date de réception est posée), pas pointé, sans proposition qui attend, sous `b2b_accounting_adjustments:write`, trois gestes, chacun dans son dialogue empilé. **« Corriger le livré »** (`delivered-correction-dialog`) : chaque article de la commande, pré-rempli à sa quantité sur le bon remis et borné à la quantité commandée, le motif et sa précision, puis l'aperçu — le bon remis et le bon corrigé ligne à ligne, le facturable TTC avant et après. **« Un article en plus »** (`delivered-supplement-dialog`) : l'article par sa référence (le contrat ne prend qu'un SKU ; l'aperçu le nomme), son unité, sa quantité, le motif, puis l'aperçu — « Au prix du <jour de la passation de l'origine> », le jour de l'origine, « Sans frais de port », les lignes, les remises du client rejouées, les deux totaux (`supplement-preview`, partagé avec le remplacement). **« Un article remplacé »** (`substitution-dialog`) : l'article remplacé parmi les lignes parties du bon remis et sa quantité, le remplaçant par sa référence, son unité et sa quantité, le motif, puis l'aperçu — le bon remis ligne à ligne et sa baisse, le complément, la remise de plafond s'il y en a une, ce que le client paie avant et après. L'aperçu se lit à la demande (« Lire l'aperçu ») et se range sous la saisie qui l'a demandé (`KeyedPreview`) : une saisie changée le cache, une réponse arrivée après est jetée ; un refus, rendu (`kind: refused`) ou en 400, s'affiche tel que le serveur le rédige. Avant « Proposer », la phrase de garde du geste ; « Proposer » envoie le `seen` affiché sous une clé `GestureIntents` tirée du contenu du geste. Les articles de la commande et son bon remis se lisent aux routes de la fiche commande (`GET admin/orders/:id` et `…/delivery-notes`, sous `b2b_orders:read`, `HandedOverNoteService`) : les routes des rattrapages ne servent pas les lignes d'une commande. **« À valider » et « Mes propositions »** : la carte (`proposal-card`) dit le client (`payerName`), le motif d'un geste du livré (`reasonLabel` ; une annulation reste titrée par sa cause) et sa précision, l'étape de l'atelier et la marchandise figées d'une annulation (sans date : `packedAt` n'est pas figé), l'acte article par article (ce qui est vraiment parti, les articles en plus, l'article remplacé et son remplaçant, la remise de plafond), et, validée, la commande de complément créée. La phrase de garde, la confirmation de « Valider », l'annonce d'une validation et le sort (« Validée : … », « rien n'a été … ») suivent le geste, par un `Record<AdjustmentProposalGesture, …>` exhaustif (`PROPOSAL_GESTURE_WORDS`, `adjustment-proposal-wording.ts`). **Non fait** : l'acte ne fige que des références d'article, la carte écrit donc les SKU, pas les noms ; un article en plus ou un remplaçant se saisit par sa référence, sans liste du catalogue ; un complément ne porte qu'un article à l'écran, quand le contrat en admet plusieurs ; il faut `b2b_orders:read` en plus pour « Corriger le livré » et « Un article remplacé »                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| P8                        | ⏸️ **mis de côté par Hugo le 2026-11-29**, après deux contradictions (voie A étroite ou B complète, § 17 du plan) : [`plan-avoir-de-l-equipe.md`](plan-avoir-de-l-equipe.md). Son propre plan (numérotation, Factur-X 381, plafonds par taux, e-mail, « Mes factures »), puis `vitruve`, puis le bâti. C'est la sortie de tous les refus « déjà facturée »                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Reporté, et dit** :

- la borne « pas avant `ready_at` » (§ 18, mineurs) : le sujet du retrait ne
  porte pas l'instant de « prête » ;
- le nom de l'auteur dans la frise du dossier : le dossier ne résout aucun nom
  de staff aujourd'hui ;
- le texte libre du motif est borné à 400 caractères, pour que « libellé —
  texte » tienne dans les 500 du retrait ;
- P4 : un arrêt constaté n'écrit aucun fait au journal de la tournée. Les
  faits existants (`stop_handed_over`, `stop_brought_back`) se présenteraient
  comme un geste fait à l'heure, avec une photo qui n'existe pas ; un fait
  neuf demande son contrat et sa phrase au back-office. La trace
  `accounting_adjustment` et la marque du retrait disent le geste.

**Au déploiement** : accorder `b2b_accounting_adjustments` à l'écran des
rôles (`:write` à qui rattrape, `:read` au superviseur). Sans ce droit, la
page reste invisible, sans erreur.

## 23. P10, précisé — le taux de commandes sans rattrapage (2026-11-29)

Conçu sur le § 20, et vérifié contre ce que P3 et P4 ont bâti. Demandé par
Hugo : « enchaîne avec P10 ».

### La règle, exactement

Pour une période `[from, to[` de jours de Paris :

- **Servies** (le dénominateur) : les commandes dont le **jour demandé**
  (`orders.requested_delivery_date`) tombe dans la période et **avant
  aujourd'hui**, ni brouillon, ni annulées. Toutes les clientèles et tous
  les règlements. Une commande du jour n'entre qu'au lendemain : elle a
  encore le temps de passer par le flux. Quand l'annulation constatée (R5)
  existera, une commande close par elle restera au dénominateur.
- **Rattrapées** : celles qui ont **au moins une ligne** dans
  `accounting_adjustment`, quelle que soit sa date d'enregistrement.
- **En souffrance** : celles qui ne sont pas rattrapées, et qui :
  - ne sont **pas remises** (`handed_over_at` nul) ;
  - **ou** ont un **arrêt ouvert** sur une tournée partie. La livraison
    répond par une lecture nommée qu'elle publie (§ 23, « Où »), jamais par
    une jointure.
- **Passées par le flux** = servies − rattrapées − en souffrance.
- **Une commande `no_show`** (« le client n'est pas venu », déclarée au
  comptoir) est passée par le flux : le geste normal l'a close. Elle reste au
  dénominateur et n'est jamais en souffrance, arrêt ouvert compris (décidé
  le 2026-11-29).
- **Le taux** = passées / servies, arrondi à l'unité pour l'affichage, avec
  les trois comptes à côté. Un taux sans ses comptes ne se lit pas.

Une commande compte **une fois** au taux, même avec trois gestes. Les gestes
se comptent **tous** dans le détail.

### Depuis quand on mesure

Le taux n'a de sens qu'à partir du jour où les rattrapages ont été tracés.
**Une ligne posée par une migration** donne ce jour :
`accounting_adjustment_measure(measured_from timestamptz)`, une seule ligne,
écrite par `INSERT … VALUES (now())` dans la migration de P10. En production,
c'est donc l'instant du déploiement, et en dev celui de la migration. Pas de
constante écrite dans le code : elle serait fausse sur l'un des deux.

Une période qui commence avant ce jour est bornée à ce jour et le dit : « mesuré
depuis le 30 novembre ». Une période qui finit avant rend « non mesuré », et
jamais 100 %.

### Le détail

- **Par geste** : `handover_recorded`, `stop_handed_over`,
  `stop_already_handed_over`, `stop_brought_back`, `stop_order_cancelled`. Le
  nombre de gestes, et le nombre de commandes touchées.
- **Par motif** (`reason_code`) : c'est lui qui dit quoi réparer dans
  l'exploitation.
- **Par mode** : retrait ou livraison (`fulfillment_method`), et au compte,
  carte ou en boutique. Pour chacun : servies, passées, taux.
- **La courbe** : le taux semaine par semaine, sur les douze dernières
  semaines (lundi au dimanche, Paris), bornée au jour de mesure.

### Où

- **Lecture** : `GetFlowRateQuery { from, to }` et son handler, dans
  `lafoliecoffee/accounting/adjustments/`, avec un port de lecture
  `FlowRateReader` dont l'adaptateur Prisma **compte en SQL** : `count` et
  `groupBy` sur `orders` et `accounting_adjustment`, même bloc et même
  schéma. Jamais en chargeant les commandes.
- **Les arrêts ouverts** : une lecture nommée de plus, publiée par la
  livraison dans `delivery/channels/commerce/` à côté de `OpenStopsReader` :
  `OpenStopOrdersReader.orderIdsServedBetween(from, to)`, qui rend les
  identifiants de commande des arrêts ouverts dont le jour de tournée tombe
  dans la période. C'est **le même critère** que la liste de P4, écrit une
  seule fois dans l'adaptateur.
- **La fenêtre des arrêts ouverts** est demandée une seule fois, sur la
  fenêtre qui couvre la période et la courbe : une commande servie dans la
  période dont l'arrêt ouvert tombe sur un autre jour de cette fenêtre compte
  en souffrance (validé le 2026-11-29).
- **Route** : `GET admin/accounting/adjustments/flow-rate?from=&to=` sous
  `b2b_accounting_adjustments:read`. Le contrat `FlowRateView` (taux, trois
  comptes, `measuredFrom`, `measured: boolean`, détail, courbe).
- **Écran** :
  - en tête de Comptabilité › Rattrapages, au-dessus des onglets : le taux
    du mois en cours, ses trois comptes, un sélecteur de période (ce mois,
    le mois dernier, douze semaines) et la courbe ;
  - le détail sous un dépliant ;
  - une tuile sur le tableau de bord de la Comptabilité, visible avec le
    droit de lecture, qui renvoie à la page.

### Tests

- **Domaine** : le calcul pur (taux, arrondi, période bornée au jour de
  mesure, non mesuré, semaines de Paris).
- **Application** : les lecteurs mockés, et l'union des souffrances sans
  double compte (une commande non remise **et** à l'arrêt ouvert compte une
  fois).
- **E2e** :
  - quatre commandes servies hier, une rattrapée, une non remise, une à
    l'arrêt ouvert remise au comptoir, une passée par le flux : 25 %, et les
    comptes 4 / 1 / 2 ;
  - une commande annulée est hors du dénominateur ;
  - une commande d'aujourd'hui est hors du dénominateur ;
  - une période avant la mesure rend « non mesuré » ;
  - les droits (403).

## 24. « Finis tout » : les choix pris par défaut (Hugo, 2026-11-29)

Hugo a répondu « Oui, finis tout » à la proposition de finir le plan sans le
solliciter, avec les choix ci-dessous. Ils l'emportent sur les questions des
§§ 9 et 15 qu'ils tranchent. Chacun est réversible avant le premier
déploiement. Les questions au cabinet restent ouvertes : l'option prise est
la plus prudente, et elle est **provisoire**.

| Question                           | Choix                                                                                                                                           |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 bis — ce que retient le blocage | le **payeur entier**, comme les bloqueurs d'aujourd'hui                                                                                         |
| Q2 — client absent                 | **non facturé** (provisoire : facturer sans remise attend l'avis du cabinet)                                                                    |
| Q6 — écrire au client              | **aucun e-mail par défaut** ; le geste propose d'écrire, et l'équipe choisit                                                                    |
| Q7 — le complément d'article       | une **commande à part**, liée à l'origine, sur la même facture, **sans frais de port** (la livraison a déjà eu lieu), au prix du jour du payeur |
| Q9 — le prix du remplaçant         | **au plus le prix de l'article remplacé** : un remplacement ne coûte jamais plus cher au client                                                 |
| Validation à deux                  | **oui** pour les gestes qui changent un montant (P5, P6, P7, P7b, P8) ; l'auteur ne valide pas son propre geste                                 |
| Le taux, et `no_show`              | une commande « client pas venu » est **passée par le flux** : le comptoir l'a déclarée par le geste normal                                      |

**Limites tenues** : rien n'est poussé, rien n'entre dans `main`. Les lots
d'argent (validation à deux, P6, P7, P8) passent par `vitruve` avant d'être
bâtis.

## 25. La validation à deux — conception (2026-11-29, à contredire)

Décidée par le « finis tout » de Hugo (§ 24). C'est la pratique des grands
logiciels de gestion (_maker-checker_) : sur tout ce qui change un montant,
**une personne propose, une autre valide**, et l'effet n'a lieu qu'à la
validation.

### En simple

```mermaid
flowchart LR
  A["L'équipe propose<br/>un rattrapage d'argent"] --> P["Proposition en attente<br/>la facture du client est retenue"]
  P -->|"un autre valide"| E["Le geste s'exécute<br/>chez son propriétaire"]
  P -->|"un autre refuse, avec un mot"| R["Refusée<br/>rien ne change"]
  P -->|"l'auteur retire"| W["Retirée"]
  E -->|"le propriétaire refuse"| F["Échouée<br/>la commande a changé entre-temps"]
```

- **Ce qui passe par la validation** : l'annulation constatée (R5, P5), le
  livré corrigé (R3, P6), le complément (R4, P7), le remplacement (R7, P7b)
  et l'avoir (R6, P8).
- **Ce qui n'y passe pas** : le retrait enregistré (R1, P3) et l'arrêt
  constaté (R2, P4). Ce sont des faits physiques, sans montant saisi, qui ont
  déjà la cloche.
- **L'auteur ne valide jamais son propre geste.**
- **Tant qu'une proposition attend, la facture du client est retenue** (§ 16).
  Une proposition en attente est un écart « à pointer ».

### Le droit

Une ressource neuve, `b2b_accounting_adjustments_approval`, sur la forme de
`b2b_deferred_payment_block` (`packages/contracts/src/staff-resource-scopes.ts`,
où les droits n'ont que deux niveaux, lire et écrire). **`:write`** valide ou
refuse les propositions des autres. **`:read`** n'ouvre rien de plus : la
liste se lit avec `b2b_accounting_adjustments:read`. Rien n'est accordé par
migration.

Une équipe d'une seule personne ne peut pas valider. **Un réglage** « Valider
ses propres rattrapages » existe pour ce cas : il est éteint par défaut, son
changement est journalisé, et une proposition auto-validée le dit dans sa
trace (« validée par son auteur, réglage actif »). C'est la seule entorse, et
elle est visible.

### Le modèle

Un agrégat **`AdjustmentProposal`**, dans `lafoliecoffee/accounting/adjustments/`,
table `accounting_adjustment_proposal` :

- `order_id`, `gesture` (les gestes d'argent seulement), `payload` (jsonb),
  validé par un schéma Zod **par geste**, à l'écriture et à la relecture ;
- `seen` (jsonb) : **ce que l'auteur a vu** — les montants avant et après,
  calculés par le propriétaire au moment de proposer, comme le total vu de
  la passation (R14) ;
- `reason_code`, `reason`, `proposed_by`, `proposed_at`, la clé d'intention ;
- `status` : `pending`, `approved`, `rejected`, `withdrawn`, `failed` ;
- `decided_by`, `decided_at`, `decision_note` (obligatoire pour un refus),
  `failure_message` ;
- `adjustment_id` : la ligne de trace écrite à l'exécution.

Ses transitions sont des méthodes de l'agrégat, qui refusent une transition
illégale. On ne valide ni ne refuse une proposition close. On ne valide pas
la sienne, sauf avec le réglage. Seul l'auteur retire.

**Une seule proposition en attente par commande** : index unique partiel sur
`order_id` où `status = 'pending'`. Deux propositions contradictoires sur une
même commande ne peuvent pas coexister.

### Le chemin

1. **Proposer.** Le handler du geste ne l'exécute pas. Il demande au
   propriétaire un **aperçu sans écrire**, avec la même règle que le geste,
   comme l'aperçu du départ incomplet au comptoir (`refusalOf`). Puis il
   écrit la proposition avec `seen`, et sonne à qui tient
   `b2b_accounting_adjustments_approval:write`. Un aperçu refusé ne propose
   rien et dit le refus tout de suite.
2. **Valider.** Dans une seule unité de travail :
   - verrouiller la proposition ;
   - appeler le guichet du propriétaire, qui **rejuge** ;
   - comparer le résultat à `seen` ;
   - écrire la trace `accounting_adjustment`, avec l'identifiant de la
     proposition ;
   - marquer la proposition `approved`.

   Si le propriétaire refuse, ou si le résultat diffère de `seen`,
   l'unité est annulée. Une seconde unité marque la proposition `failed`,
   avec le message du propriétaire, ou « la commande a changé depuis la
   proposition : proposez de nouveau ». La cloche prévient l'auteur.

3. **Refuser** : un mot obligatoire. La cloche prévient l'auteur.

### Ce que ça change ailleurs

- **Pointage (P2) et blocage (P9)** : une proposition en attente est un écart
  qui empêche de pointer. Le bloqueur la nomme : « en attente de validation
  depuis le … ».
- **Le taux (P10)** : une commande à proposition en attente compte **en
  souffrance**. Elle ne devient « rattrapée » qu'à l'exécution, quand la trace
  est écrite. Refusée ou retirée, la proposition ne compte pas.
- **Écran** : un onglet « À valider » dans Rattrapages. Il montre l'avant et
  l'après de `seen`, le motif et l'auteur, avec « Valider » et « Refuser ».
  À côté, « Mes propositions » et leur sort.

### Tests

- **Domaine** : chaque transition, l'auteur qui valide refusé, le réglage,
  l'unicité.
- **Application** : l'aperçu refusé, la validation qui échoue chez le
  propriétaire, `seen` différent, les cloches.
- **E2e** : avec un geste d'argent réel. P5 est le premier : ce lot se bâtit
  **avec** P5, puisqu'il n'a aucun geste à valider avant lui.

## 26. Contredit (`vitruve`, 2026-11-29) — l'emporte sur le § 25, et le § 25 sur le § 19

Le bloquant a été rouvert à la main le 2026-11-29 : `OrderCancellation.cancel`
ferme l'intention Stripe **hors transaction**, puis ouvre sa propre unité
(`order-cancellation.service.ts:163` puis `recordOnce`). Le § 25 voulait
l'appeler dans l'unité de la validation : Stripe serait parti sous verrou, et
un `seen` différent aurait annulé la base après que Stripe avait agi.

### Le chemin de la validation, révisé

La validation **ne s'exécute plus dans une seule unité**. Elle appelle le geste
du propriétaire comme une commande ordinaire, qui garde ses transactions, son
ordre Stripe et ses faits :

```mermaid
sequenceDiagram
    participant V as Validateur
    participant A as Rattrapages
    participant O as Propriétaire
    V->>A: Valider
    A->>A: unité 1 — pending → executing (verrou, auteur ≠ validateur)
    A->>O: le geste, avec la clé « proposition », et seen
    O->>O: rejuge, compare à seen AVANT d'écrire, agit (Stripe hors transaction)
    O-->>A: le résultat
    A->>A: unité 2 — trace écrite, executing → approved
```

- **La clé d'intention du geste chez le propriétaire est dérivée de la
  proposition**, pas d'un clic. Un nouvel essai après une coupure entre le
  geste et l'unité 2 rejoue donc le geste sans rien refaire (`OncePerIntent`
  rend le résultat scellé), puis écrit l'unité 2. Une proposition restée
  `executing` se reprend en cliquant de nouveau sur « Valider ».
- **`seen` est jugé chez le propriétaire, dans son unité, avant toute
  écriture**, comme le total vu de la passation (`ensureTotalSeen`, R14 de
  [`modifier-une-commande.md`](../../commandes/modification/modifier-une-commande.md)).
  L'aperçu de la proposition et l'exécution **calculent par la même fonction
  pure**. C'est une exigence posée à chaque lot (P5 à P8), qui dit ce que
  contiennent son aperçu et son `seen`. Deux chemins de calcul donneraient
  des échecs sans changement réel.
- **Un refus du propriétaire** (`DomainError`, `BusinessError`, ou `seen`
  différent) fait `executing → failed`, avec son message. **Une panne**
  (`TechnicalError`, délai, prestataire indisponible) fait `executing →
pending` : la proposition reste à valider, la facture reste retenue, et
  l'écran dit « réessayez ». Toutes les transitions sont conditionnées en base
  sur l'état de départ : un validateur concurrent ne réécrit jamais `approved`.

### Le réglage « valider ses propres rattrapages » est retiré

Un réglage global, basculé par qui tient la Comptabilité, aurait laissé
l'auteur l'allumer, valider, puis l'éteindre. **Il devient un droit**, réglé
à l'écran des rôles comme tous les droits (CLAUDE.md, § 3) :
`b2b_accounting_adjustments_self_approval:write`, que l'admin accorde à une
personne. Une proposition validée par son auteur porte la marque dans **la
trace**, en ajout seul. Pour une équipe d'une personne, c'est à Hugo de
s'accorder ce droit : c'est dit dans le point final.

### La trace dit qui a validé

Une migration additive sur `accounting_adjustment` : `proposal_id`,
`approved_by` et `self_approved`, nullables pour les gestes immédiats (R1,
R2), avec un CHECK qui les veut tous ensemble. `staff_user_id` reste
**l'auteur**, avec **sa** clé d'intention. La clé de la cloche suit la trace.

### Ce qui change ailleurs

- **La cloche de l'auteur** : elle n'existe pas (`StaffNotice` ne s'adresse
  qu'à un droit). En v1, l'auteur lit le sort de ses propositions dans « Mes
  propositions ». Une cloche nominative est un chantier du bloc `staff`, hors
  de ce plan.
- **La facture retenue** : la validation à deux se bâtit **après P9**, et le
  bloqueur `adjustment_pending` lit les propositions en attente par une
  lecture simple, **sans verrou** (sinon `orders` → proposition, l'inverse de
  la validation).
- **Le taux** :
  - une commande close par R5 **reste au dénominateur** (l'`EXISTS` sur la
    trace la garde) ;
  - une proposition en attente rend la commande « en souffrance », **même déjà
    rattrapée** par R1 ou R2.

  Les deux règles sont tenues dans le lot P5.

- **L'ordre des verrous** : proposition, puis l'ordre propre au propriétaire
  (tournée, `orders`, journée, …). Il s'écrit dans
  [`verrous-de-l-annulation.md`](../../commandes/annulation/verrous-de-l-annulation.md)
  avec P5.
- **Mineurs repris** :
  - l'index partiel est inscrit dans `schema-drift-admitted.json` ;
  - la violation d'unicité devient une `BusinessError` nommée (« une
    proposition attend déjà sur cette commande ») ;
  - chaque geste a **sa** liste de motifs ;
  - toutes les routes portent `@IntentKey()` ;
  - un fait au journal par transition (`proposed`, `approved`, `rejected`,
    `withdrawn`, `failed`) ;
  - l'avoir retient la **prochaine** facture du payeur ;
  - le prix de R4 est le prix du payeur **au jour de la livraison
    d'origine** (§ 24 précisé).

### L'ordre des lots, révisé

P1 et P2, puis P9, puis la validation à deux **bâtie avec P5**. Ensuite P6,
P7 et P7b, et P8 en dernier, avec son propre plan.

## 27. P1, P2 et P9, précisés — la vue par clôture, le pointage, le blocage (2026-11-29)

Un lot unique : la page n'a de sens qu'avec le pointage, et le pointage qu'avec
le blocage. Ce lot l'emporte sur les §§ 1, 6, 7 et 17 là où il est plus précis.

### Ce qui se réutilise (ouvert le 2026-11-29)

- **Les clôtures** : `upcomingClosures` et `isEntityClosure`
  (`accounting/domain/services/entity-closures.ts`), sur la timeline de
  l'entité. Ce sont les clôtures que l'émission tente.
- **La facture d'un client pour une clôture** : le dossier de facturation
  (`GetInvoiceDossierQuery`, `?periodClosesAt=`), qui suit le mode du payeur
  et rend ses bons, ses écarts au centime et ses bloqueurs d'émission. Le
  pointage ne recalcule rien : il lit le dossier.
- **Les bloqueurs** : `InvoiceOrderFacts` (`invoice-issuance-blockers.ts:166`)
  porte ce que l'émission sait d'un bon, et `orderSettlementBlockers` est la
  forme d'un bloqueur par bon.

### P1 — la liste des clôtures, et le client dans sa clôture

- `GET admin/accounting/adjustments/closures?entityId=&from=&to=` (sous
  `b2b_accounting_adjustments:read`). Pour chaque clôture de la fenêtre, au
  plus douze :
  - l'instant d'émission (la veille, 23h55) et les rythmes qui y clôturent ;
  - par payeur : le nombre de bons que la facture prendrait, combien restent
    à pointer, et le verdict « partira » ou « sera retenue », avec les codes
    des bloqueurs.

  **Une lecture qui compte**, par payeur et par clôture, sur l'assiette de
  l'émission (`billableOrderWhere`), jamais le dossier entier de chaque
  payeur.

- `GET admin/accounting/adjustments/closures/:closesAt/companies/:companyId` :
  le dossier du payeur (relu par le bus), avec, par bon, son pointage et ses
  écarts.
- **Les écarts de v1**, ceux que le dépôt sait lire aujourd'hui : bon à
  constater, arrêt ouvert, remis non soldé (`order_unsettled`), sans date de
  livraison (`order_delivery_unknown`), écart au centime du dossier, et plus
  tard « proposition en attente » (§ 26). Les écarts du § 1 qui demandent
  une lecture neuve (colisé ≠ BL, payé ≠ facturable, doublon possible) sont
  **hors de ce lot**, et le plan les garde.

### P2 — le pointage

- Table `order_pointage` (schéma `public`, contexte `adjustments`), en ajout
  seulement : `order_id`, `pointed_at`, `pointed_by`, `note`, la clé
  d'intention, `retracted_at`, `retracted_by`. Dépointer écrit `retracted_*` ;
  repointer écrit une nouvelle ligne. Un index unique partiel où
  `retracted_at IS NULL` est inscrit dans `schema-drift-admitted.json`.
- `PointOrdersCommand { companyId, closesAt, orderIds }` : une seule
  transaction, **refusée en entier** si un bon a un écart, et la réponse nomme
  les bons fautifs. `RetractPointageCommand { orderId }`. Les deux portent
  `@IntentKey()`.
- **Le pointage tombe tout seul** : un bon pointé redevient « à pointer » dès
  qu'une ligne de `accounting_adjustment` est enregistrée après son pointage
  (`recorded_at > pointed_at`, même bloc et même schéma). C'est la lecture,
  pas un abonné.
- **Limite de v1, dite à l'écran** : un changement du solde fait par le
  réconciliateur des BL après le pointage ne le fait pas tomber. Le solde n'a
  pas d'instant d'écriture lisible, et la colonne qui le donnerait est un
  chantier du commerce.

### P9 — le blocage

- `InvoiceOrderFacts.notPointed?: boolean`, lu par l'adaptateur de l'émission
  (`prisma-monthly-invoicing.reader.ts`) sur `order_pointage`, même bloc. Un
  bloqueur `order_not_pointed` par bon, nommé, avec la sortie :
  « Pointez-le dans Comptabilité › Rattrapages, puis émettez la facture de
  ce client. »
- **La facture carte ne lit pas le pointage** (§ 16).
- **La mise en service** : la migration pose la ligne de départ du blocage
  (`order_pointage_required_from`, une ligne, `now()`, la forme du jour de
  mesure de P10). Seuls les bons **soldés à partir de ce jour** sont tenus
  d'être pointés.
- **Un payeur retenu** se reprend par le bouton « Émettre » existant, une
  fois pointé (§ 16).

### L'écran

- Comptabilité › Rattrapages, un onglet **« Clôtures »**, placé en premier,
  qui devient l'onglet par défaut. Il porte le sélecteur d'entité, la liste
  des clôtures avec leurs comptes et un décompte (« 9 bons à pointer avant le
  30 novembre, 23h55 »), puis le payeur dans sa clôture : ses bons, leurs
  écarts, « Pointer » (en masse sur la sélection) et « Dépointer ».
- Les clôtures passées dont un payeur a été retenu restent en tête de liste,
  marquées « retenue ».

### Tests

- **Domaine** : le pointage, son retrait, sa chute.
- **Application** : le pointage en masse refusé en entier, les bons fautifs
  nommés.
- **E2e** :
  - un payeur au mensuel avec deux bons soldés, dont un pointé : la facture du
    mois est retenue avec `order_not_pointed`. On pointe le second, et
    l'émission part ;
  - un bon soldé **avant** la mise en service ne retient rien ;
  - un rattrapage enregistré après un pointage fait retomber le bon ;
  - une commande carte n'est pas retenue ;
  - les droits (403).

## 28. Contredit (`vitruve`, 2026-11-29) — l'emporte sur le § 27

Rouvert à la main le 2026-11-29 : l'émission lit `uninvoicedOrders(floor,
closesAt)` (`issue-monthly-invoices.handler.ts:177`). Une facture retenue
qu'on n'émet pas avant la clôture suivante du payeur part donc **dans la
facture de la période suivante**, sous son libellé. C'est exactement l'écueil
de l'art. 289-I-3 que le § 16 voulait éviter. Chez un client hebdomadaire,
une semaine suffit.

### Le blocage, révisé : un réglage, et un délai court

- **Un réglage** « Le pointage retient la facture » (Réglages de la
  Comptabilité, journalisé), avec son instant de mise en service
  `enabled_from`. **La migration le pose allumé**, `now()`, puisque Hugo a
  décidé de bloquer. **Absent ou éteint = rien n'est retenu.** On l'éteint
  sans déploiement si l'équipe ne suit pas, ce qui lève l'irréversibilité.
  Après une remise à zéro des e2e, il est absent, donc éteint : les e2e
  d'émission existantes ne bougent pas. Celles de P9 le posent.
- **Le risque fiscal reste et il est dit**. L'écran affiche en rouge, sur
  chaque clôture retenue : « Facture retenue — à émettre avant le <clôture
  suivante du payeur>, sinon ses livraisons partiront sur la facture
  suivante. » C'est une question pour Hugo et le cabinet, au point final.
- **Seuls les bons soldés à partir d'`enabled_from`** sont tenus d'être
  pointés. Le jour du solde (`settled_on`) se compare au jour de Paris
  d'`enabled_from`.

### Les bloquants, et ce qui change

- **B1, les clôtures.** La liste se lit à `InvoicingCalendar`, le calendrier
  même de l'émission et du pilote : l'union des clôtures connues de chaque
  payeur et du mensuel. On l'avance par `closureAfter`, avec `modesClosingAt`
  et `closesFor(payerId, c)`. Ni `upcomingClosures`, ni la frise des rythmes.
- **B2, l'écran du payeur.** Il ne réutilise pas le dossier : celui-ci ne
  voit pas une clôture retenue, ni au-delà de la période en cours. Une
  lecture neuve, **la même assiette que l'émission**, extraite de
  `prisma-monthly-invoicing.reader.ts` pour être partagée :
  - les soldés **et** les remis non soldés ;
  - les sites rattachés à leur payeur (`billedPayerOf`) ;
  - les comptes `counter_opened` écartés ;
  - les bons déjà facturés ou en devis retirés ;
  - un bon, un cycle (`pendingOrderIsInCycle`).

  **Une seule passe** sur `[plancher, dernière clôture de la fenêtre[`, puis
  le rangement en mémoire, jamais une lecture par payeur et par clôture.

- **B3, les payeurs publics en devis.** Le contrôle du pointage s'applique
  **avant** le rangement en devis (`splitForPeriodQuotes`) : un groupe
  retenu n'est ni facturé ni mis en devis.

### Les sérieux, et ce qui change

| Objection                                                                                  | Ce qui change                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Le verdict « partira / retenue » demande tout le contexte                                  | **Le verdict de v1 ne dit que ce qui tient au pointage** et aux bloqueurs par bon (`order_unsettled`, `order_delivery_unknown`). Les bloqueurs du vendeur et de l'acheteur sont dits par `payerIssuanceBlockers`, sur le payeur. Le grain est le groupe payeur × mandat × engagement, comme l'émission                         |
| Pas de verrou commun avec R1 et l'émission                                                 | **Pointer verrouille les lignes `orders`** du lot, triées, par le verrou de l'émission (`prisma-order-rows-lock.ts`). L'émission **relit le pointage sous son verrou** (`live-invoice-group.ts`), comme les annulations et les engagements                                                                                     |
| La chute par `recorded_at` est trouée                                                      | **La chute devient une écriture.** Un rattrapage retire le pointage vivant du bon dans **sa** unité de travail (`retracted_by = système`, motif « rattrapé après pointage »). Un abonné durable de la comptabilité à `order.billing_settled` fait de même quand le solde est corrigé. La limite du réconciliateur des BL tombe |
| « Émettre » ne rattrape pas une clôture d'un autre mois, et demande `b2b_accounting:write` | La page des rattrapages porte, sur une clôture retenue, **« Émettre la facture de cette clôture »**, qui appelle la même commande d'émission pour cette clôture. Le bouton n'apparaît qu'avec `b2b_accounting:write`, et le message le dit sinon                                                                               |
| Une issue `blocked` ancienne reste « retenue » pour toujours                               | Une clôture retenue dont tous les bons ont été facturés depuis s'affiche « reprise le … »                                                                                                                                                                                                                                      |

### Mineurs repris

- `notPointed` traverse `InvoiceableOrder`, le mapper, `draftOf`, l'état de
  la facture et `InvoiceIssuanceBlockerView` (`packages/contracts`, d'où
  `pnpm test` à la racine).
- **Un seul bloqueur par groupe**, qui nomme les dix premiers bons et compte
  le reste, et non une phrase par bon.
- Un bon déjà pointé dans un lot est ignoré, pas une erreur. Le lot est
  borné à 500 bons.
- Un fait au journal pour pointer et pour dépointer.
- Un R1 qui déclare une remise antérieure à `enabled_from` donne un solde
  daté d'avant : **il est quand même tenu d'être pointé**, parce qu'un
  rattrapage marque toujours le bon.
- L'e2e de la carte passe par `issue-card-invoice-on-*`.
- La liste applique `enabled_from`.
- Le propriétaire : `order_pointage` est écrite par `adjustments` et lue par
  l'émission, dans le même bloc `lafoliecoffee/accounting`. La lecture passe
  par un port que `adjustments` publie (`PointageReader`), selon la règle du
  propriétaire.

## 29. P5 et la validation à deux, précisés (2026-11-29, à contredire)

Ce paragraphe précise le § 13.5 (R5), corrigé par le § 18, et les §§ 25 et 26.
Là où il en diffère, il l'emporte sur eux. Fichiers ouverts le 2026-11-29 :

- `orders/cancellation/application/services/order-cancellation.service.ts` ;
- `order-workshop-withdrawal.ts` ;
- `domain/services/order-cancellation.ts` ;
- `cancellation-allowance.ts` ;
- `production-order-withdrawal.desk.ts` ;
- `packing-sheet-withdrawal.desk.ts` ;
- `bin-desk.ts` ;
- `send-order-cancelled-mail.handler.ts` ;
- `ring-customer-cancellation.handler.ts`.

### En simple

L'annulation constatée, c'est **l'annulation du staff qui va plus loin** : elle
passe là où celle-ci s'arrête (commande inscrite, prête, colisée). Elle ne
prévient pas le client, sauf si l'équipe le demande. Elle passe toujours par
une proposition, qu'une autre personne valide.

```mermaid
flowchart LR
  P["Proposer<br/>cause, motif, aperçu"] --> W["En attente<br/>la facture du client est retenue"]
  W -->|"un autre valide"| X["En cours<br/>le commerce annule"]
  X -->|"annulée"| A["Validée<br/>trace écrite"]
  X -->|"le commerce refuse"| F["Échouée"]
  X -->|"panne"| W
  W -->|"un autre refuse"| R["Refusée"]
  W -->|"l'auteur retire"| D["Retirée"]
```

### Deux lots, l'un après l'autre

- **V1 — le geste du commerce** : l'annulation constatée, appelable
  directement par un port. Elle a son aperçu et son contrôle de `seen`, et
  ses e2e passent par ce port.
- **V2 — la surcouche de validation** : la proposition et ses transitions,
  le droit, la trace, le bloqueur, l'écart de pointage et le taux. P5 y
  entre comme premier geste.

L'écran vient ensuite.

### V1 — l'annulation constatée, chez le commerce

**Une troisième autorisation**, `observed`, à côté de `before_inscription` et
de `before_packing` (`CancellationAllowance`). Elle n'est jamais calculée par
`CancellationAllowanceGate` : seul le geste constaté la pose. Ce qu'elle
change dans la règle pure `cancellationOf` :

- `statusBlock` laisse passer `ready`. `fulfilled`, `partially_handed_over`,
  `no_show`, `cancelled` et `draft` restent refusés, avec leurs phrases.
- `inscribedBlockUnder` ne refuse rien, pas même une livraison. Ce sont les
  guichets, sous leurs verrous, qui disent si les ateliers lâchent la
  commande.
- Tous les autres refus restent : le remboursement en vol, l'engagement
  comptable (`invoiced`, `collecting`… : la sortie est l'avoir, P8), et le
  bon dont le reste a servi ailleurs.

**Les ateliers** (`OrderWorkshopWithdrawal`) :

- **Le fournil** est appelé avec `before_packing`, livraison comprise. Une
  journée arrêtée, ou passée, garde son plan versionné et publie
  `production.order_withdrawn_after_close` : c'est le chemin existant.
- **Le colisage** est appelé par une méthode neuve,
  `PackingWithdrawalDesk.closeUndelivered(serviceDay, orderId, by)`, dans la
  même unité de travail. Elle a trois issues :
  - `withdrawn` : la feuille est retirée, même fermée, et ses contenants
    vivants sont annulés **sans rendre leurs lignes à la réserve**. La
    marchandise d'une commande qui ne partira jamais est perdue ou donnée ;
    la rendre gonflerait un stock qui n'existe plus. Le fait
    `packing.sheet_withdrawn` part avec une liste rendue vide et une marque
    `undelivered: true`. À ouvrir au bâti : comment `PackingContainerVoiding`
    annule sans rendre (un paramètre, ou une méthode sœur).
  - `delivery_bin_loaded` : un bac de livraison vivant est **chargé**, ou sa
    tournée est partie. Rien n'est écrit, et le refus donne la sortie :
    « Déchargez le bac au dépôt, puis recommencez », ou, pour une tournée
    partie, « Constatez d'abord l'arrêt (Rapportée) dans les Arrêts
    ouverts ».
  - Un bac **non chargé** est annulé par `BinDesk.voidBin` (que la livraison
    implémente dans l'unité de l'appelant), puis la feuille sort comme
    ci-dessus.
- **Un arrêt vivant sur une tournée non partie** : refus en v1, avec la
  sortie « Retirez-la de la tournée du …, puis recommencez ». À ouvrir au
  bâti : la lecture qui le dit, dans `delivery/channels/commerce/`, et la
  manière dont l'annulation ordinaire traite aujourd'hui une commande posée
  sur une tournée prévue.

**La cause** : `not_delivered_by_us`, `customer_absent` ou `duplicate`, comme
au § 13.5. Une migration additive sur `orders` ajoute :

- `cancellation_observed_cause`, nullable, avec un CHECK sur les trois
  valeurs ;
- `cancellation_kept_order_id`, nullable.

Un CHECK lie les deux : la commande gardée est présente si et seulement si la
cause est `duplicate`. Le doublon est refusé quand :

- la commande gardée est la commande elle-même, est inconnue ou est annulée ;
- elle n'a pas le même payeur facturé ;
- ou elle est elle-même marquée doublon de celle-ci.

Ces conditions sont relues sous le verrou de la ligne `orders` de la commande
annulée. La commande gardée n'est pas verrouillée : elle n'est que lue.

**Le client n'est pas prévenu par défaut** (Q6). Le fait `order.cancelled`
gagne deux champs, avec des défauts qui laissent les faits passés intacts :

- `observedCause` (`null` par défaut) ;
- `notifyCustomer` (`true` par défaut).

Le geste écrit `notifyCustomer` selon la case « Prévenir le client par
e-mail » (décochée par défaut). Ce qui change :

- `SendOrderCancelledMail` ne part pas quand `notifyCustomer` est faux, sur
  le modèle de `isCustomerNotified` ;
- l'abonné qui prévient le compte principal (`sub-accounts`) fait de même ;
- `RingCustomerCancellation` ne sonne déjà pas pour une annulation du staff.

**L'argent, sans nouveau chemin** :

- `account` : la ligne d'encaissement est fermée (`closeForCancellation`) ;
- `paid` : la demande de remboursement est persistée dans la transaction,
  puis exécutée après validation (C4) ;
- `due` : l'intention Stripe est fermée **hors transaction**, avant
  l'unité (C3.4 bis) ;
- `free` : rien.

C'est l'ordre du noyau `OrderCancellation`, que le geste constaté **réutilise
tel quel**. Il lui passe son autorisation et sa cause, et le noyau écrit la
cause avec l'annulation.

**L'aperçu et `seen`, par la même fonction pure** (§ 26) :
`observedCancellationOutcomeOf(state)` rend `{ regime, totalCents,
refundCents, closesCollection, voucher }`.

- L'aperçu la calcule sans verrou, avec la règle. Un refus y est dit tout de
  suite.
- Le geste la recalcule sous le verrou et la compare à `seen` avant toute
  écriture, comme `ensureTotalSeen`. Si elle diffère, il lève une
  `BusinessError` nommée : « La commande a changé depuis la proposition
  (total, règlement ou remboursement) : rien n'a été annulé. Proposez de
  nouveau. »
- La comparaison porte sur `regime`, `totalCents` et `refundCents`, pas sur
  la date d'échéance d'un bon.

**La clé d'intention** : le geste est scellé (`runSealed`) par la clé que
l'appelant lui donne. La surcouche lui donne `proposal:<id>`. Un rejeu rend
donc le résultat scellé sans rien refaire, y compris une fermeture Stripe déjà
faite.

**Le port publié** : `ObservedOrderClosure`, dans le dossier de l'annulation,
avec deux méthodes :

- `preview(orderId, cause, keptOrderId)` → l'issue, ou le refus ;
- `close({ orderId, cause, keptOrderId, reasonText, staffUserId, notifyCustomer, seen, intentKey })`.

La surcouche, dans le même bloc `lafoliecoffee`, l'injecte : jamais le bus
d'un handler à l'autre.

**L'ordre des verrous**, inchangé : ligne `orders` → journée → feuille → bac
→ réserve → BL → bon → reliquat → remboursement. Le bac de livraison est pris
par `voidBin` après la feuille. Il s'écrit dans
[`verrous-de-l-annulation.md`](../../commandes/annulation/verrous-de-l-annulation.md).

**Tests de V1** :

- **Domaine** : `cancellationOf` sous `observed`, statut par statut ;
  `observedCancellationOutcomeOf` ; la garde du doublon.
- **Application** : le port, avec `seen` différent, le doublon refusé et le
  silence par défaut.
- **E2e** :
  - une commande de retrait prête d'un jour passé (cause `customer_absent`) :
    annulée, aucun e-mail, la feuille sort sans rendre la réserve ;
  - une commande au compte inscrite : la ligne d'encaissement est fermée ;
  - une carte payée : la demande de remboursement est écrite ;
  - un doublon : refus si le payeur diffère ;
  - une livraison au bac chargé : refus qui dit la sortie ;
  - une engagée : refus ;
  - `seen` différent : rien n'est écrit.

### V2 — la surcouche de validation

Elle suit le § 26, qui l'emporte sur le § 25. Ce qui suit le précise.

**Les droits** : deux ressources neuves, dans deux migrations `ADD VALUE`
comme P3, sans aucun droit accordé :

- `b2b_accounting_adjustments_approval` : `:write` valide et refuse ;
- `b2b_accounting_adjustments_self_approval` : `:write` permet de valider
  sa propre proposition.

Proposer demande `b2b_accounting_adjustments:write`. Le droit de valider sa
propre proposition est **relu par le handler** au moment de valider, par la
résolution d'accès existante. Il n'est jamais tiré du corps de la requête. À
ouvrir au bâti : le port de lecture d'un droit depuis l'application.

**La table** `accounting_adjustment_proposal`, au schéma `public`, contexte
`adjustments`. Ses colonnes :

- `id`, `order_id`, `gesture` (CHECK, aujourd'hui `observed_cancellation`) ;
- `payload` et `seen` (jsonb, chacun validé par un schéma Zod du geste, à
  l'écriture comme à la relecture) ;
- `reason_code`, `reason`, `proposed_by_staff_id`, `proposed_at`,
  `intent_key` ;
- `status` (CHECK : `pending`, `executing`, `approved`, `rejected`,
  `withdrawn`, `failed`) ;
- `decided_by_staff_id`, `decided_at`, `decision_note`, `failure_message` ;
- `adjustment_id`, quand la proposition est validée.

Quatre CHECK la tiennent :

- une note est obligatoire pour un refus ;
- un message est obligatoire pour un échec ;
- une proposition validée porte `adjustment_id` ;
- une proposition décidée porte son auteur et son instant.

**Une proposition vivante par commande** : un index unique partiel sur
`order_id`, où `status IN ('pending', 'executing')`. Sa violation devient la
`BusinessError` « Une proposition attend déjà sur cette commande ».

**La trace** `accounting_adjustment` gagne, par une migration additive,
`proposal_id`, `approved_by_staff_id` et `self_approved`. Les trois sont
nullables et tenus ensemble par un CHECK. `staff_user_id` reste l'auteur.

**L'agrégat** `AdjustmentProposal` a pour méthodes `propose`,
`startExecution(approver, canSelfApprove)`, `approve(adjustmentId)`,
`fail(message)`, `backToPending()`, `reject(by, note)` et `withdraw(by)`. Ce
qu'elles refusent :

- une transition depuis un état clos ;
- un validateur qui est l'auteur, sans le droit ;
- un retrait par un autre que l'auteur.

En base, l'écriture est conditionnée sur l'état de départ. Si rien n'est
écrit, c'est qu'un autre validateur est passé : la `BusinessError` « Cette
proposition vient d'être décidée par quelqu'un d'autre ».

**Valider**, selon le § 26 :

1. Première unité : `pending → executing`.
2. Hors unité : `ObservedOrderClosure.close(…)` avec la clé
   `proposal:<id>`.
3. Deuxième unité : la trace est écrite, puis `executing → approved`.

En cas d'échec à l'étape 2 :

- une `DomainError` ou une `BusinessError` fait `executing → failed`, avec
  le message du propriétaire ;
- une autre erreur fait `executing → pending`, puis est relancée : l'écran
  dit « réessayez ».

Une proposition restée `executing` après une coupure se reprend par
« Valider » : l'étape 2 rend le résultat scellé.

**La cloche** :

- une proposition neuve sonne pour `b2b_accounting_adjustments_approval:write`,
  après validation (AfterCommit) : « Une annulation constatée attend votre
  validation — CMD-… » ;
- une proposition validée sonne comme un rattrapage, pour
  `b2b_accounting_adjustments:read` ;
- l'auteur lit le sort de ses propositions dans « Mes propositions » (§ 26).

**Les routes**, toutes sous `admin/accounting/adjustments/` et toutes avec
`@IntentKey()` pour celles qui écrivent :

| Route                                                 | Ce qu'elle fait                       | Droit            |
| ----------------------------------------------------- | ------------------------------------- | ---------------- |
| `GET orders/:orderId/observed-cancellation/preview`   | l'aperçu (`cause`, `keptOrderId`)     | `:read`          |
| `POST orders/:orderId/observed-cancellation/proposal` | propose, avec `seen` tiré de l'aperçu | `:write`         |
| `GET proposals?status=&mine=`                         | la liste, paginée                     | `:read`          |
| `POST proposals/:id/approval`                         | valide                                | `approval:write` |
| `POST proposals/:id/rejection`                        | refuse, avec une note                 | `approval:write` |
| `POST proposals/:id/withdrawal`                       | retire (l'auteur seul)                | `:write`         |

Proposer refait l'aperçu côté serveur et refuse si le `seen` envoyé en
diffère : l'auteur valide ce qu'il a vu.

**Ce que la proposition retient ailleurs** :

- **L'émission** : un bloqueur `adjustment_pending` par groupe, qui nomme
  les bons concernés et la date de la proposition. Il est lu sans verrou
  (§ 26), et pas pour la facture carte.
- **Le pointage** : un écart `proposal_pending`, dans la vue par clôture et
  dans le refus de `PointOrdersCommand`.
- **Le taux** : une commande avec une proposition vivante compte « en
  souffrance », même déjà rattrapée. Une commande close par R5 **reste au
  dénominateur** : l'`EXISTS` sur la trace la garde. À ouvrir au bâti : le
  dénominateur actuel de `prisma-flow-rate.reader.ts` exclut-il les
  commandes annulées ?

**Au journal**, un fait par transition :
`accounting_adjustment_proposal.proposed`, `.approved`, `.rejected`,
`.withdrawn` et `.failed`. Le retour à l'attente après une panne n'en a pas :
rien n'a changé.

**Tests de V2** :

- **Domaine** : chaque transition et chaque refus.
- **Application** : la validation qui échoue chez le propriétaire, la panne
  qui rend l'attente, et le rejeu d'une proposition restée `executing`.
- **E2e** :
  - proposer, puis valider par un autre : la commande est annulée, la trace
    porte `proposal_id`, la facture n'est plus retenue ;
  - l'auteur qui valide sans le droit : 403 ou refus nommé ;
  - avec le droit : `self_approved` est vrai ;
  - deux validateurs concurrents : un seul passe ;
  - une proposition en attente retient l'émission (`adjustment_pending`) ;
  - refuser sans note est refusé.

### L'écran, après V2

Il ajoute :

- dans Rattrapages, un onglet **« À valider »** : l'avant et l'après de
  `seen`, la cause, le motif et l'auteur, avec « Valider » et « Refuser » ;
- dans le même onglet, « Mes propositions » et leur sort ;
- sur le payeur dans sa clôture (P1), pour un bon qui ne partira jamais,
  « Constater l'annulation ». Son dialogue porte la cause, la commande
  gardée d'un doublon, le motif, la case « Prévenir le client par e-mail »
  (décochée) et l'aperçu ;
- avant de proposer, la phrase « Une annulation ne se défait pas. »

## 30. Contredit (`vitruve`, 2026-11-29) — l'emporte sur le § 29

Vérifié à la main le 2026-11-29 :

- le registre des intentions est unique par `(acteur, clé)`, et
  `GestureInFlightError` et `IntentKeyReusedError` sont des `BusinessError`
  (`platform/intent/intent-errors.ts`) ;
- l'adaptateur de l'annulation n'écrit que `placed`, ou `placed` et
  `confirmed` sous `before_packing`, « jamais `ready` »
  (`prisma-order-cancellation.repository.ts`, `cancellableStatusesUnder`) ;
- le taux écarte les commandes annulées de son dénominateur
  (`prisma-flow-rate.reader.ts`, `servedIn`) ;
- la feuille fermée refuse d'annuler un contenant (`PackedOrderSealedError`,
  `packing-sheet.ts`).

### B1 — la reprise ne perd jamais la trace

- **L'acteur de l'intention interne est la proposition**
  (`actorId = proposal:<id>`, `key = proposal:<id>`), jamais le validateur.
  Quel que soit celui qui reprend, le geste scellé rend son résultat sans
  rien refaire.
- **Une erreur d'intention ne fait aucune transition.** C'est le cas de
  `GestureInFlightError` (un autre validateur est en cours) et de
  `IntentKeyReusedError`, qui est journalisée comme une anomalie. La
  proposition reste `executing`, et l'écran dit « Une validation est en
  cours : rechargez dans un instant ».
- **`reject` et `withdraw` ne partent que de `pending`.**
- **Une proposition déjà `approved`** rend « déjà validée » sans erreur.
  La seconde unité est conditionnée sur `executing`, et elle est idempotente.
- **Le test se réécrit** : deux validateurs concurrents donnent une seule
  annulation, une seule trace et une proposition `approved`.

### B2 — `seen` est jugé avant Stripe

Le noyau ferme l'intention Stripe hors transaction, avant son unité.
Le geste constaté compare donc `seen` **deux fois** :

- **dans la pré-vérification hors verrou**, juste après la règle et avant
  `closeIntent` : une différence refuse, et rien n'est touché ;
- **puis sous le verrou**, avant toute écriture.

**La course qui reste** est celle de l'annulation ordinaire : un total révisé
entre les deux contrôles. L'intention est alors fermée et la commande reste
vivante, sans moyen de paiement. Le refus le dit : « Le paiement par carte de
cette commande a été clos : envoyez au client un nouveau lien de paiement, ou
proposez de nouveau. » Elle est assumée.

### S1 — ce qui change dans le noyau

Le noyau n'est pas réutilisé « tel quel ». Voici les points qui changent, et
chacun reçoit son test :

- **Une entrée neuve**, `OrderCancellation.cancelObserved(orderId, intent,
observed)` : l'autorisation `observed` est posée sans passer par
  `CancellationAllowanceGate`.
- **`CancellationRecord`** gagne `observed?: { cause, keptOrderId }`, que
  l'adaptateur écrit dans les deux colonnes neuves.
- **`cancellableStatusesUnder(observed)`** vaut `placed`, `confirmed`,
  `in_production` et `ready`. Le commentaire se réécrit.
- **`stageOfAllowance(observed)`** rend `ready`, une valeur existante de
  `CUSTOMER_CANCELLATION_STAGES`. Aucune valeur neuve n'est écrite dans
  `order.cancelled` : c'est `observedCause` qui distingue une annulation
  constatée.
- **`bakeryAllowanceOf`** : sous `observed`, `before_packing`, livraison
  comprise.
- **`withdrawFromPacking`** : sous `observed`, il appelle `closeUndelivered`,
  pas `withdraw`.
- **Les ternaires** sur `allowance.allowance` deviennent des `switch`
  exhaustifs, sans `default`. Une valeur neuve ne doit plus compiler en
  silence.

### S2 — le colisage : une méthode d'agrégat

- **`PackingSheet.closeUndelivered(at, by)`**, une méthode neuve de
  l'agrégat. Elle admet une feuille fermée : c'est la seule sortie d'un bac
  fermé, et seul le geste constaté l'appelle. Elle annule les contenants
  vivants et marque la feuille retirée.
- **Une feuille comptée par l'ancien poste** (`ContainersCountedError`) est
  refusée en v1, avec la phrase « Cette commande a été colisée par l'ancien
  poste : constatez-la à la main avec la Supervision ».
- **Les pièces au bac** passent de `packed` à `missing`, sous le verrou de la
  réserve. `missing` désigne les pièces mises de côté, qui ne vont plus
  nulle part ; c'est ce qu'est la marchandise d'une commande qui ne partira
  jamais. Rien ne revient à `received` disponible.
- **Le fait `packing.sheet_withdrawn`** porte `undelivered: true`. Le bâti
  vérifie que son contrat de journal admet la clé.

### S3 — le doublon croisé

Le geste verrouille les **deux** lignes `orders`, l'annulée et la gardée,
**par ordre d'identifiant**, avant le reste de l'ordre des verrous. La
garde du doublon est relue sous ces deux verrous. Cela s'écrit dans
`verrous-de-l-annulation.md`.

### S4 — le dénominateur du taux

**Une commande touchée par un rattrapage compte toujours.** Le dénominateur
devient `status NOT IN ('draft', 'cancelled') OR EXISTS (trace)`, pour
`servedIn` comme pour `gesturesBetween`. Cela fait aussi entrer les
commandes annulées dont l'arrêt a été constaté par R2
(`stop_order_cancelled`). C'est voulu : un geste manuel a été nécessaire.

### S5 — une liste fermée des erreurs qui laissent en attente

| Erreur à l'étape 2                                                                                                                                  | Transition            |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `GestureInFlightError`, `IntentKeyReusedError`                                                                                                      | aucune (B1)           |
| `OrderCancellationProviderUnavailableError`, `OrderCancellationPaymentInProgressError`, `OrderCancellationNotRecordedError`, toute `TechnicalError` | `executing → pending` |
| toute autre `DomainError` ou `BusinessError`                                                                                                        | `executing → failed`  |

Le retour à l'attente ne dit pas « rien n'a changé » : l'intention Stripe a
pu être fermée. L'écran dit : « La validation n'a pas abouti : validez de
nouveau pour l'achever. »

### S6 — la proposition en cours

- **`executing`** porte `executing_by_staff_id` et `executing_since`. Un
  CHECK les veut présents en `executing` seulement.
- **Une reprise** par un autre validateur, qui a le droit et n'est pas
  l'auteur (sauf avec son droit propre), réécrit `executing_by_staff_id`.
- **`approved_by_staff_id` de la trace** est celui qui achève la seconde
  unité.
- **`backToPending`** efface `executing_*`, et rien d'autre.
- **`cancelled_by` dans `orders` et dans le fait** est l'**auteur** de la
  proposition, celui qui a constaté. La trace nomme le validateur.

### Mineurs repris

- **Les contrôles en base** :
  - les CHECK `accounting_adjustment_gesture_known` et `_reason_code_known`
    s'élargissent, par une migration neuve (les migrations commitées ne se
    touchent pas) ;
  - le CHECK cause / commande gardée s'écrit
    `("cancellation_observed_cause" = 'duplicate') IS NOT DISTINCT FROM ("cancellation_kept_order_id" IS NOT NULL)`,
    avec cause NULL ⇒ kept NULL.
- **Le registre RGPD** reçoit `proposed_by_staff_id`, `decided_by_staff_id`,
  `executing_by_staff_id` et `approved_by_staff_id`.
- **Les effets sur les autres lots** :
  - la seconde unité fait tomber le pointage (`PointageFall`, comme P3) ;
  - le bloqueur `adjustment_pending` et l'écart `proposal_pending` lisent
    `pending` **et** `executing`.
- **`seen`** = `{ regime, totalCents, capturedCents }`, où `capturedCents` est
  ce qui a été encaissé par carte, lu à la position du bloc `payment`.
  - Le montant rendu affiché vient de la même position que
    `requestRemainder`, et il est informatif : il ne se compare pas, pour
    éviter deux arithmétiques.
  - Le bon n'entre pas dans `seen` : sa restitution dépend de l'horloge.
- **L'aperçu interroge les ateliers sans écrire** : une lecture neuve de
  `packing/channels/commerce/`, implémentée par le colisage (qui appelle
  `BinDesk.liveBins` et `assertAtHand`), dit `delivery_bin_loaded` ou
  `counted_sheet` avant de proposer. L'arrêt vivant est lu de même. Il est lu
  sans le verrou de la tournée : un arrêt ajouté entre-temps fait refuser
  « Partir », qui a sa sortie. Le « tournée d'abord » du § 18 est
  **abandonné**, puisque v1 refuse l'arrêt vivant.
- **Les cinq abonnés de `order.cancelled`**, tous traités :
  - l'e-mail : silence si `notifyCustomer` est faux ;
  - la cloche client : elle ne sonne pas pour l'équipe ;
  - l'avis au compte principal : silence si `notifyCustomer` est faux ;
  - le journal de la croissance : il lit `observedCause` et le dit ;
  - le détachement du transfert, par `commerce.order_cancelled` : inchangé.
- **Un auteur qui a le droit de valider sa propre proposition, sans
  `approval:write`**, est refusé par la garde de la route. Une équipe d'une
  personne a besoin des **deux** droits, et c'est dit au point final.

### À vérifier au bâti

- `versions.save(plan, "order_withdrawn")` sur une journée passée et arrêtée.
- Une commande de vitrine, ou reçue hors plan, à l'état `ready` : aucune
  feuille de colisage. Sinon, le geste l'apprend.
- Aucun arrêt avant l'inscription.
- Les libellés et les portées des deux `StaffResource` neuves, dans
  `packages/contracts`.

## 31. Ce qui attend Hugo (2026-11-29)

Hugo, le 2026-11-29 : « on documente et on reviendra sur les points où tu
avais des questions ». Voici, en un seul endroit, tout ce qui a été tranché
sans lui ou qui reste ouvert. Chaque choix est réversible avant le premier
déploiement.

### À trancher avec le cabinet

| Sujet                                      | Ce qui est bâti, provisoirement                                                                                                                                        | La question                                                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Le blocage et l'art. 289-I-3 du CGI (§ 28) | Le pointage **retient** la facture ; l'écran affiche en rouge la date limite (avant la clôture suivante du client). Au-delà, les bons glissent sur la facture suivante | Une facture qui peut être retardée par le pointage est-elle admise, ou faut-il seulement **signaler** ? Le réglage s'éteint sans déploiement dans le second cas |
| Le client absent (Q2)                      | Une annulation constatée « client absent » n'est **pas facturée**, et ne compte pas dans ses absences                                                                  | Peut-on facturer une commande non retirée, et avec quelle mention ?                                                                                             |

### Choix pris par défaut, à confirmer

- **Le droit de pointer** : celui qui rattrape
  (`b2b_accounting_adjustments:write`).
- **Le réglage « Le pointage retient la facture »** a sa propre table et vit
  au pied de l'onglet « Clôtures » : la Comptabilité n'a pas d'écran de
  réglages.
- **« Émettre la facture de cette clôture »** relance l'émission de **toute**
  la clôture de l'entité, faute d'une émission par client. Un autre client
  déjà pointé à la même clôture part aussi ; ce qui est déjà facturé ne
  repart pas.
- **Qui a pointé** s'affiche « par vous » ou « par un membre de l'équipe » :
  la vue ne porte pas de nom.
- **La fenêtre des clôtures** : 35 jours en arrière, 63 en avant, 12 clôtures
  au plus (la troncature est dite à l'écran).
- **L'annulation constatée (§ 30)** :
  - la marchandise d'une commande qui ne partira jamais passe en « mise de
    côté » au colisage, et ne revient pas au stock ;
  - la commande est annulée au nom de **l'auteur** de la proposition, et la
    trace nomme le validateur ;
  - un bac chargé, une tournée partie ou un arrêt vivant sont refusés en v1,
    avec le geste de sortie ;
  - le client n'est pas prévenu, sauf si l'équipe coche la case.
- **L'avoir (P8)** : mis de côté par Hugo le 2026-11-29. Il touche au
  modèle du prélèvement ; deux voies sont décrites au § 17 de
  `plan-avoir-de-l-equipe.md`, pour le jour où il rouvrira le sujet. En
  attendant, une facture déjà émise ne se corrige pas dans le système.
  - le complément et le remplacement (§ 35) : le palier de la quantité totale
    livrée, la remise habituelle du client, et le refus sur une facture déjà
    partie. Tranchés par Hugo le 2026-11-29. Conséquence écrite au § 36 : le complément
    est tarifé à l'instant de la **passation** de l'origine, et non de sa
    livraison, puisqu'une commande bien saisie l'aurait été à ce moment-là.
  - le doublon découvert le matin : la marchandise revient au stock le jour
    même et se met de côté un jour passé (§ 32), et deux questions y restent
    ouvertes.
- **La course qui reste** (§ 30, B2) : un total révisé entre l'aperçu et la
  validation d'une carte non payée peut laisser une commande vivante sans
  moyen de paiement. Le refus dit d'envoyer un nouveau lien. C'est la même
  course que pour l'annulation ordinaire.

### Au déploiement

- **La migration du pointage allume le blocage** dès qu'elle s'applique :
  seuls les bons soldés à partir de ce jour sont tenus d'être pointés.
- **Les droits à accorder à l'écran des rôles** (aucune migration n'en
  accorde) :
  - `b2b_accounting_adjustments` : `:write` à qui rattrape et pointe, `:read`
    au superviseur ;
  - `b2b_accounting:read` à ceux-là aussi, parce que la page vit dans la
    Comptabilité ;
  - avec la validation à deux : `b2b_accounting_adjustments_approval:write` à
    qui valide. **Une équipe d'une personne** a besoin en plus de
    `b2b_accounting_adjustments_self_approval:write`, sans quoi personne ne
    peut valider.

### Ce qui n'est pas bâti

- **V1 et V2**, l'annulation constatée et sa validation à deux, sont bâties
  côté serveur (§ 22) ; leur écran (« À valider », « Mes propositions »,
  « Constater l'annulation ») vient ensuite.
- **P6** (le livré corrigé) est bâti côté serveur (§ 22) ; son écran
  vient ensuite. **P7 et P7b** (le complément et le remplacement) et **P8**
  (l'avoir) : chacun touche à l'argent, et chacun passe par sa précision
  puis par `vitruve` avant d'être bâti. P8 a son propre plan.
- **Les reports du § 22** : la borne `ready_at`, le nom de l'auteur dans la
  frise, et le fait au journal d'un arrêt constaté.

## 32. Le doublon découvert le matin (Hugo, 2026-11-29) — l'emporte sur le § 30 S2

Hugo, le 2026-11-29 : « le scénario c'est : ils s'en sont rendu compte le
matin », et « ils ont peut-être pas emballé ni livré ». Le cas courant d'un
doublon, c'est donc une commande **produite** (inscrite à l'arrêt du plan la
veille), souvent **ni colisée ni livrée**, découverte le jour même. Les
pièces sont là, fraîches.

### Ce que l'équipe n'a pas à dire

Elle n'a pas à dire si la commande a été produite, colisée ou livrée. Le
système le lit (l'inscription au fournil, la feuille de colisage, le retrait),
et l'aperçu l'affiche avant de proposer : « pas encore produite », « produite,
pas colisée » ou « colisée le … ». C'est le champ `workshopStage` de l'aperçu,
informatif : il n'entre pas dans `seen`.

### Ce que devient la marchandise : selon le jour

| Jour de service         | La marchandise                                                                                                                                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| aujourd'hui, ou à venir | **rendue à la réserve**, comme le retrait existant : les contenants sont annulés et leurs lignes reviennent. Les pièces d'un bac fermé aussi. La boutique ou le stock du jour la reprennent par les gestes existants |
| passé                   | **mise de côté** (`packed` → `missing`, § 30 S2) : la réserve d'un jour passé ne sert plus                                                                                                                           |

- La règle vaut pour les trois causes.
- **Le jour se juge à la validation**, sous le verrou et au `Clock`. Une
  proposition faite la veille et validée le lendemain matin met donc la
  marchandise de côté.
- L'aperçu dit ce qui arrivera, par le champ `goods` (`returned_to_stock` ou
  `set_aside`).

### Les sorties existent

Le matin, le doublon peut être dans un bac chargé ou sur une tournée prévue.
V1 le refuse, et la sortie existe dans la livraison : décharger le bac
(`unload-delivery-bin`), retirer l'arrêt (`remove-delivery-stop`). La phrase du
refus nomme ces gestes tels que l'écran de la livraison les appelle.

### Ce qui reste ouvert, pour plus tard

- **La validation à deux le matin.** Une proposition attend un second
  validateur, alors que la tournée part dans l'heure. Faut-il un chemin plus
  court pour le jour même (par exemple : le doublon pas encore colisé, rendu
  au stock, sans argent encaissé, sans validation) ? Non tranché.
- **Envoyer les pièces en boutique d'office**, plutôt que de les rendre à la
  réserve et laisser l'équipe le faire. Non tranché.

## 33. P6, le livré corrigé, précisé (2026-11-29, à contredire)

Ce paragraphe précise R3 (§ 13.3) tel que le § 18 B1 l'a révisé : son propre
agrégat et sa propre table, jamais une décision de départ. Fichiers ouverts le
2026-11-29 :

- `delivery-notes/domain/services/departing-source.ts` ;
- `delivery-notes/application/services/order-billing-closer.ts` ;
- `delivery-notes/domain/entities/delivery-note.ts` ;
- `orders/domain/ports/shortfall-decision.reader.ts` ;
- `orders/infrastructure/prisma-order-billing.repository.ts`.

### En simple

Un client a reçu moins que son bon de livraison ne le dit, et personne ne l'a
saisi au départ. L'équipe dit ce qui est vraiment parti. Le bon remis prend
une nouvelle version, et la facture suit cette version. Comme tout geste qui
change un montant, il passe par une proposition qu'une autre personne valide.

```mermaid
flowchart LR
  P["Proposer<br/>les quantités vraiment parties"] --> V["Valider<br/>par un autre"]
  V --> B["Le bon remis<br/>version + 1"]
  B --> S["Le solde<br/>suit la somme des bons"]
  S --> F["La facture<br/>prend le solde corrigé"]
```

### Ce que le code fait déjà, et où la correction s'insère

- **Le solde suit les bons quand la commande est « partielle »**
  (`OrderBilling.settlementOf`). Sinon, il recopie les totaux de la commande.
  `partial` vaut vrai dès qu'une décision de départ existe
  (`prisma-order-billing.repository.ts`, `shortfallDecisions.take(1)`).
- **Les trois écrivains du bon** (le suivi, le réconciliateur, la prévision)
  lisent la décision du rang 1 par `ShortfallDecisionReader.decidedFor` et
  réécrivent le bon par `departingSourceOf(order, decision)`.
- **Un bon remis ne change plus.** Seul `completeTermsFrom` remplit un
  en-tête vide. `OrderBillingCloser` est l'unique écrivain du solde
  (`closeLocked` à la remise, `repair` pour le réconciliateur), et il ne
  corrige rien sur une commande engagée.

### Le modèle

- **L'agrégat `DeliveredCorrection`**, dans `lafoliecoffee/orders/`, et sa
  table `order_delivered_correction`. Ses colonnes :
  - `order_id`, avec une clé étrangère vers `orders` ;
  - `departing` (jsonb : `[{ sku, quantity }]`), au format de
    `DecidedDeparture.departing` ;
  - `adjustments` (jsonb), figés comme ceux d'une décision ;
  - `reason_code`, `reason`, `recorded_by_staff_id`, `recorded_at`,
    `proposal_id` ;
  - `replaced_at`, `replaced_by_id`.
    Une seule correction vivante par commande : un index unique partiel où
    `replaced_at IS NULL`. La refaire écrit une ligne neuve et marque l'ancienne
    remplacée, et seulement tant que la commande n'est pas engagée.
- **Elle produit un `DecidedDeparture`**, la même forme qu'une décision.
  `ShortfallDecisionReader.decidedFor` rend **la décision ou la correction**
  du rang 1 : les trois écrivains et le contrôle du réconciliateur
  l'appliquent sans le savoir. Une commande ne porte jamais les deux : le
  geste refuse une commande qui a une décision de départ, et une décision de
  départ ne peut plus naître après la remise.
- **`partial` compte la correction** : le dépôt du solde lit
  `shortfallDecisions` **ou** une correction vivante. C'est le seul endroit
  où le solde apprend qu'elle existe.
- **Le bon remis gagne une transition** : `DeliveryNote.correctAfterHandover(source)`.
  Elle ne vaut que sur `handed_over`, garde `handedOverAt` et `receivedOn`,
  réécrit lignes et en-tête, et fait monter la version du contenu. La cause
  `corrected_after_handover` s'ajoute au CHECK
  `delivery_note_version_cause_known`, par une migration neuve, et à
  `DELIVERY_NOTE_VERSION_CAUSES` dans `packages/contracts`. Un papier déjà
  imprimé est marqué à réimprimer, par la règle existante.
- **Le solde se corrige par une porte publique** d'`OrderBillingCloser`,
  `correctLocked(orderId)`. Elle tourne dans l'unité de l'appelant, sous le
  verrou de la commande, et passe par `correctBilling`. Elle **lève** si
  l'écriture n'a pas lieu sur une commande engagée, pour que le bon ne monte
  jamais de version sous un solde resté faux. Le JSDoc « les deux seuls
  écrivains » se réécrit : ils sont trois.

### Le geste

Le port `DeliveredCorrectionDesk` est publié par les commandes, comme
`ObservedOrderClosure`, et a deux méthodes : `preview(orderId, departing)` et
`close({ orderId, departing, reasonCode, reasonText, staffUserId, intent, seen })`,
scellé par `runSealed`.

**L'ordre, dans une seule unité de travail** :

1. Verrouiller la ligne `orders`.
2. Relire la commande, son bon vivant de rang 1 et son engagement.
3. Juger `seen`.
4. Écrire la correction.
5. Appeler `correctAfterHandover` sur le bon.
6. Corriger le solde par `correctLocked`.
7. Publier `order.delivered_corrected`, un fait neuf avec son contrat, qui ne
   se présente jamais comme un départ incomplet.

Aucun appel réseau, aucun Stripe : la v1 est au compte seulement.

**`seen` et l'aperçu** passent par une seule fonction pure,
`deliveredCorrectionOutcomeOf(source, currentNote, departing)`, qui rend
`{ billableBeforeCents, billableAfterCents, lines }` à partir de
`departingSourceOf` et de `DeliveryNoteTerms`, les arrondis mêmes du bon. La
comparaison porte sur les deux totaux.

**Les refus** :

- la commande n'est pas remise (`fulfilled`), ou elle n'a pas de bon remis de
  rang 1 ;
- elle a un envoi de rang supérieur à 1 (un reliquat) : hors v1 ;
- elle est engagée : « Déjà facturée : émettre un avoir » (P8) ;
- elle est payée par carte, ou porte un bon de fidélité : hors v1 (Q8) ;
- elle porte une décision de départ ;
- une quantité dépasse la commande (`DecisionOutsideOrderError`) ;
- rien ne change par rapport au bon remis ;
- tout est à zéro : c'est R5, l'annulation constatée, qui refuse elle-même
  une commande remise. La phrase le dit : « Rien n'est parti ? La commande a
  pourtant été remise : voyez avec la Supervision » ;
- les termes sont trop anciens pour être recomposés (`decidabilityRefusalOf`).

**Le client n'est pas prévenu par défaut** (Q6). Le bon v+1 se lit dans « Mes
commandes », et la facture le dira.

### Dans la validation à deux

Le geste `delivered_correction` entre dans `accounting_adjustment_proposal`
(CHECK du geste élargi, schéma Zod de `payload` et de `seen`). L'écran montre
le bon remis et le bon corrigé ligne à ligne, avec les deux totaux.
L'écart `packed_differs_from_note` du pointage, quand il existera, est
**expliqué** par une correction.

### Tests

- **Domaine** :
  - `correctAfterHandover`, qui refuse tout autre état que remis ;
  - `deliveredCorrectionOutcomeOf`, sur une commande TTC exacte et une
    commande HT ;
  - le remplacement d'une correction.
- **Application** : chaque refus, et `seen` différent.
- **E2e** :
  - une commande au compte remise, corrigée de 2 sur 5 : la version du bon
    passe à + 1, le solde descend, la ligne d'encaissement suit, et la
    facture du mois porte le montant corrigé ;
  - la refaire avant la facture : le solde suit la seconde ;
  - une commande engagée : refus, et rien n'a bougé ;
  - le réconciliateur, rejoué après : il ne trouve aucun écart et ne
    réécrit rien.

## 34. Contredit (`vitruve`, 2026-11-29) — l'emporte sur le § 33

Vérifié à la main le 2026-11-29 :

- `billable-invoice-order.mapper.ts` calcule lui-même « partiel »
  (`shortfallDecisions.take(1)`) et ne prend les lignes des bons que dans ce
  cas, ou quand il y a plus d'un bon ;
- `decidabilityRefusalOf` rend `not_confirmed` pour tout statut autre que
  `confirmed` (`shortfall-decidability.ts`).

### B1 — une seule définition de « le solde suit les bons »

La règle « partiel » existe en **deux copies** : le dépôt du solde
(`prisma-order-billing.repository.ts`) et le mapper de la facture
(`billable-invoice-order.mapper.ts`). La phrase du § 33 qui parlait du
« seul endroit » était fausse.

Une corrigée qui ne serait lue que par le solde donnerait une facture à
5 articles et un total à 3 : `assertTotals` lèverait, et rien ne serait
émis. Donc :

- **Un seul fragment de sélection et une seule fonction**, publiés par les
  bons de livraison : `SETTLES_ON_NOTES_SELECT` (la décision de départ, et la
  correction vivante) et `settlesOnNotesOf(row)`. Le dépôt du solde et le
  mapper de la facture les lisent tous deux.
- **La règle du mapper** devient
  `fromNotes = settlesOnNotesOf(row) || row.deliveryNotes.length > 1`.
- **L'e2e vérifie les LIGNES de la facture** (3 articles, pas 5) et la
  ventilation, pas seulement le total.

### B2 — les parts de remise se réécrivent avec le bon

Les parts `delivery_note_discounts` ne s'écrivent qu'une fois, à la remise
(`skipDuplicates`). La facture et le bon client les lisent.

- **Une méthode neuve de l'écrivain des parts**,
  `replaceForNote(noteId, parts)`, appelée dans la même unité que
  `correctAfterHandover`.
- Elle n'est atteinte que sur une commande non engagée. Si une ligne qui la
  référence empêche le remplacement (clé étrangère en RESTRICT), c'est une
  incohérence : elle lève une `TechnicalError`.
- **Un e2e avec une remise de panier** vérifie les parts de la facture et du
  bon v+1.

### B3 — le juge des termes seuls

`decidabilityRefusalOf` refuse toute commande remise. Le geste appelle un juge
**exporté**, `termsRefusalOf` (le bon de fidélité, les termes trop anciens),
sans la garde du statut.

### Les sérieux, et ce qui change

| Objection                                                                           | Ce qui change                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Carte refusée » laisse passer `shop_till`, `offered`, `in_house`, `free` et `due` | Le refus s'écrit **en positif** : seul le régime `account` est admis. Un `in_house` a un récapitulatif mensuel qui fige la version du bon                                                                                                                                                                                                                                                                         |
| Le devis de période                                                                 | Une commande rangée dans un devis en attente est **refusée**, et le refus nomme le devis (`QuotedOrdersReader.awaitingQuoteOf`). Sinon l'engagement du client public porterait l'ancien montant                                                                                                                                                                                                                   |
| La colonne `adjustments` copiait ce qu'une décision ne copie pas                    | **Retirée.** La correction ne garde que `departing`, et les ajustements se relisent sur la commande par `FROZEN_ADJUSTMENT_SELECT`, comme pour une décision                                                                                                                                                                                                                                                       |
| Le geste dans `orders/` crée un cycle de modules                                    | **Tout vit dans `delivery-notes/`** : l'agrégat `DeliveredCorrection`, sa table `delivery_note_correction`, le guichet `DeliveredCorrectionDesk` et la fonction pure. Les trois écrivains du bon y passent par une seule entrée, `DepartureSources.of(orderIds)`, qui rend « la décision ou la correction » et lève une `TechnicalError` si une commande porte les deux. `ShortfallDecisionReader` garde son sens |
| Des refus sans sortie                                                               | Chaque refus dit vrai. Pour une commande engagée : « Elle est déjà facturée, relevée ou prélevée : l'avoir émis par l'équipe n'existe pas encore. Rien n'a été corrigé. » Pour tout à zéro, une décision de départ ou un reliquat : « Aucun geste ne corrige ce cas aujourd'hui : voyez avec la comptabilité. »                                                                                                   |
| Le remplacement, mal ordonné en SQL                                                 | La ligne neuve porte `replaces_id` (clé étrangère, unique). L'ancienne ne reçoit que `replaced_at`, dans l'ordre UPDATE puis INSERT                                                                                                                                                                                                                                                                               |
| Un article absent devient « rien n'est parti »                                      | Le schéma de la saisie exige **chaque article de la commande, une fois et une seule**. Un article oublié ou doublé est refusé avant tout calcul                                                                                                                                                                                                                                                                   |
| L'irréversibilité                                                                   | Dite : la cause `corrected_after_handover` et le fait `order.delivered_corrected` sont des valeurs écrites. Après l'engagement, rien ne se défait tant que P8 n'existe pas                                                                                                                                                                                                                                        |

### Mineurs repris

- **`DELIVERY_NOTE_VERSION_CAUSES`** vit dans
  `delivery-notes/domain/services/delivery-note-version.ts`, et le contrat
  porte `deliveryNoteVersionCauseSchema`
  (`packages/contracts/src/delivery-note-sheet.ts`). Les deux changent, d'où
  `pnpm test` à la racine.
- **L'alerte « à réimprimer »** ne vaut que pour le poste de colisage. Elle
  ne sert à rien sur un bon remis : la correction ne la déclenche pas, et le
  bon v+1 se lit dans « Mes commandes ».
- **Les bons nés avant le 2026-11-25** n'ont aucune version figée : leur
  contenu d'origine manquera à l'historique. C'est dit dans le JSDoc du
  geste.
- **La couverture des purges** : la clé étrangère neuve entre dans
  `dev/seeding/reset-coverage.ts`, `scenario/purge/purge-coverage.ts` et
  `commerce.purge.ts`.
- **La validation à deux passe par un registre d'exécuteurs par geste**
  (`AdjustmentGestureExecutor`), pas par un `switch`. Demandé au chantier de
  V2, en cours. P6 ajoute son exécuteur.
- **Le pointage tombe dans la seconde unité de la validation**, de façon
  synchrone (V2), et pas seulement par l'abonné du solde corrigé.
- **`orders.received_on` différent du `receivedOn` du bon** : refus
  (incohérence), pour que la correction ne déplace jamais la période de
  facturation.

### Ce qui reste non vérifié, à ouvrir au bâti

- Le chemin exact de `goodsHtCents` dans la facture.
- Les points de fidélité d'une commande au compte : sur quel montant ils
  sont crédités, et s'ils doivent suivre la correction.
- Ce que « Mes commandes » affiche : les totaux de la commande, ou ceux du
  bon.

**Ouvert au bâti (2026-11-29)** :

- **`goodsHtCents`** : les lignes de la facture viennent des bons remis dès
  que `settlesOnNotesOf` le dit (`billable-invoice-order.mapper.ts`), sont
  agrégées (`aggregateInvoiceLines`), et la marchandise de chaque taux est
  leur somme (`invoice-dossier.ts` → `invoiceVatBreakdown`, `@lfd/money`).
  `assertTotals` compare les deux. Une correction passe donc par le bon v+1 :
  l'e2e le vérifie (3 articles, aucun écart du dossier).
- **Les points de fidélité** : `COMPLETED_WHERE`
  (`prisma-completed-order.reader.ts`) exige `payment_status = paid`, qu'une
  commande au compte n'atteint jamais (elle reste `not_required`). Elle ne
  rapporte aucun point, et la correction n'a rien à faire suivre. Si elle en
  rapportait un jour, le crédit lit les `billable_*`, qui suivent déjà la
  correction.
- **« Mes commandes »** (`GET orders/mine`, `GET orders/:id`,
  `prisma-order.reader.ts`) affiche les totaux de la COMMANDE, pas ceux du
  bon : après une correction, le client lit sa commande entière, le bon v+1
  dans ses documents, et la facture corrigée. C'est déjà le cas d'un départ
  incomplet décidé ; rien n'a été changé ici.

## 35. P7 et P7b, le complément et le remplacement, précisés (2026-11-29, à contredire)

Ce paragraphe précise R4 (§ 13.4) et R7 (§ 13.4 bis), avec les choix du § 24 (Q7 et Q9), le mineur du § 26 (le prix au jour de la livraison d'origine) et P6 tel que le § 34 l'a révisé. Là où il en diffère, il l'emporte sur eux. Fichiers ouverts le 2026-11-29 :

- `orders/application/services/order-drafting.service.ts`, `order-composition.service.ts`, `pricing-context.service.ts`, `order-line-pricing.service.ts`, `staff-order-placement.ts`, `staff-order-preparation.ts`, `staff-settlement-refusal.ts`, `order-plan-gate.service.ts` ;
- `orders/application/commands/place-order-for-customer.{command,handler}.ts`, `staff-placement-intent.ts`, `mark-order-fulfilled.handler.ts` ;
- `orders/domain/entities/order.ts`, `order-priced-draft.ts`, `order-amount-guards.ts`, `order-billing.ts` ;
- `orders/domain/value-objects/order-supply.ts`, `orders/domain/services/order-supply-rules.ts`, `price-basket.ts`, `basket-pricing-context.ts`, `settlement-regime.ts` ;
- `orders/infrastructure/plan-filter.ts`, `prisma-order.repository.ts` ; `orders/backorder/application/backorder-placement.ts`, `orders/backorder/domain/services/backorder-replay.ts` ;
- `pricing/application/pricer.ts`, `pricing/application/pricing-caller.ts`, `pricing/domain/price-epoch.ts`, `orders/domain/errors/dated-public-price.error.ts` ;
- `dev-toolbox/gates/price-door.mjs`, `dev-toolbox/gates/dated-decisions.mjs` ;
- `delivery-notes/domain/entities/delivery-note.ts`, `delivery-notes/domain/services/delivery-note-alignment.ts`, `undelivered-lines.ts`, `delivery-note-version.ts`, `delivery-notes/application/services/delivery-note-follower.ts`, `order-billing-closer.ts` ;
- `accounting/infrastructure/billable-order-criterion.ts`, `prisma-monthly-invoicing.reader.ts`, `accounting/domain/services/monthly-invoicing.ts`, `invoice-issuance-blockers.ts`, `invoice-dossier-history.ts`, `accounting/application/services/account-order-settling.ts` ;
- `accounting/adjustments/application/gestures/*.ts`, `domain/entities/accounting-adjustment.ts`, `infrastructure/prisma-flow-rate.reader.ts` ;
- `platform/intent/once-per-intent.ts`, `platform/database/unit-of-work.ts` ;
- `prisma/schema/public/orders.prisma`, `order-discounts.prisma`, `backorder.prisma` ; les migrations `20261102100000_d_ou_vient_la_marchandise` et `20260928140000_la_version_par_journee`.

### En simple

Un client a reçu un article de plus que son bon, ou un article à la place d'un autre, et personne ne l'a saisi. L'équipe le constate après coup. L'article en plus devient une **petite commande à part**, liée à la commande d'origine, remise **le même jour qu'elle**, au prix que le client payait ce jour-là, sans frais de port. Elle part sur **la même facture**. Un remplacement fait les deux à la fois : le bon d'origine baisse de l'article manquant, et le remplaçant entre par un complément, jamais plus cher que l'article remplacé. Comme tout geste qui change un montant, il passe par une proposition qu'une autre personne valide. Rien n'est fabriqué, rien n'est colisé, le client ne reçoit pas d'e-mail.

```mermaid
flowchart LR
  P["Proposer<br/>l'article en plus, ou le remplacement"] --> V["Valider<br/>par un autre"]
  V --> C["Un complément<br/>remis le jour de l'origine"]
  V -->|"remplacement"| B["Le bon d'origine<br/>version + 1"]
  C --> F["La même facture<br/>sans frais de port"]
  B --> F
```

### 1. Par où passe le complément : ni la passation de l'équipe, ni un prix calculé ailleurs

**Ce que la passation de l'équipe ferait, et pourquoi chaque point est faux après coup :**

| Ce que fait la passation                                            | Où                                                                                      | Ce que ça ferait au complément                                                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| relit l'appartenance de l'acheteur aujourd'hui                      | `staff-order-preparation.ts:66`                                                         | refuse si l'acheteur a quitté la société depuis la livraison                                                                                                          |
| décide le payeur à l'instant de la passation                        | `order-drafting.service.ts:226-234`, `424-429`                                          | un autre payeur, donc une autre facture, si le suivi de facturation a changé                                                                                          |
| décide la provenance (`planned` ou `shelf`)                         | `order-drafting.service.ts:237-242`                                                     | rien qui dise « constatée après coup »                                                                                                                                |
| oppose l'arrêt du plan, puis « jour même »                          | `order-drafting.service.ts:247-249`, `325-337`, `order-plan-gate.service.ts:51-58`      | un jour passé sans plan arrêté est refusé (`SameDayOrderClosedError`)                                                                                                 |
| oppose l'heure limite et **dépense la dérogation** du client        | `order-drafting.service.ts:346-358`, `397-421`                                          | un jour passé est trop tard, ou brûle une dérogation qui ne sert à rien                                                                                               |
| tarife sans instant, aux promotions, au franco et à la zone du jour | `pricing-context.service.ts:145-148`, `292-299`, `339-365`, `380-382`                   | prix du jour et non du jour de livraison, frais de port, fenêtre de retrait jugée aujourd'hui                                                                         |
| juge les opérations datées à l'horloge                              | `order-composition.service.ts:127-132`                                                  | refuse une opération close depuis                                                                                                                                     |
| fige les CGV en vigueur aujourd'hui                                 | `order-drafting.service.ts:304`, `432-434`                                              | d'autres CGV que celles de la vente                                                                                                                                   |
| juge le crédit du compte aujourd'hui                                | `staff-order-placement.ts:286-296`                                                      | refuse un fait déjà accompli si le crédit a été retiré depuis                                                                                                         |
| tient la journée au fournil, et reçoit « hors plan »                | `staff-order-placement.ts:216`, `order-drafting.service.ts:375-382`, `order.ts:564-569` | prend le verrou d'une journée de production pour une marchandise déjà partie                                                                                          |
| publie `commerce.order_placed`                                      | `staff-order-placement.ts:227`                                                          | e-mail « commande passée » (`send-order-placed-mail.handler.ts:63`), rattachement au transfert (`attach-on-order-placed.handler.ts:14-28`), localisation de l'adresse |
| publie `OrderPlacedEvent`                                           | `staff-order-placement.ts:156-166`                                                      | journal de croissance, alertes, avis au compte principal (abonnés trouvés par recherche, contenus à ouvrir au bâti)                                                   |

**Décision : un chemin neuf dans `orders/`, qui garde l'agrégat et la porte du prix, et rien de la passation.**

- **L'agrégat chiffre**, comme toujours : `Order.draft` reçoit un `PricedDraftInput` et appelle lui-même `priceBasket` (`order-priced-draft.ts:52-66`, `order.ts:182-196`). Aucune somme n'est faite hors de l'agrégat.
- **Une fabrique nommée**, `Order.supplement(input, origin)`, qui appelle la même composition puis pose les invariants du complément :
  - la provenance `after_the_fact` (§ 3) ;
  - le port offert, par `offerDelivery()` (`order.ts:502-514`), qui vérifie qu'aucun port n'est facturé — c'est le mécanisme du reliquat (`backorder-placement.ts:28-36`) ;
  - le règlement différé, par `deferPayment()` (`order.ts:522-524`) ;
  - un total strictement positif (sinon le régime serait `free`, pas `account` : `settlement-regime.ts:62-63`) ;
  - une saisie d'équipe (`placedByStaffId` non nul) et une journée.
- **L'entrée est recopiée de l'origine**, jamais relue au présent :
  - la société, le payeur (`billedCompanyId`), le principal, l'acheteur (`placedByUserId`) ;
  - l'acheminement figé (`fulfillment`), l'acheminement convenu (`agreed`), la journée demandée ;
  - les CGV figées, le mode de TVA du port, l'engagement budgétaire (numéro et code service) ;
  - la langue reste `null` : une saisie de l'équipe n'en porte pas (`order-amount-guards.ts:53-55`).
- **Le contexte de chiffrage est construit par le chemin neuf** : les lignes tarifées (§ 2), leur classement (`OrderLineClassificationReader`), la route de l'origine avec le seuil du franco à 0, **aucune promotion**, aucun rejeu, aucune surtaxe (`lateFee: null`).
- **Ce qu'il contourne, et comment la porte reste fermée au client :**
  - l'heure limite, la dérogation, les limites d'article (« la capacité ») : le verdict n'est pas appelé ;
  - le plan arrêté et « jour même » : la journée n'est ni lue ni tenue ;
  - le minimum de commande : il est déjà levé pour l'équipe (`order-line-pricing.service.ts:362`, `staff-order-preparation.ts:83`) ;
  - les frais de port, le franco et les promotions : route figée, seuil à 0, aucune promotion ;
  - **le client n'atteint jamais ce chemin** : seule `Order.supplement` produit `after_the_fact` ; `ShelfCircuit.decide` et `staffSupplyOf` ne la rendent jamais (`order-supply-rules.ts:54-66`) ; le schéma que l'écran de l'équipe envoie, `staffOrderSupplySchema`, **ne change pas** (`packages/contracts/src/order.ts:1462`) ; la base exige une saisie de l'équipe et le lien à l'origine (§ 3 et § 6).

### 2. Le prix au jour de la livraison d'origine : la lecture datée existe

- **Elle existe, par la porte** : `OrderLinePricing.resolve(lines, parties, caller, at?)` (`order-line-pricing.service.ts:119-127`) passe `at` à `Pricer.load` (`order-line-pricing.service.ts:405-418`). La porte décide l'époque une fois (`pricer.ts:149-157`, `price-epoch.ts:69-71`) :
  - les décisions rangées sont relues à leur date ;
  - le prix d'entrée est rescellé sur l'historique canonique (`pricer.ts:200-222`) ;
  - le cache des matériaux est contourné (`price-epoch.ts:30-34`).
- **`lint:price-door` est tenu** : le complément passe par `OrderLinePricing` puis `Pricer`, jamais par `LoadedPricer` ni `PricingMaterialsLoader` (`price-door.mjs:48-53`).
- **`lint:dated-decisions` est ce qui rend cette lecture juste** : toute famille de matériaux porte une fenêtre, sans exception (`dated-decisions.mjs:3-10`, `57-61`).
- **Ce qui change dans la doctrine, et doit être écrit** : aujourd'hui, aucun chemin qui écrit ne passe d'instant :
  - `order-line-pricing.service.ts:291-300` : « Le checkout ne le passe jamais […] ouvrirait la porte à une commande passée « hier » » ;
  - `pricing-context.service.ts:145-148` ;
  - `dated-public-price.error.ts:9-12`.

  Le complément est **le premier chemin qui écrit avec un prix daté**. C'est voulu (§ 26), et il doit être unique et nommé :
  - une méthode à part, `OrderLinePricing.resolveDeliveredOn(lines, parties, deliveredAt)`, appelée par le seul chemin du complément ;
  - les trois JSDoc ci-dessus se réécrivent pour le nommer ;
  - un test d'application vérifie que l'instant passé est `handedOverAt` de l'origine ;
  - une étiquette neuve de la sonde, `adjustment`, dans `PricingCaller` (`pricing-caller.ts:19-20`) : la sonde ne doit pas compter ce chemin sous `checkout`.

- **L'instant** : `orders.handed_over_at` de l'origine. Le tarif convenu (QD8) est jugé sur `{ payeur de l'origine, journée de l'origine }` (`order-line-pricing.service.ts:345`, `457-475`).
- **Ce que la lecture datée refuse, et qui devient un refus du geste** :
  - une clientèle publique (`order-line-pricing.service.ts:322-326`) ;
  - un article sans trace à cette date (`pricer.ts:212-216`) ;
  - leurs messages actuels ne disent pas une sortie du geste. Le geste les traduit (§ 8).
- **Ce qui reste lu au présent**, et qui est assumé :
  - le catalogue (article connu, réservé, à la carte du site) ;
  - le classement ;
  - la clientèle du lecteur (`billingViewer`, `order-line-pricing.service.ts:270-276`).

  À vérifier au bâti : une société dont le statut a changé depuis la livraison.

- **Les paliers se jugent sur la quantité du complément seul**, pas sur origine plus complément. Voir les points non tranchés.

### 3. La provenance `after_the_fact`

- **Le type** : `ORDER_SUPPLIES` gagne `after_the_fact` (`order-supply.ts:15`), et `OrderSupplyDecision` gagne la variante `{ supply: "after_the_fact" }` (`order-supply.ts:53-59`).
- **Les ternaires deviennent des `switch` exhaustifs** (règle du § 30, S1) : `supplyMarkOf` (`order-supply.ts:80-82`) et `ensureSupplyFits` (`order-supply-rules.ts:27-42`). `ensureSupplyFits` exige, pour `after_the_fact`, une saisie de l'équipe et une journée.
- **La base** :
  - `ALTER TYPE "OrderSupply" ADD VALUE 'after_the_fact'`, seul dans sa migration (enum `orders.prisma:76-81`) ;
  - 🔴 **le CHECK `orders_shelf_is_dated_pickup` doit être réécrit** : il est écrit `"supply" = 'planned' OR (retrait daté)` (`20261102100000_d_ou_vient_la_marchandise/migration.sql:32-35`), donc il refuserait un complément livré à la porte. Il devient `"supply" <> 'shelf' OR (…)`, dans une migration neuve qui le retire puis le repose ;
  - un CHECK neuf `orders_after_the_fact_shape` : `supply <> 'after_the_fact' OR (placed_by_staff_id IS NOT NULL AND delivery_offered AND requested_delivery_date IS NOT NULL AND payment_status = 'not_required')`.
- **Pas de fournil, pas de transport, pas de colisage, sans rien toucher** : tout lecteur de production ou de transport filtre sur `supply = 'planned'` (`plan-filter.ts:86-88`, `production-plan.ts:95`). Le complément en sort comme une commande sur stock.
- **Les lecteurs en TypeScript qui testent `"shelf"`** (relevés par recherche). Chacun est relu et son test devient un `switch` ou un prédicat nommé :
  - `cancellation/application/services/observed-order-closing.ts:146` ;
  - `application/services/order-workshop-withdrawal.ts:61` ;
  - `application/services/order-cutoff-notice.service.ts:52` ;
  - `application/services/foreseen-late-fee.service.ts:36` (`!== "planned"`, déjà juste) ;
  - `domain/services/shelf-circuit.ts:116`, `139` ;
  - `domain/services/day-supervision.ts:77`, `application/queries/get-day-supervision.handler.ts:71` ;
  - `revision/application/services/order-revising.service.ts:165`, `276`, `377` ;
  - `revision/application/commands/propose-card-increase.handler.ts:183` ;
  - `revision/application/services/order-revision-recording.ts:61` ;
  - `domain/entities/order.ts:554`.

  La plupart sont inatteignables, puisqu'un complément naît remis et que révision et annulation refusent une commande remise. Le `switch` les rend sûrs quand même.

- **Les contrats** : `orderSupplySchema`, celui des vues (`packages/contracts/src/order.ts:1472`), gagne la valeur. `staffOrderSupplySchema` (`:1462`) ne la gagne pas. D'où `pnpm test` à la racine.
- **Le journal des journées** : l'insertion écrit une ligne `day_change` pour le jour passé (`20260928140000_la_version_par_journee/migration.sql:96-104`). Sans effet : « Il ne perd que des numéros d'affichage » (même fichier, l. 9-11).

### 4. Le bon de livraison naît remis, le jour de l'origine

Dans l'unité de travail du geste, après l'écriture de la commande, et par trois écrivains qui existent :

1. `OrderRepository.place(order)` (`prisma-order.repository.ts:101`) : la commande `placed`, ses lignes et ses remises.
2. `OrderRepository.markFulfilled(numéro, origine.handedOverAt, auteur, "manual", origine.receivedOn)` (`prisma-order.repository.ts:413-450`) :
   - remise et jour de réception partent dans le même `UPDATE` (la base refuse l'un sans l'autre, l. 440-444) ;
   - un `false` (rien écrit) est une incohérence, et lève une `TechnicalError`.
3. `DeliveryNoteFollowing.handOver(id du complément)` (`delivery-note-follower.ts:44-47`) :
   - l'aligneur crée le BL-1 par `planFromOrder` puis `handOver(handedOverAt, receivedOn)` (`delivery-note-alignment.ts:157-172`, `230-242`, `271-285`) ;
   - c'est le chemin écrit pour un « BL né hors plan » (`delivery-note.ts:132-133`), et celui que la remise emprunte déjà (`mark-order-fulfilled.handler.ts:110-112`) ;
   - puis `closeLocked` pose le solde (`order-billing-closer.ts:72-81`) : `settledOn = receivedOn` pour une commande à un seul BL (`order-billing.ts:178-187`), la ligne d'encaissement s'aligne (`order-billing-closer.ts:171-195`, `account-order-settling.ts:6-10`), et `order.billing_settled` part.

**Ce qui ne part pas** : ni `order.fulfilled` (`OrderHandedOverEvent`), ni `commerce.order_placed`. Les abonnés de `order.fulfilled` trouvés par recherche (points de fidélité, croissance, colisage, facture carte) n'ont rien à faire d'un complément. Un seul fait neuf, `order.supplement_recorded`, avec son contrat.

**Pas d'attestation de retrait chez le retrait** : la remise est celle de l'origine. Mais le dossier de facturation nomme « les bons facturés sans aucun fait de retrait » (`invoice-dossier-history.ts:108-118`). Le complément y figurerait à tort. Le lecteur du dossier prend donc, pour un complément, la frise de son origine, avec la mention « complément constaté après coup ». Où le dossier lit les faits de retrait : à ouvrir au bâti.

### 5. La même facture : ce qui la garantit

La facture groupe par **payeur, mandat effectif et engagement budgétaire** (`monthly-invoicing.ts:130-142`, `209-229`), sur **le jour du solde** dans la fenêtre (`billable-order-criterion.ts:84-90`). Le complément part avec l'origine si et seulement si :

- **même payeur et même engagement** : recopiés de l'origine (§ 1). Le mandat effectif se lit par bon (`monthly-invoicing.ts:221`) ; même société, donc même mandat attendu. À vérifier au bâti.
- **même jour de solde** : `settled_on` du complément = `received_on` de l'origine = `settled_on` de l'origine. Ce dernier point n'est vrai que pour une origine à un seul envoi : le geste refuse donc un envoi de rang supérieur à 1.
- **l'origine est soldée** (`billable_total_cents` posé) : sinon elle attend son reste et ne part pas encore. **Refus.**
- **l'origine n'est pas engagée** : même règle que le solde (`order-billing-closer.ts:209-215`). Une facture déjà émise pour ce groupe et cette clôture n'est pas réémise, et ses bons arrivés depuis « attendent la facture de la période suivante » (`monthly-invoicing.ts:174-178`). **Refus.**
- **le pointage** : le complément est un bon neuf, « à pointer » s'il est soldé après la mise en service (§ 28). La trace sur l'origine fait retomber l'origine. Les deux se pointent ensemble avant l'émission.

### 6. Le lien à l'origine, et ce que voit le client

- **Une table, pas une colonne** : `order_supplement`, au schéma `public`, dans `orders/`. Le précédent est le reliquat, qui a sa table liant l'origine et la commande issue (`backorder.prisma:14-23`). Ses colonnes :
  - `order_id`, la clé primaire, clé étrangère vers `orders` (le complément) ;
  - `origin_order_id`, clé étrangère `RESTRICT` vers `orders` ;
  - `kind` (CHECK : `supplement`, `substitution`) ;
  - `proposal_id` (opaque, comme la trace) ;
  - `recorded_by_staff_id`, `recorded_at`, `reason_code`, `reason` ;
  - pour `substitution` seulement, tous ensemble par un CHECK : `replaced_sku`, `replaced_quantity`, `replaced_sale_unit`, `correction_id` (clé étrangère unique vers `delivery_note_correction`, la table de P6).

  Pourquoi pas la colonne de provenance (`OrderProvenance`, `order.repository.ts:32`) : il faut porter le remplacement, la correction et la proposition. Une colonne les éparpillerait.

- **« Un complément a son lien »** : un déclencheur de contrainte différé, sur le modèle de `order_discounts_match_order` (`order-discounts.prisma:7-9`), exige une ligne `order_supplement` pour toute commande `after_the_fact`, au `COMMIT`.
- **La couverture des purges** reçoit les deux clés étrangères (le § 34 nomme les trois fichiers ; à ouvrir au bâti). Le registre RGPD reçoit `recorded_by_staff_id`.
- **Le back-office** : la fiche de l'origine liste ses compléments, la fiche du complément nomme son origine. Précédent : `backorderOrigin` (`packages/contracts/src/admin-order-detail.ts:135`).
- **« Mes commandes »** : le complément est une commande à part, remise, avec « Complément de CMD-1042 », et « En remplacement de Baguette tradition ×2 » pour un remplacement. Le client ne voit aujourd'hui aucun lien de reliquat (seul l'admin le porte). Le contrat et le mapper côté client : à ouvrir au bâti.
- **Aucun e-mail** (Q6), comme P6 (§ 33). Pas de case « Prévenir le client » en v1 : aucun modèle n'existe.

### 7. P7b — le remplacement, en une seule unité de travail

**Où il vit** : dans `delivery-notes/`, avec P6 (§ 34 : « Tout vit dans `delivery-notes/` »). Les bons de livraison importent déjà les commandes (`order-billing-closer.ts:7-12`), l'inverse créerait un cycle. Le complément y est atteint par un **port que les commandes publient**, `DeliveredSupplementPlacing`, comme `ObservedOrderClosure`.

**Une seule intention, une seule unité.** La réclamation d'une intention se fait hors de toute transaction (`once-per-intent.ts:126-134`) : on n'imbrique pas deux `runSealed`. Le remplacement est donc scellé **une fois**, et appelle les moitiés de P6 et de P7 **dans son unité**, par leurs méthodes « sous le verrou de l'appelant ». Une unité imbriquée rejoint celle qui est ouverte (`unit-of-work.ts:51-66`).

```mermaid
sequenceDiagram
    participant S as Remplacement
    participant O as Commandes
    participant N as Bons de livraison
    S->>O: tarifer le remplaçant au jour de l'origine (hors verrou)
    S->>S: unité ouverte, verrou de l'origine
    S->>N: relire l'origine, recalculer la correction et le plafond
    S->>S: comparer à seen avant toute écriture
    S->>N: correction, bon d'origine version + 1, solde corrigé
    S->>O: complément écrit, remis, BL né remis, solde posé
    S->>S: lien, fait, intention scellée
```

- **La sortie** : la correction de P6 (§§ 33 et 34) sur la ligne remplacée. Ses refus s'appliquent tous : décision de départ, reliquat, bon de fidélité, termes trop anciens, devis de période, `received_on` incohérent.
- **L'entrée** : un complément (§§ 1 à 6), `kind = substitution`, lié à la correction.
- **Le plafond (Q9)** : le remplaçant ne coûte jamais plus que ce que la correction retire.
  - Il se calcule sur **la baisse du facturable de l'origine**, telle que la fonction pure de P6 la rend (`deliveredCorrectionOutcomeOf`), et non sur le prix catalogue de l'article remplacé. Une remise en pourcentage de l'origine est ainsi comptée, et le client ne paie jamais plus qu'avant.
  - Si le remplaçant coûte moins, rien ne change : il est facturé à son prix.
- **C'est une remise, ventilée par taux, par l'arithmétique existante** :
  - un **verdict neuf** de `priceBasket`, `ceiling` (montant et libellé), à côté de `lateFee` (`basket-pricing-context.ts:128-130`, `price-basket.ts:36-37`). « Ce qui dépend d'un jugement arrive en verdict » ;
  - il produit une remise de panier à montant fixe sur le complément, écrite dans `order_discounts` avec sa ventilation (`order-discounts.prisma:40-41`), puis dans les parts du bon (`delivery_note_discounts`, `order-discounts.prisma:96-122`). La facture et le bon la lisent déjà ;
  - **v1 : le remplaçant doit avoir le taux de TVA de l'article remplacé.** La remise est alors mono-taux, et le plafond tient en TTC comme en HT. Un taux différent est refusé, avec sa phrase ;
  - pas un prix unitaire forcé : la porte ne prend que des articles scellés par le catalogue (`pricer.ts:93-95`).
- **Le bon et la facture disent le remplacement** :
  - le bon d'origine v+1 imprime déjà « Non livré » (commandé moins livré, `undelivered-lines.ts:30-60`). `UndeliveredLine` gagne `replacedBy` (article, quantité, numéro du BL du complément), lu sur `order_substitution` : « Baguette tradition ×2 — remplacée par Pain de campagne ×2 (BL CMD-1050-1) » ;
  - le bon du complément porte « En remplacement de Baguette tradition ×2 (CMD-1042) » et, s'il y a lieu, la ligne de remise « Ramené au prix de l'article remplacé » ;
  - la facture porte les deux bons et la remise. Comment elle imprime une mention par bon : à ouvrir au bâti.
- **Refus propres** :
  - l'article remplacé n'est pas sur le bon remis, ou en quantité moindre ;
  - le remplaçant est l'article remplacé ;
  - aucun remplaçant ;
  - un taux de TVA différent ;
  - une baisse nulle du facturable (rien à plafonner).

### Le modèle, en résumé

- `orders.supply` gagne `after_the_fact`, avec deux CHECK (l'un réécrit, l'autre neuf).
- `Order.supplement(input, origin)`, fabrique de l'agrégat.
- `order_supplement`, avec son déclencheur différé.
- `BasketVerdicts.ceiling`, pour P7b seulement.
- `PricingCaller` gagne `adjustment`, et `OrderLinePricing.resolveDeliveredOn` est le seul chemin daté qui écrit.
- Le fait `order.supplement_recorded`.
- `UndeliveredLine.replacedBy`.
- **P7b dépend de P6, qui n'est pas bâti** : `DELIVERY_NOTE_VERSION_CAUSES` ne porte encore que `born`, `departure_decided` et `replanned` (`delivery-note-version.ts:7`).

### Le geste

**Le port `DeliveredSupplementDesk`** (P7), publié par les commandes, comme `ObservedOrderClosure` :

- `preview(originOrderId, lines)` : l'issue, ou le refus ;
- `close({ originOrderId, lines, reasonCode, reasonText, staffUserId, seen, intent })`, scellé par `runSealed` avec l'intention de la proposition (`proposal:<id>`, § 30 B1). Il rend `{ supplementOrderId, supplementOrderNumber }`, gardé au registre et relu au rejeu.

**Le port `DeliveredSupplementPlacing`** (les deux moitiés que P7b appelle) :

- `price(originOrderId, lines)` : hors verrou, la lecture datée ;
- `placeLocked(priced, ceiling, by, link)` : dans l'unité de l'appelant, l'origine déjà verrouillée.

**L'ordre de P7, dans une seule unité de travail** :

1. Hors unité : relire l'origine, juger les refus, tarifer au jour de l'origine, composer le complément en mémoire, comparer à `seen`. Une différence refuse sans rien toucher.
2. Verrouiller la ligne `orders` de l'origine.
3. Relire l'origine et son engagement, recomposer le complément avec les mêmes lignes tarifées, juger `seen` de nouveau.
4. `place`, `markFulfilled`, `DeliveryNoteFollowing.handOver` (§ 4).
5. Écrire `order_supplement`.
6. Publier `order.supplement_recorded`, puis sceller.

**L'ordre des verrous** : ligne `orders` de l'origine, puis la commande neuve, son BL et son solde. Le BL et le solde de l'origine viennent avant la commande neuve pour P7b. Il s'écrit dans `verrous-de-l-annulation.md`.

**Aucun appel réseau, aucun Stripe** : la v1 est au compte seulement.

### `seen`, par une seule fonction pure (§ 26)

- **P7** : `supplementOutcomeOf(origin, pricedLines)` construit le complément par `Order.supplement` (synchrone, sans port) et lit `order.amounts()` (`order.ts:419-427`). Elle rend `{ originOrderNumber, receivedOn, lines: [{ sku, quantity, unitPriceMillicents, vatRate }], totalHtCents, totalCents }`. La comparaison porte sur les deux totaux et les prix unitaires.
- **P7b** : `substitutionOutcomeOf(correctionOutcome, pricedLines)` appelle `deliveredCorrectionOutcomeOf` (P6), en tire le plafond, puis `supplementOutcomeOf` avec le verdict. Elle rend `{ correction: { billableBeforeCents, billableAfterCents }, supplement: { …, ceilingCents }, totalAfterCents }`. La comparaison porte sur les deux totaux de la correction, le total du complément et le plafond.
- **Le prix d'une date passée ne bouge pas** : une différence de `seen` vient de l'origine (corrigée, engagée, payeur changé). Le refus le dit : « La commande d'origine a changé depuis la proposition : rien n'a été écrit. Proposez de nouveau. »

### Les refus (chacun nomme le cas et la sortie, CLAUDE.md:319-321)

| Refus                                                                                                                   | La phrase, en substance                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| origine pas remise (`fulfilled`), sans `handed_over_at` ou sans `received_on`                                           | « La commande n'a pas été remise : enregistrez d'abord son retrait ou constatez son arrêt (Rattrapages). »                                                                 |
| origine à plus d'un envoi (reliquat)                                                                                    | « Aucun geste ne corrige ce cas aujourd'hui : voyez avec la comptabilité. » (la phrase du § 34)                                                                            |
| origine non soldée                                                                                                      | « Le solde de la commande d'origine n'est pas posé : lancez la réconciliation des bons, puis recommencez. »                                                                |
| origine engagée                                                                                                         | « Elle est déjà facturée, relevée ou prélevée : un complément partirait seul sur une autre facture, et l'avoir émis par l'équipe n'existe pas encore. Rien n'a été fait. » |
| régime autre que `account` (en positif, comme le § 34) : carte, caisse de la boutique, offerte, interne, gratuite       | « Hors v1 : seule une commande au compte reçoit un complément. »                                                                                                           |
| origine rangée dans un devis de période en attente (`QuotedOrdersReader.awaitingQuoteOf`, `quoted-orders.reader.ts:20`) | nomme le devis, et dit de l'accepter ou de le refuser d'abord                                                                                                              |
| origine elle-même un complément                                                                                         | « Hors v1 : complétez la commande d'origine. »                                                                                                                             |
| une proposition vit déjà sur l'origine                                                                                  | la `BusinessError` du § 29                                                                                                                                                 |
| aucune ligne, quantité nulle, article à options                                                                         | refusés par le schéma avant tout calcul (les options : hors v1)                                                                                                            |
| article inconnu, réservé, hors de la carte du site, hors du tarif convenu, unité ou pas de poids faux                   | les refus de la porte, tels quels (`order-line-pricing.service.ts:112-117`)                                                                                                |
| clientèle publique à la date de livraison                                                                               | « Le prix de ce client au <jour> ne peut pas être reconstitué : l'historique ne garde que le prix professionnel. Voyez avec la comptabilité. »                             |
| article sans trace de prix à cette date                                                                                 | « Le tarif de <article> au <jour> est inconnu. Voyez avec la comptabilité. »                                                                                               |
| société servie terminée                                                                                                 | le refus existant, qui nomme la société                                                                                                                                    |
| total nul                                                                                                               | « Rien à facturer : ce complément ne coûte rien. »                                                                                                                         |
| P7b                                                                                                                     | les refus de P6, et ceux du § 7                                                                                                                                            |

**Ce qui n'est PAS opposé**, puisque la marchandise est déjà partie :

- l'heure limite, la dérogation, les limites d'article ;
- le plan arrêté, « jour même », les opérations datées, les créneaux ;
- le crédit du compte aujourd'hui (`staff-settlement-refusal.ts`), l'appartenance de l'acheteur aujourd'hui.

### Dans la validation à deux

- **Deux gestes**, `supplement` et `substitution` :
  - CHECK `accounting_adjustment_proposal_gesture_known` et `accounting_adjustment_gesture_known`, élargis par une migration neuve ;
  - `ADJUSTMENT_PROPOSAL_GESTURES` (`packages/contracts/src/accounting-adjustment-proposal.ts:42-43`) et `AdjustmentGesture` (`accounting-adjustment.ts:9-15`).
- **Deux exécuteurs** dans le registre (`adjustment-gesture-executors.ts:31-54`), sur la forme de `ObservedCancellationExecutor` (`observed-cancellation.executor.ts:41-103`) :
  - `payloadSchema`, `seenSchema`, `reasonOf` (une liste par geste) ;
  - `preview` et `execute`, qui enveloppent les deux ports ;
  - `actViewOf` ;
  - `interrupts` rend toujours `false` : pas de prestataire. Les erreurs techniques reprennent seules (`execution-failure.ts:39-45`).
- **La proposition porte l'origine** (`order_id`). La trace aussi, avec `proposal_id`. Le complément n'a pas de trace propre.
- **Le taux** : le complément sort du dénominateur. `servedIn` (`prisma-flow-rate.reader.ts:60-64`) gagne `supply <> 'after_the_fact'` : c'est l'artefact d'un rattrapage, et l'origine porte déjà la trace.
- **Les routes**, sous `admin/accounting/adjustments/orders/:orderId/` :
  - `POST supplement/preview` et `POST substitution/preview` : des lectures, mais avec des lignes dans le corps ;
  - `POST supplement/proposal` et `POST substitution/proposal`, avec `@IntentKey()`.
- **L'écran** :
  - sur un bon du payeur dans sa clôture : « Un article en plus » et « Un article remplacé » ;
  - l'aperçu dit « au prix du <jour de livraison> », « sans frais de port » et, pour un remplacement, le plafond ;
  - « À valider » montre les lignes, les deux totaux et le bon d'origine avant et après.

### Tests

- **Domaine** :
  - `Order.supplement` : refusée sans équipe, sans journée, à total nul, avec un port facturé ; elle porte `after_the_fact`, le port offert et le règlement différé ;
  - `ensureSupplyFits` et `supplyMarkOf` en `switch` ;
  - `priceBasket` avec `ceiling` : sans effet sous le plafond, remise égale à l'excès au-dessus, ventilée ;
  - `supplementOutcomeOf`, `substitutionOutcomeOf` ;
  - `undeliveredOf` avec `replacedBy`.
- **Application** :
  - chaque refus du tableau ;
  - `seen` différent, hors verrou puis sous verrou ;
  - la lecture datée appelée avec `handedOverAt` de l'origine ;
  - ni `commerce.order_placed` ni `order.fulfilled` publiés ;
  - P7b : un échec de la moitié complément annule la correction (une seule unité) ;
  - le rejeu scellé rend le même complément.
- **E2e** :
  - une origine au compte livrée à la porte, complément proposé puis validé par un autre :
    - le complément est `fulfilled`, avec `handed_over_at` et `received_on` de l'origine ;
    - son BL-1 est né `handed_over`, son solde est posé, `settled_on` est celui de l'origine ;
    - **la facture du mois porte les deux bons, sans frais de port** (on vérifie les LIGNES, comme le § 34) ;
    - aucun e-mail en file ;
    - le plan du fournil et le transfert ne le voient pas ;
    - le taux ne le compte pas ;
  - le tarif changé après la livraison : le complément est au prix d'avant ;
  - l'origine engagée, la carte, le devis de période en attente : refus, rien n'est écrit ;
  - P7b, 5 baguettes dont 2 remplacées par 2 pains plus chers :
    - le bon d'origine passe en v+1, avec « remplacée par » ;
    - le complément porte la remise ;
    - total TTC après ≤ total TTC avant ;
  - P7b avec un remplaçant moins cher : pas de remise ; avec un autre taux : refus ;
  - deux validateurs concurrents : un seul complément ;
  - le réconciliateur, rejoué après : aucun écart ;
  - « Mes commandes » montre le lien.

### Ce qui n'est pas tranché (à ouvrir au bâti, ou à soumettre à Hugo)

1. **Les paliers et le même article** : le complément d'un article déjà sur l'origine est tarifé sur sa quantité seule, et peut sortir à un palier plus cher que sur le même bon. Autre voie : rejouer le prix figé de l'origine pour ces articles, comme le reliquat (`backorder-replay.ts:30-57`). Mais cela fait deux sources de prix. Non tranché.
2. **Les remises de panier de l'origine** (un pourcentage permanent du client) : proposé « aucune promotion » sur le complément. Le reliquat, lui, rejoue les pourcentages (`backorder-replay.ts:40-43`). À confirmer par Hugo.
3. **L'origine déjà facturée** : proposé un refus. Autre voie : laisser le complément partir seul sur la facture suivante, ce que l'émission ferait d'elle-même. Question pour Hugo et le cabinet (art. 289-I-3).
4. **La remise de plafond dans `order_discounts`, avec `promotion_id` NULL** : la colonne dit aujourd'hui « remise reprise d'avant L9 » (`order-discounts.prisma:26`). Les lecteurs de ce NULL, les colonnes de termes figés et le déclencheur `order_discounts_match_order` sont à relire. Une colonne `kind` serait plus franche.
5. **Le mandat effectif** du complément (`effectiveMandateOf`) : identique à celui de l'origine pour une même société ? Pas ouvert.
6. **La clientèle et le statut de la société au présent** (`billingViewer`), alors que le prix est daté : écart possible si le statut a changé. Pas vérifié.
7. **Le dossier de facturation** : l'endroit où il lit les faits de retrait, pour donner au complément la frise de son origine plutôt que « jamais remis ». Pas ouvert.
8. **Le contrat et le mapper de « Mes commandes »** côté client (`list-company-orders.handler.ts` et la fiche client) : pas ouverts.
9. **Les abonnés de `order.fulfilled` et de `OrderPlacedEvent`** : trouvés par recherche de noms, leurs corps pas ouverts. Le « ne pas publier » repose sur leurs noms et sur `send-order-placed-mail.handler.ts:63` et `attach-on-order-placed.handler.ts:14-28`, que j'ai ouverts. Les points de fidélité d'un complément restent ouverts, comme au § 34.
10. **Les lecteurs de `delivery_offered`**, qui le lisent aujourd'hui comme « issu d'un reliquat » : pas relus.
11. **Les arrondis du plafond** entre HT et TTC à taux égal (un centime) : à éprouver en e2e.
12. **L'écriture des parts de remise** (`delivery_note_discounts`) sur le chemin de création du BL par l'aligneur, et pas seulement par la remise ordinaire : pas vérifié.
13. **L'impression d'une mention par bon sur la facture** (« Complément de… », « En remplacement de… ») : pas ouvert.
14. **L'acceptation par `lint:import-cycles` et par la matrice des frontières** d'un port des commandes injecté dans `delivery-notes/` pour P7b : direction plausible (`order-billing-closer.ts:7-12`), mais la règle n'a pas été lue.
15. **P7b ne se bâtit qu'après P6**, qui n'existe pas encore dans le code.

### Tranché par Hugo (2026-11-29) — l'emporte sur les points 1 à 3 ci-dessus

Exemple : 10 croissants commandés, 12 livrés, personne ne l'a saisi.

1. **Le palier** : les 2 croissants en plus se paient au palier de la
   **quantité totale livrée** de l'article (12), et non au palier de 2. On ne
   facture jamais plus que si la commande avait été bien saisie.
2. **La remise habituelle du client** (un pourcentage permanent) s'applique
   au complément, comme le reliquat la rejoue.
3. **L'origine déjà facturée** : refus. Le pointage retient la facture, donc
   le cas ne devrait pas arriver. S'il arrive, on ne touche pas à la facture
   partie : la sortie est l'avoir, ou la contestation, après coup (P8). La
   phrase du refus le dit.

## 36. Contredit (`vitruve`, 2026-11-29) — l'emporte sur le § 35

Vérifié à la main le 2026-11-29 :

- `expectedOnWhere` (`orders/infrastructure/handover-order.query.ts`) ne lit
  pas `supply` ;
- `priceBasket` n'a qu'une source de remise de panier
  (`replay ?? discountOf(...)`, `price-basket.ts`).

### B1 — le complément ne doit apparaître dans aucune journée de terrain

Le § 35 affirmait que tout lecteur de transport filtre sur `planned`. C'est
faux côté livraison : la journée attendue (`expectedOnWhere`) ne lit pas la
provenance. Un complément à la porte entrerait dans « Proposer », dans la
composition des tournées, dans le dossier PDF et dans la vue des adresses.

- **`expectedOnWhere` exclut `after_the_fact`**, pour le comptoir comme pour
  la livraison. Le complément n'est jamais attendu : il est né remis.
- **Tous les lecteurs de `expectedOnWhere`** sont relevés au bâti, et chacun
  est couvert.
- **Deux e2e** : « Proposer » sur le jour de l'origine ne le place pas, et le
  comptoir ne le liste pas.

### B2 — la remise de plafond a sa sorte et sa place dans la chaîne

Avec la remise habituelle du client rejouée (arbitrage 2), le complément de
P7b porte au moins deux remises. Le chemin à plusieurs remises exige un
identifiant, et une remise sans promotion se fond dans la « remise client »
de la facture électronique.

- **`order_discounts` gagne une colonne `kind`** (`promotion`, `ceiling`),
  avec son CHECK. La facture donne au plafond **sa propre clé** et son
  libellé (« Ramené au prix de l'article remplacé »).
- **Le plafond est la dernière étape de `chainBasketDiscounts`**, après le
  rejeu. C'est un verdict de `priceBasket`, comme `lateFee`.

### Les sérieux, et ce qui change

| Objection                                                                                       | Ce qui change                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Le BL-1 naît remis » n'a pas de mécanisme : l'aligneur non strict compte un écart et continue | **Un `handOver` strict**, comme `followDecision`, qui lève si le BL n'est pas `created`. Jamais un complément soldé sans bon                                                                                                                                                                                                                                    |
| Le palier (arbitrage 1)                                                                         | **`LinePricingInput.tierQuantity`** : le lot se charge et se tarife à la quantité totale (celle du BL-1 remis de l'origine, plus le complément), et la ligne garde la quantité du complément. Même porte, même arithmétique. Les 10 croissants de l'origine restent tels qu'ils ont été facturés : la règle ne vaut que pour ce qui s'ajoute                    |
| L'instant du prix                                                                               | **L'instant de la passation de l'origine**, et non sa livraison, pour toutes les lignes du complément. C'est la règle de Hugo (« jamais plus que si la commande avait été bien saisie ») : une commande bien saisie aurait été tarifée à sa passation. Remplace « au jour de la livraison d'origine » (§§ 24 et 26)                                             |
| La remise habituelle (arbitrage 2)                                                              | **Comme le reliquat** : les remises de panier en pourcentage acquises sur l'origine sont rejouées, sans rejuger leur fenêtre. Les montants fixes ne sont pas rejoués. Les promotions de ligne et le pourcentage de la mercuriale entrent déjà dans le prix daté. Le § 35 disait « aucune promotion » : il faut lire « aucune promotion de panier jugée à neuf » |
| Un second assembleur du contexte de chiffrage, sans golden master                               | **Une variante datée de `PricingContextService.load`**, qui réutilise ses options existantes (port offert, rejeu, frais de port figés, tarif convenu)                                                                                                                                                                                                           |
| « Le seul chemin daté qui écrit » n'est tenu par rien                                           | **`at` est retiré de `resolve` et `explain`.** La seule entrée datée est `OrderLinePricing.resolveAsPlacedOn`, appelée par le seul complément                                                                                                                                                                                                                   |
| Ce qui ne se défait plus                                                                        | Dit : `ADD VALUE 'after_the_fact'` ne se retire pas sans reconstruire le type. `order.supplement_recorded`, les valeurs de `kind` et les gestes ajoutés au CHECK se figent au premier complément écrit en production                                                                                                                                            |

### Mineurs repris

- **Les phrases** :
  - le refus « origine engagée » nomme la sortie de l'arbitrage 3 (l'avoir
    ou la contestation, P8) ;
  - le refus de `seen` ne dit plus que « le prix d'une date passée ne bouge
    pas » : une fenêtre de mercuriale peut être corrigée après coup. Il dit
    « le prix ou la commande d'origine ont changé depuis la proposition ».
- **Le taux de TVA** est celui d'aujourd'hui (`sealedAt` ne remplace que le
  prix). Si le taux d'un article déjà présent sur l'origine diffère de celui
  de sa ligne d'origine, le geste refuse.
- **Le modèle de données** :
  - une seule table, `order_supplement`, porte les deux sortes ; le
    `order_substitution` du § 7 était une erreur de nom ;
  - `after_the_fact` reste **hors** du type d'entrée de `Order.draft` : seule
    la fabrique `Order.supplement` la pose, et `ensureSupplyFits` reçoit la
    saisie de l'équipe ;
  - les migrations qui élargissent le CHECK des gestes (V2, P6, P7, P7b) sont
    ordonnées, une par lot.
- **L'exécuteur** : `execute` rend un résultat plat, gardé et relu au rejeu
  (demandé au chantier de V2).
- **Le journal de la croissance** reçoit le montant du complément.
- **Les refus** :
  - une origine sans `billed_company_id` (antérieure au payeur figé) est
    refusée, parce que son payeur se résoudrait à la date du complément ;
  - le refus d'un payeur ou d'un principal fermé (`lockOpenCompanies`) est
    nommé, comme celui de la société servie.

### Tranché en ouvrant le code (vitruve)

- **Le mandat effectif** ne lit aucune date : le payeur recopié suffit.
- **La fidélité, la facture carte et `order.billing_settled`** : aucun effet
  sur un complément au compte. Les six abonnés de `commerce.order_placed`
  sont tous contournés.
- **`delivery_offered`** n'est lu que par la révision, et personne ne le lit
  comme « issu d'un reliquat ».
- **Les parts de remise** s'écrivent aussi sur le chemin de création du BL.
- **La matrice** : `delivery-notes` importe déjà `orders`, dans le même bloc.
- **« Jamais remis »** n'est qu'une mention du dossier, pas un blocage de la
  facture.

### Reste non vérifié

- Les comptes du comptoir (plafond d'encours, mode de facturation).
- La mention par bon sur la facture.
- Le contrat de « Mes commandes ».
- L'instant de prix d'une ligne révisée.
- Les arrondis du plafond.
- Un interblocage entre le verrou partagé des sociétés et l'archivage d'une
  société.
