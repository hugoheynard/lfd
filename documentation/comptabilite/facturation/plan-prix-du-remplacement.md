# Plan — le prix d'un article remplacé, et le geste en deux temps

> 📝 **Plan à valider par Hugo** (écrit le 2026-11-30, v2 après `vitruve`). Aucune ligne n'est
> bâtie. Il touche l'argent (le prix facturé d'un complément) : il passe par
> `vitruve` avant Hugo (CLAUDE.md, § 9 bis).
>
> Décision de Hugo le 2026-11-30 : deux options de prix, **« au prix de
> l'article d'origine »** = le client paie **exactement** ce qu'il aurait payé
> pour l'article commandé, que le remplaçant soit plus cher **ou moins cher** ;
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

   | Choix                                | Remplaçant plus cher                     | Remplaçant moins cher                 |
   | ------------------------------------ | ---------------------------------------- | ------------------------------------- |
   | Au prix de l'article d'origine       | ramené au prix d'origine (une remise)    | **monté** au prix d'origine (nouveau) |
   | Au prix de l'article de remplacement | prix réel, le client paie plus (nouveau) | prix réel, le client paie moins       |

   Dans les deux cas « d'origine », le complément coûte **exactement** ce que la
   correction retire au bon : le total du client ne bouge pas.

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

### 2.2 Le nouveau paramètre — et deux schémas

`pricing: "as_ordered" | "replacement"`, choisi à l'écran sans défaut.

Les payloads et les `seen` des propositions sont relus en `z.strictObject`
(`accounting-substitution.ts:43` et `:68-72`, réutilisés par
`substitution.executor.ts:20`). Un échec de relecture lève
`GestureDocumentUnreadableError` (`adjustment-gesture-executor.ts:123-129`).
Il faut donc **deux schémas** :

- **la saisie** : stricte, `pricing` requis ;
- **la relecture** : `pricing` absent admis et lu comme `legacy_ceiling`,
  l'ancien `seen` (`ceilingCents ≥ 0`) admis tel quel.

`legacy_ceiling` est le comportement d'aujourd'hui (le plafond seul). Il
n'est **jamais offert** à l'écran et ne sert qu'à relire les propositions en
attente au déploiement : ce que la personne a vu est ce que l'autre valide.

### 2.3 Le calcul — un ajustement vers une cible, par la même chaîne

Les options « prix unitaire forcé » et « majoration de panier » de la v1 sont
abandonnées :

- **Forcer le prix unitaire** contourne la seule entrée datée des prix
  (`OrderLinePricing.resolveAsPlacedOn`), mélange €/g et €/pièce quand les
  unités diffèrent, et se fait défaire par le rejeu des paliers et des
  pourcentages du complément.
- **Une majoration** est une charge : un nouveau type persistant, une
  migration et le Factur-X (BG-21).

**Retenu** : le complément garde le **prix catalogue du remplaçant**, par la
chaîne actuelle (paliers et remises rejoués compris). Puis, en dernière étape,
comme le plafond aujourd'hui, `cappedDiscountOf` se généralise en un
**ajustement vers une cible TTC** :

| `pricing`        | Cible TTC du complément         | Ajustement                                    |
| ---------------- | ------------------------------- | --------------------------------------------- |
| `replacement`    | aucune                          | aucun : le prix réel, plus ou moins cher      |
| `as_ordered`     | la baisse du facturable du bon  | remise si au-dessus, **hausse** si en dessous |
| `legacy_ceiling` | la baisse, en plafond seulement | remise si au-dessus, rien sinon (aujourd'hui) |

La hausse est un ajustement **positif** de la même ligne d'ajustement que la
remise de plafond (`order_discounts`, `kind = 'ceiling'`). Il faut vérifier au
lot R2 que la facture et le Factur-X savent dire un ajustement signé, comme
remise ou comme charge selon le signe. Si ce n'est pas le cas, le coût
redevient celui d'une charge et le plan revient à Hugo **avant** d'écrire le
lot.

### 2.4 « Exactement » — au centime près, et dans quel sens

Sur une commande `line_ht`, le TTC vaut `ttcCentsOf(H, taux)`
(`basket-ceiling.ts:36-46`). À 20 %, certains montants TTC ne sont atteints par
**aucun** HT entier, et la TVA du bon se calcule par taux sur son net. L'égalité
au centime est donc **impossible** dans certains cas.

**La règle écrite** : au prix d'origine, le client paie **la même chose, à un
centime TTC près, jamais plus** (le plus grand HT dont le TTC ne dépasse pas la
cible, `ceilingNetHtOf`). Le test e2e vérifie « total après ≤ total avant, et
avant − après ≤ 1 centime », pas l'égalité.

« Ce qu'il aurait payé pour l'article commandé » se lit comme **la baisse du
facturable du bon** (`dropCents`, `substitution-outcome.ts:145`). Elle contient
l'effet des paliers et des remises du bon, et c'est voulu : le total du client
ne bouge pas.

### 2.5 Le `seen`, le journal et l'idempotence

- **Le `seen`** garde `ceilingCents ≥ 0` (la remise) et gagne `upliftCents ≥ 0`
  (la hausse) et `pricing`. Rien n'est signé dans une valeur écrite : l'ancien
  `seen` se relit sans conversion. `sameSubstitutionSeen` compare les trois.
- **Le fait `order.supplement_recorded`** (`order-supplement-recorded.event.ts:20,
70`) garde `ceilingCents` et gagne `upliftCents` et `pricing`, facultatifs à la
  lecture. Un fait écrit ne change pas de forme.
- **L'idempotence** : `intentSubject` hache `request.articles` et `request.seen`
  (`substitution-desking.ts:113-121`). Une proposition d'avant se rejoue avec
  SON payload relu, donc le même sujet. À vérifier au lot R1 par un test : la
  validation d'une proposition stockée sans `pricing` n'est pas un conflit de
  sujet.
- **La promesse « jamais plus qu'avant »** est écrite dans `substitution-outcome.ts:35`,
  dans le contrat (`totalAfterCents ≤ totalBeforeCents`, `accounting-substitution.ts:82-83`),
  dans la doc d'état et dans `substitution-dialog.spec.ts`. Avec `replacement`,
  elle devient fausse. Elle se réécrit dans le même lot que le calcul.
- **Le libellé** `SUBSTITUTION_CEILING` (« Ramené au prix de l'article
  remplacé »), imprimé sur la facture, ne vaut que pour une remise. La hausse
  prend « Au prix de l'article remplacé » (à valider par Hugo).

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

| Lot | Contenu                                                                                                                                           | Touche        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| R1  | `pricing`, les deux schémas (saisie, relecture), le `seen` et le fait ; test d'une proposition d'avant validée                                    | API, contrats |
| R2  | L'ajustement vers une cible (remise ou hausse), `replacement` sans plafond, la facture et le Factur-X d'un ajustement signé, la promesse réécrite | API           |
| R3  | Le dialogue : le choix du prix, « Proposer » → récapitulatif → « Valider »                                                                        | back-office   |
| R4  | La doc d'état (`le-pointage-et-les-rattrapages.md`, « Un article remplacé ») ; ce plan retiré                                                     | doc           |

Chaque lot a ses tests aux trois niveaux là où il touche l'API : domaine (les
deux options, plus cher / moins cher / égal, quantités différentes), handler,
e2e (une proposition `as_ordered` moins chère validée puis facturée : le total
du client ne bouge pas, à un centime près et jamais au-dessus).

## 5. Questions ouvertes

1. **Le libellé de la hausse** sur la facture : « Au prix de l'article
   remplacé » ?
2. **Le récapitulatif** : dire l'écart en TTC seulement, ou aussi en HT ?
   Proposé : TTC en gros, HT en petit.
3. **Les autres « Lire l'aperçu »** (« Corriger le livré », « Un article en
   plus ») : leur donner le même récapitulatif, dans un chantier à part ?

## 6. Ce que `vitruve` a contredit (2026-11-30)

Cinq objections bloquantes sur la v1, toutes reprises plus haut :

- l'option « prix unitaire forcé » (paliers et remises rejoués, unités
  mélangées, seconde entrée de prix) ;
- l'égalité au centime, impossible (§ 2.4) ;
- la relecture des propositions en attente, que cassait un `pricing`
  obligatoire dans un schéma strict (§ 2.2).

Les sérieuses aussi : le fait du journal, l'idempotence, la promesse « jamais
plus », le coût d'une charge, la troisième voie. **Reste non vérifié** : si la
facture et le Factur-X savent dire un ajustement positif (§ 2.3, à établir au
début de R2), et le nombre de propositions `substitution` en attente en
production.
