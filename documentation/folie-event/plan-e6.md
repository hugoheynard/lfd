# Folie Event — E6 : céder et revendre son billet

> ✅ **Bâti le 2026-12-23, les cinq lots** : céder, mettre en vente, acheter une revente, rembourser le
> vendeur, suivre au back-office. **Pas encore ouvert au public** : il manque l'accord de
> l'expert-comptable et une ligne aux conditions de vente (§ 3), une vraie carte de test et Safari.
> Les huit propositions du § 3 sont **actées par Hugo le 2026-12-23**. Il suit [`plan-e5.md`](plan-e5.md) (rembourser,
> reporter) et précise le § 4.8 de [`concept.md`](concept.md).

# Partie 1 — En simple

## 1. Ce qu'on peut faire à la fin d'E6

**Céder** : je donne mon billet à quelqu'un, avec son nom et son e-mail. Il accepte par un lien,
reçoit un billet neuf, et mon QR code ne marche plus. Aucun argent ne bouge.

**Revendre** : je remets mon billet en vente sur la page de la soirée. Je le garde tant que
personne ne l'a acheté. Vendu, l'acheteur reçoit un billet neuf et je suis remboursé sur ma carte.

```mermaid
flowchart LR
  V["Le vendeur remet<br/>son billet en vente"] --> P["Il apparaît quand la<br/>soirée est complète"]
  P --> A["Un client l'achète<br/>par le site"]
  A --> N["Billet neuf<br/>pour l'acheteur"]
  A --> M["L'ancien billet<br/>ne marche plus"]
  M --> R["Le vendeur est<br/>remboursé, juste après"]
  P -.->|"pas vendu à la<br/>fermeture"| G["Il garde son billet"]
```

## 2. Les règles à retenir

- **Une place revendue reste une seule place.** À la fin, ni la capacité, ni les quotas, ni
  l'échelle de prix n'ont bougé.
- **Le vendeur ne perd son billet que payé.** Une vente abandonnée le lui rend tel quel.
- **On ne rend l'argent que sur la carte qui a payé**, et jamais plus que ce qu'elle a payé.
- **On ne choisit pas à qui on vend.** Le premier billet mis en vente part le premier. Le vendeur
  et l'acheteur ne se connaissent pas : personne ne s'arrange à côté.
- **Un billet cédé ne se revend pas** : l'argent irait à qui l'a donné, pas à qui le tient.
- **Un billet gratuit ou offert ne se revend pas.** Il se rend, ou se cède.
- **La revente ferme avant l'ouverture des portes** : un billet ne peut pas être acheté par l'un et
  scanné par l'autre.

## 3. Ce que Hugo a tranché

Les huit propositions ci-dessous sont suivies telles quelles (Hugo, 2026-12-23).

Déjà décidé par Hugo le 2026-12-17 (`concept.md`, § 4.8) : le prix de revente au choix de l'équipe
par événement (prix du moment, prix payé, prix libre jusqu'au prix payé), et le remboursement sur la
carte.

| #   | Question                                                                        | Proposition                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Quand la revente s'ouvre-t-elle ?                                               | **Quand le tarif n'a plus de place**, par défaut ; « toujours » au choix de l'équipe. Sinon elle concurrence nos ventes                                                                          |
| 2   | Quand ferme-t-elle ?                                                            | **Deux heures avant l'ouverture des portes** par défaut, jamais moins d'une heure : un paiement commencé peut durer 45 minutes                                                                   |
| 3   | Celui à qui l'on cède doit-il accepter ?                                        | **Oui**, par un lien. Une adresse mal tapée ne fait alors perdre aucun billet, et le donneur peut reprendre son offre                                                                            |
| 4   | La cession est-elle ouverte par défaut ?                                        | **Oui pour un billet payé ou gratuit, non pour une invitation** : l'équipe l'a offerte à quelqu'un                                                                                               |
| 5   | Si le prix du moment est **plus bas** que le prix payé, que reçoit le vendeur ? | **Ce que l'acheteur paie.** On le lui dit avant qu'il mette en vente. ⚠️ Comptablement, la différence reste sur sa première vente : à confirmer avec l'expert-comptable                          |
| 6   | Garde-t-on des frais sur une revente ?                                          | **Zéro par défaut**, un montant en euros par billet au choix de l'équipe, affiché avant de mettre en vente. Chaque revente nous coûte un paiement de plus, et un remboursement peut être facturé |
| 7   | Un billet pris avec un code promo se revend-il ?                                | **Oui**, au plus au prix réellement payé en « prix payé » et « prix libre ». Un tarif **caché**, non : la page publique le révélerait                                                            |
| 8   | La soirée est annulée après une cession : qui est remboursé ?                   | **Celui qui a payé.** L'écran le dit au moment de céder, et l'e-mail au nouveau porteur aussi                                                                                                    |

**Avant une vente réelle** : une ligne aux conditions de vente (l'autorisation de revendre, qui est
remboursé), et l'accord de l'expert-comptable sur les questions 5 et 6 : dans les deux cas, une part
de la première vente reste encaissée alors que son billet est annulé.

---

# Partie 2 — La technique

Contredit par `vitruve` le 2026-12-23 ; ses objections sont dans le texte, et les plus lourdes
sont nommées au § 11.

## 4. Ce qui existe, ouvert le 2026-12-23

| Fait                                                                                                                | Où                                                                                     | Conséquence                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Le report annule un billet (`rescheduled`) et en crée un neuf qui le désigne (`reissued_from`) et garde son origine | `Ticket.rescheduleTo` ; déclencheur `ticket_reissue_keeps_origin`                      | **la forme de la cession** ; le déclencheur doit aussi tenir `transfer_id`, sinon un report rendrait le billet au donneur  |
| « Mes billets » charge par commande ou par inscription, et rend le QR de tout ce qu'il trouve                       | `prisma-holder-tickets.reader.ts`, `list-my-tickets.ts`                                | 🔴 le donneur garderait le QR du billet cédé : le **lecteur** doit filtrer par détenteur                                   |
| Tout billet réémis ouvre un remboursement « après report »                                                          | `wished-tickets.ts`, `prisma-pending-refund-wishes.reader.ts`                          | 🔴 à distinguer par le motif du billet d'avant                                                                             |
| Trois listes jugent si l'argent d'un billet annulé est encore gardé                                                 | `refund-blocks.ts` (`MONEY_KEPT`, `standingTicketsOf`), `prisma-refunds-due.reader.ts` | 🔴 chaque classement évident de `resold` casse l'argent (§ 6.5)                                                            |
| Les e-mails d'annulation écrivent à un seul détenteur par commande                                                  | `refunded-tickets.ts`                                                                  | à grouper par détenteur, le payeur prévenu à part                                                                          |
| Une ligne de remboursement porte le prix du billet, et un billet n'a qu'une ligne                                   | `RefundDecision.linesOf`, `refund_decision_line_ticket_key`                            | une fabrique à part, `RefundDecision.forResale`                                                                            |
| `payment` verrouille l'événement et la commande de l'**acheteur** avant `onPaid`                                    | `purchase-locks.ts`                                                                    | 🔴 ne jamais prendre ensuite la commande du **vendeur** (§ 6.4)                                                            |
| `recordSold` s'écrit avant les gardes et les billets                                                                | `purchase-fulfilment.ts`                                                               | 🔴 juger la revente **avant** toute écriture                                                                               |
| L'annulation d'un billet par l'équipe prend le billet, puis la jauge                                                | `refunded-tickets.ts`, `cancel-ticket-by-team.ts`                                      | sans effet aujourd'hui ; un interblocage possible dès qu'un paiement verrouille un ancien billet : à remettre dans l'ordre |
| Le plafond par adresse compte l'e-mail du porteur                                                                   | `prisma-address-seats.ts`                                                              | un billet cédé compte **toujours** pour l'adresse qui l'a pris, sinon on se ressert sans fin                               |

## 5. La cession (E6.2)

✅ **Bâti le 2026-12-23**, contexte `ticketing/transfer/`. Table `ticket_transfer` : le billet, sa
société, le destinataire, l'état `offered → accepted | withdrawn | closed`, ses dates. **Une seule
offre vivante par billet** (unicité partielle), dix offres au plus par billet : chacune envoie un
e-mail à une adresse que le donneur choisit.

- **Offrir** : `POST public/tickets/:id/transfer`, jeton de « mes billets ». Refusé : billet entré ou
  annulé, sous une demande de remboursement, séance commencée, événement qui ne l'autorise pas,
  invitation si l'équipe ne l'a pas permis, nom qui porte une adresse web (il part dans l'objet de
  l'e-mail), site sans adresse configurée, billet en vente (§ 6.2). Le billet reste valable, et son QR
  aussi.
- **Fermer la cession** au back-office arrête les offres à venir ; une offre déjà partie reste
  acceptable : la personne a reçu son lien.
- **Reprendre** : `DELETE` du même chemin. Idempotent. Demander son remboursement reprend l'offre.
- **Voir** : `GET public/transfers/offer`. Ouvrir le lien n'accepte rien : les messageries ouvrent
  les liens toutes seules.
- **Accepter** : `POST public/transfers/accept`. **Aucun secret en base** : le lien porte un jeton
  signé de genre `transfer` (`/billets/recevoir#<jeton>`), et le même jeton ouvre ensuite « mes
  billets ». Dans une transaction : l'événement en partage, la commande s'il y en a une, l'offre
  `FOR UPDATE`, le billet. L'ancien passe `cancelled`, motif `transferred` ; le neuf naît par
  `Ticket.transferTo()`, `reissued_from` posé, **sans attribution ni donnée de table**
  (`plan-de-table.md`, § 11). La jauge ne bouge pas.
- **Le détenteur** : `ticket.transfer_id`, et une quatrième sorte, `{ kind: "transfer" }`, lue en
  premier. `HolderTicketsReader` ne rend que les billets **tenus** : « mes billets », le renvoi par
  l'équipe et le rappel de la veille passent tous par lui. Le lien du donneur ne contient ni
  l'identifiant ni le QR du billet neuf (`folie-event-transfers.e2e-spec.ts`).
- **Le nouveau porteur** peut rendre un billet gratuit et céder à son tour. Il ne peut ni demander un
  remboursement, ni lire la facture : refusé sur la sorte de détenteur, pas sur l'écran.
- **Le rappel de la veille** ne part qu'aux inscriptions gratuites : le porteur d'un billet donné
  n'en reçoit pas.
- **L'argent reste à la commande** : `purchase_id` est gardé. Une soirée annulée rembourse la carte
  qui a payé ; le payeur et le porteur reçoivent chacun **leur** e-mail. Si la séance est reportée
  **après** le don, le payeur l'apprend et peut demander le remboursement, depuis son ancien billet ;
  accordé, il annule le billet du porteur, qui en est prévenu.
- **`transferred` sort de `standingTicketsOf`**, comme `rescheduled` : sinon une commande dont un
  billet a été cédé ne serait jamais remboursée « en entier ».
- **Oublier** : trente jours après la séance, le balayage horaire des rappels efface le nom et
  l'adresse des offres jamais acceptées.

**Pourquoi un motif et pas l'état `transferred` du concept** : chaque lecteur sait déjà qu'un billet
`cancelled` n'entre plus, téléphones hors réseau compris. La porte apprend seulement à dire
« cédé » (concept, § 4.4).

## 6. La revente

### 6.1 Les réglages, sur l'événement

✅ **Bâti le 2026-12-23**, carte « Revente entre clients » de l'événement, `PUT :id/resale`.
`resale_price` (`null` : fermée, par défaut ; `current`, `paid`, `seller`) ; `resale_opens`
(`sold_out`, `always`) ; `resale_closes_minutes` avant les portes (120, de 60 à trente jours, en
SQL) ; `resale_fee_cents`. Une date d'événement récurrent naît avec la revente fermée, comme elle
naît sans délai de remboursement : ces réglages ne se copient pas du modèle.

### 6.2 Mettre en vente (E6.3)

✅ **Bâti le 2026-12-23**, contexte `ticketing/resale/`. Table `resale_listing` : le billet, sa
commande, la séance, le tarif, le prix du vendeur s'il est libre, **la règle figée** (mode, frais, ce
que la carte a payé). États `listed → sold | withdrawn | closed`, une seule vivante par billet.
L'annonce est « tenue » tant qu'une garde vivante la désigne : pas d'état de plus, une garde rendue la
libère toute seule.

- **Mettre en vente** : `POST public/tickets/:id/resale { askedCents }`, jeton de « mes billets ».
  Refusé : billet payé zéro euro, reçu de quelqu'un, entré, annulé, offert à quelqu'un, d'un tarif
  caché ou retiré, sous une demande de remboursement ; revente fermée ; frais qui mangent le prix
  payé ; prix libre au-dessus du prix payé, ou qu'aucune facture ne peut porter au centime.
- **À l'inverse**, un billet en vente ne se donne pas et ne se demande pas en remboursement : il se
  retire d'abord. Les trois gestes prennent la même commande, ils ne se croisent jamais.
- **Ce que le vendeur recevra**, montré avant : `min(prix payé, prix de vente) − frais`
  (`resale-terms.ts`). En prix du moment, il peut changer jusqu'à la vente : l'écran le dit. **Une
  annonce dont ce montant ne serait pas positif n'est pas proposée** (`sellablePriceOf`, le même jugement
  pour la page et pour la garde).
- **Retirer** : `DELETE` du même chemin, idempotent, tant que personne ne la tient.
- **La fermeture** se juge à chaque geste, sur l'heure des portes et le réglage du moment. Le balayage
  horaire des rappels ne fait que ranger (`closed`), jamais une annonce tenue. L'équipe qui ferme la revente met donc fin aux
  annonces en cours ; celle qui change le prix ou les frais ne touche pas à ce qui a été promis.
- **L'ordre des verrous** : l'événement en partage, la commande du vendeur, l'annonce ou l'offre, **la
  jauge, puis** le billet (`SeatStockLocks`). L'équipe qui rembourse ou annule passe par là et ferme
  l'annonce ; tenue, le geste est refusé avec l'heure où réessayer. Une soirée
  annulée ou reportée ferme toutes ses annonces, l'événement en exclusif ; reporté, le billet neuf se
  remet en vente.

### 6.3 Acheter (E6.4)

✅ **Bâti le 2026-12-23.** La sélection et le paiement existants. `seat_hold.resale_listing_id`, une
place par garde, une seule garde non rendue par annonce (`seat_hold_one_per_listing`, unicité
partielle, l'arbitre entre deux acheteurs).

- `POST public/selections/:id/resale-lines { sessionId, ticketTypeId, count }` prend les plus
  anciennes annonces et fige le prix : celui de la **prochaine** place au rang atteint en prix du
  moment, sinon celui de l'annonce. Une annonce qu'un autre prend au même instant se saute
  (`SKIP LOCKED`) ; toutes tenues, les sélections échues de la séance sont rendues, puis on réessaie.
- **La garde prend une vraie place, au-delà de la capacité s'il le faut** (`takeBeyondCapacity`). Au
  paiement, l'ancien billet rend la sienne. Les quatre gestes qui rendent une garde sont donc
  **inchangés**, et `taken = billets + gardes` reste vrai à chaque instant. Le prix à payer : pendant
  45 minutes au plus, une place compte double.
- **Quand** : la séance n'a plus de place **ou** le tarif a épuisé son quota (ou « toujours »),
  `isResaleOffered`. La fenêtre de vente du tarif ne compte pas : un tarif clos se revend. La soirée
  publiée, la page ouverte et le plafond par adresse valent comme pour un achat.
- **La lecture publique** : `availability` porte `resales`, par séance et par tarif : le nombre de
  billets et le prix du premier. Jamais le vendeur, ni l'identifiant de l'annonce. La billetterie dit ce
  qui se vend (`ResaleTicketsOnSale`), le programme quand le montrer.
- **Un code promo ne s'applique pas** à une garde de revente : la remise serait prise au vendeur.

### 6.4 Payé (E6.4)

✅ **Bâti le 2026-12-23** (`ResoldTickets`). Dans la transaction de `onPaid`, l'ordre du § 6.0 de
`plan-e5.md`, les annonces entre la sélection et la jauge. **Tout se juge avant d'écrire** : chaque
annonce encore en vente, chaque ancien billet encore valide. Un seul manque, et toute la commande est
`refused` (`resale_gone`), places ordinaires comprises : payée sans place, à rembourser, ce que l'écran
de l'acheteur sait déjà dire.

Sinon l'ancien billet rend sa place payée (`giveBack`) et passe `cancelled`, motif `resold` ; la vente
suit son cours ordinaire. Places, ventes et rang de l'échelle finissent inchangés. Un paiement tardif ne
reprend **jamais** une revente, même en `overbook`.

🔴 **Le vendeur n'est pas remboursé dans cette transaction.** Elle tient la commande de l'acheteur ;
prendre celle du vendeur ferait que deux ventes croisées se bloquent l'une l'autre. Le fait
`folie_event_resale.sold` part avec elle, et un abonné durable rembourse ensuite.

### 6.5 Rembourser le vendeur (E6.4)

✅ **Bâti le 2026-12-23** (`ResaleRefunds`). `RefundDecision.forResale` : motif `resold`, une ligne, le
montant figé à la vente, portée toujours `tickets`. Puis `requestAmount`, l'avoir du même montant, le
fait au journal et l'e-mail au vendeur, dans la même transaction. Une seule fois par annonce
(`refund_decision.resale_listing_id`, unique), et la base refuse un autre montant que celui de la vente
(`refund_line_of_resale`). `decided_by` est nul pour ce seul motif.

**L'abonné qui échoue** est rejoué dix fois, de trente secondes à six heures, puis reste en lettre morte
(`retry-policy.ts`). « À rembourser » montre le vendeur dès la vente et jusqu'à son remboursement, avec
**« Relancer »** (`POST admin/resales/:listingId/refund`, droit de rembourser) : le même geste, dont le
refus se lit à l'écran.

**Où est rangé `resold`**, puisque chaque réponse évidente casse l'argent :

| Liste               | `resold`   | Sinon                                                                                                     |
| ------------------- | ---------- | --------------------------------------------------------------------------------------------------------- |
| `MONEY_KEPT`        | **dehors** | une soirée annulée avant le passage de l'abonné rendrait le prix entier au vendeur                        |
| `standingTicketsOf` | **dedans** | rembourser l'autre billet déclarerait la commande « rendue en entier », et le vendeur ne le serait jamais |
| « À rembourser »    | **dedans** | c'est le filet ; le montant se lit sur l'annonce, pas sur le billet                                       |
| « Déjà à la main »  | **compté** | un vendeur en attente et un autre billet dû : refusé, sinon l'un des deux serait oublié                   |

La commande d'un seul billet revendu moins cher reste `paid`, jamais `refunded` : tout n'a pas été
rendu. L'e-mail au vendeur part avec la décision, pas avant.

### 6.6 Ce que lisent la compta, le bilan et l'État

- **Factures** : l'acheteur a la sienne, au prix payé ; le vendeur a un avoir du montant rendu. En
  « prix du moment » à 35 € sur un billet payé 20 € : 20 − 20 + 35 = 35 € encaissés pour une place.
- **Le bilan** compte une revente à part : ni une annulation ordinaire, ni une place de plus. L'ancien
  billet se retire des émis et des annulés ; `tickets.resold` dit combien de billets ont changé de mains,
  ce que les acheteurs ont payé et ce qui revient aux vendeurs. La recette les compte déjà : ces montants
  ne s'y ajoutent pas.
- **La liste des reventes** (`GET admin/events/:id/resales`, droit des inscrits), sur la page
  « Remboursements » de l'événement : celles en vente d'abord, dans l'ordre où elles partiront, puis les
  plus récentes ; qui vend, à quelles conditions, qui a acheté, et si le vendeur est remboursé.
- **La liste des inscrits** dit « Donné » avec le nom et l'adresse du nouveau porteur, et « Revendu » ;
  la porte reçoit les deux (`given`, `resold`), au lieu de « annulé ».
- **Le journal et l'export fiscal** voient une annulation et une vente, chacune avec son numéro. Les
  listes fermées de motifs (`ticket.mapper.ts`, `fiscal-export-labels.ts`, `credit-note-reasons.ts`)
  connaissent `resold` : un motif inconnu ferait échouer tout l'export.

## 7. Les données

Migrations additives ; la branche n'a jamais été déployée, les lecteurs apprennent donc les motifs
dans le lot qui les écrit. `ticket_transfer` et `resale_listing` refusent tout `DELETE` : trente jours
après la séance, le nom et l'e-mail d'une offre non acceptée se **vident**. Les adresses des
destinataires entrent au registre RGPD.

## 8. Les tests qui comptent

Cent acheteurs pour dix annonces ; un vendeur qui retire pendant qu'un acheteur garde ; mettre en
vente et offrir au même instant ; deux ventes croisées ; un paiement tardif après que l'annonce est
partie ; l'équipe qui rembourse un billet en vente ; une soirée annulée entre la vente et le
remboursement du vendeur ; un prix du moment tombé sous les frais ; un fait `sold` rejoué ; une cession
acceptée deux fois ; l'ancien QR à la porte ; et `taken = billets + gardes`, `sold` et `high_water`
inchangés, après chacun.

## 9. Les lots

| Lot  | Contenu                                                                                                | On peut alors              |
| ---- | ------------------------------------------------------------------------------------------------------ | -------------------------- |
| E6.1 | ✅ Les réglages, leur écran                                                                            | décider par événement      |
| E6.2 | ✅ La cession : le quatrième détenteur, API, e-mails, « mes billets », page d'acceptation, porte       | **donner son billet**      |
| E6.3 | ✅ La revente : mettre en vente, retirer, fermer à l'heure, l'ordre des verrous de l'équipe            | voir qui veut revendre     |
| E6.4 | ✅ L'achat, le remboursement du vendeur, **« À rembourser » et « relancer »**, la page de la soirée    | **revendre sans l'équipe** |
| E6.5 | ✅ Le back-office : les annonces, les reventes au bilan, le porteur d'un billet cédé dans les inscrits | suivre et dépanner         |

E6.2 ne bouge pas d'argent : il peut partir le premier. E6.3 ne s'ouvre pas au public sans E6.4.

## 10. Ce que ce plan n'a pas vérifié

- Ce que Stripe facture sur un remboursement, et s'il rend sa commission.
- La réponse de l'expert-comptable aux questions 5 et 6, et la TVA d'une revente.
- Si SIBIL attend une revente autrement qu'une annulation suivie d'une vente.
- Une facture de plusieurs billets se ventile sur leur somme : deux prix facturables un par un peuvent ne
  pas l'être ensemble, et la facture attend alors dans « Factures à reprendre ». Vrai de tout achat ; un
  prix libre le rend plus fréquent.
- Un téléphone de porte resté sans réseau depuis avant la revente laisse entrer l'ancien QR, comme pour
  toute annulation aujourd'hui. Le neuf entre aussi ; l'écart se voit au retour du réseau.

## 11. Ce que `vitruve` a changé

- **La jauge** : la première version sortait les gardes de revente du compte des places. Quatre gestes
  en rendent, elle en citait trois ; le quatrième aurait créé des places. Compter une vraie place le
  temps du paiement supprime le problème.
- **Le QR du billet cédé** restait visible par le lien du donneur.
- **Le vendeur** pouvait ne jamais être remboursé, ou l'être deux fois, selon le classement de `resold`.
- **Un paiement mixte** pouvait faire monter l'échelle de prix, puis être refusé.
