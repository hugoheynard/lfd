# Plan — le geste commercial vit sur le bon, pas dans une commande

> 📝 **Plan, pas bâti** (2026-12-15). Décidé par Hugo le 2026-12-15, après le
> premier geste en production (ORD-548, dont le geste est devenu ORD-788) : le
> geste reste sur le bon remis, sans commande à part, une ligne en porte
> plusieurs, et il se modifie tant que rien n'est facturé. Remplace le § 2.3
> de [`plan-geste-commercial.md`](plan-geste-commercial.md) ; l'arithmétique du
> geste (§§ 2.1 et 2.2) et ses mots sur le papier ne changent pas.

# Partie 1 — En simple

> 50 pains sandwich livrés. On en offre 10, on en passe 10 à moitié prix, les
> 30 autres gardent leur prix.

Le bon de livraison le dit, sans nouvelle commande :

| Article                                        | Quantité | Prix HT |    Total HT |
| ---------------------------------------------- | -------: | ------: | ----------: |
| Pain sandwich                                  |       30 | 0,952 € |     28,56 € |
| Pain sandwich — geste commercial -50 %         |       10 | 0,476 € |      4,76 € |
| Pain sandwich — geste commercial offert        |       10 |     0 € |         0 € |
| **Ce que le client paie** (au lieu de 47,60 €) |       50 |         | **33,32 €** |

```mermaid
flowchart LR
  R["Revoir le bon remis"] --> B["Le bon, rectifié<br/>50 livrés, dont 20 à geste"]
  B --> F["Facture du mois"]
  R -.->|"rouvrir avant la facture"| B
```

- **50 restent livrés** : le geste change un prix, jamais une quantité.
- **Plusieurs gestes par ligne**, chacun avec sa quantité, sa forme et son
  motif. Leur somme ne dépasse pas ce qui est parti.
- **Modifier ou retirer** : rouvrir « Revoir le bon remis » montre les gestes
  en place. Les changer rectifie le bon une fois de plus ; l'ancienne version
  reste lisible. Une fois la commande facturée, relevée ou prélevée, c'est
  refusé, comme toute correction.
- **La limite de prix** refuse toujours un geste trop fort, avec le maximum.
- Les articles en plus et les remplacements gardent leur complément : un autre
  article est vraiment parti.

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-15)

- **Le geste retire N articles du bon** et les porte dans une commande
  `kind = gesture` (`delivered-review-lines.ts`, `reviewDepartingOf` ;
  `delivered-review-gesture-supplement.ts`). Conséquences relevées :
  - la fiche et le papier de l'origine disent « non livré »
    (`undelivered-lines.ts` : commandé − Σ des lignes du bon) ;
  - rouvrir la revue montre « parti 0 » : remettre 50 facture deux fois ;
  - **les volumes comptent les articles deux fois** : `order_lines` de
    l'origine ne bouge pas, celles du complément s'ajoutent
    (`prisma-customer-volume.reader.ts`, `prisma-sku-volume.reader.ts` lisent
    tout statut passé, sans écarter les compléments). Un engagement de volume
    avance de 50 à tort.
- **La correction du livré** (`delivery_note_correction`) : une seule vivante
  par commande, la refaire marque l'ancienne remplacée. Elle range
  `departing` (`[{sku, quantity}]`), jamais de prix.
- **Un bon remis ne se réécrit que par une correction** : sur un bon remis qui
  a son en-tête, ni le suivi, ni la prévision, ni le réconciliateur n'écrivent
  (`completionOf` rend `NONE`). Mais `DeliveryNoteRepository.save` **supprime
  et recrée toutes les lignes** (`replaceLines`) : une simple impression, ou
  une référence client corrigée, effacerait une colonne que le code ne sait
  pas relire.
- **La ligne de commande fige la limite de prix** qui valait à la vente :
  `pricing_floor.floorMillicents`, écrite dès qu'une limite existe, qu'elle ait
  mordu ou non (`loaded-pricer.ts`), preuves de volume comprises.
- **Une ligne de bon porte son prix** (`delivery_note_line`) et n'a aucune
  unicité par article (seule sa clé primaire) : deux lignes d'un même article
  à deux prix tiennent.
- **La facture lit les lignes du bon** dès qu'une correction vit
  (`settlesOnNotesOf`, `billable-invoice-order.mapper.ts`). Elle retrouve la
  promotion d'une ligne par (article, prix unitaire) sur la ligne de commande
  (`priceDiscountOfNoteLine`) : un prix à geste n'y trouve rien.
- **Des lecteurs supposent une ligne par article** : `deliveredCorrectionOutcomeOf`
  compare par rang, les chiffres de la revue prennent la première ligne de
  l'article (`delivered-review-figures.ts`), `DeliveryNote.matches` compare le
  total sans le prix unitaire.
- `order_lines` est unique par (commande, article) : un article n'a qu'un prix
  de commande.

## 2. Le modèle

### 2.1 Où le geste est rangé

- **La correction est la vérité** : `delivery_note_correction.gestures jsonb
NULL` — `[{ rank, sku, quantity, mode, value, reasonCode, reasonNote,
chainUnitMillicents, unitPriceMillicents }]`. `NULL` = aucun geste, vrai de
  toute ligne existante. Les deux prix sont **figés** : recomposer ne retarife
  jamais.
- **Le bon en est l'image** : `delivery_note_line.gesture jsonb NULL` —
  `{ mode, value, chainUnitMillicents, reasonCode }`, la forme de
  `order_lines.pricing_gesture` (`orderLineGestureSchema`), pour que la facture
  et le papier lisent une ligne sans ouvrir la correction.
- `departing` dit **tout** le livré, articles à geste compris (50).
- L'agrégat `DeliveredCorrection` porte l'invariant : par article, Σ des
  gestes ≤ livré ; au plus cinq gestes par article ; deux gestes identiques
  (même forme, même valeur, même motif) se refusent, « additionnez-les ».

### 2.2 Le prix et la limite : tout est déjà figé sur la ligne de commande

- **La base** est `order_lines.unit_price_millicents`, le prix que le client
  paie. **La limite** est `pricing_floor.floorMillicents` de la même ligne.
  Aucune nouvelle tarification : ni palier à recompter, ni tarif du jour à
  relire, ni catalogue, et la limite est celle de la vente, preuves de volume
  comprises.
- Le geste s'applique par `applyOneOffGesture`, la fonction d'aujourd'hui, en
  exact sur ce prix, puis l'unique arrondi.
- Trace présente sans limite : pas de limite, « offert » est permis. **Aucune
  trace** (commande ancienne, `pricing_steps` nul) : le geste est refusé, « la
  limite de prix de cette commande n'est pas connue ». On ne suppose pas qu'il
  n'y en avait pas.
- Un prix déjà relevé à sa limite n'admet aucun geste : le refus le dit en
  clair, pas « au plus 0 % ».

### 2.3 Recomposer le bon

`DecidedDeparture` gagne `gestures?`. `departingSourceOf` répartit d'abord les
quantités comme aujourd'hui, puis **découpe** la ligne :

1. le reste au prix de la commande (omis s'il est nul et qu'un geste existe) ;
2. une ligne par geste, dans l'ordre des rangs, à son prix figé, total par
   `lineTotalCents`.

- **Les options** (« dont 2 tranchés ») se répartissent dans l'ordre des
  segments, leur somme reste celle de la ligne : jamais recopiées sur chacun.
- **Les remises de panier** couvrent par article (`coveredLinesOf`) : les
  segments sont couverts comme leur ligne. Un pourcentage suit le montant
  réduit ; un montant fixe reste entier, plafonné à son assiette ; un port en
  pourcentage suit le sous-total réduit. Un franco acquis reste figé.
- **L'égalité au centime** : découper peut bouger un total d'un centime.
  L'aperçu le montre, rien ne le compense (Q2 du plan précédent).
- `DeliveryNote.matches` compare aussi le prix unitaire et le geste : deux
  gestes de même total ne se confondent pas.
- `deliveredCorrectionOutcomeOf` et les chiffres de la revue lisent **la somme
  par article**, plus la première ligne ni le rang.
- Une commande composée en TTC (`exact_ht`), offerte ou interne refuse le
  geste, comme aujourd'hui. Tout offrir devient possible : le livré n'est pas
  nul, le garde « rien ne serait parti » ne le confond plus.

### 2.4 Modifier, retirer

- La revue rouvre sur **l'état vivant** : le livré et les gestes de la
  correction en vigueur.
- **Un champ neuf, `noteGestures`**, dit l'état voulu en entier. Il ne reprend
  pas `gestures`, qui voulait dire « ajoute » et que tout le code confond avec
  une absence quand il est vide (`documentOf`, `gesturesOf`, le front) :
  - **absent** : les gestes vivants restent (« Corriger le livré », un ancien
    écran) ;
  - **liste, même vide** : l'état demandé. `[]` les retire tous, et traverse
    proposition, brouillon et empreinte d'intention sans disparaître ;
  - l'ancien `gestures`, reçu d'une page ouverte avant la bascule ou d'une
    proposition en attente : refusé, « rechargez la page » ou « retirez la
    proposition et refaites-la ». Rien ne s'applique sous un autre sens.
- **« Touché » se juge contre l'état vivant** : rouvrir et n'ajouter qu'un
  article en plus renvoie les mêmes gestes, donc ne touche pas le bon — ni
  refus « inchangé », ni verrou du prix d'origine. Retirer un geste est un
  changement à part entière, plus « rien à revoir ».
- **`seen` porte les gestes** d'avant et d'après : deux répartitions de même
  total sont différentes, et le second validateur engage celle qu'il a lue.
- Un livré ramené sous la somme de ses gestes est refusé et le dit.
- Retirer le dernier geste d'un bon par ailleurs intact écrit une correction
  qui vaut la commande entière ; sa trace reste.
- Changer seulement le texte libre d'un motif ne change pas le bon : refusé
  « inchangé », assumé.

### 2.5 Avec un remplacement

- L'ordre d'une revue : le livré, les remplacements, puis les gestes, mesurés
  sur ce qui reste parti.
- La cible « au prix d'origine » se calcule **sans** les gestes, comme
  aujourd'hui (`ceilingBaselineOf`).
- Un bon dont la base est figée par un remplacement au prix d'origine
  (`OriginalPriceLock`) refuse un geste ajouté ensuite, comme il refuse un
  livré : la remise figée du complément ne suivrait pas.
- **Offrir le remplaçant** (Q4) : le bon du complément est un bon remis ; y
  poser un geste est la même opération. Lot 5, une fois le reste éprouvé.

## 3. La facture et les papiers

- **Facture** : `noteLinesOf` lit `gesture` sur la ligne du bon d'abord. La
  promotion se cherche alors sur la ligne de commande au prix
  `chainUnitMillicents` (égal à son prix figé, par le § 2.2), puis
  `gesturePriceDiscountOf` compose la mention. La phrase « Geste commercial sur
  ORD-548 » **passe de la commande à la ligne** (`lineSubstitutionOf(order)`
  la lit aujourd'hui sur la commande) : les 30 pains au prix normal ne la
  portent pas. Elle entre dans la clé de regroupement.
- **Le bon** : ses mentions viennent aujourd'hui des lignes de commande, par
  prix net (`note-price-mentions.ts`) ; pour un geste, elles viennent de la
  ligne du bon. Une ligne imprimée par segment ; « Non livré » ne les cite plus.
- Les versions figées gagnent un champ optionnel ; les anciennes se relisent
  telles quelles.
- **La fiche** dit « 50 livrés, dont 10 offerts, 10 à -50 % » ; le montant de
  tête devient le **facturé** dès qu'il diffère du commandé.
- Factur-X : BT-146, 147, 148, 127, comme aujourd'hui. Le client lit les
  mentions, jamais le motif.

## 4. ORD-788, ORD-790 : corrigés d'abord, ramenés sur le bon ensuite

### 4.1 Tout de suite (lot 0) : ce qu'ils font croire

- **Le piège se ferme** : remonter le livré d'un article porté par un
  complément `gesture` est refusé, « 50 pains sandwich sont déjà sur ORD-788,
  en geste commercial ».
- **Les volumes** (`prisma-customer-volume.reader.ts`,
  `prisma-sku-volume.reader.ts`) écartent les compléments `gesture` : la 548
  compte 50, plus 100.
- **Les mots** : la fiche et le bon de l'origine disent « 50 en geste
  commercial, voir ORD-788 » au lieu de « non livré » ; la liste des commandes
  marque la 788 « Geste commercial sur ORD-548 ».

### 4.2 La reprise (lot 2 bis, demandée par Hugo le 2026-12-15)

**La commande du geste est le doublon de son bon : on l'annule comme tel.** Les
colonnes existent : `status = cancelled`, `cancellation_observed_cause =
'duplicate'`, `cancellation_kept_order_id` = l'origine. Aucun CHECK ni
déclencheur ne l'interdit à une commande remise (relu en base le 2026-12-15),
et **aucune migration n'est nécessaire**.

Pourquoi ce statut plutôt qu'une marque neuve : `cancelled` est déjà écarté
partout où le complément compterait — l'assiette (`accountOrderWhere`), la
relecture sous verrou d'une facture en cours d'émission (`cancelledAmong`),
l'encours, les impayés détachés, le CA, les volumes. Une marque neuve aurait
demandé de retrouver chacun de ces lecteurs, et tout oubli compterait deux
fois.

Dans une seule unité, sous `OrderRowsLock.lockAll` (origine et compléments,
relus après le verrou) :

1. **l'origine** reçoit une correction : le livré rendu (0 → 50) et les gestes
   recopiés, sur le bon ;
2. **le complément** est annulé par une méthode dédiée du contexte
   d'annulation, `cancelMovedToNote`, qui n'accepte qu'un complément `gesture`
   remis, non engagé, dont la commande gardée est l'origine. Les gardes de
   l'annulation ordinaire (`fulfilled` refusé) ne bougent pas. Sa ligne
   d'encaissement se ferme par `closeForCancellation` ;
3. **un fait neuf**, `order.gesture_moved_to_note`. `order.cancelled` n'est
   **pas** publié : ni e-mail au client, ni colisage, ni livraison ne doivent
   réagir.

Son bon reste `handed_over` et lisible. Le réconciliateur l'admet (une commande
annulée en doublon de son origine), sinon il avertirait à chaque passage.

- **Un acte nommé, pas un effet de bord** : la revue de la 548 montre « 50 en
  geste commercial sur ORD-788 » et un bouton **« Ramener sur ce bon »**. Le
  champ `movedGestureOrders` de la revue le porte, `seen` nomme chaque
  complément et son montant, le second validateur le lit. Les gestes ramenés
  deviennent modifiables dans la même saisie. Ajouter un article en plus sans
  ce bouton ne déplace rien.
- **Le droit du geste est toujours exigé.**
- **Le prix** : le geste garde sa forme et sa valeur, et se réapplique au prix
  figé de la commande (§ 2.2). Le complément avait été retarifé : l'écart peut
  dépasser un centime par article. L'aperçu montre les deux totaux et `seen`
  engage l'écart. Si la limite figée refuse le geste, le refus le dit et la
  saisie permet de le réduire.
- **Plusieurs compléments** portant le même geste s'additionnent.
- **Refusé**, avec le cas nommé : l'origine ou un complément facturé, relevé ou
  prélevé ; l'un des deux dans un devis en attente ; un complément visé par une
  autre proposition vivante, ou corrigé depuis ; une base figée par un
  remplacement au prix d'origine ; une commande sans trace de prix.
- **L'espace client** ne montre pas ces compléments annulés : le client n'a rien
  commandé ni annulé. La liste du back-office les dit « Repris sur ORD-548 ».

## 5. Contrat, droits, journal

- `noteGestures` accepte plusieurs entrées par article (§ 2.4).
- `figures` gagne `noteGestures[]` par ligne. Les champs d'hier
  (`gestureQuantity`, `gestureUnitMillicents`, optionnels) ne sont plus émis :
  leur type ne change pas.
- Le droit et la validation à quatre yeux ne changent pas. **Retirer ou
  modifier un geste demande le même droit que le poser** : le droit se juge sur
  l'écart avec l'état vivant, pas sur la présence d'un geste dans la liste —
  sinon `[]` passerait sans lui.
- `order.gesture_recorded` nomme un complément : il n'est plus émis. Fait neuf
  `order.gestures_changed` : avant, après, proposition.

## 6. Migrations, et l'ordre du déploiement

Additives : `delivery_note_correction.gestures` et `delivery_note_line.gesture`, nullables. Aucun déclencheur ni CHECK touché.

🔴 **Deux déploiements**, parce que deux versions tournent ensemble pendant la
bascule. Le premier porte l'**aller-retour complet** (lire ET réécrire les
colonnes) et la règle « absent = garder » ; personne n'écrit encore de geste.
Le second écrit. Sans cela, une impression ou un « Corriger le livré » passé
par l'ancienne version effacerait un geste.

**Entre les deux, l'ancien modèle doit se taire** : Hugo retire le droit du
geste à l'écran avant le premier déploiement et le rend après le second. Sinon
chaque geste crée encore une commande à reprendre.

Retour arrière : libre jusqu'au premier geste écrit dans le nouveau modèle.
Ensuite, on ne revient jamais avant le **premier** déploiement : ses versions
de papier seraient illisibles et ses gestes perdus à la première impression.

## 7. Lots

| Lot   | Contenu                                                                                           | Déploiement |
| ----- | ------------------------------------------------------------------------------------------------- | ----------- |
| 0     | Les gestes déjà écrits : le piège, les volumes, les mots de la fiche, du bon et de la liste (§ 4) | 1           |
| 1     | Colonnes, aller-retour, recomposition, facture, papier, « absent = garder »                       | 1           |
| 2     | La revue écrit sur le bon : plusieurs gestes, modifier, retirer ; aperçu, `seen`, brouillon, fait | 2           |
| 2 bis | La reprise des compléments `gesture` (§ 4.2)                                                      | 2           |
| 3     | L'écran : plusieurs gestes par ligne, état rouvert, fiche                                         | 2           |
| 4     | Doc d'état ; les deux plans et le TODO retirés                                                    | 2           |
| 5     | Le geste sur un remplaçant                                                                        | plus tard   |

**Les tests qui comptent** (e2e, vrai SQL) :

- 30 / 10 offerts / 10 à -50 % : bon, solde, facture et Factur-X (Schematron)
  d'accord au centime, avec et sans remise de panier, promotion, article au
  poids, options ;
- imprimer, corriger la référence du client, passer le réconciliateur : le
  geste est toujours là, aucun avertissement ;
- modifier, puis retirer par `[]` après une validation à quatre yeux : les
  montants d'avant, au centime ;
- retirer sans le droit : 403 ; commande facturée : tout refuse ;
- rouvrir et n'ajouter qu'un article en plus : accepté ;
- « Corriger le livré » garde les gestes ;
- un complément `gesture` d'hier : facture inchangée, volume à 50, remontée
  refusée ;
- la reprise d'un complément offert et d'un à -50 % : une seule facture pour
  les deux, total annoncé, volume et CA comptés une fois, encours juste ; une
  facture préparée avant et verrouillée après ne porte pas le complément ; aucun
  e-mail ; le réconciliateur se tait ; refusée si l'un des deux est facturé ;
- le mur tenant.

**Hors de ce chantier** : le CA et l'export des ventes lisent le **commandé**,
pas le facturé (`orders.total_cents`). C'est déjà vrai d'un livré corrigé ; un
geste élargit l'écart (47,60 € de CA pour 33,32 € facturés). À trancher à part.

## 8. Questions pour Hugo

- **Q1** — ✅ Tranché le 2026-12-15 : les gestes faits entre-temps sont repris
  dans le nouveau modèle (§ 4.2).
- **Q2** — Un remplacement « au prix d'origine » fige le bon : un geste posé
  ensuite est refusé (proposé).

## 9. Ce que `vitruve` a contredit (2026-12-15)

Cinq bloquants, vérifiés dans le code et intégrés : la première reprise
voulait annuler un bon remis, ce que la base interdit, et pouvait échouer d'un
centime sans sortie ; la deuxième, qui vidait le complément, aurait laissé son
solde en place et doublé une facture en cours d'émission ; la troisième annule
la commande en doublon et laisse son bon remis (§ 4.2) ; « absent ou vide » se confondait partout, d'où un champ
neuf (§ 2.4) ; le danger du déploiement était mal nommé, ce sont les
réécritures de lignes et non le réconciliateur (§§ 1 et 6) ; rouvrir sans rien
changer aurait été refusé (§ 2.4).

Sérieux intégrés : la limite de prix, lue figée sur la ligne de commande plutôt
que recalculée (§ 2.2) ; `seen` (§ 2.4) ; les lecteurs d'une ligne par article
(§§ 1 et 2.3) ; les mentions du bon et la phrase de facture (§ 3) ; les gestes
écrits entre deux déploiements (§ 6) ; le CA, dit et laissé hors chantier (§ 7).

Non vérifié : si la 788 est déjà relevée ou pointée ; le Schematron à trois
segments, éprouvé au lot 1.
