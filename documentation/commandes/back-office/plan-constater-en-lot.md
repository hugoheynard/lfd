# Plan — constater plusieurs commandes d'un coup

📐 Plan du 2026-12-07, pas encore bâti. Demandé par Hugo le 2026-12-07 : dans
Commandes › « À constater », cocher plusieurs commandes et leur appliquer
**« Enregistrer le retrait »** (ou **« Enregistrer la livraison »**) en un
seul geste, par une **route groupée**. Le geste unitaire est décrit dans
[`le-pointage-et-les-rattrapages.md`](../../comptabilite/facturation/le-pointage-et-les-rattrapages.md)
(« Enregistrer le retrait », Partie 2 § 5). Ce plan n'en change pas la règle :
il l'applique à plusieurs commandes.

## Partie 1 — l'explication simple

### Ce qu'on fait aujourd'hui, et ce qui change

Aujourd'hui, chaque ligne a son bouton. Pour vingt commandes servies la
semaine dernière, l'équipe ouvre vingt fois la même boîte, choisit vingt fois
le même motif et valide vingt fois.

Demain :

```mermaid
sequenceDiagram
  actor C as Comptabilité
  participant E as Écran « À constater »
  participant S as Serveur
  C->>E: coche 12 commandes (ou « tout cocher »)
  E->>E: la barre d'action remplace le titre
  C->>E: « Enregistrer le retrait »
  E->>E: UNE boîte : motif, précision, jour et heure facultatifs
  C->>E: Valider
  E->>S: POST …/handovers (12 commandes, 1 motif)
  S->>S: chaque commande dans SA transaction
  S-->>E: 11 enregistrées, 1 refusée (avec la raison)
  E->>E: les 11 sortent de la table, la refusée reste cochée avec sa raison
```

### La question de Hugo : et si certaines ne passent pas ?

**Les bonnes s'enregistrent, les autres restent en place.** Chaque commande
est jugée et écrite **pour elle seule** : une commande refusée n'empêche pas
les autres. Le serveur rend une réponse **par commande** :

- **enregistrée** : elle quitte la table, comme après le geste unitaire ;
- **en cours** : un autre clic l'enregistre déjà au même moment ; l'écran
  relit la table, sans la garder cochée ;
- **refusée** : elle reste dans la table, **toujours cochée**, avec sous son
  numéro la raison du refus, la même phrase que le geste unitaire aurait
  montrée (« déjà retirée », « non réglée », « retenue au contrôle qualité »,
  « un manque attend la décision du superviseur »…). On corrige la cause et
  on relance sur ce qui reste coché.

Un bandeau résume : « 11 commandes enregistrées. 1 refusée : voir sous la
ligne. »

C'est le contraire du **pointage**, qui refuse le lot entier dès qu'un bon est
fautif. La différence est voulue : un pointage dit « cette facture est juste »
et n'a de sens que complet. Ici chaque retrait est un fait indépendant : la
commande A a été retirée, que la commande B le soit ou non.

### L'écran

- **Une colonne de cases** en tête de table, avec **« tout cocher »** dans
  l'en-tête. `fold-data-table` le fait déjà (`selectable`, `[(selected)]`,
  `selectionLabel`). Sa case d'en-tête coche **toutes** les lignes (fold-ng
  0.39.1 n'a pas de case désactivable par ligne) : l'onglet retire aussitôt
  les lignes non cochables de la sélection.
- **Les lignes « Par l'arrêt de sa tournée » ne se cochent pas** : le serveur
  les refuse dans ce geste, elles se rattrapent par leur arrêt. La table ne
  sait pas griser une case ligne par ligne : la sélection les écarte (une
  case cochée sur une telle ligne se décoche aussitôt) et la ligne garde son
  lien « Par l'arrêt de sa tournée ». Conséquence assumée : dès qu'une telle
  ligne est dans la table, la case d'en-tête reste à l'état partiel après
  « tout cocher ». La case désactivable par ligne se demande à fold, elle ne
  se bricole pas ici.
- **Une barre d'action** remplace le titre « Commandes à constater » tant
  qu'une ligne est cochée : « 12 commandes sélectionnées · **Enregistrer** ·
  Tout désélectionner ». Le libellé du bouton suit la sélection :
  « Enregistrer le retrait », « Enregistrer la livraison », ou « Enregistrer
  le retrait et la livraison » si elle mélange les deux.
- Les **boutons par ligne restent** : constater une seule commande ne doit
  pas demander de cocher.
- Sans le droit d'écrire (`canWrite()` faux), pas de cases ni de barre.

### La boîte

La même que le geste unitaire, avec en tête la liste des commandes visées
(repliable au-delà de cinq) :

- **le motif**, et la précision (obligatoire pour « Autre ») : un seul pour
  tout le lot ;
- **le jour et l'heure**, facultatifs, avec deux possibilités :
  - **laissés vides** (choix par défaut) : chaque commande est reçue **à son
    propre jour prévu**, « heure non connue », exactement comme le geste
    unitaire sans heure. C'est ce qui sert dans le cas courant (« tout ce qui
    a été servi la semaine dernière ») : douze commandes de six jours
    différents reçoivent chacune son jour ;
  - **remplis** : le même instant pour toutes. Ce choix n'est offert **que
    si toutes les commandes cochées ont le même jour prévu** ; sinon, les
    champs jour et heure n'apparaissent pas, et la boîte dit « chacune à son
    jour prévu ». Un instant d'un jour ne s'applique donc jamais par mégarde
    à une commande prévue un autre jour, ce qui déciderait de sa facture.
    Une commande dont la passation est postérieure à l'instant est refusée
    (refus existant), sans empêcher les autres.

### Ce qui ne change pas

Le geste unitaire, sa route et ses règles ; la trace d'un rattrapage, une par
commande ; la date de réception et la facture qui la
prend. Une commande constatée en lot ne se distingue pas d'une commande
constatée seule.

## Partie 2 — la technique

### 1. Où ça vit

Tout reste dans `lafoliecoffee/accounting/adjustments/`, à côté du geste
unitaire. Aucun canal neuf : on appelle les mêmes guichets
(`HandoverAdjustmentDesk`, `ObservedOrderRoundDesk`) que
`RecordHandoverAfterTheFactHandler`. Pas de migration.

### 2. Une seule mise en œuvre du geste

Aujourd'hui, la méthode privée `record` de
`record-handover-after-the-fact.handler.ts` porte tout le geste (motif jugé,
unité de travail, guichets, trace, `PointageFall.drop`, cloche, sceau). Elle
sort dans un **service applicatif** `HandoverAfterTheFactRecorder`
(fichier neuf, à côté des autres services de `application/services/`), avec
l'intention :

```ts
recordOnce(input: {
  orderId; staffUserId; intentKey; reason: AdjustmentReason; handedOverAt: Date | null;
}): Promise<string>  // l'identifiant du rattrapage
```

Le handler unitaire devient un appel à ce service. Son comportement ne
bouge pas ; sa spec se retouche **à la construction seulement** (le handler
reçoit le service au lieu de ses neuf dépendances), ses assertions restent. Le handler groupé l'appelle une fois par
commande. Ainsi, un handler n'en appelle pas un autre (§ 4 de `CLAUDE.md`), et
les deux gestes ne peuvent pas diverger.

### 3. La route et le contrat

`POST /admin/accounting/adjustments/handovers`, sous
`b2b_accounting_adjustments:write` comme la route unitaire. L'en-tête
`Idempotency-Key` est obligatoire (`@IntentKey()`).

Le contrat va dans `packages/contracts/shared/src/accounting-adjustment.ts`, à
côté de `recordHandoverAdjustmentPayloadSchema` :

```ts
recordHandoverBatchPayloadSchema = z.strictObject({
  orderIds: z.array(z.string().min(1)).min(1).max(HANDOVER_BATCH_MAX_ORDERS),
  reasonCode, reason, handedOverAt, // les mêmes champs que le geste unitaire
});

recordHandoverBatchResponse = {
  results: Array<
    | { orderId; outcome: "recorded"; adjustmentId: string }
    | { orderId; outcome: "refused"; message: string }
    | { orderId; outcome: "in_flight" }
  >;
};
```

`HANDOVER_BATCH_MAX_ORDERS = 50`. Chaque commande a sa propre transaction :
la borne protège la durée de la requête, pas un verrou. Un geste unitaire
prend 0,2 s à la médiane et 0,3 s au p95 (Sentry, sept jours au 2026-12-06,
mesure citée dans `plan-pointage-rapide.md`) : 50 commandes, c'est 10 à 15 s,
loin des ~100 s au-delà desquelles Cloudflare coupe une requête mandatée
(524). **L'écran découpe** une sélection plus large en appels successifs de
50, chacun avec sa clé, en montrant l'avancement (« 50 / 120 »).

Sur une coupure (réseau, 524, 5xx), le serveur a pu écrire une partie de
l'appel sans que l'écran le sache : l'écran **relit la table**, arrête les
appels restants, et dit « L'enregistrement s'est interrompu : les commandes
encore dans la table n'ont pas été enregistrées ». La clé n'est jamais
réutilisée pour un nouvel essai : la boîte se rouvre avec une clé neuve, et
les commandes déjà enregistrées sont refusées par la règle (« déjà
retirée ») si elles sont recochées.

Le statut HTTP est **200** dès que le lot a été jugé, même si toutes les
commandes sont refusées : le refus est dans `results`. Un **400** ne sert
qu'à un lot mal formé (vide, trop large, doublons retirés en silence) ou à
un motif invalide : le motif est jugé **une fois, avant toute commande**
(`AdjustmentReason.of`), et un motif refusé ne touche à rien.

### 4. Le handler groupé

`RecordHandoversAfterTheFactCommand` + handler, dans des fichiers séparés
(style commerce) :

1. le lot sans doublon, borné (`handoverBatchOf`, sur le modèle de
   `pointageBatchOf`) ; le motif jugé ;
2. **les commandes une à une, en série**, dans l'ordre reçu. Chaque
   transaction est celle du geste unitaire, avec ses verrous et leur ordre
   (la commande, puis la tournée par `rounds.observe`) : le lot n'en tient
   jamais deux de deux commandes à la fois, donc il n'ajoute aucun cycle avec
   le pointage ni l'émission ;
3. pour chacune, `recorder.recordOnce(…)` dans un `try` :
   - succès → `recorded` ;
   - **erreur d'intention** (`GestureInFlightError`, `IntentKeyReusedError`,
     `IntentAlreadySealedError` — les deux premières sont des
     `BusinessError`, la dernière une `TechnicalError`) → `in_flight`. Ces
     cas viennent d'un autre appel sur la même commande (double clic, appel
     relancé pendant qu'un premier écrit) : la commande est, ou sera,
     enregistrée par cet autre appel. Leurs messages, écrits pour un écran
     entier, ne s'affichent pas sous une ligne. Elles se testent **avant**
     la règle générale qui suit ;
   - **`AppError` métier** (`BusinessError`, `DomainError`,
     `ResourceNotFoundError`) → `refused`, avec le message de l'erreur, celui
     que le geste unitaire aurait affiché ;
   - **toute autre erreur** (`TechnicalError`, panne de base) → elle
     **remonte** et interrompt le lot. On n'avale jamais une panne en
     « refusée ». Les commandes déjà enregistrées le restent (elles ont été
     validées une à une) ; l'écran recharge la table et dit « Le lot s'est
     interrompu : les commandes encore dans la table n'ont pas été
     enregistrées ».
4. rend `results`, dans l'ordre reçu.

Pas de parallélisme : une seule connexion, des verrous pris un à la fois.

### 5. L'intention : un double clic ne double rien, un nouvel essai reprend

Le lot ne s'enveloppe **pas** dans une seule intention : `runSealed` scelle
dans la transaction de l'écriture, et il y a ici N transactions. Chaque
commande a **sa propre intention**, sous le **même nom de geste**
(`RECORD_HANDOVER_AFTER_THE_FACT_GESTURE`), avec une **clé dérivée** de la clé
du lot et de la commande : un UUID v5 (espace = la clé du lot, nom =
`orderId`). Il fait toujours 36 caractères, dans le `VarChar(64)` de
`gesture_intents.key`, et reste un UUID comme l'exige le contrat de la clé.

Ce que ça donne :

- **double clic / même lot relancé** : chaque commande déjà enregistrée rend
  son rattrapage gardé (`CREATED_ID_REPLAY`), rien ne se réécrit ;
- **commande refusée** : l'intention est rendue (`release`), donc le même
  lot relancé après correction la réessaie ;
- **même clé, autre motif** : `IntentKeyReusedError` sur chaque commande
  déjà scellée, rendu en `in_flight` ; l'écran ne le provoque pas, puisqu'il
  ne réutilise jamais une clé avec une autre saisie ;
- l'écran fabrique **une clé neuve à chaque ouverture de la boîte**, comme le
  geste unitaire.

⚠️ Une commande d'abord constatée seule (clé A), puis cochée dans un lot
(clé dérivée B), est refusée par la règle métier (« déjà retirée »), pas par
l'intention : le résultat est juste, et la phrase est celle du geste unitaire.

### 6. L'écran

Dans `commandes/rattrapages/unconfirmed-deliveries-tab/` :

- `selectable`, `[(selected)]`, `selectionLabel = numéro de commande` sur la
  `fold-data-table` ; un `computed` des lignes cochables (`!byStop`) ;
  « tout cocher » limité à elles.
- La barre d'action dans le slot `foldToolbar`, à la place de
  `fold-element-title` tant que la sélection n'est pas vide.
- `HandoverAdjustmentDialog` reçoit **une liste** de commandes au lieu d'une
  seule : le texte du jour par défaut (`receptionSentence`) dit « chacune à
  son jour prévu » quand il y en a plusieurs. Le service front gagne
  `recordHandovers(orderIds, payload)`.
- Au retour : relire la table (comme aujourd'hui après un geste), garder
  cochées les commandes refusées et poser leur message dans la note de ligne
  (le prédicat `rowNote` choisit les lignes refusées, le gabarit
  `rowNoteTpl` affiche le message), et afficher le bandeau de résumé.

### 6 bis. La cloche — une notice par lot

Chaque rattrapage sonne la cloche du back-office : la clé de la notice est
`${KIND}:${staff}:${intentKey}` (`adjustment-bell.ts`), et chaque commande du
lot a sa clé dérivée. **Un lot de 50 envoie donc 50 notifications** au public
de la comptabilité. Deux choix :

- **(a) assumé** : une notification par commande, comme si on avait cliqué
  50 fois ; rien à bâtir ;
- **(b) une notice résumée par appel** (« Hugo a enregistré 12 retraits
  après coup »), qui touche `AdjustmentBell` : le service de l'étape 2 prend
  un drapeau « ne pas sonner », et le handler groupé sonne une fois après le
  dernier commit.

**Décidé par Hugo le 2026-12-07 : (b).** Une notice par appel groupé, sonnée
après le dernier commit, seulement si au moins une commande a été
enregistrée. Elle nomme le nombre et les numéros (les cinq premiers, puis
« et N autres »), le motif, et renvoie vers « À constater ». Sa clé est
`accounting.adjustment:<auteur>:<clé du lot>` : un appel rejoué ne sonne
qu'une fois. Le geste unitaire sonne comme aujourd'hui.

### 7. Les tests

- **Domaine** : `handoverBatchOf` (vide, doublons, borne).
- **Application** (ports doublés) : un lot mêlé rend `recorded` / `refused`
  dans l'ordre reçu ; une `GestureInFlightError` rend `in_flight` ; une
  `TechnicalError` remonte et ne se range pas en
  `refused` ; un motif invalide ne touche à aucune commande ; une clé
  rejouée ne réécrit rien. Le handler unitaire garde ses specs telles
  quelles (la sortie du service ne doit pas les toucher).
- **E2E** (`test/…`, vrai Postgres) : trois commandes, dont une déjà
  retirée → deux retraits gravés, deux traces, la troisième refusée et
  intacte ; le même lot relancé → aucune trace de plus ; sans heure, chaque
  commande reçue à **son** jour prévu ; plus de 50 commandes → 400 ; sans le droit `:write` → 403.
- **Front** : la case d'en-tête ne coche pas les lignes « par l'arrêt » ; la
  barre remplace le titre ; une commande refusée reste cochée avec sa raison.

### 8. Lots

1. **Back** : extraction du service (le handler unitaire inchangé de
   l'extérieur), commande groupée, route, contrat, tests aux trois niveaux.
2. **Front** : sélection, barre, boîte au pluriel, résumé.

La doc d'état `le-pointage-et-les-rattrapages.md` gagne, au bâti, une ligne
dans « Commandes › À constater », la route dans « 4. Les routes » et le
handler dans « 5. Les gestes immédiats ». Ce plan disparaît ensuite.

### 9. Ce que ce plan ne fait pas

- Pas de lot pour « Constater l'annulation » : c'est une proposition à valider
  à deux, rare, et chaque cas se juge.
- Pas de lot pour les arrêts ouverts : un arrêt se constate sur sa tournée.
- Pas de file en tâche de fond : le lot est borné et suit la requête.
