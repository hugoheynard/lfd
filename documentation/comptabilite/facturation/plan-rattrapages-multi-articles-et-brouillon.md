# Plan — les rattrapages à articles sur le modèle du remplacement

> 📐 **Plan** (2026-12-03, demandé par Hugo), contredit par `vitruve` le
> 2026-12-03 (§ 6), questions tranchées par Hugo le même jour (§ 7) —
> doc-first, rien n'est bâti.
>
> Doc d'état des gestes : [`le-pointage-et-les-rattrapages.md`](le-pointage-et-les-rattrapages.md).
> Modèle suivi : « Un article remplacé », [`plan-prix-du-remplacement.md`](plan-prix-du-remplacement.md), § 6.

---

## Partie 1 — en simple

### Ce que Hugo demande

« Que les gestes de rattrapage suivent tous le même modèle que la
substitution : plusieurs articles, et un brouillon possible. »

Le remplacement a trois choses que les autres n'ont pas :

1. **plusieurs articles** dans un seul geste ;
2. **un brouillon** rangé au serveur, retrouvé sur n'importe quel poste ;
3. **la simulation en direct** : l'aperçu se relit seul après une pause,
   et « Proposer » envoie exactement ce qui est affiché.

### Quels gestes sont concernés

Seuls les gestes **qui portent des articles** :

| Geste                  | Articles                   | Ce qui change                                                                             |
| ---------------------- | -------------------------- | ----------------------------------------------------------------------------------------- |
| Un article remplacé    | oui                        | rien : c'est le modèle (un trou corrigé au passage, § 2.5)                                |
| **Un article en plus** | oui, **un seul** à l'écran | plusieurs articles, un brouillon, la simulation en direct, la recherche dans le catalogue |
| **Corriger le livré**  | oui, toutes les lignes     | un brouillon, la simulation en direct                                                     |
| Constater l'annulation | non (la commande entière)  | rien — un motif et une case ; l'aperçu se lit déjà seul                                   |
| Enregistrer le retrait | non, geste immédiat        | rien                                                                                      |
| Constater l'arrêt      | non, geste immédiat        | rien                                                                                      |

« Un article en plus » devient « Des articles en plus » à l'écran :

> 40 croissants et 20 pains commandés ; 42 croissants, 20 pains et
> 3 chaussons livrés. Une seule proposition : 2 croissants et 3 chaussons
> en plus. Une seule petite commande de complément, sur la même facture.

### Ce qui ne change pas

- Le calcul : chaque article du complément est tarifé comme aujourd'hui
  (prix du jour de la passation, palier de la **quantité totale livrée** de
  cet article, remise habituelle du client, sans port).
- La validation à deux, les refus, la facture, les bons.
- Une seule proposition vivante par commande, tous gestes confondus.
- Le brouillon ne bloque rien, n'est lu ni par la facture ni par la cloche.
- Les adresses et les réponses du brouillon du remplacement.

```mermaid
flowchart LR
  S[Saisie] -->|pause| B[Brouillon au serveur]
  S -->|pause| A[Aperçu relu]
  A --> P[Proposer envoie l'aperçu affiché]
  P --> V[Validation à deux]
  V -->|refus, retrait ou échec| B
```

---

## Partie 2 — la technique

Tout ce qui suit décrit l'existant **ouvert le 2026-12-03**.

### 1. Ce qui existe déjà et sert tel quel

- **La table `accounting_adjustment_draft`** a une colonne `gesture`
  (CHECK `accounting_adjustment_draft_gesture_known`, aujourd'hui
  `IN ('substitution')`, migration `20261130130000_le_brouillon_du_remplacement`)
  et son index unique partiel est déjà `(order_id, gesture) WHERE status =
'open'`. Un brouillon par commande **et par geste** : rien à changer.
- **L'agrégat `AdjustmentDraft`**
  (`accounting/adjustments/domain/entities/adjustment-draft.ts`) : `revise`,
  `propose`, `reopen`, `abandon`, `noteChangedSince` valent pour tous les
  gestes. Le geste est restreint à deux endroits : le type
  `AdjustmentDraftGesture = "substitution"` et la liste du mapper
  (`infrastructure/adjustment-draft.mapper.ts`, `GESTURES = ["substitution"]`,
  qui lève `CorruptedRecordError` sur un autre geste).
- **`ProposalDrafts`** (`application/services/proposal-drafts.ts`) :
  `markProposed` et `afterDecision` lisent le geste sur le brouillon. Le refus
  et le retrait l'appellent (`reject-proposal.handler.ts:56`,
  `withdraw-proposal.handler.ts:55`) ; **l'échec à l'exécution ne l'appelle
  pas** (§ 2.5).
- **`LiveDrafts`** et `OpenDraftsReader` prennent le geste en paramètre.
- **Le serveur accepte déjà plusieurs articles** pour le complément :
  `supplementLinesSchema` (`packages/contracts/src/accounting-delivered-supplement.ts`)
  est une liste, `seen.unitPrices` est indexé par SKU, `actViewOf` sert
  `lines`, et la carte des propositions les liste
  (`deliveredActDetails`, « Livré en plus », une ligne par article). C'est la
  fenêtre qui n'en saisit qu'un (`delivered-supplement-dialog.ts`, `lines` =
  une ligne ou `null`), par une SKU **tapée à la main**.
- **La correction est déjà à N lignes** : `deliveredQuantitiesSchema` et la
  fenêtre (une quantité par article du bon, `null` = champ vidé).
- **`KeyedPreview`** (`comptabilite/keyed-preview.ts`) sert déjà les trois
  fenêtres. Seul le remplacement la relit sur une minuterie
  (`SUBSTITUTION_PAUSES.previewMs`) ; la correction et le complément
  attendent le bouton « Lire l'aperçu ».

### 2. Le serveur

#### 2.1 Une forme de brouillon par geste, et des commandes communes

| Aujourd'hui (remplacement seul)                                                                                            | Demain                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUBSTITUTION_DRAFT_GESTURE`, `draftDocumentOf`, `draftPayloadOf` (le document du brouillon du remplacement, retiré en R1) | une classe `AdjustmentDraftForm` par geste (`documentOf`, `payloadOf`), rangées par `AdjustmentDraftForms`                                                                      |
| `SaveSubstitutionDraft…`, `AbandonSubstitutionDraft…`, `GetSubstitutionDraftQuery`, et leurs deux specs unitaires          | `SaveAdjustmentDraft…`, `AbandonAdjustmentDraft…`, `GetAdjustmentDraftQuery`, qui portent le geste ; les deux specs unitaires sont **réécrites** sur eux, pour les trois formes |
| `AdminSubstitutionDraftController`                                                                                         | **gardé** (mêmes routes, mêmes corps), il envoie les commandes communes ; deux contrôleurs frères                                                                               |

**Un contrôleur par geste, pas une route `:gesture`.** Chaque contrôleur
valide le corps du `PUT` par son `ZodBody` (CLAUDE.md § 3 : le contrôleur
valide la forme), avec le schéma souple du geste ; un corps mal formé est le
400 d'aujourd'hui (`InvalidPayloadError`, avec son chemin). Les contrôleurs
sont minces (trois routes, deux bus) ; la logique est dans les commandes
communes.

| Contrôleur (neuf)                         | Routes, sous `admin/accounting/adjustments`                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------- |
| `AdminDeliveredCorrectionDraftController` | `GET` / `PUT orders/:orderId/delivered-correction/draft`, `POST …/draft/abandon` |
| `AdminSupplementDraftController`          | `GET` / `PUT orders/:orderId/supplement/draft`, `POST …/draft/abandon`           |

Droits et idempotence : ceux du remplacement (`b2b_accounting_adjustments:write`,
`@Idempotent` avec la même raison). Aucune collision de route sous ce
préfixe (vérifié par `vitruve`, sept contrôleurs).

**Les contrats du remplacement ne changent pas de nom.**
`SubstitutionDraftResponse`, `SubstitutionDraftSavedView`,
`SubstitutionDraftView` restent exportés ; les vues communes
(`AdjustmentDraftSavedView`, `AdjustmentDraftView<P>`) en sont la forme
générale, et les noms du remplacement en deviennent des alias de type.
`substitution-draft.e2e-spec.ts` passe **sans modification**.

#### 2.2 Les deux formes neuves

Schémas souples (contrats) — chaque champ peut manquer, aucune valeur n'est
mal formée :

```ts
// Corriger le livré : seuls les ÉCARTS au bon remis, `null` = champ vidé
{ changes?: { sku: string; quantity: number /* ≥ 0 */ | null }[] /* ≤ MAX_ORDER_LINES */;
  reasonCode?; reason? }
// Des articles en plus : une ligne peut être à moitié saisie
{ lines?: { sku?: string; quantity?: number /* ≥ 1 */; saleUnit?: OrderSaleUnit }[] /* ≤ 50 */;
  reasonCode?; reason? }
```

**La correction range des écarts, pas la grille entière.**

- La fenêtre pré-remplit chaque article à sa quantité remise. Le brouillon
  ne dit que ce qui en diffère ; un champ vidé y est `null`, distinct d'un
  article absent (= « comme le bon »).
- **Un brouillon vide n'existe pas.** Tant que la saisie ne s'écarte pas du
  bon (et que le motif est vide), rien ne s'enregistre : ouvrir la fenêtre
  n'écrit rien, et la liste n'allume pas « Brouillon ».
- La borne est `MAX_ORDER_LINES` (100, `packages/contracts/src/order.ts`) :
  une commande de 100 lignes s'enregistre.
- **Le bon a changé depuis** (un autre rattrapage validé) : les écarts sont
  rejoués sur le bon d'aujourd'hui, le bandeau le dit, et un écart sur un
  article qui n'y est plus est écarté **et nommé**. Une quantité qui dépasse
  désormais le commandé reste saisie, le champ dit pourquoi, et la
  simulation ne part pas. « Repartir du bon » abandonne le brouillon.

#### 2.3 Les gardes d'enregistrement

Celles d'aujourd'hui valent pour les trois gestes, et ce sont aussi les
préconditions des deux gestes ajoutés : un **bon remis** (sa version est
`note_content_version`, `HandedOverNoteVersionReader`) et une commande **pas
engagée** (`OrderEngagements`).

#### 2.4 Proposer depuis un brouillon

`ProposeDeliveredCorrectionCommand` et `ProposeDeliveredSupplementCommand`
gagnent `draft: { id, revision } | null`, et leurs schémas HTTP le champ
facultatif `draft`, comme le remplacement. Dans la transaction de la
proposition, `ProposalDrafts.markProposed`. **L'empreinte d'intention
n'inclut le brouillon que s'il est présent** — la figure du remplacement
(`propose-substitution.handler.ts:83`) ; `intentSubject` est à ouvrir au
premier geste de R2 pour le confirmer.

`markProposed` vérifie que le brouillon est **du geste de la proposition**.
Sinon, une erreur neuve qui nomme le cas : `DraftOfAnotherGestureError`
(« Ce brouillon est celui d'un autre geste : rouvrez la fenêtre du geste »).

`proposeDeliveredSupplementPayloadSchema` (la route) gagne la borne de 50
lignes. **`supplementLinesSchema` ne la gagne pas** : il relit aussi les
propositions rangées (`delivered-supplement.executor.ts`), qui doivent rester
lisibles.

#### 2.5 L'échec à l'exécution rouvre le brouillon

Aujourd'hui, `ProposalExecutionFailures.fail`
(`application/services/proposal-execution-failures.ts`) passe la proposition
`executing → failed` sans toucher à son brouillon : il reste `proposed` pour
toujours, la saisie est perdue. C'est déjà vrai pour le remplacement. Le
complément le rend plus probable (`seen` recomparé sous verrou, taux changé,
commande engagée).

**Retenu** : `fail` appelle `ProposalDrafts.afterDecision` dans sa
transaction, comme le refus et le retrait. Un test qui échouait avant le
correctif, nommé d'après le symptôme (anti-régression, CLAUDE.md § 5).

#### 2.6 Les lecteurs de brouillons

Deux lecteurs lisent aujourd'hui le seul remplacement, et lisent demain les
trois gestes :

- `pointage-closures-reading.ts` (la liste des clôtures) ;
- `get-pointage-closure-payer.handler.ts:67` (la vue d'un payeur).

La vue sert `draftGestures` (contrat, valeurs des propositions :
`delivered_correction`, `supplement`, `substitution`), **toujours présent**,
`[]` sans brouillon ; `hasDraft` reste servi (`draftGestures.length > 0`).

`LiveDrafts.among` lit l'engagement **une fois par commande**, pas par
brouillon (jusqu'à trois par commande désormais) : 1 lecture des brouillons

- 1 par commande qui en a un. `OpenDraftsReader.openAmong` prend une liste
  de gestes. `LiveDrafts.of(orderId, gesture)` reste à un geste.

#### 2.7 La migration, et ce qu'un retour arrière coûte

`<horodatage>_le_brouillon_des_rattrapages_a_articles`, additive :

```sql
ALTER TABLE "public"."accounting_adjustment_draft"
    DROP CONSTRAINT "accounting_adjustment_draft_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_draft_gesture_known"
        CHECK ("gesture" IN ('substitution', 'delivered_correction', 'supplement'));
```

Le mapper (`GESTURES`) et le commentaire du modèle Prisma suivent.

**Le retour arrière n'est pas écrit, et c'est dit.** Un brouillon n'est
jamais effacé : dès le premier brouillon de correction ou de complément, la
base ne peut plus revenir à `IN ('substitution')` sans effacer. Aucun script
dans `prisma/rollback/` (la série du brouillon, `20261129*`–`20261130*`, n'en
a pas non plus).

Le **code**, lui, se retire par lots :

- revenir de R2 à R1 est sûr (R1 lit les trois gestes) ;
- revenir **en dessous de R1** une fois R2 en ligne ne l'est pas : l'ancien
  mapper lève sur un brouillon d'un autre geste, et `lockProposedFor` ne
  filtre pas le geste — le refus ou le retrait d'une proposition née d'un
  tel brouillon répondrait 500. À écrire dans la section « Au déploiement »
  de la doc d'état.

### 3. Le back-office

- **Une brique `AdjustmentDraftSession<P>`**, à créer dans `comptabilite/`
  à côté de `KeyedPreview`, classe à signaux comme elle. Elle reçoit **trois fonctions** (lire, enregistrer,
  abandonner) plutôt qu'un service : la fenêtre du remplacement lui passe ses
  méthodes d'aujourd'hui (`substitutionDraft`, `saveSubstitutionDraft`,
  `abandonSubstitutionDraft`), et les faux de sa spec restent appelés. Elle
  lit le brouillon, l'applique, n'enregistre qu'**après** la lecture du bon
  **et** du brouillon, et seulement une saisie non vide, enregistre après la
  pause, recharge sur 409, abandonne, dit « Brouillon enregistré à … » et
  « Le bon a changé depuis ce brouillon ».
- **Les pauses** : `ADJUSTMENT_PAUSES`, dont `SUBSTITUTION_PAUSES` devient
  un alias (le même jeton) : la spec du remplacement le fournit toujours.
- **Le remplacement passe sur la brique, sans changer de comportement.**
  Critère : `substitution-dialog.spec.ts` vert **sans modification**. Si elle
  doit changer, le lot s'arrête et le dit — on ne réécrit pas le filet dans
  le lot qu'il garde.
- **« Des articles en plus »** : une ligne par article — la recherche dans
  le catalogue de la fenêtre du remplacement (`AdminCatalogService`), l'unité,
  la quantité, « Retirer la ligne » — et « Ajouter un article ». La SKU tapée
  à la main disparaît.
- **Corriger le livré** : la saisie d'aujourd'hui, ses écarts en brouillon
  (§ 2.2), « Repartir du bon ».
- Dans les deux : la simulation en direct, le bouton « Lire l'aperçu »
  disparaît ; « Proposer » est grisé tant que l'aperçu se recalcule, qu'il
  est refusé, ou que la saisie a changé depuis sa lecture ; « Abandonner le
  brouillon ».
- La liste des clôtures et la vue d'un payeur disent le geste du brouillon
  (§ 7).

### 4. Lots

| Lot | Contenu                                                                                                                                                                                                                                                                                                                                                                 | Touche        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| R1  | Le brouillon commun : formes et registre, commandes et requête communes, deux contrôleurs neufs, migration du CHECK et mapper, alias des contrats, `draftGestures` sur les deux lecteurs, l'engagement une fois par commande ; e2e des deux brouillons (concurrence, bon changé, brouillon vide jamais écrit) ; `substitution-draft.e2e-spec.ts` vert sans modification | API, contrats |
| R2  | Proposer depuis un brouillon (correction, complément), `DraftOfAnotherGestureError`, l'échec qui rouvre (§ 2.5, avec son test de régression, remplacement compris), la borne de la route ; e2e : refus, retrait et échec qui rouvrent ; complément à deux articles (§ 5) ; rejeu d'une intention scellée sans brouillon                                                 | API, contrats |
| R3  | `AdjustmentDraftSession`, `ADJUSTMENT_PAUSES`, le remplacement dessus, spec inchangée                                                                                                                                                                                                                                                                                   | back-office   |
| R4  | « Des articles en plus » : N lignes, catalogue, brouillon, simulation                                                                                                                                                                                                                                                                                                   | back-office   |
| R5  | « Corriger le livré » : écarts en brouillon, simulation, « Repartir du bon » ; la marque du geste dans la liste et la vue du payeur — **après** le commit du travail en cours sur `closures-tab.*` (une autre session, 2026-12-03)                                                                                                                                      | back-office   |
| R6  | La doc d'état (`le-pointage-et-les-rattrapages.md` : les gestes, la partie 2, « Au déploiement »), ce plan retiré                                                                                                                                                                                                                                                       | doc           |

R1 avant R2 ; R3 avant R4 et R5.

### 5. Le complément à N lignes — ce que R2 prouve

Le calcul est celui du complément de plusieurs lignes que le remplacement
fait déjà naître (`DeliveredSupplementPlacing.quote`, `prepareLocked`,
`placeLocked`, `tierQuantitiesOf`). Aucun test ne le prouve pour le geste
seul (`delivered-supplement.e2e-spec.ts` ne saisit qu'une ligne, vérifié le
2026-12-03). L'e2e de R2 :

- deux articles, dont un **absent** de la commande d'origine ;
- deux articles **à deux taux de TVA** (admis par Hugo, § 7) ;
- le palier de chacun sur **sa** quantité totale livrée ;
- la facture du mois : une ligne par article du complément, la base de
  chaque taux égale à la somme des bons ;
- **un second complément sur la même origine** (après un remplacement
  validé, par exemple) : **admis** — `DeliveredSupplementJudge` ne refuse
  qu'un complément d'un complément, et le lien `order_supplement.origin_order_id`
  n'est pas unique (constaté en R2, éprouvé par
  `delivered-supplement-lines.e2e-spec.ts`).

**Constat de R2, à décider par Hugo** : le palier d'un second complément
ne compte pas le premier. `tierQuantitiesOf` lit le bon remis de l'origine
plus la demande en cours, jamais un complément déjà validé
(`supplement-basis.ts`, `delivered-supplement-judge.ts`). Deux compléments
successifs du même article peuvent donc rester sous un palier que leur
somme atteindrait : le client paierait plus qu'une commande bien saisie.
C'est vrai depuis que le complément existe (remplacement puis article en
plus compris) ; ce plan ne le change pas.

### 6. Ce que `vitruve` a contredit (2026-12-03) — et ce qui est retenu

**Bloquant**

1. Le plan renommait les contrats et le jeton des pauses, et exigeait que
   l'e2e et la spec du remplacement restent inchangés : les deux importent
   les anciens noms. **Retenu** : les noms du remplacement restent, en alias
   (§ 2.1, § 3) ; le contrôleur du remplacement est gardé ; la brique reçoit
   des fonctions, pour que les faux de la spec restent appelés ; les deux
   specs unitaires des handlers sont dites réécrites.

**Sérieux**

2. La borne de 50 cassait la correction d'une commande de 51 à 100 lignes.
   **Retenu** : `MAX_ORDER_LINES` pour la correction.
3. Le brouillon de correction ne savait ni ranger un champ vidé, ni dire ce
   qu'est un brouillon vide, ni qui l'emporte sur un bon changé. **Retenu** :
   des écarts, `null` explicite, pas de brouillon vide, la règle du bon
   changé (§ 2.2), l'enregistrement après les deux lectures (§ 3).
4. La validation du corps passait au handler, contre le § 3 de CLAUDE.md, et
   le précédent cité (`readPayload`) relit une charge déjà validée et lève un 500. **Retenu** : un contrôleur par geste, chacun avec son `ZodBody`.
5. Un échec à l'exécution ne rouvre pas le brouillon. **Retenu** : § 2.5,
   remplacement compris.
6. Le retour arrière annoncé était impossible dans les faits, et le plan
   taisait la liste du mapper. **Retenu** : § 2.7, dit tel quel, et § 1
   corrigé.
7. La vue d'un payeur lit aussi les brouillons. **Retenu** : § 2.6.

**Mineurs, retenus** : l'engagement lu une fois par commande ; plus de route
`:gesture`, donc plus de question 404/400 ni d'`observed-cancellation` ;
la borne posée sur la route de proposition, pas sur le schéma qui relit les
propositions rangées ; l'e2e « refus qui rouvre » en R2 ; une erreur qui
nomme le brouillon d'un autre geste ; `draftGestures` aux valeurs des
propositions, toujours présent ; R5 attend le commit de `closures-tab.*`.

**Non vérifié, au premier geste du lot** : `intentSubject` (R2) ; un second
complément sur la même origine (R2) ; la facture à deux taux (R2).

### 7. Décisions de Hugo (2026-12-03)

1. **L'annulation reste sans brouillon** : son formulaire tient en un motif,
   une cause et une case.
2. **Un complément à deux taux de TVA est admis** dans une même proposition :
   c'est une commande comme une autre. L'e2e de R2 le prouve sur la facture.
3. **La marque nomme le geste** : « Brouillon : articles en plus »,
   « Brouillon : livré corrigé », « Brouillon : article remplacé ».

### 8. Hors de ce plan

- Le verrou « remplacement au prix d'origine, puis Corriger le livré »
  (`plan-prix-du-remplacement.md`, § 5) : inchangé, toujours à décider.
- L'avoir de l'équipe (`plan-avoir-de-l-equipe.md`).
