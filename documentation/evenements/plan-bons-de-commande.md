# Plan — les lignes d'un événement et ses bons de commande par entité

> ✅ **E1, E2 et l'organisateur sont en production depuis le 2026-12-29** (2026-12-28, demandés par Hugo) : leur état
> est dans [`les-evenements.md`](les-evenements.md), § 10 et § 11. **E3 est bâti, pas encore en production**
> (§ 12 de la même doc). Relu par
> `vitruve` le même jour : deux objections bloquantes et six sérieuses, traitées
> dans le texte (§ 9). Il
> complète la doc d'état [`les-evenements.md`](les-evenements.md) et précise son
> « Reste à faire » (les produits, l'envoi en production, le particulier).

# Partie 1 — En simple

Un événement se prépare à plusieurs entités : LFC fait le pain et les desserts,
une autre fait les plats. Aujourd'hui, l'événement ne sait pas dire quoi ni qui.

**Le principe** (Hugo, 2026-12-28) : l'événement est **transverse**. Il tient la
liste des produits et dit qui fournit quoi. Il ne fabrique rien et ne facture
rien : chaque entité reçoit son **bon de commande**. Pour LFC, une **vraie
commande interne** part en plus au fournil.

```mermaid
flowchart LR
  E["Événement<br/>une liste de lignes"] --> L["Lignes LFC"]
  E --> A["Lignes d'une autre entité"]
  E --> S["Lignes sans fournisseur<br/>service, forfait"]
  L --> P["Bon de commande LFC"]
  P --> O["Commande interne<br/>plan, colisage, retrait ou livraison"]
  A --> B["Bon de commande PDF"]
  E -.->|"plus tard"| F["Devis et facture libre"]
```

**L'exemple qui sert de référence** : un buffet de réveillon chez une
particulière, de 20h30 à minuit, facturé hors de l'application.

| Ce que dit la demande                                  | Ce que le plan doit permettre                          |
| ------------------------------------------------------ | ------------------------------------------------------ |
| la cliente est une particulière                        | noter un client sans compte pro                        |
| « tout sauf les plats et les planches » est pour LFC   | un fournisseur par ligne, posé sur plusieurs à la fois |
| à remettre à 17h30, l'événement commence à 20h30       | l'heure de remise, distincte de celle de l'événement   |
| 42 boules de trois sortes, sans répartition            | une précision libre, et une ligne à compléter          |
| 4 grandes pizzas deviennent 80 mini pizzas, par e-mail | un bon version 2, qui montre ce qui change             |
| un forfait de service                                  | une ligne sans fournisseur, sur aucun bon              |

**Ce que ce plan ne fait pas** : ni devis, ni facture, ni acompte, ni lien de
paiement, ni refacturation entre entités, ni envoi du bon par e-mail (il se
télécharge).

# Partie 2 — Technique

## 1. Ce qui existe (ouvert le 2026-12-28)

- **`events.event_order`** porte un nom, un jour, une heure souhaitée, un retrait
  ou une livraison. Aucun produit.
- **Une commande exige un client enregistré** : `Event.addOrder` lève
  `EventCustomerMissingError` sans `EventOrderTerms`, et ces termes exigent une
  société et un acheteur du commerce. Un particulier n'y entre pas.
- **Une commande maison** naît quand le payeur est marqué « maison » : total nul,
  ni facturée ni prélevée, mais produite et remise
  ([`restaurants-maison.md`](../comptabilite/facturation/restaurants-maison.md)).
- **La passation de l'équipe sait déjà solder un objet d'un autre bloc** :
  `plannedColumnId` voyage dans `adminPlaceOrderPayloadSchema`, et
  `StaffOrderPlacement` solde la colonne dans la transaction de la commande.
  C'est le modèle de E3, à une différence près : la provenance d'une colonne est
  définitive, alors qu'une commande d'événement annulée doit pouvoir se repasser.
- **Une commande maison ne devient pas facturable après coup** : sa nature est
  figée sur elle, et l'assiette du prélèvement écarte toute commande qui en porte
  une (`billable-order-criterion.ts`).
- **Le brouillon de la saisie est unique par société** (`OrderDraft.companyId`).
  Avec un seul compte maison, deux événements s'y écraseraient.
- **La procédure en cinq étapes** est en production (constaté le 2026-12-28) : ses
  tables sont servies, toute migration y est additive.

## 2. Les décisions de conception

1. **Trois rôles, jamais confondus** (Hugo, 2026-12-28 : « nous en tant que groupe
   on organise un truc pour un tiers », et l'organisateur « peut être n'importe
   quelle entité ») : le **tiers** pour qui est l'événement, l'**organisateur** qui
   commande aux fournisseurs, les **fournisseurs** qui préparent. L'organisateur se
   choisit sur chaque événement (§ 4 bis).
2. **Le PDF ne nourrit jamais le plan.** Seule une vraie commande y entre.
3. **La commande LFC passe par la saisie existante de l'équipe**, préremplie. Elle
   garde ses créneaux, ses heures limites et ses limites de produit. L'événement
   ne compose aucune commande.
4. **Un bon émis est figé.** Un changement fait une version de plus.
5. **Aucun prix** sur les lignes ni sur les bons. Un montant qui ne sert à rien
   serait lu comme un prix convenu ; il viendra avec le devis (§ 7).

## 3. E1 — Les lignes et le client sans compte

### 3.1 Le client sans compte

`Event` porte un **contact** facultatif : nom, téléphone, e-mail (les deux
derniers facultatifs). `addOrder` accepte des termes **ou** un contact.

- Un contact n'a ni règlement ni devis : l'écran dit « facturé hors de
  l'application ». Contact et termes s'excluent : poser l'un
  retire l'autre, dans la même transaction, sauf si un devis est rattaché.
  La relecture tolère les deux : l'ancienne API, pendant une bascule, peut poser
  des termes à côté d'un contact. L'écran demande alors lequel garder.
- Le devis libre accepte déjà un acheteur ponctuel ; seul l'événement l'empêche.
  L'ouvrir au contact est le premier pas du § 7.
- Un événement `internal` refuse un contact.
- Une commande d'un événement à contact se remet à une adresse saisie ou à un
  point choisi dans la liste, sans carnet d'adresses.
- C'est une donnée personnelle : registre RGPD, durée de conservation (Q5),
  effacement prévu. Elle n'est écrite ni au journal, ni dans les logs.

### 3.2 Le fournisseur

`EventSupplier`, un agrégat du bloc `events`, réglé à l'écran : nom, nature,
archivage. Ses coordonnées attendent l'envoi du bon par e-mail (§ 7).

| Nature     | Ce qu'il porte                              | Ce qui part                       |
| ---------- | ------------------------------------------- | --------------------------------- |
| `workshop` | le compte maison et l'acheteur, **opaques** | un bon, puis une commande interne |
| `external` | rien d'autre                                | un bon                            |

- Deux noms égaux, sans casse ni espaces, se refusent, archivés compris. Un seul
  `workshop` en vigueur.
- Le compte se juge par le port `EventCustomers`, qui dit déjà
  `payerIsInHouse` : s'il n'est pas maison, refus. Il est
  facultatif dans E1 et exigé par la commande (E3). Un compte
  en attente se refuse aussi : le port l'admet pour un client, pas pour un atelier.
- La liste ne reprend pas `legal-entities` : une cuisine n'est pas forcément une
  société émettrice, et `events` ne gagne ainsi aucune arête dans la matrice.

### 3.3 La ligne

`EventLine` appartient à une commande de l'événement, donc à un jour et un lieu.

| Champ       | Règle                                                                 |
| ----------- | --------------------------------------------------------------------- |
| rubrique    | facultative : « Pains », « Buffet dessert »                           |
| libellé     | obligatoire ; figé à la saisie, même pour un produit choisi           |
| SKU         | facultatif, opaque ; permis pour un fournisseur `workshop` seul       |
| quantité    | entier positif ; en grammes pour un produit au poids                  |
| unité       | avec un SKU, celle du catalogue (pièce ou poids) ; sinon, texte court |
| précision   | facultative : « 14 de chaque »                                        |
| à compléter | case ; bloque l'émission du bon                                       |
| fournisseur | facultatif ; sans lui, la ligne ne va sur aucun bon                   |

Les options d'un produit (« dont 2 tranchés ») se choisissent dans la saisie de la
commande, en E3 ; d'ici là, la précision les dit.

Les lignes s'enregistrent **d'un bloc par commande**, avec la révision lue : deux
personnes qui modifient la même liste ne s'écrasent pas, la seconde reçoit un
409 qui demande de relire. Une ligne retirée s'archive.

### 3.4 La base

Migrations additives, dans le schéma `events`, sans clé étrangère sortante :

- `supplier`, avec l'unicité du nom normalisé et celle du `workshop` en vigueur ;
- `event_line`, avec ses `CHECK` (quantité positive, libellé non vide) ;
- `event_contact`, une ligne au plus par événement ;
- `event_order.lines_revision`, entier, défaut 0.

Retour arrière : supprimer les ajouts, tant qu'aucune ligne n'a été saisie.

## 4. E2 — Le bon de commande

`PurchaseOrder`, un agrégat à lui : son invariant est qu'un bon émis ne bouge
plus. Un bon vaut pour **une commande de l'événement et un fournisseur**.

```mermaid
stateDiagram-v2
  [*] --> emis: émettre
  emis --> remplace: émettre une version de plus
  emis --> annule: annuler
```

- **Tout geste sur un bon charge d'abord l'événement** par son dépôt, qui verrouille
  sa ligne : un déplacement simultané attend, il ne passe pas à côté.
- **Émettre** fige l'événement, le jour, l'heure, le lieu, le contact sur place et
  les lignes du fournisseur. Refus nommés : aucune ligne, une ligne à compléter,
  heure de remise absente, événement archivé.
- **Le numéro** : `BC-<AAAA>-<rang>`, gardé d'une version à l'autre (`v2`). Ce
  n'est pas une pièce comptable, un trou est admis. Le rang vient d'un compteur
  verrouillé par année, jamais d'un `MAX + 1`.
- **La version suivante** montre les écarts : ajouté, retiré, « 4 → 80 ». L'écran
  signale un bon **en retard sur ses lignes** par comparaison, sans drapeau.
- **Le PDF** se tire du contenu figé, avec les briques de `platform/pdf`. Il porte
  « Bon de commande, ne vaut pas facture », sans prix.
- **Chaque entité ne voit que ses lignes.** Le nom du client et l'adresse n'y
  figurent que pour une livraison à faire ; sinon, le nom de l'événement suffit.
- **Table** `events.purchase_order` : contenu figé en `jsonb`, version, auteur,
  instants ; unicité partielle d'un seul bon émis par couple. Ni DELETE, ni
  modification du contenu, tenus par un déclencheur.
- **Les données personnelles sont à part** : nom, téléphone et adresse vivent dans
  des colonnes hors du contenu figé, que le déclencheur laisse seulement **vider**.
  Le bon reste lisible après l'effacement, sans la personne.

| Route                                                    | Geste                        |
| -------------------------------------------------------- | ---------------------------- |
| `PUT /admin/events/:id/orders/:orderId/lines`            | enregistrer les lignes       |
| `POST /admin/events/:id/orders/:orderId/purchase-orders` | émettre, pour un fournisseur |
| `GET /admin/events/:id/purchase-orders/:bonId/pdf`       | télécharger                  |
| `POST /admin/events/:id/purchase-orders/:bonId/cancel`   | annuler                      |
| `GET` et `POST /admin/event-suppliers`                   | les fournisseurs             |

Toutes sous la ressource `events` existante : aucun droit neuf.

## 4 bis. L'organisateur

Une entité du groupe peut organiser un événement, en fournir une part, ou les deux.
C'est donc **une seule liste**, celle des fournisseurs d'E1, qui devient « Entités du
groupe » à l'écran.

- **`event.organizer_id`** désigne une entité de la liste ; nul tant que personne ne
  l'a dit. Une entité archivée y reste, et ne se choisit plus.
- **Le bon le nomme** : « Commandé par <organisateur> ». Émettre sans organisateur se
  refuse. Son nom est figé avec le bon ; en changer met les bons en retard.
- **Le logo La Folie Coffee** ne figure que sur le bon de l'atelier ; celui d'une autre
  entité porte son nom seul (Hugo, 2026-12-28).
  Quand une autre société que celle de LFC organise, ce que LFC doit lui facturer se
  règle hors de l'application ; la règle est à demander au cabinet (Q7).

**Le cas de référence** (Hugo, 2026-12-28, pour lui seul) : la commande à La Folie
Coffee se saisit à la main, en **commande particulier** au nom du client, réglée
« application tierce › Autre : Facturation externe ». Aucun compte maison.

**Tranché par Hugo le 2026-12-28 : « les deux ».** La commande est **au nom du client**
de l'événement et **dit qui l'a commandée**. Aucun compte maison : celui que porte
l'atelier depuis E1 ne sert plus et quitte l'écran.

## 5. E3 — L'envoi au fournil

Depuis le bon de l'atelier, « Commander » ouvre la **commande particulier** qui existe,
préremplie. Elle suit alors le plan, le colisage, puis le retrait ou la livraison.

```mermaid
sequenceDiagram
  participant S as Équipe
  participant E as Événement
  participant P as Commande particulier
  participant L as Commerce
  S->>E: « Commander » depuis le bon de l'atelier
  E->>P: jour, lieu, articles, note, numéro du bon
  S->>P: choisit ou crée la fiche du client, le créneau, valide
  P->>L: commande « facturée hors de l'application »
  L->>L: écrit la commande
  L->>E: rattache la commande au bon, même transaction
```

### 5.1 Un quatrième lieu de règlement

`SettlementVenue` gagne `billed_outside` : « facturée hors de l'application ». Les trois
lieux d'aujourd'hui disent « déjà réglé » ou « à encaisser » ; celui-ci ne dit **rien du
paiement**. Il hérite de la famille `isSettledOutsideUs` : aucune facture, aucun
prélèvement, hors du chiffre d'affaires web, de la fidélité et de l'export comptable,
révisable après l'arrêt.

| Question nommée            | Réponse pour `billed_outside`                                        |
| -------------------------- | -------------------------------------------------------------------- |
| `collectsAtHandover`       | non                                                                  |
| `customerMailsAllowed`     | non : l'organisateur tient la relation avec le client                |
| `allowsNoShow` (**neuve**) | non : une commande non remise s'annule, seul geste qui rouvre le bon |
| en ligne, par le client    | ni annulation ni modification : « adressez-vous à l'organisateur »   |
| libellé partout            | « Facturée hors de l'application »                                   |

- **Le bon de livraison ne dit aucun prix** : quantités seules, comme une commande
  interne, avec sa mention. La cliente lirait sinon nos montants à côté de la facture de
  l'organisateur.
- **Le reliquat** d'une telle commande ne devient jamais « à régler en boutique » : elle
  serait encaissée. Il se transforme offert, ou s'abandonne.
- **Les lecteurs que le compilateur ne voit pas**, à traiter dans le lot : le `CASE` SQL
  de `prisma-flow-rate.reader.ts` (une seule commande y ferait échouer tout le taux) et
  son contrat ; le rapport « réglées hors système », dont elle est exclue ;
  `order-no-show.ts`, `outside-settlement-gap.ts` et le `default` d'`order-format.ts`
  côté écran ; le message du déclencheur, qui dit « déjà réglée ».
- **Il n'existe qu'avec un bon** : la passation le refuse sans `eventPurchaseOrderId`, et
  refuse un bon avec un autre lieu. L'écran ordinaire ne le propose pas.
- **La livraison** suit la règle commune : seul un lieu qui encaisse au retrait la refuse
  (`collectsAtHandover`). L'équipe livre un particulier selon son propre réglage, frais de
  la zone ou offerts
  ([`livraison-par-clientele.md`](../livraisons/clientele/livraison-par-clientele.md)).
- **Jamais offerte et facturée ailleurs à la fois** : l'offre primerait à la lecture, et le
  papier porterait des prix. La passation le refuse.
- **En base** : la valeur d'enum seule dans sa migration, puis le déclencheur.
  `orders_shop_till_shape` ne change pas : ces commandes sont saisies au comptoir, par un
  particulier. Une valeur d'enum ne se retire pas.
- 🔴 **Deux déploiements.** Un code qui ne connaît pas la valeur échoue sur toute requête
  qui la rencontre : la liste du jour, le fournil, les tournées. Le premier déploiement
  apporte la valeur et tous ses lecteurs ; le bouton « Commander » vient au suivant. **Le premier est
  bâti (E3a, 2026-12-29)** : son état est au § 9 de
  [`commande-particulier-reglee-en-boutique.md`](../commandes/passation/commande-particulier-reglee-en-boutique.md). Un
  retour arrière ne descend alors jamais sous le premier.

### 5.2 Les deux noms

- **Le client** est l'acheteur de la commande : une fiche particulier, cherchée puis
  choisie ou créée par l'équipe comme au comptoir, préremplie du nom et du téléphone de
  l'événement. Jamais rattachée d'office : deux homonymes ne se confondent pas.
- **L'organisateur** se lit sur le bon, déjà figé : rien ne s'ajoute à la commande. Sa
  fiche montre le bon, l'événement et l'organisateur, lus par `EventPurchaseOrders`.
- **Au fournil et chez le livreur**, la **note de commande** les porte : « Réveillon —
  commandé par <organisateur> ». L'écran la préremplit, l'équipe peut la compléter. La
  cliente la lit aussi, sur le bon de livraison.
- **Au colisage**, la note n'arrive pas : le poste lit le nom du client.
- **Livraison** : l'adresse de l'événement et `deliveryContact`.

### 5.3 Le rattachement au bon

- **Le canal** : `events/channels/commerce/` déclare `EventPurchaseOrders`,
  implémenté par `events`, appelé par `orders` dans la transaction de la commande
  (`StaffPlacementBinding.afterPlace`). Un refus annule la commande.
- **`events.supply_order`** : bon, commande de l'événement, fournisseur, commande
  passée, auteur, instants. Unicité partielle d'**un seul lien en vigueur par commande
  d'événement et par fournisseur**, toutes versions du bon confondues : la version 2 ne
  fait pas produire deux fois.
- **Refusé**, sous le verrou de l'événement : un bon qui n'est pas celui de l'atelier, ou
  plus en vigueur ; un autre jour ; un lien dont la commande vit. Jugé une première fois
  avant de composer, puis dans la transaction.
- **Repasser** n'est possible que si la commande liée est **annulée**, lu par
  `EventLinkedOrders` (déclaré par `events`, implémenté par `orders`). La repasse ferme
  l'ancien lien et pose le neuf, sous le même verrou.
- **La clé d'intention** porte le bon : la même clé sur un autre bon est un autre geste.
- **Les droits** : « Commander » demande `events:write` **et** `b2b_place_order:write`.
- **Un événement dont le client a un compte** ne passe pas par là : son devis se facture
  dans l'application, et cette commande ne doit pas l'être en plus. Le bouton le dit ;
  c'est un lot à part.

### 5.4 Les articles

- La commande particulier vend le **rayon public**. `EventArticles` lit aujourd'hui la
  vue pro : il passe à la vue publique, sans quoi un produit choisi serait refusé au
  moment de commander.
- **Une ligne sans SKU, ou dont le produit n'est pas au rayon public, n'entre pas au
  plan.** L'écran les liste avant l'envoi : « à transmettre au fournil à la main ».
- Les options (tranchage) se choisissent dans la saisie.

### 5.5 Après l'envoi

| Ce qui change                            | Ce qui se passe                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| une ligne de l'atelier                   | bon version 2 ; la commande se modifie par l'écran existant, l'événement y mène |
| le jour de l'événement ou de sa commande | refusé tant qu'une commande liée est vivante, en la nommant                     |
| l'événement ou sa commande se retire     | refusé de même : annuler la commande d'abord                                    |
| l'heure ou le lieu                       | admis ; à reporter sur la commande, que l'événement montre                      |
| la commande liée est annulée             | l'événement le dit, et on peut commander de nouveau                             |
| le client sans compte s'efface           | la commande et sa fiche restent : elles suivent les règles des commandes        |

L'événement montre le numéro, l'état et le **jour** de la commande liée, avec un lien : si
ce jour a changé de l'autre côté, il le signale. Les quantités ne se comparent pas ligne à
ligne, on ouvre la commande.

Rien ne se corrige tout seul au fournil : après l'arrêt du plan, une modification
silencieuse serait une erreur de production.

## 6. Les lots et leurs tests

| Lot    | Contenu                                        | Preuves principales                                                                                                                                                                    |
| ------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **E1** | contact, fournisseurs, lignes, écrans          | contact et termes exclusifs ; compte non maison refusé ; deux saisies simultanées ; ligne d'un autre jour                                                                              |
| **E2** | bon, versions, PDF                             | contenu figé malgré une ligne modifiée ; écarts de version ; aucune ligne d'une autre entité dans le PDF ; effacement de la personne                                                   |
| **E3** | lieu `billed_outside`, envoi au fournil, suivi | commande au plan du bon jour ; livraison et retrait ; **hors facture, CA et export** ; aucun e-mail au client ; double envoi ; version 2 sans seconde commande ; déplacement simultané |

Chaque lot se déploie seul. **E1 et E2 suffisent** à préparer le cas de référence,
la commande LFC restant alors saisie à la main.

## 7. Plus tard

- **Le devis depuis les lignes** : un prix de vente par ligne, vers le devis libre
  qui existe (`les-evenements.md`, § 9). La cliente reçoit **une** facture ; ce que
  les entités se doivent est une autre question, pour le cabinet.
- **La facture libre payée par lien** (L8 de
  [`plan-facture-libre.md`](../comptabilite/facturation/plan-facture-libre.md)).
- **Envoyer le bon par e-mail** : `events → mail` est interdit par la matrice
  aujourd'hui, c'est une décision d'architecture.
- **Un produit hors catalogue au plan** : il lui faut une fiche ou un poste.

## 8. À trancher par Hugo

| N°  | Question                                                                    | Proposition                                                                |
| --- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Q1  | Au nom de qui la commande arrive-t-elle à LFC ?                             | **tranché le 2026-12-28** : du client, en disant qui l'a commandée (§ 5.2) |
| Q2  | Quelles entités mettre dans la liste au départ ?                            | LFC et la cuisine qui fait les plats                                       |
| Q3  | Le nom du client sur un bon sans livraison ?                                | non, le nom de l'événement suffit                                          |
| Q4  | LFC livre-t-il chez un particulier avec une commande maison ?               | oui ; à trancher avant E1, car l'adresse se saisit là                      |
| Q5  | Combien de temps garder le nom, le téléphone et l'adresse ?                 | à fixer avec le registre RGPD                                              |
| Q6  | Un événement d'un de nos restaurants commande-t-il avec son propre compte ? | **oui, par Q1** : le restaurant en est l'organisateur                      |
| Q7  | LFC facture-t-il l'organisateur quand il est d'une autre société ?          | à demander au cabinet ; hors de l'application d'ici là                     |

## 9. Ce que la contradiction a changé

- **Bloquant** : la version 2 d'un bon ouvrait une seconde production ; le
  brouillon partagé faisait perdre le lien (§ 5).
- **Sérieux** : contrôle du jour et de l'état du bon, verrou de l'événement,
  commande d'événement déplacée ou retirée seule, contact de livraison (§ 5) ;
  données personnelles effaçables (§ 4) ; unités et options du catalogue (§ 3.3).
- **E3, le 2026-12-28** : trois bloquants (le taux des rattrapages, les prix sur le bon de
  livraison, la note promise au colisage) et douze sérieux, traités au § 5. Retirés
  comme superflus : les noms figés sur la commande, l'écart des quantités, le no-show.
- **À vérifier avant la mise en production d'E3b** : la livraison d'un particulier ouverte
  à l'équipe, et les zones desservies.
