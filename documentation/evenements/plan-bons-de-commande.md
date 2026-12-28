# Plan — les lignes d'un événement et ses bons de commande par entité

> 🟦 **E1 et E2 sont bâtis, sur `dev`** (2026-12-28, demandés par Hugo) : leur état
> est dans [`les-evenements.md`](les-evenements.md), § 10 et § 11. **Restent
> l'organisateur (§ 4 bis) et E3.** Relu par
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

## 4 bis. L'organisateur — avant de livrer E2

Une entité du groupe peut organiser un événement, en fournir une part, ou les deux.
C'est donc **une seule liste**, celle des fournisseurs d'E1, qui devient « Entités du
groupe » à l'écran.

- **`event.organizer_id`** désigne une entité de la liste ; nul tant que personne ne
  l'a dit. Une entité archivée y reste, et ne se choisit plus.
- **Le compte** d'une entité est celui au nom duquel **elle commande** à LFC. Il
  s'ouvre à toutes, plus seulement à l'atelier : le `CHECK supplier_account_shape`
  s'assouplit.
- **Le bon le nomme** : « Commandé par <organisateur> ». Émettre sans organisateur se
  refuse. Son nom est figé avec le bon ; en changer met les bons en retard.
- **Le logo La Folie Coffee** ne figure que sur le bon de l'atelier ; celui d'une autre
  entité porte son nom seul (Hugo, 2026-12-28).
- **La commande à LFC** (E3) part du compte de l'organisateur, et affiche le nom de
  l'événement.

🔴 **Interne ne veut pas dire « même société ».** Pour l'instant aucune commande
d'événement ne se facture ici (Hugo, 2026-12-28) : le compte de l'organisateur est
marqué « maison », et la commande garde ce qu'elle aurait valu. Quand une autre
société que celle de LFC organise, ce que LFC doit lui facturer reste à faire hors de
l'application, et la règle est à demander au cabinet.

**Le cas de référence** (Hugo, 2026-12-28, pour lui seul) : la commande à La Folie
Coffee se saisit à la main, en **commande particulier** au nom du client, réglée
« application tierce › Autre : Facturation externe ». Aucun compte maison.

🔴 **À retrancher avant E3** : au nom de qui la commande arrive au fournil. Hugo a
trouvé « bizarre » (2026-12-28) que l'organisateur commande par un compte maison. La
proposition est une commande **au nom du client de l'événement**, « facturée hors de
l'application » ; l'organisateur ne serait qu'une mention. Le compte décrit ci-dessus
et tout le § 5 attendent cette décision. **E3 ne se bâtit pas d'ici là.**

## 5. E3 — L'envoi au fournil

```mermaid
sequenceDiagram
  participant S as Équipe
  participant E as Événement
  participant C as Saisie de l'équipe
  participant L as Commerce
  S->>E: « Commander à LFC » depuis le bon
  E->>C: compte de l'organisateur, jour, lieu, lignes avec SKU
  S->>C: vérifie, choisit le créneau, valide
  C->>L: commande et identifiant du bon
  L->>L: écrit la commande interne
  L->>E: rattache la commande au bon, même transaction
```

- **Le canal** : `events/channels/commerce/` déclare `EventPurchaseOrders`,
  **implémenté par `events`** et appelé par le commerce. L'arête
  `lafoliecoffee → events : port uniquement` existe déjà.
- **La charge** : `adminPlaceOrderPayloadSchema` gagne `eventPurchaseOrderId`,
  facultatif, exclusif de `plannedColumnId`.
- 🔴 **Sans brouillon.** Ouverte depuis un bon, la saisie ne lit, n'enregistre et
  n'efface aucun brouillon : un brouillon repris perdrait le lien, et avec lui la
  garde contre la facture et le double envoi.
- **Le rattachement** se fait dans la transaction de la commande, sous le verrou
  de l'événement. S'il refuse, la commande n'est pas écrite. Il reçoit la société,
  le jour, l'acheminement, les SKU et les quantités, et refuse :
  - une commande qui n'est pas **maison**, jugée sur la commande composée : elle
    ferait naître une vraie facture, en plus de celle émise hors de l'application ;
  - un bon annulé ou remplacé entre-temps ;
  - un autre compte ou un autre jour que ceux du bon.
  - Un lieu, un produit ou une quantité différents passent, et l'écart s'affiche.
- 🔴 **Une seule commande vivante par commande d'événement et par fournisseur**,
  toutes versions du bon confondues : la version 2 ne fait pas produire deux fois.
  La table `events.supply_order` porte ce lien, avec une unicité partielle sur le
  lien en vigueur. Il n'est libéré que si la commande précédente est annulée,
  vérifié sous le même verrou.
- **La livraison chez un particulier** : l'événement préremplit l'adresse, jamais
  la première du compte de l'organisateur, et envoie `deliveryContact`. Sans lui, la fiche se
  replie sur le détenteur du compte, et le livreur appellerait LFC. Le bon de
  livraison nomme l'organisateur : le nom de l'événement s'y ajoute. Une adresse
  hors zone se refuse comme aujourd'hui.
- **Une ligne sans SKU n'entre pas au plan.** Elle reste sur le bon, et l'écran la
  liste avant l'envoi : « à transmettre au fournil à la main ».

### Après l'envoi

| Ce qui change                            | Ce qui se passe                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------- |
| une ligne LFC                            | bon version 2 ; la commande se modifie par l'écran existant, l'événement y mène |
| le jour de l'événement ou de sa commande | refusé tant qu'une commande liée est vivante, en la nommant                     |
| l'événement ou sa commande se retire     | refusé de même : annuler la commande d'abord                                    |
| l'heure ou le lieu                       | admis ; l'écart avec la commande liée s'affiche                                 |
| la commande liée est annulée             | l'événement le dit, et on peut commander de nouveau                             |

Rien ne se corrige tout seul au fournil : après l'arrêt du plan, une
modification silencieuse serait une erreur de production.

L'état de la commande se lit par un second port, `EventLinkedOrders`, déclaré par
`events` et implémenté par `orders` : numéro, état, jour, lieu et quantités.
`events` en déduit l'écart.

## 6. Les lots et leurs tests

| Lot    | Contenu                               | Preuves principales                                                                                                                                                                                        |
| ------ | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **E1** | contact, fournisseurs, lignes, écrans | contact et termes exclusifs ; compte non maison refusé ; deux saisies simultanées ; ligne d'un autre jour                                                                                                  |
| **E2** | bon, versions, PDF                    | contenu figé malgré une ligne modifiée ; écarts de version ; aucune ligne d'une autre entité dans le PDF ; effacement de la personne                                                                       |
| **E3** | envoi au fournil, suivi               | commande au plan du bon jour ; **hors facture et prélèvement** ; double envoi ; version 2 sans seconde commande ; déplacement simultané ; deux événements préparés ensemble ; compte démarqué, refus total |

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

| N°  | Question                                                                    | Proposition                                                                   |
| --- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Q1  | Au nom de qui la commande arrive-t-elle à LFC ?                             | **à trancher avant E3** (§ 4 bis) ; proposé : au nom du client de l'événement |
| Q2  | Quelles entités mettre dans la liste au départ ?                            | LFC et la cuisine qui fait les plats                                          |
| Q3  | Le nom du client sur un bon sans livraison ?                                | non, le nom de l'événement suffit                                             |
| Q4  | LFC livre-t-il chez un particulier avec une commande maison ?               | oui ; à trancher avant E1, car l'adresse se saisit là                         |
| Q5  | Combien de temps garder le nom, le téléphone et l'adresse ?                 | à fixer avec le registre RGPD                                                 |
| Q6  | Un événement d'un de nos restaurants commande-t-il avec son propre compte ? | **oui, par Q1** : le restaurant en est l'organisateur                         |
| Q7  | LFC facture-t-il l'organisateur quand il est d'une autre société ?          | à demander au cabinet ; hors de l'application d'ici là                        |

## 9. Ce que la contradiction a changé

- **Bloquant** : la version 2 d'un bon ouvrait une seconde production ; le
  brouillon partagé faisait perdre le lien (§ 5).
- **Sérieux** : contrôle du jour et de l'état du bon, verrou de l'événement,
  commande d'événement déplacée ou retirée seule, contact de livraison (§ 5) ;
  données personnelles effaçables (§ 4) ; unités et options du catalogue (§ 3.3).
- **À vérifier avant E3** : les destinataires des e-mails d'une commande maison,
  l'accès de ce compte aux produits voulus, et le refus hors zone côté serveur.
