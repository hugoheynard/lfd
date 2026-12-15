# Plan — le geste commercial sur une ligne remise

> ✅ **En production depuis le 2026-12-15**, sauf le § 9 bis (le geste sur un
> remplaçant, le réglage « passer sous la limite »). Il répond à
> [`todo-geste-commercial.md`](todo-geste-commercial.md), qu'il remplacera une
> fois bâti. Il touche l'argent : il passe par `vitruve` avant Hugo (§ 9).

# Partie 1 — En simple

> ORD-656 : 40 croissants partis. 6 étaient abîmés, le client les garde. On ne
> lui en facture pas 6, ou à moitié prix.

Dans « Revoir le bon remis », sur une ligne partie, un quatrième geste :
**« Geste commercial »**. On dit **combien d'articles** (N), **comment** —
offerts, un pourcentage, ou un prix par article — et **pourquoi** (motif
obligatoire).

Ce qui se passe, comme pour un remplacement :

```mermaid
flowchart LR
  B["Bon d'origine<br/>40 croissants"] -->|"corrigé"| B2["Bon d'origine<br/>34 croissants, prix inchangé"]
  B -->|"complément"| C["Complément « geste »<br/>6 croissants, prix réduit"]
  C --> F["Facture du mois<br/>deux lignes, la seconde<br/>dit le geste"]
```

- La marchandise reste la vraie : 40 croissants sur les papiers (34 + 6).
- Les 6 sont refacturés **au prix de la commande** (le même palier, les mêmes
  remises rejouées), **puis** le geste les réduit, **puis** la limite de prix
  de la comptabilité borne le tout. Le geste est un paramètre de plus du calcul de prix :
  le **dernier étage avant la limite**.
- **Si la limite rogne le geste, il est refusé**, et le refus dit le geste
  possible : « La limite de prix permet au plus −35 % sur cet article (0,62 €
  HT l'unité). » On ne laisse jamais passer un « offert » qui ne l'est pas.
- **Offert = 0 €** : permis seulement si aucune limite ne borne l'article. Un
  complément à total nul est une vente à zéro, déjà définie
  ([`commandes-a-zero-et-offertes.md`](commandes-a-zero-et-offertes.md)).
- La facture et le bon disent : « 6 × Croissant — geste commercial −50 % »
  sous la ligne. Le motif interne ne s'imprime jamais.
- Le geste suit la **validation à quatre yeux** comme les autres rattrapages
  d'argent, et demande son propre droit.
- Le **remplaçant offert** (un article laissé au client, remplacé gratuitement)
  devient : un remplacement « au prix du remplacement », puis un geste sur la
  ligne du remplaçant, dans la même revue.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-15)

- `PRICE_STAGES = ["mercuriale", "volume", "promotion", "geste"]`
  (`pricing/domain/price-rule.ts:24`) ; `resolvePrice` garde **un gagnant par
  étage** (`resolve-price.ts:96`). L'étage `geste` porte des **règles** posées
  pour un client.
- Le plancher pro est une post-condition après les quatre étages
  (`resolve-floor.ts`) : il **relève**, il ne refuse pas
  ([`limites-de-prix.md`](../prix/limites-de-prix.md) § 1).
- La ligne de commande fige son prix et sa trace : `unit_price_millicents`,
  `base_price_millicents`, `pricing_steps`, `pricing_floor`,
  `pricing_floored`, `pricing_clamped_to_zero` (`orders.prisma`, `OrderLine`).
- Le complément : `Order.supplement`, prix par
  `OrderLinePricing.resolveAsPlacedOn` à `orders.created_at` de l'origine,
  palier `tierQuantitiesOf` (**déjà remis + demandé**,
  `supplement-basis.ts`), pourcentages de panier rejoués
  (`supplementReplayOf`), `vatRateChangeOf` refuse un taux changé.
- `order_supplement.kind` : `supplement` | `substitution`, unique par
  `(proposal_id, kind)` (migration `20261214180100`).
- La revue (`delivered_review`) : `resolvedReviewOf` déduit le manquant ; les
  quantités saisies sont « parti ».

## 2. Les quatre décisions que le TODO demandait

### 2.1 L'étage : un paramètre de `resolvePrice`, pas une règle

Le plancher n'est pas extérieur à la chaîne : `resolvePrice` le reçoit
(`floor`, `resolve-price.ts:64`) et l'applique à la fin, en exact
(`floorValue`, l. 176-178). Le geste ponctuel y entre donc comme **un
paramètre de plus**, `gesture?`, appliqué **après les quatre étages et avant
le plancher**, dans la même arithmétique exacte :

```
exact = chaîne(mercuriale → volume → promotion → geste-règle)
exact = geste-ponctuel(exact)            // exact, sans arrondi
refus si compareExact(exact, floorValue) < 0
prix  = roundToCents(exact)              // l'unique arrondi de la chaîne
```

- Une règle `geste` du client reste un étage de règles, inchangée : les deux
  se **cumulent** (la règle, puis le geste ponctuel) ; aucun gagnant à
  départager, pas d'`AmbiguousPriceRulesError`.
- **Le refus se juge en exact** (`compareExact` contre `floorValue`, la même
  valeur qui relève aujourd'hui), jamais contre `floorMillicentsFor`, qui
  arrondit pour l'affichage. Le maximum proposé dans le refus est cette
  valeur, arrondie par `roundToCents` comme tout prix.
- `PRICE_STAGES` et le format de `pricing_steps` ne changent pas (13 fichiers
  les lisent). Le geste se fige dans une colonne neuve, nullable,
  `order_lines.pricing_gesture jsonb` :
  `{ mode, value, chainUnitMillicents, reasonCode }` — `value` requis pour
  `percent` (points de base) et `unit_price` (millicentimes), absent pour
  `offered`. `NULL` = pas de geste, vrai pour toute ligne existante.
- `chainUnitMillicents` est le prix **avant geste** : c'est lui que la
  facture compare désormais à la promotion (§ 5).

### 2.2 Le plancher qui ampute : refus, avec le maximum possible

Si le geste ferait passer le prix sous `floorValue`, **refus**
(`GestureBelowPriceLimitError`, 409) avec le geste maximal, en pourcentage et
en prix unitaire. Jamais de geste amputé en silence.

- Une limite posée vaut toujours plus que 0 (`pricing-floor.ts:280-283`) :
  « offert » n'est donc permis que **sans limite en vigueur**. Le plancher
  propre d'une promotion (`own_floor_value`) n'a pas de CHECK `> 0` : le lot 1
  le lit comme une limite, et ajoute la garde au domaine s'il le faut.
- Si la chaîne a déjà ramené le prix à zéro (`clampedToZero`, l. 194-195),
  refus `gesture_price_already_zero` : il n'y a rien à offrir.

### 2.3 Où vivent les N articles : un complément `gesture`

- Le bon d'origine est corrigé (Q → Q − N, prix inchangé) :
  `order_lines UNIQUE(order_id, sku)` n'est pas touché.
- Les N articles entrent dans un **complément `gesture`**, une ligne par
  article. Une revue porte au plus trois compléments (`substitution`,
  `supplement`, `gesture`), tenu par l'unicité `(proposal_id, kind)`.
- **Le palier**, sur un exemple : 40 croissants commandés, revue qui en dit
  40 partis, 6 en geste, et 5 croissants en plus.
  - `gesture` : palier = **ce qui était remis avant la revue** (bon d'origine
    avant correction + compléments des revues **précédentes**) = 40. La
    demande ne s'ajoute pas : les 6 y sont déjà.
  - `supplement` : palier = remis avant la revue + sa demande = 45, comme
    aujourd'hui. Les 6 du geste ne s'y ajoutent pas : ils étaient dans les 40.
  - Aucun complément de la même revue ne compte un autre complément de la
    même revue : l'ordre d'écriture ne change donc rien. Fonction pure
    `gestureTierQuantitiesOf` à côté de `tierQuantitiesOf`, qui ne bouge pas ;
    ce cas est son premier test.
- Remises de panier : rejouées comme pour un complément (pourcentages), dans
  la chaîne, donc **avant** le geste.

### 2.4 L'égalité au centime

Le prix unitaire est un entier de millicentimes ; l'écart possible vient de
l'arrondi **du total de ligne** : `lineTotal(Q) ≠ lineTotal(Q−N) +
lineTotal(N)` d'au plus un centime, même à geste nul. Proposé : **aucune
compensation écrite**. Le client paie exactement ce que la facture
calcule sur les deux lignes ; l'aperçu le montre, calculé par
`simulateInvoiceDossier` (le code de la facture), sans arithmétique à côté.
Un centime « absorbé » aurait modifié un prix figé et pu repasser sous la
limite. (Q2.)

## 3. Les refus, avec le cas réel nommé

| Refus                                        | Quand                                                      | Geste de sortie                             |
| -------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------- |
| `gesture_below_price_limit`                  | le plancher relèverait le prix                             | « au plus −X % (Y € HT l'unité) »           |
| `gesture_more_than_delivered`                | N > parti sur la ligne (après la revue)                    | réduire N                                   |
| `gesture_price_not_lower`                    | prix demandé ≥ prix de la chaîne                           | rien à faire : pas de geste                 |
| `gesture_no_company`                         | commande composée au TTC (sans société, `exact_ht`)        | comme le remplacement au prix d'origine     |
| `gesture_no_price_on_order_day`              | aucun tarif au jour de la commande (repli au prix du jour) | refusé plutôt que deviner un prix d'origine |
| `gesture_price_already_zero`                 | la chaîne a déjà ramené le prix à zéro                     | rien à offrir                               |
| `gesture_reason_missing`                     | motif absent                                               | choisir un motif                            |
| ceux de la revue (engagée, facturée, régime) | inchangés                                                  | inchangés                                   |

Commande **offerte** ou **interne** : le geste est refusé (rien n'est
facturé, il n'y a rien à réduire).

## 4. Le contrat et l'écran

- `delivered_review` gagne `gestures: { sku, quantity, mode, value?,
reasonCode, reasonNote? }[]` (contrat étendu, champ optionnel : les fronts
  en ligne ne cassent pas) ; l'aperçu (`figures`) gagne, par ligne,
  `gestureQuantity`, `chainUnitMillicents`, `gestureUnitMillicents` et le
  refus. **Le front ne calcule rien.**
- Au dialogue : sur une ligne partie, l'action « Geste commercial » ouvre un
  bloc sous la ligne (stepper N, carte de choix « Offert · Pourcentage · Prix
  par article », motif). La synthèse à droite dit « Geste commercial −X € HT ».
- Le brouillon range les gestes avec le reste de la revue.

## 5. Les papiers

Le gros du travail est ici, plus que dans le calcul du prix.

- **La promotion ne doit pas disparaître.** `promotionPriceDiscountOf`
  (`invoicing/documents/domain/services/invoice-price-discount.ts:60-69`)
  n'émet la remise que si la dernière étape `promotion` vaut le prix net. Avec
  un geste, elle compare au `chainUnitMillicents` du geste ; l'adaptateur
  (`invoice-line-price-discount.columns.ts:48-63`) lit `pricing_gesture` en
  plus de `pricing_steps`.
- **Factur-X** : un seul BT-148 / BT-147 par ligne (`grossPrice()`,
  `facturx-xml.ts:191-204`). BT-148 reste **le prix avant promotion** (comme
  aujourd'hui) ; BT-147 devient l'écart total (promotion + geste) ; BT-146 le
  prix net. Le motif du rabais ne se porte pas au niveau du prix : BT-127 cite
  le geste. Schematron EN 16931 et Factur-X au lot 4.
- Bon du complément : en tête « Geste commercial sur la commande ORD-… » ; sous
  la ligne, la promotion s'il y en a, puis « geste commercial −50 % ».
- Facture du mois : `invoice-lines.ts` ne regroupe pas les lignes d'un
  complément `gesture` avec les autres — sa clé de regroupement gagne la
  sorte de complément.

## 6. Droits et validation

- Ressource neuve `b2b_accounting_adjustments_gesture` (migration additive,
  **aucun droit accordé** : Hugo l'accorde à l'écran).
- Une revue qui porte un geste demande ce droit en plus du sien ; elle suit le
  réglage « Validation à quatre yeux ».
- Fait `order.gesture_recorded` (nouvelle valeur du journal), dans la même
  transaction.

## 7. Migrations (toutes additives)

1. `order_lines.pricing_gesture jsonb NULL`.
2. `order_supplement_kind_known` (`20261129170100`) : DROP + ADD avec
   `gesture` ; `order_supplement_reason_code_known` (redéfini en dernier par
   `20261214190000`) : DROP + ADD avec les motifs du geste — proposés
   `damaged_goods` (« Article abîmé »), `quality_issue` (« Qualité »),
   `late_delivery` (« Retard »), `goodwill` (« Geste de fidélité »), `other`.
   Vérifier au bâti que `order_supplement_substitution_shape` ne vise que
   `substitution`.
3. Valeur `b2b_accounting_adjustments_gesture` de `StaffResource`.

Retour arrière : sans perte **jusqu'au premier geste écrit en production**.
Après, `pricing_gesture` et `kind = gesture` sont sur des factures émises
(numérotées, Factur-X) : la migration devient irréversible ce jour-là.

## 8. Lots

1. **Domaine** : `applyOneOffGesture`, `gestureTierQuantitiesOf`, erreurs ;
   tests unitaires (plancher, arrondi, offert, cumul avec la règle `geste`).
2. **Migrations + écriture** : colonne, `kind`, ressource ; le complément
   `gesture` dans l'écriture de la revue, le fait, le droit.
3. **Aperçu et contrat** : `figures`, refus, e2e `delivered-review`
   (geste seul, geste + remplacement + en plus, plancher qui refuse, mur
   tenant).
4. **Papiers** : bon, facture, Factur-X (Schematron).
5. **Écran** : le bloc du geste dans le dialogue, la synthèse.
6. **Docs** : doc d'état, suppression du TODO et de ce plan.

## 9. Décisions de Hugo (2026-12-15)

- **Q1 — cumul** : le geste ponctuel s'ajoute à une règle `geste` du tarif du
  client, la règle d'abord.
- **Q2 — le centime** : montré à l'aperçu, aucune compensation écrite.
- **Q3 — au-delà de la limite** : refusé avec le maximum, sans dérogation.
- **Q4 — le remplaçant offert** : remplacement « au prix du remplacement »,
  puis geste « offert » sur le remplaçant, dans la même revue.
- **Offrir la marchandise laissée** : un remplacement « laissé au client »
  garde l'article d'origine sur le bon, facturé. L'offrir est un geste
  « offert » sur cette ligne, pour la quantité laissée : même mécanisme, rien
  de plus à bâtir. Au dialogue, la sous-ligne « laissé au client » propose
  « Offrir l'article laissé », qui pré-remplit ce geste.

## 9 bis. Pour plus tard

- **Un réglage « le geste peut passer sous la limite »** (souhaité par Hugo le
  2026-12-15). Aujourd'hui la limite refuse toujours (Q3). Le réglage, éteint
  par défaut et posé par la comptabilité, laisserait un geste descendre sous
  la limite, en le consignant (`pricing_gesture` dirait la limite franchie).
  Pas conçu ; à reprendre une fois le geste en service.
- **Le geste sur le remplaçant (Q4) n'est pas bâti** : le remplaçant vit sur
  le complément `substitution`, pas sur le bon d'origine ; un geste y est
  refusé (`gesture_not_on_note`). À concevoir : où vivent ses N articles.
- **Le refus du geste ne nomme pas la ligne** : un refus rend l'aperçu entier
  refusé ; les erreurs du prix ne portent pas le SKU.
- **La mention de facture** dit l'écart total puis les motifs (« Remise 56 % :
  Printemps -12 %, Geste commercial -50 % ») : le format v2 de la pièce est
  figé ; la part de chaque étage en tête demanderait un champ neuf.
- **Remise de panier et « prix par article »** : la remise en pourcentage du
  client s'applique aussi après un geste au prix par article (cumul, Q1).

## 10. Ce que `vitruve` a contredit (2026-12-15)

Quatre bloquants, vérifiés et intégrés : la facture effaçait la promotion
d'une ligne à geste (§ 5) ; le plancher est dans `resolvePrice`, le geste y
devient un paramètre et le refus se juge en exact (§ 2.1) ; un second arrondi
était proposé, retiré (§ 2.1) ; les CHECK de `kind` et `reason_code` existent
(§ 7). Sérieux intégrés : le palier chiffré (§ 2.3), le centime sans
compensation (§ 2.4), le prix déjà à zéro (§ 2.2), l'irréversibilité datée
(§ 7), `value` par mode (§ 2.1). Non vérifiés par lui, à ouvrir au lot 1 :
`resolvedReviewOf`, `supplementReplayOf`, le CHECK de `price_rules.stage`, le
registre des faits du journal.
