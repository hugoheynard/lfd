# Le constat range la tournée (✅ bâti le 2026-12-07)

Décidé par Hugo le 2026-12-07 : « le constat décrit la réalité de manière
autonome, c'est un bloc du commerce ; il a donc raison ». Un constat
d'annulation ou de retrait n'est plus refusé parce que la commande est encore
sur une tournée : il range la tournée lui-même, dans sa propre transaction.

## Partie 1 — l'explication simple

Deux constats de la comptabilité touchent une commande en livraison :

- **« Constater l'annulation »** — la commande n'a pas été livrée, elle est
  annulée ;
- **« Enregistrer le retrait »** — elle a été reçue, on le dit après coup.

La commande peut encore être sur une tournée. Le constat ne renvoie plus
l'équipe vers les Tournées ou le Chargement : il demande à la livraison de
ranger la tournée, et tout part ensemble — le constat, l'arrêt, le bac, le
journal — ou rien.

| La tournée de la commande          | Ce que fait le constat                                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **partie**, arrêt ouvert           | l'arrêt se clôt : « commande annulée », ou « déjà remise » pour un retrait enregistré après coup         |
| **jamais partie, d'un jour passé** | l'arrêt est retiré et son bac déchargé : cette tournée ne partira plus                                   |
| **pas partie, du jour ou à venir** | rien n'est touché ; la répartition est prévenue par la cloche et retire l'arrêt à la main (décision Q11) |

Sur une tournée du jour ou à venir, si le bac est **chargé**, l'annulation
constatée est refusée : le bac est peut-être dans le camion, et le logiciel ne
dit pas le contraire de ce qui est au dépôt. Le refus nomme le geste de sortie
(décharger, ou attendre le départ puis constater l'arrêt).

Les annulations **ordinaires** (client, équipe, balayage des règlements,
expiration, abandon) ne passent pas par là : une commande annulée reste
signalée dans sa tournée jusqu'à ce qu'on l'en retire (Q11).

```mermaid
sequenceDiagram
  participant S as Comptabilité
  participant Co as Commerce
  participant L as Livraison (guichet)
  participant P as Colisage
  S->>Co: Constater l'annulation, ou Enregistrer le retrait
  Co->>L: observe(commande, annulée ou reçue), dans la transaction
  L->>L: partie → clôt l'arrêt, jour passé → retire et décharge, sinon → cloche
  Co->>P: clôture de la feuille (annulation), les bacs sont déjà à portée de main
  Co-->>S: constat enregistré
```

## Partie 2 — la technique

### Le guichet de la livraison

`ObservedOrderRoundDesk` (`apps/lfd-api/src/delivery/channels/commerce/observed-order-round.desk.ts`),
implémenté par la livraison **dans la transaction de l'appelant**
(`apps/lfd-api/src/delivery/application/observing-order-round.desk.ts`) — la
forme de `BinDesk` et de `HandoverAdjustmentDesk`. Il trouve l'arrêt vivant de
la commande (`OrderStopLocator`), verrouille la tournée (`loadForDecision`) et
applique la règle :

- **la règle, une fois** : `observedRoundDispositionOf(departed, serviceDay, today)`
  (`apps/lfd-api/src/delivery/domain/services/observed-round-disposition.ts`) rend
  `close`, `remove` ou `leave` ; `today` est le jour de Paris lu à l'horloge
  par l'appelant ;
- `close` : `round.resolveAfterTheFact`, l'issue de la clôture d'un arrêt
  constaté ;
- `remove` : décharge puis retire (`observed-stop-removal.ts`), sans contrôle
  de version — le constat est postérieur à toute composition ;
- `leave` : la cloche `delivery.observed_order_on_round`, adressée à
  `delivery_rounds:write`, sonne après la validation.

Le journal porte le membre qui constate (contexte de requête).

### Les deux constats

- **Annulation constatée** : `ObservedCancellationJudge` appelle le guichet
  sous le verrou de la commande, **avant** le colisage ; le refus `live_stop`
  n'existe plus. L'**aperçu** dit ce que le geste fera : il lit l'arrêt par
  `OrderLiveStopReader`, dont le champ `settledByObservation` est calculé par
  la même règle, et n'annonce pas le refus « bac chargé » du colisage quand le
  constat range lui-même la tournée.
- **Retrait enregistré après coup** : `RecordHandoverAfterTheFactHandler`
  appelle le guichet (`received`) après celui du retrait, dans la même
  transaction. Il ne refuse plus qu'une livraison passée par une tournée
  **partie** (`DELIVERY_AFTER_THE_FACT`) : celle-ci se rattrape par son arrêt,
  dans Arrêts ouverts. `everOnRound` veut dire « a été sur une tournée
  partie », dans `PrismaOrderRoundHistoryReader` et dans l'homonyme par lot
  `PrismaOrdersOnRoundReader` (filtre commun `ON_DEPARTED_ROUND`) : la liste
  des bons à constater et le geste disent la même chose. La branche « déjà
  remise » sur une tournée partie existe par symétrie et ne sert pas
  aujourd'hui, ce refus passant avant.

### Pourquoi pas des faits et des abonnés

Une première version faisait publier des faits au commerce et ranger les
tournées par des abonnés de la livraison. `vitruve` l'a contredite :
`commerce.order_cancelled` a quatre publieurs (les annulations ordinaires y
seraient passées, contre Q11) ; le refus « bac chargé » vient du colisage,
qui ne sait pas si la tournée est partie ; et un abonné rejouait les gestes
hors du constat (version de la tournée, départ entre-temps, ordre des
gestes). Le guichet, dans la transaction, n'a aucun de ces trous.

### Ce qui n'est pas prouvé

Aucune e2e ne passe par une commande inscrite au fournil avec un bac déclaré
au colisage : que le guichet décharge avant que le colisage relise ses bacs
n'est prouvé que par l'ordre, dans les tests unitaires. L'e2e
`test/observed-order-round.e2e-spec.ts` couvre une tournée d'hier jamais
partie, bac chargé, pour les deux constats ;
`test/order-observed-cancellation-delivery.e2e-spec.ts` couvre la tournée du
jour (rien touché, cloche) et la tournée partie (arrêt clos).
