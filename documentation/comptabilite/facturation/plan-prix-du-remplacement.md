# Plan — le prix d'un article remplacé, et le geste en deux temps

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-30, v8 : la remise exacte de la v6, affichée sous la ligne du remplaçant ;
> **v9 : plusieurs articles en un geste, et un brouillon gardé en base**, § 6). R1–R3, R2b et la v9 (M1–M4) sont bâtis
> (2026-11-30 : `c1f2d7cc1`, `28b33e664`, `c491d172d`, `be1ee78be`, `5a0ec272c`) ; leur état est
> décrit dans `le-pointage-et-les-rattrapages.md`. **Reste : le verrou** (§ 2.3, § 5 Q2), qui attend Hugo. Il touche l'argent (le prix facturé d'un complément) : il passe par
> `vitruve` avant Hugo (CLAUDE.md, § 9 bis).
>
> Décisions de Hugo le 2026-11-30 : deux options de prix, **« au prix de
> l'article d'origine »** = le client ne paie **jamais plus** que l'article
> commandé, **au centime** : plus cher, le remplaçant est ramené exactement au
> prix commandé par une remise ; moins cher, le client paie moins (une remise
> ne sait que baisser, et c'est le choix retenu plutôt qu'un frais) ;
> **« au prix de l'article de remplacement »** = le prix réel du remplaçant,
> plus cher ou moins cher. Et le geste devient : « Proposer » → un récapitulatif
> avec l'écart d'argent → « Valider » dans ce récapitulatif.

## 1. En deux mots

Aujourd'hui, « Un article remplacé » corrige le bon remis (10 croissants en
moins) et ajoute le remplaçant par un complément (10 pains au chocolat). Le
serveur applique **toujours** un plafond : le client ne paie jamais plus
qu'avant. Si le remplaçant coûte moins, il paie moins.

Ce plan :

1. **Demande le prix** dans le dialogue, avec deux choix :

   | Choix                                | Remplaçant plus cher                                | Remplaçant moins cher           |
   | ------------------------------------ | --------------------------------------------------- | ------------------------------- |
   | Au prix de l'article d'origine       | ramené **exactement** au prix commandé (une remise) | prix réel, le client paie moins |
   | Au prix de l'article de remplacement | prix réel, le client paie plus (nouveau)            | prix réel, le client paie moins |

   **Au prix d'origine**, la facture dit ce qui a été livré (« 8 × Pain au
   chocolat ») et, si le remplaçant est plus cher, une remise ramène la base
   HT de chaque taux exactement à celle d'avant : la TVA et le total de la
   facture du mois sont **les mêmes, au centime**. Quand cette égalité ne peut
   pas tenir, le geste est **refusé** et propose l'autre choix (§ 2.3).

2. **Change le geste** : on saisit, on clique **« Proposer »**, un
   récapitulatif s'ouvre (ce que le bon perd, ce que le complément ajoute, ce
   que le client paie avant et après, l'option de prix choisie) et **« Valider
   la proposition »** l'envoie. Plus de bouton « Lire l'aperçu ».

```mermaid
flowchart LR
  A["Saisie : remplacé, remplaçant, quantités, prix, motif"] --> B["Proposer"]
  B --> C["Récapitulatif : avant / après, écart"]
  C -->|Valider la proposition| D["Proposition envoyée (validation à deux)"]
  C -->|Modifier| A
```

La validation à deux ne change pas : ce geste reste une **proposition** qu'une
autre personne valide.

## 2. Le prix — ce qui change au serveur

### 2.1 Ce qui existe (vérifié le 2026-11-30)

- `substitutionOutcomeOf` (`delivery-notes/domain/services/substitution-outcome.ts`)
  calcule la baisse TTC du bon (`dropCents`), refuse une baisse nulle et un
  autre taux de TVA, puis compose le complément avec un **plafond**
  `{ maxNetHtCents: ceilingNetHtOf(dropCents, replaced.vatRate), label }`.
- `cappedDiscountOf` (`orders/domain/services/basket-ceiling.ts`) pose, en
  dernière étape de `priceBasket`, une remise `kind = 'ceiling'` du
  dépassement. Elle ne fait que **baisser**.
- Le `seen` de la proposition porte `ceilingCents` ; `sameSubstitutionSeen`
  compare ce `seen` à l'exécution.

### 2.2 Le principe de la v4 — la vraie livraison, et la base HT inchangée

Hugo veut **le prix juste dans le cas identique** (2026-11-30). Deux voies ont
été écartées par `vitruve` :

- **la v2** visait une cible **TTC** par un ajustement : un centime d'écart
  restait possible (à 20 %, certains TTC n'ont pas de HT entier) ;
- **la v3** ne touchait à rien et ajoutait une mention : la facture aurait dit
  « 10 × Croissant » pour 8 pains au chocolat livrés. Le CGI (art. 242
  nonies A) veut la quantité et la désignation **des biens livrés** : une note
  ne les corrige pas, et le Factur-X porterait le SKU et la quantité du
  croissant.

**La v4** garde la vraie livraison (la correction retire les croissants, le
complément facture les pains au chocolat au prix de la chaîne) et vise
l'égalité **en HT, sur le taux**, là où elle est exacte :

- Les gestes d'argent ne valent que pour une **commande au compte**
  (`le-pointage-et-les-rattrapages.md`, l. 553). Elle est facturée par la
  facture du mois, qui calcule la TVA **une fois par taux, sur la base HT**
  (`factur-x.md`, l. 73-74 : BT-116 = Σ HT des lignes + frais − remises,
  BT-117 = base × taux, BR-S-09).
- Donc : si la **base HT du taux** est la même au centime, la TVA et le TTC de
  la facture le sont aussi. Plus de cible TTC, plus d'arrondi.

### 2.3 « Au prix d'origine » : exact au centime, ou refusé

**Ce qui fait l'égalité.** La facture du mois additionne des montants figés
bon par bon et calcule la TVA une fois par taux (`invoiceVatBreakdown`,
`packages/money/src/invoice-vat.ts:108-144` : base = Σ HT figés des lignes −
Σ parts de remise + Σ frais ; aucune remise en pourcentage recalculée à la
facture). Si, **pour chaque taux**, la base que la facture prendra est la même
avant et après le geste, la TVA et le TTC de la facture sont les mêmes, au
centime.

**La cible, par le code de la facture.** Pas lue dans les remises figées (un
bon à une remise ou à des parts incohérentes est redécoupé par la facture,
`invoice-basket-discount-split.ts:7-10, 74-110`) : la cible est
`splitInvoiceOrder(version d'avant) − splitInvoiceOrder(version d'après)` du
bon d'origine, réduite **par taux** (marchandises − remise de retrait − bon de
fidélité + port qui suit la marchandise). C'est le code même de la facture,
rejoué sur les deux `FrozenInvoiceOrder`.

**La remise.** Le complément est tarifé par la chaîne, puis découpé de la
même façon. Sur le taux du remplacé, si sa base dépasse la cible, **une
remise de document** du dépassement exact la ramène à la cible : la remise de
plafond d'aujourd'hui (`kind = 'ceiling'`, « Ramené au prix de l'article
remplacé »), dont **seul le calcul change** — en HT exact par le code de la
facture, au lieu de la cible TTC de `ceilingNetHtOf` qui laissait un centime.
Si la base est en dessous, rien : le client paie moins. **Aucun frais, aucune
migration** : la remise existe, la facture et le Factur-X la disent déjà.

**Refusé, avec le cas réel nommé**, quand l'égalité ne peut pas tenir :

| Refus                                                                 | Pourquoi                                                                                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| la base d'**un autre taux** bouge                                     | une remise fixe, le bon de fidélité ou le port se redistribuent : le complément ne compense pas un autre taux |
| le bon d'origine est **déjà facturé**                                 | l'égalité ne vaut que dans une même facture (comme les corrections d'aujourd'hui)                             |
| le complément tomberait dans **une autre facture** que le bon corrigé | même raison ; à établir : où le complément est daté (début de R2)                                             |
| la cible est **nulle ou négative**                                    | une remise à seuil perdue, un port au même taux : rien à facturer au remplaçant                               |
| une commande **sans société** (`exact_ht`)                            | le plafond y est déjà interdit (`basket-ceiling.ts:63-65`)                                                    |

Le refus propose l'autre choix : « au prix du remplacement ».

**Après le geste.** Un « Corriger le livré » ou un second remplacement sur un
bon qui porte un remplacement au prix d'origine désynchroniserait la cible.
Règle proposée : il est **refusé** tant que ce remplacement existe, et le
refus le dit (« ce bon porte un remplacement au prix commandé : il se défait
d'abord »).

### 2.3 bis La remise se voit sous la ligne du remplaçant (v8)

Hugo veut **voir la remise sous l'article** remplacé (2026-11-30). La v7 la
faisait naître dans le moteur de prix (un étage `substitution`) : `vitruve`
l'a écartée (§ 6) — une seconde entrée de prix, une cible déduite deux fois
avec une remise en pourcentage, un arrondi que la remise globale ne pouvait
pas rattraper, un plancher qui faisait taire toute la remise.

**La v8 ne change pas le calcul, seulement ce qu'on lit.** Le complément d'un
remplacement ne contient **que** le remplaçant. Sa remise de plafond (§ 2.3,
exacte, calculée par le code de la facture) le concerne donc tout entier : on
l'**affiche sous sa ligne**.

- **Le bon du complément** : sous « 8 × Pain au chocolat », « Remplacement de
  10 × Croissant (CMD-…) — ramené au prix commandé : −0,80 € HT ».
- **La facture du mois (PDF)** : la même ligne, sous l'article. Pour que la
  remise reste attachée à **ses** pains au chocolat, la ligne d'un complément
  de remplacement ne se regroupe pas avec les autres (sa clé de regroupement
  porte le remplacement, comme elle porte déjà une promotion :
  `priceDiscountKey`).
- **Le Factur-X** : la remise reste une **remise de document** (BG-20), avec
  son motif « Remplacement de 10 × Croissant, ramené au prix commandé » ; une
  note de ligne (BT-127) sur le pain au chocolat le cite. Aucun montant ne
  change de place : BT-131 reste le montant de ligne au prix de la chaîne,
  la base du taux reste exacte.
- **Une promotion du remplaçant** reste lue comme aujourd'hui, sous la ligne,
  et la remise de remplacement s'affiche juste en dessous : deux lignes, deux
  raisons, pas un pourcentage mêlé.

**Ce que ça coûte** : aucun étage de prix, aucun type de règle, aucune
migration. Le lecteur du remplacement pour un complément (ce qui existe :
`OrderSubstitutionsReader`, `substitution-mentions.ts`), sa ligne sous
l'article dans le PDF du bon et dans le PDF de la facture, la clé de
regroupement de la facture, le motif et la note du Factur-X.

### 2.4 Ce que l'écran compare

Le récapitulatif ne montre pas les TTC des bons (`terms.totalCents`, calculés
par `ventilateVat` sur la fraction exacte, une autre règle que la facture :
±1 centime possible). Au prix d'origine, il dit **la base HT par taux, avant
et après, telle que la facture la prendra**, et « Le client paie la même
chose ». Le contrôle « rien ne baisse » (`no_drop`) se fait sur la même base.

**Le coût** : pas de migration. Le calcul de la remise de plafond (par
`splitInvoiceOrder`, plus `ceilingNetHtOf`), les refus, le verrou, le choix
du prix dans le contrat et les deux schémas, le récapitulatif.

### 2.5 « Au prix du remplacement » : le mécanisme d'aujourd'hui, sans plafond

- La correction et le complément restent **tels quels**, sans ajustement.
- La promesse « le client ne paie jamais plus qu'avant » (`substitution-outcome.ts:35`,
  le contrat `totalAfterCents ≤ totalBeforeCents`, la doc d'état, la spec du
  dialogue) devient « … sauf au prix du remplacement », dans le même lot.

### 2.6 Les deux schémas, le `seen`, le journal, l'idempotence

- **Deux schémas** (v2) : une saisie stricte (`pricing` requis), une relecture
  qui admet l'absence de `pricing` et la lit `legacy_ceiling` — le plafond
  d'aujourd'hui, jamais offert à l'écran.
- **Le `seen`** garde `ceilingCents ≥ 0` et gagne `pricing` — rien de
  nouveau en montant.
- **Le fait** `order.supplement_recorded` garde sa forme et gagne `pricing`,
  facultatif à la lecture.
- **L'idempotence** : une proposition d'avant se rejoue avec son payload relu,
  donc son sujet ; un test le prouve en R1.

## 3. Le geste — ce qui change à l'écran

`apps/lfd-backoffice-frontend/src/app/comptabilite/rattrapages/substitution-dialog/`

1. **La saisie** : l'article remplacé et sa quantité, le remplaçant (recherche
   dans le catalogue) et sa quantité, **le prix** (`fold-radio-group` ou
   l'équivalent fold : « Au prix de l'article d'origine » / « Au prix de
   l'article de remplacement », sans défaut), le motif.
2. **« Proposer »** : actif dès que la saisie est complète. Il lit l'aperçu et
   **ouvre le récapitulatif** dans le même panneau (une seconde étape, pas un
   second panneau) ; un refus du serveur s'y affiche tel quel, avec
   « Modifier ».
3. **Le récapitulatif** : « Le bon perd… », « Le complément ajoute… »,
   l'ajustement nommé selon le choix, et **« Le client paie X → Y TTC (écart
   +Z / −Z) »** en gros. Boutons : **« Modifier »** (retour à la saisie, rien
   perdu) et **« Valider la proposition »** (envoie le `seen` affiché).
4. « Lire l'aperçu » disparaît, avec la lecture automatique ajoutée le
   2026-11-30 (`4c8a4adf7`).

Les dialogues voisins (« Corriger le livré », « Un article en plus ») ont le
même « Lire l'aperçu » : **hors de ce plan**, mais le même récapitulatif leur
irait. À proposer à Hugo séparément.

## 4. Lots

| Lot | Contenu                                                                                                                                                                                                                                                  | Touche        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| R1  | `pricing`, les deux schémas (saisie, relecture), le `seen` et le fait ; test d'une proposition d'avant validée                                                                                                                                           | API, contrats |
| R2  | Établir où le complément est daté et que les commandes au compte sont `line_ht` ; la remise de plafond calculée par `splitInvoiceOrder`, exacte en HT par taux ; les refus ; le verrou ; « au prix du remplacement » sans plafond ; la promesse réécrite | API           |
| R2b | La remise affichée sous la ligne du remplaçant : bon du complément, facture du mois (et sa clé de regroupement), motif et note du Factur-X (§ 2.3 bis)                                                                                                   | API           |
| R3  | Le dialogue : le choix du prix, « Proposer » → récapitulatif → « Valider »                                                                                                                                                                               | back-office   |
| R4  | La doc d'état (`le-pointage-et-les-rattrapages.md`, « Un article remplacé ») ; ce plan retiré                                                                                                                                                            | doc           |

Chaque lot a ses tests aux trois niveaux là où il touche l'API : domaine (les
deux options, plus cher / moins cher / égal, quantités différentes), handler,
e2e (une proposition « au prix d'origine » validée puis facturée par la
facture du mois : remplaçant plus cher, quantités différentes, avec une remise
de panier — base HT de chaque taux, TVA et TTC de la facture **égaux au
centime** à ceux d'avant ; remplaçant moins cher — le client paie le prix
réel, plus bas).

## 5. Questions ouvertes

1. **Les refus** du § 2.3 : refuser « au prix d'origine » quand un autre taux
   bouge (une commande viennoiserie + boisson avec une remise fixe), plutôt
   que d'accepter un centime d'écart ?
2. **Le verrou** : un bon qui porte un remplacement au prix d'origine refuse
   ensuite « Corriger le livré » et un second remplacement, tant qu'on ne l'a
   pas défait ?
3. **Le libellé** de la remise : garder « Ramené au prix de l'article
   remplacé », ou « Remplacement facturé au prix commandé (10 × Croissant,
   CMD-…) » ?
4. **Les autres « Lire l'aperçu »** : le même récapitulatif, dans un chantier
   à part ?

## 6. v9 — plusieurs articles en un geste, et un brouillon

Demandé par Hugo le 2026-11-30 : « en une fois sur le même popover, et
l'enregistrer en brouillon dans la db ».

### 6.1 En simple

- La fenêtre « Un article remplacé » devient **une liste de lignes** : chaque
  ligne = un article retiré (et sa quantité) → un remplaçant (et sa
  quantité). On ajoute, on retire des lignes.
- **Le brouillon** s'enregistre au fil de la saisie, en base : on ferme la
  fenêtre, on la rouvre (ou un collègue l'ouvre sur un autre poste), tout est
  là.
- « Proposer » → **un** récapitulatif pour toutes les lignes → « Valider la
  proposition » → **une** proposition, validée **une** fois, qui écrit **une**
  correction du bon et **un** complément de plusieurs lignes.
- Le prix juste au centime « au prix d'origine » tient **sur l'ensemble** :
  la base HT de chaque taux de la facture du mois reste la même.

```mermaid
flowchart LR
  S["Saisie : N lignes, prix, motif"] -->|au fil de l'eau| B[("Brouillon (base)")]
  B --> S
  S --> P["Proposer"]
  P --> R["Récapitulatif : le bon perd / le complément ajoute / avant → après"]
  R -->|Valider la proposition| V["Une proposition, validation à deux"]
  V --> W["Une correction + un complément de N lignes"]
  R -->|Modifier| S
```

### 6.2 Le calcul — rien de neuf, généralisé (vérifié le 2026-11-30)

- **Le livré** : `substitutionDepartingOf`
  (`delivery-notes/domain/services/substitution-outcome.ts`) retire **un**
  article du bon remis. Il prend désormais une liste : chaque article remplacé
  est retiré de sa quantité ; un même article cité deux fois, ou une somme
  qui dépasse le bon, est refusé (`replaced_not_on_note`, avec la ligne).
- **Le complément** : son panier (`SupplementDraftInput`,
  `draft.pricing.context.lines`) a déjà plusieurs lignes ; la passation d'un
  complément d'« Un article en plus » en porte déjà plusieurs. Rien à
  changer dans le moteur de prix.
- **La cible « au prix d'origine »** : `substitutionTargetOf`
  (`substitution-invoice-target.ts`) calcule déjà la baisse de base **de
  chaque taux** entre le bon avant et après, et refuse si un autre taux que
  celui du remplacé bouge. Avec plusieurs lignes, la cible est la baisse du
  taux commun ; le refus `other_rate_moves` vaut pour tout le reste.
- **Une seule remise de plafond** : `BasketCeiling`
  (`orders/domain/services/basket-pricing-context.ts:139`) est **une** base
  HT, sur **un** taux. D'où la règle : **au prix d'origine, toutes les lignes
  ont le même taux** (le cas réel : des viennoiseries entre elles). Des
  lignes à deux taux sont refusées en nommant le cas (« au prix d'origine,
  un remplacement ne mêle pas deux taux de TVA : faites un geste par taux,
  ou choisissez le prix du remplacement »). Un plafond par taux serait un
  changement du moteur de prix : hors de ce plan.
- **Le prix est choisi pour le geste entier**, pas ligne à ligne : la remise
  de plafond porte sur la somme du complément, et une ligne « au prix du
  remplacement » à côté d'une ligne « au prix d'origine » n'aurait pas de
  plafond séparé. Un geste par choix de prix.
- **Chaque remplaçant reste au taux de son remplacé** (`vat_rate_differs`),
  et n'est aucun des articles remplacés (`same_article`, élargi à la liste).
- **L'affichage sous la ligne** (R2b, § 2.3 bis) : la remise de plafond
  couvre désormais plusieurs lignes ; elle s'affiche **sous le complément**
  (« Remplacement de 10 × Croissant, 4 × Pain aux raisins (CMD-…) — ramené au
  prix commandé : −1,20 € HT »), pas ventilée ligne à ligne : la ventiler
  inventerait une répartition que la facture ne fait pas.

### 6.3 Ce qui se range — les écritures

- **La proposition** : `accounting_adjustment_proposal.payload` est un
  `jsonb` lu par le schéma du geste. Le payload devient `{ lines: [{
replaced, replacement }], pricing }` ; **la relecture** admet l'ancienne
  forme (un `replaced` et un `replacement` à la racine) et la lit comme une
  liste d'une ligne — la même figure que `legacy_ceiling` (§ 2.6). Le `seen`
  ne change pas de forme : il porte déjà les totaux du bon et du complément
  et la remise.
- **L'intention** : le sujet scellé est calculé sur le payload **lu**
  (`intentSubject`) ; une proposition d'avant se rejoue avec la forme d'une
  ligne, donc son sujet d'avant. Un test le prouve.
- **Le lien du complément** : `order_supplement` porte **un** article
  remplacé (`replaced_sku`, `replaced_quantity`, `replaced_sale_unit`,
  nullables). Une table enfant **`order_supplement_replaced`** (`order_id`
  du complément, `rank`, `sku`, `quantity`, `sale_unit`, clé primaire
  `(order_id, rank)`, clé étrangère vers `order_supplement`) les porte tous.
  Migration **additive** ; les trois colonnes restent (une colonne morte
  reste en base, CLAUDE.md § 0) et sont **encore écrites** pour la première
  ligne tant qu'un lecteur les lit, puis lues seulement par la relecture des
  liens d'avant. `OrderSubstitutionsReader`
  (`orders/supplement/infrastructure/prisma-order-substitutions.reader.ts`)
  lit la table enfant, et retombe sur les colonnes pour un lien sans ligne.
- **La correction du bon** : une seule, déjà une liste (`departing`) ; rien
  à changer.
- **Le fait** `order.supplement_recorded` : il porte le remplacé ; il gagne
  une liste `replaced`, l'ancien champ restant lu (une ligne).
- **Les mentions** (`substitution-mentions.ts`, bon d'origine « remplacé
  par », bon du complément « en remplacement de ») : une ligne par
  article remplacé.

### 6.4 Le brouillon

**Ce qu'il est.** La saisie en cours d'un remplacement, rangée au serveur.
Pas une proposition : il **ne bloque rien** (ni un autre rattrapage, ni la
clôture), il n'est pas lu par la facture, il ne sonne pas la cloche.

**Où il vit.** Une table **`accounting_adjustment_draft`** (schéma
`public`, bloc de la comptabilité — celui qui écrit les propositions) :

| Colonne                             | Ce qu'elle dit                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `id`                                | ULID                                                                          |
| `order_id`                          | la commande, opaque (pas de clé étrangère, comme la proposition)              |
| `gesture`                           | `substitution` (CHECK) — la même table servira aux autres gestes s'il le faut |
| `payload`                           | `jsonb` : les lignes, le prix, le motif ; lu par un schéma **souple** (§ 6.5) |
| `note_content_version`              | la version du bon remis sur laquelle la saisie a été commencée                |
| `revision`                          | entier, monte à chaque enregistrement (concurrence optimiste)                 |
| `updated_by_staff_id`, `updated_at` | qui a touché en dernier, quand                                                |
| `status`                            | `open`, `proposed`, `abandoned` (CHECK) — jamais effacé (CLAUDE.md § 3)       |
| `proposal_id`                       | la proposition née de lui, en `proposed` (CHECK)                              |

**Un brouillon ouvert par commande et par geste** (index unique partiel sur
`(order_id, gesture) WHERE status = 'open'`) : partagé par l'équipe, pas un
par personne — deux brouillons concurrents sur un même bon finiraient en deux
propositions dont la seconde serait refusée.

**Les gestes** (routes sous `admin/accounting/adjustments/orders/:orderId/substitution/draft`) :

- `GET` : le brouillon ouvert, ou rien. Si le bon a changé depuis
  (`content_version` ≠ celle du brouillon), la réponse le dit
  (`noteChanged: true`) et l'écran l'affiche en haut : « Le bon a changé
  depuis ce brouillon (autre rattrapage validé) : vérifiez les lignes ».
- `PUT` : remplace le payload, avec la `revision` lue. Une révision qui n'est
  plus la dernière est refusée (« un collègue a modifié ce brouillon : il est
  rechargé »), jamais écrasée en silence. Un remplacement entier, donc
  idempotent par nature : `@Idempotent` avec cette raison (`lint:write-idempotence`).
  L'écran enregistre **après une pause de saisie** (≈ 1 s), pas à chaque
  touche.
- **« Abandonner le brouillon »** : passe en `abandoned`.
- **« Proposer »** : la proposition (route d'aujourd'hui, `@IntentKey`) passe
  le brouillon en `proposed` **dans la même transaction**. Le brouillon ne
  calcule rien : l'aperçu est refait au serveur, sur le bon d'aujourd'hui,
  comme maintenant.

**Pourquoi ne pas recalculer en silence** un brouillon dont le bon a changé :
les quantités saisies (« 10 croissants retirés ») ont été pensées contre un
bon qui n'existe plus. Le serveur ne sait pas si la personne aurait saisi
la même chose ; il le lui dit.

**Le droit** : lire et écrire un brouillon = `b2b_accounting_adjustments:write`
(celui de proposer) ; lire seul ne sert à rien. Aucune donnée personnelle
(`lint:rgpd-staff` : `updated_by_staff_id` est un identifiant, la porte dira
s'il faut l'inscrire).

**La purge** : un brouillon ouvert dont la commande est facturée ne sert plus.
Le `GET` le lit `abandoned` (la proposition serait refusée de toute façon).
Pas de tâche planifiée.

### 6.5 Le schéma du brouillon est souple

Un brouillon est **incomplet** par définition (une ligne sans remplaçant, pas
encore de prix, pas de motif). Son schéma admet chaque champ absent, mais
**pas** une valeur mal formée (une quantité négative, un SKU vide) : il
range la saisie, il ne la juge pas. Le jugement reste celui de l'aperçu.

### 6.6 L'écran

- Une liste de lignes (`fold` : une ligne = recherche du remplacé dans le
  bon, quantité, recherche du remplaçant dans le catalogue, quantité,
  « Retirer la ligne ») et « Ajouter un article remplacé ».
- Le choix du prix et le motif, **une fois** pour le geste.
- En haut : « Brouillon enregistré à 14:32 » (ou « Enregistrement… »), et
  l'avertissement du bon changé.
- Le récapitulatif : « Le bon perd » (N lignes), « Le complément ajoute »
  (N lignes), la remise de plafond sous le complément, « Le client paie X →
  Y ». Un refus nomme **la ligne** en cause quand il en vise une (`replaced_not_on_note`,
  `same_article`, `vat_rate_differs`) : le refus porte déjà le nom de
  l'article.
- **Le total se simule en direct** (Hugo, 2026-11-30) : dès que les lignes
  sont complètes, chaque changement (une quantité, un remplaçant, le choix du
  prix) relit l'aperçu après une courte pause, et la fenêtre montre sous la
  saisie « Le client paie X → Y TTC (écart ±Z) », la remise de plafond, ou
  le refus tel quel. C'est l'aperçu d'aujourd'hui, sans écriture.
- **Un seul écran** (Hugo, 2026-11-30) : le récapitulatif disparaît, la
  simulation le remplace. « Proposer » envoie le `seen` de la simulation
  affichée ; il est grisé tant qu'elle se recalcule, qu'elle est refusée, ou
  que la saisie a changé depuis sa lecture. Le serveur refait l'aperçu et
  refuse un `seen` qui n'est plus vrai, comme aujourd'hui. Ce point remplace
  le « Proposer → récapitulatif → Valider » du § 3 et du schéma du § 6.1.
- **« Remplacement complet »**, une case par ligne (Hugo, 2026-11-30) :
  cochée, la quantité remplacée prend tout ce que le bon porte de l'article,
  et la quantité du remplaçant la même valeur (même unité : sinon, seule la
  quantité remplacée est remplie). Les quantités restent modifiables ; en
  changer une décoche la case.
- La liste des rattrapages montre un petit « Brouillon » sur la commande qui
  en a un ouvert (lu par la même requête que les propositions en attente).

### 6.7 Lots

| Lot | Contenu                                                                                                                                                                                                                     | Touche        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| M1  | Le geste à N lignes : le payload (saisie stricte, relecture des deux formes), `substitutionDepartingOf` en liste, un seul taux au prix d'origine, refus élargis ; tests domaine et handler, rejeu d'une proposition d'avant | API, contrats |
| M2  | `order_supplement_replaced` (migration additive), l'écriture et la relecture des liens, le fait, les mentions du bon et du complément ; e2e : 2 lignes au prix d'origine, facture du mois égale au centime                  | API           |
| M3  | Le brouillon : table, agrégat (`open` → `proposed` / `abandoned`, révision), `GET` / `PUT` / abandon, passage en `proposed` avec la proposition ; e2e (concurrence, bon changé)                                             | API           |
| M4  | La fenêtre à N lignes, l'enregistrement après pause, le bon changé, le badge « Brouillon »                                                                                                                                  | back-office   |
| M5  | La doc d'état (partie 7 de `le-pointage-et-les-rattrapages.md`)                                                                                                                                                             | doc           |

M1 avant M2 (la forme du payload d'abord) ; M3 est indépendant de M1–M2
jusqu'au passage en `proposed`.

### 6.8 Questions pour Hugo

1. **Un seul prix pour tout le geste** (§ 6.2) : d'accord, ou faut-il pouvoir
   mêler « au prix d'origine » et « au prix du remplacement » dans la même
   proposition (ce qui demanderait un plafond par ligne, donc le moteur de
   prix) ?
2. **Un seul taux au prix d'origine** : refuser des lignes à deux taux (un
   geste par taux) plutôt que d'ouvrir un plafond par taux ?
3. **Le brouillon partagé** par l'équipe (un par commande), plutôt qu'un par
   personne ? Conséquence : à deux postes sur la même commande, le second
   enregistrement est refusé et recharge le brouillon.

### 6.9 Ce que `vitruve` a contredit (v9, 2026-11-30) — et ce qui est retenu

Le calcul au centime tient (cible unique au taux commun, somme HT du
complément comparée à la cible). Les objections, et leur correction, qui
**remplacent** ce que §§ 6.2–6.6 disent sur le même point :

**Bloquants**

1. **Le rejeu d'une proposition d'avant.** Le sujet scellé de l'exécution
   est tiré de `request.articles` (`substitution-desking.ts`,
   `subjectContentOf`). Relue « en liste d'une ligne », une proposition
   d'avant changerait d'empreinte, et une validation reprise après le
   déploiement serait refusée comme une autre demande.
   **Retenu** : une figure `legacyArticlesOf`, sur le modèle de
   `legacySeenOf`, qui empreinte une proposition à une ligne de l'ancienne
   forme avec `{replaced, replacement}` à la racine. Un e2e scelle avec
   l'ancienne forme puis rejoue après la bascule.
2. **Le CHECK de `order_supplement`** (migration `20261129180100`) exige
   `replaced_*` non nuls pour une substitution. **Retenu** : la première
   ligne s'y écrit **pour toujours**, et c'est écrit dans le JSDoc. Pas de
   CHECK relâché, pas de déclencheur différé.

**Sérieux**

3. **Les paires.** `order_supplement_replaced` porte aussi le remplaçant de
   chaque ligne (`replacement_sku`, `replacement_quantity`,
   `replacement_sale_unit`). Les mentions « remplacé par » et « en
   remplacement de » se composent paire par paire, jamais « tous les
   remplaçants ».
4. **La table enfant** :
   - elle est immuable, par un déclencheur BEFORE UPDATE/DELETE comme
     `order_supplement_written_once` ;
   - ses lignes se suppriment **avant** le lien dans les deux purges de
     `dev/` (`commerce.purge.ts`, `order-restricted-children.seed.ts`) ;
   - `ON DELETE RESTRICT` ;
   - `schema-drift` vérifié.
5. **Le `PUT` du brouillon** :
   - un PUT dont le payload est égal à la révision courante est accepté
     sans écrire, et rend la `revision` ;
   - seul un payload **différent** sur une révision dépassée est refusé, et
     le refus le dit : « un collègue a modifié ce brouillon ».
6. **Le brouillon vivant** est **une seule lecture nommée** : `open` **et**
   commande non facturée. Elle sert au `GET` et au badge de la liste. Aucune
   écriture dans une lecture, aucune purge.
7. **Le lien avec la proposition** :
   - la route de proposition reçoit `draftId` et `revision` (facultatifs :
     sans brouillon, rien ne change) ;
   - une révision dépassée est refusée ;
   - le brouillon passe `proposed` dans la transaction ;
   - **une proposition refusée ou retirée rouvre son brouillon** (`open`),
     dans la transaction du refus : la saisie n'est pas perdue.
8. **Le contrat servi** : `SubstitutionActView` et `actViewOf` gagnent
   `lines`. L'ancien `replaced` / `replacement` reste servi pour la première
   ligne tant que le back-office le lit, puis il est retiré au même
   déploiement que M4 (pré-release).
9. **Un même remplaçant sur deux lignes** est **refusé**, avec le message
   « … est déjà le remplaçant d'une autre ligne : additionnez les
   quantités ». Le `seen` indexe les prix par SKU.

**Mineurs, retenus**

- Le refus « deux taux » se juge **en tête** de `ceilingOf`, avant
  `substitutionTargetOf`.
- `ensureReplacementFits` apparie **ligne à ligne** : chaque remplaçant au
  taux de **son** remplacé. Aucun remplaçant ne doit figurer parmi les
  remplacés.
- `updated_by_staff_id` entre au registre RGPD dans M3.
- `note_content_version` est celle du bon remis de rang 1, le seul que le
  juge admet (un reliquat est refusé).

**Non vérifié, premier geste de M1** :

- la cotation du complément à N lignes (`supplements.quote`,
  `prepareLocked`) ;
- les lecteurs du fait `order.supplement_recorded` ;
- la forme d'`@Idempotent` sur un PUT ;
- R2b à N lignes (`priceDiscountKey`).

## 7. Ce que `vitruve` a contredit (2026-11-30)

**v1** (cinq bloquants) : le prix unitaire forcé (paliers et remises
rejoués, unités mélangées, seconde entrée de prix), l'égalité TTC au
centime impossible, la relecture des propositions en attente cassée par un
`pricing` obligatoire dans un schéma strict.

**v3** (cinq bloquants) : une facture qui désigne un bien non livré (CGI
242 nonies A) ; une mention qui n'a nulle part où vivre (elle ne s'affiche
que sous « Non livré », dépend d'un complément, et la facture n'en a pas) ;
le regroupement des lignes de facture par SKU qui l'aurait collée à d'autres
croissants ; un fait sans complément que `order_supplement` refuse ; une
version du bon sans changement de ligne que la base ne prévoit pas.

**v4** (trois bloquants) : la correction déplace aussi la base **des autres
taux** (remise fixe, bon de fidélité, port réparti au prorata) ; la cible ne
se lit pas dans les remises figées, la facture les redécoupe ; une remise
négative casse la facture — la majoration est un **frais**. Et : le
récapitulatif comparait des TTC de bon, pas de facture ; même facture
exigée ; cible nulle ; verrou après le geste.

**v5** : l'égalité est exacte **par taux, au centime**, par le code de la
facture, ou le geste est **refusé** en nommant le cas (§ 2.3).

**v6** (Hugo, 2026-11-30) : une remise seule. Plus cher, ramené exactement au
prix commandé ; moins cher, le client paie moins. Le frais de la v5 et sa
migration disparaissent. **Reste non
vérifié** : où le complément est daté, et que toute commande au compte est
`line_ht` (premier geste de R2).

**v7** (trois bloquants) : un étage de prix `substitution` pour voir la remise
sous la ligne. La cible, déjà nette des remises, était déduite une seconde fois
par les remises de panier rejouées sur le complément ; le prix arrondi par
défaut laissait la remise globale sans rien à rattraper (et un centime
irrattrapable au-delà de 500 pièces) ; le plancher passait après l'étage et
faisait taire toute remise de ligne. Et : `PriceStage` est le type des
**règles** (saisie, journal, écran de tarification), une seconde entrée dans
la fonction qui facture, le poids (prix au kilo), un pourcentage mêlé.

**v8** : rien ne change au calcul de la v6 ; sa remise, qui porte sur un
complément d'une seule ligne, s'**affiche** sous cette ligne (§ 2.3 bis).
