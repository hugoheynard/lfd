# Les verrous de l'annulation

> **État au 2026-11-29.** Tous les verrous ci-dessous sont **bâtis** (C3,
> C3b, C5 et C4 le 2026-10-12 ; marqués _C5_ quand ils viennent du compte). Le
> client (C6, 2026-10-13) passe par la même transaction et n'en ajoute aucun.
> L'annulation constatée (V1, 2026-11-29) ajoute la seconde ligne `orders`
> d'un doublon ; sa validation à deux (V2, 2026-11-29) prend la proposition
> AVANT tout le reste. Le complément constaté après coup (P7) et le
> remplacement d'un article (P7b, 2026-11-29) prennent la ligne `orders` de
> l'origine d'abord, puis n'écrivent que des lignes neuves ou tenues par elle.
> Les gestes eux-mêmes : [`annulation-par-le-staff.md`](annulation-par-le-staff.md)
> (§C3.4 ter, §C5.3, §C5.4),
> [`fusion-du-bon.md`](fusion-du-bon.md) (§C3b.5) et
> [`annulation-par-le-client.md`](annulation-par-le-client.md).

## L'idée en une phrase

**Tout geste qui peut changer le sort d'argent d'une commande verrouille
d'abord SA ligne `orders`** (`SELECT … FOR UPDATE`). Deux gestes sur la même
commande se suivent donc, ils ne se croisent jamais. Le second **relit** la
commande sous le verrou et voit ce que le premier a écrit : une annulation qui
arrive après une facture voit « facturée » et refuse ; une facture qui arrive
après une annulation voit « annulée » et l'écarte.

## Qui prend quoi

Il y a cinq verrous :

| Verrou                       | Ce que c'est                                              | Où il vit                                         |
| ---------------------------- | --------------------------------------------------------- | ------------------------------------------------- |
| **ligne `orders`**           | `FOR UPDATE` sur la ligne de la commande                  | `OrderInvoicingLock` (une), `lockAll` (plusieurs) |
| **journée du fournil**       | consultatif `production_day:<jour>` + ligne de la journée | `ProductionDayLock`                               |
| **titulaire du bon**         | consultatif par titulaire de bons de fidélité             | fidélité (`accounts.loadLocked`)                  |
| **entité juridique**         | consultatif par entité qui prélève                        | constitution des lots de prélèvement              |
| **compteur de numérotation** | la ligne du compteur des numéros de facture               | `InvoiceIssuer`                                   |

## L'ordre, sans cycle

Une flèche se lit « est pris **avant** ». Tant que tous les gestes prennent
leurs verrous dans le sens des flèches, aucun ne peut attendre un geste qui
l'attend lui-même : il n'y a pas d'interblocage.

```mermaid
flowchart LR
    E["entité juridique<br/>(consultatif)"]
    O["ligne(s) orders<br/>FOR UPDATE<br/>ordre COLLATE &quot;C&quot;"]
    J["journée du fournil<br/>(ProductionDayLock)"]
    T["titulaire du bon<br/>(fidélité)"]
    N["compteur de<br/>numérotation"]

    E -->|constitution — C5| O
    O -->|annulation| J
    J -->|annulation| T
    O -->|abandon, expiration,<br/>échec à l'arrêt| T
    O -->|émission mensuelle — C5,<br/>facture carte| N
```

Ce qui rend le graphe sûr, vérifié dans le code le 2026-10-12 :

- **personne ne remonte une flèche** : ni la journée, ni le titulaire, ni le
  compteur ne prennent ensuite une ligne `orders` ;
- **l'annulation ne prend ni l'entité ni le compteur** ;
- **les deux gestes qui prennent plusieurs lignes `orders`** (émission et
  constitution) les prennent dans le **même ordre**, l'identifiant trié en
  binaire (`ORDER BY id COLLATE "C"`). La base est en `en_US.utf8`, dont le tri
  ne serait pas binaire : sans `COLLATE "C"`, deux gestes pourraient verrouiller
  les mêmes lignes dans deux ordres différents et s'attendre l'un l'autre.

| Geste                                         | Ordre des verrous                                                                                                                                                   | État       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| annulation, staff ou client (C3 à C6)         | ligne `orders` → journée du fournil → titulaire du bon                                                                                                              | bâti       |
| abandon, expiration boutique, échec à l'arrêt | ligne `orders` → titulaire du bon                                                                                                                                   | bâti       |
| passation qui engage un bon                   | titulaire du bon (puis insertion, aucune ligne existante prise)                                                                                                     | bâti       |
| passage de nuit (reliquats, expiration)       | titulaire du bon ; commande relue **sans** `FOR UPDATE`                                                                                                             | bâti       |
| facture carte                                 | ligne `orders` → compteur                                                                                                                                           | bâti       |
| émission mensuelle                            | lignes `orders` du groupe (`COLLATE "C"`) → compteur                                                                                                                | bâti (C5)  |
| constitution d'un lot de prélèvement          | entité → lignes `orders` des candidats (`COLLATE "C"`)                                                                                                              | bâti (C5)  |
| « régler autrement »                          | ligne `orders`                                                                                                                                                      | bâti (C5)  |
| annulation constatée (V1)                     | ligne(s) `orders` (`COLLATE "C"`) → journée → feuille → bac → réserve triée par SKU → BL → titulaire du bon → reliquat → remboursement                              | bâti (V1)  |
| validation d'une proposition (V2)             | proposition (seule, unité 1) ; le geste du commerce hors de ses unités ; proposition → ligne `orders` (chute du pointage, unité 2)                                  | bâti (V2)  |
| pointage, émission : proposition vivante      | lues SANS verrou sous leurs lignes `orders`                                                                                                                         | bâti (V2)  |
| complément constaté après coup (P7)           | ligne `orders` de l'origine → sociétés (`FOR SHARE`, la passation) → commande neuve, son BL, son solde, son lien                                                    | bâti (P7)  |
| remplacement d'un article (P7b)               | ligne `orders` de l'origine → correction → sociétés (`FOR SHARE`) → commande neuve, son lien, son BL, son solde → BL de l'origine et ses parts → solde de l'origine | bâti (P7b) |

## L'annulation constatée — _V1_

Une commande qui ne partira jamais (non livrée par nous, client absent non
facturé, doublon) s'annule au-delà de « prête »
([`le-pointage-et-les-rattrapages.md`](../../comptabilite/facturation/le-pointage-et-les-rattrapages.md),
§§ 29–30). Elle prend les verrous de l'annulation, dans le même ordre, avec
deux différences :

- **Un doublon verrouille DEUX lignes `orders`** — l'annulée et la gardée —,
  par `OrderRowsLock.lockAll`, le verrou même de l'émission mensuelle
  (`ORDER BY id COLLATE "C"`), AVANT le verrou de la commande, que le noyau
  reprend ensuite sans attendre (la ligne est déjà à lui). La garde du
  doublon (même payeur, gardée vivante, pas déjà constatée doublon de
  celle-ci) se relit sous ces deux verrous : deux doublons croisés validés en
  même temps se suivent, et le second voit le premier annulé.
- **Le bac de livraison** est annulé par `BinDesk.voidBin` APRÈS le verrou de
  la feuille, que la livraison implémente dans la transaction du colisage —
  feuille → bac → réserve, l'ordre de tous les gestes du colisage. Sa tournée
  n'est PAS verrouillée par l'annulation : un arrêt vivant refuse avant, lu
  sans le verrou de la tournée, et un arrêt ajouté entre-temps fait refuser
  « Partir », qui a sa sortie.

```mermaid
flowchart LR
    R["lignes orders<br/>annulée + gardée<br/>COLLATE &quot;C&quot;"]
    O["ligne orders<br/>(reprise)"]
    J["journée du fournil"]
    F["feuille du colisage"]
    B["bac de livraison<br/>(voidBin)"]
    S["réserve<br/>triée par SKU"]
    T["titulaire du bon"]

    R --> O --> J --> F --> B --> S --> T
```

Le paiement par carte non payé se ferme chez Stripe AVANT la transaction,
comme pour toute annulation : aucun verrou n'est tenu pendant l'appel.

### La validation à deux — _V2_

L'annulation constatée ne s'exécute qu'à la validation d'une proposition
(`accounting_adjustment_proposal`). La validation prend la **proposition
d'abord**, jamais sous un verrou `orders` :

1. une unité : la proposition (`FOR UPDATE`), `pending → executing`, puis
   rien d'autre ;
2. hors de toute unité : le geste du commerce, avec SES transactions et son
   ordre ci-dessus — Stripe hors verrou ;
3. une unité : la proposition (`FOR UPDATE`), puis la ligne `orders` que la
   chute du pointage reprend (`PointageFall`).

Le pointage et l'émission lisent les propositions vivantes **sans les
verrouiller**, sous leurs propres lignes `orders` : verrouiller la
proposition là inverserait l'ordre (`orders` → proposition) et ferait
attendre la validation contre la facture.

### Le complément et le remplacement — _P7_, _P7b_

Les deux gestes sont exécutés par la validation à deux (ci-dessus), et
chacun dans UNE unité, sous l'intention de la proposition
([`le-pointage-et-les-rattrapages.md`](../../comptabilite/facturation/le-pointage-et-les-rattrapages.md), § 35) :

- **le complément** verrouille la ligne `orders` de son origine, la relit et
  la rejuge, puis écrit la commande neuve — la passation prend les sociétés en
  `FOR SHARE`, comme toute passation —, sa remise, son bon né remis et son
  solde, puis le lien `order_supplement` ;
- **le remplacement** verrouille la ligne `orders` de la commande, rejuge la
  correction et le complément, compare `seen`, puis écrit la correction
  (`delivery_note_correction`), le complément et son lien — qui nomme la
  correction —, et seulement ensuite le bon d'origine (version + 1, ses parts
  de remise) et son solde. Le bon d'origine vient en dernier parce que sa
  version figée dit par quoi l'article a été remplacé, sur le bon du
  complément : il faut que ce bon existe quand elle se compose.

Ce dernier ordre ne crée aucun cycle : tout geste qui touche le bon ou le
solde d'une commande — le suivi, le réconciliateur, la remise, la correction
— prend d'abord SA ligne `orders`, que le remplacement tient déjà ; les autres
lignes écrites sont neuves, et personne ne les attend.

## Annulation contre facture mensuelle — _C5_

Les deux veulent la même ligne. Celui qui la prend le premier gagne, l'autre
relit ce qu'il a écrit.

```mermaid
sequenceDiagram
    autonumber
    participant A as Annulation (staff ou client)
    participant DB as Ligne orders
    participant F as Émission mensuelle

    Note over F: prepare() — lit les bons<br/>du mois, hors transaction
    F->>DB: lockAll(bons du groupe) — FOR UPDATE
    A->>DB: FOR UPDATE (attend…)
    F->>F: relit : aucune annulée
    F->>DB: écrit la facture + invoice_order
    F-->>DB: COMMIT (libère)
    DB-->>A: verrou obtenu
    A->>A: relit : commande FACTURÉE
    A-->>A: refus « facturée le …, facture n° … : il faut un avoir »
```

Dans l'autre ordre, l'annulation passe d'abord : l'émission, sous son verrou,
relit le groupe, trouve la commande annulée, la **retire du groupe** et facture
le reste. Si le groupe devient vide, rien n'est émis.

## Annulation contre lot de prélèvement — _C5_

Le piège trouvé par `vitruve` : la constitution **lisait l'état des commandes
avant de les verrouiller**. Un geste validé entre les deux était écrasé. La
lecture est maintenant coupée en deux, et **rien de ce qui est lu avant le
verrou ne sert à constituer**.

```mermaid
sequenceDiagram
    autonumber
    participant C as Constitution du lot
    participant DB as Lignes orders
    participant A as Annulation ou « régler autrement »

    C->>C: verrou de l'entité
    C->>DB: lit les SEULS identifiants candidats
    A->>DB: FOR UPDATE (une ligne)
    A->>DB: annule — order_collection → cancelled
    A-->>DB: COMMIT
    C->>DB: lockAll(ids) — FOR UPDATE, COLLATE "C"
    C->>DB: RELIT sous verrou commandes + order_collection
    Note over C: l'annulée n'est plus dans l'assiette,<br/>la réglée n'est plus ouverte
    C->>C: constitue sur la relecture seulement
    C-->>DB: COMMIT
```

Cette relecture ferme aussi une course qui **existait avant C5** : une commande
« réglée autrement » pendant qu'on constituait un lot était quand même
prélevée.

## Fermer plutôt que filtrer — _C5_

Une commande au compte annulée **ferme sa ligne d'encaissement**
(`order_collection` → `cancelled`) dans la même transaction que l'annulation.
Aucune transition comptable n'accepte cet état : ni le lot, ni « régler
autrement », ni la perte, ni la reprise après rejet. On ne compte donc pas sur
chaque écran pour filtrer les annulées : le geste lui-même est devenu
impossible.

## Ce que ces verrous ne couvrent pas

- **L'aperçu du lot** ne verrouille rien : il montre l'état du moment, comme
  aujourd'hui.
- **La règle « un seul reliquat non refondu par bon »** n'est pas un verrou mais
  un index unique partiel en base, écrit à la main : le seul garde-fou contre
  une migration générée qui le supprimerait est le test e2e qui insère deux
  reliquats vivants (C3b).
