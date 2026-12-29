# Le dossier de production du jour

Ce que contient le papier qui part au fournil, **d'où vient chaque
information**, et comment il part par e-mail. Il naît de l'arrêt du plan :
[`arret-du-plan.md`](arret-du-plan.md).
En mode prod, un produit à plusieurs postes figure sous chacun, marqué « étape »
ou « finit » : [`un-produit-sur-plusieurs-postes.md`](un-produit-sur-plusieurs-postes.md).

## En bref

Le paquet que le fournil reçoit pour une journée : un récapitulatif de ce qu'il
faut fabriquer, puis un bon par commande. Il se lit à deux endroits :

| Où                                                                                                                                                     | Ce que c'est                                                                                                               | Quand                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Aperçu à l'écran** — Prévisionnel › Dossier du jour (onglets Récapitulatif / Bons)                                                                   | une lecture, depuis les commandes **en direct**                                                                            | à tout moment                                                         |
| **Le PDF** — bouton « Imprimer le dossier », qui ouvre la fenêtre d'impression, `GET /admin/production/batch/:date/dossier.pdf`, et l'envoi par e-mail | **le papier**, depuis ce que l'arrêt a **figé**                                                                            | une fois le plan **arrêté** ; la fenêtre en imprime aussi des parties |
| **Le PDF provisoire** — la même fenêtre, avant l'arrêt                                                                                                 | un papier de travail, depuis les commandes **en direct**, tampon rouge « PROVISOIRE · 26/11 · tiré à 10:42 · #3 », sans BL | à tout moment avant l'arrêt ; jamais archivé ni envoyé                |

On n'imprime pas depuis le navigateur : le papier est toujours le PDF du
serveur.

Le PDF serveur ne bouge plus une fois tiré : il est archivé
(`<jour>/dossier-du-jour-v19.pdf`, `DOSSIER_LAYOUT_VERSION` dans
`day-dossier-pdf.ts`). Après un retirage qui ajoute des commandes, un second
dossier « complété » est archivé à côté
(`<jour>/dossier-du-jour-v19-retirage-<instant>.pdf`) ; l'original reste. Le
dossier ne porte **aucun prix ni total en euros** : le fournil fabrique, il ne
facture pas.

```mermaid
flowchart LR
  A[Arrêt du plan] --> F[Ce qui est figé : commandes, en-têtes, réassorts]
  F --> P[PDF du dossier, archivé au premier tirage]
  P --> M[E-mail aux destinataires]
  R[Retirage] --> P2[Dossier complété, archivé à côté] --> M
```

---

> **Rangement par poste.** En mode prod (réglage du fournil), la fiche et le
> dossier sont rangés par **poste** au lieu du rayon, avec la même mise en
> page : un poste prend la place d'un rayon, un produit sans poste reste sous
> son rayon, « à ranger ». Voir [`les-postes-du-fournil.md`](les-postes-du-fournil.md).

## L'impression pendant la journée

Le bouton « Imprimer le dossier » ouvre une **fenêtre**. On y choisit :

- les **parties** : couverture, totaux par rayon, calendriers par tranche,
  fiches de commande, BL, fiches de réassort, fiches de fonction,
  récupération de contenant ;
- les **rayons ou postes** : tous, ou une liste ;
- les **commandes** : toutes, celles **nouvelles ou modifiées depuis
  l'impression #N**, ou des commandes choisies une à une.

Chaque partie sort des mêmes dessins que le dossier entier. Quand on choisit
des commandes, chaque page dit « sélection : N commandes sur M » : la
couverture et les totaux ne comptent alors que celles-là (les réassorts
restent dans les totaux).

**Avant l'arrêt**, le papier est **provisoire** : tiré des commandes en
direct, chaque page porte en haut à droite un **tampon rouge encadré**
« PROVISOIRE », puis « 26/11 · tiré à 10:42 · #3 » (le jour du lot, l'heure de
Paris, le numéro d'impression de la journée), et le pied « Provisoire — plan
non arrêté ». Il n'a **pas de BL** : ils ne naissent qu'à l'arrêt, avec la
confirmation du plan. Il n'est ni archivé, ni envoyé. La fenêtre prévient quand
la journée a changé depuis la dernière impression.

**Après l'arrêt**, les BL naissent chez le commerce, en différé (quelques
secondes, jusqu'au passage suivant de la boîte d'envoi). Tant qu'il en manque
un, le dossier entier, ou un extrait qui demande les BL, est **refusé** :
« Les bons de livraison sont en cours de création : réessayez dans une
minute. » L'e-mail les attend de la même façon. Ensuite, la fenêtre imprime
des parties du dossier figé, sans bandeau. Un extrait n'est jamais archivé ; sans rien décocher, c'est le
dossier archivé qui sort.

**Le nombre d'exemplaires se règle pour la maison, et s'ajuste au tirage.**
Réglages › Production › Plan de production › Dossier du jour dit combien de fois chaque
document d'une partie sort, de 1 à 5 (par défaut un, et deux pour le BL).
Le dossier rangé à l'arrêt applique ces nombres, et la fenêtre d'impression
en part : à côté de chaque partie cochée, un champ permet de les changer pour
ce tirage seulement. Les copies d'un document se suivent (une fiche, ses
copies, puis son BL et les siens), si bien que le paquet se distribue sans
tri. Un tirage qui s'écarte des nombres de la maison est un extrait, jamais
rangé (`?copies=deliveryNotes:3,orders:2`, ou `copies` dans le corps d'une
impression provisoire). Un dossier déjà rangé garde les nombres de son
premier tirage, comme ses rayons.

**Chaque partie s'active ou se retire pour la maison** (décidé par Hugo le
2026-12-17). La carte « Parties et exemplaires » porte une case par partie :
décochée, la partie ne sort ni du dossier rangé à l'arrêt, ni de celui de
l'e-mail, ni de l'impression directe ; la fenêtre d'impression s'ouvre avec elle
décochée, et la recocher la sort pour ce tirage seulement (un extrait, jamais
rangé). Son nombre d'exemplaires est gardé. Un dossier réglé **sans BL** ne les
attend pas pour se tirer ; l'e-mail, lui, part toujours une fois les BL nés. On
ne peut pas tout retirer (`DossierWithoutPartError`). Un jour où les parties
gardées n'ont rien à dire (aucun contenant, aucun événement), la couverture sort
seule.

**Les retraits particuliers se règlent en fiches ou en tableau** (décidé par
Hugo le 2026-12-19) — voir « Le tableau des retraits particuliers » plus bas.

**La procédure de livraison se règle aussi** (décidé par Hugo le 2026-12-20).
Une livraison porte les consignes de son adresse, figées sur la commande à sa
passation : la note de l'adresse (« sonner au 2 ») et la procédure de
livraison, une liste d'étapes. Le bon de commande et le BL du dossier
impriment **toujours** la note, sous « CONSIGNES DE L'ADRESSE » ; la case
**« Imprimer la procédure de livraison »** (carte « Ordre du dossier »,
décochée par défaut) leur fait imprimer aussi les étapes, sous « PROCÉDURE DE
LIVRAISON », une par ligne : « 1. Titre — texte ». Les photos ne
s'impriment pas. Le fournil lit ce réglage et le transmet au dessin du BL
(`PlannedDeliveryNotesOptions.withDeliveryProcedure`) : le commerce ne lit pas
les réglages du dossier. Une fiche ou un BL tiré à l'unité hors du dossier
n'imprime que la note.

**L'ordre se règle aussi** (« Ordre du dossier ») :

- **« Classer les produits par ordre alphabétique »** — dans chaque catégorie
  (ou poste), et dans chaque sous-catégorie quand elles s'affichent. Décochée
  (par défaut) : la plus grosse quantité d'abord. L'ordre vaut pour les totaux,
  leur calendrier et l'aperçu à l'écran ; ni le prévisionnel, ni la fiche
  d'atelier, ni les lignes d'un bon de commande ne le suivent.
- **« Ordre des fiches de commande »** (décidé par Hugo le 2026-12-17) — par
  numéro de commande (par défaut), par heure prévue, par ordre alphabétique des
  clients, ou par heure prévue puis par client. L'heure est celle que la fiche
  imprime : le début du créneau, sinon sa fin ; une commande sans heure sort à
  la fin. Le nom est celui en tête de la fiche : un sous-compte se range sous
  son principal. Le bon de livraison suit sa fiche, et l'aperçu à l'écran suit
  le même ordre (`compareDossierSheets`, `@lfd/backoffice-contracts`).

Comme les exemplaires, ces réglages ne changent pas un dossier déjà rangé.
Ils vivent sur la ligne du rangement du fournil
(`production_display_settings.dossier_line_order`, `dossier_sheet_order`,
`dossier_calendar` pour les pages « par tranche horaire », `dossier_hidden_parts`
pour les autres parties, `dossier_delivery_procedure` pour la procédure de
livraison,
`PUT admin/production/settings/display`). Un tirage sans `?parts=` prend les
parties de la maison (`housePartsOf`, `day-dossier-selection.ts`) ; les nommer
toutes demande aussi celles que le réglage retire. La simulation du catalogue
ne lit pas ces réglages.

```mermaid
flowchart LR
  F[Fenêtre d'impression] --> Q{Plan arrêté ?}
  Q -- non --> L[Commandes en direct] --> P[PDF provisoire numéroté]
  P --> R[Impression #N gardée : version, heure, empreintes]
  Q -- oui --> G[Dossier figé] --> S[Parties choisies, sans bandeau]
```

## Partie technique

### La mise en page

Chaque page porte une **en-tête** : le logo, le titre de la page, « Lot pour le
lun. 26 oct. » à droite ; le pied porte le **numéro de page encadré**. Une
section qui déborde dit « (1/2) », « (2/2) » dans son titre. L'ordre :

1. **La couverture** — « Dossier de production du lundi 26 octobre 2026 », le
   lot compté, les commandes par acheminement, les rayons et leur total, les
   réassorts. Rien que les pages suivantes ne détaillent.
2. **Un rayon par page** — « Viennoiseries — total à produire ». Sous un
   produit, ses options additionnées sur les commandes (« dont 12 tranché »),
   puis sa part de réassort.
   **Suivi de son calendrier**, sauf réglage contraire — « Viennoiseries — par tranche horaire »,
   **tournée d'un quart de tour sur une feuille A4 portrait** : une vraie page
   paysage au milieu du dossier ferait poser la question du sens à
   l'impression (décidé par Hugo le 2026-11-02) ; on la lit en tournant la
   feuille. Les produits du rayon en lignes (avec
   leurs sous-catégories si le réglage est actif), les tranches horaires en
   colonnes (« avant 05:00 »…, puis « Dans la journée » et « Sans heure »), la
   quantité à sortir dans chaque case avec **une case à cocher**, et dessous
   ses options (« dont 6 tranché » : combien en préparer pour cette heure), le total du
   produit à droite et celui de chaque tranche en bas (pièces seules : un
   article au poids n'y est pas compté, et la page le dit). Seules les
   tranches que le rayon touche ont une colonne ; au-delà de six, chiffres,
   libellés et cases rétrécissent (jusqu'à 55 %), pour que dix colonnes du
   mode « calculé » tiennent sur la feuille. La règle est celle de la
   journée par tranche à l'écran : le total figé du produit, **réparti** par
   les tranches de la fiche d'atelier (`DossierDeadlinesReading`, même règle
   que la fiche : `trancheThresholdsBySku`), le reste
   en « Sans heure » — la somme d'une ligne est toujours le total. Des
   échéances qui dépassent le total ne répartissent rien, et la ligne le dit.
   Tranches illisibles : le dossier part sans calendrier, **non archivé** —
   sauf si le réglage retire ces pages : elles ne sont alors pas lues.
3. **Une fiche par commande** — « ORD-… — Fiche de commande ». L'acheminement
   s'écrit « Retrait <site> · pro / particulier » ou « Livraison · … », derrière
   le carré de la couleur de la commande (`OrderPrintColorsReader`).
   **Suivie de son BL de transport, en deux exemplaires par défaut** (non chiffré ; décidé par Hugo le 2026-11-25 ; le nombre se règle dans Réglages › Production), dessiné par le commerce par
   le port `PlannedDeliveryNotesReader` (`production/channels/commerce/`) : le
   premier BL non annulé, lu au tirage. **Le dossier arrêté porte toujours
   tous les BL** (décidé par Hugo le 2026-11-25), sauf ceux des commandes rangées au tableau des retraits particuliers : une commande dont le BL
   n'est pas encore né rend le tirage **non archivé** (journalisé « incomplet »),
   et le tirage suivant le refait ; un commerce muet laisse partir le dossier
   sans BL, non archivé de même. Une impression **provisoire** n'en porte
   aucun : les BL naissent à l'arrêt.
4. **Une fiche par réassort** — « Fiche de réassort ».
5. **Les fiches de fonction** des événements du jour
   ([`../evenements/les-evenements.md`](../evenements/les-evenements.md)) —
   par événement, un intercalaire « Événement : <nom> — fiches de fonction »
   qui liste les fiches et leurs pages, puis les pages des PDF déposés, dans
   l'ordre du rang, réduites pour tenir au-dessus du folio. Une page en
   paysage (`/Rotate` compris) est tournée d'un quart de tour pour occuper la
   feuille portrait, comme les calendriers : elle se lit en tournant la
   feuille (`turnToPortrait`, `platform/pdf/embedded-pdf.ts`). Les fiches
   **en vigueur au tirage** : une fiche remplacée sort dans sa version
   nouvelle au tirage suivant (retirage, extrait, provisoire) ; un dossier
   déjà archivé garde celle qu'il a imprimée. Lues par le port
   `EventFunctionSheetsReader` (`production/channels/events/`), que le bloc
   `events` implémente ; fusionnées par `pdf-lib` après le rendu `pdfkit`. Un
   PDF illisible prend une page « Fiche illisible : <nom> » à sa place ; des
   événements muets laissent partir le dossier sans les fiches, **non
   archivé**, et le pied le dit.
6. **La récupération de contenant** — la dernière page, « Récupération de
   contenant » (décidé par Hugo le 2026-12-06). Sur la fiche d'une adresse
   de livraison (fiche client › procédure de livraison), le commercial coche
   « Récupération de contenant » et dit le moment : **dans un créneau** (par
   défaut, « Récupération entre » deux heures), **à heure fixe** ou **avant
   une heure** (l'échéance), le jour même (par défaut) ou le lendemain. Un
   créneau finit après son début. C'est une consigne affichée seulement :
   elle ne change pas les tournées. À l'arrêt, le commerce la recopie dans
   le bon de chaque livraison (`OrderSheetDetails.crate` : mode, heure, fin
   du créneau, jour ; colonnes `crate_pickup_*` de `production_order`) ; la
   page liste les moments par jour puis par heure — « 14 h 00 – 16 h 00 »,
   « 14 h 30 », « avant 18 h 00 », écrits comme la fenêtre du bon — avec
   l'enseigne, la raison sociale et l'adresse
   (`apps/lfd-api/src/production/plan/domain/services/day-dossier-crates.ts`).
   Un lot sans contenant n'a pas cette page. Les exemplaires se règlent
   comme les autres parties.

   **Quand la consigne compte.** Elle se lit sur l'adresse **à l'arrêt du
   plan**, pas au passage de la commande :
   - une commande passée **avant** que la consigne soit posée la porte quand
     même, si la consigne est posée au moment de l'arrêt ; une commande
     passée **après** la porte de même ;
   - une consigne **retirée avant l'arrêt** ne sort pas, même pour une
     commande passée quand elle existait ;
   - une consigne **changée après l'arrêt** ne change pas le dossier figé ;
     les commandes qu'un retirage ajoute la lisent au moment du retirage ;
   - une livraison **rattachée à une adresse du carnet**
     (`orders.delivery_address_id`) prend la consigne de cette adresse.
     Une livraison qui ne l'est pas — les commandes passées sans personne,
     panier récurrent ou colonne planifiée, recopient l'adresse sans s'y
     rattacher (`unattended-order-placement.ts`) — la retrouve dans le carnet
     de **sa** société, par les lignes postales (rue, code postal, ville,
     sans casse ni espaces de bord :
     `apps/lfd-api/src/lafoliecoffee/orders/infrastructure/carnet-crates.ts`).
     Deux adresses du même carnet aux mêmes lignes : aucune consigne plutôt
     qu'une devinée. Une adresse libre, hors carnet, n'en porte jamais.

### Le tableau des retraits particuliers

Une commande de particulier qui vient chercher deux bûches au comptoir n'a pas
besoin d'une fiche et de deux BL. Au format **tableau**, elle tient sur une
ligne :

| Point de retrait | Heure | Client             | Téléphone      | Commande                            | Règlement | Retiré |
| ---------------- | ----- | ------------------ | -------------- | ----------------------------------- | --------- | ------ |
| Boutique Centre  | 09:30 | Durand<br>ORD-1042 | 06 12 34 56 78 | • 1 Bûche vanille<br>_Bougie 7 ans_ | À régler  | ☐      |

```mermaid
flowchart LR
  A[Arrêt du plan] --> Q{Particulier en retrait et format tableau ?}
  Q -- oui --> T[Une ligne du tableau de son point de retrait]
  T -- format tableau et BL --> N[Puis son BL, sans fiche]
  Q -- non --> B[Une fiche et son BL]
```

- **Le réglage.** Réglages › Production › Dossier du jour, « Retraits
  particuliers » : un bon par commande (`sheets`, le défaut), un tableau
  (`table`), ou un tableau et les BL (`table_and_notes`, décidé par Hugo le
  2026-12-29). Il vit sur `production_display_settings.dossier_public_pickup_layout`
  (`PUT admin/production/settings/display`, champ `dossierPublicPickupLayout`).
  Le tableau est la partie `pickupTable` du dossier, entre les fiches et les
  BL dans la liste des parties, avec ses exemplaires (un par défaut,
  `production_dossier_copy_settings.pickup_table`).
- **Qui y entre.** Une commande `clientele = public` **et** en retrait. Une
  livraison garde sa fiche (le livreur a besoin de l'adresse), un pro aussi,
  et une commande dont la clientèle est inconnue (figée avant la colonne).
  Elle reste comptée par la couverture et les totaux.
- **La page.** Une par point de retrait, portrait, titrée « <point de
  retrait> — retraits particuliers », derrière les fiches. Les lignes vont de
  l'heure la plus tôt à la plus tardive (sans heure en dernier), puis par
  client et par référence. L'en-tête des colonnes se répète sur chaque page ;
  une ligne ne se coupe pas entre deux pages, sauf plus haute qu'une page :
  elle continue alors, marquée « (suite) ». Les options s'écrivent sous
  l'article, la note du client en italique, un article au poids dans son
  unité. En bas, « À préparer pour ce point de retrait » additionne les
  produits (« Comté 1,25 kg · Croissant ×5 »). Ni QR, ni montant.
- **Le téléphone et le règlement** sont figés à l'arrêt
  (`OrderSheetDetails.customerPhone` et `settlement`) ; une commande figée
  avant ces colonnes laisse les cases vides.
- **Leurs BL** : au format « tableau et BL », ils suivent le tableau, dans son
  ordre, aux exemplaires réglés pour les BL. Au format « tableau », **pas de BL
  imprimé pour elles** (décidé par Hugo le 2026-12-19). Le BL
  naît quand même chez le commerce et reste consultable dans la commande ;
  seule l'impression saute. Le tirage (« BL en cours de création ») et l'envoi
  par e-mail (`DossierAwaitsDeliveryNotesError`) n'attendent que les BL des
  commandes dont le format imprime le BL (`sheetOrderIdsOf`, `day-dossier-selection.ts`).
- **Forcer l'autre format pour un tirage** : `?layout=sheets|table|table_and_notes` sur
  `dossier.pdf`, ou `layout` dans le corps d'une impression provisoire. Un
  tirage qui s'écarte du réglage est un extrait, jamais archivé ; un dossier
  déjà archivé garde son format. « Depuis #N » et les commandes choisies
  s'appliquent au tableau, avec la même empreinte par commande.

Code : `apps/lfd-api/src/production/plan/domain/services/day-dossier-pickup-table.ts` (le classement et le récapitulatif,
fonctions pures) et `apps/lfd-api/src/production/plan/domain/services/day-dossier-pickup-table-pdf.ts` (le dessin), branchés
dans `day-dossier-pdf.ts`.

À l'écran : le choix du format est dans la carte « Ordre du dossier »
(`dossier-content-card`) ; la partie « Tableau des retraits particuliers » est
dans « Parties et exemplaires » avec ses exemplaires, sans case « retirer »
(`pickupTable` n'est pas une partie retirable : le format seul l'allume) ; la
fenêtre d'impression la coche comme les autres et propose « Retraits
particuliers : comme le réglage / un bon par commande / un tableau / un tableau et les BL », qui
envoie `layout` (rien quand le tirage suit le réglage).

L'aperçu (Prévisionnel › Dossier du jour) a un onglet « Retraits
particuliers », présent dès qu'un particulier vient chercher sa commande : une
feuille par point de retrait, mêmes colonnes et même classement que le PDF
(`public-pickup-table.ts`, sur `compareDossierSheets`), récapitulatif « À
préparer » dessous. La fiche du lot (`ProductionBatchSheet`,
`GET admin/production/batch/:date`) porte pour cela `clientele`,
`pickupSiteId`, `customerPhone` et `settlement`, composés par les fonctions
mêmes de l'arrêt (`production-batch-sheet-extras.ts`) ; ces champs ne sont pas
sur `AtelierSheet`, contrat partagé. Le rangement servi
(`ProductionGroupingView.dossierPublicPickupLayout`) dit le format : en
`table`, l'onglet Bons ne montre plus ces commandes, comme le papier. Une
différence avec le papier : l'aperçu ne montre pas les options d'un article,
que la fiche du lot ne porte pas.

La fiche d'atelier (« ORD-… // Fiche de préparation », clé
`fiche-atelier-v2.pdf`) et le compte à produire (clé
`compte-a-produire-v2.pdf`) prennent le même cadre.

Les tableaux ci-dessous décrivent ce que chaque page dit.

### Le récapitulatif (couverture et rayons)

| Ce qu'on lit                                                                                                                                                                                        | D'où ça vient                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Lot pour le mercredi 7 octobre 2026 » (le jour de retrait/livraison), « N commandes (R en retrait, L en livraison) · P pièces » — une part à zéro ne s'écrit pas : « 3 commandes (3 en retrait) » | les commandes figées à l'arrêt (fournil, `production_order`)                                                                                       |
| Les rayons, dans l'ordre du catalogue                                                                                                                                                               | le **catalogue d'aujourd'hui**, lu au commerce au premier tirage (`ProductionArticlesReader`, sans les filtres de vente), puis figé dans l'archive |
| Par rayon, chaque produit : quantité, nom, SKU, nombre de commandes ; le plus gros d'abord, ou par ordre alphabétique (réglage)                                                                     | les lignes figées des commandes (quantité, nom et SKU copiés à l'arrêt)                                                                            |
| « Hors catalogue »                                                                                                                                                                                  | un SKU absent du miroir du catalogue (masqué, réservé ou retiré, il garde son rayon)                                                               |
| « Rayon inconnu »                                                                                                                                                                                   | la lecture des rayons a échoué : le dossier est servi quand même, **mais pas archivé**, pour qu'un tirage suivant ait les rayons                   |

### Un bon par commande

Triés par référence, sous le bandeau « LOT POUR LE MER. 7 OCT. · BON i/N » —
le jour où la marchandise est attendue, pas celui où on la fabrique.

| Ce qu'on lit                                                                    | D'où ça vient                                                                                              |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Enseigne en titre, raison sociale dessous                                       | commerce, `company.enseigne` et la raison sociale (sinon la personne ou son e-mail) — **figées à l'arrêt** |
| Retrait ou livraison, référence                                                 | la commande figée                                                                                          |
| Le point de retrait nommé, puis l'adresse ligne par ligne                       | commerce : l'adresse de livraison ou du point de retrait, selon le mode — **figée**                        |
| La fenêtre : « 7 h 00 – 8 h 30 », « avant 10 h 00 », ou « Sans heure convenue » | commerce, la fenêtre convenue de la commande — **figée**                                                   |
| Livraison : le contact sur place, ou « Aucun contact sur place »                | commerce : le contact convenu, sinon le détenteur du compte — **figé**                                     |
| « Signature exigée à la remise »                                                | commerce, l'exigence de la commande — **figée**                                                            |
| « Panier récurrent »                                                            | commerce : une commande issue d'un abonnement, non passée par le personnel — **figé**                      |
| Les lignes à préparer, avec une case « Fait »                                   | les lignes figées de la commande                                                                           |
| La note du client                                                               | commerce, la note de la commande — **figée**                                                               |
| « CONSIGNES DE L'ADRESSE » : la note de l'adresse livrée                        | commerce, figée sur la commande à la passation — **recopiée à l'arrêt** (`sheet_address_note`)             |
| « PROCÉDURE DE LIVRAISON », si le réglage est coché : « 1. Titre — texte »      | commerce, figée sur la commande à la passation — **recopiée à l'arrêt** (`sheet_delivery_procedure`)       |
| Le QR de colisage                                                               | calculé depuis la référence, si l'adresse du back-office est configurée                                    |

Une commande figée sans ces champs (journées les plus anciennes) garde un
rendu court — un seul libellé, la destination sur une ligne, « Pour HH:mm » —
et ce qui manque est omis, jamais deviné.

**Le numéro de révision** d'une commande révisée après l'arrêt
(`order_revision_notice`) n'est pas imprimé sur son bon.

### Le pied de chaque page

« Arrêté par Marie Dupont le mardi 6 octobre 2026 à 20:00 » — « Arrêté
automatiquement le … » pour l'arrêt automatique, « Arrêté le … » quand l'auteur
est inconnu —, puis « — complété par … le
… » après un retirage, puis le folio « x/N » (« 3/12 ») : toutes les pages du fichier sont
comptées, pages de suite, de BL et de fiches de fonction comprises — une feuille manquante se voit. Le jour de
la semaine est aussi dans les pieds de la feuille d'atelier et du compte à
produire (même formatteur). L'auteur de l'arrêt est **figé à l'arrêt** (`production_day.closed_by` : l'id de
la fiche, ou `auto-close` ; `closed_by_name` : son nom ce jour-là), et celui du
retirage au retirage (`retaken_by_name`) : le papier ne bouge pas si la fiche
est renommée. L'heure est **celle de Paris** : en UTC, un arrêt fait après
22 h ou 23 h s'imprimerait à la veille.

### L'impression provisoire et les extraits

| Route                                                  | Ce qu'elle fait                                                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET …/batch/:date/print-options`                      | l'état de la fenêtre : arrêté ou non, rayons ou postes, commandes, impressions du jour, `changedSinceLast`                                       |
| `POST …/batch/:date/provisional-print`                 | refusé après l'arrêt ; tire le PDF, le range au stockage (`<jour>/provisoire-<run>.pdf`), écrit l'impression, rend son id (`@IntentKey`, scellé) |
| `GET …/batch/:date/provisional-print/:id.pdf`          | sert ce PDF ; 404 qui nomme le cas si le rangement a échoué                                                                                      |
| `GET …/batch/:date/dossier.pdf?parts=&groups=&orders=` | après l'arrêt, un extrait du dossier figé, jamais archivé ; `groups` en paramètre répété                                                         |

- **`production.provisional_print`** : une ligne par impression — `run` (le
  `#`, `max + 1` sous `UNIQUE (service_day, run)`, rejoué sur conflit), la
  version du commerce (`public.day_change`, lue par le port
  `CommerceDayVersionReader` du canal `production/channels/commerce/`),
  l'instant, l'auteur (id de la fiche), les **empreintes** des fiches
  imprimées, les parties cochées et les fiches de fonction imprimées
  (`function_sheet_ids`) : la fenêtre dit, par tirage, qu'une fiche a été
  remplacée ou retirée depuis (`functionSheetsReplaced`), et liste les
  fiches en vigueur du jour (`functionSheets`, lues par
  `InForceFunctionSheetsReader`).
- **L'empreinte** d'une commande est un sha256 de ce qui s'imprime sur sa
  fiche. « Depuis #N » = commandes absentes de #N ou d'empreinte différente ;
  rien de changé est refusé (409) plutôt que d'imprimer une page vide. Les
  empreintes ne sont gardées que si les fiches de commande sont cochées.
- Les commandes en direct passent par la conversion de l'arrêt
  (`arrestPreviewOf`, `day/domain/entities/production-day.plan.ts`) : retraits
  écartés, mêmes instantanés que le dossier figé.
- Le droit est celui du dossier, `production_plan:read`.
- **Balayage** : `POST admin/production/provisional-prints/sweep`, posté par
  le cron juste après celui de `day_change`, retire les PDF puis les lignes
  des journées passées.
- Un extrait se sélectionne par `orderId` et par libellé de rayon ou poste ;
  une clé inconnue du dossier est refusée (400).

Reste : décider la durée de conservation de `printed_by` au registre RGPD
(`a-decider`), et afficher le message du serveur quand un extrait figé est
refusé (la fenêtre dit aujourd'hui un message générique).

### L'envoi par e-mail

**Il attend tous les BL.** L'arrêt est écouté par deux abonnés sans ordre
entre eux : le commerce fait naître les BL (`OnProductionDayClosed`), le
fournil envoie le dossier (`SendDossierOnDayClosed`). Avant d'envoyer, le fournil demande au
commerce les commandes encore sans BL (`DeliveryNotesBornReader`,
`production/channels/commerce/`) ; s'il en reste, il lève
`DossierAwaitsDeliveryNotesError` et la livraison du fait est rejouée
(30 s, puis le double, dix essais). Sans destinataire, rien n'attend.

Au retirage, le dossier complété (`SendDossierOnDayRetaken`) n'attend aucun
BL : ceux des commandes arrêtées sont nés avant l'envoi de l'arrêt, et les
arrivées du retirage ne sont pas confirmées par le commerce, donc n'en ont pas.
Le tirage auquel il en manque un n'est pas archivé, et le suivant le refait.

**Production › Réglages › Dossier du jour par e-mail** tient la liste des
destinataires (`production_settings`) :

- **le personnel**, choisi dans l'annuaire : son nom et son e-mail sont relus
  à chaque envoi — un changement d'adresse suit, une fiche suspendue ou sans
  adresse est sautée ;
- **une autre personne** : seul l'e-mail est requis ; prénom, nom et poste
  sont facultatifs. Sans nom, la liste rend `firstName` /
  `lastName` à `null`, le journal et l'alerte la disent « un destinataire
  externe » — jamais son adresse —, et l'e-mail la salue « Bonjour, ».

Une même adresse n'est inscrite qu'une fois (sans tenir compte de la casse,
personnel et externes confondus). Un retrait archive la ligne. Le journal
nomme la personne, jamais son adresse.

**Quand ça part** : à chaque arrêt du plan, manuel ou automatique, et de
nouveau après un retirage qui ajoute des commandes (« complété » dans
l'objet). Une réannonce, une clôture déjà dépassée par un retirage ou un
retirage déjà dépassé n'envoient rien : le dernier tirage envoie le sien.

**Ce qui part** : un e-mail par destinataire (gabarit `staff.production-dossier`,
`apps/lfd-api/src/mail/templates/production-dossier-mail.ts`), le PDF joint
(`dossier-du-jour-<jour>.pdf`).

- Objet : « Dossier de production — plan du mercredi 7 octobre 2026 » ; après
  un retirage : « Dossier de production complété — plan du mercredi 7 octobre
  2026 » (le jour de service, heure de Paris).
- Corps :

  > Bonjour Paul, _(« Bonjour, » sans prénom)_
  >
  > Le plan de production du mercredi 7 octobre 2026 a été arrêté par Marie
  > Dupont le mardi 6 octobre 2026 à 20:00. _(« arrêté automatiquement le … » ;
  > « arrêté le … » si l'auteur est inconnu)_
  >
  > Vous trouverez en pièce jointe le dossier à imprimer : un récapitulatif de
  > ce qu'il faut fabriquer, puis un bon par commande.
  >
  > En chiffres : 3 commandes — 2 en retrait, 1 en livraison — et 40 pièces.
  >
  > La Folie Coffee — Fournil

  Après un retirage, la deuxième phrase devient « Le plan du … a été complété
  par … le … : de nouvelles commandes ont été ajoutées à la fournée. », et
  « Ce dossier remplace le précédent. » précède la signature.

- Pied : « Cet e-mail part automatiquement à chaque arrêt du plan. Pour ne
  plus le recevoir, demandez à l'équipe de vous retirer des destinataires
  (Production › Réglages). »

**Une seule fois** : l'envoi est déclenché par un fait livré « au moins une
fois » ; une trace par (journée, instant de l'arrêt ou du retirage,
destinataire) est prise avant d'envoyer (`production.production_dossier_dispatch`),
et la même clé part chez Resend. ⚠️ Si la transaction est annulée après un
envoi, seule la clé Resend (environ 24 h) évite le doublon.

**En cas d'échec** : un destinataire refusé n'empêche pas les autres, et n'est
pas retenté ; une alerte (cloche + push, `production_count_stop`) nomme qui ne
l'a pas reçu. Journal : « Le dossier du … a été envoyé à N destinataires ».

### Où vit le code

- Contenu : `apps/lfd-api/src/production/plan/domain/services/day-dossier.ts`
  (récapitulatif, ordre) et `dossier-sheet-head.ts` (en-tête d'un bon).
- Mise en page : `day-dossier-pdf.ts`, sur la trousse `paper-pdf-kit.ts`.
- Calendrier par tranche : `day-dossier-calendar.ts` (la grille) et
  `day-dossier-calendar-pdf.ts` (la page paysage) ; le cadre d'une section en
  paysage, tournée sur une feuille portrait : `PaperPages.openLandscape`
  (`apps/lfd-api/src/platform/pdf/paper-pages.ts`).
- Archive et tirage : `application/services/production-paper.service.ts`
  (`dossierOf`).
- Ce que l'arrêt fige : le port `production/channels/commerce/day-orders.reader.ts`
  (`sheetDetails`), implémenté par
  `apps/lfd-api/src/lafoliecoffee/orders/infrastructure/prisma-day-orders.source.ts`,
  rangé par `production/day/infrastructure/production-order-sheet.columns.ts`.
- Envoi : `application/services/dossier-dispatch.service.ts`, abonnés
  `application/handlers/send-dossier-on-day-closed.handler.ts` et
  `send-dossier-on-day-retaken.handler.ts`, gabarit
  `apps/lfd-api/src/mail/templates/production-dossier-mail.ts`.
- Destinataires : `domain/entities/dossier-recipients.ts`, routes
  `http/production-dossier-recipients.controller.ts`.
- Écrans : `apps/lfd-backoffice-frontend/src/app/production/previsionnel/dossier-du-jour/`,
  `…/production/dossier-recipients-card/`.

## Reste à faire

- Le numéro de révision d'une commande n'est pas imprimé sur son bon.
- Si la transaction de l'envoi est annulée après un envoi, seule la clé
  d'idempotence de Resend (environ 24 h) évite le doublon.

> Plan de refonte de l’écran : [`plan-dossier-du-jour-tableau-de-bord.md`](plan-dossier-du-jour-tableau-de-bord.md).
