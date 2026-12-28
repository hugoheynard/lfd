# Folie Event — plan du lot E5 : rembourser, annuler, reporter, justifier

> 🏗️ **E5.0, E5.1a bâtis et commités** (`3ef0842374`), **E5.1b commité** (`23ba281730`) ;
> **E5.1c** (`c376b2c94d`) : la demande de l'acheteur (q3) et l'aperçu ;
> **E5.2** (`4ef64ffce4`) : l'annulation d'une soirée payante, son exécuteur et son suivi ;
> **E5.3a** (`fb41e192c7`) : la lecture du billet reporté et réémis ;
> **E5.3b** (`db1b8ffe6c`) : le report d'une séance, la demande de remboursement après
> report, et le compteur d'échecs de l'exécuteur (dette d'E5.2) ;
> **E5.4** (`5b80c8e5f1`) : le bilan d'un événement ;
> **E5.5** (`276514a829`) : l'export fiscal ;
> **E5.6** (`525d0286aa`) : la facture de chaque achat et l'avoir de chaque
> remboursement ;
> **E5.10** (`654de26463`, écran `5efc891a0c`) : le journal des ventes de la billetterie, ses comptes
> par société et ses fichiers figés (§ 12.7, § 12.8) ;
> **E5.8** (`62e25cf829`) : le seul réglage « relève de SIBIL » par
> événement ; l'export au format SIBIL n'est pas bâti, le format n'étant pas publié (§ 12.6).
> **Les écrans** du remboursement, de l'annulation, du report et du bilan sont bâtis (§ 12.9).
> **Reste** : E5.9 (le virement) et l'export SIBIL.
> Rien n'est déployé. Ce qui a été tranché en bâtissant est au § 12.6.
>
> 🔁 **Repris le 2026-12-19, E4 bâti (jusqu'à `cb58d4eabf`) et les réponses de Hugo
> connues (§ 3 bis)** : le § 12 dit ce qui change et **l'emporte sur le reste du texte**.
>
> 📝 **Plan, 2026-12-18. Contredit par vitruve le 2026-12-18** : ses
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

1. Droit à part `folie_event_refunds`.
2. Remboursement billet par billet.
3. **Annulation par l'acheteur hors annulation ou report : un réglage par
   événement** (permise ou non, et jusqu'à quand).
4. Une annulation d'événement ne rembourse pas les billets déjà entrés.
5. Après un report, le billet reste valable ; remboursement sur demande jusqu'à la veille.
6. Ces demandes sont validées en lot par une personne.
7. **Un report change la date ET le lieu.** Il est refusé si la nouvelle jauge est
   plus petite que les billets vendus, avec un message qui le dit.
8. Le prix dynamique ne redescend jamais.
9. **Une facture pour chaque achat, particulier compris.** Rangement comptable
   (décidé par Hugo le 2026-12-20) :
   - **un journal de ventes propre à Folie Event**, distinct de celui de La Folie Coffee ;
   - **des comptes clients par société émettrice** ;
   - dans chaque société, **deux comptes communs de base** : `FEPART` (les
     particuliers) et `FEPRO` (les professionnels) ;
   - **un professionnel peut recevoir son compte individuel**, au choix de l'équipe ;
     sans compte individuel, il tombe dans `FEPRO`.
     Les numéros exacts (411…) restent à confirmer avec l'expert-comptable.
10. Tranché sans Hugo : `issueStandalone` et `StandaloneCreditNotes`.
11. **TVA sur l'événement, exception possible par type de billet.**
12. Export des ventes : le même que La Folie Coffee, par entité légale.
13. **Certification anti-fraude : on avance** sans attendre l'avis écrit.
14. **SIBIL dans E5, par un réglage par événement** : chaque événement dit s’il relève de SIBIL (spectacle avec licence) ; seuls ceux-là entrent dans l’export au format SIBIL — sous-lot à ajouter au § 9.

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

## 12. La reprise du 2026-12-19 : E4 est bâti, Hugo a répondu

Ce paragraphe l'emporte sur le reste du texte quand ils divergent.

### 12.1 Ce qu'E4 a changé sous les pieds d'E5

| Le plan supposait                                                    | E4 a bâti (vérifié le 2026-12-19)                                                                                                                                                         | E5 en fait                                                                                                          |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| achat réservé au personnel, E5.7 retire `FolieEventStaffBuyerGuard`  | **aucune garde** : le public achète dès E4 (§ 3 bis q2 d'E4) ; E4.6 ne part pas sur `main` sans l'avis de l'expert-comptable sur la vente sans facture                                    | **E5.7 disparaît** ; la facture d'E5.6 lève la condition de sortie d'E4.6                                           |
| `lockSubject` à étendre, `onPaid` à faire refuser une soirée annulée | **déjà bâti** : `EventLocks.share` (`programme/channels/event-locks.ts`), `lockSubject` prend l'événement en partage puis la commande ; `purchase-fulfilment.ts` refuse `event_cancelled` | E5.2 ne garde que la décision d'annulation, l'exécuteur et le suivi                                                 |
| la liste « à rembourser » naît en E5.1b                              | **déjà bâtie** : `GET admin/events/:id/refunds-due` (`paid_unfulfilled` et billets payés annulés par l'équipe), geste `refunded_by_hand`                                                  | E5.1b remplace « remboursé à la main » par un **vrai** remboursement ; `refunded_by_hand` reste pour les cas passés |
| remise répartie par billet à calculer                                | **déjà portée** : le billet imprime le prix payé, remisé (E4.5)                                                                                                                           | E5 lit le prix payé du billet (`print_*`), sans recalcul                                                            |
| un billet payé se rend par son porteur                               | **refusé** (`PaidTicketNotReturnableError`, E4.4)                                                                                                                                         | reste refusé hors du réglage d'annulation par l'acheteur (§ 12.2, q3)                                               |
| droits `folie_event_events`                                          | **n'existe pas** : les droits sont `folie_event_programme`, `folie_event_guests`, `folie_event_settings`, `folie_event_door` (`staff-access.ts`, lu le 2026-12-19)                        | lire `folie_event_programme` partout où le § 7 dit `folie_event_events`                                             |
| taux de TVA sur le tarif                                             | taux sur **l'événement**, exception par tarif ; imprimé sur le billet (`print_vat_rate_percent`)                                                                                          | bilan, facture et export lisent le billet                                                                           |

### 12.2 Les réponses de Hugo, en mécanisme

- **q3 — annulation par l'acheteur : un réglage par événement.** `event.buyer_refund_until`
  (nullable ; un délai en heures avant le début de la séance, ou rien = pas
  d'annulation par l'acheteur). Dans le délai, le porteur demande par son lien : une
  ligne `refund_wish` (même table que le report), **validée en lot par une personne**
  (règle « rien ne se rembourse sans une personne », § 2). Le billet reste valide tant
  que la demande n'est pas validée.
- **q7 — un report change la date ET le lieu.** La nouvelle séance porte sa date, son
  lieu et sa capacité ; **refus** si la nouvelle capacité est plus petite que les places
  prises sur l'ancienne (« La nouvelle salle a N places pour M billets vendus : agrandissez
  la jauge ou remboursez d'abord »). L'e-mail du report dit le nouveau lieu.
- **q9 — une facture pour chaque achat, particulier compris.** Elle n'est plus « sur
  demande » : **E5.6 émet une facture à chaque commande payée**, dans `onPaid`, par
  `issueStandalone` (q10) ; acheteur `one_off_person` par défaut (nom et e-mail de la
  sélection), `one_off_business` si l'acheteur a donné une raison sociale. Un
  remboursement d'une commande facturée émet son avoir (`StandaloneCreditNotes`) dans
  la même transaction. Le « compte client commun » des particuliers est une affaire
  d'export comptable (q12), pas de facture.
  🔴 `onPaid` est dans la transaction de `payment` : émettre la facture **ne doit faire
  aucun réseau** (le PDF se fabrique hors transaction, comme pour le commerce — à
  vérifier dans `invoicing` avant d'écrire E5.6).
- **q12 — export comme La Folie Coffee**, par entité légale : le même format que la
  facturation du commerce, les particuliers de la billetterie sur un compte client
  commun.
- **q13 — on avance** sans l'avis écrit sur la certification.
- **q14 — SIBIL dans E5, par un réglage par événement** : `event.sibil` (booléen) ; un
  export au format SIBIL des seuls événements cochés (sous-lot **E5.8**). Le format
  exact est à ouvrir sur la documentation publique de SIBIL avant de bâtir.

### 12.3 Le virement (moyen « banque ») — sous-lot E5.9

Dépend d'E5.6 : l'IBAN ne paraît que sur la facture (jamais dans un e-mail).

- Une commande « par virement » naît au moment de payer, **sa facture émise tout de
  suite**, avec l'IBAN de l'entité et une référence de virement ; la sélection passe
  `paying` avec une échéance propre (`transfer_hold_days`, réglage de l'événement,
  défaut 3 jours, jamais au-delà de la veille de la séance).
- Les places restent prises jusqu'à l'échéance. L'équipe enregistre le virement reçu
  par `payment/channels/requests/BankTransfers.record` (geste existant du bloc) ; les
  billets naissent alors. Échu sans virement : places rendues, facture annulée par
  avoir.
- Publier un événement avec `transfer` coché demande un compte créancier confirmé
  (`PaymentMethodsOfEntity.transfer`).

### 12.4 Les sous-lots, repris

| Sous-lot  | Contenu                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **E5.0**  | droits `folie_event_refunds`, `folie_event_fiscal`, sans les accorder                                                                      |
| **E5.1a** | lire le motif `refunded` ; `refund_decision`, `order_refund`, `isCancelled` réel ; rien ne rembourse                                       |
| **E5.1b** | rembourser des billets (`requestAmount`), `paid_unfulfilled` par `requestRemainder` ; « à rembourser » branché dessus ; q3 (`refund_wish`) |
| **E5.2**  | la décision d'annulation d'une soirée payante, l'exécuteur, le suivi                                                                       |
| **E5.3a** | lire `rescheduled` et `reissued_from`                                                                                                      |
| **E5.3b** | le report (date, lieu, capacité — q7), `refund_wish` après report                                                                          |
| **E5.4**  | le bilan                                                                                                                                   |
| **E5.5**  | l'export fiscal, comme La Folie Coffee (q12)                                                                                               |
| **E5.6**  | la facture à chaque achat et l'avoir (q9, q10), selon § 12.5                                                                               |
| **E5.8**  | l'export SIBIL des événements cochés (q14)                                                                                                 |
| **E5.9**  | le virement (§ 12.3)                                                                                                                       |

E5.7 n'existe plus (§ 12.1). Les e-mails viennent d'E2.3.

### 12.5 Ce que `vitruve` a contredit le 2026-12-19, et ce qui est retenu

Ce paragraphe l'emporte sur les §§ 12.2 à 12.4.

1. **BLOQUANT — une facture refusée dans `onPaid` défait le paiement** (l'émission exige
   l'adresse de l'acheteur, et le SIREN pour une société :
   `invoicing/invoice/domain/services/invoice-request-refusals.ts`, vérifié par vitruve le
   2026-12-19 ; un refus remonte dans l'unité de travail de l'appelant). Retenu :
   - **la facture ne s'émet PAS dans `onPaid`.** `onPaid` émet les billets et un fait
     `folie_event_purchase.paid` (boîte d'envoi, même transaction) ; un abonné
     `@DurableHandler` **de Folie Event** demande la facture dans **sa** transaction. Un
     refus n'y touche ni l'argent ni les billets : la commande entre dans une liste
     « Factures à reprendre », refus nommé, et l'abonné réessaie quand la donnée est
     corrigée ;
   - **l'adresse de facturation se demande à la sélection** (champ obligatoire dès
     qu'un tarif est payant ; raison sociale et SIREN facultatifs, qui font passer
     l'acheteur en `one_off_business`) ;
   - **`Invoices.check`** est appelé à la publication d'un payant (le vendeur peut-il
     facturer : identité, préfixe, conditions) et au passage à `paying` (l'acheteur).
     Doute écrit : une adresse demandée à chaque particulier alourdit l'achat ; c'est le
     prix de « une facture pour chaque achat » (q9). L'expert-comptable dira si une note
     simplifiée suffit sous un montant.
2. **BLOQUANT — l'e-mail de la facture partirait par le commerce.** Retenu : **aucun
   e-mail de facture en E5** (règle « aucun e-mail finance sans interrupteur ») ; la
   facture se télécharge par le lien « mes billets ». Le commerce **filtre**
   `send-invoice-notice.handler.ts` sur `issuing_application = 'lafoliecoffee'` (une
   facture qui n'est pas la sienne est ignorée sans `notice_failed`), avec son test de
   régression. Un e-mail de facture de billetterie viendra avec son interrupteur.
3. **BLOQUANT — un second injecteur d'`Invoices` fait rougir la porte d'architecture**
   (`order-invoice-requests-door.spec.ts`). Retenu : la règle devient « **une seule
   classe par application** » ; le test du commerce est borné au module du commerce, et
   Folie Event a le sien pour `EventInvoiceRequests` ; `CLAUDE.md` § 3 (`invoicing`), le
   JSDoc de `invoicing/channels/requests/invoices.ts` et `le-bloc-invoicing.md` sont
   corrigés dans le même commit.

- **SÉRIEUX — ordre des verrous de la facture.** Écrit : événement (partage) → commande
  → compteur de numérotation de l'entité (`prisma-invoice-numbering.ts`) ; aucun chemin
  ne prend le compteur avant un verrou de `folie_event`. Dans l'abonné, la facture se
  prend seule, hors de la transaction de `payment`.
- **SÉRIEUX — l'avoir et le remboursement.** Une transaction : billets annulés →
  `requestAmount` (aucun réseau : `payment` exécute plus tard) → avoir
  `StandaloneCreditNotes.credit`. Un refus de l'avoir défait le tout : rien n'est rendu,
  l'équipe voit le refus nommé et réessaie. L'argent ne part qu'après le commit.
- **SÉRIEUX — le virement (E5.9) est retiré d'E5.** Une route publique qui tient des
  places des jours et fabrique une facture puis un avoir à chaque tentative est un abus
  ouvert, et un virement tardif ou partiel n'a pas de traitement. Il demande sa propre
  conception (virement réservé aux acheteurs validés par l'équipe, ou facture à
  réception) : **plan à part, après E5**, à soumettre à Hugo.
- **SÉRIEUX — l'annulation par l'acheteur.** La colonne s'appelle
  `buyer_refund_hours_before` (entier nullable, heures avant le début ; nul = pas
  d'annulation). Le délai se juge **à la demande**. Une demande en attente tombe seule
  si le billet est scanné, la séance commencée ou l'événement reporté ; valider une
  demande sur un billet `used` est refusé (`TicketAlreadyUsedError`).
- **SÉRIEUX — « places prises » au report** = billets `valid` + `used` ; le report est
  déjà refusé tant qu'une garde `held`/`paying` existe (§ 6.3).
- **SÉRIEUX — SIBIL (E5.8)** : le format s'ouvre AVANT de bâtir ; s'il n'est pas public,
  E5.8 s'arrête et le dit.
- **MINEUR** — la facture ne lève pas la condition de sortie d'E4.6 (c'est l'avis de
  l'expert-comptable) ; les §§ 6.6 et 9 se lisent sous le § 12.

### 12.6 Tranché en bâtissant

**E5.0** (migration `20270101090000_les_droits_des_remboursements_de_folie_event`) :
`folie_event_refunds` et `folie_event_fiscal`, valeurs de `StaffResource` seulement,
accordées à l'administrateur par la graine et à l'écran en production. Le `write` de
`folie_event_fiscal` n'ouvre rien de plus que la lecture : un export ne s'écrit pas.

**E5.1a** (migration `20270101100000_les_decisions_de_remboursement_de_folie_event`,
code sous `ticketing/refunds/`) :

- **Il n'existe aucune contrainte SQL sur `ticket.cancellation_reason`** (vérifié le
  2026-12-19 dans les migrations) : le § 6.2 parle d'« élargir la contrainte » en
  E5.1b, il n'y en a pas. Le relecteur (`ticket.mapper.ts`) est la seule garde ;
  E5.1a lui apprend `refunded`, et E5.1b n'a rien à élargir pour le billet. Ajouter
  une contrainte sur ce motif serait une décision à part.
- **La commande apprend à lire l'état `refunded`** (§ 6.1, « la commande passe
  `refunded` ») sans que rien ne l'écrive : `purchase_state` (SQL) ne l'admet pas
  encore. **E5.1b** élargit `purchase_state` et pose l'état — même découpage que le
  motif du billet.
- **La règle « `whole_purchase` seulement si tous les billets payés sont visés »
  n'est pas en SQL** : elle lie deux tables écrites l'une après l'autre (décision,
  puis lignes) ; un déclencheur différé serait la seule forme. Elle vivra dans
  l'agrégat de la décision, en E5.1b. En SQL : motif, portée,
  `event_cancellation_id` ⇔ motif `event_cancelled`, `paid_unfulfilled` ⇒
  `whole_purchase`, un billet rendu une fois (`refund_decision_line_ticket_key`),
  décisions et lignes ni modifiées ni supprimées (déclencheur).
- **`refund_decision` et `order_refund` portent `legal_entity_id`** (et la décision
  `event_id`) : le mur est dans la requête, et le suivi d'E5.2 lit par événement.
- **Aucune écriture de décision en E5.1a** : ni agrégat ni dépôt d'écriture, faute
  d'appelant (pas d'interface pour plus tard). `isCancelled` lit déjà la décision
  `whole_purchase` (port étroit `WholePurchaseRefunds`) ; son cas vrai n'est éprouvé
  qu'avec un double, l'e2e viendra avec le geste.
- **`onRefundOutcome` recopie la position entière** de `payment` (`chargedCents`,
  `refundedCents`) dans `order_refund`, à chaque issue, sans fait ni journal : la
  projection est une écriture nue justifiée (`payment` recalcule, la billetterie
  recopie). Une position incohérente (remboursé > encaissé) est refusée par le
  domaine et par le `CHECK` ; elle défait la transaction de `payment`, ce qui est le
  comportement voulu par le plan (« en SQL »), à surveiller si `payment` constate un
  jour un remboursé hors plateforme au-delà de l'encaissé.

**E5.1b** (migration `20270101110000_le_remboursement_des_commandes_de_folie_event`,
code sous `ticketing/refunds/`, route `POST /folie-event/admin/purchases/:id/refunds`,
corps `{ ticketIds }`, droit `folie_event_refunds` seul, clé d'intention) :

- **La portée se déduit, elle ne se demande pas.** `RefundDecision.decide` pose
  `whole_purchase` quand les billets rendus sont TOUS ceux de la commande (ou qu'elle
  n'en a aucun, `paid_unfulfilled`) ; la règle ne peut donc pas être violée. Elle se
  lit au pied de la lettre : une commande rendue en deux gestes garde deux décisions
  `tickets`, et `isCancelled` reste faux — la commande passe quand même `refunded`
  quand `payment` a tout rendu (ci-dessous).
- **L'avoir n'est pas dans la transaction** : aucune facture de Folie Event n'existe
  avant E5.6, et `folie-event → invoicing` n'est pas ouvert. « Sans facture, pas
  d'avoir » (§ 6.6). E5.6 place `StandaloneCreditNotes.credit` après la demande à
  `payment`, dans `PurchaseRefunds.refund`, avant l'écriture de la décision.
- **L'ordre dans la transaction** : verrous (événement en partage, commande), billets
  annulés et places rendues, demande à `payment`, puis la décision **avec** ses
  demandes — le déclencheur refuse toute mise à jour d'une décision, ses
  `payment_request_ids` s'écrivent donc à l'insertion. Un refus à n'importe quelle
  étape défait tout (e2e : `payment` refuse au-delà du reste, aucun billet n'a bougé).
- **`sold` redescend, `high_water` non** : un billet remboursé rend sa place comme un
  billet annulé par l'équipe (`cancel-ticket-by-team.ts`, `paid: 1`). Le § 6.2 dit
  « `sold` ne bouge pas » ; la question 8 (le prix ne redescend jamais) est tenue par
  `high_water`, et garder deux comptes de places payées divergents pour le même geste
  ferait mentir `sold`. La place ne revient qu'avant la séance.
- **Un billet déjà annulé** par l'équipe ou avec sa soirée se rend sans être touché
  (son motif reste) ; un billet entré est refusé (`TicketAlreadyUsedError`) ; un
  billet déjà dans une décision, refusé. Un billet rendu à 0 € (remise totale) a sa
  ligne, sans demande à `payment`.
- **Une seconde décision sur une commande déjà rendue en entier est refusée**
  (`WholePurchaseRefunds`, sous le verrou de la commande) : sans quoi une commande
  `paid_unfulfilled`, encore dans cet état tant que `payment` n'a pas rendu, aurait
  une décision par clic.
- **La commande passe `refunded`** dans `onRefundOutcome`, quand la projection dit
  rendu = encaissé ; une commande `refunded_by_hand` le reste. `purchase_state`
  admet `refunded` (contrainte élargie).
- **« À rembourser »** ne montre plus une commande `paid_unfulfilled` qui a sa
  décision, ni un billet annulé qu'une décision a rendu ; « remboursé à la main »
  compte les mêmes billets. Les deux routes restent sous `folie_event_guests`.
- **Le détenteur** reçoit l'e-mail « billet annulé » (variante équipe, « le
  remboursement suit ») pour chaque billet que le geste annule.
- La demande de l'acheteur et l'aperçu sont le sous-lot **E5.1c**, ci-dessous.

**E5.1c** (migration `20270101120000_la_demande_de_remboursement_de_folie_event`,
code sous `ticketing/refunds/` et `programme/event/`) :

- **Le délai est un réglage à part de l'événement**, pas un champ du paiement :
  `PUT /folie-event/admin/events/:id/buyer-refund` (`{ version, buyerRefundHoursBefore }`,
  droit `folie_event_programme`, fait `folie_event_event.buyer_refund_changed`), sur le
  modèle du quota d'offerts. Le mettre dans `PaymentSettings` aurait élargi le contrat
  servi `PUT …/payment` (schéma strict) et la table `recurring_event`. Conséquence
  assumée : **une date de rendez-vous naît sans délai** (`null`, pas d'annulation par
  l'acheteur) ; l'équipe le règle date par date. De 0 à 720 heures (trente jours), en
  heures entières ; 0 = jusqu'au début de la séance.
- **Le délai voyage par `EventLocks`** (`LockedEvent.buyerRefundHoursBefore`), lu sous
  le verrou que la demande prend de toute façon (événement en partage, puis commande).
- **La route publique suit « mes billets », pas le § 7 à la lettre** :
  `POST /folie-event/public/tickets/:ticketId/refund-wish`, le jeton dans l'en-tête
  `X-Folie-Event-Access-Token` (jamais dans l'adresse) ; jeton absent, faux ou d'une autre
  commande = le même 404. Anti-abus : 10 requêtes par minute et par IP (`@Throttle`),
  idempotente par nature — une seule demande en attente par billet
  (`refund_wish_one_pending_per_ticket`, unicité partielle), relue sous le verrou de la
  commande avant d'en créer une (exception datée dans `write-idempotence-exceptions.json`).
  Aucun e-mail de confirmation à l'acheteur en E5.1c.
- **Le motif de décision `buyer_request`** est ajouté (contrainte élargie, contrat du
  fait `folie_event_purchase.refunded` élargi) : la validation n'est ni un geste
  spontané de l'équipe (`team_gesture`) ni un report (`rescheduled_refund`).
  `RefundDecision.decide` accepte ce motif ; la portée se déduit toujours.
- **`refund_wish.reason` n'admet que `buyer_request`** ; le report (E5.3b) élargira la
  contrainte. Une demande tranchée ne change plus (déclencheur), aucune ne s'efface.
- **« Tombe seule » se matérialise à la validation**, pas au scan : la liste
  `GET …/admin/events/:id/refund-wishes` dit pour chaque demande ce que la validation en
  ferait maintenant (`willLapse` : `ticket_used`, `ticket_refunded`, `session_started`),
  et la validation écrit `lapsed` avec sa raison. Toucher la porte pour cela aurait
  élargi le lot. Un billet annulé par l'équipe (l'argent gardé) s'accorde encore. Le
  report ajoutera sa raison de chute.
- **Validation en lot : `POST …/admin/refund-wishes/validate`** (`{ wishIds }`, 1 à 100,
  clé d'intention, droit `folie_event_refunds`). **Les demandes d'un seul événement
  par lot**, et **tout le lot dans une transaction** : l'événement en partage, puis les
  commandes dans l'ordre de leur identifiant, puis leurs demandes `FOR UPDATE` — deux
  lots ne se croisent pas. Une décision par commande (motif `buyer_request`) pour ses
  demandes accordées, par le même `PurchaseRefunds` qu'E5.1b. Un refus (`payment`, un
  billet qui change) défait tout le lot, nommé ; une demande déjà tranchée par un
  autre lot est ignorée. Une demande tombée n'écrit aucun fait au journal.
- **L'aperçu** `GET …/admin/purchases/:id/refund-preview` (droit `folie_event_refunds`)
  : chaque billet, son prix payé et son taux, ce qui l'empêche de se rendre
  (`refundBlockOf`, le même jugement que la décision), la demande de l'acheteur en
  attente, et le compte qui a encaissé. Il ne lit pas `order_refund` (aucun lecteur
  de la projection n'existe encore).
- **« Mes billets » ne dit pas encore** si un billet a une demande en attente ni
  jusqu'à quand on peut la faire : la vue publique n'a pas changé (front à venir).
- `ticket.ts` passait 300 lignes : les contrôles d'émission vont dans
  `ticket-issue-checks.ts`.

**E5.2** (migration `20270101130000_l_annulation_payante_de_folie_event`, code sous
`ticketing/refunds/` et `programme/event/`, canal `PaidEventCancellations` déclaré par
le programme) :

- **Deux routes d'annulation, pas une.** `POST …/admin/events/:id/cancel`
  (`folie_event_programme`) reste telle qu'elle est servie : elle annule tous les
  billets, les payés gardant leur argent (ils vont à « À rembourser »). La nouvelle
  `POST …/admin/events/:id/paid-cancellation` (`{ version, reason, purchases,
amountCents }`) écrit la décision et ne touche que les gratuits et offerts
  (`CancelledEventTickets.cancelUnpaid`). Refuser l'ancienne route sur une soirée payée
  aurait retiré au front servi le seul moyen d'annuler tant que l'écran neuf n'existe
  pas ; le front basculera sur la nouvelle.
- **Le droit : `folie_event_refunds` seul** sur `paid-cancellation`, l'aperçu et le
  suivi. Le § 7 demande `folie_event_events` **et** `folie_event_refunds` ;
  `@AdminSurface` n'exprime que « l'un ou l'autre ». Le droit retenu est celui par
  lequel seul l'argent part ; le mur des sociétés reste celui du programme. Un « et »
  demanderait une garde à part : décision à reprendre si l'on veut les deux.
- **La « version vue » de l'aperçu est son annonce** : le nombre de commandes payées
  qui ont un billet à rendre et le montant de ces billets, relus sous le verrou
  exclusif. Un achat payé, un remboursement ou un billet entré entre l'aperçu et la
  validation change l'un des deux : `CancellationPreviewOutdatedError` (409), qui dit
  le compte d'aujourd'hui. `event_cancellation` garde l'annonce validée ; une soirée ne
  s'annule qu'une fois (`event_cancellation_once_per_event`). Rejouée au même motif,
  l'annulation ne refait rien, aucune décision de plus.
- **Ce que l'exécuteur rembourse, par commande** (`RefundDecision.forEventCancellation`)
  : tous les billets qui se rendent encore selon `refundBlockOf` — valides, ou annulés
  l'argent gardé (par l'équipe, ou par l'ancienne route) ; **jamais** un billet entré
  (q4) ni un billet déjà rendu par une décision, demande accordée comprise (sans ce
  filtre, `refund_decision_line_ticket_key` refuserait la décision entière). La portée
  est `whole_purchase` si tous les billets de la commande sont rendus par elle. Le
  billet valide passe `cancelled` motif `event_cancelled` (pas `refunded` : la ligne de
  décision dit qu'il est rendu), sa place revient, le détenteur reçoit
  `folie-event.event-cancelled` (clé par détenteur, la même que pour les gratuits).
- **Les commandes dues se lisent en SQL** (`refundableTicketsOf`, le même jugement que
  `refundBlockOf`) : payées, sans décision pour cette annulation, avec un billet à
  rendre. Une commande traitée en sort d'elle-même ; une commande `paid_unfulfilled`
  n'y entre pas — elle reste dans « À rembourser » (`requestRemainder`, une personne).
- **Une commande refusée** (`payment` au-delà du reste, un billet qui change) défait sa
  transaction, est journalisée (`Logger.error`) et reprise au passage suivant ; elle
  n'arrête pas la tranche. Une commande qui échoue toujours reste « à traiter » au
  suivi : on la relance chez `payment` ou on la rembourse à la main.
- **Le lancement : le cron seul.** Le § 6.4 dit « lancé une fois après la validation ».
  Le programme ne peut pas appeler l'exécuteur de la billetterie hors de la
  transaction sans un second canal ni un post-commit que le dépôt n'a pas : le cron de
  rafraîchissement (`folie-event/admin/event-cancellations/sweep`, cinq minutes,
  `RecomputeGuard`, tranche de 100) le lance. Le suivi dit « 0 traitée » pendant au
  plus cinq minutes.
- **La cloche** : si une annulation a encore des commandes dues et n'a écrit aucune
  décision depuis une heure (ou depuis la décision elle-même), une notification
  `folie_event_cancellation.stalled` part à `folie_event_refunds:read`, une par arrêt
  (la clé porte l'heure du dernier progrès).
- **Le suivi** (`GET …/admin/events/:id/refund-tracking`) dit la décision validée, les
  commandes traitées et restantes, le montant demandé à `payment` et ce que
  `order_refund` dit rendu sur ces commandes. Il ne détaille pas encore les états
  « demandé, émis, arrêté » de chaque demande : `payment` ne les publie pas à la
  billetterie, et la projection n'en garde que le rendu. Sans décision,
  `cancellation` vaut `null` et tout vaut zéro (pas de 404 : la soirée existe).
- **Le fait `folie_event_purchase.refunded`** admet le motif `event_cancelled`
  (contrat élargi) ; l'annulation de la soirée garde son fait `folie_event_event.cancelled`.

**E5.3a** (migration `20270101140000_la_reemission_des_billets_de_folie_event`) :

- **La colonne `ticket.reissued_from` naît ici, pas en E5.3b.** Le § 6.3 met « la
  migration » en E5.3b ; mais lire `reissued_from` demande la colonne (le client
  Prisma la sélectionne), et une colonne nullable que rien n'écrit ne gêne pas l'API
  d'avant. E5.3a l'ajoute donc — unique, clé vers le billet d'avant, `CHECK` « pas
  lui-même » — **sans toucher `ticket_issued_by`** : son élargissement (« aucune
  origine et un billet d'avant ») reste à E5.3b, avec le geste. Un réémis d'une
  commande passe déjà la contrainte actuelle (il garde `purchase_id`).
- **Le relecteur** admet le motif `rescheduled` et `reissued_from`. `Ticket.restore`
  admet un billet sans origine s'il désigne un billet d'avant (le réémis d'une offre),
  refuse un réémis qui garde `offer_id` et un billet qui se désigne lui-même
  (`checkRestoredOrigin`, dans `ticket-issue-checks.ts`). Que la racine soit une offre
  se tiendra en SQL (E5.3b) : le domaine ne voit pas l'ancien billet.
- **Un billet reporté ne se rembourse pas** : `refundBlockOf` rend `rescheduled`
  (aperçu) et la décision lève `RescheduledTicketNotRefundableError` (409) — l'argent a
  suivi le billet réémis, qui se rend à sa place. **La portée l'ignore** :
  `whole_purchase` se juge sur les billets que la commande tient encore
  (`standingTicketsOf`), sans quoi une commande reportée ne serait plus jamais
  « annulée » (`isCancelled`). Le jugement des billets quitte `refund-decision.ts`
  (300 lignes passées) pour `apps/lfd-api/src/folie-event/ticketing/refunds/domain/refund-blocks.ts`. Les lectures SQL (`refundableTicketsOf`,
  « À rembourser ») listent déjà les motifs qui gardent l'argent : `rescheduled` en est
  exclu sans changement.
- **`refund_wish.reason` se lit `rescheduled_refund`** (le mot du motif de décision
  qui l'accordera), sans que la contrainte SQL l'admette encore : E5.3b l'élargit.
- **Ce qu'E5.3a ne fait pas, et qu'E5.3b doit porter avec ses écritures** — rien de
  cela ne casse la lecture, seulement le sens une fois le report écrit :
  - les lecteurs qui trouvent un billet offert par `offer_id` (quota d'offerts
    `prisma-offered-tickets.ts`, bilan des offres, liste des invités) ne voient pas son
    réémis : le quota baisserait d'un billet à chaque report. Il leur faut remonter
    `reissued_from` (CTE récursive : une séance peut être reportée deux fois) ;
  - la validation en lot accorde toute demande sous le motif `buyer_request`
    (`refund-wish-granting.ts`) : une demande `rescheduled_refund` devra donner une
    décision `rescheduled_refund` ;
  - une demande en attente sur un billet reporté passe `grant` au verdict, puis la
    décision la refuse (`rescheduled`) et défait le lot : il faut la raison de chute
    du report (§ 12.5, « l'événement reporté »), et la contrainte
    `refund_wish_lapse_reason` élargie.
- **Le gabarit `folie-event.event-cancelled`**, qui sert aux billets payés depuis
  E5.2, disait « nous revenons vers vous pour leur remboursement » — un contact
  qu'aucun mécanisme ne fait. Il dit maintenant « leur remboursement suit. Vous
  n'avez rien à faire. » (fr, en, it ; manifeste régénéré, empreintes du seul cas
  `paid` mises à jour). Il ne nomme pas le moyen de paiement : l'ancienne route
  d'annulation peut encore finir en « remboursé à la main ».
- **Dette laissée par E5.2, hors de ce lot** : une commande que `payment` refuse
  toujours (au-delà du reste, par exemple) est retentée par l'exécuteur à chaque
  passage, sans fin et sans geste pour l'en sortir — seul `Logger.error` la signale,
  et la cloche ne sonne pas tant que d'autres commandes avancent. Il faut un geste
  « traiter à part » (écrire qu'on la sort de l'annulation, nommé) ou un compteur
  d'échecs qui la retire du balayage et sonne : à concevoir, avec le suivi.

**E5.3b** (migration `20270101150000_le_report_des_seances_de_folie_event`, code sous
`programme/event/` — `apps/lfd-api/src/folie-event/programme/event/domain/entities/session-reschedule.ts`,
`apps/lfd-api/src/folie-event/programme/event/application/reschedule-session.ts` — et
`ticketing/reschedule/`, canal `TicketsOfRescheduledSession` déclaré par le programme) :

- **La route suit le reste du programme, pas le § 7 à la lettre** :
  `POST /folie-event/admin/events/:id/sessions/:sessionId/reschedule`
  (`{ version, session: { day, startTime, durationMinutes, doorsMinutesBefore, capacity },
venueId }`, droit `folie_event_programme`). La version vue est celle de
  l'événement, qui porte les séances ; une route par séance seule aurait dû la
  retrouver. Rejouée sur une séance déjà reportée, elle ne fait rien (204).
- **« La vente est fermée » = l'événement suspendu** (`paused`). Aucun état de
  vente n'existe par séance ; suspendre est le geste que l'équipe connaît.
  Reprendre la vente après le report est son geste à elle.
- **Le lieu est celui de l'événement, pas de la séance** (vérifié le 2026-12-19 :
  `session` n'a pas de lieu). q7 « date ET lieu » est donc tenue ainsi : le lieu
  change avec le report **seulement si la séance reportée est la seule de
  l'événement** (`VenueSharedBySessionsError` sinon, qui dit de faire un événement à
  part). Donner un lieu par séance aurait touché la page publique, la porte, le
  bilan et l'export : une décision à part, si un jour une soirée à plusieurs
  séances change de salle pour une seule.
- **L'ordre dans la transaction** : l'événement en exclusif (`load`), le domaine
  juge (vente fermée, séance pas commencée, date à venir, lieu), la nouvelle
  séance est écrite (`save`, l'ancienne archivée) **puis** la billetterie réémet —
  les billets neufs désignent la séance neuve (clé étrangère). La billetterie
  refuse (garde `held`/`paying`, billet entré, jauge < valides + entrés) et tout est
  défait. Les places quittent `seat_stock.taken` de l'ancienne et entrent dans celui
  de la nouvelle (`SessionSeatMoves`) ; `ticket_type_stock` ne bouge pas.
- **Le réémis d'une offre porte `reissued_offer_id`, l'offre racine** — écart au
  § 6.3 et à la consigne d'E5.3a (« remonter `reissued_from` par une CTE
  récursive »). Un billet sans aucune origine cassait `holderOfTicket` : le report
  d'une soirée avec un invité, puis son annulation, levait `TicketWithoutHolderError`
  et défaisait l'annulation entière ; « mes billets » par le lien de l'offre, le
  retour du billet et l'annulation par l'équipe tombaient pareil. Une CTE dans les
  trois lecteurs de l'offre n'aurait rien réparé de cela. `offer_id` reste unique
  (une offre, un billet) et reste sur le billet d'origine ; le réémis porte l'offre
  dans une colonne non unique, recopiée de billet en billet (`ticket_reissue_keeps_origin`,
  déclencheur : un réémis garde l'inscription, la commande ou l'offre racine du
  billet qu'il remplace). `ticket_issued_by` devient « une seule parmi
  l'inscription, l'offre, la commande et l'offre racine », posée `NOT VALID` puis
  validée. Les lecteurs de l'offre (quota, bilan des offres, liste des invités) lisent
  `offer_id OU reissued_offer_id` sans récursion ; le bilan ne compte pas comme
  « annulé » un billet d'offre annulé par le report. E5.3a lisait un réémis d'offre
  sans origine : ses deux tests de relecture disent maintenant l'offre racine.
- **L'e-mail du report** `folie-event.session-rescheduled` (fr, en, it ; manifeste
  régénéré, empreintes ajoutées) : un par détenteur, ses billets **neufs** (un QR
  chacun — l'identifiant change, l'ancien QR ne passe plus), la date d'avant, la
  nouvelle et son lieu ; payés, « jusqu'au {la veille} inclus ». Il part dans la
  transaction du report, la clé porte la séance neuve (un second report repart).
  L'écran du report n'existe pas encore (front à venir) : il devra rappeler
  d'ouvrir des accès de porte à la nouvelle séance (§ 6.3, point 4).
- **q5, « jusqu'à la veille »** : un billet réémis se rend sous le motif
  `rescheduled_refund` jusqu'à minuit (heure de Paris) le jour de sa séance, même
  si l'événement n'accorde aucun délai ; au-delà, le délai ordinaire de l'événement
  reprend (`buyer_request`). Même route publique que q3 ; le motif se déduit du
  billet, il ne se demande pas.
- **Une demande en attente sur un billet reporté tombe** (`session_rescheduled`,
  contrainte `refund_wish_lapse_reason` élargie) au lieu de faire échouer le lot :
  le billet d'avant ne se rend plus, son réémis se demande à part. La validation en
  lot écrit **une décision par motif** et par commande (`buyer_request` puis
  `rescheduled_refund`) ; le fait `folie_event_purchase.refunded` admet
  `rescheduled_refund` (contrat élargi).
- **La dette (1) d'E5.2 est bâtie : le compteur d'échecs** (`cancellation_refund_failure`,
  agrégat `CancellationRefundFailure`). Chaque refus de l'exécuteur compte, dans sa
  propre transaction (celle de la commande vient d'être défaite), avec le refus
  nommé ; au **cinquième** (vingt-cinq minutes de cron), la commande sort du
  balayage et la cloche `folie_event_cancellation.refund_set_aside` sonne une fois
  pour `folie_event_refunds:read`. Le suivi (`refund-tracking`) liste les commandes
  mises de côté et leur dernier refus (`setAside`, champ ajouté). L'équipe corrige la
  cause chez le prestataire (ou rembourse à la main), puis relance :
  `POST /folie-event/admin/event-cancellations/:cancellationId/purchases/:purchaseId/retry`
  (`folie_event_refunds`, fait `folie_event_purchase.cancellation_refund_retried`) —
  le compte repart de zéro. Rejouée, la relance ne fait rien. Le seuil de cinq est
  une proposition, pas une décision de Hugo.
- **Ce qu'E5.3b ne fait pas** : l'écran du report et du suivi (front) ; « mes
  billets » ne dit pas encore jusqu'à quand le remboursement après report se
  demande ; aucun e2e ne tue l'exécuteur entre le compte et la mise de côté (le
  compte est une écriture d'un rang, sous verrou).

**E5.4** (aucune migration ; code sous
`apps/lfd-api/src/folie-event/ticketing/report/`, route
`GET /folie-event/admin/events/:id/report`, droit `folie_event_programme` — § 12.1) :

- **Lu dans `folie_event` seul, en cinq requêtes de comptage**, la société dans chaque
  `where` ; aucune ligne ne se charge pour être comptée en mémoire. Les formes sont
  locales à la billetterie (`event-report.views.ts`), comme celles d'E5.2 : aucun
  contrat du back-office ne bouge avant l'écran.
- **Un billet se compte une fois, par sa vente.** Par origine (vendus, offerts,
  gratuits) : émis = billets sans `reissued_from` ; tiennent = valides ou entrés ;
  annulés = annulés **sauf** sous le motif `rescheduled`. Une chaîne de reports n'a
  donc qu'un billet qui tient ou qui est annulé autrement, sans récursion. Les réémis
  se comptent à part (`reissued`), les billets rendus par une décision aussi
  (`refunded`). La valeur est celle des billets qui tiennent : le prix payé, la
  valeur de l'offre (lue par `offer_id` ou `reissued_offer_id`), rien pour un gratuit.
- **Deux nets, et c'est voulu.** Seule la ligne de décision porte un taux ; ce que
  `payment` a rendu (`order_refund`) est par commande. Par taux : encaissé (prix payé
  des billets vendus, réémis exclus), remboursement **décidé**, net = encaissé −
  décidé. Au total : encaissé (`purchase.total_cents` des commandes payées),
  décidé, **rendu** par `payment`, **à rendre** = Σ par commande de
  max(décidé − rendu, 0), net = encaissé − rendu. Répartir le rendu d'une commande
  entre ses taux aurait été inventer une répartition que personne n'a écrite.
- **Une commande payée sans billet** (`paid_unfulfilled`) n'a pas de taux : son
  encaissé se dit à part (`unticketedCents`) ; sa décision (sans ligne) rend tout son
  encaissé.
- **« Remboursé à la main » n'est pas déduit du net** : le montant rendu chez le
  prestataire n'est écrit nulle part (E4). Le bilan dit le nombre de ces commandes et
  leur encaissé (`refundedByHand`), sans fabriquer de montant. Doute : un écran qui
  additionnerait les deux surévaluerait le net de ces commandes.
- **Les présents** = billets entrés + entrées sans billet (`door_presence`, toutes
  séances de l'événement, reportées comprises) ; les sorties se disent à part et ne
  retirent personne.
- **Ce qu'E5.4 ne fait pas** : l'écran du bilan (front) ; un détail par séance ou par
  tarif.

**E5.5** (aucune migration ; code sous
`apps/lfd-api/src/folie-event/ticketing/fiscal-export/`, route
`GET /folie-event/admin/fiscal-export?legalEntityId=&from=&to=`, droit
`folie_event_fiscal`, `ZodQuery` strict) :

- **« Comme La Folie Coffee » se lit comme la FORME du fichier, pas comme le
  journal VE3.** L'export du commerce (`lafoliecoffee/accounting/`, ouvert le
  2026-12-20) est un journal d'écritures **par pièce** — facture ou avoir numéroté,
  compte client, comptes de produit et de TVA par taux de l'activité —, gardé et
  exporté une fois. Folie Event n'a **aucune pièce** avant E5.6, et ses comptes
  (`ENTITY_VAT_ACCOUNTS`, comptes de produit par activité) vivent dans le commerce,
  que la matrice interdit d'importer. Écrire un VE3 sur des commandes sans numéro
  de facture aurait inventé des pièces. E5.5 bâtit donc le registre du § 6.5 —
  une ligne par vente d'origine — **dans le format des fichiers du commerce**
  (`platform/csv` : `;`, virgule décimale, UTF-8 avec BOM, CRLF, tout cité,
  injection de formule neutralisée), téléchargé en `text/csv`. **Le journal VE3 de la
  billetterie et le « compte client commun » des particuliers (q12) sont à
  E5.6**, avec les factures qu'ils exportent ; ses comptes devront être une
  donnée de Folie Event (ou de `legal-entities`), pas une copie du commerce.
- **Une lecture, pas une pièce** : le fichier se recalcule à chaque appel, rien
  ne se garde (§ 9 « lecture seule »). Il se relit à l'identique tant que rien
  ne bouge ; un remboursement le change, et c'est voulu — il dit l'état final.
- **La période** : des jours de Paris, tous deux compris, au plus 366
  (`FiscalPeriod`, refus nommés : à l'envers, trop longue, jour inexistant).
  Une vente s'y place par `issued_at` **du billet d'origine** comparé à minuit
  de Paris. Une société hors du mur (ou inconnue) répond 404.
- **La chaîne d'un report** se suit en SQL (CTE récursive sur `reissued_from`) :
  séance finale, lieu, état et date d'annulation viennent du dernier billet ;
  le reste est imprimé sur le billet d'origine (`print_*`). Le remboursement
  décidé est la somme des lignes de décision de toute la chaîne.
- **Colonnes** : exploitant, événement, séance d'origine, séance finale, lieu
  (final), tarif, mention (Payant / Offert / Gratuit), prix TTC, taux, code du
  billet d'origine, commande (son identifiant : une commande n'a pas de
  numéro), état de la commande, état du billet, remboursement décidé, émis le,
  annulé le. Une valeur inconnue en base (mention, état, motif) refuse le
  fichier entier, en nommant le billet, plutôt que d'écrire un mot inventé.
- **Le montant d'un remboursement « à la main » n'est pas ajouté** (signalé
  par E5.4). Un registre par billet n'en a pas besoin : la ligne dit le prix
  payé, l'état de la commande « Remboursée à la main » et laisse le
  remboursement décidé vide. Une colonne saisie au geste demanderait d'élargir
  le corps de la route servie et ne vaudrait que pour l'avenir, alors
  qu'E5.1b a remplacé ce geste par un vrai remboursement. Doute écrit : si le
  cabinet demande ce montant (pour le VE3 d'E5.6, un avoir), il faudra
  l'ajouter alors, colonne nullable additive, saisie facultative.
- **Ce qu'E5.5 ne fait pas** : l'écran (front) ; le journal VE3 (E5.6) ;
  SIBIL (E5.8).

**E5.6** (migration `20270101160000_la_facture_des_achats_de_folie_event`, code sous
`apps/lfd-api/src/folie-event/ticketing/invoices/`, routes
`PUT /folie-event/public/selections/:id/billing`,
`GET /folie-event/public/tickets/invoice` — le jeton de « mes billets » —,
`GET /folie-event/admin/events/:id/invoice-refusals` et
`POST /folie-event/admin/purchases/:id/invoice`, ces deux sous `folie_event_programme`) :

- **L'application émettrice s'écrit `folie-event`, pas `folie_event`** : le § 6.6 dit
  « élargie à `folie_event` », mais la forme d'un identifiant d'application
  (`IssuingApplication`, `^[a-z][a-z0-9-]*$`) refuse le souligné. La contrainte
  `invoice_issuing_application_known` admet `('lafoliecoffee', 'folie-event')`,
  remplacée `NOT VALID` puis validée.
- **L'adresse de facturation est un geste à part de la sélection** (`PUT …/billing`),
  pas un champ de l'ouverture : à l'ouverture, aucun tarif n'est choisi, et élargir
  le corps servi de `POST /public/selections` aurait cassé son schéma strict.
  Elle vit sur la sélection (`selection.billing`, jsonb), pas sur la commande :
  figée dès « payer » (la sélection ne change plus), relue par la facture.
  `Selection.startPaying` refuse une place payante sans elle
  (`BillingDetailsRequiredError`, 409) — l'invariant est dans l'agrégat.
  Raison sociale ⇒ SIREN exigé (sans quoi `invoicing` refuserait la facture) ;
  SIREN ou TVA sans raison sociale, refusés. La vue de la sélection rend
  `billing` (champ ajouté).
- **`Invoices.check` ne sert pas ici** : il juge une facture de bons
  (`InvoiceRequest`, bons obligatoires). Le jugement des parties sans rien écrire est
  la lecture `IssuanceReadiness`, qui apprend la sorte d'acheteur (`buyerKind`,
  facultatif : absent, une société — rien ne change pour le commerce) ; `invoicing`
  publie `isSellerRefusal` pour trier vendeur et acheteur. **À la publication** d'un
  payant (et à la reprise de la vente), les refus du **vendeur** s'ajoutent aux
  manques (`PublicationConditions.sellerCannotInvoice`). **À « payer »**, seuls ceux
  de l'**acheteur** refusent (`BuyerNotInvoiceableError`) : une fiche de société qui
  se dégrade après la publication n'arrête pas la vente, la facture refusée entre
  dans « Factures à reprendre ».
- **Le fait `folie_event_purchase.paid`** part de `PurchaseFulfilment` quand l'issue
  est `applied` (billets émis, paiement tardif repris compris) — jamais sur un
  `refused`. Durable seulement, sans entrée au journal : le journal a déjà
  l'encaissement, et la facture y entre par `invoice.issued`.
- **L'abonné `folie-event.invoice-paid-purchase`** demande la facture dans la
  transaction de son reçu, verrous : événement en partage → commande → compteur de
  numérotation (pris par `invoicing`, en dernier). Une ligne par **billet d'origine**
  (un réémis au report ne se refacture pas), au prix payé et au taux imprimés ;
  acheteur `one_off_person` (nom de la sélection) ou `one_off_business` (raison
  sociale) ; payeur opaque = la commande ; carte (`48`), acquittée du total encaissé,
  échéance = émission ; période de livraison = les jours des séances. Les billets
  gratuits d'une commande payante n'ont pas de ligne.
- **Un refus est retenu, pas relivré** : refus de `invoicing` (codes, mis en phrases),
  refus de sa composition du vendeur (compte créancier manquant, levé sans code) ou
  refus du domaine (adresse absente, corps impossible), tous avant le numéro → `purchase_invoice_refusal`
  (essais comptés, refus du dernier essai), et le reçu est validé. Toute autre panne
  remonte et le relais rejoue. **« L'abonné réessaie quand la donnée est corrigée »
  se lit comme le geste de l'équipe** (`POST …/admin/purchases/:id/invoice`) : rien
  ne dit à la billetterie qu'une fiche de société a été corrigée, et un balayage
  automatique aurait rejoué des numéros d'essai sans fin. Reprise encore refusée :
  409 qui dit ce qui manque.
- **Le TTC encaissé fait foi, et ça ne tombe pas toujours** — ⚠️ point ouvert. Par
  taux, le hors-taxe est celui dont la ventilation EN 16931 de la facture
  (TVA = arrondi de la base × taux) retombe sur le TTC des billets (hors-taxe déduit,
  ±1 centime). **Certains TTC n'ont aucun hors-taxe** (à 20 % : 99 c ; mesuré sur
  1 € – 100 € : 5 % des totaux à 5,5 %, 9 % à 10 %, 17 % à 20 %). Ils sont refusés,
  nommés, et vont dans « Factures à reprendre » — où la reprise échouera encore. Les
  prix ronds passent ; une remise en pourcentage ou un prix dynamique au centime
  peuvent tomber dessus. **À trancher avec le cabinet** : une remise ou un frais de
  document d'un centime « arrondi » par taux, ou une TVA dérivée du TTC dans la
  facture (`le-ttc-fait-foi.md`).
- **`invoicing` compose le vendeur avec son compte créancier** (ICS et IBAN) pour
  toute facture, carte comprise (`composedInvoiceSeller`) : une société sans ICS ne
  peut ni publier un payant ni être facturée — la lecture lève
  `accounting.legal_entity.cannot_collect` au lieu de rendre un code. Constaté, pas
  changé (bloc `invoicing`) : la publication dit ce message comme un manque (et ne
  juge pas la facture d'une société hors service, déjà refusée), « payer » le laisse
  à la publication, l'abonné le retient dans « Factures à reprendre » ; les e2e de Folie Event dotent leurs deux sociétés d'un
  ICS, d'un IBAN, de mentions et d'un préfixe. Une société de billetterie qui ne
  prélève jamais devra quand même déclarer un ICS : à reprendre avec la facturation.
- **Le PDF** se rend après la validation (`InvoiceRendering`, `AfterCommit`) ; le
  commerce ne rend que les siennes (`send-invoice-notice` filtre sur
  `issuing_application = 'lafoliecoffee'`, test de régression). Le téléchargement par
  « mes billets » appelle `ensureRendered`, qui rend une pièce dont le rendu a échoué :
  une lecture qui peut ranger un fichier la première fois — assumé (idempotent,
  `invoicing` le décide), noté comme écart à « une lecture n'écrit rien ».
  **Aucun e-mail de facture.**
- **L'avoir vient APRÈS l'écriture de la décision**, pas avant comme le disait E5.1b :
  `purchase_credit_note` désigne la décision (clé étrangère). Même transaction :
  billets annulés → `requestAmount` → décision → avoir ; un refus de l'avoir
  (`RefundCreditNoteRefusedError`, 409) défait tout. Port `RefundCreditNotes`
  déclaré par le remboursement, tenu par `PurchaseCreditNotes`. Sans facture, rien.
  **Un remboursement décidé avant l'émission** (la facture arrive quelques secondes
  après le paiement) reçoit son avoir dans la transaction de l'émission
  (`creditOutstanding`), pour que facture et avoirs disent ce qui a été gardé.
- **La porte unique** : `EventInvoiceRequests` injecte seul `Invoices` et
  `StandaloneCreditNotes` dans `FolieEventModule`
  (`event-invoice-requests-door.spec.ts`) ; le test du commerce garde son module.
  L'outil commun du parcours est sorti dans
  `apps/lfd-api/src/platform/shared/__tests__/module-injections.ts`.
- **Le VE3 de la billetterie et le « compte client commun » des particuliers (q9, q12)
  ne sont PAS bâtis** : les comptes de vente et de TVA par activité vivent dans le
  commerce (`ENTITY_VAT_ACCOUNTS`), que la matrice interdit à Folie Event, et leur
  plan n'est pas écrit. Ce qu'il bâtira est décidé (q9) : un journal propre, par
  société émettrice `FEPART` et `FEPRO` de base, un compte individuel possible pour
  un professionnel. Les pièces portent ce qu'il lira : `issuing_application = 'folie-event'`,
  `buyer_kind` (`one_off_person` → compte commun), payeur = la commande. Le journal
  VE3 du commerce filtre déjà sur `lafoliecoffee`.
- **Ce qu'E5.6 ne fait pas** : les écrans (adresse dans le parcours d'achat,
  « Factures à reprendre », lien de la facture dans « mes billets ») ; l'e-mail de
  facture (avec son interrupteur) ; la facture d'une commande `refunded_by_hand`
  (aucune) ; le VE3 et le compte commun (ci-dessus).

**E5.8** (migration `20270101170000_la_declaration_sibil_de_folie_event`, code sous
`apps/lfd-api/src/folie-event/programme/event/`, route
`PUT /folie-event/admin/events/:id/sibil`, corps `{ version, reportsToSibil }`, droit
`folie_event_programme`, fait `folie_event_event.sibil_changed`) :

- **Le format s'est ouvert le 2026-12-20, et il n'est pas publié** (§ 12.5). Lu :
  la page du ministère (`culture.gouv.fr/thematiques/theatre-spectacles/pour-les-professionnels/sibil-systeme-d-information-billetterie`),
  sa FAQ, le décret n° 2017-926 cité. Ils disent **quoi** déclarer — par
  représentation, le trimestre écoulé, avant le 10 du mois suivant : nom du
  spectacle, domaine, lieu et type de lieu, nombre de billets et recette par
  catégorie (payant, jeune, scolaire, exonérés — les gratuits y vont —,
  abonnements et forfaits), les tarifs réduits dans le seul total ; une annulée
  facultative — et que la collecte « pourra être automatisée depuis n'importe
  quel système de billetterie ». **Aucun ne dit le format d'un fichier ni d'un
  appel.** L'application (`sibil.culture.gouv.fr`) expose sa description technique
  générée (`/v2/api-docs`, Swagger, version 2.24.16) : elle montre une route
  `POST /api/v2/declarations/importCsv` (un fichier, **colonnes non décrites**),
  deux formes de déclaration JSON qui ne s'accordent pas (`DeclarationV1DTO` :
  payant, jeune, scolaire ; `DeclarationDTO` : plein, abonnements et forfaits,
  total — recettes en nombre flottant, identifiants de spectacle, de lieu et de
  domaine **internes à SIBIL**, `idExtBilletterie`) et une authentification par
  compte déclarant. Ce n'est pas une documentation : rien n'y dit l'ordre ni
  l'encodage des colonnes, laquelle des deux formes vaut, la référence des
  domaines, ni un engagement de stabilité. **Aucun export n'est donc
  fabriqué** ; aucune donnée n'a été envoyée (lectures anonymes seulement).
- **Ce qui manque pour bâtir l'export**, à demander à `sibil.dgca@culture.gouv.fr`
  (Hugo ou l'expert-comptable, pas le code) : la spécification du fichier d'import
  (colonnes, séparateur, encodage, décimales) ou de l'API pour éditeurs de
  billetterie, l'accès d'un éditeur (compte, jeton), et le référentiel des domaines
  et types de lieu. Avec elle, l'export lira les seuls événements cochés, comme le
  registre d'E5.5 (même mur, même période en jours de Paris) ; il demandera sans
  doute une donnée par événement que nous n'avons pas (le **domaine** du spectacle,
  la **licence** d'entrepreneur de la société).
- **Le réglage s'appelle `reports_to_sibil`** (`reportsToSibil`), pas `sibil` comme le
  § 12.2 : un booléen nu ne dit pas ce qui est vrai. Colonne `BOOLEAN NOT NULL
DEFAULT false`, additive.
- **Il se règle comme le délai d'E5.1c, par sa route à lui**, pas dans `PUT …/payment`
  (schéma strict, contrat servi). Mêmes conditions : sur la version vue, en brouillon
  ou en ligne, **jamais sur un événement annulé ou archivé**. Doute écrit : la
  déclaration est trimestrielle et après coup ; un événement archivé avant d'être
  coché ne pourra plus l'être. Si l'export le demande, le réglage s'ouvrira aux
  archivés.
- **Une date de rendez-vous naît décochée**, et une copie aussi (`newState`) : le
  rendez-vous (`recurring_event`) ne porte pas le réglage, comme le délai d'E5.1c.
  L'équipe coche date par date.
- `event.ts` passait 300 lignes : la lecture
  (`apps/lfd-api/src/folie-event/programme/event/domain/entities/event-facets.ts`) et
  les réglages (quota d'offerts, délai, SIBIL —
  `apps/lfd-api/src/folie-event/programme/event/domain/entities/event-settings.ts`) en
  sortent par héritage ;
  `Event` garde les gestes.
- **Ce qu'E5.8 ne fait pas** : l'export SIBIL (ci-dessus) ; l'écran (la case à
  cocher, front) ; la vue publique ne dit rien du réglage.

### 12.7 E5.10 — le journal des ventes de la billetterie

Décidé par Hugo le 2026-12-20 (§ 3 bis, q9) : un journal propre à Folie Event, des
comptes par société émettrice, `FEPART` et `FEPRO` communs de base, un compte
individuel possible pour un professionnel.

**En simple.** Chaque facture et chaque avoir de billets devient trois sortes de
lignes dans un fichier que le cabinet importe : le client au TTC, la vente au HT par
taux, la TVA par taux. Le client est `FEPART` pour un particulier, `FEPRO` pour une
société, ou le compte à elle si l'équipe lui en a ouvert un. Un fichier se génère
d'un geste, se garde tel quel, et une pièce n'y part qu'une fois — la même règle que
le journal de La Folie Coffee, sur une suite à part.

```mermaid
flowchart LR
  F[Facture ou avoir folie-event] --> K{Acheteur}
  K -- particulier --> P[FEPART]
  K -- société avec compte à elle --> I[son compte]
  K -- société sans compte --> R[FEPRO]
  P & I & R --> L[Lignes : client TTC, vente HT par taux, TVA par taux]
  L --> X[Fichier figé, une pièce une fois]
```

**Ce qui existe, ouvert le 2026-12-20.**

- `invoicing/channels/readings/entity-ledger.ts` : `EntityLedger.idsByEntity(app)`
  et `pieces(ids)` rendent les pièces d'une application par société, ventilées par
  taux. `folie-event → invoicing` est ouvert (E5.6).
- Le journal du commerce (`lafoliecoffee/accounting/`) : `ledgerEntries`,
  `ledgerCsv`, `LedgerExport` figé, `LedgerPending`. Folie Event ne l'importe pas
  (matrice) ; il **reproduit la forme** — huit colonnes, `;`, BOM, CRLF — sans
  partager le code : deux journaux qui divergeront (comptes, journal) se dupliquent
  (CLAUDE.md, `lafoliecoffee/shared`). `platform/csv/csv-cells.ts` se partage.
- Les comptes du commerce (`ENTITY_VAT_ACCOUNTS`, journal `VE3`, TVA `445700…`) sont
  des constantes du commerce. Folie Event n'en recopie aucune (pas de valeur
  inventée) : **ses comptes sont des réglages par société**, saisis par l'équipe.
- Le payeur opaque d'une pièce de billets est la **commande** (`purchase.id`) ; sa
  sorte se lit sur `selection.billing` : `companyName` nul → particulier ; sinon une
  société, **toujours avec un SIREN** (`BillingDetails` le refuse sans).

**Le modèle (contexte neuf `ticketing/ledger/`, schéma `folie_event`).**

- `ledger_settings` — une ligne par société : `journal_code` (obligatoire, sans
  défaut), `person_account` (défaut `FEPART`), `business_account` (défaut `FEPRO`),
  `sales_accounts` et `vat_accounts` (liste `{ ratePercent, account }`). Agrégat
  `LedgerSettings` : codes non vides, ≤ 20 caractères, lettres et chiffres
  majuscules ; un taux une fois par liste ; les comptes de personne et de société
  différents.
- `business_ledger_account` — `(legal_entity_id, siren)` unique, `code`, posé par
  l'équipe. Agrégat `BusinessLedgerAccount` : code au même format, différent de
  `FEPART`/`FEPRO` de la société ; **figé une fois posé** (comme le
  `payer_ledger_account` du commerce) — un compte qui change rendrait deux fichiers
  incohérents. Un code unique par société (`UNIQUE (legal_entity_id, code)`).
- `ledger_export` et `ledger_export_piece` — le fichier figé (référence
  `<journal>-<année>-<rang sur 4>`, nom `<référence>_<premier>_<dernier>.csv`, CSV
  gardé) et ses pièces, `invoice_id` **clé primaire** : une pièce ne part qu'une fois,
  tenu par la base. Déclencheurs : ni `UPDATE` ni `DELETE`.
- Le compte d'une pièce se décide **au moment du fichier** : une société qui reçoit
  son compte après coup garde ses pièces passées en `FEPRO`.

**Les refus (une pièce retenue ne bloque pas les autres).** Réglages absents ; un
taux sans compte de vente ou de TVA ; une pièce déséquilibrée (HT + TVA ≠ TTC) ; une
pièce dont la commande est introuvable. Chacun nomme la pièce et le geste
(« réglez le compte de TVA à 5,5 % dans les réglages du journal de <société> »).

**Les routes**, sous `folie_event_fiscal` (l'export fiscal a ce droit ; aucun droit
neuf) :

| Route                                                                          | Ce qu'elle fait                                       |
| ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `GET /folie-event/admin/ledger/settings/:legalEntityId`                        | les réglages, ou leur absence                         |
| `PUT /folie-event/admin/ledger/settings/:legalEntityId`                        | les pose (write)                                      |
| `GET /folie-event/admin/ledger/business-accounts?legalEntityId=`               | les sociétés facturées, et leur compte s'il y en a    |
| `PUT /folie-event/admin/ledger/business-accounts/:legalEntityId/:siren`        | ouvre le compte d'une société (write, une fois)       |
| `GET /folie-event/admin/ledger/exports`                                        | par société : prêtes, retenues et pourquoi ; fichiers |
| `POST /folie-event/admin/ledger/exports` `{ legalEntityId }` + clé d'intention | génère ; `409` nommé s'il n'y a rien                  |
| `GET /folie-event/admin/ledger/exports/:exportId/file`                         | le CSV gardé                                          |

**Migration** : additive, quatre tables neuves, aucun droit.

**Tests** : domaine (agrégats, écritures, CSV, choix du compte), application
(ports doublés : tri prêtes/retenues, une pièce une fois), e2e (facture et avoir
réels par `invoicing`, `FEPART`/`FEPRO`/compte individuel, second fichier vide → 409,
mur du droit).

**Doutes écrits, tranchés sans Hugo.**

- Le code du journal n'a pas de défaut : `VE3` est celui du commerce, et un code
  inventé finirait chez le cabinet.
- Aucun contrôle que le journal de Folie Event diffère de `VE3` : la billetterie ne
  connaît pas les codes du commerce. Le cabinet le verra à l'import.
- Les comptes de TVA sont réglés deux fois (commerce et billetterie) pour une même
  société : la règle est celle de la société et devrait vivre dans
  `legal-entities`. Le déplacer est un chantier à part.
- Les numéros 411 exacts restent au cabinet : `FEPART`/`FEPRO` sont les codes
  auxiliaires par défaut, modifiables dans les réglages.

**Ce que `vitruve` a contredit le 2026-12-20, et ce qui est retenu.**

- **BLOQUANT — l'avoir suit le compte de sa facture.** Table
  `purchase_ledger_account` (`purchase_id` clé primaire, `legal_entity_id`,
  `account`), écrite dans la transaction du **premier fichier** qui porte une pièce
  de la commande, jamais modifiée (déclencheur). Toute pièce suivante de la même
  commande (l'avoir) prend ce compte, même si la société a reçu entre-temps son
  compte individuel. Sans ligne, le compte se choisit comme ci-dessus.
- **SÉRIEUX — la sorte et le SIREN se lisent sur la pièce**, pas sur
  `selection.billing` : `LedgerPiece` gagne `buyerKind` et `buyerSiren` (`null`
  hors société), lus par `invoicing` sur l'acheteur figé. Ajout au canal, le
  commerce ne les lit pas. Le refus « commande introuvable » disparaît.
- **SÉRIEUX — un verrou par société** (`pg_advisory_xact_lock` sur
  `folie_event_ledger:<legalEntityId>`) autour de « lire le reste, compter le rang,
  écrire » ; le rang se compte **par société et par année**, `UNIQUE (legal_entity_id,
reference)`. Une violation de `invoice_id` sous verrou ne peut pas arriver ; si
  elle arrivait, elle sort en `409` nommé, pas en 500.
- **SÉRIEUX — le code du journal.** Refusé s'il vaut `VE3` (le journal du commerce,
  `ENTITY_VAT_ACCOUNTS.journal`, vérifié le 2026-12-20 ; constante nommée chez
  Folie Event, qui ne l'importe pas) ; unique entre sociétés
  (`UNIQUE (journal_code)`) ; **figé dès qu'un fichier existe** pour la société.
- **SÉRIEUX — borne de départ** : aucune. Aucune facture `folie-event` n'existe en
  production — la branche n'a jamais été déployée — donc aucune pièce n'a été
  saisie à la main. Le premier fichier les prend toutes.
- **SÉRIEUX — l'avoir** : le sens s'inverse (client au crédit, vente et TVA au
  débit), les montants restent positifs ; le net du fichier compte l'avoir en
  négatif. Testé sur un avoir réel en e2e.
- **SÉRIEUX — le format** : celui de
  `documentation/comptabilite/facturation/export-comptable-ve3.md`, décidé avec le
  cabinet le 2026-12-04 ; un test compare l'en-tête aux huit colonnes de ce doc. La
  huitième, « Canal », suit la règle du commerce (décidé par Hugo le 2026-12-23) : le
  compte qui a reçu la carte, vide si aucun paiement n'est connu ; un avoir a celui de sa
  facture. ⚠️ Reste à confirmer que le logiciel du cabinet l'importe.
- **MINEUR** — les taux se comparent en centièmes entiers (`Math.round(rate × 100)`) ;
  `?legalEntityId=` par `ZodQuery` strict, société inconnue → 404 ; une société
  étrangère n'achète pas en société aujourd'hui (SIREN exigé) : hors de ce lot.

**Tranché en bâtissant E5.10.**

- Cinq tables, pas quatre : `purchase_ledger_account` s'ajoute (arbitrage ci-dessus).
  Elle porte `export_id`, le fichier qui l'a figée, et aucune clé vers `purchase` :
  le payeur vient d'`invoicing`, opaque.
- Aucun fait n'est écrit au journal quand un fichier est généré : le fichier gardé
  dit qui l'a fait et quand.
- Doute : un compte commun (`FEPART`, `FEPRO`) changé dans les réglages après
  l'ouverture d'un compte individuel peut prendre le même code que lui ; le refus
  n'existe qu'à l'ouverture du compte individuel.
- Vu : une société acheteuse doit donner son numéro de TVA pour que sa facture
  s'émette (règle d'`invoicing`), le SIREN seul ne suffit pas.

### 12.8 L'écran du journal

Une page « Journal des ventes », `/folie-event/journal`, dans le menu Folie Events, sous
`folie_event_fiscal:read`. Poser, ouvrir et générer demandent `write` ; sans lui, la
page se lit et le dit.

- **Une société à la fois.** Un sélecteur s'il y en a plusieurs, dans l'adresse
  (`?societe=`). Dessous, trois parties :
  1. **À exporter** : le nombre de pièces prêtes, leur liste (numéro, jour, acheteur,
     compte, TTC, l'avoir en négatif) et le bouton « Générer le fichier », qui
     télécharge aussitôt. Les pièces retenues sont à part, chacune avec ses raisons ;
     elles n'empêchent pas les autres de partir, et la page le dit.
  2. **Fichiers générés** : référence, jour, pièces, net, « Télécharger ».
  3. **Comptes des sociétés clientes** : nom, SIREN, pièces, compte ou « FEPRO » (le
     compte commun réglé). « Ouvrir un compte » demande le code et prévient :
     définitif, et les commandes déjà parties au journal gardent leur compte.
- **Les réglages** s'ouvrent dans un panneau : code du journal, comptes communs,
  comptes de vente et de TVA par taux (une ligne par taux, les deux comptes côte à
  côte). `FEPART` et `FEPRO` sont proposés ; le journal et les comptes par taux
  restent vides, sans valeur suggérée. Le journal est verrouillé, avec sa raison, dès
  qu'un fichier existe.
- **Sans réglages**, la page commence par « Réglez le journal de <société> ».
- **La génération est définitive** : le bouton demande confirmation, avec le nombre de
  pièces et la société. La clé d'intention protège du double clic. Si le téléchargement
  échoue, le fichier reste dans « Fichiers générés » et l'erreur le dit.
- Les vues d'API sont dans
  `packages/contracts/backoffice/src/folie-event/ledger.ts`.

**Tranché en bâtissant l'écran** (2026-12-21) :

- **Toutes les sociétés gérées s'affichent**, même sans facture : le journal se règle
  avant la première vente.
- Une personne qui n'a que `folie_event_fiscal` entre dans l'espace Folie Events et
  arrive sur cette page.
- Un taux dont un seul compte est rempli s'enregistre ; ses pièces sont retenues, et
  le panneau le dit.
- Si la page ne peut pas être relue après une génération, elle bloque un second
  fichier jusqu'à relecture.

### 12.9 Les écrans du remboursement, de l'annulation, du report et du bilan

Aucune nouvelle entrée de menu : tout part de la fiche d'un événement. Deux sujets ont
leur page, parce qu'on y revient des jours durant et qu'on en partage l'adresse ; les
gestes d'un seul tenant sont des panneaux.

| Écran                                    | Adresse ou place                              | Droit pour le voir            | Droit pour agir                                       |
| ---------------------------------------- | --------------------------------------------- | ----------------------------- | ----------------------------------------------------- |
| **Remboursements**                       | `/folie-event/evenements/:id/remboursements`  | `folie_event_refunds:read`    | `folie_event_refunds:write`                           |
| **Bilan**                                | `/folie-event/evenements/:id/bilan`           | `folie_event_programme:read`  | `folie_event_programme:write` (reprendre une facture) |
| **Rembourser une commande** (panneau)    | depuis « Les inscrits » et « Remboursements » | `folie_event_refunds:write`   | le même                                               |
| **Annuler une soirée payante** (panneau) | carte « État » de la fiche                    | `folie_event_refunds:write`   | le même                                               |
| **Reporter une séance** (panneau)        | carte « Les séances », événement suspendu     | `folie_event_programme:write` | le même                                               |
| **Après la vente** (carte)               | la fiche : délai de l'acheteur, SIBIL         | `folie_event_programme:read`  | `folie_event_programme:write`                         |
| **Export fiscal** (carte)                | page « Journal des ventes »                   | `folie_event_fiscal:read`     | —                                                     |

- **Les acheteurs entrent dans « Les inscrits »** : la liste ne montrait que les
  inscriptions et les offerts, et rien ne menait à une commande payée. Une commande
  payée s'y lit avec son montant, son état et ses billets ; une commande qui attend son
  paiement n'y est pas.
- **Remboursements**, dans cet ordre : le suivi de l'annulation (seulement si la soirée
  payante a été annulée), les demandes des acheteurs (cochées, validées ensemble), « À
  rembourser » (qui demande aussi `folie_event_guests:read`, sinon la page le dit).
- **Rembourser** : l'aperçu, les billets cochés à la main (aucun d'office), le total,
  puis « Rembourser 30,00 € ». Un billet qui ne se rend pas reste visible avec sa
  raison. Une commande payée sans place se rend entière, sans choix.
- **Annuler** : avec le droit des remboursements, l'écran lit l'aperçu et le panneau dit
  combien de personnes, de billets et d'euros. Sans argent en jeu, le panneau simple
  reste. Une personne sans ce droit **ne peut pas** annuler une soirée qui a un tarif
  payant : l'ancienne route annulerait les billets en gardant l'argent ; l'écran dit
  quel droit demander.
- **Reporter** : proposé sur un événement suspendu et une séance à venir. Le lieu ne se
  change que si la séance est la seule. Le panneau dit que les billets sont réémis, que
  chaque détenteur reçoit un e-mail, et que les accès de la porte sont à rouvrir.
- **Bilan** : les billets par origine, la porte, la recette par taux, l'argent rendu et à
  rendre ; « remboursé à la main » se dit à part, jamais déduit. Puis les factures à
  reprendre, chacune avec ce qui manque.

**Tranché en bâtissant ces écrans** (2026-12-22) :

- **Les totaux d'une sélection viennent du serveur** (un écran ne somme pas des
  centimes) : `GET …/purchases/:id/refund-total?ticketIds=` et
  `GET …/events/:id/refund-wishes/total?wishIds=`, qui ne comptent que ce que la
  décision accorderait. Sans ce montant, rien ne se valide.
- **« À rembourser » dit combien rendre** (`dueCents`), et une commande mise de côté dit
  le nom de l'acheteur.
- **Reprendre une facture encore refusée garde la trace de l'essai** : le refus était levé
  dans la transaction et défaisait ses propres raisons.
- **L'annulation simple refuse au serveur** dès que la soirée porte de l'argent, quel que
  soit le prix du moment ([`plan-e4.md`](plan-e4.md), § 14.2).
