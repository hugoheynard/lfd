# Plan — le prix d'un article remplacé, et le geste en deux temps

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-30, v8 : la remise exacte de la v6, affichée sous la ligne du remplaçant). Aucune ligne n'est
> bâtie. Il touche l'argent (le prix facturé d'un complément) : il passe par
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

## 6. Ce que `vitruve` a contredit (2026-11-30)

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
