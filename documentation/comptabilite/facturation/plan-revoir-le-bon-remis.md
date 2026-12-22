# Plan — revoir le bon remis en un seul panneau, et la validation à deux en réglage

> **État (vérifié le 2026-12-18)** : bâti et commité (`05f7a75c3`, migration `20261214180000_revoir_le_bon_remis`).
>
> 📝 Écrit le 2026-12-14. **Toutes les décisions sont
> prises** (§ 5) ; le rejeu du § 2.7 est démontré impossible, le verrou le
> remplace. Demandé par Hugo le
> 2026-12-14. État de départ : [`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md)
> (les gestes, la validation à deux, le pointage qui retient la facture),
> vérifié dans le code le 2026-12-14.

## Partie 1 — l'explication simple

### Ce qui gêne aujourd'hui

Un bon remis faux se corrige par **trois fenêtres** : « Corriger le livré »,
« Un article remplacé », « Des articles en plus ». Chacune a son brouillon,
son motif, son aperçu, et son bouton « Proposer ». Un bon qui a les trois
écarts demande trois saisies, trois motifs, et personne ne voit jamais le
montant final d'un coup. Puis chaque geste attend qu'une **autre** personne le
valide — alors que le pointage, qui retient la facture, fait déjà relire le bon
avant qu'il soit facturé.

### Ce qu'on veut

1. **Un seul panneau, « Revoir le bon remis »** : le bon tel qu'il est parti,
   une ligne par article, et sur chaque ligne les gestes qui la concernent.
2. **La validation à deux devient un réglage**, éteint par défaut : éteint, le
   panneau **applique** la correction ; allumé, il **propose**, comme
   aujourd'hui.

### Le panneau

```
Revoir le bon remis                                   BL-2026-1184 · Café Lumière

Motif commun  [Manque non déclaré au départ ▾]  Précision [Fournée ratée      ]

Article                 Commandé   Livré      Écart
Croissant au beurre        40      [−] 40 [+]   —
Pain au chocolat           30      [−] 26 [+]  −4     motif : commun     Motif propre · Remplacer
Pain aux noix               6           0      −6     motif : propre     Annuler
  └ Remplacé par  [Pain aux céréales ▾]  [6]   motif [Article remplacé ▾]
    L'article d'origine  (•) repris  ( ) laissé au client
Baguette tradition         20      [−] 20 [+]   —                        Geste
  └ Geste commercial  [3] articles  (•) offerts ( ) −[ ]%  ( ) −[  ] € l'un
                      motif [Qualité ▾]                        −3,60 €

Articles en plus
  [Chausson aux pommes ▾]  [3]                         motif : commun
  [+ Un article en plus]

Facturable  412,80 € → 398,40 €       1 livré corrigé · 1 remplacement · 1 en plus
                                       Prix des remplaçants (Au prix d'origine ▾)
                                [Garder en brouillon]  [Appliquer la correction]
```

- **Ajuster le livré** : un − / + par ligne, jamais au-delà du commandé.
- **Remplacer** : sur la ligne qui a manqué. La sous-ligne se déplie
  **dessous**, en retrait : le remplaçant, sa quantité. La ligne remplacée perd
  la quantité remplacée. « Annuler » replie la sous-ligne et rend la ligne.
- **Repris ou laissé** : chaque remplacement dit ce qu'est devenu l'article
  d'origine (§ « Le remplacement : repris ou laissé »).
- **Geste** : sur une ligne livrée, un geste commercial pour un nombre
  d'articles (§ « Le geste commercial sur une ligne »).
- **Un article en plus** : une section à part en bas, puisqu'il n'a pas de
  ligne d'origine.
- **Le motif** : un motif commun en tête, repris par toute altération ;
  chacune peut prendre un **motif propre**. La ligne altérée dit lequel elle
  porte. Une ligne intacte ne dit rien.
- **Un seul aperçu**, pour tout : le facturable avant et après, calculé par le
  code de la facture, et le détail par ligne comme aujourd'hui.
- **Le prix des remplaçants** se choisit une fois pour le geste, comme
  aujourd'hui (au prix d'origine, ou au prix du remplaçant), obligatoire dès
  qu'il y a un remplacement.
- **Le bouton** dit ce qui va se passer : « Appliquer la correction » ou
  « Proposer », selon le réglage.

### Le remplacement : repris ou laissé

Aujourd'hui un remplacement suppose l'article d'origine **reparti** : le bon
le perd, le remplaçant entre par un complément. Ce n'est pas toujours vrai —
un article abîmé peut rester chez le client, et un autre lui être donné.

| L'article d'origine  | Le bon remis                                | Le prix                                                                                                          |
| -------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **repris**           | perd l'article, le remplaçant s'ajoute      | les deux choix d'aujourd'hui : au prix d'origine, ou au prix du remplaçant                                       |
| **laissé au client** | **garde** l'article, le remplaçant s'ajoute | le remplaçant **offert**, ou **facturé**, ou l'article d'origine **remisé** par un geste commercial (ci-dessous) |

« Repris » est le défaut : c'est le geste d'aujourd'hui. « Laissé » n'est pas
un article en plus avec un motif : la facture et la trace savent que c'est un
remplacement, et pourquoi le client a deux articles pour un.

### Le geste commercial sur une ligne

> ⏸️ **Sorti de ce chantier** (décidé par Hugo le 2026-12-14) : il demande une
> conception du moteur de prix à lui seul —
> [`le-geste-commercial.md`](le-geste-commercial.md). Ce qui suit reste la
> demande, pas une conception arrêtée. Le remplaçant **offert** attend avec lui.

**Corriger le livré**, c'est dire « il n'est pas parti » : la quantité baisse.
**Un geste commercial**, c'est dire « il est parti, on ne le facture pas, ou
moins » : la quantité reste, et une remise s'attache à la ligne.

- **La saisie** : le nombre d'articles concernés (au plus le livré de la
  ligne), la forme — **offerts**, **un pourcentage**, ou **un montant par
  article** —, et un **motif obligatoire** (qualité, retard, erreur de notre
  part, fidélité, autre avec précision).
- **Sur le bon et la facture** : la ligne dit le geste et ses N articles
  (« Geste commercial : 3 × Baguette tradition offertes »), au taux de TVA de
  sa ligne ; un panneau peut donc porter des gestes à deux taux. C'est un prix
  de ligne réduit, borné par le plancher (ci-dessous).
- **Jamais plus que la ligne** : la remise ne dépasse pas ce que la ligne
  facture après les remises qui la touchent déjà.
- **Ce qui existe à côté, et qui n'est pas ça** (ouvert le 2026-12-14) :
  - la **commande offerte**
    ([`la-commande-offerte.md`](../../commandes/passation/la-commande-offerte.md))
    est un ajustement tout ou rien, pas une remise : les colonnes `offered_*`
    de `orders`, un total forcé à zéro par CHECK, et pas de facture ;
  - l'**étage `geste` du moteur de prix** (`PRICE_STAGES`,
    `pricing/domain/price-rule.ts`) : une règle de prix posée **avant** la
    commande, tracée sur la ligne, et bornée par le plancher ;
  - `order_discounts` : une remise de **document**, `kind` fermé à
    `promotion` et `ceiling`, sans colonne de ligne.

  **Aucune remise de ligne posée après la remise n'existe** : le geste
  réutilise l'étage `geste` (ci-dessous).

- **Le geste commercial suit le réglage**, comme les autres gestes du
  panneau (décidé par Hugo le 2026-12-14).

⚠️ **Le mur de la comptabilité.** Le plancher dur des limites de prix est
« un mur qu'on ne franchit jamais » (`pricing/domain/floor-policy.ts`). Il ne
vit que dans la résolution du prix. Un geste **offert** passe forcément
dessous. Deux voies ; **Hugo a choisi la voie A le 2026-12-14 : le mur
tient.**

| Voie                                                    | Ce qu'elle est                                          | Le mur                                                                                             | Ce qu'elle coûte                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **A. L'étage `geste` du prix**, rejoué sur la ligne     | le prix de l'article baisse, tracé dans `priceTrace`    | **respecté** : « offert » est impossible pour un article sous limite, la remise est rabotée au mur | le prix de la ligne change après la remise : nouvelle version du bon, prix rejoué par `LoadedPricer`                     |
| **B. Une remise de ligne neuve**, posée après la remise | une ligne de remise sous l'article, au taux de sa ligne | **franchi** : rien en aval ne relit le plancher                                                    | un modèle neuf (table ou colonne), lu par `simulateInvoiceDossier` par taux ; un `kind` neuf est une valeur irréversible |

La voie B aurait franchi délibérément le mur que la comptabilité a posé. La
voie A réutilise le mot et le mécanisme qui existent : le geste commercial
est l'étage `geste` du prix, rejoué sur la ligne après la remise, et un
article sous limite ne s'offre pas — le geste est raboté au mur, et l'aperçu
le dit (« Raboté à la limite de prix : 0,95 € l'article au lieu de 0 € »).

### La validation à deux, en réglage

```mermaid
flowchart TD
  P["Revoir le bon remis"] --> R{"Validation à quatre yeux ?"}
  R -->|éteinte| A["Appliquée tout de suite, par son auteur"]
  R -->|allumée| W["Proposée, attend une autre personne"]
  W --> A
  A --> F["Le bon change, son pointage tombe"]
  F --> PT["Le bon redevient « à pointer »"]
  PT --> FA["La facture le reprend une fois pointé"]
```

**Pourquoi éteinte par défaut tient** : un bon corrigé perd son pointage
(`PointageFall`), et quand « Le pointage retient la facture » est allumé, la
facture ne part pas sans qu'une personne l'ait repointé. Le second regard
existe déjà, au pointage.

**Ce qui le rend vrai, et seulement là** :

- **Le pointage doit retenir la facture.** Réglage du pointage éteint, une
  correction appliquée partirait en facture sans que personne la relise. Les
  deux ne peuvent donc **pas** être éteints ensemble : éteindre l'un refuse
  tant que l'autre est éteint (§ 2.4).
- **Une facture déjà émise reste la frontière** : la correction est refusée
  (« déjà facturée »), comme aujourd'hui. Rien ne change ici.
- **Celui qui a appliqué peut pointer son bon** (décidé par Hugo le
  2026-12-14). Réglage éteint, le pointage est alors un second **geste**, pas
  un second regard : c'est assumé. Qui veut deux personnes allume le réglage.

**Tous les gestes d'argent suivent le réglage**, « Constater l'annulation »
comprise (décidé par Hugo le 2026-12-14). Pour elle, c'est assumé en
connaissance : elle peut rembourser une carte et prévenir le client au moment
où elle s'applique, et une commande annulée ne passe plus par la facture —
aucun pointage ne la relit ensuite. Réglage éteint, une seule personne annule
et rembourse ; la trace et la cloche le disent.

**Le réglage naît allumé en production.** La migration reproduit l'état
d'aujourd'hui ; c'est Hugo qui l'éteint à l'écran, et ce geste est au
journal. Une migration qui retirerait un contrôle en silence ferait l'inverse
de « la déclaration est un acte ». Le défaut éteint vaut pour une base vierge
(dev, e2e) — comme le réglage du pointage, semé allumé par sa migration.

**Les propositions en attente quand on éteint** restent en attente et se
valident comme avant. Rien ne s'applique tout seul.

### Ce que ça ne change pas

Les conditions des gestes (une commande au compte, remise, pas facturée…),
leurs refus, le prix d'un article en plus et d'un remplaçant, ce que la fiche,
les bons et la facture en disent, le brouillon partagé, la trace et la cloche.

---

## Partie 2 — la technique

### 1. Ce qui existe (ouvert le 2026-12-14)

- Trois commandes : `ProposeDeliveredCorrection`, `ProposeSubstitution`,
  `ProposeDeliveredSupplement` (`lafoliecoffee/accounting/adjustments/application/commands/`),
  chacune une `AdjustmentProposal` d'un `gesture` (liste fermée par CHECK),
  avec un `payload` validé par le schéma du geste, un `seen`, **un**
  `reasonCode` et **un** `reason`.
- La substitution fait déjà deux choses en une : le bon remis corrigé, et un
  complément de plusieurs lignes. Le livré corrigé est la première moitié,
  l'article en plus la seconde.
- `AdjustmentProposal.startExecution(approverId, canSelfApprove, at)` refuse
  l'auteur sans `b2b_accounting_adjustments_self_approval:write`
  (`ProposalSelfApprovalRefusedError`). `ApproveProposalHandler` exécute, fait
  tomber le pointage (`PointageFall`), écrit la trace.
- Une seule proposition vivante par commande.
- Le réglage « Le pointage retient la facture » : `admin-pointage-hold.controller.ts`,
  `get-pointage-hold.query.ts`.

### 2. Les lots

#### Lot A — le réglage « Validation à quatre yeux »

> ✅ **Bâti le 2026-12-14** (`91abba642`, `d7305f3e5`), sur `dev`. Décrit au
> présent dans [`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md)
> (« La validation à deux »).

**2.1 Le réglage.** Une table sœur de `order_pointage_hold` (celle-ci porte un
CHECK `id = 'pointage'` : y ajouter une colonne mêlerait deux réglages),
`adjustment_four_eyes` à une ligne, `enabled boolean NOT NULL`, `changed_at`,
`changed_by_staff_id`. Migration additive, qui **sème la ligne à `true`**. Une
ligne absente se lit **allumée** (le comportement d'aujourd'hui) : le harnais
e2e vide la table, et chaque suite règle ce dont elle a besoin. La graine de
dev l'éteint, par la commande. Le changer : `b2b_accounting:write`,
comme le réglage du pointage ; un fait au journal (`accounting_settings.four_eyes_set` (sur le modèle de `accounting_settings.pointage_hold_set`)).

**2.2 Appliquer sans attendre.** Pas de second chemin d'écriture : le geste
**propose puis valide**, dans la même requête, par son auteur. Le handler du
geste lit le réglage et le droit (§ 2.3) **avant** d'écrire : il sait alors
s'il propose ou s'il applique, et ne sonne **pas** la cloche « proposition
neuve » quand il applique (`ProposalBell` n'est appelé que dans la branche qui
propose). Il enchaîne ensuite la validation avec une intention **dérivée** de
la sienne (`<intentKey>:apply`) : rejouer le POST de l'auteur rejoue les deux,
sans seconde validation, et « déjà validée » sous cette même intention rend le
même résultat. L'agrégat change de signature :

```ts
startExecution(approverId: string, selfApproval: SelfApprovalGround, at: Date)
// SelfApprovalGround = "refused" | "granted_right" | "four_eyes_off"
```

L'agrégat refuse l'auteur seulement pour `"refused"`. La trace garde le motif
de l'auto-validation (« validée par son auteur, validation à quatre yeux
éteinte ») : colonne additive, nullable, sur la trace.

⚠️ **La proposition, puis la validation en trois temps** : la validation
garde sa forme d'aujourd'hui (`ApproveProposalHandler` : passer en
`executing`, exécuter, conclure). Ses deux issues d'échec restent celles
d'aujourd'hui (`ProposalExecutionFailures.settle`) :

- une **interruption** (une panne au milieu) remet la proposition **en
  attente** : l'écran dit « La correction est enregistrée mais pas
  appliquée : réessayez », et « Appliquer » la revalide ;
- un **refus du propriétaire** (le bon a changé, déjà facturée…) la clôt
  **en échec**, rouvre le brouillon et écrit le fait au journal : l'écran
  donne le refus tel quel, et la saisie est toujours là.

**2.3 Le droit.** Réglage éteint, appliquer ne demande **que** le droit du
geste : `b2b_accounting_adjustments:write` (et
`b2b_accounting_adjustments_gesture:write` pour un geste commercial). Le droit
de validation ne sert qu'à valider les propositions des autres, réglage
allumé (décidé par Hugo le 2026-12-14). Éteindre le réglage donne donc à
chacun qui propose aujourd'hui le pouvoir d'appliquer : c'est ce que le
réglage veut dire. Aucune migration n'accorde de droit.

**2.4 L'écran du réglage.** Sur Comptabilité › Pointage, à côté de
l'interrupteur du pointage. **Les deux ne s'éteignent pas ensemble** :
éteindre la validation à deux refuse tant que le pointage ne retient pas la
facture, et éteindre le pointage refuse tant que la validation à deux est
éteinte (`BusinessError`, la phrase : « Le pointage ne retient pas la
facture : sans validation à deux, une correction partirait en facture sans
qu'une autre personne l'ait vue. Allumez d'abord le pointage. », et son
miroir quand c'est le pointage qu'on éteint : « … Allumez d'abord la
validation à quatre yeux. »). Les deux
réglages se lisent sous le même verrou pour que deux écrans ne les éteignent
pas en même temps.

**2.5 La cloche** : un geste appliqué sonne comme un geste validé aujourd'hui ;
aucune cloche de « proposition neuve ».

#### Lot B — le geste composé « Revoir le bon remis »

> Le prix d'origine d'un remplacement accompagné d'une correction de livré
> est tranché (§ 2.7, décidé par Hugo le 2026-12-14). Un bon rouvert après un
> remplacement au prix d'origine est verrouillé (§ 2.7).

**2.6 Un geste, pas trois appels.** Trois propositions successives se
heurteraient à « une seule proposition vivante par commande » dès que le
réglage est allumé, et l'aperçu ne serait plus celui qui est appliqué. Le
panneau écrit donc **une** proposition d'un geste nouveau, `delivered_review`
(ajouté au CHECK, migration additive), dont le payload porte :

```ts
{
  corrections:  [{ sku, delivered, reason? }],             // le livré
  replacements: [{ replacedSku, replacedQuantity,
                   replacementSku, replacementQuantity, reason? }],
  extras:       [{ sku, quantity, reason? }],              // les articles en plus
  replacementPricing: "as_ordered" | "replacement" | null,
}
```

`reason` absent = motif commun (`reasonCode`/`reason` de la proposition).

**2.7 L'exécution** suit l'ordre de la substitution, mais **pas** son
guichet : `SubstitutionDesk.close` prend des articles remplacés et un `seen`
qui ne connaît ni une correction sans remplaçant, ni un article en plus au
palier de sa quantité livrée totale. Le lot ouvre donc un **nouveau port de
guichet** côté commandes (`DeliveredReviewDesk`), qui compose les deux
guichets existants dans une seule unité de travail :
le bon remis prend **une** nouvelle version (livré corrigé et remplacés
retirés ensemble), puis **un** complément porte les remplaçants **et** les
articles en plus — ou **deux** quand les remplaçants sont au prix d'origine
et que la revue porte aussi des articles en plus : la remise de plafond se
pose sur tout son complément, elle ramènerait les articles en plus avec. L'un
porte alors les remplaçants et leur remise (sa cible exacte), l'autre les
articles en plus, tarifés comme tout article en plus ; le lien du complément
est unique par proposition **et par sorte** (décidé le 2026-12-14). Le prix suit chaque ligne : un remplaçant selon
`replacementPricing`, un article en plus au jour de la passation, au palier de
sa quantité livrée totale.

**L'ordre du calcul** (décidé par Hugo le 2026-12-14) : **d'abord la
correction du livré, puis le remplacement**, mesuré sur le bon **déjà
corrigé**. La remise « au prix d'origine » vise la base HT que le
remplacement, seul, fait perdre à la facture sur le taux des remplacés.

> 40 croissants à 1,30 € (52,00 €). 4 ne sont pas partis, 10 sont remplacés
> par des pains au chocolat à 1,45 €. Bon corrigé : 36 × 1,30 = 46,80 €. Le
> remplacement en retire 10 : 26 × 1,30 = 33,80 €, la cible est donc
> 13,00 €. Les 10 pains au chocolat (14,50 €) prennent une remise de 1,50 €.
> Le client paie 46,80 € : moins les 4 manquants, ses remplacements au prix
> des croissants. Mesurée depuis le bon d'avant la correction, la cible serait
> 18,20 €, et il paierait les 4 croissants jamais partis.

Les deux temps se calculent par le code de la facture
(`simulateInvoiceDossier`, comme `substitutionTargetOf` aujourd'hui), jamais
par un calcul à côté, et s'appliquent en un seul geste : aucun état
intermédiaire n'est écrit.

**Une application suivante** (le panneau rouvert sur un bon qui porte déjà un
remplacement au prix d'origine) — **démontré le 2026-12-14 : le rejeu depuis
le bon remis d'origine ne tient pas.** `substitutionTargetOf`
(`delivery-notes/domain/services/substitution-invoice-target.ts`) est pur et
compare deux états du bon : le calcul en un geste tient donc (le bon corrigé
est l'état « avant », calculé en mémoire). Mais un remplacement appliqué a
déjà écrit un **complément** — une commande à part, avec son bon, sa remise
`ceiling` figée, peut-être pointé. Rejouer depuis l'origine demanderait de
défaire ce complément, ce que rien ne fait (pas de suppression physique, pas
d'annulation d'un complément). Une correction ultérieure, elle, redécoupe les
remises de panier du bon d'origine sans que la remise figée du complément
suive : c'est la désynchronisation de
[`plan-prix-du-remplacement.md`](plan-prix-du-remplacement.md) § 2.3.

**Donc le verrou** : sur un bon qui porte un remplacement **au prix
d'origine** appliqué, le panneau rouvert garde ses lignes en lecture seule
pour tout ce qui change la base du bon d'origine — le livré, un nouveau
remplacement, un geste commercial — et n'offre que **les articles en plus**,
qui entrent par un complément neuf sans toucher l'origine. Le serveur le
refuse aussi (`BusinessError` : « Ce bon porte un remplacement facturé au prix
commandé : sa base ne bouge plus. Seuls des articles en plus peuvent encore
s'ajouter. »). Un remplacement **au prix du remplaçant** ne pose pas de
cible : il ne verrouille rien. Un plafond posé par une proposition d'avant
le choix du prix (`legacy_ceiling`) verrouille comme le prix d'origine : toute
remise de plafond figée sur un complément de remplacement fige la base.

**2.8 Le motif par ligne.** Les motifs restent des listes fermées par geste.
Le geste composé a la sienne : l'union des trois (« Manque non déclaré au
départ », « Article remplacé non saisi », « Article en plus non saisi »,
« Autre »). « Autre » demande sa précision, ligne par ligne. **Ce que ça
change au schéma**, nommé ici parce que le reste n'en porte qu'un :

- la proposition garde `reason_code`/`reason` pour le motif commun (son CHECK
  `reason_code_known` gagne les valeurs du geste), et les motifs propres
  vivent dans le `payload`, validés par le schéma du geste ;
- la trace `AccountingAdjustment` gagne une colonne additive nullable
  `line_reasons jsonb` ;
- le fait au journal `accounting_adjustment_proposal.approved` gagne un champ optionnel
  `lineReasons` : un lecteur qui l'ignore lit le motif commun, comme
  aujourd'hui (contrat additif).

**2.9 Le brouillon** : un brouillon `delivered_review` par commande, comme les
trois d'aujourd'hui, qui ne garde que les écarts au bon remis.

**2.10 Les trois anciens gestes restent** servis (§ 0 : un contrat servi ne se
casse pas). Le front n'ouvre plus de **nouvelle** saisie par eux, mais un
brouillon ou une proposition vivante de ces gestes s'ouvre encore dans son
ancienne fenêtre, jusqu'à ce qu'on le propose, le valide ou l'abandonne.
Leurs routes se retirent dans un déploiement suivant, quand la requête
`gesture IN (…) AND status IN ('pending','executing')` et la même sur les
brouillons ouverts rendent zéro en production — un geste du runbook, lu
avant le retrait, pas une supposition.

#### Lot B bis — repris ou laissé, et le geste commercial

> Se bâtit **après** le lot B, et après les décisions de Hugo (§ 5, points 6
> à 9).

**2.11 Repris ou laissé.** La sous-ligne de remplacement gagne
`originalKept: boolean` (défaut `false`, c'est-à-dire repris) dans le payload
du geste composé.

- `false` : l'exécution d'aujourd'hui (le bon perd l'article).
- `true` : le bon remis **ne perd rien** ; le remplaçant entre au prix du
  remplaçant, dans le complément `supplement` (jamais ramené par la remise
  `ceiling` d'un remplacement repris au prix d'origine de la même revue).
  `as_ordered` se refuse avec sa phrase (aucune base n'est perdue) ; `offered`
  aussi, tant que le geste commercial n'existe pas
  ([`le-geste-commercial.md`](le-geste-commercial.md)).
- « Laissé » se lit dans la proposition, le résumé « À valider » et le fait
  au journal (`keptOriginals`). Il ne s'imprime **pas** sur le papier du
  complément : le lien d'un laissé est de sorte `supplement`, sans paires, et
  l'y écrire demanderait une colonne neuve. Le reste à faire, s'il le faut.

> ✅ **Bâti le 2026-12-14**, sans le remplaçant offert.

**2.12 Le geste commercial.** Une ligne de plus dans le payload :

```ts
gestures: [
  {
    sku,
    quantity,
    kind: "offered" | "percent" | "per_unit",
    value: number | null, // pourcentage entier, ou centimes HT par article
    reasonCode,
    reason,
  },
];
```

- **Où il s'écrit** (voie A, décidée par Hugo le 2026-12-14 ; forme arrêtée le
  2026-12-14 après ouverture du code). Une commande ne porte qu'**une** ligne
  par article (`order_lines` UNIQUE(order_id, sku)), et le bon remis se dérive
  d'une décision `{sku, quantity}` qui ne sait pas porter de prix : la « ligne
  à part » ne vit donc pas sur la commande d'origine. **Le geste est un
  remplacement d'un article par lui-même**, par la mécanique qui existe :
  - le bon d'origine **perd les N articles** (correction du livré, comme un
    remplacement repris) ;
  - le **complément** les reprend, tarifés par `SupplementPricing` au jour de
    la passation (`priceAsOf`), avec une règle `geste` ponctuelle injectée par
    une méthode neuve de `LoadedPricer` (`nature: "alter"`, portée produit,
    `stacksOverMercuriale: true`) : `resolvePrice` l'applique **avant** le
    plancher, qui la rabote ; `priceTrace` la dit. La porte `price-pipeline`
    reste tenue : aucune fabrique de prix hors de `LoadedPricer` ;
  - la facture et le bon du complément disent « Geste commercial : 3 ×
    Baguette tradition offertes » ; le bon d'origine « 3 × Baguette tradition —
    reprises au geste commercial (BL …) ».

  **Le rejeu ne coûte jamais plus que le prix figé.** Le complément est tarifé
  depuis le canonique au jour de la passation ; il peut s'écarter du prix
  figé de la ligne (une règle amendée depuis, un tarif absent ce jour-là, une
  porte de plancher jugée autrement, une ligne sans trace). Avant le geste, le
  prix rejoué **sans** l'étage `geste` est comparé au prix unitaire figé de la
  ligne d'origine : s'ils diffèrent, le geste est **refusé**, avec la phrase
  « Le prix de cet article a changé depuis la commande (figé : 1,20 € ;
  aujourd'hui : 1,25 €) : un geste commercial ne peut pas se calculer
  exactement. Corrigez le livré, puis ajoutez l'article en plus au prix
  voulu. » Pas d'approximation, pas de seconde fabrique de prix.

- **L'arithmétique** : celle du moteur — le prix unitaire s'arrondit au
  millicentime à chaque étage, le total de la ligne au centime une fois
  (`lineTotalCents`). Les remises de panier du complément suivent la règle
  des articles en plus (remise habituelle du client, rejouée).
- **Ce qui le refuse aussi** : tout ce qui refuse un article en plus (un
  complément d'un complément, un client au prix public, un article sans tarif
  ce jour-là, un taux de TVA changé) — le geste en hérite.
- **Refus** : plus d'articles que le livré, une remise plus grande que la
  ligne, un article sans ligne livrée, une commande offerte (tenu par le CHECK
  `orders_offered_is_free` : son total est déjà zéro),
  et tous les refus communs (pas remise, déjà facturée…).
- **Le droit** : un droit neuf, `b2b_accounting_adjustments_gesture:write`.
  `b2b_offer_order` couvre une offre tout ou rien sans facture ; un geste
  partiel et facturé n'est pas le même pouvoir. Aucune migration n'accorde le droit.
- **La validation** : le réglage, comme le reste du panneau (décidé par
  Hugo le 2026-12-14).
- **Le journal** : le fait de la validation porte les gestes, ligne par
  ligne (champ optionnel, contrat additif).

#### Lot C — le panneau

> La présentation suit la maquette de Claude Design reçue le 2026-12-14 :
> [`revoir-le-bon-remis/`](../../commandes/back-office/revoir-le-bon-remis/README.md).

`commandes/rattrapages/delivered-review-dialog/`, fold-ng d'abord, à la place
des trois entrées du menu « Rattrapage » et de la ligne du bon au pointage.
Les lignes viennent du bon remis ; l'aperçu de `POST …/delivered-review/preview`.
Le bouton lit le réglage et le droit (§ 2.3) pour dire « Appliquer la
correction » ou « Proposer ».

**La reprise des anciens brouillons** (décidée par Hugo le 2026-12-14). Une
commande sans brouillon de revue mais avec un brouillon vivant d'un des trois
anciens gestes — rouvert, par exemple, par le retrait d'une proposition —
ouvre le panneau pré-rempli de sa saisie (livré corrigé, remplacements et
leur prix, articles en plus, motif), avec un encart « Repris du brouillon
« Livré corrigé » du 12 décembre ». Plusieurs anciens brouillons se reprennent
ensemble. À l'application de la revue, les brouillons repris sont clos. Sans
elle, passer d'une proposition en cours au panneau coûterait une ressaisie.

**Le panneau ne se ferme jamais tout seul.** Ni un clic à côté, ni Échap, ni
un changement de route ne le ferment : seuls « Fermer » et la validation.
L'option de fermeture du service de panneaux fold est à lire en bâtissant ;
si fold ne l'offre pas, elle s'ajoute à fold, pas en contournement local. Un
test le tient (clic sur le fond, Échap : le panneau reste).

**La saisie s'enregistre au fil de l'eau, l'application reste un geste.**
Chaque changement (une quantité, un remplacement, un motif) s'écrit au
brouillon serveur après une courte pause, comme les trois brouillons
d'aujourd'hui ; l'en-tête dit « Enregistré à 10h42 ». Fermer ne perd rien,
rouvrir reprend tout, sur n'importe quel poste. Mais **appliquer** reste un
clic, une fois pour tout le bon : appliquer chaque correction au fil de l'eau
écrirait une version du bon et un complément par geste, ferait tomber et
remonter le pointage à chaque fois, et recalculerait les paliers et le prix
d'origine sur un état intermédiaire.

### 3. L'ordre

A, puis B, puis C, puis B bis (et sa part du panneau). A seul sert déjà les
trois fenêtres d'aujourd'hui.

### 4. Les tests à écrire

- Agrégat : `startExecution` avec les trois `SelfApprovalGround`.
- Réglage éteint, sans droit de validation : le geste s'applique.
- Réglage éteint : un bon pointé corrigé perd son pointage, et la facture le
  retient (e2e, réglage du pointage allumé).
- Les deux réglages ne s'éteignent pas ensemble, dans les deux ordres.
- Réglage éteint, l'auteur d'une correction appliquée pointe son bon.
- Réglage éteint, « Constater l'annulation » s'applique tout de suite ;
  allumé, elle est proposée.
- Appliquer ne sonne pas « proposition neuve » ; rejouer le POST ne valide
  pas deux fois.
- Une interruption laisse la proposition en attente ; un refus du
  propriétaire la clôt en échec et rouvre le brouillon.
- Le cas que le panneau rend neuf : une correction de livré et un
  remplacement au prix d'origine **ensemble**, facturable au centime selon la
  règle que Hugo aura tranchée.
- Geste composé : correction + remplacement au prix d'origine + article en
  plus, comparé au même résultat obtenu par les gestes séparés quand ils sont
  possibles (le facturable au centime).
- Une commande déjà facturée refuse le geste composé.
- Un bon qui porte un remplacement au prix d'origine refuse le livré, un
  nouveau remplacement et un geste commercial, et accepte un article en plus ;
  un remplacement au prix du remplaçant ne verrouille rien.
- Remplacement laissé : le bon garde l'article, le remplaçant offert ne coûte
  rien, `as_ordered` refusé.
- Geste commercial : N articles offerts, un pourcentage arrondi une fois, un
  montant par article ; refus au-delà du livré et au-delà de la ligne ; deux
  taux dans un même panneau, facture juste par taux au centime.
- Un panneau qui porte un geste commercial s'applique, réglage éteint.

### 5. Ce qui attend Hugo

1. ✅ **Tranché le 2026-12-14** : le réglage est semé allumé en production,
   et Hugo l'éteint à l'écran.
2. ✅ **Tranché le 2026-12-14** : réglage éteint, le droit du geste suffit pour
   appliquer (§ 2.3).
3. ✅ **Tranché le 2026-12-14** : réglage éteint, l'auteur pointe sa
   correction.
4. ✅ **Tranché le 2026-12-14** : l'annulation suit le réglage.
5. ✅ **Tranché le 2026-12-14** : d'abord la correction, puis le remplacement
   mesuré sur le bon corrigé (§ 2.7).
6. ✅ **Tranché le 2026-12-14** : remplacement laissé au client, trois prix —
   remplaçant offert, remplaçant facturé, ou article d'origine remisé par un
   geste commercial.
7. ✅ **Tranché le 2026-12-14 : voie A**, l'étage `geste` du prix, le mur de
   la comptabilité tient.
8. ✅ **Tranché le 2026-12-14** : le geste commercial suit le réglage.
9. ✅ **Tranché le 2026-12-14** : un droit neuf,
   `b2b_accounting_adjustments_gesture:write`.
