# Folie Event — plan du lot E4 : vendre

> 🟨 **Bâti sur la branche `feat/folie-event`, côté serveur ; rien n'est déployé**
> (2026-12-22) : de `710f2c2147` à `cb58d4eabf`. **Les écrans de réglage de l'équipe** sont
> bâtis (§ 14, qui l'emporte pour l'annulation et le prix à la main). Les écrans d'achat ne
> sont pas commencés.
>
> 🔁 **Repris le 2026-12-19 avec les réponses de Hugo (§ 3 bis)** : l'entité légale et ses
> moyens de paiement (§ 6), la vente au public dès E4 (§ 5.8), la TVA de l'événement (§ 5.1),
> deux réglages par événement (§ 5.1). Là où le texte ancien et le § 3 bis divergent, le
> § 3 bis et les sections reprises l'emportent.
>
> 🔁 **Contredit à nouveau par `vitruve` le 2026-12-19** : ses objections sont tranchées
> au § 13, qui l'emporte sur le reste du texte.
>
> 📝 **Plan, 2026-12-18. Contredit par `vitruve` le 2026-12-18** : ses
> trois bloquants et ses objections sérieuses sont repris dans le texte (§ 5.2, § 5.3,
> § 5.5, § 5.6, § 6, § 7, § 9, § 10) et dans les questions (§ 3). Il met en œuvre le lot E4 du
> [`concept.md`](concept.md) (§ 13) : paiement, compte par événement, codes promo, prix
> dynamique, mesure du parcours. Il suit [`plan-e1.md`](plan-e1.md),
> [`plan-e2.md`](plan-e2.md) et [`plan-e3.md`](plan-e3.md). Côté **serveur et
> back-office** ; les écrans d'achat sont ceux du plan des écrans. 🔴 Il touche à
> **l'argent** et ouvre une **frontière** (`folie-event → payment`) : il passe par
> `vitruve` avant Hugo (`CLAUDE.md`, § 9 bis). Les questions pour Hugo sont au § 3.
>
> ⚠️ **L'ordre des verrous est celui de [`plan-e5.md`](plan-e5.md) § 6.0** (2026-12-18) : l'événement
> d'abord, pris en partage par `lockSubject`, et `onPaid` refuse une soirée annulée. Les § 5.2 et
> 5.3 ci-dessous se lisent avec cette correction.

# Partie 1 — En simple

## 1. Ce qu'on peut faire à la fin d'E4

- **L'équipe** met un prix à un tarif, avec son **taux de TVA**, choisit le **compte qui
  encaisse** l'événement parmi ceux de sa société, écrit des **paliers** (« 15 € pour les
  100 premiers, puis 20 € ») avec un plancher et un plafond, et crée des **codes promo**.
  Avant de publier, elle voit la **simulation** : « si tout se vend, la recette est de… ».
- **Un acheteur de l'essai** (une personne de l'équipe, § 3 question 2) choisit une ou
  plusieurs soirées : ses places et ses prix sont **gardés dix minutes**. Il paie une
  fois, par carte, Apple Pay ou Google Pay. Ses billets arrivent comme ceux d'une soirée
  gratuite.
- **Le temps écoulé** rend les places ; sa liste reste, et un bouton les reprend au prix
  du moment.
- **L'équipe** voit le parcours : combien commencent, combien gardent des places,
  combien paient, où ils s'arrêtent.

Rien ne se vend **au public** : rembourser, annuler une soirée payante, la facture et le
bilan arrivent en E5 (`concept.md`, § 13). E4 se prouve par ses e2e et par un essai réel
de l'équipe, sur un petit montant.

```mermaid
sequenceDiagram
  participant C as Acheteur
  participant FE as folie-event
  participant PAY as payment
  participant B as Banque (prestataire)
  C->>FE: ajoute une soirée et des places
  FE-->>C: places et prix gardés 10 minutes
  C->>FE: je paie
  FE->>PAY: prépare un paiement sur le compte de l'événement
  PAY->>B: crée l'intention
  PAY-->>FE: instruction de paiement
  FE-->>C: formulaire de carte
  C->>B: paie
  B->>PAY: c'est payé (webhook)
  PAY->>FE: la sélection est payée
  FE->>FE: émet les billets, une seule fois
  FE-->>C: billets par e-mail
```

## 2. Les règles à retenir

- **Une place gardée est une place prise.** Elle compte dans la jauge comme un billet,
  jusqu'au paiement ou jusqu'à l'échéance. **On ne survend jamais, même pendant un
  paiement** : une place en cours de paiement ne se rend pas tant que le paiement peut
  encore aboutir (§ 5.2).
- **Une sélection, une échéance.** Ajouter une soirée ne rallonge pas le temps.
- **Le prix est figé dès que la place est gardée.** Le palier qui monte ensuite ne
  touche pas ce qui est gardé ni ce qui est vendu.
- **À un instant donné, tout le monde voit le même prix.** Le prix ne dépend jamais de
  la personne ni de son téléphone.
- **Le palier au volume se lit sur un compteur verrouillé**, celui des places payées du
  tarif : il monte au paiement, jamais sur une place seulement gardée (question 6).
- **Payé veut dire billet émis.** Un paiement qui arrive après l'échéance reprend des
  places s'il en reste. Sinon il est marqué « à rembourser » et l'équipe le voit ; le
  remboursement lui-même arrive en E5 (§ 3, question 7).
- **Le compte qui encaisse appartient à la société de l'événement.** Un autre est refusé.
- **L'argent est en centimes**, avec le taux de TVA du tarif. Jamais un flottant.

## 3. Ce que Hugo doit trancher

| #   | Question                                                                                                                                                                                                                     | Proposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Quel compte encaisse l'essai ?** Le seul compte déclaré est `lfc-stripe`, celui de La Folie Coffee (§ 4)                                                                                                                   | Un **compte Stripe neuf**, au nom de la société qui vend l'essai, déclaré comme un compte de plus (`CARD_ACCOUNTS`, migration du `CHECK`, secrets). Ne pas encaisser des billets sur le compte de la boulangerie : son pointage les mélangerait                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2   | Qui peut acheter pendant l'essai ?                                                                                                                                                                                           | **Le personnel seulement**, sur chaque route d'achat payant, lectures comprises (§ 9). L'événement est publié mais **non listé**. Ouvrir au public payant est **interdit avant E5** : ce n'est pas un réglage, c'est un changement de code du lot E5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 3   | **Le taux de TVA des billets** (concept § 12 : non établi)                                                                                                                                                                   | Une **donnée du tarif**, choisie par l'équipe, jamais une constante. Rangé en pourcentage décimal (`5.5`), la forme que lit déjà `invoicing` (§ 4). À faire valider par l'expert-comptable avant E5                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 4   | Le taux d'un **billet offert** d'un tarif payant                                                                                                                                                                             | Il garde le prix **et** le taux du tarif, comme valeur (concept § 4.11) ; sa comptabilité reste une question pour l'expert-comptable (concept § 12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 5   | **Frais de service** ?                                                                                                                                                                                                       | **Aucun en E4.** Le prix affiché est le prix payé (concept § 4.2). Les frais du prestataire sont notre coût                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 6   | Un palier au volume **redescend-il** quand des places reviennent (échéance, billet rendu) ?                                                                                                                                  | **Non : un cliquet**, qui ne monte **qu'au paiement**. Une garde non payée ne fait pas franchir de palier, sinon des paniers abandonnés feraient monter le prix sans rien vendre. Le palier est **par tarif, toutes séances confondues** (le compteur `ticket_type_stock` l'est déjà). Conséquence assumée : deux gardes simultanées au seuil peuvent toutes deux avoir le prix bas, mais le seuil se franchit au premier paiement, et pas une place de plus n'est vendue au-delà de la jauge                                                                                                                                                                                                                                                                                                                 |
| 7   | Un paiement arrivé après l'échéance, sans place libre                                                                                                                                                                        | Le sujet rend **`refused`** à `payment` (le paiement est noté refusé par le sujet), la commande passe `paid_unfulfilled`, la cloche de Folie Event sonne. Rare : une place n'est rendue qu'après l'annulation confirmée de l'intention (§ 5.2). Le remboursement automatique arrive en E5 ; d'ici là, l'équipe rembourse à la main depuis le prestataire. Acceptable seulement parce que l'essai est interne                                                                                                                                                                                                                                                                                                                                                                                                  |
| 8   | Comment un compte est-il **rattaché à une société**, et qui le vérifie ? `payment` n'importe aujourd'hui que `staff`, `platform`, `mail` (porte), alors que `CLAUDE.md` § 3 dit qu'il atteint `legal-entities` par son canal | Deux options. **(a)** Ouvrir `payment → legal-entities : port uniquement`, matrice **et** porte, et tenir le lien dans `payment`. **(b)** Tenir le lien dans `legal-entities` (« les comptes de la société »), lu par `folie-event` et `payment` par `legal-entities/channels/readings/`. Mais en (b), `payment` devrait lire `legal-entities` pour refuser un compte d'une autre société : la flèche reviendrait. **Proposition : (a)**, restreinte à `legal-entities/channels/readings/` (relire qu'une société existe et est en service au moment du rattachement) ; la vérification « ce compte est à cette société » se fait ensuite sur la table de `payment` seule. Corriger dans le même commit l'écart entre la porte et `CLAUDE.md`. Dans les deux cas : un geste du back-office, pas une migration |
| 9   | Un code promo peut-il passer **sous le plancher** ?                                                                                                                                                                          | **Non.** Le plancher vaut pour tout prix payé ; un code qui y mènerait est ramené au plancher, et l'écran le dit en créant le code. Pour faire moins, on offre le billet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 10  | La **mesure du parcours** : chez nous ou un outil du marché ?                                                                                                                                                                | Un compteur **anonyme** par étape dans `folie_event` (aucune adresse, aucun cookie), parce que les étapes serveur (gardé, payé, expiré) sont déjà là. Le détail « sur quel téléphone » vient du front, à trancher avec le plan des écrans                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 11  | Durée de garde                                                                                                                                                                                                               | **Dix minutes** (concept § 4.2), un réglage du bloc, pas de l'événement. Une garde **en cours de paiement** tient jusqu'à l'échéance de l'intention (§ 5.2), pas plus de 30 minutes en tout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

---

# Partie 2 — La technique

## 3 bis. Ce que Hugo a tranché le 2026-12-19

Ces réponses l'emportent sur les propositions du § 3 quand elles diffèrent.

1. **Compte** — chaque événement choisit son **entité légale** ; l'entité déclare
   les **moyens de paiement** qu'elle offre (carte, banque, ou les deux), et
   l'achat ne propose que ceux-là. ⚠️ Change le § 6 : le choix ne se fait plus
   sur un compte, mais sur l'entité et ses moyens.
2. **Public dès E4** — pas de garde « personnel seul ». Jusqu'à E5, un
   remboursement se fait à la main dans Stripe.
3. **TVA** — portée par l'**événement**, qu'un type de billet peut remplacer par
   un autre taux (cf. E5, question 11).
4. Le billet offert garde le prix et le taux du type.
5. Pas de frais de service.
6. Le palier monte au paiement et ne redescend jamais.
7. **Paiement tardif sans place : un réglage par événement** — « rembourser »
   (défaut) ou « dépasser la jauge ».
8. `payment → legal-entities` s'ouvre en port uniquement (matrice et porte).
9. Pas de code promo sous le prix plancher.
10. Compteur d'entonnoir anonyme.
11. **Durée du panier : un réglage par événement**, 10 minutes par défaut ;
    une réservation en cours de paiement tient jusqu'à l'expiration du paiement.

### Ce que les réponses changent, en simple

- **L'équipe choisit l'entité légale de l'événement** (déjà le cas, figée au premier
  billet). Les **moyens de paiement** se lisent sur cette entité :
  - **carte** — l'entité a au moins un compte Stripe rattaché et prêt ;
  - **banque (virement)** — l'entité a un compte créancier confirmé.
    L'achat ne propose que les moyens que l'entité a **et** que l'événement garde cochés.
- 🔴 **Le virement arrive en E5, pas en E4.** Payer par virement demande de montrer
  l'IBAN, et la règle de la maison est que l'IBAN ne paraît que **sur la facture**
  (jamais dans un e-mail). La facture est E5 (question 9 d'E5 : une facture par achat).
  E4 bâtit la carte et le **réglage** « virement » (refusé à la publication tant qu'E5
  n'est pas là). Décidé par l'auteur du plan ; doute écrit au § 12.
- **Le compte Stripe de La Folie Coffee** (`lfc-stripe`) peut être rattaché à son
  entité : un événement de cette entité vend alors par carte **sans compte neuf**. Un
  événement d'une autre entité attend qu'un compte Stripe soit ouvert à son nom et
  déclaré (geste de Hugo : créer le compte, poser trois secrets).

## 4. Ce qui existe, ouvert le 2026-12-18

Tout ce qui suit est vérifié le 2026-12-18 dans le worktree `feat/folie-event`.

| Fait                                                                                                                                                                                                                                                                                                                          | Où                                                                                                                               | Conséquence                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Un tarif payant empêche de publier : « mettez à 0 € … (la vente payante n'est pas encore ouverte) »                                                                                                                                                                                                                           | `src/folie-event/programme/event/domain/entities/publishability.ts`, `missingContent`                                            | E4 remplace ce refus par les vraies conditions d'un tarif payant (§ 5.1)                                      |
| Un tarif a `price_cents`, `quota`, `max_per_order`, une fenêtre de vente ; **aucun taux de TVA**                                                                                                                                                                                                                              | `prisma/schema/folie_event.prisma`, `FolieEventTicketType`                                                                       | ajouter le taux (§ 5.1, question 3)                                                                           |
| La jauge : `seat_stock` par séance et `ticket_type_stock` par tarif, `taken ≥ 0` en SQL, sans capacité recopiée                                                                                                                                                                                                               | `folie_event.prisma`, `FolieEventSeatStock`, `FolieEventTicketTypeStock` ; `plan-e2.md` § 5.1                                    | la garde prend ses places **dans ces mêmes compteurs** (§ 5.2)                                                |
| `SeatClaim` range les tarifs par identifiant pour un ordre de verrous constant                                                                                                                                                                                                                                                | `src/folie-event/ticketing/seats/domain/seat-claim.ts`                                                                           | réutilisé tel quel, une prise par séance, séances rangées par identifiant                                     |
| Un billet naît d'une inscription **ou** d'une offre (`ticket_issued_by`, en SQL), garde ses `print_*`, `print_mention` vaut `free` ou `invitation`                                                                                                                                                                            | `folie_event.prisma`, `FolieEventTicket`                                                                                         | troisième origine, la commande ; une mention `paid` ; le taux imprimé (§ 5.4)                                 |
| La matrice n'ouvre à `folie-event` que `staff`, `platform`, `legal-entities`, `media` ; `mail` n'est pas encore ouvert (E2.2 attend son domaine)                                                                                                                                                                              | `CLAUDE.md` § 3 (ligne `folie-event`) ; `dev-toolbox/gates/context-boundaries.mjs`, `"folie-event": new Set([...])`              | ouvrir `folie-event → payment : port uniquement`, matrice **et** porte, restreint à `payment/channels/` (§ 7) |
| `payment` encaisse pour un sujet opaque ; un bloc sujet implémente `SubjectSettlement` (`onPaid`, `onPaymentFailed`, `lockSubject`, `onRefundOutcome`, `isCancelled`, `describe`, `claim`, `referencesSince`)                                                                                                                 | `src/payment/channels/subjects/subject-settlement.ts`                                                                            | `folie-event` en écrit un, pour `folie_event_order`                                                           |
| `onPaid` est appelé **avant** que `payment` écrive sa ligne, dans la même transaction, après `lockSubject`                                                                                                                                                                                                                    | même fichier, JSDoc de `onPaid` et `lockSubject` ; `le-bloc-payment.md` § 2.6                                                    | l'émission des billets se fait dans `onPaid`, sous le verrou de la commande                                   |
| Le compte se choisit **par type de sujet** : `CardAccountChoice.forSubjectType`, valeurs posées par la racine. Il est appelé en **quatre** endroits : `block-card-payments.ts:68` (`prepare`), `:183` (`adopt`), `labels/block-card-payment-labels.ts:54`, `queries/get-card-publishable-key.handler.ts:20` (la clé publique) | `src/payment/card/application/` ; `src/appBootstrap/wiring/payment/card-payment-feed.module.ts` (`DeclaredCardAccountDefaults`)  | un choix **par sujet** dans les quatre (§ 6)                                                                  |
| `payment` n'importe que `staff`, `platform`, `mail` dans la porte ; `CLAUDE.md` § 3 dit qu'il atteint `legal-entities` par son canal                                                                                                                                                                                          | `dev-toolbox/gates/context-boundaries.mjs:264` ; `CLAUDE.md` § 3                                                                 | écart à corriger, question 8                                                                                  |
| Un sujet qui rend `refused` à `onPaid` : la ligne passe payée, le fait le dit (`refused: true`), le remboursement suit le chemin habituel                                                                                                                                                                                     | `src/payment/channels/subjects/subject-settlement.ts:22` ; `src/payment/card/application/intent-outcome-recorder.ts:84-87`       | le paiement tardif sans place rend `refused` (§ 5.3)                                                          |
| `invoicing` lit un taux en **pourcentage décimal** (`vatRate: z.number()`, `5.5`) ; le commerce le range en `Decimal(5,2)`                                                                                                                                                                                                    | `src/invoicing/documents/infrastructure/invoice-document-json.ts:28` ; `prisma/schema/public/catalog.prisma`, `vat_rate_percent` | même forme ici, pour qu'E5 facture sans conversion                                                            |
| Le débit d'une route publique par adresse : un garde sur `ThrottlerStorage`                                                                                                                                                                                                                                                   | `src/folie-event/ticketing/registration/http/registration-address-throttle.guard.ts` ; `@Throttle` de `@nestjs/throttler`        | la route `funnel` reprend `@Throttle` (§ 5.7)                                                                 |
| `prepare(subjectType, amountCents, tag, label)` crée l'intention **hors transaction** ; `attach` l'écrit **dans** celle de l'appelant ; `release` l'annule si elle tombe                                                                                                                                                      | `src/payment/channels/requests/card-payments.ts`                                                                                 | l'ordre du paiement d'une sélection (§ 5.3)                                                                   |
| Un seul compte, `lfc-stripe`, un seul prestataire, `stripe` ; `card_payment_account_known` en SQL                                                                                                                                                                                                                             | `src/platform/config/card-accounts.ts` ; migration `20261122110000_le_vocabulaire_du_paiement`                                   | un compte neuf est un ajout au registre, une migration du `CHECK`, trois secrets (question 1)                 |
| Le registre ne dit pas à quelle société appartient un compte                                                                                                                                                                                                                                                                  | `card-accounts.ts`, `CardAccountDeclaration` : `name`, `provider`, `prefix`, `env`                                               | le lien société → compte (§ 6, question 8)                                                                    |
| La collecte : `embedded` (Stripe, avec clé publique) ou `redirect`                                                                                                                                                                                                                                                            | `src/payment/card/domain/ports/card-provider-types.ts`, `CardCollection`                                                         | Apple Pay et Google Pay passent par le formulaire Stripe, sans rien de plus côté serveur                      |
| Webhook un par compte : `POST /payments/webhook/:account`                                                                                                                                                                                                                                                                     | `documentation/payment/le-bloc-payment.md` § 2.7                                                                                 | le compte neuf a son adresse de webhook sans code nouveau                                                     |
| Un balayage relit les paiements en attente chez le prestataire                                                                                                                                                                                                                                                                | `le-bloc-payment.md` § 4 ; `src/payment/card/http/pending-card-payments-sweep.controller.ts`                                     | un webhook perdu se rattrape déjà : `referencesSince` doit rendre les commandes de Folie Event                |
| `invoicing` n'accepte qu'une application émettrice                                                                                                                                                                                                                                                                            | migration `20261210150000_l_application_emettrice`, `invoice_issuing_application_known`                                          | rien en E4 : la facture est E5                                                                                |
| Un cron toutes les cinq minutes porte déjà les balayages                                                                                                                                                                                                                                                                      | `apps/lfd-api/container/worker.ts` (« cron de RAFRAÎCHISSEMENT »)                                                                | l'échéance des gardes s'y ajoute (§ 5.2)                                                                      |
| `ops` observe et n'est importé par personne                                                                                                                                                                                                                                                                                   | `CLAUDE.md` § 3                                                                                                                  | la mesure du parcours reste dans `folie-event` (§ 5.7)                                                        |

## 5. Le contexte `ticketing` apprend à vendre

### 5.1 Le tarif payant (programme)

- **Colonnes ajoutées** à `ticket_type` (et à `recurring_ticket_type`, copiées à la
  création d'une date comme le reste, `plan-e1.md` § 5.4) : `vat_rate_percent`
  (`NUMERIC(5,2)`, `5.5`, la forme que lit `invoicing`, § 4), `floor_cents`, `ceiling_cents`,
  nullables. Additives.
- **Le taux** : un value object `VatRate`, décimal à deux chiffres, borné (jamais un
  flottant dans le calcul : il ne sert qu'à imprimer et à ventiler, l'argent reste en
  centimes TTC). Obligatoire dès que le prix
  est positif ; un tarif gratuit n'en a pas besoin.
- **Publier un payant** demande, en plus d'aujourd'hui : un taux sur chaque tarif
  payant, un **compte d'encaissement prêt** de la société de l'événement (§ 6). Plus
  d'« essai interne » (question 2 bis : public dès E4, § 5.8). Ces
  manques s'ajoutent à `missingContent` / `missingToPublish`, dits comme des gestes.
- 🔁 **La TVA de l'événement** (question 3 bis) : `event.vat_rate_percent`
  (`NUMERIC(5,2)`, nullable) porte le taux ; `ticket_type.vat_rate_percent` devient
  **une exception**, nullable. Le taux d'un tarif = son exception, sinon celui de
  l'événement. Publier un payant demande qu'un taux soit résolu pour chaque tarif payant.
  Une seule fonction du domaine, `resolveVatRate(event, ticketType)`, sert la garde, le
  billet et la simulation.
- 🔁 **Deux réglages de l'événement**, avec défaut, sur l'agrégat `Event` :
  - `hold_minutes` (défaut **10**, borné de 5 à 30) — la durée d'une sélection ;
  - `late_payment_policy` (`refund` par défaut, ou `overbook`) — ce que fait un
    paiement arrivé après l'échéance quand il n'y a plus de place (§ 5.3).
    Les deux sont **figés sur la sélection** à sa création (`expires_at` calculé, politique
    recopiée) : changer le réglage ne touche pas une sélection ouverte.
- 🔁 **Les moyens acceptés** : `event.payment_methods` (tableau `card`, `transfer`).
  Publier un payant demande au moins un moyen **coché et disponible** sur l'entité ;
  `transfer` est refusé tant qu'E5 n'est pas bâti (« Ce que les réponses changent »).
- **Gratuit reste gratuit** pour ses inscrits (concept § 4.11) : un tarif qui a des
  billets à 0 € ne devient pas payant. La règle d'aujourd'hui (« un tarif gratuit publié
  ne devient pas payant après coup ») reste.

### 5.2 La sélection et la place gardée (ticketing)

Un agrégat `Selection` : un acheteur (e-mail, nom, langue), une **société qui vend**,
une **échéance unique**, des lignes `(séance, tarif, nombre, prix unitaire figé, taux
figé, règle qui a donné le prix)`.

| Elle tient                                                                                             | Elle refuse                                                                                                            |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `open → paying → paid`, `open → expired`, `paying → expired` (paiement abandonné), jamais d'effacement | une séance d'une autre société, une ligne après l'échéance, plus que le maximum par adresse **sur toute la sélection** |

- 🔴 **Garder = prendre dans la jauge.** Ajouter une ligne fait le même `UPDATE …
WHERE taken + n <= capacity` que l'inscription (`plan-e2.md` § 5.1), dans le même
  ordre de verrous. La place gardée **est** dans `taken` : rien d'autre ne compte la
  jauge, donc rien ne peut l'oublier.
- **Une table de gardes**, `seat_hold (selection_id, session_id, ticket_type_id, count,
unit_price_cents, vat_rate_percent, price_rule, state, email_hash)`, `state` dans `held`,
  `paying`, `converted`, `released`. Seule une transition `held → released` rend des places, par un
  `UPDATE … WHERE state = 'held' RETURNING` : une garde se rend une seule fois, même si
  l'échéance et le paiement se croisent.
- **L'échéance** est posée à la création de la sélection (`now + event.hold_minutes`,
  § 5.1), jamais repoussée. Un balayage
  sur le cron de cinq minutes rend les gardes `held` échues.
- 🔴 **Une garde en cours de paiement n'échoit pas seule.** Payer fait passer les gardes
  `held → paying`. Une garde `paying` ne se rend **jamais** tant que son intention peut
  aboutir. À l'échéance de l'intention (garde + 20 minutes), le balayage appelle
  `CardPayments.cancel` **hors transaction** : si le prestataire confirme l'annulation,
  une transaction courte rend les gardes (`paying → released`) ; s'il répond que
  l'intention est encaissée, `settleFromProvider` rejoue le webhook et les billets
  naissent. Une intention que le prestataire n'a pas pu annuler reste `paying`, et le
  balayage suivant réessaie. **C'est ce qui tient l'invariant** : une place n'est rendue
  qu'une fois que plus aucun argent ne peut arriver pour elle.
- **Le plafond par adresse** compte les billets valides **et** les gardes `held` ou
  `paying` de la même adresse et de la même séance, sous le verrou consultatif d'E2
  (`plan-e2.md` § 5.2). Dépassé : refus muet, réponse 202 comme E2, rien n'est gardé.
- **L'ordre des verrous, unique** pour l'ajout, le paiement, `onPaid` et le balayage :
  la commande (si elle existe), puis la sélection, puis `seat_stock`, puis les
  `ticket_type_stock` par identifiant, puis les gardes par identifiant, puis
  l'utilisation du code promo. `payment` prend `lockSubject` (la commande) avant ses
  propres lignes (`le-bloc-payment.md` § 2.6) : le balayage prend donc lui aussi la
  commande en premier. Pour ne pas attendre le cron, une
  prise refusée « complet » rend d'abord les gardes échues **de la même séance**, dans
  le même ordre de verrous, puis réessaie une fois.
- **Plusieurs séances** : prises dans une seule transaction, séances rangées par
  identifiant (concept § 9, « Composite »). Une séance complète est dite tout de suite ;
  ce qui a été pris pour les autres reste gardé.
- **Reprendre une sélection échue** : une sélection neuve, avec les lignes de l'ancienne
  encore disponibles, **au prix du moment**.
- **Achat direct** : une sélection d'une seule ligne, suivie aussitôt du paiement. Même
  chemin, aucun cas à part.
- **Une seule société par sélection** en E4. Plusieurs sociétés (concept § 4.2, dernier
  point) attendent les packages (E8).

### 5.3 Payer

Une commande Folie Event naît de la sélection au moment de payer, dans la table
`purchase` (pas `order`, mot réservé en SQL). Elle est le **sujet** que `payment`
connaît : `folie_event_order`.

- **Une seule intention ouverte par sélection.** `pay` rejoué rend l'intention déjà
  attachée (relue par `retrieve`) au lieu d'en créer une autre. Tenu en base par une
  unicité nommée, `purchase_one_per_selection` (`selection_id` unique), et côté `payment`
  par `card_payment_first_per_subject_key` (un seul premier paiement par sujet).
  **Un second paiement** n'existe pas en E4 : après un refus de la banque, on réessaie
  sur la même intention ; un complément (`role = complement`) est refusé par le sujet.

```mermaid
sequenceDiagram
  participant FE as ticketing
  participant PAY as payment
  FE->>FE: transaction 1, la sélection passe paying, la commande naît avec son total
  FE->>PAY: prepare (hors transaction), sur le compte de l'événement
  PAY-->>FE: intention préparée
  FE->>PAY: transaction 2, attach à la commande
  Note over FE,PAY: si la transaction 2 tombe, release annule l'intention
  PAY->>FE: plus tard, onPaid sous lockSubject
  FE->>FE: gardes converties, billets émis, une seule fois
```

- **Le total** se calcule par l'agrégat, sur les prix figés des gardes, moins la remise
  du code (§ 5.6), en centimes. Le montant passé à `payment` est ce total, rien d'autre.
- **`onPaid`**, dans la transaction de `payment`, sous le verrou de la commande :
  - gardes encore `held` : elles passent `converted`, les billets naissent (`print_mention
= 'paid'`, prix et taux imprimés) ; rendu `applied` ;
  - commande déjà payée : `already_applied`. **L'émission est idempotente** : la commande
    porte `paid_at`, posé une fois, et les billets naissent avec lui ;
  - gardes rendues (le cas rare où le prestataire a encaissé après avoir confirmé
    l'annulation) : on **reprend** les places s'il en reste, aux prix figés ; sinon, selon la
    **politique figée sur la sélection** (§ 5.1) :
    - `overbook` : les places sont reprises **sans condition de jauge** (`UPDATE … SET
taken = taken + n` sans le `WHERE` de capacité), les billets naissent, la commande
      note `overbooked = true` et Folie Event sonne sa cloche ; la jauge affichée dit le
      dépassement ;
    - `refund` (défaut) : la
      commande passe `paid_unfulfilled` et **rend `refused`** : `payment` passe la ligne
      payée et publie le fait avec `refused: true`
      (`intent-outcome-recorder.ts:84-87`), le remboursement suivra le chemin habituel en
      E5. Folie Event sonne **sa propre cloche** et publie
      `folie_event_purchase.unfulfilled` (question 7).
- **`onPaymentFailed`** : les gardes restent `paying` sur la même intention (on réessaie
  dessus), jusqu'à l'échéance de l'intention (§ 5.2),
  pour réessayer sans tout ressaisir (concept § 4.2).
- **`isCancelled`**, **`describe`**, **`claim`**, **`referencesSince`** : lus sur la
  commande, dans les tables de `folie_event`. `onRefundOutcome` enregistre l'issue sans
  geste métier en E4 : rembourser est E5.
- **`tag`** (opaque pour `payment`) : l'identifiant de la société qui vend.
- **Le libellé** chez le prestataire : « Folie Event · <numéro d'événement> · <numéro de
  commande> », clés `app=folie_event`, `kind=tickets` (`CardPaymentLabel`).

### 5.4 Le billet payé

- `ticket.purchase_id` nullable, et `ticket_issued_by` devient « une inscription, une offre
  **ou** une commande, une seule ». Migration additive : la contrainte se remplace dans la
  même migration par une plus large, qui admet toutes les lignes existantes.
- `print_mention` admet `paid` ; `print_vat_rate_percent` nullable (absent sur les billets
  déjà émis, gratuits). La porte (E3) lit un billet payé comme un autre.

### 5.5 Le prix dynamique

Une `PriceLadder` par tarif : un prix de départ, des **marches** `(à partir de N billets
ou à partir de telle date, nouveau prix)`, un plancher, un plafond. Le prix courant est
celui de la **première** marche atteinte, au premier des deux (concept § 4.7).

- 🔴 **Le palier au volume se lit dans une écriture conditionnelle**, sur la ligne
  `ticket_type_stock` du tarif. Le palier est **par tarif, toutes séances confondues** :
  c'est la portée de ce compteur (`FolieEventTicketTypeStock`, `folie_event.prisma`).
- **Le rang.** `sold` (places payées, colonne neuve) et `high_water` (le plus grand
  `sold` jamais atteint) ne bougent **qu'au paiement**, dans `onPaid`, par
  `UPDATE … SET sold = sold + n, high_water = GREATEST(high_water, sold + n) RETURNING
sold - n AS before, high_water`. Au moment de garder, le rang de la i-ième place est
  `GREATEST(high_water, sold) + i` (i de 1 à n), lu sur la ligne verrouillée par
  l'`UPDATE` de `taken` du même geste (`RETURNING high_water, sold`). Une prise qui
  chevauche une marche paie les places avant la marche au prix bas, les suivantes au
  prix haut.
- **Cliquet au paiement** (question 6) : une garde non payée ne fait pas monter le
  palier. Deux gardes simultanées au seuil peuvent donc avoir toutes deux le prix bas.
  C'est le prix de « le prix ne bouge plus dès que la place est gardée » (concept
  § 4.7) ; la jauge, elle, n'est jamais dépassée.
- **Un seul calcul** : une fonction pure du domaine, `priceAt(ladder, rank, now)`, sert la
  page, la garde et la simulation. Elle n'a ni horloge ni base : `now` vient du `Clock`.
- **Plancher et plafond** sont refusés par l'agrégat : une marche hors bornes ne
  s'enregistre pas.
- **Changer un prix à la main** en pleine vente : une marche datée « maintenant », par une
  personne nommée ; elle remplace la précédente et se retire (§ 14.3). Les gardes et billets existants ne bougent pas : leur prix est
  figé.
- **L'historique** : chaque changement d'échelle est un fait `ticket_type.price_changed`
  (qui, quand, avant, après), écrit avec l'état, dans la boîte d'envoi et le journal.
  Chaque garde porte la règle qui a donné son prix (`price_rule` : `base`, `step:<id>`,
  `manual:<id>`).
- **La simulation** : une lecture, `SimulateRevenue`, sur la même fonction, place par
  place jusqu'à la capacité, sans rien écrire.
- **Même prix pour tous** : le prix d'une page est calculé sans rien qui dépende de
  l'appelant, et mis en cache au plus quelques secondes (le rang bouge, la date aussi).
  L'écran annonce le palier en cours et le prochain.

### 5.6 Codes promo et tarifs cachés

- Un agrégat `PromoCode` par événement : un code (insensible à la casse), une remise en
  **centimes** ou en **pourcentage entier**, les tarifs visés, un nombre d'utilisations
  au plus, une fenêtre de validité.
- **Les utilisations se prennent comme des places** : `UPDATE promo_code SET used = used
  - 1 WHERE id = $1 AND (max_uses IS NULL OR used < max_uses)`, quand le code est posé
sur la sélection. Chaque utilisation est **une ligne** `promo_use (selection_id,
    promo_code_id, state)`, `held → paying → converted`ou`→ released`, avec ses propres
transitions conditionnelles : rendre une utilisation décrémente `used`seulement si
la ligne passe à`released`. Elle suit les gardes de sa sélection, dans le même ordre
    de verrous (§ 5.2).
- **Paiement tardif** : si les places sont reprises, l'utilisation l'est aussi, même si
  le nombre maximum est atteint entre-temps (le client a payé ce prix) ; le
  dépassement est compté et visible. Sans place, l'utilisation reste `released`.
- La remise est calculée par la commande, place par place, **arrondie à l'entier de
  centimes inférieur**, jamais sous le plancher du tarif (question 9).
- **Tarif caché** : un tarif marqué `hidden` ne s'affiche pas ; un code qui le vise
  l'ouvre. Le lien `…?code=` est une commodité de l'écran, le serveur ne voit que le code
  dans le corps.

### 5.7 La mesure du parcours

- Une table `funnel_step (event_id, session_id, step, day, count)`, **sans personne** :
  `viewed`, `selected`, `held`, `paying`, `paid`, `expired`, `failed`. Un `UPSERT … count
= count + 1`, par jour de Paris.
- Les étapes serveur (`held` et suivantes) s'écrivent **dans la transaction du geste**.
  `viewed` et `selected` viennent du front par une route publique sans réponse utile,
  limitée par `@Throttle` (`@nestjs/throttler`, la forme de la route d'inscription), et
  **regroupée** par l'écran : la base est facturée à l'opération.
- Le détail par type de téléphone (question 10) n'est pas dans ce lot.

### 5.8 Vendre au public dès E4 (question 2 bis)

- **Aucune garde « personnel seul »** : `FolieEventStaffBuyerGuard` n'existe pas.
- 🔴 **Garder des places est public, donc se défend** : un robot qui garde toute la
  jauge dix minutes, en boucle, ferme la vente sans rien payer.
  - débit par adresse IP sur la création de sélection et l'ajout de ligne
    (`@Throttle`, la forme de la route d'inscription) ;
  - plafond par **adresse e-mail** sur toute la sélection (§ 5.2) et **une seule
    sélection ouverte par e-mail et par événement** (unicité partielle en SQL sur
    `state = 'open'`) ;
  - le secret de la sélection (comme le lien des billets) est exigé pour la lire,
    l'étendre et la payer.
    Ce n'est pas une file d'attente (E7) : aucune vente à fort trafic avant elle.
- **Rembourser avant E5** se fait à la main : l'équipe **annule les billets** dans le
  back-office (geste d'E2.5, qui rend les places) **puis** rembourse dans Stripe.
  L'écran d'annulation d'un billet payé le dit en toutes lettres. Ni l'un ni l'autre
  ne se fait seul.
- 🔴 **Facture** : la vente au public en E4 se fait **sans facture** (E5). Doute écrit
  au § 12 : à faire confirmer par l'expert-comptable avant la première vente réelle.

## 6. Le compte par événement (payment)

Le seul changement de fond hors de `folie-event` (concept § 8).

| Ajout dans `payment`                                                                                                                                                                                                                                                                                                                                                                                                                                         | Pourquoi                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table `payment.card_account_entity (account, legal_entity_id, linked_by, linked_at)`, un compte → une société                                                                                                                                                                                                                                                                                                                                                | le registre du code ne connaît pas les sociétés (question 8)                                                                                          |
| Un geste du back-office, sous un droit neuf (`payment_accounts`), qui la remplit ; une trace                                                                                                                                                                                                                                                                                                                                                                 | une migration ne donne pas de droit, et l'identifiant de société dépend de la base                                                                    |
| Une lecture `CardAccountsOfEntity` dans `payment/channels/requests/` : les comptes **prêts** (déclarés, secrets présents) d'une société                                                                                                                                                                                                                                                                                                                      | l'écran de l'événement ne propose que ceux-là ; la publication les vérifie                                                                            |
| Un choix **par sujet** dans `CardAccountChoice`, utilisé par **les quatre appelants** : `prepare` (`block-card-payments.ts:68`) reçoit le compte nommé ; `adopt` (`:183`) et les libellés (`labels/block-card-payment-labels.ts:54`) **relisent le compte sur la ligne du paiement** ; la clé publique (`queries/get-card-publishable-key.handler.ts:20`) se demande **par commande** (`folie_event_order`, id), le compte relu sur la commande par le sujet | sans quoi trois des quatre lèvent `NoCardAccountForSubjectTypeError` : `folie_event_order` n'a pas de défaut. La Folie Coffee garde le choix par type |
| `payment` **vérifie** que le compte nommé est rattaché à la société passée, et prêt ; sinon un refus nommé                                                                                                                                                                                                                                                                                                                                                   | encaisser pour une autre société est refusé par le bloc qui encaisse                                                                                  |

🔁 **Les moyens de l'entité** : une lecture `PaymentMethodsOfEntity` dans
`payment/channels/requests/` rend, pour une entité, `card` (au moins un compte rattaché
et prêt, avec leurs noms) et `transfer` (compte créancier confirmé, lu par `payment` dans
`legal-entities/channels/readings/` — `CreditorAccountOf.missingToCollect` vide). C'est
`payment` qui la sert, puisque c'est lui qui encaisse ; `folie-event` ne lit pas
`legal-entities` pour cela.

L'événement garde le nom du compte (`event.card_account`, nullable). Le compte peut
changer en cours de vente parmi ceux de la même société ; les paiements déjà faits
gardent le leur sur la ligne (`card.prisma`, `account`, « relire, annuler, rembourser
lisent le compte SUR LA LIGNE »). La société de l'événement est déjà figée au premier
billet (`event_identity_kept`, `folie_event.prisma`).

## 7. La frontière

- **Matrice** (`CLAUDE.md` § 3) et `context-boundaries` : `folie-event → payment : port
uniquement`, restreint à `payment/channels/` (requêtes et sujets). Dans le même commit
  que le premier import. `payment → folie-event` reste interdit.
- **`appBootstrap`** relie : `FolieEventOrderSettlement` dans `SubjectSettlements`, et le
  type `folie_event_order` sans compte par défaut (`DeclaredCardAccountDefaults`) : une
  commande Folie Event **doit** nommer son compte.
- **Aucun fait de `payment` n'est écouté** : `onPaid` est un appel du canal, sous la
  transaction de `payment`. Si un abonnement devenait nécessaire, ce serait un
  `@DurableHandler` (`durable-cross-block`).
- **Le lien compte → société** : selon la question 8, `payment → legal-entities : port
uniquement`, restreint à `legal-entities/channels/readings/`, matrice **et** porte
  (`context-boundaries.mjs:264` ne l'ouvre pas aujourd'hui).
- `prisma-model-ownership` : les tables neuves de `folie_event` sont écrites par
  `ticketing` seul ; `card_account_entity` par `payment` seul.

## 8. Les données

Toutes **additives** (`CLAUDE.md` § 0). Schéma `folie_event` sauf mention.

| Table / colonne                                                                           | Contraintes en SQL                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ticket_type.vat_rate_percent` (`NUMERIC(5,2)`), `floor_cents`, `ceiling_cents`, `hidden` | taux entre 0 et 100 ; `floor ≤ price ≤ ceiling` quand posés                                                                                                                                                                                                                                                                                                                         |
| `ticket_type_price_step`                                                                  | une marche : un seuil **ou** une date ; prix dans les bornes                                                                                                                                                                                                                                                                                                                        |
| `ticket_type_stock.sold`, `high_water`                                                    | `0 ≤ sold ≤ taken`, `high_water ≥ sold`                                                                                                                                                                                                                                                                                                                                             |
| `event.card_account`                                                                      | en texte, sans clé (autre bloc). Aucune colonne « public / essai » : la vente s'ouvre à la publication (§ 5.8)                                                                                                                                                                                                                                                                      |
| `event.vat_rate_percent`, `hold_minutes`, `late_payment_policy`, `payment_methods`        | taux entre 0 et 100 ; `hold_minutes` entre 5 et 30, défaut 10 ; politique dans `refund`, `overbook`, défaut `refund` ; moyens ⊂ `card`, `transfer`. Recopiés sur une date d'événement récurrent comme le reste (`plan-e1.md` § 5.4)                                                                                                                                                 |
| `ticket_type.vat_rate_percent` devient l'exception                                        | nullable ; le taux résolu est exigé par l'agrégat à la publication, pas en SQL                                                                                                                                                                                                                                                                                                      |
| `selection.expires_at`, `late_payment_policy`, `paying_until`                             | recopiés à la création, jamais modifiés ; `paying_until ≤ expires_at + 15 min` (§ 13)                                                                                                                                                                                                                                                                                               |
| `purchase.state` (`open`, `paid`, `paid_unfulfilled`, `refunded_by_hand`), `overbooked`   | `paid_at` posé une fois ; `refunded_by_hand_by/at` ensemble                                                                                                                                                                                                                                                                                                                         |
| `selection`, `seat_hold`                                                                  | une échéance non nulle ; `count > 0` ; aucun `DELETE` (déclencheur)                                                                                                                                                                                                                                                                                                                 |
| `purchase` (sujet `folie_event_order`)                                                    | total `≥ 0` en centimes ; `purchase_one_per_selection` ; `paid_at` posé une fois ; aucun `DELETE`                                                                                                                                                                                                                                                                                   |
| `promo_use`                                                                               | une par code et par sélection ; état `held`, `paying`, `converted`, `released`                                                                                                                                                                                                                                                                                                      |
| `promo_code`                                                                              | `used ≤ max_uses` ; code unique par événement, insensible à la casse                                                                                                                                                                                                                                                                                                                |
| `ticket.purchase_id`, `print_vat_rate_percent`, `print_mention` élargi                    | `ticket_issued_by` élargi, une origine et une seule                                                                                                                                                                                                                                                                                                                                 |
| `funnel_step`                                                                             | `count ≥ 0`, clé `(event_id, session_id, step, day)`                                                                                                                                                                                                                                                                                                                                |
| `payment.card_account_entity`                                                             | `account` dans la liste du registre ; **unicité sur la paire** (compte, société) : un compte peut servir plusieurs sociétés (§ 13, point 6) ; **aucune suppression** (déclencheur)                                                                                                                                                                                                  |
| `payment.card_payment_account_known`                                                      | élargi au compte neuf (question 1) : supprimer puis reposer dans la même migration, liste plus large. Un compte neuf se déclare en **quatre** endroits : `src/platform/config/card-accounts.ts`, ce `CHECK` (`lint:card-accounts`), et les listes que `container/__tests__/runtime-keys.spec.ts` confronte (`env-readers.ts`, `RUNTIME_KEYS` de `worker.ts`, la boucle du workflow) |

## 9. Les routes

| Route                                                                                                                                                                                              | Qui                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `POST /folie-event/public/selections`, `…/:id/lines`, `DELETE …/lines/:line` (rend la garde)                                                                                                       | public, limité en débit par IP (§ 5.8) ; la ligne demande le secret de la sélection    |
| `GET /folie-event/public/selections/:id` (lignes, échéance, total)                                                                                                                                 | public, avec le secret de la sélection, comme le lien des billets (`plan-e2.md` § 5.2) |
| `POST /folie-event/public/selections/:id/pay` → instruction de collecte                                                                                                                            | même chose                                                                             |
| `GET /folie-event/public/purchases/:id/card-key` → clé publique du compte de la commande                                                                                                           | même chose                                                                             |
| `POST /folie-event/public/funnel`                                                                                                                                                                  | public, limité en débit                                                                |
| `PUT /folie-event/admin/events/:id/payment` (moyens, compte, taux, durée de garde, politique), `PUT /folie-event/admin/events/:id/card-account`, `…/ticket-types/:id/price-steps`, `…/promo-codes` | `folie_event_events`                                                                   |
| `GET /folie-event/admin/events/:id/revenue-simulation`, `…/funnel`, `…/orders`                                                                                                                     | `folie_event_events`                                                                   |
| `PUT /payment/admin/card-accounts/:account/entities/:legalEntityId`                                                                                                                                | droit neuf `payment_accounts`                                                          |

Tout `@Query` passe par `ZodQuery` ; une lecture sur un identifiant inconnu rend 404.
Les routes d'achat sont publiques (§ 5.8) ; leur défense est le débit, le secret de la
sélection et les plafonds par e-mail, pas une garde de personnel.

## 10. Les tests

- **Domaine** : `Selection` (échéance unique, refus après échéance, maximum par adresse
  sur toute la sélection), `PriceLadder` et `priceAt` (marches, cliquet, bornes, chevauchement
  d'une marche dans une seule prise), `PromoCode` (arrondi, plancher), `VatRate`.
- **Application**, ports doublés : l'ordre `prepare → attach → release`, `onPaid` dans
  ses trois cas, `onPaymentFailed`.
- **E2E**, sur le vrai Postgres, une chaîne à la fois :
  - deux sélections simultanées pour la dernière place : une seule l'a ;
  - deux paiements simultanés au seuil d'une marche : `sold` et `high_water` comptent
    les deux, la garde suivante voit le prix haut, les prix figés ne bougent pas ;
  - un paiement encaissé pendant l'annulation de son intention : aucune place rendue
    deux fois, aucun billet sans place ;
  - échéance puis paiement tardif, avec et sans place libre ;
  - webhook rejoué : un seul jeu de billets ;
  - `taken` égale billets `valid` **plus** `used` **plus** gardes `held` et `paying` après un mélange d'achats,
    d'échéances et de retours ;
  - un compte d'une autre société refusé par `payment` ;
  - La Folie Coffee inchangée : les e2e de paiement existantes passent sans modification ;
  - les dates des fixtures relatives à maintenant (`daysAgo`), y compris les marches datées.

## 11. Les sous-lots

Chacun se déploie seul ; aucun n'ouvre la vente avant E4.6.

| Sous-lot | Contenu                                                                                                                                                                                                                                          | Déployable parce que                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| **E4.0** | Le droit `payment_accounts`, sans l'accorder ; la table `card_account_entity`, son geste ; la flèche `payment → legal-entities` (matrice et porte) ; les lectures `CardAccountsOfEntity` et `PaymentMethodsOfEntity`                             | rien ne la lit encore                                                    |
| **E4.1** | Le choix du compte par sujet dans les quatre appelants de `CardAccountChoice` et sa vérification (compte rattaché à la société et prêt) ; la porte `card-accounts` lit aussi `card_account_entity_account_known`. Aucun compte neuf (§ 3 bis q1) | La Folie Coffee garde son chemin par défaut, ses e2e le prouvent         |
| **E4.2** | Le tarif payant : taux, bornes, marches, `high_water`, `priceAt`, simulation, historique. La publication d'un payant **reste refusée**                                                                                                           | on écrit des prix, on n'en vend aucun                                    |
| **E4.3** | La sélection et la garde, avec l'échéance et son balayage, sur des tarifs gratuits d'abord                                                                                                                                                       | une garde sans paiement ne coûte rien et éprouve la jauge                |
| **E4.4** | La commande, le sujet `folie_event_order`, la frontière `folie-event → payment` (matrice et porte), le billet payé                                                                                                                               | testé en e2e et en mode test du prestataire, publication toujours fermée |
| **E4.5** | Codes promo et tarifs cachés                                                                                                                                                                                                                     | s'appuie sur la commande, sans l'ouvrir                                  |
| **E4.6** | La publication d'un payant (carte seulement) ; la défense publique (§ 5.8) ; la mesure du parcours ; un essai réel de l'équipe sur un petit montant avant toute annonce                                                                          | la vente s'ouvre événement par événement, à la publication               |

## 12. Ce que ce plan n'a pas vérifié

- 🔁 **Vendre au public sans facture en E4** : pour une prestation à un particulier, une
  note est due au-delà d'un montant (25 € TTC) ou si le client la demande. **Non tranché
  par un juriste** ; à faire confirmer par l'expert-comptable avant la première vente
  réelle — sinon E4.6 attend la facture d'E5.
- 🔁 **Le virement repoussé à E5** : décidé par l'auteur pour tenir « IBAN seulement sur
  la facture ». Si Hugo veut le virement avant, il faut d'abord trancher où l'IBAN se
  montre à l'acheteur.

- **Apple Pay et Google Pay** : supposés venir du formulaire Stripe déjà servi
  (`CardCollection` `embedded`). Le domaine du site d'achat doit être déclaré chez
  Stripe : non vérifié, il dépend du nom de domaine (plan des écrans, question 1).
- **Les écrans** d'achat : leur forme est au plan des écrans, pas relu pour ce plan.
- **Le coût en opérations** de la garde (un `UPDATE` par ligne, plus le balayage) n'est
  pas mesuré ; il le sera sur l'essai réel (base facturée à l'opération).
- **La file à débit contrôlé** (E7) n'existe pas : aucune vente à fort trafic avant elle
  (concept § 11).

## 13. Ce que `vitruve` a contredit le 2026-12-19, et ce qui est retenu

Ce paragraphe l'emporte sur le reste du texte.

1. **BLOQUANT — un robot tenait les places 50 minutes en appelant `pay` sans payer.**
   Retenu :
   - `pay` n'est permis qu'**avant** `expires_at`, une seule fois par sélection ;
   - l'intention porte une échéance **`paying_until = expires_at + 15 min`**, au plus ;
     le balayage l'annule passé ce temps (la règle « on ne rend qu'après annulation
     confirmée » reste) ;
   - une **seule sélection non close** (`open` **ou** `paying`) par e-mail et par
     événement, et **au plus trois par IP et par événement** sur les 30 dernières minutes,
     comptées en base (table, pas mémoire de processus) ;
   - le risque restant (des e-mails non vérifiés, des IP qui tournent) est **accepté
     jusqu'à E7** et écrit ici : une place tenue sans payer l'est au plus `hold_minutes +
15` minutes.
2. **BLOQUANT — le garde de débit cité limite par e-mail, et en mémoire.** Retenu : la
   clé par IP est l'adresse cliente que pose la passerelle (`x-lfc-client-ip`, la même
   que le limiteur global), et le compte « trois sélections par IP » vit **en base**
   (point 1), donc juste sur plusieurs instances. `@Throttle` (en mémoire) reste un
   premier filtre, sans être la défense.
3. **BLOQUANT — le porteur peut rendre un billet payé** (`return-ticket.ts`), qui
   revendrait la place en gardant l'argent. Retenu : en E4, **un billet issu d'une
   commande ne se rend pas par son porteur** ; refus nommé : « Un billet payé ne se rend
   pas en ligne : écrivez-nous pour un remboursement. » Seule l'équipe l'annule (E2.5),
   et l'annulation d'un billet payé ouvre la commande dans « À rembourser » (point 5).
4. **SÉRIEUX — `late_payment_policy` ne joue presque jamais.** Retenu : le réglage
   reste (choix de Hugo), et l'écran le dit tel quel : « Rare : seulement si la banque
   confirme un paiement après la fin du délai. » Un e2e `overbook` prouve que `taken`
   peut dépasser la capacité, que la prise suivante est refusée, et que l'égalité du
   § 10 tient.
5. **SÉRIEUX — l'argent encaissé sans geste avant E5.** Retenu : une liste **« À
   rembourser »** dans le back-office (commandes `paid_unfulfilled`, et commandes dont
   un billet payé a été annulé par l'équipe), avec la cloche. Le geste « Remboursé à la
   main » passe la commande `refunded_by_hand` (qui, quand) : **aucun rapprochement
   automatique avec Stripe en E4**, c'est E5. Non vérifié : ce que `payment` fait d'un
   remboursement fait dans le tableau de bord Stripe ; E4 ne s'y appuie pas.
6. **SÉRIEUX — `lfc-stripe` sert sans doute plusieurs sociétés** (la facture payée par
   carte du commerce porte un `legalEntityId`,
   `prisma-card-invoice-outcomes.ts`, vérifié le 2026-12-19). Retenu : **unicité sur la
   paire**, un compte peut être rattaché à plusieurs sociétés (§ 8).
7. **SÉRIEUX — colonnes manquantes au § 8** : ajoutées.
8. **SÉRIEUX — sous-lots** : `PaymentMethodsOfEntity` et la flèche `payment →
legal-entities` sont en E4.0, fermes (§ 11).
9. **SÉRIEUX — détacher un compte en pleine vente.** Retenu : **on ne détache pas** en
   E4 ; la table n'a ni suppression ni geste de retrait. Un compte rattaché par erreur se
   corrige par Hugo, à la main, avec le geste écrit dans le runbook le jour où il arrive.
10. **SÉRIEUX — vendre sans facture.** Retenu : **condition de sortie** — E4.6 se bâtit
    et se teste, mais **ne part pas sur `main`** tant que l'expert-comptable n'a pas
    répondu sur la vente sans facture (ou que la facture d'E5 n'est pas là).

- **MINEUR** — `Selection` `expired` ⇔ toutes ses gardes `released` ; `resolveVatRate`
  et la politique figée ont leurs tests de domaine ; `event.vat_rate_percent` se recopie
  sur les dates récurrentes (§ 8).
- **Bâti en E4.1 (2026-12-19)** — la clé publique d'un sujet se relit sur **la ligne du
  paiement** (tables de `payment`), pas sur la commande : la ligne existe dès `attach`, et
  relire la commande aurait ajouté une méthode à `SubjectSettlement` pour tous les blocs.
  Conséquence pour E4.4 : l'écran demande la clé **après** `pay` (qui fait `attach`).
- **Bâti en E4.2 (2026-12-19)** — le tarif payant côté `programme`, la
  publication d'un payant toujours refusée. Ce que le texte ne tranchait pas, et ce qui a
  été retenu :
  - **l'ordre de l'échelle** : `priceAt` rend le prix de la **dernière** marche atteinte
    dans l'ordre de l'échelle (les marches écrites d'avance dans l'ordre de l'écran, puis
    les prix à la main du plus ancien au plus récent), sinon le prix de départ. « La
    première marche atteinte » du § 5.5 est lu comme « au premier des deux » du concept ;
  - **un prix à la main** ne se modifie ni ne se retire : il est l'historique, signé ;
    pour revenir en arrière, un autre prix à la main. Rejoué au même prix, il ne s'empile
    pas. Il passe devant toute marche écrite d'avance ;
  - **un tarif gratuit n'a pas d'échelle**, et un tarif qui en a une ne passe pas gratuit ;
  - **le fait** s'écrit `folie_event_ticket_type.price_changed` (préfixe du bloc, comme
    tous ses faits), avec `folie_event_event.payment_changed` pour le réglage du paiement ;
  - **la recopie** : un rendez-vous porte le paiement et, par tarif modèle, le taux, les
    bornes et « caché » ; l'échelle ne se recopie pas (ses dates seraient celles d'une
    soirée). Une copie d'événement emporte les marches écrites d'avance, décalées comme la
    vente, sans les prix à la main ;
  - **un envoi qui ne dit pas** taux, bornes, « caché » ou paiement les garde : l'écran
    d'aujourd'hui ne les connaît pas et ne doit pas les effacer. Les vues servies n'en
    disent rien tant qu'aucun écran ne les lit ;
  - **le compte** n'est vérifié que sur sa forme : le relire chez `payment`
    (`PaymentMethodsOfEntity`) demande la flèche `folie-event → payment`, ouverte en E4.4.
    Le manque « moyen coché et disponible sur l'entité » attend donc E4.4 ;
  - **la simulation** vend chaque tarif jusqu'à son quota ou à la jauge, à l'instant de
    la lecture ; des tarifs sans quota qui partagent la jauge sont comptés chacun seul.
- **Bâti en E4.3 (2026-12-19)** — la sélection et la garde (`ticketing/selection/`), sans
  paiement. Ce que le texte ne tranchait pas, et ce qui a été retenu :
  - **une sélection porte UN événement** (`selection.event_id`) : l'unicité « une non close
    par e-mail et par événement » se pose ainsi en SQL (`selection_one_unclosed_per_email`,
    partielle sur `open`, `paying`). Plusieurs soirées = plusieurs sélections ;
  - **une ligne ajoutée = une séance** (`POST …/:id/lines`, `{ sessionId, lines }`), dans
    sa transaction : une séance complète est dite tout de suite, ce qui a été gardé avant
    reste gardé ;
  - **une garde par tranche de prix** : une prise à cheval sur une marche fait deux
    `seat_hold`, chacune avec son prix, son taux et sa règle ; « une ligne » de l'écran est
    une garde ;
  - **une seconde sélection non close de la même adresse est refusée** (409, nommée), sans
    fermer la première ; une sélection échue que le balayage n'a pas encore rendue l'est à
    l'ouverture suivante du même acheteur ;
  - **le compte par IP** se lit sur l'empreinte SHA-256 de `x-lfc-client-ip`
    (`resolveClientIp`), rangée sur la sélection, sous un verrou consultatif sur
    l'événement et l'IP ; la quatrième est refusée en 409 ;
  - **le plafond par adresse** : un seul compte pour l'inscription et la sélection, sous le
    verrou d'E2 — billets `valid`/`used` et gardes `held`/`paying` (par l'empreinte de
    l'e-mail rangée sur la garde) ; la sélection y ajoute ses propres gardes, l'agrégat juge ;
  - **le rang** se lit dans le `RETURNING GREATEST(high_water, sold)` de la prise du tarif
    (`RankedSeatStock`, même SQL que `SeatStock.take`) ;
  - `paying_until` n'est pas encore posé : il naît avec `pay` (E4.4).
- **Bâti en E4.4 (2026-12-19)** — la commande (`ticketing/purchase/`), le sujet
  `folie_event_order`, la frontière `folie-event → payment` (matrice et porte, restreinte à
  `payment/channels/`). Ce que le texte ne tranchait pas, et ce qui a été retenu :
  - **le premier verrou** est un port du programme, `EventLocks.share` (l'événement `FOR
SHARE`, son numéro, son compte, « annulé ») : la sélection rendue, la garde retirée, payer,
    `lockSubject` et le balayage le prennent en premier, même sans séance à nommer ;
  - **le numéro de commande** du libellé chez le prestataire est l'identifiant de la commande :
    aucun compteur neuf ;
  - **payer des places gratuites** est refusé (409, nommé) : rien à encaisser ;
  - **une commande abandonnée sans paiement rattaché** (le `prepare` a échoué, ou la
    transaction 2) garde ses places jusqu'à `paying_until`, que le balayage rend sans rien
    annuler ; « payer » rejoué avant l'échéance retente `prepare`. Un compte qui n'encaisse
    pas pour la société est refusé par `payment` APRÈS la transaction 1 ;
  - **les gardes d'un paiement** se reconnaissent sur la sélection : `paying`, `converted`, ou
    rendues à l'instant où la sélection a échu (l'abandon du paiement) ; une garde rendue avant
    « payer » ne l'est jamais à cet instant ;
  - **le paiement tardif** reprend les places de toutes les séances ou d'aucune
    (`PaidSeats.retake`, lignes verrouillées puis vérifiées) ; une séance ou un tarif retiré
    du programme rend la commande « payée sans billets » ;
  - **une place payée rendue** (l'équipe annule le billet) sort aussi de `sold` ; `high_water`
    garde le cliquet ;
  - **« À rembourser »** se lit par événement, `GET /folie-event/admin/events/:id/refunds-due`,
    sous le droit des inscrits (`folie_event_guests`, le droit `folie_event_events` du § 9
    n'existe pas) : les commandes `paid_unfulfilled`, et les commandes `paid` dont un billet
    est annulé par l'équipe **ou avec sa soirée**. Le geste : `POST
/folie-event/admin/purchases/:id/refunded-by-hand` ;
  - **la cloche** de Folie Event s'adresse au droit des inscrits ; les faits
    `folie_event_purchase.unfulfilled` (sans auteur) et `.refunded_by_hand` vont au journal ;
  - **le balayage** reste une seule route, son rapport gagne `abandoned` et `settled` ;
  - **les e2e** publient un payant par les gestes de l'équipe depuis E4.6
    (`apps/lfd-api/test/folie-event-purchases-scene.ts`) : plus aucune écriture Prisma
    directe pour régler un tarif.
- **Bâti en E4.5 (2026-12-19)** — les codes promo (`ticketing/promo/`) et le tarif caché ouvert
  par un code. Ce que le texte ne tranchait pas, et ce qui a été retenu :
  - **le propriétaire** : `promo_code` et `promo_use` sont à la billetterie (leur compteur bouge
    dans la transaction de la sélection) ; un code ne vise que des tarifs de son événement, lus
    au programme par une lecture neuve, `EventTicketTypes` ;
  - **les lettres** se rangent en majuscules, uniques parmi les codes **en service** de
    l'événement (`promo_code_unique_per_event`, partielle sur `archived_at IS NULL`) : archiver
    libère les lettres. Elles ne se modifient pas ; le reste se modifie (`PUT`), le maximum
    jamais sous `used` ;
  - **un code par sélection** (`promo_use_one_per_selection`, qui tient aussi « un par code et
    par sélection ») : reposé, le même ne fait rien ; un autre est refusé (409). Il arrive par
    `POST /folie-event/public/selections/:id/promo { code }`, sélection ouverte seulement ;
  - **l'utilisation recopie** la remise et les tarifs visés : changer le code ensuite ne touche
    pas une sélection. Le compteur bouge dans la même instruction que la ligne
    (`prisma-promo-uses.ts`) ; un paiement tardif repris au-delà du maximum compte
    `overused`, pour que `used ≤ max_uses` tienne en SQL ;
  - **le plancher est figé sur la garde** (`seat_hold.floor_cents`) : la remise est une fonction
    de la sélection seule, la même à la lecture, au paiement et sur le billet ; le billet
    imprime le **prix payé** ;
  - **la fenêtre** se juge quand le code est posé, pas au paiement ; ses bornes s'envoient en
    instants ISO ;
  - **les droits** : le droit du programme (`folie_event_programme`), qui règle les prix ;
  - **un code ne mène jamais un billet payant à 0 €** : voir E4.6 ci-dessous.
- **Bâti en E4.6 (2026-12-19)** — la vente payante ouverte, la mesure du parcours, la défense
  publique vérifiée. ⚠️ **Ne part pas sur `main`** tant que l'expert-comptable n'a pas répondu sur
  la vente sans facture (point 10). Ce que le texte ne tranchait pas, et ce qui a été retenu :
  - **publier un payant** : un taux résolu par tarif payant, la carte cochée, le virement décoché
    (« il arrive avec la facture »), un compte choisi, et ce compte prêt et rattaché à la société
    (`PaymentMethodsOfEntity`, relu à la publication). Plus de refus « pas encore ouverte » ;
  - **gratuit reste gratuit** : un tarif qui a des places prises à 0 € ne devient pas payant
    (`FreeTicketTypeStaysFreeError`, 409). Un tarif gratuit SANS place prise d'un événement en
    ligne peut passer payant, aux conditions de la publication : toute écriture sur un événement
    en ligne qui touche aux prix ou au paiement (tarifs, échelle d'un tarif, réglage du
    paiement) relit le compte chez `payment` au moment d'écrire, et la même règle
    (`missingToStayOnline`, qui partage `missingCardAccount` avec `missingToPublish`) refuse ce
    qui le laisserait vendre sans taux, sans carte, avec le virement ou sur un compte qui
    n'encaisse pas pour sa société (`EventMustStayPublishableError`, 409, rien d'écrit). Une
    correction des textes ne relit pas le compte ; une date de rendez-vous ne se réécrit qu'en
    brouillon. `payment` revérifie encore le compte au moment de payer, avant toute intention ;
  - **un code promo ne rend aucun billet payant gratuit** (§ 3 bis q9, « pour faire moins, on
    offre le billet ») : refusés à la déclaration et à la modification — un pourcentage de 100,
    et une remise qui, sur un tarif payant visé, amène à 0 € son prix le plus bas (prix de
    départ ou marche) compte tenu de son plancher (un plancher nul ne protège pas). Un tarif
    gratuit visé (caché, ouvert par le code) n'est pas concerné. Si le prix a baissé depuis, la
    **pose** du code sur une sélection qui garde une place que la remise rendrait gratuite est
    refusée (409), et une place gardée APRÈS la pose qui le serait aussi : aucun prix n'est
    rajusté en silence ;
  - **le parcours** (`ticketing/funnel/`, table `funnel_step`) : la clé porte aussi la société
    (`legal_entity_id`, pour le mur de la lecture) ; une étape compte une fois **par séance** que
    le geste touche, pas par place. `held` à chaque garde réussie, `paying` à chaque passage en
    paiement (une reprise après un `prepare` refusé recompte), `paid` quand la commande donne ses
    billets (une commande payée sans place ne compte pas), `expired` à l'échéance d'une sélection
    ou à l'abandon d'un paiement, `failed` à chaque refus de la banque. `viewed`/`selected` :
    `POST /folie-event/public/funnel { steps: [{ sessionId, step }] }`, 20 au plus, 204 toujours,
    une séance inconnue ou d'un événement fermé se tait ; 30 appels par minute et par IP. Lecture :
    `GET /folie-event/admin/events/:id/funnel`, sous le droit des inscrits (comme « À
    rembourser »), totaux dans l'ordre du parcours puis détail par séance et par jour ;
  - **la défense de « payer »** (points 1-2), vérifiée en e2e : après `expires_at`, « payer »
    d'une sélection sans intention est refusé (409) et rien ne naît chez le prestataire ; rejoué
    sur une intention déjà rattachée, il rend **la même** (l'acheteur finit de payer) sans
    prolonger `paying_until` (= `expires_at + 15 min`) ; le balayage ne rend rien avant
    `paying_until`, tout après ;
  - **l'essai réel de l'équipe** sur un petit montant (§ 11) n'est pas un geste de code : il
    reste à faire, après l'avis de l'expert-comptable.

## 14. Les écrans des réglages de vente (bâtis le 2026-12-22)

Tout part de la fiche d'un événement : un bouton « Vente » ouvre une page à part, parce
qu'on y revient pendant toute la vente. Aucune entrée de menu nouvelle.

| Écran                                      | Adresse ou place                                 | Droit pour le voir                                          | Droit pour agir               |
| ------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------- | ----------------------------- |
| **Vente**                                  | `/folie-event/evenements/:id/vente`              | `folie_event_programme:read`                                | `folie_event_programme:write` |
| — Encaissement (carte)                     | TVA, compte, durée de garde, paiement tardif     | le même                                                     | le même                       |
| — Prix de chaque tarif (carte, panneaux)   | taux propre, bornes, caché ; échelle ; à la main | le même                                                     | le même                       |
| — Si tout se vend (carte)                  | la simulation                                    | le même                                                     | —                             |
| — Codes promo (carte, panneau)             | créer, modifier, archiver                        | le même                                                     | le même                       |
| — Parcours d'achat (carte)                 | les totaux par étape                             | `folie_event_guests:read`                                   | —                             |
| **Comptes de carte de la société** (carte) | la fiche Finance d'une entité juridique          | `company_finance:read` (la page) et `payment_accounts:read` | `payment_accounts:write`      |

### 14.1 Ce que l'API ajoute

- `FolieEventEventView.payment` (taux, durée, politique, moyens, compte) et, sur chaque
  tarif, `vatRatePercent` (son exception), `resolvedVatRatePercent`, `floorCents`,
  `ceilingCents`, `hidden`, `steps`. Des champs **ajoutés**. L'écran des tarifs renvoie des
  champs choisis, pas la vue entière : il ne les efface pas (absents, le tarif garde les
  siens).
- `GET /folie-event/admin/events/:id/card-accounts` : les comptes de carte **prêts** de la
  société de l'événement, relus chez `payment` (`PaymentMethodsOfEntity`), sous le mur.
- `GET /payment/admin/card-accounts` (`payment_accounts:read`) : chaque compte du
  registre, s'il est prêt, et les sociétés rattachées. Le rattachement existe déjà.
- `GET /folie-event/admin/events/:id/publication-gaps` : ce que la publication refuserait
  maintenant, par la règle même de la publication (facturation de la société comprise),
  sans rien écrire.
- `backToLadder` sur l'échelle d'un tarif : retirer le prix posé à la main.
- Les vues de la simulation, des codes promo et du parcours passent dans les contrats.

### 14.2 L'annulation simple refuse l'argent

`POST events/:id/cancel` refuse (409) dès que la soirée porte de l'argent : une commande
à rembourser, un billet payé entré, ou une commande payée sans place. Le compte est celui
de l'aperçu de l'annulation payante (`CancellationPreviewReader`), relu **sous le verrou
exclusif de l'événement**, dans la transaction. Le refus nomme la sortie : annuler avec le
droit « Remboursements ». La règle est tenue par la billetterie (`UnpaidEventTickets`), devant
l'annulation des billets que le programme demande déjà.

**Une commande ne se dit « remboursée à la main » que sans billet valide.** Elle sortirait
sinon tout entière de l'aperçu et de « À rembourser », et ses billets encore valides
perdraient leur argent à l'annulation. Un billet seul se rend avec « Rembourser ».

**Un paiement en cours au moment de l'annulation** n'est pas compté : refuser pour un panier
abandonné bloquerait l'équipe. S'il aboutit, il est refusé sans place, la cloche sonne et la
commande va à « À rembourser », pour un geste à la main.

### 14.3 Ce que l'écran dit

- **Choisir un compte, c'est accepter la carte** : le seul moyen ouvert. Sans compte, aucun
  moyen n'est coché. Le virement ne se propose pas. Aucun compte prêt : l'écran dit de
  faire rattacher un compte à la société, sur sa fiche Finance.
- **Un compte choisi mais plus prêt reste affiché et repart tel quel** : changer la TVA ne
  l'efface pas.
- **Un prix changé à la main l'emporte sur le prix de départ et sur toute marche écrite
  d'avance.** Un nouveau le remplace ; « Reprendre l'échelle » le retire. La carte des
  tarifs, qui règle le prix de départ, dit alors quel prix est en vigueur.
- **Une marche posée à la main ne se renvoie pas** avec l'échelle : seules les marches
  écrites d'avance partent.
- **Ce qui manque pour publier** se lit sur la page, tant que l'événement est en brouillon.
- **Une date de rendez-vous** prévient, avant le premier enregistrement, qu'elle ne suivra
  plus les changements de son rendez-vous.
- **Un prix ne change que pour les ventes à venir** : places gardées et billets gardent le
  leur.
- **La simulation compte toute la salle aux prix d'aujourd'hui** : ni les ventes déjà
  faites, ni les marches datées à venir. Un tarif sans quota y remplit la salle à lui seul.
  La carte dit les trois, et renvoie au bilan pour l'argent encaissé.
- **Un code promo** : ses lettres ne changent plus après la création. Les dates se
  saisissent à l'heure de Paris et partent en instants.
- **Une seule version d'événement** pour l'encaissement et les prix : pendant qu'un
  enregistrement part, et jusqu'à la relecture, les autres attendent.

### 14.4 Hors de ce lot

- Le **rendez-vous** a son § 15.
- Le graphique du parcours par jour et par séance : seuls les totaux se lisent.

## 15. Les rendez-vous payants (bâtis le 2026-12-22)

Un rendez-vous règle la vente une fois ; chaque date la recopie en naissant, et la suit tant
qu'elle est en brouillon et que personne ne l'a retouchée (`plan-e1.md`, § 5.5) : le
paiement et, par tarif, le taux, les bornes et « caché » (§ 8).

### 15.1 Ce que l'API ajoute

- `FolieEventRecurringEventView.payment`, et sur chaque tarif modèle `vatRatePercent`,
  `floorCents`, `ceilingCents`, `hidden`. Le plan envoyé les porte aussi, facultatifs :
  absents, le rendez-vous et ses tarifs en place gardent les leurs.
- `GET /folie-event/admin/companies/:legalEntityId/card-accounts`
  (`folie_event_programme:read`) : les comptes de carte prêts d'une société que la personne
  gère ; 404 hors du mur. Par société, parce qu'un rendez-vous en cours de création n'a pas
  d'identifiant.

### 15.2 L'identité d'un tarif

- L'écran renvoie l'**identifiant** de chaque tarif modèle ; sans identifiant, c'est un tarif
  neuf. Un identifiant que le rendez-vous n'a plus est refusé (409).
- Chaque tarif d'une date retient le modèle dont il est la copie (`ticket_type.template_id`,
  migration additive) : le rendez-vous le retrouve par là, y compris sur une date écartée
  puis reprise. **Jamais par le rang ni par le nom** : un code promo vise un tarif par son
  identifiant, et retirer un tarif en ferait remiser un autre.
- Une copie d'événement et un tarif ajouté à la main n'ont pas de modèle.

### 15.3 Ce que l'écran dit

- Le formulaire du rendez-vous a une carte **Encaissement**, les mêmes champs que ceux d'un
  événement (`payment-fields`), et par tarif sa TVA, son prix le plus bas, le plus haut et
  « caché ». Changer de société, à la création, remet le compte à choisir.
- Retirer un tarif prévient : un code promo qui ne visait que lui ne servira plus.
- L'aperçu dit quelles dates suivent. Une date publiée garde ses réglages et se règle sur sa
  page « Vente » ; une date en brouillon qui suit encore y propose le rendez-vous.

### 15.4 Hors de ce lot

- **L'échelle de prix et les codes promo restent par date** : une échelle a des dates et des
  rangs propres à une soirée, un code a son compte d'utilisations. Poser une échelle détache
  la date, un code non. Baisser le prix du rendez-vous peut donc rendre un code refusé à la
  pose (il ne rend jamais gratuit), sans avertissement.
- **Le délai de remboursement et SIBIL restent par date** ; les régler ne détache pas.
