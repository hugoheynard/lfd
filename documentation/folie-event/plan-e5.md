# Folie Event — plan du lot E5 : rembourser, annuler, reporter, justifier

> 📝 **Plan, 2026-12-18. Rien n'est bâti. Contredit par vitruve le 2026-12-18** : ses
> six bloquants et ses objections sérieuses sont repris dans le texte (§ 11 les range).
> Il met en œuvre le lot E5 du [`concept.md`](concept.md) (§ 13) : remboursement,
> annulation, report, facture, bilan, export fiscal. À la fin, on peut **ouvrir au
> public payant**. Il suit [`plan-e4.md`](plan-e4.md), commité mais **dont les questions
> ne sont pas tranchées** : le § 4 dit ce qui change selon les réponses de Hugo.
> 🔴 Il touche à **l'argent**, porte une **migration de données** (le report) et ouvre
> une **frontière** (`folie-event → invoicing`). Les questions pour Hugo et
> l'expert-comptable sont au § 3.

# Partie 1 — En simple

## 1. Ce qu'on peut faire à la fin d'E5

- **Rembourser** un billet ou une commande entière. Une personne de l'équipe voit le
  montant et valide. Le billet remboursé est annulé : il ne passe plus la porte, et sa
  place revient en vente.
- **Annuler une soirée payante** : l'écran montre d'abord combien de billets, de
  commandes et quel montant seront rendus. Une personne valide, et tout le monde est
  remboursé **en entier**. Un tableau suit chaque commande jusqu'à la dernière.
- **Reporter une séance** : on ferme la vente, puis on donne la nouvelle date. Chaque
  acheteur garde son billet pour la nouvelle date, ou demande à être remboursé.
- **Une facture** pour une entreprise qui la demande, avec un avoir si elle est
  ensuite remboursée.
- **Le bilan** d'un événement : vendus, offerts, remboursés, présents, et la recette
  par taux de TVA.
- **L'export fiscal** : la liste lisible de tous les billets d'une société sur une
  période, invitations comprises, à remettre lors d'un contrôle.
- **Ouvrir au public** : on retire du code la garde `FolieEventStaffBuyerGuard` d'E4,
  une fois les démarches humaines faites (§ 2, dernier point).

```mermaid
sequenceDiagram
  participant S as Équipe
  participant FE as folie-event
  participant PAY as payment
  participant B as Banque (prestataire)
  participant C as Acheteurs
  S->>FE: annuler la soirée
  FE-->>S: aperçu, 140 billets, 96 commandes, 2 860 euros à rendre
  S->>FE: je valide
  FE->>FE: décision écrite, soirée annulée, vente fermée
  FE->>FE: par tranches, billets annulés et une demande par commande
  FE->>PAY: une demande de remboursement par commande
  PAY->>B: rembourse, hors transaction
  B-->>PAY: remboursement constaté
  PAY->>FE: issue du remboursement
  FE-->>S: tableau de suivi, 96 sur 96 rendus
  FE->>C: e-mail, votre billet est remboursé
```

## 2. Les règles à retenir

- **Rien ne se rembourse sans une personne.** Un remboursement naît d'un geste de
  l'équipe, après un aperçu du montant, ou d'une **décision** déjà validée par une
  personne (l'annulation d'une soirée), qu'un exécuteur mène au bout. Aucun réglage,
  cron ou fait reçu ne décide seul de rendre de l'argent.
- **Un billet remboursé est un billet annulé.** L'annulation et la demande de
  remboursement s'écrivent dans la même transaction, ou pas du tout. La porte le voit
  au prochain changement (`door_rev`, plan-e3 § 6.4).
- **On rend exactement ce que le geste annule** : le prix payé des billets annulés,
  rien de plus. Les frais du prestataire restent notre coût (concept § 12, DGCCRF).
- **L'argent revient par le compte qui l'a encaissé**, lu sur la ligne du paiement,
  même si l'événement a changé de compte depuis (concept § 4.10).
- **Un billet déjà entré ne se rembourse pas d'un clic** (plan-e3 § 6.3,
  `TicketAlreadyUsedError`). Pour une soirée annulée après l'ouverture, § 3 question 4.
- **Un paiement qui arrive sur une soirée annulée est refusé par le sujet** : la
  commande passe « à rembourser », et une personne valide son remboursement.
- **Un report ne change pas un billet émis** : il en émet un **neuf**, à la nouvelle
  date, qui désigne l'ancien. Le billet garde ainsi ce qu'il a dit au moment où il l'a
  dit (BOFIP).
- **Un e-mail parti est parti.** Les e-mails d'annulation, de report et de
  remboursement partent **après** la validation de la transaction, une fois par
  destinataire et par geste (clé d'idempotence).
- **Rien ne s'efface** : remboursements, avoirs, billets annulés et reportés restent,
  six ans au moins (BOFIP).
- **Avant la première vente publique, trois gestes humains** : la déclaration du
  logiciel aux impôts, par société qui vend (concept § 12) ; l'avis de
  l'expert-comptable sur le taux de TVA et la facture ; les conditions de vente
  publiées (pas de rétractation, remboursement en cas d'annulation, report).

### Ce qui ne se défait pas

| Geste                                | Pourquoi c'est définitif                                  | Ce qui le précède                                        |
| ------------------------------------ | --------------------------------------------------------- | -------------------------------------------------------- |
| un remboursement émis chez la banque | l'argent est parti, aucune annulation chez le prestataire | aperçu, puis « Valider » par une personne qui a le droit |
| l'annulation d'une soirée            | billets annulés, places rendues, e-mails partis           | aperçu, version vue, « Valider »                         |
| le report                            | billets réémis, e-mails partis                            | vente fermée, aperçu, « Valider »                        |
| une facture ou un avoir              | numéro pris dans la suite de la société, pièce légale     | demande de l'acheteur, relue par l'équipe (§ 6.6)        |
| un e-mail                            | une adresse en rebond dur reste bloquée chez Resend       | part seulement après la validation de la transaction     |

## 3. Ce que Hugo doit trancher

« EC » : à faire confirmer par l'expert-comptable.

| #   | Question                                                                                                            | Proposition                                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Qui peut rembourser ?**                                                                                           | Un **droit à part**, `folie_event_refunds`, déployé seul (E5.0) et accordé à l'écran. Un seul geste (l'aperçu puis « Valider »), pas deux personnes : l'équipe est petite. L'auteur est écrit sur chaque décision                                                                      |
| 2   | Rembourser **une partie** d'une commande ?                                                                          | **Oui, billet par billet**, au prix payé de ce billet, remise comprise. Jamais un montant libre en E5 : un geste commercial se fait par un billet offert                                                                                                                               |
| 3   | Un acheteur peut-il **demander lui-même** un remboursement hors annulation ou report ?                              | **Non.** Pas de rétractation (L. 221-28, 12°). Il rend son billet s'il veut libérer la place, sans argent                                                                                                                                                                              |
| 4   | **Annulation après l'ouverture des portes**, des gens déjà entrés                                                   | Les billets entrés **restent** `used` (plan-e3, question 4) et **ne sont pas remboursés par la décision** : l'aperçu les compte à part, l'équipe les rembourse ensuite un par un si elle le décide                                                                                     |
| 5   | **Le report : que fait l'acheteur qui ne répond pas ?**                                                             | **Il garde son billet**, réémis à la nouvelle date. Il peut demander le remboursement **jusqu'à la veille de la nouvelle date**, par le lien de ses billets                                                                                                                            |
| 6   | Ces demandes après un report : validées par une personne, ou automatiques ?                                         | **Par une personne**, en lot (« valider les 12 demandes »)                                                                                                                                                                                                                             |
| 7   | Un report peut-il **changer le lieu ou réduire la jauge** ?                                                         | **Non en E5** : seule la date change. Un autre lieu ou moins de places = annuler et recréer                                                                                                                                                                                            |
| 8   | Un billet remboursé ou reporté **fait-il redescendre le prix dynamique** ?                                          | **Non.** `sold` et `high_water` (plan-e4 § 5.5) ne bougent ni au remboursement ni au report : le cliquet d'E4 (question 6) vaut aussi ici. La place revient en vente, au prix de la marche atteinte                                                                                    |
| 9   | **La facture : pour qui ?**                                                                                         | **Sur demande**, pour un acheteur qui donne une raison sociale (concept § 4.5). Le billet tient lieu de justificatif pour un particulier. **EC** : confirmer qu'aucune facture n'est due d'office à un particulier                                                                     |
| 10  | **La facture passe-t-elle par `issueStandalone`** (la facture sans bon), et son avoir par `StandaloneCreditNotes` ? | **Oui**, si la facturation l'accepte : une commande Folie Event n'a pas de bons. **Conditionne E5.6** : sinon, une demande propre à Folie Event dans `invoicing/channels/requests/`, à concevoir d'abord. **EC** : acheteur `one_off_business`, une ligne par billet, au taux du tarif |
| 11  | **Le taux de TVA** (plan-e4, question 3)                                                                            | **Bloquant pour E5.7** : aucune vente publique sans le taux validé par l'EC pour chaque sorte d'événement. Le bilan et l'export se bâtissent sans : ils lisent le taux copié sur le billet                                                                                             |
| 12  | **L'export fiscal : quelle forme ?**                                                                                | Un **CSV par société et par période**, et son PDF lisible, une ligne par **vente d'origine**, invitations et gratuits compris, avec les mentions BOFIP. **EC** : confirmer, et dire ce qu'est le « numéro d'opération » (proposition : le code du billet d'origine)                    |
| 13  | **La déclaration du logiciel** (BOFIP, concept § 12)                                                                | **Un geste humain, hors outil**, par société qui vend, **avant** la première vente publique. L'outil garde sa date et sa référence (§ 6.6) et refuse de publier un payant sans elle                                                                                                    |
| 14  | **Les déclarations SIBIL**                                                                                          | **Hors E5.** À trancher par événement avec l'EC. L'export du § 6.5 en donne la matière                                                                                                                                                                                                 |

---

# Partie 2 — La technique

## 3 bis. Ce que Hugo a tranché le 2026-12-19

Ces réponses l'emportent sur les propositions du § 3 quand elles diffèrent.

1. Droit à part `folie_event_refunds`. — 2. Remboursement billet par billet.
2. **Annulation par l'acheteur hors annulation ou report : un réglage par
   événement** (permise ou non, et jusqu'à quand).
3. Une annulation d'événement ne rembourse pas les billets déjà entrés.
4. Après un report, le billet reste valable ; remboursement sur demande jusqu'à la veille.
5. Ces demandes sont validées en lot par une personne.
6. **Un report change la date ET le lieu.** Il est refusé si la nouvelle jauge est
   plus petite que les billets vendus, avec un message qui le dit.
7. Le prix dynamique ne redescend jamais.
8. **Une facture pour chaque achat, particulier compris** ; en comptabilité, les
   particuliers sur un compte client commun (« 411 Particuliers billetterie »),
   les sociétés qui le demandent sur leur propre compte. À confirmer avec l'expert-comptable.
9. Tranché sans Hugo : `issueStandalone` et `StandaloneCreditNotes`.
10. **TVA sur l'événement, exception possible par type de billet.**
11. Export des ventes : le même que La Folie Coffee, par entité légale.
12. **Certification anti-fraude : on avance** sans attendre l'avis écrit.
13. **SIBIL dans E5, par un réglage par événement** : chaque événement dit s’il relève de SIBIL (spectacle avec licence) ; seuls ceux-là entrent dans l’export au format SIBIL — sous-lot à ajouter au § 9.

## 4. Ce qui dépend d'E4

Ce plan s'aligne sur [`plan-e4.md`](plan-e4.md) tel qu'il est commité (`e6943adb97`,
relu le 2026-12-18). Ses questions ne sont pas tranchées ; ce plan suppose ses
propositions.

| Ce qu'E4 propose                                                                                                                        | Ce qu'E5 en fait                                                                                                          | Si la réponse diffère                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| La commande est la table `purchase`, sujet `folie_event_order` ; `ticket.purchase_id`                                                   | les tables d'E5 désignent `purchase_id`                                                                                   | —                                                                                           |
| Le taux copié sur le billet : `print_vat_rate_percent`, décimal (`5.5`), nul sur les billets gratuits                                   | bilan, facture et export lisent ce taux                                                                                   | sans taux sur le billet, ni bilan par taux, ni facture, ni export : E5 l'ajouterait d'abord |
| Achat réservé au personnel par `FolieEventStaffBuyerGuard` ; l'ouverture au public est **un changement de code d'E5** (question 2, § 9) | E5.7 retire la garde                                                                                                      | sans garde, E5.1 à E5.6 doivent être bâtis **avant** toute vente                            |
| Gardes `held → paying → converted` ou `→ released` ; une garde `paying` ne se rend qu'une fois l'intention annulée (§ 5.2)              | le report **refuse** tant qu'une garde `held` ou `paying` existe (§ 6.3) ; l'annulation tient le cas par `onPaid` (§ 6.4) | —                                                                                           |
| `sold` et `high_water` ne montent **qu'au paiement**, dans `onPaid` (§ 5.5)                                                             | rembourser et réémettre ne les touchent pas (question 8)                                                                  | si Hugo veut un palier qui redescend, rembourser décrémenterait `sold`, jamais `high_water` |
| L'ordre des verrous : commande, sélection, `seat_stock`, `ticket_type_stock` par id, gardes par id, utilisation du code promo (§ 5.2)   | E5 l'étend, sans l'inverser (§ 6.0)                                                                                       | —                                                                                           |
| Paiement tardif sans place : `onPaid` rend `refused`, la commande passe `paid_unfulfilled` (question 7)                                 | `onPaid` rend aussi `refused` quand l'événement est annulé ; les deux cas vont à la liste « à rembourser » (§ 6.4)        | —                                                                                           |
| Codes promo : une remise sur la sélection, `promo_use` (§ 5.6) ; **la répartition par billet n'est pas écrite**                         | E5 la calcule et la **porte sur la décision de remboursement** (§ 6.1)                                                    | si E4 copie un prix payé par billet, E5 le lit au lieu de le calculer                       |
| Aucun frais de service (question 5)                                                                                                     | rendre le prix payé des billets                                                                                           | avec des frais, ils se rendent aussi (concept § 12) : une ligne de plus dans l'aperçu       |

## 5. Ce qui existe, ouvert le 2026-12-18

Vérifié le 2026-12-18 dans le worktree `feat/folie-event`.

| Fait                                                                                                                                                                                                                                                                     | Où                                                                                                                                                                   | Conséquence                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `CardRefunds` : `requestRemainder(target, request)`, `requestAmount(request)`, `retry` ; **dans la transaction de l'appelant**, qui a pris le verrou de son sujet ; aucun appel au prestataire dedans                                                                    | `src/payment/channels/requests/card-refunds.ts`                                                                                                                      | un geste de remboursement = un `requestAmount` par paiement, à hauteur des billets annulés (§ 6.2)                          |
| **Le reste se déduit des demandes ouvertes.** `requestAmount` refuse au-delà de `refundableCentsOf` : encaissé − remboursé réussi − les `amount` en cours ou arrêtées − la `remainder` en cours. `requestRemainder` annonce encaissé − remboursé − les `amount` ouvertes | `src/payment/card/domain/services/refund-siblings.ts` (`refundableCentsOf`, `announcedByOpenAmounts`) ; `src/payment/card/application/refunds/block-card-refunds.ts` | deux gestes successifs ne rendent jamais deux fois le même euro ; au-delà du reste, `CardRefundAmountExceedsRemainderError` |
| `onPaid` rend `applied`, `refused` (le sujet n'en veut pas, il demandera le remboursement) ou `already_applied`                                                                                                                                                          | `src/payment/channels/subjects/subject-settlement.ts`, `SubjectPaidOutcome`                                                                                          | un paiement sur soirée annulée rend `refused` (§ 6.4)                                                                       |
| `onRefundOutcome(subject, outcome)`, `isCancelled(subject)` lus par `payment`                                                                                                                                                                                            | même fichier                                                                                                                                                         | projection des issues ; `isCancelled` vrai seulement sous décision totale (§ 6.1)                                           |
| Exécuteur hors transaction, idempotence chez le prestataire, balayage, gestes « Relancer » et « Rendu autrement » sous `card_payments:write`                                                                                                                             | `documentation/payment/le-bloc-payment.md` § 3.2, § 3.5                                                                                                              | Folie Event n'a pas d'exécuteur de remboursement ; il en a un pour **ses décisions** (§ 6.4)                                |
| Un remboursement porte le compte de son paiement (clé `(payment_id, account)`)                                                                                                                                                                                           | `le-bloc-payment.md` § 3.3                                                                                                                                           | « par le compte qui a encaissé » est tenu en base                                                                           |
| `Invoices` : `check`, `issue`, `issueStandalone` (JSDoc : « Réservée à la facture libre »), `credit` (avoir d'une facture de bons) ; JSDoc de tête : « Côté application, une seule classe l'injecte (`OrderInvoiceRequests`) »                                           | `src/invoicing/channels/requests/invoices.ts`                                                                                                                        | la facture de Folie Event passe par `issueStandalone` (question 10) ; deux phrases à corriger (§ 6.6)                       |
| `StandaloneCreditNotes.credit` : l'avoir d'une **facture sans bon**, dans l'unité de travail de l'appelant, refus par codes                                                                                                                                              | `src/invoicing/channels/requests/standalone-credit-notes.ts`                                                                                                         | l'avoir d'une facture Folie Event passe par lui, pas par `Invoices.credit`                                                  |
| Le test de porte unique parcourt `AccountingModule` du commerce                                                                                                                                                                                                          | `src/lafoliecoffee/accounting/application/services/__tests__/order-invoice-requests-door.spec.ts`                                                                    | Folie Event a sa porte et son test                                                                                          |
| `invoice.issuing_application` : `CHECK … IN ('lafoliecoffee')`                                                                                                                                                                                                           | migration `20261210150000_l_application_emettrice`                                                                                                                   | migration additive : contrainte remplacée par une liste plus large                                                          |
| Sortes d'acheteur : `company`, `one_off_business`, `one_off_person`                                                                                                                                                                                                      | `src/invoicing/invoice/domain/entities/invoice.types.ts`, `INVOICE_BUYER_KINDS`                                                                                      | une entreprise de passage = `one_off_business`                                                                              |
| La matrice ouvre à `folie-event` : `staff`, `media`, `legal-entities`, `platform`                                                                                                                                                                                        | `CLAUDE.md` § 3, ligne `folie-event`                                                                                                                                 | E4 ouvre `payment`, E5 ouvre `invoicing`                                                                                    |
| Un billet : `valid`, `used`, `cancelled` ; motifs `returned_by_holder`, `cancelled_by_team`, `event_cancelled` ; une origine : inscription **ou** offre (`ticket_issued_by`) ; `offer_id` unique                                                                         | `prisma/schema/folie_event.prisma`, `FolieEventTicket` ; `src/folie-event/ticketing/tickets/domain/ticket.ts` ; `ticketing/tickets/infrastructure/ticket.mapper.ts`  | motifs `refunded` et `rescheduled` en deux déploiements (§ 6.2, § 6.3) ; `reissued_from` est une colonne, pas une origine   |
| Annuler une soirée : `TicketsOfCancelledEvent.cancelAll`, déclaré par le programme, tenu par la billetterie, dans la transaction de l'annulation, l'événement verrouillé en exclusif                                                                                     | `src/folie-event/programme/channels/tickets-of-cancelled-event.ts` ; `ticketing/tickets/application/cancelled-event-tickets.ts`                                      | gardé pour les billets **gratuits et offerts** ; les billets payés passent par la décision du § 6.4                         |
| `cancelAll` attend l'espace d'e-mails (commentaire « E2.3 »)                                                                                                                                                                                                             | `cancelled-event-tickets.ts`                                                                                                                                         | tous les e-mails d'E5 dépendent d'E2.3                                                                                      |
| Les séances ne se modifient **qu'en brouillon** (`setSessions`, `draftOnly: true`)                                                                                                                                                                                       | `src/folie-event/programme/event/domain/entities/event.ts`                                                                                                           | le report est un geste neuf, sur un événement publié                                                                        |
| L'accès d'un appareil à la porte vaut **pour une séance** (`door_access.session_id`)                                                                                                                                                                                     | `folie_event.prisma`, `FolieEventDoorAccess`                                                                                                                         | la nouvelle séance d'un report naît **sans accès** : l'équipe en ouvre (§ 6.3)                                              |
| `door_rev` posé au commit par un déclencheur différé, à l'émission et à chaque changement d'état                                                                                                                                                                         | `folie_event.prisma`, commentaire de `doorRev` ; `plan-e3.md` § 6.4                                                                                                  | réémettre et annuler mettent la porte à jour sans code de plus                                                              |
| Les QR sont signés à la lecture avec la clé courante                                                                                                                                                                                                                     | `plan-e3.md` § 3, question 5                                                                                                                                         | un billet réémis a son QR sans geste de clé                                                                                 |

## 6. Le contexte `ticketing` apprend à rendre

### 6.0 L'ordre des verrous, unique

Celui d'E4 (§ 5.2), précédé de l'événement et prolongé des billets, pour **tous** les
gestes : achat, `onPaid`, balayage, remboursement, annulation, report.

1. l'**événement**, en partage (achat, `onPaid`, balayage, remboursement) ou en
   exclusif (décision d'annulation, report) — comme aujourd'hui pour l'inscription et
   l'annulation (`tickets-of-cancelled-event.ts`) ;
2. les **commandes** (`purchase`), par identifiant ;
3. la **sélection** ;
4. `seat_stock`, puis les `ticket_type_stock` par identifiant ;
5. les **gardes** par identifiant, puis l'utilisation du code promo ;
6. les **billets** par identifiant ;
7. le curseur de la porte, **au commit** (plan-e3 § 6.4).

⚠️ **Le point 1 est un ajout à E4.** `payment` appelle `lockSubject` avant `onPaid`,
et `onPaid` doit lire le statut de l'événement (§ 6.4). L'implémentation de
`lockSubject` par Folie Event prend donc l'événement **en partage**, puis la commande.
Une décision d'annulation (exclusif) et un `onPaid` se sérialisent ainsi sur
l'événement, jamais en croix. À reporter dans plan-e4 § 5.2 et § 5.3 avant de bâtir
E4.4.

### 6.1 La décision de remboursement

Une table `refund_decision` : **ce que l'équipe a décidé**, écrit avant tout appel à
`payment`.

| Colonne                                 | Règle en SQL                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `purchase_id`, `reason`                 | motif `team_gesture`, `event_cancelled`, `rescheduled_refund`, `paid_unfulfilled`                       |
| `scope` : `tickets` ou `whole_purchase` | `whole_purchase` seulement si tous les billets payés de la commande sont visés, ou si elle n'en a aucun |
| `decided_by`, `decided_at`              | non nuls ; l'heure du `Clock`                                                                           |
| `event_cancellation_id`                 | la décision d'annulation qui l'a produite (§ 6.4), sinon nul ; unique avec `purchase_id`                |
| `payment_requests`                      | les identifiants rendus par `payment`                                                                   |

Et `refund_decision_line` : une ligne par billet, avec **son montant et son taux**
(`amount_cents`, `vat_rate_percent`). C'est ici que la remise d'un code promo est
**répartie** : au prorata des prix figés des gardes, en centimes, le dernier billet de
la commande prenant l'arrondi, de sorte que la somme des billets égale le total payé.
Le bilan et l'avoir lisent ces lignes, jamais un recalcul. Aucun `DELETE`, aucune
mise à jour.

- `order_refund` : **la projection des issues**, écrite par `onRefundOutcome`.
  `refunded_cents ≤ paid_cents` en SQL. La commande passe `refunded` quand le rendu
  égale le payé.
- **`isCancelled`** rend `true` **seulement** si une décision `whole_purchase` existe
  pour la commande, ou si elle est `paid_unfulfilled`. Une commande dont on a
  remboursé un billet sur trois n'est pas annulée.

### 6.2 Rembourser un billet ou une commande

```mermaid
sequenceDiagram
  participant S as Équipe
  participant FE as ticketing
  participant PAY as payment
  S->>FE: aperçu du remboursement
  FE-->>S: billets, montant, compte qui a encaissé
  S->>FE: valider
  FE->>FE: verrous dans l'ordre du 6.0
  FE->>FE: billets annulés, places rendues, décision écrite
  FE->>PAY: requestAmount, montant des billets annulés
  Note over FE,PAY: même transaction, un refus annule tout
  PAY-->>FE: plus tard, onRefundOutcome
```

- **Toujours `requestAmount`**, par paiement de la commande, à hauteur exacte des
  billets **que ce geste vient d'annuler** (somme de `refund_decision_line`). Jamais
  `requestRemainder` : il rendrait aussi ce qui reste payé pour des billets encore
  valides. `payment` déduit les demandes ouvertes (§ 5) : deux gestes successifs ne
  rendent jamais deux fois le même euro.
- **`requestRemainder` est réservé à `paid_unfulfilled`** : la commande n'a aucun
  billet, tout l'encaissé est dû.
- `Ticket.refund()` : `valid → cancelled`, motif `refunded`. Sur un billet `used`,
  `TicketAlreadyUsedError` (question 4). La place revient dans `taken` ; `sold` et
  `high_water` ne bougent pas (question 8).
- Un refus de `payment` remonte nommé : « Cette commande a déjà été remboursée de ce
  montant : rien n'est parti. »
- **Deux déploiements** pour le motif `refunded`, comme E3.3 : **E5.1a** apprend au
  mapper et aux lecteurs à lire `refunded` sans que rien ne l'écrive ; **E5.1b** élargit
  la contrainte et porte le geste.

### 6.3 Le report d'une séance

Un geste du **programme** (il sait ce qu'est une séance) qui demande à la billetterie,
par un canal qu'il déclare, `TicketsOfRescheduledSession` (même forme que
`TicketsOfCancelledEvent`).

**Préalables, refusés avec un message nommé :**

- la vente de la séance est **fermée**, et **aucune garde `held` ou `paying`** n'existe
  sur elle : « Des paiements sont en cours sur cette séance : fermez la vente et
  attendez qu'ils aboutissent ou expirent (au plus 30 minutes). » Une garde `paying`
  peut encore devenir des billets (plan-e4 § 5.2) : reporter avant la ferait naître
  sur l'ancienne séance ;
- aucun billet `used`, la séance pas commencée.

**Le geste**, l'événement verrouillé en exclusif :

1. **Le programme** archive l'ancienne séance et crée la nouvelle (nouvel identifiant,
   même capacité, même lieu — question 7), avec `rescheduled_from`.
2. **La billetterie**, pour chaque billet `valid` de l'ancienne séance : l'ancien passe
   `cancelled` (motif `rescheduled`) ; un **neuf** naît sur la nouvelle séance, même
   porteur, même tarif, même prix, même taux, `print_starts_at` = la nouvelle date.
3. **Les places** quittent `taken` de l'ancienne séance et entrent dans celui de la
   nouvelle. `sold` et `high_water` ne bougent pas : rien n'est vendu (question 8).
4. **La porte** : chaque changement prend son `door_rev` au commit, sur sa séance. Les
   accès d'appareil valent pour une séance : la nouvelle n'en a **aucun**, l'équipe en
   ouvre de neufs (plan-e3 § 6.1), et l'écran du report le rappelle. Ceux de l'ancienne
   s'éteignent à sa fin, comme prévu.
5. **L'acheteur** reçoit un e-mail après validation : « nouvelle date, votre billet
   suit ; pour être remboursé, ce lien, jusqu'au … » (question 5). Sa demande crée une
   ligne `refund_wish`, que l'équipe valide en lot (question 6) par le chemin du § 6.2.

**L'origine du billet réémis.** `reissued_from` est une **colonne à part**, nullable,
unique : un billet est réémis une fois au plus. **L'ancien billet garde son origine** ;
le neuf pointe l'ancien.

| Origine de l'ancien | L'ancien garde      | Le neuf porte                                                                                      |
| ------------------- | ------------------- | -------------------------------------------------------------------------------------------------- |
| inscription         | `registration_id`   | le même `registration_id` (une inscription a plusieurs billets, rien d'unique), et `reissued_from` |
| commande            | `purchase_id`       | le même `purchase_id`, et `reissued_from`                                                          |
| offre               | `offer_id` (unique) | `offer_id` **nul**, et `reissued_from` ; l'offre se lit en remontant                               |

`ticket_issued_by` devient : une origine et une seule, **ou** aucune origine et un
`reissued_from` dont la racine est une offre. Jamais ni l'un ni l'autre.

**Deux déploiements, le code d'abord** : **E5.3a** apprend à lire `rescheduled` et
`reissued_from` sans que rien ne l'écrive ; **E5.3b** porte la migration (contraintes
élargies, `NOT VALID` puis `VALIDATE`) et le geste. Un retour arrière avant E5.3a
lirait ces valeurs en 500 : écrit en tête de la migration.

### 6.4 Annuler une soirée payante

Une soirée de mille commandes ne tient pas dans une transaction. Le geste se coupe en
une **décision** et un **exécuteur**.

**La décision** (`event_cancellation`), une transaction, l'événement en exclusif :

- la ligne écrite : auteur, heure, version vue de l'aperçu, nombre de commandes et
  montant annoncés. Un achat payé entre l'aperçu et la validation change la version :
  refus, « des billets ont été vendus depuis l'aperçu, relisez-le » ;
- l'événement passe `cancelled` : plus aucune garde ne se prend ensuite ;
- les billets **gratuits et offerts** sont annulés ici, par `cancelAll` existant ;
  rien de payant n'est touché.

**L'exécuteur** `EventCancellationRefunds`, nommé, lancé une fois après la validation
puis repris par le cron de cinq minutes : il prend **les commandes payées de la soirée
qui n'ont pas encore de `refund_decision` pour cette annulation**, par tranches de 100,
dans l'ordre de leur identifiant. Pour chacune, une transaction dans l'ordre du § 6.0 :
billets `valid` annulés (motif `event_cancelled`), places rendues, `refund_decision`
(`event_cancellation_id`), `requestAmount`. **Idempotent par (décision, commande)** :
l'unicité de `(event_cancellation_id, purchase_id)` en base fait qu'une commande
reprise après un processus mort n'est pas remboursée deux fois. Les billets `used`
restent (question 4) : la décision ne vise que les billets valides (`scope = tickets`
si la commande en a d'entrés).

**Un paiement qui arrive après la décision** : `onPaid`, l'événement pris en partage
(§ 6.0), lit son statut et rend **`refused`** s'il est `cancelled` ; les gardes passent
`released`, la commande `paid_unfulfilled`, et elle entre dans la liste « à
rembourser » (`requestRemainder`, une personne valide). Un paiement arrivé **avant**
la décision a ses billets : l'exécuteur le trouve. Aucune commande ne devient payée
sur une soirée annulée.

**Le tableau de suivi** lit les commandes payées de la soirée : sans décision (« reste
à traiter »), demandé, émis, rendu, arrêté (états rendus par `onRefundOutcome`). Une
demande arrêtée se relance par le geste existant de `payment` (`card_payments:write`).
Il dit « 300 sur 1 000 traitées », et une cloche sonne si l'exécuteur n'a pas avancé
depuis une heure.

### 6.5 Le bilan et l'export fiscal

**Le bilan** (`GET /folie-event/admin/events/:id/report`), lu dans `folie_event` seul :

| Ligne    | Source                                                                                      |
| -------- | ------------------------------------------------------------------------------------------- |
| vendus   | billets d'une commande, **sans** les réémis (comptés par leur origine)                      |
| offerts  | billets d'une offre, valeur au prix du tarif (concept § 4.11)                               |
| gratuits | billets d'une inscription                                                                   |
| reportés | billets réémis, à part                                                                      |
| présents | `door_presence` (plan-e3 § 6.5)                                                             |
| recette  | par taux : encaissé (`purchase`), remboursé (`refund_decision_line` et `order_refund`), net |

Le **net** se lit sur `order_refund`, pas sur l'état du billet : un billet annulé dont
le remboursement est arrêté est encore de l'argent dû, et le bilan le montre « à
rendre ».

**L'export fiscal** (`GET /folie-event/admin/fiscal-export`, `ZodQuery` :
`legalEntityId`, `from`, `to`) : **une ligne par vente d'origine**, toutes origines.
Un billet réémis n'ajoute pas de ligne : il complète celle de son origine (séance
finale, état final), en remontant `reissued_from`. **La date qui place une ligne dans
la période est celle de l'émission d'origine** : un report n'en fait ni une vente
nouvelle, ni une vente d'une autre période. Colonnes : exploitant, événement, séance
d'origine et finale, tarif, prix ou gratuité, mention, taux, code du billet d'origine,
numéro de commande, état, dates. Lu sur les colonnes `print_*`. Un droit à part,
`folie_event_fiscal` (la liste contient des noms). Question 12.

### 6.6 La facture

- **Conditionnée par la question 10.** Si la facturation refuse `issueStandalone` pour
  une autre application, E5.6 attend une demande propre, à concevoir avec elle.
- **Matrice** et `context-boundaries` : `folie-event → invoicing : port uniquement`,
  restreint à `invoicing/channels/`, dans le commit du premier import.
- **Une porte unique**, `EventInvoiceRequests`, seule classe de Folie Event à injecter
  `Invoices` **et** `StandaloneCreditNotes`, tenue par son test d'architecture.
- **Documentation à corriger dans le même commit** (travail d'E5.6, pas de ce plan) :
  - `CLAUDE.md` § 3, paragraphe `invoicing` : « une seule classe l'injecte :
    `OrderInvoiceRequests` » devient « une seule classe **par application** » ;
  - le JSDoc de tête de `src/invoicing/channels/requests/invoices.ts` (« Côté
    application, une seule classe l'injecte ») et celui d'`issueStandalone`
    (« Réservée à la facture libre ») ;
  - `le-bloc-invoicing.md` § 2.1 et § 2.2.
- **Migration** : `invoice_issuing_application_known` élargie à `folie_event`.
- **Demande** : l'acheteur saisit raison sociale, adresse et, s'il en a, numéro de
  TVA ; l'équipe la relit avant d'émettre (un numéro pris ne se rend pas). Une ligne
  par billet, au taux copié. Une facture par commande, au plus (`purchase_invoice`,
  unique sur `purchase_id`).
- **Avoir** : un remboursement d'une commande facturée appelle
  `StandaloneCreditNotes.credit`, dans la transaction du remboursement, du montant de
  la décision. Sans facture, pas d'avoir : le billet annulé suffit.
- **La déclaration du logiciel** : une table de Folie Event par société
  (`fiscal_declared_on`, `fiscal_declaration_ref`), remplie par l'équipe (question 13).
  Pas dans `legal-entities`, qui ne connaît pas la billetterie.

## 7. Les routes

| Route                                                                                                      | Droit                                         |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `GET …/admin/purchases/:id/refund-preview`, `POST …/admin/purchases/:id/refunds`                           | `folie_event_refunds`                         |
| `GET …/admin/events/:id/cancellation-preview`, `POST …/admin/events/:id/paid-cancellation`                 | `folie_event_events` et `folie_event_refunds` |
| `GET …/admin/events/:id/refund-tracking`, `GET …/admin/refunds-due`, `POST …/admin/refund-wishes/validate` | `folie_event_refunds`                         |
| `POST …/admin/sessions/:id/reschedule`                                                                     | `folie_event_events`                          |
| `POST …/public/tickets/:secret/refund-wish` (après un report seulement)                                    | le secret des billets                         |
| `POST …/public/purchases/:secret/invoice-request`, `POST …/admin/purchases/:id/invoice`                    | secret ; `folie_event_events`                 |
| `GET …/admin/events/:id/report`, `GET …/admin/fiscal-export`                                               | `folie_event_events` ; `folie_event_fiscal`   |

Préfixe `/folie-event`. Une lecture sur un identifiant inconnu rend 404.

## 8. Les tests

- **Domaine** : `Ticket.refund` (refus sur `used`), le report (refus si garde
  `held`/`paying`, séance commencée, billet entré), la répartition d'une remise au
  centime (somme = total payé), `isCancelled` (partiel = faux).
- **Application**, ports doublés : un remboursement appelle `requestAmount` du montant
  des billets annulés ; un refus de `payment` annule l'annulation ; l'exécuteur reprend
  sans doublon.
- **E2E**, sur le vrai Postgres, une chaîne à la fois :
  - **un paiement qui aboutit pendant la décision d'annulation** : sans interblocage ;
    si la décision passe d'abord, `refused` et `paid_unfulfilled`, sinon la commande
    payée est reprise par l'exécuteur ;
  - deux remboursements partiels successifs de la même commande : le second ne rend
    que son billet ; un troisième au-delà du reste est refusé ;
  - l'exécuteur tué entre deux tranches puis relancé : chaque commande une seule fois ;
  - un remboursement et un scan du même billet en même temps : un seul gagne ;
  - le report refusé avec une garde `paying` ; accepté après : `taken` juste sur les
    deux séances, `sold` inchangé, `door_rev` croissant sur chacune ;
  - un billet offert réémis : `offer_id` nul, origine lue par `reissued_from` ;
  - l'export d'une période : un billet reporté compte une fois, à la date de sa vente ;
  - La Folie Coffee inchangée : factures, avoirs et remboursements existants passent
    sans modification de leurs specs ;
  - dates relatives (`daysAgo`) partout, y compris la date d'un report.

## 9. Les sous-lots

Chacun se déploie seul ; rien n'ouvre la vente au public avant E5.7.

| Sous-lot  | Contenu                                                                                                                        | Déployable parce que                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| **E5.0**  | Droits `folie_event_refunds`, `folie_event_fiscal`, sans les accorder                                                          | rien ne les lit                                      |
| **E5.1a** | Le code qui lit le motif `refunded` ; `refund_decision`, `order_refund`, `isCancelled` réel ; rien ne rembourse                | lecture seule                                        |
| **E5.1b** | Le geste : rembourser un billet ou une commande ; la liste « à rembourser » (`paid_unfulfilled`)                               | l'essai interne seul vend                            |
| **E5.2**  | `lockSubject` prend l'événement, `onPaid` rend `refused` ; la décision d'annulation, l'exécuteur, le suivi                     | sans vente publique, seules les commandes de l'essai |
| **E5.3a** | Le code qui lit `rescheduled` et `reissued_from` ; rien ne l'écrit                                                             | lecture seule                                        |
| **E5.3b** | Migration et geste du report ; `refund_wish` et sa validation en lot                                                           | E5.3a déployé avant                                  |
| **E5.4**  | Le bilan                                                                                                                       | lecture seule                                        |
| **E5.5**  | L'export fiscal                                                                                                                | lecture seule                                        |
| **E5.6**  | La facture et l'avoir, **si la question 10 est tranchée** : matrice, porte, `CHECK`, `EventInvoiceRequests`, docs du § 6.6     | La Folie Coffee garde sa porte, ses e2e le prouvent  |
| **E5.7**  | Ouvrir au public : retirer `FolieEventStaffBuyerGuard` du code ; refuser un payant sans déclaration du logiciel ni taux validé | **après** les gestes humains (§ 2) et E2.3           |

Les e-mails (annulation, report, remboursement, facture) arrivent avec E2.3 ; **E5.7
l'attend** : on n'ouvre pas au public sans prévenir les acheteurs.

## 10. Ce que ce plan n'a pas vérifié

- **E4 n'est pas bâti** : la forme de `purchase`, ses verrous et l'ajout de
  l'événement dans `lockSubject` (§ 6.0) sont à reporter dans plan-e4.
- **Le droit et la fiscalité** : rien de ce plan n'est un avis. Taux de TVA, facture à
  un particulier, forme de l'export, déclaration du logiciel et « toute
  modification », SIBIL : à l'expert-comptable (questions 9 à 14).
- **`issueStandalone` et `StandaloneCreditNotes` pour Folie Event** : non discutés
  avec la facturation (question 10).
- **Le coût de l'exécuteur** sur mille commandes (opérations facturées) : non mesuré ;
  la tranche de 100 est une proposition.
- **Le délai réel** des remboursements chez le prestataire, et ce que l'e-mail en dit.
- **Les écrans** (aperçu, suivi, report) : au plan des écrans, pas relu pour ce plan.

## 11. Ce que vitruve a contredit, et où c'est repris

| Objection                                                                           | Où           |
| ----------------------------------------------------------------------------------- | ------------ |
| `requestRemainder` rendait des billets encore valides                               | § 6.2        |
| un paiement pouvait aboutir sur une soirée annulée ; ordre des verrous incompatible | § 6.0, § 6.4 |
| `reissued_from` comme origine cassait `offer_id` unique et l'origine racine         | § 6.3        |
| report possible avec des gardes `paying` en vol                                     | § 6.3        |
| l'avoir d'une facture sans bon passe par `StandaloneCreditNotes`                    | § 6.6        |
| annulation en tranches sans décision ni exécuteur idempotent                        | § 6.4        |
| `isCancelled` vrai sur un remboursement partiel                                     | § 6.1        |
| répartition par billet et par taux non portée                                       | § 6.1        |
| export : date et double compte d'un billet reporté                                  | § 6.5        |
| prix dynamique au remboursement et au report                                        | question 8   |
| E5.6 dépend de la question 10                                                       | § 6.6, § 9   |
| ce qui ne se défait pas, non dit                                                    | § 2          |
| motif `refunded` sans découpage a/b                                                 | § 6.2, § 9   |
| accès de porte de la nouvelle séance                                                | § 6.3        |
| alignement sur plan-e4 commité (`purchase`, `print_vat_rate_percent`, garde staff)  | § 4          |
