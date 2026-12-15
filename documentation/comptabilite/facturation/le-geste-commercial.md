# Le geste commercial sur une ligne remise

> 🟦 **Doc d'état** (2026-12-15). La lecture est en production ; l'écriture sur
> le bon, l'écran et la reprise sont sur `dev`. Décidé par Hugo le 2026-12-15 :
> le geste vit sur le bon remis, jamais dans une commande à part, une ligne en
> porte plusieurs, et il se modifie jusqu'à la facture.

# Partie 1 — En simple

> 50 pains sandwich livrés. On en offre 10, on en passe 10 à moitié prix.

| Article                                 | Quantité | Prix HT |    Total HT |
| --------------------------------------- | -------: | ------: | ----------: |
| Pain sandwich                           |       30 | 0,952 € |     28,56 € |
| Pain sandwich — geste commercial -50 %  |       10 | 0,476 € |      4,76 € |
| Pain sandwich — geste commercial offert |       10 |     0 € |         0 € |
| **Ce que le client paie**               |       50 |         | **33,32 €** |

```mermaid
flowchart LR
  R["Revoir le bon remis"] --> B["Le bon, rectifié<br/>50 livrés, dont 20 à geste"]
  B --> F["Facture du mois"]
  R -.->|"rouvrir avant la facture"| B
```

**Dans « Revoir le bon remis »** (Commandes, ou Comptabilité › Pointage) :

- l'icône cadeau d'une ligne ajoute un geste : combien d'articles, **offert**,
  **pourcentage** ou **prix par article**, et un motif. Cinq au plus par article ;
- les gestes déjà sur le bon s'affichent : « Modifier », « Retirer » ;
- le livré ne change pas : un geste change un prix, jamais une quantité ;
- **la limite de prix** de la comptabilité refuse un geste trop fort, et dit le
  maximum. « Offert » ne vaut que sans limite sur l'article ;
- une fois la commande facturée, relevée ou prélevée, plus rien ne bouge.

**Les gestes du 2026-12-15** ont été écrits dans une commande à part (ORD-788
sur ORD-548…). « **Ramener sur ce bon** » remet le geste sur le bon d'origine et
annule la commande à part, sans e-mail au client. L'aperçu montre le total des
deux avant, et celui du bon après.

Il faut le droit `b2b_accounting_adjustments_gesture` pour poser, modifier,
retirer ou ramener. Sans lui, les gestes se lisent.

# Partie 2 — Technique

## 1. Où il est rangé

| Où                                  | Ce que ça porte                                                          |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `delivery_note_correction.gestures` | la vérité : rang, article, quantité, forme, valeur, motif, les deux prix |
| `delivery_note_line.gesture`        | l'image sur la ligne du bon, lue par la facture et le papier             |
| `order_lines.pricing_gesture`       | les seules commandes `kind = gesture` d'hier                             |

Migration `20261215233000_le_geste_sur_le_bon`, additive.

## 2. Le modèle

### 2.1 L'agrégat

`DeliveredCorrection` (`delivery-notes/domain/entities/`) porte les gestes, et
`ensureGesturesHold` (`departing-gestures.ts`) leur invariant : par article,
leur somme ne dépasse pas le livré ; cinq au plus ; jamais deux fois le même
(forme, valeur, motif et son texte) ; toujours sous le prix de la commande.
`departing` compte **tout** le livré, articles à geste compris.

### 2.2 Le prix et la limite

Tout se lit figé sur la ligne de commande : la base est
`unit_price_millicents`, la limite `pricing_floor.floorMillicents`
(`OrderLinePriceLimitsReader`). Le calcul est `applyOneOffGesture`
(`pricing/domain/one-off-gesture.ts`), en exact, puis l'unique arrondi. Rien
n'est retarifé. Une commande sans trace de prix refuse le geste : sa limite
n'est pas connue.

### 2.3 Recomposer le bon

`departingSourceOf` découpe la ligne (`gestured-lines.ts`) : le reste au prix de
la commande, puis une ligne par geste. Les options se répartissent, les remises
de panier suivent les montants réduits. Un centime d'arrondi peut naître de la
découpe : l'aperçu le montre, rien ne le compense.

⚠️ `DeliveryNoteRepository.save` supprime et recrée toutes les lignes d'un bon,
même pour une impression : toute colonne de ligne doit faire l'aller-retour.

### 2.4 Modifier, retirer

`noteGestures` dit l'état voulu **en entier**. Absent : les gestes en place
restent (« Corriger le livré » les garde). `[]` : tous se retirent. La
différence traverse contrat, proposition, brouillon et empreinte. L'ancien champ
`gestures` est refusé : « rechargez la page ».

« Touché » se juge contre l'état vivant : renvoyer les mêmes gestes et ajouter un
article en plus ne touche pas le bon. `seen` porte les gestes d'avant et
d'après, et le droit se juge sur cet écart.

À l'écran, les champs émettent une **modification** `(courant) => suivant`
(`ReviewGestureSession.changeRow`), jamais un objet recomposé depuis une entrée :
deux saisies plus rapprochées que le rendu s'écraseraient.

### 2.5 Avec un remplacement

Les gestes se mesurent sur ce qui reste parti après les remplacements. La cible
« au prix d'origine » les ignore, et un bon dont elle a figé la base
(`OriginalPriceLock`) refuse un geste ajouté ensuite.

## 3. La facture et les papiers

- `noteLinesOf` lit le geste sur la ligne du bon ; la promotion se cherche au
  prix d'**avant** le geste. « Geste commercial sur ORD-548 » est porté par la
  ligne, et entre dans la clé de regroupement.
- Factur-X : BT-148 le prix avant promotion, BT-147 l'écart total, BT-146 le
  net, BT-127 la phrase.
- Le bon client imprime une ligne par prix, avec **ses** montants
  (`delivery-note-sheet.ts` les prend champ par champ : la feuille de la commande
  les recouvrirait). Le bon de transport somme par article.
- Le motif est un mot de l'équipe : jamais imprimé, jamais servi au client.
- **Sous son verrou, l'émission relit le contenu** des bons du groupe
  (`withoutChangedContent`) : un bon corrigé ou à geste depuis la préparation
  sort de la facture et part avec la suivante. Rien ne le dit à l'équipe, sinon
  l'avertissement `invoice_order_content_changed`.

## 4. Les gestes d'hier

### 4.1 Tant qu'ils restent à part

Plus aucun chemin n'écrit un complément `kind = gesture` ; ceux qui existent se
lisent. Remonter le livré d'un article qu'ils portent est refusé, les volumes
les écartent (`sold-once.where.ts`), la fiche et le bon disent « 50 en geste
commercial, voir ORD-788 ».

### 4.2 Les ramener

`movedGestureOrders` les nomme. Dans une unité, sous le verrou de toutes les
commandes : l'origine reçoit une correction (livré rendu, gestes recopiés), et
`cancelMovedToNote` annule le complément en **doublon** de son origine
(`cancellation_observed_cause = 'duplicate'`,
`cancellation_kept_order_id`). `cancelled` est déjà écarté de l'assiette, de
l'encours, du CA et des volumes ; une marque neuve aurait demandé de retrouver
chacun de ces lecteurs.

Son bon reste `handed_over` : un bon remis ne s'annule pas. Le réconciliateur
l'admet. `order.cancelled` n'est **pas** publié (ni e-mail, ni atelier), mais
`order.gesture_moved_to_note`. Les deux pointages tombent.

Refusé si l'origine ou le complément est facturé, relevé, prélevé ou dans un
devis en attente, si une proposition vivante vise le complément, s'il a été
corrigé depuis, ou si la base de l'origine est figée.

## 5. Contrats et journal

`GET …/delivered-review/state` ouvre la revue : livré, gestes en place,
compléments à ramener. `figures` chiffre chaque geste ; le front ne calcule
rien. Faits : `order.gestures_changed`, `order.gesture_moved_to_note`.

## 6. Déploiement et retour arrière

🔴 Deux déploiements : le premier lit et réécrit les colonnes (en production le
2026-12-15), le second écrit. On ne revient **jamais** avant le premier dès
qu'un geste est écrit sur un bon : une impression l'effacerait.

## 7. Les tests qui le tiennent

`delivery-note-gestures`, `delivered-review-gesture`, `gesture-supplement-*`
(dont les quatre formes de production, au centime),
`invoice-changed-note-race`.

## 8. Ce qui reste

- **Un geste sur un article de remplacement** (demandé par Hugo) : refusé
  aujourd'hui, le remplaçant vit sur le bon de son complément.
- **Passer sous la limite de prix** : un réglage, éteint par défaut, qui
  consignerait la limite franchie (souhaité par Hugo, pour plus tard).
- **Le CA et l'export des ventes** lisent le commandé, pas le facturé. C'est déjà
  vrai d'un livré corrigé.
- **La carte « à valider »** nomme les articles par leur référence.
- **Un bon écarté d'une facture** (§ 3) n'apparaît pas à l'équipe.
