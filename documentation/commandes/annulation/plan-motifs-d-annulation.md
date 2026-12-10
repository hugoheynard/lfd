# Plan — les motifs d'annulation en réglage, et l'e-mail au choix

> 📐 Doc-first, 2026-12-10. Demandé par Hugo : « ici on a paniqué le client »
> (ORD-424 et ORD-459, deux commandes carte jamais réglées par des sites encore
> en attente). Rien n'est bâti.

## Partie 1 — l'explication simple

**Aujourd'hui.** Quand l'équipe annule une commande, elle tape un motif libre
(obligatoire, jamais montré au client), et le client reçoit **toujours**
l'e-mail « Votre commande a été annulée ». Il n'y a pas de choix. Pour une
commande qu'on annule parce qu'elle a été saisie de travers, ou qu'on remplace
par une autre au compte, cet e-mail fait croire au client qu'on lui refuse sa
commande.

**Ce que le plan change.**

1. **Une liste de motifs, réglée à l'écran** (Réglages › Commandes › Motifs
   d'annulation) : « Doublon », « Ressaisie au compte », « Demande du client »,
   « Rupture »… Chaque motif dit s'il **prévient le client par défaut**.
2. **À l'annulation**, l'équipe choisit un motif dans la liste (ou « Autre »,
   avec une phrase libre), et une case **« Prévenir le client par e-mail »**,
   pré-cochée selon le motif, qu'elle peut décocher ou cocher.
3. **La fiche et le journal** disent le motif choisi et si le client a été
   prévenu.

```mermaid
flowchart LR
    A["Annuler la commande"] --> B["Choisir un motif<br/>(liste du réglage, ou Autre)"]
    B --> C{"Prévenir le client ?<br/>pré-coché selon le motif"}
    C -- oui --> D["e-mail « commande annulée »"]
    C -- non --> E["aucun e-mail,<br/>le journal le dit"]
```

## Partie 2 — la partie technique

### 2.1 L'existant, vérifié dans le code le 2026-12-10

- `CancelOrderCommand(orderId, staffUserId, reason: string)`
  (`orders/cancellation/application/commands/cancel-order.command.ts`) ; la
  route est `POST /admin/orders/:id/cancel`, corps `{ reason }`
  (`annulation-par-le-staff.md`).
- `CancellationReason.of(raw)` (`cancellation/domain/value-objects/cancellation-reason.ts`) :
  non vide, 500 caractères au plus. Le texte s'écrit dans
  `orders.cancellation_reason`.
- **L'interrupteur existe déjà dans le fait** : `OrderCancelledEvent` porte
  `notifyCustomer` (`cancellation/domain/events/order-cancelled.payload.ts:168`,
  absent lu `true`), et `SendOrderCancelledMail` n'envoie rien quand il vaut
  `false`. Seule l'annulation constatée au pointage le pose aujourd'hui
  (`order-cancellation.service.ts:249`, `observed?.notifyCustomer ?? true`) ;
  l'annulation par l'équipe le laisse à `true`.
- Le motif n'apparaît **jamais** dans l'e-mail (en-tête de
  `send-order-cancelled-mail.handler.ts`) : il reste interne, et ce plan ne
  change pas cela.

### 2.2 Le réglage : `order_cancellation_reasons`

Une table neuve du schéma `public`, contexte `orders/cancellation` :

| colonne                      | type          | rôle                              |
| ---------------------------- | ------------- | --------------------------------- |
| `id`                         | text (ULID)   |                                   |
| `label`                      | text, ≤ 80    | ce que l'équipe lit dans la liste |
| `notify_customer_by_default` | boolean       | pré-coche la case                 |
| `position`                   | int           | ordre de la liste                 |
| `archived_at`                | timestamptz ? | retiré de la liste, jamais effacé |

- CRUD honnête (§ 3.1 : pas de transition, pas d'invariant au-delà de la
  forme) : créer, renommer, changer le défaut, ordonner, archiver.
- Pas de DELETE : un motif archivé reste lisible sur les commandes passées.
- Droit : une ressource neuve `order_cancellation_reasons` (la migration ajoute
  la ressource, **aucun droit**), accordée à l'écran.
- Graine (base vierge, dev, e2e seulement) : « Doublon » (non), « Ressaisie au
  compte » (non), « Demande du client » (oui), « Rupture / production
  impossible » (oui). En production, la liste démarre **vide** et l'équipe la
  remplit : la case libre « Autre » suffit d'ici là.

### 2.3 Le geste d'annulation

- `CancelOrderCommand` gagne `reasonId: string | null` et
  `notifyCustomer: boolean`. Le texte `reason` reste : pour un motif de la
  liste, le handler y **recopie le libellé** (instantané, comme une ligne de
  commande copie son prix) ; pour « Autre », c'est la phrase saisie.
- Colonne additive `orders.cancellation_reason_id` (nullable, sans clé
  étrangère vers un autre contexte — même contexte ici, une FK simple est
  admise) et `orders.cancellation_notified` (nullable, `NULL` = avant ce plan).
- Le handler passe `notifyCustomer` au fait `OrderCancelledEvent`, déjà lu
  par `SendOrderCancelledMail`.
- **Contrat servi** : le corps `{ reason }` seul reste accepté et vaut
  « Autre, prévenir le client » — le comportement actuel. Les champs neufs sont
  optionnels. Un back-office ancien en cache continue de marcher.
- Refus : un `reasonId` inconnu ou archivé → `BusinessError` « Ce motif
  n'existe plus dans la liste : choisissez-en un autre ou écrivez le vôtre. »

### 2.4 L'écran

- Le dialogue « Annuler la commande » : une liste déroulante des motifs actifs
  - « Autre » (zone de texte), puis la case « Prévenir le client par e-mail »,
    pré-cochée selon le motif, avec la phrase « Le client recevra : “Votre
    commande a été annulée” » / « Le client ne sera pas prévenu ».
- Fiche commande, bloc Annulation : « Annulée le … par … — motif : … — client
  prévenu / non prévenu ».
- Réglages › Commandes › Motifs d'annulation : la liste, ajouter, renommer,
  défaut, ordre, archiver.

### 2.5 Hors de ce plan, et une question à trancher

- **L'annulation automatique à la clôture** (paiement carte non abouti,
  `PendingSettlementSweep`) envoie son propre e-mail, `customer.payment-expired`
  (« votre paiement n'a pas abouti à temps »), sans motif ni choix. C'est
  celui que recevront les deux clients de PURPLE SKI si leurs commandes vont à
  la clôture.
  **Question pour Hugo** : faut-il le garder pour un pro (la cloche prévient
  déjà l'équipe, qui peut appeler), ou seulement pour un particulier ? Le plan
  ne le change pas tant que ce n'est pas décidé.
- L'annulation par le client lui-même garde son e-mail : il l'a demandée.

### 2.6 Tests

- Domaine : un libellé vide ou trop long est refusé ; un motif archivé n'est
  pas choisissable.
- Application : motif de liste → libellé recopié et `notifyCustomer` passé au
  fait ; « Autre » → la phrase ; corps ancien `{ reason }` → `true`.
- Le handler d'e-mail est déjà couvert pour `notifyCustomer: false`.
- E2E : annuler avec un motif « non prévenu » → aucun envoi au relevé du bloc
  `mail`, la fiche dit « non prévenu ».

### 2.7 Lots

1. Table, réglage et son écran.
2. Le geste : commande, colonnes, fait, contrat.
3. Le dialogue d'annulation et la fiche.
