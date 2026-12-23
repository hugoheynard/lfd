# Le pointage et les rattrapages

> **Doc d'état, 2026-11-29.** Ce qui existe dans le code, vérifié en ouvrant
> chaque fichier cité ce jour-là. Elle couvre l'écran Comptabilité ›
> Rattrapages, le pointage qui retient la facture, les six gestes de
> rattrapage et leur validation à deux, le taux de commandes passées par le
> flux. Ce qui n'existe pas encore est dit comme tel, à la fin de chaque
> partie.

> ⚠️ **2026-12-15** : la page Comptabilité › Pointage est remplacée par
> **Commandes › À pointer**
> ([`plan-validation-finale.md`](../../commandes/back-office/plan-validation-finale.md)).
> Les écrans « par date » et « par clôture » décrits ici n'existent plus, et
> l'écran dit « valider » pour « pointer ». Les règles, elles, n'ont pas changé.

## Partie 1 — l'explication simple

### Le problème : un geste oublié bloque la suite

Une commande traverse une chaîne de gestes. Chacun est tapé par quelqu'un de
l'équipe, à un poste différent :

```mermaid
flowchart LR
  P["Commande passée"] --> A["Arrêt du plan<br/>le fournil produit"]
  A --> K["Colisage<br/>le bac est fait"]
  K --> M{"Comment part-elle ?"}
  M -->|retrait| CPT["Comptoir<br/>scan ou saisie"]
  M -->|livraison| TOU["Tournée<br/>remise à la porte"]
  CPT --> REM["Remise<br/>date de réception"]
  TOU --> REM
  REM --> SOL["Solde<br/>montant facturable"]
  SOL --> PT["Pointage<br/>vu par l'équipe"]
  PT --> FM["Facture du client"]
```

Quand un geste manque, la suite reste coincée, souvent sans bruit :

| Ce qui a été oublié ou mal saisi                                   | Ce que ça bloque                                                                   | Le geste qui le répare                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Le retrait au comptoir n'a jamais été scanné ni saisi              | pas de date de réception, donc pas de solde : la commande ne se facture **jamais** | « Enregistrer le retrait »                                                                     |
| Le livreur a remis sans scanner, et la tournée est rentrée         | l'arrêt reste ouvert pour toujours, la commande n'est ni remise ni facturée        | « Constater l'arrêt »                                                                          |
| La commande a été remise au comptoir alors qu'elle était au van    | l'arrêt de la tournée reste ouvert                                                 | « Constater l'arrêt » (déjà retirée)                                                           |
| Moins est parti que commandé, sans que personne le déclare         | le client est facturé de ce qu'il n'a pas reçu                                     | « Corriger le livré »                                                                          |
| Un article est parti en plus, hors commande                        | il n'est jamais facturé                                                            | « Des articles en plus »                                                                       |
| Un article a été remplacé par un autre (rupture, produit voisin)   | facturé au commandé, le remplaçant jamais facturé                                  | « Un article remplacé »                                                                        |
| La commande ne partira jamais : doublon, pas livrée, client absent | elle reste « prête » pour toujours et attend une facture qui ne viendra pas        | « Constater l'annulation »                                                                     |
| Une erreur est trouvée après la facture                            | la facture émise est gelée                                                         | **aucun** : l'avoir de l'équipe n'existe pas                                                   |
| Le retrait a été saisi, mais à la mauvaise heure                   | la date de réception est gelée                                                     | aucun, par décision ([la date de réception](../../commandes/la-commande/date-de-reception.md)) |

Les deux premières lignes sont les oublis du quotidien. Ce sont elles qui
gardent des commandes hors de toute facture.

### La règle d'or : on ne réécrit jamais le passé

Un rattrapage n'efface rien et ne modifie aucune ligne déjà écrite. C'est
**une écriture neuve**, qui porte deux instants :

- **quand c'est arrivé** : l'heure du retrait déclarée, le jour de réception
  de la commande d'origine, l'heure de la remise à la porte ;
- **quand on l'a écrit** : l'instant où la comptabilité fait le geste.

Cette écriture neuve fait bouger l'**état courant** comme si le geste avait
été tapé à temps : la commande prend sa date de réception, son solde, son bon
de livraison corrigé, et part sur la facture qui couvre ce jour (ou sur la
suivante, si celle-ci est déjà émise).

L'**historique** reste, et il dit que c'était un rattrapage :

- le retrait porte sa marque « enregistré après coup », son motif, et
  « heure non connue » si personne ne la connaît ;
- un bon de livraison corrigé prend une **nouvelle version**, l'ancienne reste
  lisible ;
- chaque rattrapage laisse une ligne dans une **trace** que rien ne modifie
  ni n'efface ;
- le journal garde le fait, la cloche a prévenu.

```mermaid
flowchart LR
  O["Le geste oublié<br/>mardi 9h, retrait non scanné"] --> R["Le rattrapage<br/>jeudi 15h, avec son motif"]
  R --> E["L'état courant<br/>reçue mardi, soldée mardi"]
  R --> H["L'historique<br/>marque après coup, trace, journal"]
  E --> F["La facture qui couvre mardi"]
  F --> X{"Déjà émise ?"}
  X -->|non| F1["Elle part dedans"]
  X -->|oui| F2["Elle part sur la suivante"]
```

**La facture émise est la frontière.** Un geste qui changerait un montant déjà
facturé, relevé ou prélevé est refusé, avec sa phrase : la sortie serait un
avoir émis par l'équipe, qui n'existe pas encore.

### Les écrans : Commandes, et Comptabilité › Pointage

Les rattrapages sont des gestes de la **commande**, le pointage un geste de la
**facture** (décidé par Hugo le 2026-12-06,
[`plan-rattrapages-dans-commandes.md`](../../commandes/back-office/plan-rattrapages-dans-commandes.md)).
Chacun vit là où on le cherche :

| Où                                           | Adresse                              | Ce qu'on y fait                                              |
| -------------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| Commandes › onglet « À constater »           | `/commandes/a-constater`             | enregistrer un retrait, constater un arrêt ou une annulation |
| Commandes › onglet « Rattrapages à valider » | `/commandes/rattrapages-a-valider`   | valider, refuser ; « Mes propositions » dessous              |
| la fiche d'une commande                      | `/commandes/:id`, ou en panneau      | le menu « Rattrapage », ou la proposition qui attend         |
| Commandes › statistiques                     | panneau de la liste                  | le taux « Passées par le flux »                              |
| Comptabilité › Pointage                      | `/comptabilite/pointage`             | pointer, par date ou par clôture                             |
| Comptabilité › Pointage › Restaurants        | `/comptabilite/pointage/restaurants` | pointer les restaurants maison                               |

- **Les anciennes adresses mènent toujours quelque part** :
  `/comptabilite/rattrapages?onglet=…` redirige vers la nouvelle place de
  chaque onglet, avec le client cherché (`legacyAdjustmentsRedirect`).
- **La vue, le jour et la recherche du pointage sont dans l'adresse**
  (`?vue=cloture` ; `?jour=AAAA-MM-JJ` ; `?client=…`) ; dans Commandes, la
  recherche est le `?q=` de la liste. Un rechargement ou un lien retombe sur
  la même vue.
- **La recherche de client** cherche l'enseigne ou la raison sociale, sans
  casse ni accent. « À constater » et le pointage filtrent leur liste. Les
  listes paginées la passent au serveur, avant la pagination (`q`) : les
  propositions par le nom du payeur que dit le commerce, les arrêts ouverts
  par le nom figé au départ de la tournée. Le compteur des rattrapages à
  valider ne suit pas la recherche.
- **Un numéro de commande ouvre sa fiche dans un panneau**, la liste ou le
  pointage restant derrière ; la fermer relit la liste.

#### Commandes › « À constater »

Les bons servis jusqu'à aujourd'hui **inclus** dont personne n'a enregistré le retrait : ceux du jour à acheminer y sont aussi (décidé par Hugo le 2026-11-30).
Les commandes pro **au compte** et celles **payées par carte** y sont : la facture
de l'une comme de l'autre attend le retrait. Enregistrer le retrait d'une
commande carte fait partir sa facture acquittée aussitôt.
Les commandes de **particuliers payées en ligne** y sont aussi : leur vente
attend le retrait, et porte le jour déclaré. Leur ligne dit le nom de la
personne (son e-mail à défaut), « Particulier » dessous, sans fiche de compte.
Une commande de particulier offerte, ou réglée à la caisse de la boutique, n'y
est pas : son retrait n'enregistre aucune vente
([`plan-factures-des-particuliers.md`](plan-factures-des-particuliers.md)).
C'est là que vit une commande qui ne partira jamais : elle n'est dans aucune
clôture, qui ne prend que des bons soldés ou remis.

- La table se lit sans carte autour, **tout ce qui attend à la fois**, sans
  découpe par mois : le compte de l'onglet est celui de la table (décidé par
  Hugo le 2026-12-06). Ses colonnes suivent la liste des commandes : Pour le,
  Mode, Client, Commande, Total HT, Actions.
- Elle se **trie par jour demandé** (le plus ancien d'abord, par défaut) **ou
  par client**, d'un clic sur l'en-tête.
- Les **arrêts ouverts** suivent sous la table, sur la même page.
- Chaque ligne dit le client : l'**enseigne en gras**, la raison sociale
  dessous (quand elle en diffère), puis un petit lien **« Voir la fiche »**.
  Le total commandé est **HT**, par la règle du bon imprimé.
- Une commande en retrait a son bouton **« Enregistrer le retrait »**.
- Une commande en livraison qui **n'a jamais été sur une tournée** (personne
  n'en a fait) a son bouton **« Enregistrer la livraison »** : le même geste,
  au jour déclaré.
- Une commande en livraison qui **a été sur une tournée**, même retirée
  ensuite, dit « Par l'arrêt de sa tournée » et fait défiler jusqu'aux
  arrêts ouverts, parce que son jour de réception doit être celui de la
  tournée.
- Toute ligne, retrait ou livraison, a aussi un lien discret **« Constater
  l'annulation »**, pour un doublon, une commande ni livrée ni remise par nous,
  un client absent, ou une autre raison (« Autre », précision obligatoire). La
  commande gardée d'un doublon se choisit parmi les autres lignes du même
  client.
- Une fois la proposition faite, l'écran dit « Proposée : une autre personne
  doit la valider. » et relit l'onglet, sans recharger la page : la ligne
  reste jusqu'à la validation, et dit **« Annulation proposée, à valider »** à
  la place du lien. Le serveur le sait (`proposalPendingSince`) : la ligne le
  dit aussi à la prochaine ouverture.
- **Plusieurs commandes d'un coup.** Avec le droit d'écrire, chaque ligne a
  sa case, et l'en-tête une case **« Tout sélectionner »**. Une ligne « Par l'arrêt
  de sa tournée » ne se coche pas : la table ne sait pas griser une case ligne
  par ligne, donc la sélection l'écarte aussitôt, et la case d'en-tête reste à
  l'état partiel quand une telle ligne est là. Une recherche n'envoie que les
  lignes cochées qu'elle montre. Les boutons par ligne restent.
- Tant qu'une ligne est cochée, une **barre d'action remplace le titre** :
  « 12 commandes sélectionnées », un bouton dont le libellé suit la sélection
  (« Enregistrer le retrait », « Enregistrer la livraison », ou « Enregistrer
  le retrait et la livraison »), et « Tout désélectionner ».
- Le bouton ouvre **la boîte en lot** : les commandes visées en tête (la liste
  se replie au-delà de cinq), **un seul motif** et sa précision pour tout le
  lot. Le jour et l'heure ne s'offrent que si **toutes les commandes ont le
  même jour prévu** ; sinon la boîte dit « Chacune à son jour prévu » et
  chaque commande est reçue à son propre jour, heure non connue — un instant
  d'un jour ne décide jamais par mégarde de la facture d'une commande prévue
  un autre jour.
- L'envoi part **par tranches de dix**, une à une, chacune avec sa clé
  d'intention fabriquée à l'ouverture de la boîte ; la boîte montre
  l'avancement (« 10 / 23 »), avec une barre et un indicateur qui tourne, et
  demande de garder la page ouverte. Dix plutôt que les 50 que la route
  accepte : l'avancement ne bouge qu'entre deux tranches. Chaque commande
  est jugée pour elle seule.
- Au retour, la table se relit. Les commandes **enregistrées** sortent ;
  celles qu'un autre geste enregistre déjà se décochent ; une commande
  **refusée reste cochée**, avec sous sa ligne la phrase que le geste unitaire
  aurait montrée. Un bandeau résume : « 11 commandes enregistrées. 1 refusée :
  voir sous la ligne. »
- Sur une **coupure** (réseau, délai, panne), les tranches restantes ne
  partent pas, la table se relit, et le bandeau dit « L'enregistrement s'est
  interrompu : les commandes encore dans la table n'ont pas été
  enregistrées. » Une boîte rouverte est une intention neuve ; une commande
  déjà enregistrée et recochée est refusée par la règle (« déjà retirée »).

#### Comptabilité › Pointage — par date, ou par clôture

Une bascule en tête de l'onglet, « Par date » (celle qui s'ouvre) ou « Par
clôture » (décidé par Hugo le 2026-12-03 : une bascule qui change la mise en
page, pas un onglet de plus). « Par clôture » est la liste décrite plus bas.

**Par date**, à gauche un mini calendrier du mois, à droite le jour ouvert —
aujourd'hui d'abord, ses flèches vers la veille et le lendemain, et
« Aujourd'hui » pour y revenir. Un clic sur une case ouvre ce jour ; les
flèches du calendrier changent de mois. Sous le titre du jour, la liste de
« Par clôture » réduite aux bons **reçus ce jour-là** : chaque clôture qui
les prendra, ses factures, et sous chaque facture ses bons du jour avec les
mêmes gestes. Les comptes « Bons » et « À pointer » d'une ligne sont ceux du
jour ; le verdict reste celui de la facture entière.

Chaque case du calendrier est **coupée en diagonale** :

| Moitié | Verte                                             | Rouge                                                                            | Neutre         |
| ------ | ------------------------------------------------- | -------------------------------------------------------------------------------- | -------------- |
| haut   | le jour a des bons reçus et aucun geste ne manque | une commande servie ce jour attend son retrait ou sa livraison (« À constater ») | rien de servi  |
| bas    | tous les bons reçus ce jour sont pointés          | il en reste au moins un — un bon à écart compte ici aussi                        | rien à pointer |

Sans recherche, les couleurs valent pour tous les clients. **Avec une
recherche de client**, elles ne disent que ses clients — enseigne ou raison
sociale, comme partout ; pour le haut, aussi le principal d'un sous-compte.
La recherche ne relit rien : le mois porte ses comptes payeur par payeur.

Ce que « jour » et « pointé » veulent dire (tranché le 2026-12-02) :

- **le jour d'un bon est son jour de réception** — la colonne « Reçu le ».
  Un bon sans date de réception n'est d'aucun jour pour le pointage : il vit
  dans « À constater », et colore le haut de son **jour de service** ;
- **un jour est entièrement pointé** quand tous ses bons que la facture n'a
  pas encore pris ont un pointage vivant, que le réglage « Le pointage
  retient la facture » soit allumé ou non ; un bon à écart ne se pointe pas ;
- **un bon déjà facturé n'a plus rien à pointer** : il ne compte pas.

⚠️ Le haut lit « À constater » toutes entités confondues, le bas l'entité
choisie : avec plusieurs entités émettrices, un geste manquant d'une autre
entité rougit le haut. Une seule entité aujourd'hui.

#### Par clôture

Ce qui part ensemble à chaque facture, et ce qui reste à pointer.

- En haut, l'entité (la liste n'apparaît que s'il y en a au moins deux) et
  la phrase du réglage : « Le pointage retient la facture : tout bon soldé
  qui n'est pas pointé retient la facture de son client, quelle que soit sa
  date. » ou « … est éteint : aucune facture n'est retenue faute de
  pointage. »
- Une carte par **clôture**, de cinq semaines en arrière à neuf semaines en
  avant, douze au plus (la page dit quand elle tronque). Chaque carte est
  titrée par l'instant où la facture part : « Dimanche 30 novembre, 23h55 ».
- Sous chaque clôture, ses factures, client par client, avec un badge :
  « Partira », « Sera retenue », « Retenue », ou « Reprise le … » ; le
  décompte « 9 bons à pointer avant le 30 novembre, 23h55 » ; et, pour une
  facture retenue, la phrase rouge de la date limite : « Facture retenue — à
  émettre avant le …, sinon ses livraisons partiront sur la facture
  suivante. »
- Chaque facture dit son client sur trois lignes : l'**enseigne en gras**, la
  raison sociale, puis comment elle se règle (« Prélèvement · mandat … », ou
  « mandat manquant », « Virement », suivi de l'engagement d'un organisme
  public) et « Voir la fiche ».
- **Tout se fait dans la liste, sans panneau** (décidé par Hugo le
  2026-11-30). Sous la ligne de chaque facture, ses bons, par date de
  réception : le bon, le jour soldé, le total, l'écart en mots (« Retiré,
  mais pas encore soldé », « Un arrêt de tournée est resté ouvert », « Un
  rattrapage proposé attend sa validation »…), le pointage (une coche verte et
  sa note, « À pointer », ou un tiret), et les gestes :
  - **« Pointer »** sur un bon, **« Pointer les N bons »** pour la facture,
    **« Dépointer »** sur un bon pointé. Un bon qui a un écart ne se pointe
    pas. **« Ajouter une note au pointage »** ouvre la note, qui part avec le
    pointage suivant de cette facture ;
  - dans la colonne « Rattrapages », sur un bon pas pointé et sans proposition
    qui attend : **« Constater l'annulation »** ; et, s'il est remis,
    **« Corriger le livré »**, **« Des articles en plus »**, **« Un article
    remplacé »**.
- Sous une facture retenue, la phrase rouge, ce qui la retient, et, une fois
  tout pointé à une clôture passée, **« Émettre la facture de cette
  clôture »**. Ce qui manque au client ou à l'entité pour facturer se dit dans
  un encadré orange sous la ligne.
- Au pied de l'onglet, pour qui a le droit d'écrire en Comptabilité,
  l'interrupteur **« Le pointage retient la facture »**.

#### Commandes › « Rattrapages à valider »

Les rattrapages d'argent proposés par quelqu'un et qui attendent qu'une
**autre** personne les valide. Le compteur de l'onglet dit combien attendent.
Dessous, « Mes propositions ».

- D'abord les validations restées « en cours » (une panne au milieu), avec
  « Recharger » et « Valider de nouveau pour l'achever ».
- Puis les propositions en attente, une carte chacune : le client, le geste et
  son motif, l'auteur et l'instant, un lien vers la commande, ce que le geste
  fera (avant, après, article par article), et pour une annulation, l'étape de
  l'atelier vue à la proposition et si le client sera prévenu.
- **« Valider »** (une confirmation en ligne) et **« Refuser »** (une note
  obligatoire). Sur sa propre proposition, « Valider » n'apparaît qu'avec le
  droit de valider ses propres rattrapages, et « Refuser » jamais : l'auteur
  retire.

#### « Mes propositions », sous les rattrapages à valider

Toutes les propositions de la personne connectée, décidées comprises, avec
leur sort en une phrase (« Validée : … », la note d'un refus, le message d'un
échec), et **« Retirer »** sur celles qui attendent encore.

#### Les arrêts ouverts, sous « À constater »

Les arrêts des tournées parties qui n'ont pas de sort (le même critère que
« Non remis » à la livraison), paginés, avec **« Constater l'arrêt »**.

#### « Revoir le bon remis » — un seul panneau pour le livré, les remplacements et les articles en plus

Le menu « Rattrapage » de la fiche et la ligne du bon au pointage ouvrent un
seul panneau, à la place des trois fenêtres d'avant (décidé par Hugo le
2026-12-14,
[`plan-revoir-le-bon-remis.md`](plan-revoir-le-bon-remis.md)).

- **Une ligne par article du bon remis** : un − / + sur le livré (jamais
  au-delà du commandé) et son écart ; « Remplacer » déplie dessous le
  remplaçant, sa quantité, et **l'article d'origine repris ou laissé au
  client** ; « Articles en plus » en bas.
- **Le motif** : un motif commun en tête, un **motif propre** par ligne
  altérée si besoin ; la trace et le journal gardent le motif de chaque ligne.
- **Un seul aperçu** du facturable, avant → après, calculé par le code de la
  facture. **L'ordre** : d'abord la correction du livré, puis les
  remplacements mesurés sur le bon déjà corrigé.
- **Le prix d'un remplaçant repris** : au prix d'origine ou du remplaçant ;
  **laissé**, le bon garde l'article et le remplaçant se facture à son prix.
  Au prix d'origine avec des articles en plus ou des laissés, la revue écrit
  **deux** compléments : la remise de plafond ne ramène que les remplaçants
  repris.
- **Un bon qui porte une remise de plafond figée ne bouge plus sa base** : le
  livré et un nouveau remplacement sont refusés, ici comme dans les anciennes
  fenêtres ; seuls des articles en plus et des remplacements laissés
  s'ajoutent encore.
- **Le panneau ne se ferme que par « Fermer » ou la validation.** La saisie
  s'enregistre au fil de l'eau (« Enregistré à 10h42 ») ; appliquer est un
  seul geste, pour tout le bon.
- **La reprise** : une commande qui a un brouillon d'un ancien geste (rouvert
  par le retrait d'une proposition) ouvre le panneau pré-rempli ; la revue ne
  clôt que les brouillons qu'elle a repris. Un brouillon ancien s'ouvre
  encore dans son ancienne fenêtre par « Reprendre : … ».
- **Le geste commercial** se pose sous chaque ligne, jusqu'à cinq par article
  ([`le-geste-commercial.md`](le-geste-commercial.md)).

#### Le menu « Rattrapage » de la fiche d'une commande

Dans la bande de tête de la commande (sous l'en-tête quand la fiche est en
panneau ou sous un compte). Il offre les gestes que le pointage offre sur la
ligne du bon : le droit d'écrire, une commande ni pointée ni sous une
proposition vivante, et une commande remise pour « Corriger le livré »,
« Des articles en plus » et « Un article remplacé ». « Constater
l'annulation » d'un doublon se fait depuis « À constater » ou la clôture, où
les autres bons du client se choisissent. Une proposition vivante remplace le
menu et mène aux rattrapages à valider. L'état vient de
`GET adjustments/orders/:orderId/adjustment-state`.

#### « Passées par le flux »

La part des commandes **passées par le flux** sans rattrapage, sur « Ce
mois-ci » (par défaut), « Le mois dernier » ou « Les 12 dernières semaines » ;
la courbe des douze dernières semaines ; et le détail par geste, par motif,
par mode et par règlement, toujours affiché.

Les statistiques de la liste des commandes ouvrent ce taux dans un panneau,
pour qui a le droit de le voir.

### La clôture et le pointage

**Une clôture**, c'est l'instant où se ferme la période d'un ou plusieurs
clients : leur facture part la veille, à 23h55. **Pointer** un bon, c'est dire
« vu par untel, tel jour, avec cette note ». C'est la seule chose que la page
possède : tout le reste appartient au retrait, à la livraison, au commerce.

Exemple : le Café Martin est facturé chaque semaine. Lundi 1ᵉʳ décembre est sa
clôture ; sa facture part dimanche 30 novembre à 23h55. Elle prendra ses neuf
bons de la semaine. Tant que l'un des neuf n'est pas pointé, la facture du
Café Martin est **retenue** ; celle des autres clients part.

```mermaid
flowchart TD
  B["Un bon soldé"] --> H{"Réglage allumé ?"}
  H -->|non| GO["La facture part"]
  H -->|oui| T{"Soldé<br/>ou porte un rattrapage ?"}
  T -->|non| GO
  T -->|oui| PT{"Pointé ?"}
  PT -->|oui| GO
  PT -->|non| RET["La facture du client est retenue"]
  RET --> D{"Pointé et émis<br/>avant sa clôture suivante ?"}
  D -->|oui| EM["« Émettre la facture de cette clôture »"]
  D -->|non| NX["Ses bons partent sur la facture suivante"]
```

- **Le réglage** « Le pointage retient la facture » s'allume et s'éteint à
  l'écran, sans déploiement. Allumé, **tout bon soldé** (et tout bon qui porte
  un rattrapage) est tenu d'être pointé, **quelle que soit sa date** : un bon
  soldé avant l'allumage retient la facture comme les autres (décidé par Hugo
  le 2026-11-30). L'éteindre : plus rien n'est retenu faute de pointage.
  L'instant du dernier allumage est gardé (`enabled_from`) et servi, mais ne
  borne rien.
- **Ce qui ne se pointe pas** : un bon qui a un écart (pas soldé, un reste à
  livrer, pas de date de livraison, illisible par la facture, un arrêt ouvert,
  une proposition qui attend). On règle d'abord l'écart, par son geste.
- **Pointer est tout ou rien** : si un seul bon coché a un écart, rien n'est
  pointé, et la phrase nomme chaque bon fautif. Un bon déjà pointé est ignoré.
- **La date limite** : une facture retenue doit être émise avant la clôture
  suivante du client, sinon ses livraisons partent sur la facture suivante.
- **« Émettre la facture de cette clôture »** relance l'émission de **toute**
  la clôture de l'entité : un autre client déjà pointé à la même clôture part
  aussi ; ce qui est déjà facturé ne repart pas. L'écran ne dit que ce qui est
  arrivé à ce client.
- **La chute du pointage** : un bon pointé qui change après coup (un
  rattrapage, un solde corrigé) perd son pointage tout seul. Il redevient « à
  pointer », et la facture le retient de nouveau. Personne ne facture un
  montant que personne n'a vu.
- **Une proposition qui attend retient la facture aussi**, réglage allumé ou
  non : la facture du client ne part pas tant qu'un rattrapage d'argent
  proposé sur l'un de ses bons n'est ni validé, ni refusé, ni retiré.

### Les six gestes, un par un

Deux gestes sont **immédiats** : ils ne déplacent pas d'argent, ils disent ce
qui s'est passé. Quatre sont des **rattrapages d'argent** : une personne
propose, une autre valide, et rien n'a lieu avant la validation.

| Geste                  | Où                         | Validation à deux | Ce qu'il change à l'argent                             |
| ---------------------- | -------------------------- | ----------------- | ------------------------------------------------------ |
| Enregistrer le retrait | À constater                | non               | la commande devient facturable, au jour déclaré        |
| Constater l'arrêt      | Arrêts ouverts             | non               | remise : facturable au jour de la tournée              |
| Constater l'annulation | À constater ; Pointage     | oui               | la commande sort de la facture ; carte remboursée      |
| Corriger le livré      | Pointage, sur un bon remis | oui               | le montant facturable baisse au livré                  |
| Des articles en plus   | Pointage, sur un bon remis | oui               | une petite commande de complément, sur la même facture |
| Un article remplacé    | Pointage, sur un bon remis | oui               | le livré baisse, le remplaçant entre, au prix choisi   |

Chaque geste demande un **motif** dans une liste fermée, et un texte libre
(400 caractères au plus) obligatoire pour « Autre ».

#### Enregistrer le retrait (ou la livraison sans tournée)

> Le Café Martin est venu chercher ses 40 croissants mardi à 9h. Le scanner
> était en panne, personne n'a rien saisi. Jeudi, la comptabilité voit la
> commande dans « À constater ».

- **Quand** : une commande en **retrait**, ou en **livraison jamais mise sur
  une tournée**, servie aujourd'hui ou avant, jamais remise.
- **La saisie** : le motif (« Geste non réalisé sur l'application staff »,
  proposé en premier, « Scan raté », « Livreur sans réseau », « Remis sans
  passer au comptoir », « Autre »), une précision facultative (obligatoire
  pour « Autre »), le jour et l'heure si quelqu'un les connaît.
- **Ce qui s'écrit** : un vrai retrait, à l'heure déclarée, avec la marque
  « enregistré après coup » et son motif. Sans jour ni heure, la commande est
  reçue **le jour prévu** : le retrait est daté du début de ce jour à Paris
  (jamais avant la passation) et dit « heure non connue » (décidé par Hugo le
  2026-11-30). La commande ne porte pas d'heure prévue, seulement son jour.
- **L'argent** : la commande prend sa date de réception, se solde, et entre
  dans la facture qui couvre ce jour, ou dans la suivante si celle-ci est
  déjà émise.
- **Refus courants** : une livraison qui a été sur une tournée (« par l'arrêt
  de sa tournée »), annulée, déjà retirée, non réglée, retenue au contrôle qualité,
  un manque qui attend la décision du superviseur ; une heure dans le futur
  ou avant la passation.

#### Constater l'arrêt

> La tournée de mardi est rentrée. L'arrêt du Café Martin est resté ouvert :
> le livreur a remis les croissants sans scanner.

- **Quand** : un arrêt sans sort, sur une tournée **partie** (rentrée ou non).
- **Quatre issues**, et l'écran ne propose que celle qui est vraie pour la
  commande (il la choisit d'office quand elle est seule) :
  - **Remise au client** : la remise s'enregistre après coup. Sans heure, elle
    est datée du **départ de la tournée** ; une heure déclarée n'est jamais
    avant ce départ ;
  - **Déjà retirée au comptoir** : l'arrêt se ferme, rien de plus ;
  - **Rapportée au dépôt** : l'arrêt se ferme, la décision « rapporter »
    s'écrit, la commande revient dans « à replacer » pour une prochaine
    tournée, et sa garde revient au retrait ;
  - **Commande annulée** : l'arrêt d'une commande déjà annulée se ferme.
- **L'argent** : une remise rend la commande facturable au jour de la
  tournée ; les autres issues ne touchent pas à l'argent.
- **Refus courants** : une tournée jamais partie (l'arrêt se retire au dépôt),
  un arrêt déjà clos, une issue qui ne dit pas vrai de la commande.

#### Constater l'annulation

> Lundi soir, la même commande a été passée deux fois. Les deux ont été
> produites. Mardi matin, l'équipe s'en rend compte.

- **Quatre causes** : « Ni livrée ni remise par nous », « Client absent »,
  « Doublon d'une autre commande », « Autre ». Un doublon nomme la commande
  **gardée**, du même payeur. « Autre » demande sa précision (décidé par Hugo
  le 2026-11-30) ; pour les trois autres, elle est facultative.
- **L'aperçu** dit, avant de proposer, ce que l'équipe n'a pas à déclarer : où
  en est la commande à l'atelier (« Pas encore produite », « Produite, pas
  colisée », « Colisée le … »), ce que deviendra la marchandise, et l'argent
  (ligne d'encaissement fermée, carte en attente close, montant remboursé, bon
  de fidélité).
- **La marchandise, selon le jour de service** (décidé avec Hugo le
  2026-11-29), jugé à la validation :
  - aujourd'hui ou à venir : **rendue à la réserve**, comme un retrait
    ordinaire du colisage ; la boutique ou le stock du jour la reprennent ;
  - passé : **mise de côté** : la réserve d'un jour passé ne sert plus.
- **Le client** n'est pas prévenu, sauf si l'équipe coche « Prévenir le client
  par e-mail ».
- **À la validation** : la commande est annulée au nom de l'auteur de la
  proposition, même déjà prête ou produite. Au compte, elle sort de la
  facture ; payée par carte, le reste est remboursé. « Client absent » annule
  la commande : elle ne compte pas comme une absence (« pas venu »), et elle
  n'est pas facturée.
- **Refus courants** : déjà retirée, déjà annulée, un brouillon, un
  remboursement en cours, déjà facturée ou engagée ; une commande sur une
  tournée (« Retirer de la tournée », ou « Décharger » d'abord), un bac chargé
  ou une tournée partie (constater l'arrêt d'abord) ; un doublon de lui-même,
  d'une commande annulée, d'un autre payeur, ou un doublon croisé.

**Où le trouver.** Une commande qui ne partira jamais n'est dans aucune
clôture, qui ne prend que des bons soldés ou remis : elle est dans **« À
constater »**, et c'est là que le geste s'offre, sur chaque ligne. La commande
gardée d'un doublon s'y choisit parmi les autres lignes du même client. Le
bouton existe aussi sur les bons d'une clôture ; sur un bon remis, il reçoit
le refus « Cette commande est déjà retirée : elle ne s'annule plus. »

#### Corriger le livré

> Le Café Martin a commandé 40 croissants. 36 sont partis. Personne ne l'a
> déclaré au colisage, le bon dit 40, la facture dirait 40.

- **Quand** : une commande au compte, **remise**, avec son bon remis.
- **La saisie** : chaque article de la commande, pré-rempli à sa quantité sur
  le bon remis, à corriger (jamais au-delà du commandé ; zéro s'il n'est pas
  parti), le motif (« Manque non déclaré au départ », « Autre »).
- **L'aperçu se lit seul** dès qu'une quantité s'écarte du bon, après une
  courte pause : le bon remis et le bon corrigé ligne à ligne, le facturable
  TTC avant et après. « Proposer » envoie exactement cet aperçu ; il est
  grisé tant qu'il se recalcule, qu'il est refusé, ou que la saisie a changé
  depuis.
- **Le brouillon** : comme celui d'« Un article remplacé » (ci-dessous). Il
  ne garde que les **écarts** au bon remis — un champ vidé y reste vide.
  Ouvrir la fenêtre sans rien changer n'en crée pas. Si le bon a changé
  depuis, les écarts sont rejoués sur le bon d'aujourd'hui : un article qui
  n'y est plus est nommé et son écart retiré, une quantité devenue
  supérieure au commandé reste saisie et la simulation attend.
  « Repartir du bon » abandonne le brouillon.
- **À la validation** : le bon prend une nouvelle version (la cause : corrigé
  après la remise), ses remises se recalculent sur le livré, le solde suit.
  La facture lit le bon. Refaire la correction remplace la précédente, qui
  reste lisible.
- **Refus courants** : pas remise, un reliquat (plusieurs envois), un autre
  règlement que le compte, une décision de départ incomplet déjà prise, un bon
  de fidélité, un devis de période en attente, déjà facturée ou engagée ; rien
  qui change, rien qui serait parti ; des articles en plus (c'est un autre
  geste).

#### Des articles en plus

> 40 croissants et 20 pains commandés ; 42 croissants, 20 pains et
> 3 chaussons livrés. Les 2 croissants et les 3 chaussons n'ont jamais été
> saisis.

- **Quand** : une commande au compte, remise, avec son bon remis et son solde
  posé au jour de sa réception.
- **La saisie, sur un seul écran** : une ligne par article — cherché dans le
  catalogue (la référence se tape à la main si le catalogue ne se lit pas),
  son unité, sa quantité —, « Ajouter un article » jusqu'à 50 lignes ; un
  même article ne se dit qu'une fois. Puis le motif, une fois pour le geste
  (« Article en plus non saisi », « Autre »). Un article absent de la
  commande d'origine s'ajoute comme un autre.
- **L'aperçu se lit seul** dès que les lignes sont complètes, après une
  courte pause ; « Proposer » envoie exactement cet aperçu.
- **Le brouillon** : comme celui d'« Un article remplacé » (ci-dessous).
- **Le prix** : celui **du jour de la passation** de la commande d'origine,
  puisqu'une commande bien saisie l'aurait été à ce moment-là, et :
  - chaque article au palier de **sa** quantité totale livrée (ici 42
    croissants, pas 2 ; 3 chaussons) : on ne facture jamais plus que si la
    commande avait été bien saisie. Les compléments déjà écrits sur la même
    origine (des articles en plus, un article remplacé) y comptent : six
    croissants livrés, deux en plus, puis deux encore se jugent sur dix
    (décidé par Hugo le 2026-12-03) ;
  - avec la **remise habituelle** du client (ses pourcentages de panier),
    rejouée comme sur un reliquat ; aucune promotion jugée à neuf ;
  - sans frais de port.

  Ces trois règles ont été tranchées par Hugo le 2026-11-29.

  **Sans tarif ce jour-là** pour un article (une variante tarifée depuis), le
  complément entier se chiffre **au prix d'aujourd'hui**, et l'aperçu le dit
  (« Au prix d'aujourd'hui : aucun tarif n'existait au jour de la commande
  d'origine ») ; le fait du journal porte l'instant réellement utilisé
  (décidé par Hugo le 2026-11-30).

- **À la validation** : une petite **commande de complément** naît, une
  ligne par article, déjà remise, au jour de réception de l'origine. Des
  articles à deux taux de TVA y entrent ensemble (décidé par Hugo le
  2026-12-03) : c'est une commande comme une autre. Elle a son propre bon, qui dit
  « remis », et part donc sur **la même facture** que l'origine. Elle
  n'apparaît dans aucune journée de terrain (comptoir, tournée, colisage) et
  ne déclenche aucun e-mail de passation.
- **Refus courants** : un complément d'un complément, pas remise, un reliquat,
  un autre règlement que le compte, un devis en attente, déjà facturée
  (« l'avoir de l'équipe n'existe pas encore »), un client servi au prix
  public, un article sans tarif ni ce jour-là ni aujourd'hui, un taux de TVA
  qui a changé depuis.

#### Un article remplacé

> 40 croissants et 20 pains aux raisins commandés. Rupture : 10 croissants
> ont été remplacés par 10 pains au chocolat, et 4 pains aux raisins par 4
> chaussons.

- **Quand** : les conditions du livré corrigé et de l'article en plus,
  ensemble.
- **La saisie, sur un seul écran** : une ligne par article remplacé (l'article
  parmi les lignes du bon remis et sa quantité, le remplaçant par le
  catalogue et sa quantité), avec une case **« Remplacement complet »** qui
  reprend tout ce que le bon porte de l'article (et la même quantité au
  remplaçant, s'il se vend dans la même unité) ; puis, une fois pour le
  geste, **le prix** (obligatoire, sans défaut) et le motif (« Article
  remplacé non saisi », « Autre »).
- **La simulation en direct** : dès que les lignes sont complètes, chaque
  changement relit l'aperçu après une courte pause, et l'écran montre sous la
  saisie ce que le bon perd, ce que le complément ajoute, la remise, et
  « Le client paie X → Y », ou le refus tel quel. **« Proposer »** envoie
  exactement cette simulation ; il est grisé tant qu'elle se recalcule,
  qu'elle est refusée, ou que la saisie a changé depuis.
- **Le brouillon**, le même pour les trois gestes à articles : la saisie
  s'enregistre au serveur après une pause, et se retrouve en rouvrant la
  fenêtre, sur n'importe quel poste. Un brouillon par commande et par geste,
  partagé par l'équipe ; il ne bloque rien. Une saisie vide n'en ouvre pas ;
  un brouillon qu'on vide s'enregistre vide. Si le bon a changé
  depuis (un autre rattrapage validé), l'écran le dit (« vérifiez les
  lignes »). Deux postes qui enregistrent en même temps : le second est
  refusé et rechargé. Proposé, le brouillon se clôt ; une proposition
  refusée, retirée ou en échec à la validation le rouvre. « Abandonner le
  brouillon » le ferme. La liste des clôtures marque « Brouillon : article
  remplacé », « Brouillon : livré corrigé » ou « Brouillon : articles en
  plus » la commande qui en a un vivant
  (ouvert, et commande pas encore engagée).
- **Ce qui se passe, en un seul geste** : le bon remis est corrigé (30
  croissants, 16 pains aux raisins), et les remplaçants entrent par **un**
  complément de plusieurs lignes, tarifé comme un article en plus.
- **Le prix** (décidé par Hugo le 2026-11-30), pour tout le geste :
  - **au prix de l'article d'origine** (`as_ordered`) : le client ne paie
    jamais plus qu'avant. La cible est la base HT que la facture du mois perd
    sur le taux des remplacés, calculée par le code même de la facture (le
    bon d'origine avant puis après la correction, passé par
    `simulateInvoiceDossier`). Si les remplaçants coûtent plus, **une**
    remise les ramène exactement à cette cible : la base de chaque taux, la
    TVA et le TTC de la facture restent les mêmes, au centime. Moins chers,
    le client paie moins. **Toutes les lignes ont alors le même taux** : la
    remise est une base HT sur un taux ;
  - **au prix de l'article de remplacement** (`replacement`) : le prix réel,
    sans plafond — le seul cas où le client peut payer plus qu'avant ;
  - une proposition rangée **avant** le choix du prix se valide comme
    alors (`legacy_ceiling`) : plafonnée à la baisse TTC du bon. Une
    proposition rangée avant les lignes (un seul article) se relit en une
    ligne, avec son empreinte d'intention d'origine.
- **Les bons et la facture le disent**, paire par paire : le bon d'origine
  porte « 10 × Croissant — remplacée par 10 × Pain au chocolat (BL …) », le
  bon du complément « En remplacement de … » et, s'il y a une remise,
  « Remplacement de 10 × Croissant, 4 × Pain aux raisins (CMD-…) — ramené au
  prix commandé : … HT ». La facture du mois garde les lignes du complément
  à part (elles ne se regroupent avec aucune autre), imprime la même phrase
  sous elles, et chaque complément a **sa** remise de document ; le
  Factur-X la nomme (BT-97) et cite le remplacement sur chaque ligne du
  complément (BT-127). Aucun montant ne change de place.
- **Refus courants** : ceux des deux gestes, plus un article absent du bon ou
  en quantité moindre (y compris cité sur deux lignes), un remplaçant égal à
  un article remplacé, un même remplaçant sur deux lignes (« additionnez les
  quantités »), **un remplaçant d'un autre taux que son remplacé** (on
  corrige le livré, puis on ajoute un article en plus). Au prix d'origine, en
  plus, chacun proposant « au prix de l'article de remplacement » : des
  lignes à deux taux (un geste par taux), la base d'un autre taux qui bouge
  (une remise fixe, un port répartis sur plusieurs taux), une cible nulle ou
  négative, une commande sans société (bon composé au TTC), plusieurs
  remises non réparties par taux. Le plafond d'hier refuse une baisse
  nulle.
- **Pas encore tenu** : un bon qui porte un remplacement au prix d'origine
  accepte encore « Corriger le livré » et un second remplacement, qui
  désynchronisent la cible (le verrou attend une décision,
  `plan-prix-du-remplacement.md`, § 5) ; le prix choisi n'est gardé que dans
  la proposition et le fait `order.supplement_recorded`, pas sur le lien du
  complément.

### Ce que la fiche, les bons et la facture disent d'un rattrapage

- **La fiche commande** (back-office) porte une carte « Rattrapage » :
  - sur un **complément** : la commande d'origine (lien), le geste, les
    paires remplacées, le prix choisi, la remise, le motif, qui a proposé et
    qui a validé. Son avancement se réduit à « Ajoutée après coup le …,
    livrée avec la commande ORD-48 », le retrait dit le jour sans heure, et
    l'acheminement « Avec la commande ORD-48 » ;
  - sur une **commande d'origine** : ses compléments (liens) et ses
    corrections du livré (en vigueur ou remplacée, motif, qui et quand).
- **Le bon d'un complément** dit en tête « Complément de la commande
  ORD-48 du 28 novembre, livré avec elle, ajouté après coup. »
- **Le bon d'origine rectifié** dit en tête « Bon rectifié le 30 novembre :
  il remplace la version précédente. » et, s'il a un complément, sur quel
  bon figurent les articles livrés en remplacement ou ajoutés.
- **La facture du mois** garde les lignes d'un complément à part, avec
  « Complément de ORD-48 » (ou « Remplacement de … ») sous elles ; le
  Factur-X le cite en BT-127. Aucun montant ne bouge.
- **Le motif interne** n'est jamais imprimé pour le client.

Dans le code : la lecture `OrderAdjustmentsReading`
(`orders/supplement/application/services/`) compose ce que chaque
propriétaire publie (`OrderSupplementLinksReader`, `OrderCorrectionsReader`,
`ApprovedProposalsReader`, reliés par `appBootstrap/wiring/lafoliecoffee/order-adjustment-readings.module.ts`) ;
la mention du bon est `note-adjustment-heading.ts` (`delivery-notes/`),
figée dans la version du bon ; la carte est `order-adjustment-card/`
(back-office), et la fiche partagée (`packages/b2b-ui`, `order-detail`)
prend `supplementOf`, côté staff seulement.

### La validation à deux

Les quatre rattrapages d'argent ne se font pas seuls **tant que le réglage
« Validation à quatre yeux » est allumé**. Une personne **propose** (elle voit
l'aperçu, elle choisit le motif), une **autre** valide. Rien n'a lieu avant la
validation.

**Le réglage** (Comptabilité › Pointage, à côté de « Le pointage retient la
facture », décidé par Hugo le 2026-12-14) :

- **allumé** — le comportement ci-dessous. La migration l'a posé allumé en
  production ; une ligne absente se lit allumée ;
- **éteint** — le bouton du geste dit « Appliquer » : la proposition s'écrit
  puis se valide aussitôt, par son auteur, avec le seul droit du geste. La
  trace le marque (« validation à quatre yeux éteinte »), la cloche « proposition
  neuve » ne sonne pas. Le bon corrigé perd son pointage comme après toute
  validation, et son auteur peut le repointer ; les quatre gestes suivent le
  réglage, « Constater l'annulation » comprise ;
- **jamais éteint avec le pointage** : éteindre l'un est refusé tant que
  l'autre l'est, sans quoi une correction partirait en facture sans être
  relue ;
- les propositions en attente quand on l'éteint restent en attente.

```mermaid
stateDiagram-v2
  [*] --> pending: proposer
  pending --> executing: valider
  executing --> approved: le geste a eu lieu
  executing --> pending: une panne, à revalider
  executing --> failed: le propriétaire refuse
  pending --> rejected: refuser, avec une note
  pending --> withdrawn: l'auteur retire
  approved --> [*]
  rejected --> [*]
  withdrawn --> [*]
  failed --> [*]
```

- **Qui propose** : qui tient le droit des rattrapages en écriture.
- **Qui valide ou refuse** : qui tient le droit de validation, et n'est pas
  l'auteur.
- **Valider sa propre proposition** : seulement avec un droit à part, fait
  pour une équipe d'une personne. La trace le marque, et la cloche dit
  « validée par son auteur, qui en tient le droit ». L'auteur ne refuse
  jamais sa proposition : il la retire.
- **Une seule proposition vivante par commande** (en attente ou en cours de
  validation). Tant qu'elle vit, la commande ne se pointe pas, ne reçoit pas
  d'autre proposition (l'écran masque les gestes), et la facture de son
  client est retenue.
- **Ce que l'auteur a vu** est gardé avec la proposition. À la validation, le
  geste se rejoue sur la commande telle qu'elle est ; si elle a changé (un
  prix, un total, ce qui a été encaissé), le geste refuse au lieu de faire
  autre chose que ce qui a été proposé.
- **Une panne au milieu** (le prestataire de paiement indisponible, une
  coupure) remet la proposition en attente : on revalide, et le geste déjà
  fait n'est pas refait. Un refus du propriétaire (« déjà retirée »…) la clôt
  en échec, avec son message.
- **Valider deux fois** rend « déjà validée », sans erreur.

### Le taux de commandes passées par le flux

La question : **quelle part des commandes est arrivée au bout sans qu'on ait eu
à rattraper quoi que ce soit ?**

- **Comptées** : les commandes dont le jour demandé tombe dans la période,
  sauf les brouillons et les annulées. Une commande annulée **par un
  rattrapage** compte quand même : elle a demandé un geste manuel. Un
  complément n'est jamais compté : son origine porte déjà le rattrapage.
- **Rattrapées** : au moins un rattrapage tracé.
- **En souffrance** : aucun rattrapage, mais pas encore remise, ou un arrêt
  resté ouvert ; ou une proposition qui attend.
- **Passées par le flux** : les autres. Une commande déclarée « pas venu » au
  comptoir est passée par le flux : c'est un geste normal.
- **Le taux** = passées ÷ comptées, arrondi à l'unité. Sans commande, pas de
  taux (jamais « 100 % »).
- **Depuis quand** : depuis le jour du déploiement de la mesure, gardé en
  base. Une période qui finit avant se lit « non mesurée ». Aujourd'hui n'est
  jamais compté : une commande du jour a encore le temps de passer.

### La trace et la cloche

- **La trace** : chaque rattrapage fait laisse une ligne (la commande, le
  geste, le motif, l'auteur, l'instant ; pour un geste validé, la proposition,
  le validateur, et s'il était l'auteur). Elle ne se modifie ni ne s'efface.
  Le taux se compte sur elle.
- **La cloche** du back-office :
  - chaque rattrapage fait (retrait, arrêt, geste validé) prévient qui tient
    le droit de **voir** les rattrapages, avec le motif et un lien vers la
    commande ;
  - chaque proposition neuve prévient qui tient le droit de **valider** ;
  - elle ne sonne qu'une fois le geste enregistré : un geste refusé ne
    prévient personne.
- **Le journal** garde chaque proposition et son sort, chaque pointage et sa
  chute, chaque changement du réglage, et les faits des gestes eux-mêmes.

### Qui peut quoi

Aucune migration n'accorde de droit : tout s'accorde à l'écran des rôles
(`/admin/staff-roles`).

| Droit                                            | Ce qu'il ouvre                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `b2b_accounting:read`                            | l'espace Comptabilité, sans lequel la page ne s'ouvre pas                                         |
| `b2b_accounting_adjustments:read`                | la page Rattrapages, ses listes, ses aperçus, la tuile, la cloche des rattrapages                 |
| `b2b_accounting_adjustments:write`               | enregistrer le retrait, constater l'arrêt, pointer et dépointer, proposer, retirer sa proposition |
| `b2b_accounting_adjustments_approval:write`      | valider et refuser les propositions des autres, la cloche des propositions neuves                 |
| `b2b_accounting_adjustments_self_approval:write` | valider sa propre proposition (avec le droit de validation)                                       |
| `b2b_accounting:write`                           | les interrupteurs du pointage et des quatre yeux, « Émettre la facture de cette clôture »         |
| `b2b_orders:read`                                | lire les articles et le bon remis d'une commande : « Corriger le livré », « Un article remplacé » |

Sans `b2b_accounting_adjustments:read`, la page est invisible, sans erreur.
**Une équipe d'une personne** a besoin du droit de validation **et** du droit
de valider ses propres rattrapages, sans quoi personne ne peut valider.

### Ce qui n'existe pas, ou pas encore

- **Un seul panneau pour revoir le bon remis, et la validation à deux en
  réglage** : décidé, pas bâti — [`plan-revoir-le-bon-remis.md`](plan-revoir-le-bon-remis.md).
- **L'avoir de l'équipe.** Une facture émise ne se corrige pas dans le système.
  Le sujet est mis de côté par Hugo le 2026-11-29 :
  [`plan-avoir-de-l-equipe.md`](plan-avoir-de-l-equipe.md).
- **Un doublon dont la commande gardée est déjà remise**, depuis « À
  constater » : la commande gardée ne se choisit que parmi les autres lignes
  de l'onglet, et une commande remise n'y est plus.
- **Les gestes d'argent ne valent que pour une commande au compte.** Une
  commande payée par carte ou réglée en boutique ne se corrige pas.
- **Un seul article** par geste à l'écran, saisi **par sa référence** (pas de
  liste du catalogue) ; la carte de « À valider » écrit les références, pas les
  noms.
- **Un remplacement entre deux taux de TVA** se fait en deux gestes.
- **Une mauvaise heure** sur un retrait déjà saisi ne se corrige pas, par
  décision ([`date-de-reception.md`](../../commandes/la-commande/date-de-reception.md)).

### Je veux… → où, quel geste

| Je veux…                                                   | Où                                                          | Le geste                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------- |
| voir ce qui part à la prochaine facture, client par client | Comptabilité › Pointage                                     | lire la clôture, chercher le client           |
| dire « vu, c'est bon » avant la facture                    | Pointage › la ligne du bon (note : « Ajouter une note »)    | « Pointer », ou « Pointer les N bons »        |
| revenir sur un pointage                                    | Pointage › la ligne du bon                                  | « Dépointer »                                 |
| voir si une commande est pointée                           | Commandes, et l'onglet Commandes d'un compte                | colonne « Pointée » : coche verte ou tiret    |
| faire partir une facture retenue, une fois tout pointé     | Pointage › sous la ligne de la facture retenue              | « Émettre la facture de cette clôture »       |
| arrêter de retenir les factures                            | Pointage, au pied                                           | éteindre « Le pointage retient la facture »   |
| enregistrer un retrait au comptoir jamais saisi            | Commandes › À constater                                     | « Enregistrer le retrait »                    |
| fermer un arrêt de tournée resté ouvert                    | Commandes › À constater, les arrêts ouverts                 | « Constater l'arrêt »                         |
| dire qu'il est parti moins que commandé                    | Pointage › la ligne d’un bon remis, colonne « Rattrapages » | « Corriger le livré », puis une validation    |
| facturer des articles livrés en plus                       | Pointage › la ligne d’un bon remis, colonne « Rattrapages » | « Des articles en plus », puis une validation |
| dire qu'un article a été remplacé                          | Pointage › la ligne d’un bon remis, colonne « Rattrapages » | « Un article remplacé », puis une validation  |
| annuler un doublon ou une commande jamais honorée          | Commandes › À constater                                     | « Constater l'annulation », puis validation   |
| valider ou refuser ce que les autres ont proposé           | Commandes › Rattrapages à valider                           | « Valider » ou « Refuser »                    |
| suivre mes propositions, en retirer une                    | Commandes › Rattrapages à valider, mes propositions         | lire le sort, « Retirer »                     |
| savoir si l'équipe suit le flux                            | Commandes › statistiques                                    | la carte du taux                              |
| corriger une facture déjà émise                            | —                                                           | n'existe pas (l'avoir de l'équipe)            |

## Partie 2 — la technique

### 1. Les blocs et les contextes

Chaque geste est écrit par le **propriétaire** du fait. La comptabilité
orchestre, garde la trace, les propositions et le pointage ; elle n'écrit ni
un retrait, ni un arrêt, ni un bon.

| Où                                          | Ce qu'il porte                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lafoliecoffee/accounting/adjustments/`     | la trace, les propositions et leur registre d'exécuteurs, le pointage et son réglage, la vue par clôture, le taux, la cloche, toutes les routes              |
| `lafoliecoffee/accounting/domain/services/` | les bloqueurs `order_not_pointed` et `adjustment_pending`, le marquage des bons sous le verrou de l'émission                                                 |
| `lafoliecoffee/orders/cancellation/`        | l'annulation constatée : `ObservedOrderClosure` (`preview`, `close`), son juge, ses refus                                                                    |
| `lafoliecoffee/delivery-notes/`             | le livré corrigé (`DeliveredCorrectionDesk`), le remplacement (`SubstitutionDesk`), la version du bon, le solde corrigé (`OrderBillingCloser.correctLocked`) |
| `lafoliecoffee/orders/supplement/`          | le complément (`DeliveredSupplementDesk`), sa tarification datée, le port `DeliveredSupplementPlacing` que le remplacement appelle                           |
| `handover/channels/commerce/`               | `HandoverAdjustmentDesk`, déclaré et implémenté par le retrait : le retrait enregistré après coup                                                            |
| `delivery/channels/commerce/`               | `StopAdjustmentDesk` (constater l'arrêt), `OpenStopsReader`, `OpenStopOrdersReader`, `OrderLiveStopReader`                                                   |
| `delivery/channels/handover/`               | `DeclaredHandoverAttestor` : la livraison demande au retrait d'attester une remise constatée à l'arrêt                                                       |
| `packing/channels/commerce/`                | `PackingWithdrawalDesk.closeUndelivered` et `UndeliveredClosurePreviewReader` : la feuille d'une commande qui ne partira jamais                              |

Les liaisons de ports vivent dans `appBootstrap/` (par exemple
`apps/lfd-api/src/appBootstrap/wiring/handover/commerce-handover-adjustment.module.ts` et
`apps/lfd-api/src/appBootstrap/wiring/packing/delivery-note-planning.module.ts`).

### 2. Les tables et leurs invariants

Toutes dans le schéma `public`, sauf mention. Aucune n'a de clé étrangère vers
un autre bloc ; les identifiants de commande y sont opaques, sauf là où la
table appartient au commerce.

| Table                                | Ce qu'elle tient                                        | Invariants (en base)                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `accounting_adjustment`              | la trace : une ligne par rattrapage fait                | ajout seul (déclencheur `accounting_adjustment_append_only`) ; une ligne par auteur et clé d'intention ; geste et motif dans des listes fermées ; `proposal_id`, `approved_by_staff_id`, `self_approved` ensemble ou absents ; `self_approved` vrai si et seulement si validateur = auteur ; les quatre gestes d'argent ne se tracent que validés ; `proposal_id` unique |
| `accounting_adjustment_proposal`     | les propositions                                        | geste et sort dans des listes fermées ; chaque geste a SA liste de motifs ; `executing_*` présents en `executing` seulement ; un sort décidé porte auteur et instant ; un refus porte sa note, un échec son message ; une validée porte sa trace et son `result` ; une seule vivante par commande (index unique partiel `accounting_adjustment_proposal_live_unique`)    |
| `accounting_adjustment_measure`      | le jour de mesure du taux                               | une seule ligne (`id = 'measure'`), posée par sa migration à `now()`                                                                                                                                                                                                                                                                                                     |
| `order_pointage`                     | les pointages                                           | ajout seul : un pointage se retire **une fois** (`retracted_*`), le reste ne bouge pas ; un seul vivant par commande (index partiel `order_pointage_live_unique`) ; retiré à la main par quelqu'un (`staff`), tombé tout seul par personne (`adjusted`, `settlement_corrected`) ; note de 500 caractères au plus                                                         |
| `order_pointage_hold`                | le réglage « Le pointage retient la facture »           | une seule ligne (`id = 'pointage'`) ; absente ou éteinte : rien n'est retenu                                                                                                                                                                                                                                                                                             |
| `handover.order_handover` (colonnes) | la marque d'un retrait après coup                       | `recorded_after_the_fact_at` et `after_the_fact_reason` ensemble ; motif non vide ; `handed_over_time_known = false` seulement après coup ; l'heure du retrait jamais après son enregistrement                                                                                                                                                                           |
| `delivery.stop_decision` (colonnes)  | la décision « rapporter » d'un arrêt constaté           | source `adjustment` ; seule source à naître sans signalement ; elle porte toujours son auteur                                                                                                                                                                                                                                                                            |
| `orders` (colonnes)                  | la cause d'une annulation constatée, la commande gardée | cause dans `not_delivered_by_us`, `customer_absent`, `duplicate` ; commande gardée présente si et seulement si doublon ; jamais elle-même ; cause seulement sur une annulation du staff ; `orders_after_the_fact_shape` : un complément est saisi par le staff, port offert, jour demandé, rien à encaisser en ligne                                                     |
| `delivery_note_correction`           | ce qui est vraiment parti d'une commande remise         | `departing` est un tableau non vide ; motif fermé ; une seule correction vivante par commande (index partiel `delivery_note_correction_live_unique`) ; la refaire écrit une ligne qui nomme l'ancienne (`replaces_id`, unique), l'ancienne ne reçoit que `replaced_at` ; `proposal_id` unique                                                                            |
| `delivery_note_version` (cause)      | la version figée d'un bon                               | la cause `corrected_after_handover` entre dans la liste                                                                                                                                                                                                                                                                                                                  |
| `order_supplement`                   | le lien d'un complément à son origine                   | `kind` = `supplement` ou `substitution` ; les colonnes du remplacement (`replaced_*`, `correction_id`) toutes présentes pour un remplacement, toutes absentes sinon ; `correction_id` unique ; une commande `after_the_fact` a son lien au COMMIT et un lien ne vise qu'elle (déclencheur différé `order_supplement_link_required`) ; écrit une fois                     |
| `order_supplement_replaced`          | les paires d'un remplacement                            | une ligne par article remplacé et son remplaçant, rang ≥ 1 ; quantités > 0, unités fermées ; écrite une fois, effacée seulement par les purges de dev (`orders.purge`) ; les colonnes `replaced_*` du lien gardent la première paire, et un lien sans paire se relit par elles                                                                                           |
| `accounting_adjustment_draft`        | le brouillon d'un rattrapage                            | geste `substitution`, `delivered_correction` ou `supplement` ; `open`, `proposed` (avec sa proposition) ou `abandoned`, jamais effacé ; un seul ouvert par commande et par geste (index partiel `accounting_adjustment_draft_open_unique`) ; révision ≥ 1, version du bon remis gardée                                                                                   |
| `order_discounts` (colonne `kind`)   | la sorte d'une remise de panier                         | `promotion` (défaut) ou `ceiling` ; un plafond n'a pas de promotion                                                                                                                                                                                                                                                                                                      |

Les trois index uniques partiels (`…_live_unique`) sont posés en SQL et absents
du schéma Prisma ; ils ne sont pas inscrits dans
`apps/lfd-api/prisma/schema-drift-admitted.json` : la porte `schema-drift` ne
les voit pas comme un écart. Les colonnes qui nomment un membre du staff sont
au registre RGPD (`documentation/legal/rgpd-registre.json`).

### 3. Les migrations

Toutes additives. Une valeur d'enum vit seule dans sa migration (Postgres ne
l'emploie pas dans la transaction qui l'ajoute).

| Migration                                                  | Ce qu'elle fait                                                                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `20261129100000_ressource_rattrapages_comptables`          | `StaffResource` + `b2b_accounting_adjustments`                                                               |
| `20261129100100_le_retrait_enregistre_apres_coup`          | la marque « après coup » sur `handover.order_handover`                                                       |
| `20261129100200_la_trace_des_rattrapages`                  | `accounting_adjustment` et son déclencheur d'ajout seul                                                      |
| `20261129110000_les_arrets_constates_apres_coup`           | les quatre gestes de l'arrêt dans la trace                                                                   |
| `20261129110100_la_decision_rapportee_apres_coup`          | `stop_decision` admet la source `adjustment`, sans signalement                                               |
| `20261129120000_le_jour_de_mesure_du_taux`                 | `accounting_adjustment_measure`, posée à `now()`                                                             |
| `20261129130000_le_pointage_des_commandes`                 | `order_pointage`, `order_pointage_hold` **posé allumé à `now()`**                                            |
| `20261129140000_l_annulation_constatee`                    | `orders.cancellation_observed_cause`, `orders.cancellation_kept_order_id`                                    |
| `20261129150000_ressource_validation_des_rattrapages`      | `StaffResource` + `b2b_accounting_adjustments_approval`                                                      |
| `20261129150100_ressource_auto_validation_des_rattrapages` | `StaffResource` + `b2b_accounting_adjustments_self_approval`                                                 |
| `20261129150200_la_proposition_de_rattrapage`              | `accounting_adjustment_proposal` ; la trace nomme la proposition et le validateur                            |
| `20261129150300_le_resultat_du_geste_valide`               | `accounting_adjustment_proposal.result`                                                                      |
| `20261129160000_le_livre_corrige`                          | `delivery_note_correction`                                                                                   |
| `20261129160100_la_cause_du_livre_corrige`                 | la cause de version `corrected_after_handover`                                                               |
| `20261129160200_le_geste_du_livre_corrige`                 | le geste `delivered_correction` dans la proposition et la trace                                              |
| `20261129170000_la_provenance_apres_coup`                  | `OrderSupply` + `after_the_fact`                                                                             |
| `20261129170100_le_complement_apres_coup`                  | `order_supplement`, ses déclencheurs ; `orders_shelf_is_dated_pickup` réécrit, `orders_after_the_fact_shape` |
| `20261129170200_le_geste_du_complement`                    | le geste `supplement`                                                                                        |
| `20261129180000_la_sorte_d_une_remise`                     | `order_discounts.kind`                                                                                       |
| `20261129180100_le_remplacement_d_article`                 | les colonnes du remplacement dans `order_supplement`                                                         |
| `20261129180200_le_geste_du_remplacement`                  | le geste `substitution`                                                                                      |
| `20261130120000_les_paires_du_remplacement`                | `order_supplement_replaced`, écrite une fois                                                                 |
| `20261130130000_le_brouillon_du_remplacement`              | `accounting_adjustment_draft`                                                                                |
| `20261203100000_le_brouillon_des_rattrapages_a_articles`   | le CHECK du geste du brouillon : la correction et le complément                                              |
| `20261130100000_le_motif_geste_non_realise`                | le motif `not_recorded_in_staff_app` dans la trace                                                           |
| `20261130110000_la_cause_autre_de_l_annulation_constatee`  | la cause `other` sur `orders` et dans la proposition                                                         |

Elles sont sous `apps/lfd-api/prisma/migrations/`. Le schéma Prisma du
complément est `apps/lfd-api/prisma/schema/public/order-supplement.prisma`.

### 4. Les routes

Toutes sous `admin/accounting/`. Les contrôleurs sont dans
`lafoliecoffee/accounting/adjustments/http/`. Sur la surface
`b2b_accounting_adjustments`, un `GET` demande `:read` et un `POST` `:write`,
sauf mention. Chaque écriture porte `@IntentKey` et se scelle une fois par
intention (`runSealed`).

| Route                                                                 | Droit                               | Ce qu'elle fait                                              |
| --------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| `GET adjustments/unconfirmed-deliveries`                              | `adjustments:read`                  | « À constater »                                              |
| `POST adjustments/orders/:orderId/handover`                           | `adjustments:write`                 | enregistrer le retrait                                       |
| `POST adjustments/handovers`                                          | `adjustments:write`                 | enregistrer le retrait de 50 commandes au plus, `200`        |
| `GET adjustments/open-stops?page=&pageSize=&q=`                       | `adjustments:read`                  | « Arrêts ouverts »                                           |
| `POST adjustments/stops/:stopId`                                      | `adjustments:write`                 | constater l'arrêt                                            |
| `GET adjustments/flow-rate?from=&to=`                                 | `adjustments:read`                  | le taux (400 jours au plus)                                  |
| `GET adjustments/closures?entityId=&from=&to=`                        | `adjustments:read`                  | les clôtures (douze au plus)                                 |
| `GET adjustments/days?entityId=&month=AAAA-MM`                        | `adjustments:read`                  | le mini calendrier : par jour, en tout et payeur par payeur  |
| `GET adjustments/day?entityId=&day=AAAA-MM-JJ`                        | `adjustments:read`                  | « Par date » : les clôtures réduites aux bons reçus ce jour  |
| `GET adjustments/closures/:closesAt/companies/:companyId?entityId=`   | `adjustments:read`                  | le client dans sa clôture (l'écran ne la lit plus)           |
| `POST adjustments/closures/:closesAt/companies/:companyId/pointage`   | `adjustments:write`                 | pointer (500 bons au plus)                                   |
| `POST adjustments/orders/:orderId/pointage/retraction`                | `adjustments:write`                 | dépointer                                                    |
| `GET adjustments/pointages?orderIds=a,b`                              | `adjustments:read`                  | la colonne « Pointée » des listes de commandes (200 au plus) |
| `GET adjustments/orders/:orderId/observed-cancellation/preview`       | `adjustments:read`                  | l'aperçu de l'annulation constatée                           |
| `POST adjustments/orders/:orderId/observed-cancellation/proposal`     | `adjustments:write`                 | la proposer                                                  |
| `POST adjustments/orders/:orderId/delivered-correction/preview`       | `adjustments:read` (`@Idempotent`)  | l'aperçu du livré corrigé                                    |
| `POST adjustments/orders/:orderId/delivered-correction/proposal`      | `adjustments:write`                 | le proposer (avec son brouillon, `draft: {id, revision}`)    |
| `GET adjustments/orders/:orderId/delivered-correction/draft`          | `adjustments:write`                 | le brouillon vivant (les écarts au bon), et le bon changé    |
| `PUT adjustments/orders/:orderId/delivered-correction/draft`          | `adjustments:write` (`@Idempotent`) | l'enregistrer, à sa révision                                 |
| `POST adjustments/orders/:orderId/delivered-correction/draft/abandon` | `adjustments:write` (`@Idempotent`) | l'abandonner                                                 |
| `POST adjustments/orders/:orderId/supplement/preview`                 | `adjustments:read` (`@Idempotent`)  | l'aperçu du complément                                       |
| `POST adjustments/orders/:orderId/supplement/proposal`                | `adjustments:write`                 | le proposer (50 lignes au plus, avec son brouillon)          |
| `GET adjustments/orders/:orderId/supplement/draft`                    | `adjustments:write`                 | le brouillon vivant, et le bon changé                        |
| `PUT adjustments/orders/:orderId/supplement/draft`                    | `adjustments:write` (`@Idempotent`) | l'enregistrer, à sa révision                                 |
| `POST adjustments/orders/:orderId/supplement/draft/abandon`           | `adjustments:write` (`@Idempotent`) | l'abandonner                                                 |
| `POST adjustments/orders/:orderId/substitution/preview`               | `adjustments:read` (`@Idempotent`)  | l'aperçu du remplacement                                     |
| `POST adjustments/orders/:orderId/substitution/proposal`              | `adjustments:write`                 | le proposer (avec son brouillon, `draft: {id, revision}`)    |
| `GET adjustments/orders/:orderId/substitution/draft`                  | `adjustments:write`                 | le brouillon vivant, et si le bon a changé depuis            |
| `PUT adjustments/orders/:orderId/substitution/draft`                  | `adjustments:write` (`@Idempotent`) | l'enregistrer, à sa révision                                 |
| `POST adjustments/orders/:orderId/substitution/draft/abandon`         | `adjustments:write` (`@Idempotent`) | l'abandonner                                                 |
| `GET adjustments/proposals?status=&mine=&page=&pageSize=&q=`          | `adjustments:read`                  | « À valider », « Mes propositions » (100 par page)           |
| `POST adjustments/proposals/:proposalId/approval`                     | `adjustments_approval:write`        | valider ; rend `{ adjustmentId, alreadyApproved, result }`   |
| `POST adjustments/proposals/:proposalId/rejection`                    | `adjustments_approval:write`        | refuser, avec une note                                       |
| `POST adjustments/proposals/:proposalId/withdrawal`                   | `adjustments:write`                 | retirer (l'auteur seul)                                      |
| `GET settings/pointage`                                               | `b2b_accounting:read`               | le réglage                                                   |
| `PUT settings/pointage`                                               | `b2b_accounting:write`              | l'allumer ou l'éteindre                                      |

L'écran lit aussi `GET admin/orders/:id` et ses bons de livraison (sous
`b2b_orders:read`) pour les articles et le bon remis d'une commande, et
« Émettre » appelle `POST admin/accounting/monthly-invoices` (sous
`b2b_accounting:write`), qui émet la clôture entière de l'entité.

Les contrats vivent dans `packages/contracts/shared/src/` :
`accounting-adjustment.ts`, `accounting-adjustment-proposal.ts`,
`accounting-adjustment-flow-rate.ts`, `accounting-pointage.ts`,
`accounting-delivered-correction.ts`, `accounting-delivered-supplement.ts`,
`accounting-substitution.ts`.

### 5. Les gestes immédiats

**Enregistrer le retrait**
(`application/commands/record-handover-after-the-fact.handler.ts` dans
`accounting/adjustments/`, le geste dans
`application/services/handover-after-the-fact-recorder.ts`) :

1. le motif se juge avant toute intention ni transaction
   (`AdjustmentReason.of`) ;
2. une unité de travail (`HandoverAfterTheFactRecorder.recordOnce`) :
   `HandoverAdjustmentDesk.recordAfterTheFact` (le retrait verrouille la
   commande, applique la règle du comptoir, grave le retrait à l'instant
   déclaré et émet `handover.handed_over`), `ObservedOrderRoundDesk.observe`,
   la trace, `PointageFall.drop`, le sceau de l'intention ;
3. la cloche après la validation, une notice par commande.

**Enregistrer le retrait en lot**
(`record-handovers-after-the-fact.handler.ts`, route `POST
adjustments/handovers`) : le même geste, commande par commande.

1. le lot sans doublon, dans l'ordre reçu, au plus
   `HANDOVER_BATCH_MAX_ORDERS` (50, `handoverBatchOf`), et le motif se jugent
   une fois : un refus est un 400 qui ne touche à rien ;
2. les commandes **cinq à la fois** (`HANDOVER_LANES`), chacune dans SA
   transaction par `HandoverAfterTheFactRecorder` sans sonner : aucune
   transaction ne tient les verrous de deux commandes, et celles d'une même
   tournée attendent son verrou l'une après l'autre. Chaque commande a sa propre
   intention, sous le nom du geste unitaire, avec une clé dérivée — UUID v5,
   espace = la clé de l'appel, nom = la commande : l'appel rejoué rend les
   rattrapages gardés sans rien réécrire, une commande refusée se réessaie ;
3. le sort de chacune : `recorded` ; `in_flight` sur une erreur d'intention
   (`GestureInFlightError`, `IntentKeyReusedError`,
   `IntentAlreadySealedError`), testée en premier ; `refused` sur une
   `DomainError` ou une `BusinessError`, avec la phrase du geste unitaire.
   Toute autre erreur remonte et interrompt le lot, une fois finies les
   commandes en vol : une panne ne se range
   jamais en refus, et les commandes déjà enregistrées le restent ;
4. une notice de cloche pour l'appel, si cet appel a écrit au moins une
   commande (`recordedHandoverBatchNotice` : le nombre, les cinq premiers
   numéros puis « et N autres », le motif), vers `/commandes/a-constater`,
   clé `accounting.adjustment:<auteur>:<clé de l'appel>`. Un appel rejoué,
   qui ne rend que des rattrapages gardés, ne sonne pas.

La réponse est `200` dès que le lot est jugé, même tout refusé : le refus est
dans `results`, un par commande, dans l'ordre reçu.

La règle du retrait est `counterAfterTheFactRefusal`
(`apps/lfd-api/src/handover/domain/services/order-handover-rules.ts`) :
`handoverBlocker`, puis le refus d'une livraison **qui a été sur une
tournée**, puis le manque à décider. « A-t-elle été sur une tournée ? » se
demande à la livraison par `OrderRoundHistoryReader`
(`delivery/channels/handover/`, tout arrêt de commande compte, retiré ou
clos), dans `AttestingHandoverAdjustmentDesk`, et seulement pour une
livraison. Les bons à constater le lisent par lot (`OrdersOnRoundReader`,
`delivery/channels/commerce/`) et le servent en `everOnRound`.
Au rang 1, `shipmentPrepared` est toujours vrai : le retrait ne lit pas le
colisage. Les bornes de l'heure sont dans `HandoverAfterTheFact`
(`apps/lfd-api/src/handover/domain/value-objects/handover-after-the-fact.ts`) :
`declare` (comptoir, sans heure : le début du jour prévu à Paris, borné par
la passation et l'enregistrement — `plannedInstant` ; sans jour prévu,
l'enregistrement) et
`declareAtStop` (arrêt, sans heure : le départ de la tournée). Le motif gravé
est « libellé — texte », 500 caractères au plus, d'où les 400 du texte libre.

**Constater l'arrêt** (`resolve-stop-after-the-fact.handler.ts`) : même forme.
`ResolvingStopAdjustmentDesk`
(`apps/lfd-api/src/delivery/application/resolving-stop-adjustment.desk.ts`)
verrouille la tournée, lit l'état de la commande au commerce, puis
`DeliveryRound.resolveAfterTheFact`, **la seule exception** à la règle qui
interdit de toucher une tournée rentrée. L'issue `handed_over` appelle
`DeclaredHandoverAttestor` (le retrait verrouille la commande **après** la
tournée, l'ordre de la remise à la porte) ; `brought_back` appelle
`AfterTheFactBringBack`, qui écrit la décision « rapporter » (source
`adjustment`) et le fait durable `delivery.orders_brought_back`. Un arrêt
constaté n'écrit aucun fait au journal de la tournée : la trace et la marque
du retrait disent le geste.

### 6. La validation à deux

**Le registre d'exécuteurs.** Chaque geste d'argent est une classe
`AdjustmentGestureExecutor`
(`lafoliecoffee/accounting/adjustments/application/gestures/adjustment-gesture-executor.ts`) :
son `gesture`, son `label`, ses schémas `payloadSchema` et `seenSchema`, ses
`reasonLabels`, `reasonOf`, `preview`, `execute` (qui rend un résultat plat),
`interrupts` et `actViewOf`. `AdjustmentGestureExecutors` les range par geste
(deux exécuteurs pour un geste : erreur de composition ; un geste inconnu :
`TechnicalError`). La liste est dans `accounting-adjustments.providers.ts` :
`ObservedCancellationExecutor`, `DeliveredCorrectionExecutor`,
`DeliveredSupplementExecutor`, `SubstitutionExecutor`. Un geste neuf s'ajoute
par sa classe, sa ligne, ses CHECK ; la validation ne change pas.

**Proposer** (un `propose-<geste>.handler.ts` par geste, dans
`application/commands/`) : hors transaction, la demande relue par
le schéma du geste, le motif jugé, l'aperçu refait par le propriétaire ; un
refus est rendu tel quel (`ProposalPreviewRefusedError`), un `seen` différent
de l'aperçu refuse (`ProposalSeenChangedError`). Puis une unité : la
proposition (la violation de l'index partiel devient
`ProposalAlreadyPendingError`), le fait, le sceau ; la cloche des valideurs
après la validation.

**Valider** (`approve-proposal.handler.ts`), en trois temps, jamais une seule
transaction :

```mermaid
sequenceDiagram
  participant V as Validateur
  participant A as Comptabilité
  participant P as Propriétaire du geste
  V->>A: valider
  A->>A: unité 1, verrou de la proposition, pending ou executing vers executing
  A->>P: execute, sous l'intention proposal:id
  P->>P: rejuge, compare seen, écrit dans ses propres unités
  P-->>A: résultat plat
  A->>A: unité 2, trace, approved, chute du pointage, fait
  A-->>V: adjustmentId, alreadyApproved, result
```

- L'intention du geste chez son propriétaire est **dérivée de la
  proposition** (`proposalIntentOf` : acteur et clé `proposal:<id>`), jamais du
  validateur : quiconque reprend une validation restée en cours retrouve le
  geste scellé, et rien n'est refait, Stripe compris.
- L'auteur sans `…_self_approval:write` est refusé à l'unité 1
  (`ProposalSelfApprovalRefusedError`, 403).
- Une proposition déjà validée rend « déjà validée » sans erreur.
- Les échecs suivent une liste fermée (`execution-failure.ts`,
  `ProposalExecutionFailures`) : une erreur d'intention, aucune transition ;
  une panne (`TechnicalError`, erreur hors modèle, ou ce que l'exécuteur
  déclare par `interrupts`) ramène à `pending` ; tout autre refus du
  propriétaire mène à `failed`, avec son message et un fait — et rouvre le
  brouillon d'où venait la proposition (`ProposalDrafts.afterDecision`, dans
  la même transaction), comme un refus ou un retrait.
- `AdjustmentProposal`
  (`lafoliecoffee/accounting/adjustments/domain/entities/adjustment-proposal.ts`)
  porte les transitions (`startExecution`, `approve`, `fail`, `backToPending`,
  `reject`, `withdraw`) ; l'adaptateur conditionne chaque écriture sur l'état
  lu.

**`seen` est jugé par une seule fonction par geste**, appelée par l'aperçu, par
la proposition et par le geste sous verrou :

| Geste                | La fonction                                                                                       | `seen`                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| annulation constatée | `observedCancellationOutcomeOf` (`orders/cancellation/domain/services/observed-cancellation.ts`)  | régime, total, encaissé par carte                           |
| livré corrigé        | `deliveredCorrectionOutcomeOf` (`delivery-notes/domain/services/delivered-correction-outcome.ts`) | les deux totaux du bon                                      |
| complément           | `supplementOutcomeOf` (`orders/supplement/domain/services/supplement-outcome.ts`)                 | total HT, total TTC, prix unitaire de chaque article        |
| remplacement         | `substitutionOutcomeOf` (`delivery-notes/domain/services/substitution-outcome.ts`)                | le `seen` de la correction, celui du complément, le plafond |

Ce qui est informatif (l'étape de l'atelier, la marchandise, le montant
remboursé) n'entre jamais dans `seen`.

### 7. Les gestes d'argent dans le code

**L'annulation constatée.** L'autorisation `observed`
(`orders/cancellation/domain/services/cancellation-allowance.ts`) n'est posée
que par le geste constaté : sous elle, `ready` et les commandes inscrites au
fournil ne refusent plus ; les autres refus de l'annulation restent
(`order-cancellation.ts`). `ObservedCancellationJudge` relit `seen` avant
Stripe, verrouille les lignes `orders` de la commande et de la commande gardée
(`OrderRowsLock`), puis relit `seen`, la garde du doublon (`duplicateBlockOf`)
et l'arrêt vivant (`OrderLiveStopReader`) avant toute écriture. Le colisage
ferme la feuille (`PackingWithdrawalDesk.closeUndelivered`), annule les
contenants, rend la marchandise ou la met de côté selon
`apps/lfd-api/src/packing/domain/services/undelivered-goods.ts`, jugé au jour
de Paris de l'horloge du geste. `order.cancelled` porte `observedCause` et
`notifyCustomer` : l'e-mail au client et l'avis au compte principal se taisent
sans la case. La commande prend le statut `cancelled`, jamais `no_show`.

**Le livré corrigé.** `DeliveredCorrectionJudge` refuse dans l'ordre (pas
remise, reliquat, bon remis absent, jour de réception incohérent, régime,
décision de départ, termes qui ne se recomposent pas, devis en attente,
engagement), puis juge la saisie (`deliveredQuantitiesOf`) et l'issue.
`DeliveredCorrectionWriting` écrit dans une unité, sous le verrou de la
commande : la correction (l'ancienne marquée remplacée d'abord), le bon
réécrit (`DeliveryNote.correctAfterHandover`) et ses parts de remise
(`DeliveryNoteDiscountWriter.replaceForNote`) **avant** que sa version ne se
fige, le solde (`OrderBillingCloser.correctLocked`, qui lève sur une commande
engagée), le fait `order.delivered_corrected`. Le solde et la facture lisent
le bon dès que `settlesOnNotesOf` le dit
(`delivery-notes/infrastructure/settles-on-notes.select.ts`). Les trois
écrivains du bon passent par une seule entrée, `DepartureSources.of`.

**Le complément.** `Order.supplement` est la seule fabrique qui pose
`after_the_fact`. Le geste tarife hors verrou, compare `seen`, puis, sous le
verrou de la ligne `orders` de l'origine, relit l'origine et compare de
nouveau. Le prix passe par `OrderLinePricing.resolveAsPlacedOn`, seule entrée
datée, à `orders.created_at` de l'origine, au palier de `tierQuantitiesOf`
(bon remis de l'origine + bons remis des compléments déjà écrits sur elle +
demande ; `DeliveredSupplementJudge.examine` lit les liens
`order_supplement` puis `OriginNotesReader.handedOverLinesOf`), avec les
pourcentages de panier rejoués
(`supplementReplayOf`) ; `vatRateChangeOf` refuse un taux changé.
`DeliveredSupplementWriting` place la commande, la marque remise à l'instant
et au jour de réception de l'origine, fait naître son bon remis
(`SupplementDeliveryNote`), écrit le lien et le fait
`order.supplement_recorded`. Ni `commerce.order_placed`, ni `order.fulfilled` :
aucun abonné de la passation ne s'éveille. `expectedOnWhere`
(`orders/infrastructure/handover-order.query.ts`) exclut `after_the_fact` de
toute journée de terrain.

**Le remplacement.** `SubstitutionDesk` (dans `delivery-notes/`) tarife le
remplaçant hors verrou (`DeliveredSupplementPlacing.quote`), puis, sous le
verrou de la ligne `orders`, rejuge la correction et le complément, compare
`seen` **avant toute écriture**, et écrit : la correction, le complément
(`prepareLocked`, `placeLocked` : commande, lien, remise, bon né remis,
solde), **puis** le bon d'origine et son solde, pour que sa version figée
nomme le bon du complément. Le plafond : `ceilingNetHtOf`
(`orders/domain/services/basket-ceiling.ts`) traduit la baisse TTC du bon en
HT au taux de l'article remplacé ; `priceBasket` l'applique en dernière étape,
en remise `kind = 'ceiling'` sur `line_ht`. `OrderSubstitutionsReader` donne
aux bons leurs mentions (`UndeliveredLine.replacedBy`,
`RenderedClientNote.replacing`), figées dans la version.

Plusieurs lignes : `substitutionDepartingOf`
(`delivery-notes/domain/services/substitution-lines.ts`) retire chaque
article remplacé, apparie chaque remplaçant à son remplacé et range les
paires (`pairsOf`) que le lien écrit dans `order_supplement_replaced`. La
cible au prix d'origine est toujours `substitutionTargetOf` sur le taux
commun. Une proposition rangée en une ligne garde son empreinte
d'intention (`legacyArticlesOf`).

**Le brouillon** des trois gestes à articles vit dans
`accounting/adjustments/` :

- l'agrégat `AdjustmentDraft`, qui refuse d'être proposé par un autre geste
  que le sien (`DraftOfAnotherGestureError`) ;
- une forme par geste (`application/drafts/`, `AdjustmentDraftForm`, rangées
  par `AdjustmentDraftForms`) : le document rangé et sa relecture ;
- les commandes et la requête communes (`SaveAdjustmentDraft`,
  `AbandonAdjustmentDraft`, `GetAdjustmentDraftQuery`), derrière un
  contrôleur par geste qui valide son corps par son propre schéma souple ;
- la lecture nommée `LiveDrafts` (ouvert et commande pas engagée,
  l'engagement lu une fois par commande), qui sert `draftGestures` à la
  liste des clôtures ;
- `ProposalDrafts`, qui le clôt ou le rouvre dans la transaction de la
  proposition, du refus, du retrait ou de l'échec.

La correction range les **écarts** au bon remis (`{changes: {sku, quantity |
null}[]}`, 100 lignes au plus) ; le complément ses lignes, même à moitié
saisies (50 au plus). Au back-office, la brique `AdjustmentDraftSession`
(`apps/lfd-backoffice-frontend/src/app/comptabilite/`) porte la mécanique
pour les trois fenêtres. L'empreinte d'intention d'une proposition ne compte
le brouillon que s'il est présent.

### 8. Le pointage et la facture

- **L'assiette** est lue une seule fois et partagée par l'émission, la vue par
  clôture et le pointage : `readInvoicingBase`
  (`lafoliecoffee/accounting/infrastructure/invoicing-base.reading.ts`) — les
  bons au compte soldés dans la fenêtre, et les remis non soldés, moins ceux
  déjà facturés ou rangés dans un devis de période.
- **La vue par clôture** (`domain/services/closure-board.ts`) range ces bons
  comme l'émission les rangerait (`planMonthlyInvoices`), sans rien émettre,
  et ajoute les clôtures passées retenues (une issue `blocked`) ou reprises.
  Les clôtures viennent du calendrier même de l'émission (`closuresInWindow`) ;
  la date limite est la clôture suivante du payeur (`nextPayerClosure`).
- **La vue par date** relit la vue par clôture, sans lecture de plus :
  `PointageClosuresReading` (`application/services/pointage-closures-reading.ts`)
  est la passe unique des deux vues — l'assiette, le calendrier, les
  pointages vivants, les enseignes —, sur la fenêtre `[début, fin + 36 jours[`
  (la clôture mensuelle qui prend un bon tombe au plus un mois après sa
  réception), au plus 40 clôtures. Le mois (`ListPointageDaysHandler`) et le
  jour (`GetPointageDayHandler`) en tirent leur réponse par deux fonctions
  pures de `pointage-days.view.ts` : `daysOfMonth` (comptes du jour et de
  chaque payeur ; un bon lu sous deux clôtures ne compte qu'une fois) et `closuresOfDay` (les factures et
  clôtures sans bon ce jour sortent, les comptes sont recalculés). Aucun
  écran ne les appelle plus (2026-12-15) : « À pointer » lit la vue par clôture.
- **Les écarts** d'un bon : `pointageGapsOf` (`pointage-gaps.ts`).
- **Pointer** (`point-orders.handler.ts`) : le lot (500 au plus, sans
  doublon), les arrêts ouverts lus hors transaction, puis une unité : les
  lignes `orders` du lot verrouillées (`OrderRowsLock`, le verrou de
  l'émission), le lot relu dans l'assiette et refusé en entier sur un seul
  fautif (`pointageFaults`), les déjà pointés ignorés, le fait
  `order_pointage.pointed`.
- **Tenu d'être pointé** : `heldForPointage` (`pointage-hold.ts`), lue par
  `PrismaPointageReader.unpointedAmong`. Réglage éteint : une lecture d'une
  ligne, rien n'est retenu.
- **Les bloqueurs**, un par groupe de facture (payeur, mandat, engagement) :
  `orderPointageBlockers` (`order_not_pointed`) et `orderProposalBlockers`
  (`adjustment_pending`), dans `lafoliecoffee/accounting/domain/services/`.
  L'émission marque les bons (`notPointed`, `adjustmentPendingSince`) avant le
  plan, les relit sous le verrou du groupe, avant le devis de période. Le
  second ne dépend pas du réglage, et la facture carte ne le lit pas.
- **Un bon qui a changé depuis la préparation** sort de la facture, pointage
  éteint compris : sous le même verrou, `liveGroupUnderLock` relit les bons du
  groupe en une lecture et compare ce que chacun apporterait à la facture
  (`withoutChangedContent`) — lignes, prix, gestes, remises, port, TVA —, jamais
  le seul total. Le bon part avec l'émission suivante, sur son contenu du jour ;
  le journal technique le nomme (`invoice_order_content_changed`).
- **La chute** : `PointageFall.drop` retire le pointage vivant sous le verrou
  de la ligne `orders`, dans l'unité du geste (retrait, arrêt, validation), et
  l'abonné durable `lfc.accounting.drop-pointage-on-billing-settled` le fait sur
  un solde **corrigé** (`write = corrected`).

### 9. Le taux

`PrismaFlowRateReader` (`infrastructure/prisma-flow-rate.reader.ts`) compte en
SQL, une requête par lecture, sans charger de commande :

- servies : `requested_delivery_date` dans la fenêtre, `supply <>
'after_the_fact'`, statut hors `draft` et `cancelled` **ou** une trace ;
- rattrapées : une trace et pas de proposition vivante ;
- en souffrance : une proposition vivante, ou ni trace ni remise
  (`handed_over_at` nul) ni sort d'arrêt ; jamais une `no_show` ;
- par mode × règlement (`shop_till`, sinon `account` si `not_required`, sinon
  `card`), par semaine (`date_trunc`), par geste et par motif (`GROUPING SETS`).

La fenêtre se borne par `measuredPeriodOf` et `curveWeeksOf`
(`flow-rate-period.ts`), le taux par `tallyOf` (`flow-rate-tally.ts`). Les
arrêts ouverts viennent de `OpenStopOrdersReader`, sur le critère
`openStopWhere` partagé avec « Arrêts ouverts » et « Non remis ».

### 10. Les faits au journal

| Fait                                                                                         | Émis par                                                       |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `handover.handed_over`                                                                       | le retrait, pour un retrait ou une remise constatés après coup |
| `delivery.orders_brought_back`                                                               | la livraison, pour un arrêt constaté « rapportée »             |
| `order_pointage.pointed`, `order_pointage.retracted`                                         | la comptabilité (geste, ou chute avec sa cause)                |
| `accounting_settings.pointage_hold_set`                                                      | la comptabilité (l'avant et l'après)                           |
| `accounting_adjustment_proposal.proposed`, `.approved`, `.rejected`, `.withdrawn`, `.failed` | la comptabilité                                                |
| `order.cancelled` (avec `observedCause`, `notifyCustomer`)                                   | le commerce, à l'annulation constatée                          |
| `packing.sheet_withdrawn` (avec `undelivered: true`)                                         | le colisage, à l'annulation constatée                          |
| `order.delivered_corrected`                                                                  | les bons, au livré corrigé et au remplacement                  |
| `order.supplement_recorded` (`kind`, `replaced`, `pairs`, `correctionId`, `ceilingCents`)    | les commandes, au complément et au remplacement                |

Leurs phrases au back-office sont dans
`apps/lfd-backoffice-frontend/src/app/shared/journal/phrases/` ; les mots de
l'écran dans `apps/lfd-backoffice-frontend/src/app/comptabilite/`
(`pointage-wording.ts`, `adjustment-proposal-wording.ts`,
`delivered-adjustment-wording.ts`, `handover-adjustment-wording.ts`,
`flow-rate-wording.ts`).

La cloche : `AdjustmentBell` (audience `b2b_accounting_adjustments:read`,
clé `accounting.adjustment:<auteur>:<clé d'intention>`) et `ProposalBell`
(audience `b2b_accounting_adjustments_approval:write`), toutes deux après la
validation de la transaction (`AfterCommit`). Les phrases sont dans
`application/services/adjustment-notices.ts`.

### 11. L'ordre des verrous

L'ordre de l'annulation constatée, de la validation à deux, du complément et
du remplacement est écrit, sans cycle, dans
[`verrous-de-l-annulation.md`](../../commandes/annulation/verrous-de-l-annulation.md).
En bref : les lignes `orders` se prennent triées, par `OrderRowsLock` (le
verrou de l'émission et du pointage) ; la tournée avant la commande pour un
arrêt ; la proposition avant les lignes `orders` à la validation.

### 12. Ce qui n'existe pas, ou pas encore

**L'avoir de l'équipe.** Rouvert par Hugo le 2026-12-13 comme **second
rattrapage, après contestation** : le pointage corrige avant la facture,
l'avoir après. Plan non bâti :
[`plan-avoir-de-l-equipe.md`](plan-avoir-de-l-equipe.md) § 18. Tant qu'il
n'existe pas, une facture émise ne se corrige pas dans le système : chaque
geste qui la toucherait refuse, en le disant.

**Les limites, et ce qui reste à faire :**

- **« Constater l'annulation » s'ouvre surtout depuis « À constater »**
  (`unconfirmed-deliveries-tab`, qui ouvre `observed-cancellation-dialog`
  avec `keptScope: 'unconfirmed'`) : une commande qui ne partira jamais n'est
  dans aucune clôture (l'assiette ne prend que des bons soldés ou remis, et un
  solde exige `fulfilled`, `orders/domain/entities/order-billing.ts`), et
  l'annulation refuse une commande retirée. Le bouton des bons d'une clôture
  (`order-adjustment-gestures`) reste, et reçoit ce refus sur un bon remis.
  La route et la validation sont éprouvées par les e2e
  `apps/lfd-api/test/order-observed-cancellation.e2e-spec.ts` et
  `apps/lfd-api/test/accounting-adjustment-proposals.e2e-spec.ts`.
- **`UnconfirmedDeliveryView` ne dit pas qu'une proposition attend** : le
  geste s'offre sur chaque ligne, et c'est `ProposalAlreadyPendingError`, au
  moment de proposer, qui le dit dans le dialogue.
- **La commande gardée d'un doublon** ne se choisit que parmi les bons que
  l'écran a sous la main : les autres bons du même client dans la même
  clôture, ou les autres lignes du même client (`companyId`) dans « À
  constater » — une commande gardée déjà remise n'y est donc pas. L'aperçu ne
  prend qu'un identifiant, pas un numéro de commande.
- **Au compte seulement** pour le livré corrigé, le complément et le
  remplacement.
- **La carte de « À valider »** écrit les références des articles, pas
  leurs noms ; un écart retiré parce que son article n'est plus sur le bon
  est nommé par sa référence.
- **Rien n'est rechiffré après coup.** Le palier d'un complément compte ce
  qui est remis au moment où il se chiffre. Un bon corrigé ensuite (l'origine,
  ou un complément précédent par « Corriger le livré », qui verrouille ce
  bon-là et non l'origine) ne rechiffre pas les compléments déjà écrits, et un
  complément ne rechiffre pas ceux d'avant : chacun garde le palier de son
  moment.
- **Plus de quantité ne veut pas dire moins cher.** Entre deux règles, la plus
  spécifique gagne (`pricing/domain/specificity.ts`) : un barème de produit
  « dès 50 » l'emporte sur un barème de famille « dès 10 » plus généreux. Un
  second complément qui franchit ce seuil peut donc sortir plus cher à
  l'unité que le premier — c'est le prix qu'aurait eu la commande bien saisie.
- **Prix tombé sur aujourd'hui et engagement de volume** : le cumul de
  l'engagement compte les commandes jusqu'à l'instant du prix, l'origine et
  les compléments compris, que le palier compte déjà ; ils comptent deux fois
  dans ce cumul (`loaded-pricer.ts`, `commitmentOf`, vérifié le 2026-12-03).
  Au jour de la passation (le cas ordinaire), le cumul s'arrête avant
  l'origine et rien ne compte deux fois.
- **Un remplacement « au prix d'origine » sur deux taux de TVA** est refusé :
  un geste par taux. Chaque remplaçant a le taux de son remplacé.
- **« Émettre la facture de cette clôture »** émet toute la clôture de
  l'entité, faute d'une émission par client.
- **L'auteur d'un pointage** se dit « par vous » ou « par un membre de
  l'équipe » : la vue ne porte pas de nom. La frise du dossier de facturation
  ne nomme pas non plus l'auteur d'un rattrapage.
- **La borne « pas avant prête »** n'existe pas pour l'heure d'un retrait :
  le sujet du retrait ne porte pas l'instant de « prête ».
- **Un arrêt constaté n'écrit aucun fait au journal de la tournée.**
- **Un bon imprimé puis corrigé** se dit « à réimprimer » sur la fiche du
  staff : la règle partagée (`reprintNeededOf`) n'a pas été tranchée pour ce
  cas.
- **La validation à deux le matin** : un doublon découvert le matin attend un
  second validateur alors que la tournée part dans l'heure. Un chemin plus
  court (doublon pas colisé, rendu au stock, sans argent encaissé) n'est pas
  tranché ; ni l'envoi des pièces en boutique d'office.
- **La course qui reste** : un total révisé entre l'aperçu et la validation
  d'une commande carte non payée peut laisser une commande vivante sans moyen
  de paiement ; le refus dit d'envoyer un nouveau lien. C'est la course de
  l'annulation ordinaire.
- **Non vérifié** : les comptes du comptoir (plafond d'encours, mode de
  facturation) face au complément ; la mention par bon sur la facture ; le
  contrat de « Mes commandes » pour un complément ; les arrondis du plafond
  entre HT et TTC.

**À trancher avec le cabinet :**

| Sujet                               | Ce qui est bâti                                                                                        | La question                                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Le blocage et l'art. 289-I-3 du CGI | le pointage **retient** la facture ; au-delà de la clôture suivante, les bons glissent sur la suivante | une facture que le pointage peut retarder est-elle admise, ou faut-il seulement signaler ? Le réglage s'éteint sans déploiement |
| Le client absent                    | une annulation constatée « Client absent » n'est pas facturée                                          | peut-on facturer une commande non retirée, et avec quelle mention ?                                                             |

**Choix par défaut, à confirmer par Hugo :**

- le droit de pointer est celui de rattraper (`b2b_accounting_adjustments:write`) ;
- le réglage a sa propre table et vit au pied de l'onglet « Pointage » : la
  Comptabilité n'a pas d'écran de réglages ;
- la fenêtre des clôtures : 35 jours en arrière, 63 en avant, 12 clôtures au
  plus ;
- l'annulation constatée se fait au nom de l'auteur, la trace nomme le
  validateur ; un bac chargé, une tournée partie ou un arrêt vivant refusent,
  avec le geste de sortie ; le client n'est pas prévenu sans la case ;
- les motifs « Manque non déclaré au départ », « Article en plus non saisi »,
  « Article remplacé non saisi » et « Autre » ;
- aucun e-mail au client pour un livré corrigé, un complément ou un
  remplacement : il lit le bon et la facture dans ses documents.

### 13. Au déploiement

- **`20261129130000_le_pointage_des_commandes` allume le blocage** : depuis le
  2026-11-30, tout bon soldé et pas pointé retient la facture de son payeur,
  quelle que soit sa date. S'il faut ne rien retenir, éteindre le réglage à
  l'écran.
- **`20261129120000_le_jour_de_mesure_du_taux` pose le jour de mesure** à son
  application : le taux se dit « mesuré depuis » ce jour.
- **Les droits, à l'écran des rôles** (aucune migration n'en accorde) :
  - `b2b_accounting_adjustments` : `:write` à qui rattrape et pointe, `:read`
    au superviseur ;
  - `b2b_accounting:read` à ceux-là aussi, la page vivant dans la Comptabilité ;
  - `b2b_accounting_adjustments_approval:write` à qui valide ;
  - `b2b_accounting_adjustments_self_approval:write` à la personne seule
    d'une équipe d'une personne ;
  - `b2b_orders:read` à qui corrige le livré ou remplace un article.
- **`20261203100000_le_brouillon_des_rattrapages_a_articles` n'a pas de
  retour arrière.** Un brouillon n'est jamais effacé : dès le premier
  brouillon de correction ou de complément, la base ne revient plus au seul
  remplacement sans effacer des saisies. Le code peut redescendre jusqu'au
  commit de ce brouillon commun, pas en dessous : l'ancien mapper lève sur
  un brouillon d'un autre geste, et le refus ou le retrait d'une proposition
  née d'un tel brouillon répondrait 500.

## Tous les rattrapages sur la fiche de commande (✅ en production le 2026-12-07)

Demandé par Hugo le 2026-12-07 : « une page commande doit avoir toutes les
informations de rattrapage ». Le cas qui l'a montré : ORD-154, 80 pains
commandés, un livré corrigé à 50 (« Autre — réalité »). La facture portait 50,
juste ; la fiche disait 80 et 81,86 € HT, et la carte « Rattrapages sur cette
commande » ne disait pas ce que la correction avait changé.

### Ce que la fiche montre

1. **La carte « Rattrapages sur cette commande »** devient le fil complet, du
   plus ancien au plus récent (`AdminOrderView.adjustmentTrail`) :
   - les gestes du registre (`accounting_adjustment`) : retrait enregistré
     après coup, issue d'un arrêt constaté (remis, déjà remis, rapporté,
     commande annulée), annulation constatée ;
   - les propositions (`accounting_adjustment_proposal`) de tous gestes, avec
     leur état — en attente, validée, refusée (et sa note), retirée,
     échouée (et le refus du propriétaire) ;
   - un brouillon ouvert (`accounting_adjustment_draft`) : qui, depuis quand ;
   - pour chacun : qui, quand, le motif, et qui a décidé.
2. **Une correction du livré dit ce qu'elle a changé** :
   `AdminOriginCorrection.articles` — par article, commandé et livré, lus
   dans `delivery_note_correction.departing` rapporté aux lignes de la
   commande ; seuls les articles qui diffèrent.
3. **La composition** marque une ligne corrigée : « 80 commandés · 50 livrés »,
   d'après la correction en vigueur.
4. **Les montants** disent « Facturé » (`AdminOrderView.billable`, déjà servi)
   dès qu'il diffère du commandé.

### Qui lit quoi

- Le fil est une lecture **publiée par la comptabilité**, propriétaire du
  registre, des propositions et des brouillons (« le propriétaire parle de ce
  qui est à lui ») : `OrderAdjustmentTrailReader.trailOf`, une requête par
  table, appelé par `GetAdminOrderHandler` et mis en vue par
  `adjustmentTrailViewOf`.
- **Aucun geste compté deux fois** : une proposition validée écrit sa trace
  au registre avec son `proposal_id` ; le fil la raconte par sa proposition
  (qui a proposé, qui a validé) et omet la ligne du registre qui la porte.
- Le montant « Facturé » et son HT sont servis par l'API
  (`AdminOrderBillable.pretaxCents`) : l'écran ne soustrait rien.
- Les articles d'une correction se lisent au propriétaire des bons de
  livraison (`OrderCorrectionsReader`), nommés par les lignes de la commande.
- Réservé au back-office : le motif est un mot de l'équipe, comme la carte
  d'aujourd'hui.

### Ce qui ne change pas

Aucune donnée, aucune facture, aucun geste : de l'affichage. Les champs sont
ajoutés au contrat, rien n'est retiré.
