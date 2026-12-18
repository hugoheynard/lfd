# Plan — le retrait du jour sur stock, saisi par le commercial

> **État (vérifié le 2026-12-18)** : R1, R2, R2b et R3 bâtis et commités (`575fbb7b4`, `ced3c0af9`, `4977097c9`, `3bdec3b47`), poussés sur `dev`.
> L'e2e `test/commercial-shelf-pickup.e2e-spec.ts` est vert (8 cas), avec dix
> suites voisines (passation sur stock, Retrait immédiat, file du comptoir,
> suivi des BL). L'état est décrit dans
> [`jour-meme-sur-stock.md`](../../limites-de-commande/jour-meme-sur-stock.md)
> (§ 1, § 5, § 10, § 11) ; les écarts entre ce plan et le bâti sont au § 7.
>
> Demande de Hugo, 2026-11-29 : « le retrait immédiat, c'est vraiment le geste
> du comptoir, le client est devant. Là, c'est un geste pour que le commercial
> puisse, à la demande du client, passer en magasin récupérer — je pense qu'on
> doit mettre une heure. »
>
> **Hors de ce plan** : la commande **à produire** pour aujourd'hui (le réglage
> « jour même » et l'heure limite la refusent toutes deux, § 6), et la
> livraison du jour.
>
> **Pas de `vitruve`** (CLAUDE.md § 9 bis) : ni prix, ni TVA, ni mécanique
> d'encaissement nouvelle (le règlement reprend les règles en place), aucune
> migration, aucune frontière de sécurité déplacée, rien pour un runbook.
> Chaque affirmation sur l'existant a été ouverte le 2026-11-29.

## 1. En deux mots

Un client pro appelle le matin : « mettez-moi dix croissants de côté, je passe
à 16 h ». Aujourd'hui, le commercial n'a que deux choix, et aucun ne convient :

| Choix à l'écran                | Ce qu'il fait                                            | Pourquoi ça ne va pas                                           |
| ------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------- |
| « Retrait immédiat »           | sur stock, créneau en cours, **remise tout de suite**    | le client n'est pas là ; et le choix n'existe qu'au comptoir    |
| une date (commande programmée) | **à produire**, jugée par l'heure limite et le jour même | aujourd'hui est passé l'heure limite : refusée, même un vendeur |

Le plan ajoute un troisième geste : **« Retrait boutique sur stock »** (nom
décidé par Hugo le 2026-11-29). Le jour est **aujourd'hui, imposé et
prérempli** ; le commercial choisit le point et **l'heure** — un créneau du
point, ou « à partir de 16 h 00 ». La marchandise est **prise sur la vitrine**
de ce point au moment de la saisie (elle est mise de côté), et le client vient
la retirer à l'heure dite.

```mermaid
flowchart LR
  A["Le client appelle :<br/>je passe à 16 h"] --> B["Le commercial :<br/>Retrait boutique sur stock"]
  B --> C["jour : aujourd'hui, imposé<br/>point + créneau ou à partir de"]
  C --> D{"la vitrine du point<br/>couvre le panier ?"}
  D -->|non| E["refus : stock insuffisant<br/>(ou commande à produire, autre plan)"]
  D -->|oui| F["commande sur stock,<br/>la part est prise"]
  F --> G["accusé au client,<br/>avec son créneau"]
  G --> H["16 h : retrait au comptoir,<br/>geste normal"]
```

Ce que ça **ne change pas** : le prix (celui du client, comme toute saisie),
le règlement (au compte ou par lien, mêmes règles), la facture du mois. Elle
entre dans la file du comptoir sans rien bâtir ; ce qu'elle y dit se corrige
au § 3.4.

## 2. Ce qui existe déjà — et c'est presque tout

Le serveur sait déjà passer cette commande ; c'est l'écran qui ne la propose
pas.

| Ce qu'il faut                                 | Où c'est, déjà                                                                                                                                                                                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| une commande sur stock sans « immédiat »      | `staffSupplyOf` (`orders/domain/services/order-supply-rules.ts`) : `supply: "shelf"` sans raccourci donne `entryShortcut: null`                                                                                                                       |
| retrait, aujourd'hui, à un point              | `ensureSupplyFits` (même fichier), dans l'agrégat                                                                                                                                                                                                     |
| **une heure**                                 | toute commande en porte une : `fulfillment.window`, figée à la passation ; `ensureWindowChosen` refuse une commande sans créneau (Hugo, 2026-10-14 ; `orders/domain/services/delivery-window.ts`), `windowFitsPickup` une heure où le point est fermé |
| ni le réglage « jour même » ni l'heure limite | `ShelfCircuit.refusalFor` : la porte `counter` (toute saisie de l'équipe, `sameDayDoorOf`) est toujours ouverte (Hugo, 2026-11-26) ; une `shelf` ne passe pas par l'heure limite (`OrderDrafting.ensureCircuit`)                                      |
| la part prise, sous verrou                    | `ShelfCircuit.hold` : `ShelfStockLock` puis `ensureShelfStockCovers`                                                                                                                                                                                  |
| le stock vérifié, sauf réglage du point       | `passesWithoutStock` lit « vendre sans le stock reçu » (Réglages › Comptoir) pour toute saisie de l'équipe, comptoir ou commercial (`claim.byStaff`, décidé par Hugo le 2026-12-13 ; `shelfClaimOf`, `orders/domain/services/shelf-circuit.ts`)       |
| la trace, sans migration                      | `orders.supply = shelf` **et** `orders.entry_origin = commercial` : le Retrait immédiat est toujours `counter` (`isCounterEntry`) ; le couple désigne ce geste et lui seul                                                                            |
| l'accusé au client                            | `SendOrderPlacedMail` part pour toute commande dès que le règlement est décidé ; il ne distingue ni la marque ni l'origine                                                                                                                            |
| la modification                               | lignes et quantités, jugées sur le reste (`ShelfRevising`) ; le créneau peut changer, le point et la journée non (`ensureShelfKeepsRoute` ne regarde pas la fenêtre)                                                                                  |

## 3. Ce qui manque

### 3.1 Une heure à venir — côté serveur

Au comptoir, aucune heure n'est jugée : le client est devant
(`pickupLeftToday` rend `true` pour `counter`). Pour le commercial, le client
**viendra** : un créneau déjà fini est une erreur de saisie, et la commande
partirait aussitôt en « créneau dépassé » à la Supervision.

**Règle** : une commande sur stock saisie **hors du comptoir** demande un
créneau dont la **fin** est après maintenant (heure de Paris, horloge du
serveur). Un créneau en cours passe — le client peut arriver dans le quart
d'heure.

- Fonction pure `shelfSlotAhead(window, nowTime)` dans
  `orders/domain/services/shelf-circuit.ts`, à côté de `pickupLeftToday`.
- Appelée par la passation là où `ensureCircuit` appelle `shelf.ensureOpen`,
  pour une `shelf` dont l'origine n'est pas `counter`.
- Nouveau refus `ShelfSlotPastError` (`BusinessError`, 409,
  `orders.shelf.slot_past`), qui nomme le cas et la sortie : « Ce créneau est
  déjà passé : choisissez un créneau à venir. Si le client est au comptoir,
  passez par le Retrait immédiat. »
- L'estimation de la saisie le dit en avertissement, par le même prédicat
  (la figure de `stockShortfallOf`).
- En modification, **un créneau qui change** se juge pareil, pour tous : une
  `shelf` du comptoir est remise aussitôt et ne se modifie plus.

### 3.2 Le troisième choix — côté écran

Dans `acheminement-commande` (saisie du back-office), à côté de « Retrait
boutique » et « Livraison coursier » :

- **« Retrait boutique sur stock »**, proposé **hors du comptoir** (Q4) ;
- **le jour est imposé** : le choix pose la journée d'aujourd'hui et
  l'affiche sans sélecteur — « Jour : aujourd'hui, dimanche 29 novembre ».
  Le calendrier de la commande programmée n'apparaît pas ; pour un autre jour,
  on revient à « Retrait boutique » (une commande à produire) ;
- il pré-règle aussi : retrait, le point choisi (la présélection habituelle),
  et **aucune heure** — le commercial en pose une, de deux façons :
  - **un créneau** du point, parmi ceux **non encore finis** ;
  - **« à partir de » une heure** (`HH:mm`, préremplie au quart d'heure
    suivant) : la commande porte la fenêtre `{ start: <heure>, end: <fin de la
fenêtre d'ouverture du point qui contient cette heure> }`. Si les deux
    fenêtres du point (`proPickup`, `publicOpening`, `pickupWindows`) la
    contiennent, celle qui finit le plus tard. Une heure hors de toute
    fenêtre ne propose rien et le dit (« Le point est fermé à 21 h 00 »).
    Aucune forme de fenêtre nouvelle : `fulfillmentWindowSchema` porte déjà
    début et fin, `windowFitsPickup` l'accepte (la fenêtre tient dans une
    fenêtre du point), et la commande affichera « 16 h 00 – 19 h 00 » — le
    client peut venir de 16 h à la fermeture, ce qui est exactement ce qu'on
    lui a dit ;
- le stock du **point choisi** se lit par `loadShelf`, sous le droit de la
  saisie (`GET /admin/orders/shelf-stock/:siteId`, `b2b_place_order:write`,
  le même `DayShelfStock` que la passation), et le catalogue se réduit
  à ce qui reste (`immediateCatalogueOf`) — **jamais** avec « vendre sans le
  stock reçu », qui est un réglage du comptoir ;
- un point sans aucun reçu réceptionné aujourd'hui : le choix reste visible,
  le catalogue vide dit « Rien n'a été réceptionné à ce point aujourd'hui »
  (Q3) ;
- l'envoi porte `supply: "shelf"` **sans** `entryShortcut` ;
- le bouton reste « Valider la commande » : rien n'est remis.

`OrderEntryKind` (`immediate-pickup.ts`) passe de deux valeurs à trois, et les
`immediate: boolean` de `draft-payload.ts` (la commande envoyée, et l'état que
le brouillon traduit) deviennent cette nature ; chaque lecteur se relit
(`draftPretaxOf` écarte aujourd'hui le seul Retrait immédiat).

**Limite assumée** : le brouillon conservé ne garde pas la nature — il ne
garde déjà pas le Retrait immédiat (`draftPretaxOf`, « le brouillon ne garde
pas ce raccourci »). Une saisie reprise revient en commande programmée, et le
commercial rechoisit « Retrait boutique sur stock ». La garder demanderait une
colonne au brouillon : pas dans ce plan.

### 3.3 Le règlement au lien — dire la tenue

Une commande sur stock **au lien de paiement** non réglée est annulée au-delà
de `shelf_hold_minutes` (30 minutes par défaut, 120 au plus), et sa part
revient à la vitrine (`unsettledShelfOrderWhere`, qui couvre l'équipe depuis le
2026-11-02). Une commande **au compte** n'a pas d'intention de paiement et
n'expire jamais.

Pour « je passe à 16 h », le lien doit donc être réglé dans la demi-heure.
Le plan **garde la règle** (Q1) et l'écran la dit sous le choix du règlement :
« Par lien : à régler sous 30 min, sinon la commande est annulée et le stock
remis en vitrine. » Le pro sans crédit au lien suit déjà le réglage Q7
(`staffSettlementRefusal`, `sameDayProWithoutCredit`).

### 3.4 Au comptoir — la commande est là, mais elle se dit mal

**Elle apparaît dans la file du comptoir** sans rien bâtir : la file prend
toutes les commandes du jour qui ne sont pas des brouillons
(`expectedOnWhere`, `orders/infrastructure/handover-order.query.ts`), sans
regarder la marque ni l'origine. Elle tombe dans l'onglet de son point
(`siteId`), à son heure, et se remet par le geste normal (scan ou numéro).

**Ce qui ne va pas** : sa pastille dit « En préparation » toute la journée.
L'état de la file vient de `readyAt`, que seul le fournil pose
(`queueStateOf`, `handover/domain/services/queue-state.ts`) ; une commande sur
stock ne passe jamais au fournil, donc elle reste `expected`, que l'écran
traduit « En préparation » (`stateLabel`, `handover-shop/handover-queue.ts`).
Personne ne la prépare : la marchandise est dans la vitrine. Et la fiche
n'affiche pas l'avancement du sac (`bagReadiness` rend `null`, aucune fiche de
colis). Le Retrait immédiat n'a jamais eu ce problème : il est remis aussitôt.

**Et son retard serait mis sur notre compte.** Un client qui n'est pas venu
à la fin de sa fenêtre (tolérance comprise) est un retard « cuisine » dès que
`readyAt` est vide (`causeOf`, `supervision/handover-slots.ts` : « prêt avant
la fin du créneau : c'est le client ; sinon, c'est nous ») — la commande
sur stock tomberait dans « Nos retards » au comptoir et serait comptée chez
nous à la Supervision, alors que la marchandise était là depuis la saisie.
Ce défaut et celui de la pastille touchent **déjà** les commandes sur stock
qu'un client passe en ligne pour aujourd'hui (`jour-meme-sur-stock.md` § 5) :
la correction les couvre aussi.

Le risque est physique : le système a pris la part sur le stock de la
vitrine, mais **rien ne dit au comptoir de la mettre de côté**. La caisse de
la boutique, qui sert les clients de passage, ne connaît pas ce stock-là et
peut vendre les dix croissants avant 16 h.

**Ce que le plan fait — une préparation en boutique, par produit, cochée
d'office pour l'instant** (Hugo, 2026-11-29 : « un geste par produit de la
commande qui simulerait la préparation en boutique, all green pour le moment,
mais pour qu'on puisse développer le flow plus tard »).

Une commande fabriquée a deux étapes avant le comptoir, le four et le
colisage, lues sur la fiche de colis (`bagReadiness`). Une commande sur stock
en a **une**, la vitrine : chaque produit est pris dans la vitrine et mis dans
le sac. Le plan pose cette étape **par ligne**, avec la forme qu'elle aura le
jour où l'équipe la cochera au comptoir ; aujourd'hui, toutes les lignes sont
**préparées d'office à la saisie**.

```mermaid
flowchart LR
  subgraph aujourdhui["Ce plan"]
    S1["saisie"] --> P1["chaque ligne : préparée d'office<br/>à l'heure de la saisie"]
    P1 --> R1["commande Prête"]
  end
  subgraph plustard["Plus tard, non bâti"]
    S2["saisie"] --> P2["chaque ligne : à préparer"]
    P2 -->|"geste par produit<br/>au comptoir"| C2["ligne préparée"]
    C2 -->|"toutes"| R2["commande Prête"]
  end
```

- **Qui possède cet état** : le **retrait** (`handover`). C'est un état de
  comptoir, ce que le bloc stocke déjà et que personne d'autre ne sait
  (attestation, retenues ; `handover-queue.reader.ts`, « Ce que le retrait
  stocke »). Ni le fournil (la commande ne le traverse pas) ni le colisage (il
  ne voit que ce que le fournil publie).
- **La règle, pure, dans `handover/domain/services/`** :
  `shelfPreparationOf(lines, placedAt)` rend chaque ligne `{ prepared: true,
preparedAt: placedAt, by: "placement" }` et l'instant où la dernière l'a
  été. `by` vaut `"placement"` (d'office) ; il vaudra l'identifiant d'un
  membre de l'équipe quand le geste existera. **Aucune table, aucune
  migration** : rien n'est enregistré tant que rien n'est fait à la main.
- **L'état de la file en découle** : `queueStateOf` et `causeOf` lisent
  l'instant « prête » ; pour une `shelf`, c'est celui que rend la règle (la
  saisie), et non `readyAt`, que seul le fournil pose. La commande se dit
  donc **« Prête »**, et un client en retard est un retard du client — à la
  file du comptoir, à la Supervision et au compteur du cockpit
  (`get-cockpit-handovers.handler.ts`, qui juge avec `queueStateOf`). Un seul
  calcul, dans le domaine du retrait, appliqué par `HandoverQueueReading`
  (`toEntryView`) et par le cockpit.
- `HandoverQueueEntry` (`handover/channels/commerce/handover-queue.reader.ts`)
  gagne `supply: "planned" | "shelf"`, lu par `PrismaHandoverQueueReader` (le
  commerce, qui implémente le port) ; la vue du comptoir le porte, et la
  ligne montre une étiquette **« Sur stock »** à côté de la pastille.
- **La fiche** montre, à la place du rail four/colisage, un rail **« Vitrine
  : 3 / 3 »** et, par produit, la coche verte « Préparé d'office à la
  saisie ». Aucun bouton : la coche n'est pas un geste tant que le flux
  n'existe pas, et l'écran ne laisse pas croire qu'on peut la défaire.

**Ce qui reste vrai, et que la simulation ne règle pas** : « Prête » dit que
le système a compté la part, pas que quelqu'un a mis les croissants dans un
sac. Le risque de la caisse de la boutique reste entier jusqu'au geste réel.

**Le flux, plus tard (non bâti, écrit pour qu'il parte d'ici)** :

- une table du retrait, une ligne par (commande, article, unité) préparée,
  avec l'instant et la personne ; lue par un port étroit de `handover`,
  `CounterPreparationsReader`, par lot de commandes (la figure des
  attestations), et passée à la règle, qui ne coche d'office que ce qui n'a
  pas de ligne ;
- un réglage décide si la vitrine se prépare **d'office** (aujourd'hui) ou
  **au geste** — par point, sans doute ;
- le geste « Préparé » par produit, au comptoir, avec sa clé d'intention
  (`lint:intent-key-gestures`) et son fait ;
- une modification qui **augmente** une ligne la décoche ;
- l'avertissement au comptoir quand une commande sur stock arrive (Q5).

## 4. Les lots

| Lot     | Contenu                                                                                                                                                                                                                                                                   | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1**  | § 3.1 : `shelfSlotAhead`, `ShelfSlotPastError`, la garde à la passation, l'avertissement de l'estimation, la garde du créneau changé en modification                                                                                                                      | unitaire pur (fin passée, en cours, à venir, sans début) ; e2e `POST /admin/orders` d'un commercial : `shelf` à 16 h passe **avec le réglage « jour même » coupé**, part prise, `entry_origin = commercial`, aucun raccourci ; « à partir de 16 h » (fenêtre jusqu'à la fermeture du point) accepté ; créneau fini refusé ; stock insuffisant refusé ; un point « sans stock » laisse passer le commercial au-delà du reste, éteint il refuse |
| **R2**  | § 3.2 et § 3.3 : le troisième choix, le jour imposé, le stock du point choisi, les créneaux à venir et « à partir de », la mention de la tenue                                                                                                                            | specs des fonctions pures (`immediate-pickup.ts` : la fenêtre d'« à partir de » — dans une fenêtre, dans les deux, hors de toute, au bord de la fermeture ; `draft-payload.ts` : la charge envoyée pour chacune des trois natures) et du composant d'acheminement                                                                                                                                                                             |
| **R2b** | § 3.4 : `shelfPreparationOf` et l'instant « prête » d'une `shelf` dans `queueStateOf`, `causeOf`, la file et le cockpit ; `supply` dans la file du comptoir (port, adaptateur, vue) ; l'étiquette « Sur stock » ; le rail « Vitrine » et ses coches d'office sur la fiche | unitaire pur de `shelfPreparationOf` ; `queueStateOf` (une `shelf` non retirée : `ready`) ; `causeOf` et `inQueueView('late')` (une `shelf` en retard : le client, absente de « Nos retards ») ; spec du lecteur de file ; spec du rail sur la fiche ; e2e de la file : une `shelf` du commercial y est, dans l'onglet de son point, `ready`, marquée `shelf`                                                                                 |
| **R3**  | docs : `jour-meme-sur-stock.md` § 1 (une troisième porte au tableau), § 5 et § 10 (le nouveau refus) ; `commande-passee-par-l-equipe.md` ; ce plan devient doc d'état                                                                                                     | `pnpm gate doc-orphans`, `pnpm gate doc-references`                                                                                                                                                                                                                                                                                                                                                                                           |

## 5. Questions à Hugo — chacune avec ce que le plan fait sans réponse

| #      | Question                                                                                         | Sans réponse, le plan fait                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Q1** | Au lien, garder la tenue de 30 min, ou tenir le stock jusqu'au créneau, ou au compte seulement ? | garder la tenue et la dire à l'écran ; tenir jusqu'à 16 h laisserait un lien jamais payé geler la vitrine toute la journée                    |
| **Q2** | ✅ Tranchée par Hugo le 2026-11-29                                                               | « Retrait boutique sur stock » ; jour imposé et prérempli ; un créneau, ou « à partir de HH:mm » (§ 3.2)                                      |
| **Q3** | Un point sans reçu réceptionné : cacher le choix, ou le montrer vide ?                           | le montrer, avec la raison : le commercial comprend pourquoi, au lieu de chercher un bouton disparu                                           |
| **Q4** | Le comptoir doit-il aussi l'avoir (un client au téléphone pendant le service) ?                  | non : le comptoir a le Retrait immédiat ; l'y ajouter demanderait de choisir si « vendre sans le stock reçu » s'applique                      |
| **Q5** | Prévenir le comptoir quand le commercial passe une commande sur stock (cloche, son) ?            | non : l'étiquette « Sur stock » dans la file seulement ; l'alerte vient avec le geste par produit, quand la préparation ne sera plus d'office |

## 6. Ce que ce plan ne règle pas

**La commande à produire pour aujourd'hui** — le client veut un article qui
n'est pas en vitrine, ou qui n'est pas encore réceptionné (le réassort de
l'après-midi vaut 0 tant qu'il n'est pas reçu, `jour-meme-sur-stock.md` § 3).
Deux verrous la refusent à l'équipe aujourd'hui :

1. le réglage « jour même » des pros (`OrderPlanGate.ensureNotTooSoon`, porte
   `counter`, `sameDayProAllowed`), tant que le plan du jour n'est pas arrêté ;
2. **l'heure limite**, qui juge toute commande fabriquée, saisie de l'équipe
   comprise (`OrderDrafting.ensureNotTooLate`) : pour aujourd'hui elle est
   « fermée », et une dérogation n'ouvre que le rattrapage.

Elle demandera un geste nommé (un droit, un motif, une commande reçue « hors
plan »), sur le modèle de [`passer-outre-la-limite-d-un-produit.md`](../../limites-de-commande/passer-outre-la-limite-d-un-produit.md),
et la question de sa surtaxe — donc un plan à part, contredit par `vitruve`.

## 7. Écarts du bâti (2026-11-29)

Ce que le bâti a fait autrement que le plan, et pourquoi :

- **La file porte `fromShelf: boolean`, pas `supply`** (`HandoverQueueEntry`,
  `HandoverQueueEntryView`). Le retrait ne sait que « prise en vitrine, ou
  non » ; une marque neuve du commerce (le complément constaté après coup,
  `after_the_fact`, en cours sur un autre chantier) n'y change rien. Dans la
  vue, le champ est facultatif comme `siteId`, `transfer` et `round` (le
  serveur le rend toujours).
- **La règle du serveur rend un instant, pas des lignes** : `counterReadyAtOf`
  (`handover/domain/services/counter-readiness.ts`) dit qu'une commande prise
  en vitrine est prête à sa saisie ; la file et la Supervision en tirent
  « Prête » et l'imputation du retard. La coche par produit est dessinée par
  l'écran (`shelfPreparationOf`, `handover-shop/handover-detail/`) depuis les
  lignes de la fiche et cet instant. Le jour du geste réel, le serveur rendra
  la coche de chaque ligne, et les deux fonctions la liront.
- **L'adaptateur de la file lit `supply` lui-même**
  (`select: { ...HANDOVER_QUEUE_SELECT, supply: true }`) au lieu d'élargir
  `handover-order.query.ts`, que l'autre chantier modifie en même temps.
- **L'estimation rend le créneau fini en refus**, pas en avertissement : la
  garde est dans `OrderDrafting.ensureCircuit`, que l'estimation traverse, et
  tout `BusinessError` de la composition y devient un refus. C'est juste : le
  créneau ne se rejuge pas sous verrou, il est faux ou il ne l'est pas.
- **La garde ne vise que l'origine `commercial`** : le client en ligne garde
  la garde de sa porte (`pickupLeftToday`), le comptoir n'en a aucune.
- **Le choix est réservé à la saisie neuve** par une entrée
  `shelfOffered` d'`acheminement-commande` : la conversion d'un reliquat et la
  modification d'une commande montent le même composant et ne prennent pas en
  vitrine.
- **Le brouillon** : la nature n'est pas gardée (limite assumée, § 3.2), et
  le Total HT d'une prise en vitrine n'est pas gardé non plus
  (`draftPretaxOf`), comme pour le Retrait immédiat.
