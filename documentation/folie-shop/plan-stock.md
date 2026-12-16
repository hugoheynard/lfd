# Plan du stock de la Folie Shop

> **État : 🟡 en production, sauf la vente en ligne** (2026-12-16). S1 à S11 sont
> en production, écrans compris. La partie boutique de S9 attend le plan de la
> boutique en ligne. Le détail est dans « Où on en est », ci-dessous. Le flux est
> celui de Hugo.
> Décidé par Hugo le 2026-12-14 : les achats sont suivis en amont de la
> réception (« pour suivre ce qui va arriver »), et le plan couvre tout ce
> qu'un stock complet demande : disponible, scan, cartons, seuils, retards,
> réservation, précommande, retours, coût complet et valeur, factures
> fournisseur, inventaire tournant, adresses d'entrepôt, prévisions. Les
> autres choix sont les miens, chacun avec sa raison ; le § 13 liste ce que
> Hugo tranche avant le bâti. Le plan touche l'argent (le coût et la valeur
> du stock) : `vitruve` l'a contredit le 2026-12-14, et ses cinq objections
> bloquantes sont reprises (clé du solde, revalorisation, registre de valeur,
> transitions des réservations, contingent de précommande). Complété le même
> jour, à la demande de Hugo, de ce qu'un outil de stock de marque textile fait
> de mieux : saisons et budget d'achat, liste de colisage, retours au
> fournisseur, retrait et expédition depuis une boutique, kits, scan sans
> réseau.

> **Pour comprendre comment ça marche**, lire la doc d'état :
> [`le-stock-et-les-achats.md`](le-stock-et-les-achats.md). Ce plan garde le
> pourquoi et ce qui reste à confirmer.

## Où on en est

Au 2026-12-16, l'outil suit la marchandise **de la commande au fournisseur
jusqu'à la vente en boutique**, avec ce qu'elle a coûté, au serveur et au
back-office. Il ne vend pas en ligne : le stock est prêt pour la boutique, qui
n'existe pas encore.

```mermaid
flowchart LR
    P["Saison, budget, prévisions"] --> F["Commande fournisseur"]
    F --> C["Conteneur"]
    C --> R["Réception au scan"]
    R --> E["Stock de l'entrepôt"]
    E --> T["Transferts, kits, inventaires"]
    T --> V["Boutiques"]
    T --> S["Stock du web"]
    S -.-> W["Vente en ligne"]
    classDef fait fill:#d7f0dd,stroke:#2e7d4f,color:#111
    classDef reste fill:#f3f3f3,stroke:#999,color:#111
    class P,F,C,R,E,T,V,S fait
    class W reste
```

En vert, ce qui est bâti ; en gris, ce qui reste.

**Ce que l'équipe peut faire**

- **Acheter** : fournisseurs, cartons, commandes, conteneurs et leurs dates,
  liste de colisage ; saisons, budget, prévisions et propositions de commande.
- **Recevoir** au scan, même sans réseau : les lectures restent sur le poste et
  partent une seule fois au retour du réseau.
- **Contrôler ce qu'on paie** : facture rapprochée de la commande et du reçu,
  frais arrivés après coup, retour au fournisseur et avoir, annulation d'une
  erreur validée.
- **Répartir** : transferts, stock du web, rangement, réassort proposé, kits.
- **Compter** : inventaires, petite liste du jour, pertes, ventes d'une boutique,
  approbation par une deuxième personne.
- **Savoir ce que vaut le stock** : aujourd'hui, à une date passée, sur une
  période, et un export par mois fini.

**État de chaque lot**

| Lot | Sujet                           | État                                                                        | Commits principaux                                                           |
| --- | ------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| S1  | Le socle du stock               | ✅ en production                                                            | `bdd283913`, `db7fb3610`                                                     |
| S2  | Les réservations                | ✅ en production                                                            | `af673ed1d`, `8982fe80a`                                                     |
| S3  | Les achats                      | ✅ en production                                                            | `83b8de320`, `8fa9afc57`                                                     |
| S4  | Les conteneurs                  | ✅ en production                                                            | `c15b46821`, `ce23653a1`                                                     |
| S5  | La réception et la valeur       | ✅ en production                                                            | `4ab76959b`                                                                  |
| S6  | Transferts, inventaires, pertes | ✅ en production                                                            | `2e280b011`, `564107bec`                                                     |
| S7  | Factures, retours, valeur       | ✅ en production                                                            | `8ca079964`, `2e538579d`, `3722250cf`                                        |
| S8  | Réassort, saisons, prévisions   | ✅ en production                                                            | `e46d7ffde`, `4ed64fe22`                                                     |
| S9  | Précommandes, retours clients   | ✅ le stock, en production ; 📝 la boutique, qui attend son plan (§ 12 bis) | `67d3e5e06`                                                                  |
| S10 | Kits                            | ✅ en production                                                            | `3e0081470`                                                                  |
| S11 | Les écrans                      | ✅ en production                                                            | `aed2c4055`, `b631ac0c5`, `d1a4e9302`, `6f787040d`, `0baf42be3`, `6cd3334fc` |

**Avant de s'en servir**

- Accorder les trois droits (`folie_shop_stock`, `folie_shop_purchasing`,
  `folie_shop_stock_value`) à l'écran des rôles : aucune migration ne les donne.
- Régler le **seuil d'approbation** (Valeur, Approbations) : d'ici là, tout écart
  et toute perte attendent une deuxième personne (§ 5.8).
- Essayer sur place : le scan avec une vraie douchette, et une planche
  d'étiquettes sur papier. Les deux n'ont été éprouvés que dans Chromium.

**Ce qu'il faut savoir**

- ⚠️ **Saisir les ventes et les pertes avant de compter** : une pièce déjà vue
  manquante serait retirée deux fois, et le système ne peut pas le voir (§ 8).
- ⚠️ Garder un produit dans **une seule saison de vente à la fois** (§ 10.5).
- Un transfert remis en brouillon garde ce qui est déjà pris, mais ces pièces ne
  sont plus réservées. L'écran le dit.
- Un retour au fournisseur **expédié par erreur** se solde par un refus, puis un
  inventaire remet les pièces (§ 4.8).
- À l'arrivée d'un transfert, les pièces abîmées se comptent avec les autres,
  puis partent en quarantaine par un second transfert.
- Un conteneur qui part vers un autre entrepôt que celui de sa commande ne
  prévient pas les précommandes quand son contenu change (§ 7.2).

**Ce qui reste**

- **La boutique en ligne**, dont le plan doit tenir le § 12 bis : vendre,
  rembourser, prévenir le client. Les portes du stock existent, sans appelant.
- Le format de l'export comptable (§ 13, Q6), et la durée de conservation du nom
  de qui a compté, approuvé ou saisi (`documentation/legal/rgpd-registre.json`).
- Un conteneur en retard ne liste pas encore les précommandes qu'il touche.

Les choix faits en bâtissant sont dans les blocs « Tranché au bâti » : § 4.3
(S3), § 4.5 (S4), § 5.4 (S2), § 5.6 (S5), § 5.7, § 5.8 et § 8 (S6), § 4.8 et
§ 9.3 (S7), § 10.5 (S8), § 7.6 (S9 et S10), § 6 (S11). Ceux de S3 à S11
attendent la confirmation de Hugo.

## 1. En deux mots

On commande des produits à un fournisseur. Ils arrivent par conteneur, on les
range dans un ou plusieurs **entrepôts**, puis on les **répartit** entre les
points de vente : les boutiques physiques et la boutique en ligne.

Le système suit chaque pièce à chaque étape. Pour chaque article et chaque
lieu, il sait dire trois nombres :

| Nombre         | Ce que c'est                                                                |
| -------------- | --------------------------------------------------------------------------- |
| **physique**   | les pièces présentes, qu'on pourrait toucher                                |
| **disponible** | le physique moins ce qui est déjà promis (un panier, un transfert préparé)  |
| **à venir**    | ce qui est commandé ou en route vers ce lieu, avec sa date d'arrivée prévue |

```mermaid
flowchart LR
    PO["Commande fournisseur<br/>(en cartons ou en pièces)"] --> C["Conteneur<br/>(en route, avec sa date)"]
    C --> R["Réception à l'entrepôt<br/>(on scanne ce qui est arrivé)"]
    R --> W["Stock de l'entrepôt<br/>(rangé à une adresse)"]
    W --> T["Transfert<br/>(la répartition, proposée par les seuils)"]
    T --> S1["Boutique physique"]
    T --> S2["Boutique en ligne"]
    S1 -. "retrait ou expédition pour le web" .-> CL
    S2 --> CL["Client"]
    CL -. retour .-> W
```

Quatre règles tiennent tout le reste :

1. **Le stock ne descend jamais sous zéro**, et on ne promet jamais plus que
   ce qu'il y a. La base le refuse elle aussi, même si deux gestes se croisent.
2. **Rien ne bouge sans trace.** Chaque entrée et chaque sortie est un
   mouvement écrit, daté, signé, qui ne s'efface pas. Une erreur se corrige par
   un mouvement inverse, jamais en réécrivant le passé.
3. **Ce qu'on compte fait foi.** À la réception, à l'arrivée d'un transfert ou
   d'un retour, on saisit ce qu'on a **compté** (de préférence en scannant),
   pas ce qui était annoncé. L'écart se voit et a un nom.
4. **Chaque pièce a un coût.** Prix fournisseur plus sa part de fret, de
   douane et de transport : c'est ce qui donne la valeur du stock et la marge.

---

## 2. Où ça vit

Deux sous-contextes du bloc `folie-shop`, dans le schéma `folie_shop`, comme
le catalogue (plan du catalogue, § 3 : un sous-contexte ne prend son propre
bloc que le jour où un deuxième métier s'en sert).

| Sous-contexte | Dossier                      | Ce qu'il possède                                                                                                                                                                      |
| ------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Les achats    | `src/folie-shop/purchasing/` | fournisseurs, cartons fournisseur, commandes fournisseur, conteneurs et listes de colisage, frais d'approche, factures fournisseur, retours au fournisseur, saisons et budget d'achat |
| Le stock      | `src/folie-shop/stock/`      | emplacements, adresses, mouvements, soldes, réservations, réceptions, transferts, inventaires, retours clients, sources d'une commande, kits, valeur, seuils, prévisions              |

**Pourquoi deux et pas un.** L'achat parle de ce qu'on **attend** et de ce
qu'on **doit** ; le stock, de ce qu'on **a**. La réception est le geste qui les
relie : elle se fait au stock, contre un conteneur des achats, et elle rend
aux achats ce qui a été reçu. Chacun publie ses lectures à l'autre par
`channels/` ; aucun ne lit les tables de l'autre. Le jour où le café
achèterait au même fournisseur, les achats sortent en bloc sans emporter le
stock textile.

**La clé d'un article est le SKU** de la déclinaison (plan du catalogue,
§ 5.4 : il ne change jamais). Le stock ne lit pas les tables du catalogue : il
lit `SellableVariantsReader` et `VariantSnapshotReader`
(`catalogue/channels/`, qui porte déjà le GTIN), plus deux lectures que le
catalogue ajoute (§ 11) : `VariantByBarcodeReader` et
`VariantClassificationReader` (par SKU : produit, catégorie, taille, couleur et
référence fournisseur, que la déclinaison porte déjà). Il écoute ses faits.

**Les droits.** Trois ressources neuves, ajoutées à `StaffResource` par la
migration du lot qui les ouvre, et accordées **à l'écran**
(`/admin/staff-roles`), jamais par la migration : `folie_shop_stock`
(emplacements, mouvements, transferts, inventaires), `folie_shop_purchasing`
(fournisseurs, commandes, conteneurs, saisons, budget) et
`folie_shop_stock_value` (tout ce qui montre ou écrit un coût : frais,
change, factures, valeur, marge). Le coût est une information de direction :
une personne d'entrepôt compte des pièces sans voir ce qu'elles valent.
Chaque route porte `@AdminSurface` sur sa ressource, `:write` pour les
gestes. Une perte ou un écart d'inventaire au-delà du seuil de valeur (§ 5.8)
demande une approbation par une autre personne (§ 5.8) : une perte importante
ne se valide pas par la seule personne qui l'a constatée.

**La séparation tenue par une porte.** `context-boundaries` et
`prisma-model-ownership` raisonnent par bloc, et les deux sous-contextes sont
dans le même bloc : sans porte, « aucun ne lit les tables de l'autre » se
perdrait au premier raccourci. S1 arme une porte `folie-shop-subcontexts`, sur
le modèle de `production-subcontexts` : le catalogue, les achats et le stock
ne s'atteignent que par leur `channels/`, et chaque modèle Prisma `FolieShop*`
a un seul sous-contexte propriétaire.

**Prêt à servir un autre métier, sans le servir encore** (décidé par Hugo le
2026-12-14). Le stock reste un sous-contexte de la Folie Shop tant qu'un
deuxième métier réel ne s'en sert pas. Mais trois choix coûtent presque rien
aujourd'hui et une migration de données demain, parce qu'ils touchent la clé
du solde et du registre :

1. **Une clé d'article opaque** : les tables disent `item_ref`, pas `sku`.
   Pour la Folie Shop, `item_ref` est le SKU de la déclinaison, et le domaine
   comme ce document continuent de dire « SKU ». Le stock ne connaît déjà
   l'article que par les lectures du catalogue.
2. **Une unité par article** : `StockItem (item_ref) → unit` (`piece`, `gram`,
   `millilitre`), posée à la première entrée et jamais changée ensuite ; toutes
   les quantités sont des entiers dans cette plus petite unité. Pour la Folie
   Shop, tout est `piece`. Les conversions (un sac de 25 kg) et les cartons
   restent aux achats.
3. **Un lot dans la clé** : le solde et le registre portent `lot_ref`, qui vaut
   `NONE` pour un article qui ne se suit pas par lot. Pour la Folie Shop,
   toujours `NONE` : une colonne de plus, qu'aucun écran ne montre. Une valeur
   par défaut, plutôt qu'une colonne nullable, garde l'unicité du solde simple.

Les dates limites, la sortie par péremption (FEFO) et la transformation (une
recette qui consomme des matières) **ne s'écrivent pas maintenant** : le jour où
un métier en a besoin, elles s'ajoutent sans toucher à la clé.
---

## 3. Les mots

| Français             | Anglais                         | Ce que c'est                                                                                           |
| -------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| fournisseur          | `supplier`                      | à qui on achète                                                                                        |
| carton fournisseur   | `supplierPack`                  | le conditionnement dans lequel un fournisseur vend : 12 pièces d'un SKU, ou un assortiment de tailles  |
| commande fournisseur | `purchaseOrder`                 | ce qu'on a commandé, en cartons ou en pièces                                                           |
| conteneur            | `shipment`                      | un envoi physique, avec ses dates ; conteneur maritime, colis express ou palette                       |
| frais d'approche     | `landedCost`                    | fret, douane, transitaire, assurance : ce qui s'ajoute au prix fournisseur                             |
| facture fournisseur  | `supplierInvoice`               | ce que le fournisseur nous facture, rapproché de ce qu'on a commandé et reçu                           |
| emplacement          | `location`                      | un lieu qui tient du stock : un entrepôt ou un point de vente                                          |
| adresse              | `bin`                           | une case dans un emplacement : allée, étagère, niveau                                                  |
| mouvement            | `stockMovement`                 | une entrée ou une sortie, écrite une fois                                                              |
| solde                | `stockLevel`, `stockAllocation` | le physique d'un SKU à une adresse et pour un emplacement ; à l'emplacement, le physique et le réservé |
| réservation          | `stockReservation`              | une promesse posée sur un emplacement : un panier, un transfert préparé, une précommande               |
| réception            | `receipt`                       | le comptage d'un conteneur arrivé                                                                      |
| transfert            | `transfer`                      | la répartition : un envoi d'un emplacement à un autre                                                  |
| inventaire           | `stockCount`                    | un comptage qui corrige le solde                                                                       |
| retour client        | `customerReturn`                | une pièce qui revient d'un client, contrôlée avant de rentrer                                          |
| seuil                | `replenishmentRule`             | le minimum et la cible d'un SKU à un emplacement                                                       |
| coût moyen           | `averageCost`                   | valeur ÷ quantité d'un SKU pour la société, calculé à la lecture, jamais stocké arrondi                |
| saison               | `season`                        | une période de vente (`PE27`, `AH27`) et la période d'achat qui la prépare                             |
| budget d'achat       | `openToBuy`                     | ce qu'on s'autorise à acheter pour une saison et une catégorie, en euros de coût                       |
| liste de colisage    | `packingList`                   | le contenu d'un conteneur, carton par carton, tel que le fournisseur l'annonce                         |
| retour fournisseur   | `supplierReturn`                | des pièces renvoyées au fournisseur (défaut, erreur), contre un avoir                                  |
| kit                  | `kit`                           | un article vendu comme un seul SKU, fait d'autres SKU (un coffret)                                     |
| source d'expédition  | `fulfillmentSource`             | l'emplacement d'où part une commande en ligne : le stock du web, ou une boutique                       |

« Conteneur » est le mot de Hugo. En anglais `shipment` : un envoi n'est pas
toujours un conteneur maritime, et le modèle est le même pour un colis de
réassort express.

---

## 4. Les achats

### 4.1 `Supplier` — le fournisseur

Nom, pays (`CountryCode`), contact, **devise de facturation** (`CurrencyCode`,
ISO 4217), délai de fabrication et délai de transport habituels en jours (les
prévisions s'en servent, § 10.3). **Invariants** : on n'archive pas un
fournisseur qui a une commande ouverte ou une facture non rapprochée
(`SupplierHasOpenOrdersError`, qui dit laquelle) ; le nom est unique parmi les
fournisseurs non archivés.

### 4.2 `SupplierPack` — le carton fournisseur

Un fournisseur vend rarement à la pièce. Un carton est soit **uni** (12 pièces
d'un même SKU), soit un **assortiment** (pour un modèle et une couleur :
1 S, 2 M, 2 L, 1 XL). Il porte le fournisseur, sa référence chez lui, son
contenu `(SKU, pièces)` et, facultatif, le code-barres du carton.
**Invariants** : au moins une ligne, chaque quantité ≥ 1, pas deux fois le
même SKU ; un carton déjà utilisé dans une commande ne change plus de
contenu (il s'archive, et on en crée un autre) — sinon la réception d'une
commande passée lirait un contenu qui n'était pas celui commandé.

### 4.3 `PurchaseOrder` — la commande fournisseur

Un fournisseur, une référence (la nôtre, `PO-2026-0001`, et celle du
fournisseur, facultative), la devise du fournisseur, l'**entrepôt de
destination** et une **date d'arrivée estimée** (par défaut la date de
commande plus les délais du fournisseur, § 4.1, et corrigeable), et des
lignes. C'est ce qui donne un à venir par entrepôt et une date **avant** que
la marchandise soit en conteneur, donc ce qui permet de précommander tôt. Une ligne
se commande **en cartons** (`pack`, nombre de cartons) ou **en pièces**
(`SKU`, quantité) ; une ligne en cartons est développée en pièces par SKU à la
commande, et c'est en pièces que tout le reste compte. Chaque ligne porte son
**prix unitaire** dans la devise du fournisseur, en unité mineure entière
(centimes de dollar, fen de yuan), jamais un flottant.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> placed: passer la commande
    draft --> cancelled: abandonner
    placed --> cancelled: annuler, si rien n'est expédié
    placed --> closed: tout est reçu, ou solder le reste
    closed --> [*]
    cancelled --> [*]
```

- **Brouillon** : les lignes se modifient librement. Une ligne vise un SKU qui
  existe et n'est pas arrêté (`SellableVariantsReader`, lu au geste qui ajoute
  la ligne).
- **Passée** : les lignes sont figées. Une quantité se corrige par un geste
  nommé (« le fournisseur ne livrera que 80 »), qui ne descend pas sous ce qui
  est déjà expédié.
- **Soldée** : tout est reçu, ou Hugo solde le reste (« le reste ne viendra
  pas ») ; ce qui n'est pas venu sort de l'à venir.
- **Annulée** : seulement tant qu'aucun conteneur n'emporte une de ses lignes.

Le reste à expédier d'une ligne = commandé − mis en conteneur ; on ne met pas
en conteneur plus que ce qui reste (`ShipmentExceedsOrderError`). Un
fournisseur qui envoie plus que commandé se constate **à la réception**.

Une commande passée peut naître d'une **proposition de réassort** (§ 10.3) :
la proposition remplit un brouillon, Hugo le relit et le passe. Rien ne se
commande tout seul.

**Tranché au bâti de S3** (2026-12-15), à confirmer par Hugo :

- la référence `PO-<année>-<numéro>` se tire au **brouillon**, dans l'année
  de Paris ; un brouillon abandonné laisse un trou ;
- la date estimée par défaut est le jour du brouillon plus les délais du
  fournisseur ; elle se corrige en brouillon comme passée ;
- le prix d'une ligne est **par pièce**, y compris pour une ligne en cartons,
  et se pose par un geste à part, sous `folie_shop_stock_value` : la lecture
  des achats dit seulement si une ligne a son prix. Une commande ne se passe
  qu'avec un prix sur chaque ligne. Le journal ne porte aucun montant ;
- un carton n'a **aucun** geste qui change son contenu (la base refuse aussi
  la réécriture de ses lignes) ; les lignes d'un brouillon retirées
  disparaissent, celles d'une commande passée sont figées en base ;
- le pays d'un fournisseur se lit dans la liste ISO 3166-1 que le catalogue
  publie ; la devise dans une liste fermée de devises avec leur exposant ;
- l'entrepôt de destination se lit par `ActiveWarehousesReader`, que le stock
  publie dans `stock/channels/` ;
- réduire une ligne d'une commande passée, et le refus d'annuler une commande
  dont un conteneur emporte une ligne, sont bâtis avec les conteneurs : voir
  « Tranché au bâti de S4 », § 4.5.

### 4.4 `Shipment` — le conteneur

Une référence (numéro de conteneur, de connaissement ou de suivi), un
transporteur en texte libre, l'entrepôt de destination, et des lignes
`(ligne de commande fournisseur, pièces)`. **Un conteneur peut porter
plusieurs commandes, et une commande partir en plusieurs conteneurs.**

```mermaid
stateDiagram-v2
    [*] --> planned
    planned --> in_transit: parti
    in_transit --> arrived: arrivé au dépôt
    arrived --> received: réception validée (au stock)
    planned --> cancelled: annuler
    in_transit --> lost: déclarer perdu
    received --> [*]
    cancelled --> [*]
    lost --> [*]
```

Un conteneur **perdu** (sinistre, saisie) rend ses lignes au reste à expédier
de leurs commandes, sauf si Hugo les solde ; l'indemnité d'assurance est hors
du système. **Un conteneur se reçoit en une fois** : la réception peut durer
plusieurs jours en brouillon, mais elle se valide une seule fois ; une
réception partielle n'existe pas en v1. Changer l'entrepôt de destination d'un
conteneur est un geste nommé (`shipment.destination_changed`) que le stock
écoute pour les contingents de précommande (§ 7.2).

Trois dates, chacune nullable, car chacune s'ignore avant d'être connue :
départ, arrivée **prévue**, arrivée **réelle**. L'arrivée prévue change au fil
du voyage : chaque changement est un fait daté (`shipment.eta_changed`, avec
l'ancienne et la nouvelle date), et l'écran « ce qui va arriver » montre la
dernière. Les dates se tiennent **à la main** dans le back-office en v1
(§ 13, Q4).

**Le retard se déduit, il ne s'écrit pas.** Un conteneur est « en retard »
quand son arrivée prévue est un jour passé (au jour de Paris, `business-day`)
et qu'il n'est pas arrivé : c'est la lecture qui le dit, au `Clock`, comme la
visibilité d'une collection. Pour que personne n'ait à ouvrir l'écran pour
le savoir, le cron nocturne du Worker appelle une route
(`POST /folie-shop/admin/shipments/lateness-sweep`, `@Public()` et
`RecomputeGuard`, comme `admin/outbox/sweep`), qui pose dans la cloche
(`StaffNotifier`) un avis par conteneur **devenu** en retard depuis le
dernier passage — un seul avis par conteneur et par date prévue, pas un par
nuit. Ce « déjà signalé » est une ligne `(conteneur, date prévue)` unique en
base : le balayage l'insère, et c'est le conflit d'insertion qui l'empêche
d'avertir deux fois.

Le conteneur porte aussi ses **frais d'approche** (§ 4.5). Il ne bouge pas le
stock : c'est la réception (§ 5.6) qui le fait, et elle le fait passer à
`received`.

### 4.4 bis La liste de colisage

Le fournisseur envoie avec chaque conteneur sa **liste de colisage** : un
fichier, carton par carton, de ce qu'il a chargé. L'importer remplit les
lignes du conteneur au lieu de les saisir.

- **Le fichier** : CSV ou XLSX, reconnu à son contenu. On choisit la feuille et la
  ligne d'en-têtes. Il vient d'un tiers : taille, feuilles, lignes et cellules sont
  bornées pendant la lecture (`xlsx-limits.ts`), et aucune formule n'est évaluée.
  Ce qu'Excel a pu abîmer se demande au lieu de se deviner : un nombre de plus de
  15 chiffres, une date née de « 6-8 », une quantité fusionnée.
- **La correspondance** : une ligne se reconnaît par le SKU, le GTIN ou la
  référence fournisseur du modèle avec sa taille et sa couleur ; les colonnes
  se désignent une fois par fournisseur, et le système retient ce choix.
- **Rien n'est écrit avant confirmation** : l'import rend un aperçu, ligne à
  ligne, avec ce qui ne se rattache à rien (un code inconnu, une ligne qui
  dépasse le reste à expédier de la commande) ; on corrige ou on écarte, puis
  on confirme. Le fichier d'origine est gardé avec le conteneur.
- **Ce qui part se voit** : l'aperçu montre les pièces qui diminuent ou quittent
  le conteneur. Celles d'une commande **soldée** y sont reconnues à hauteur de ce
  que le conteneur en porte déjà, jamais au-delà, et ne s'y remettent pas une fois
  retirées : l'import refuse d'en retirer une que l'aperçu n'a pas montrée.
- **Les cartons** : chaque carton de la liste garde son numéro et son contenu.
  À la réception, scanner l'étiquette d'un carton fermé compte son contenu
  annoncé d'un coup ; un carton ouvert se compte pièce par pièce.

### 4.5 Les frais d'approche

Un conteneur porte des lignes de frais : nature (`freight`, `customs_duty`,
`forwarding`, `insurance`, `other`), montant **en euros** (centimes entiers,
ce qu'on a réellement payé), facture de référence en texte libre, et **clé de
répartition** : à la **valeur** (défaut : la douane et l'assurance se calculent
sur la valeur) ou au **nombre de pièces** (un forfait de manutention).

La répartition se fait à la validation de la réception, **après** la
conversion des prix en euros (§ 4.6, la clé « à la valeur » a besoin de la
valeur en euros), en **millicentimes** (déjà en usage dans le dépôt,
`unitPriceMillicents`), par la méthode **du plus fort reste** : la somme des
parts redonne exactement le montant. Le résultat n'est pas un coût par pièce
mais une **valeur par ligne de réception** ; c'est la valeur qui entre au
stock (§ 9).

**Un frais connu après la réception** (la facture du transitaire arrive trois
semaines plus tard) s'ajoute au conteneur réceptionné par un geste nommé, et
se répartit sur les lignes du conteneur par la même clé. Pour chaque SKU, sa
part est une **revalorisation** (§ 9.2) : elle entre au stock pour la fraction
des pièces reçues qui peuvent encore y être, et le reste est un **écart de
coût** de la période. Les pièces étant fongibles en coût moyen, « encore en
stock » se mesure ainsi, et seulement ainsi :

```
pièces reçues     = toutes celles de ce SKU dans les réceptions que le geste vise
fraction en stock = min(pièces reçues, StockValue.quantity du SKU) ÷ pièces reçues
part revalorisée  = arrondi(part × fraction en stock)
écart de coût     = part − part revalorisée
```

La fraction se mesure **une fois par SKU et par geste**, jamais ligne par
ligne : deux réceptions de 10 pièces dont il en reste 10 compteraient sinon deux
fois les mêmes, et le stock prendrait tout l'écart au lieu de la moitié.

`StockValue.quantity` compte quarantaine et transit (§ 9.2). Si elle est à
zéro, toute la part est un écart. Rien ne réécrit
la valeur d'un mouvement passé.

**Tranché au bâti de S4** (2026-12-15), à confirmer par Hugo :

_Les commandes_

- une ligne passée se réduit SKU par SKU, jusqu'à **zéro** si rien n'en est
  expédié ; elle ne remonte jamais ;
- une commande soldée ne remplit plus de conteneur, mais ce qui est déjà en
  conteneur reste à venir ;
- archiver un fournisseur et lui commencer une commande prennent le même
  verrou : un fournisseur archivé n'a jamais de commande ouverte.

_Les conteneurs_

- une ligne vise un **article** de commande (un SKU d'une ligne) : une ligne en
  cartons en a plusieurs ;
- le contenu se corrige **jusqu'à l'arrivée**, donc aussi en route ; il faut au
  moins une ligne pour partir ;
- un conteneur prévu compte déjà dans l'expédié ; annulé ou perdu, il rend ses
  pièces ;
- départ et arrivée se constatent : jamais un jour futur. Redits avec un autre
  jour, ils le corrigent ;
- un conteneur prévu qui n'est jamais parti est en retard lui aussi ;
- les faits des achats ne vont qu'au **journal**, comme ceux de S3. Le lot qui
  les écoute (S9, § 7.2) les écrira dans la boîte d'envoi.

_Les frais_

- ils ont leur route, sous `folie_shop_stock_value` ; le journal dit leur
  nature, jamais leur montant ;
- un frais ne se modifie pas : il se retire, reste écrit, et se ressaisit. Il
  ne s'ajoute plus à un conteneur réceptionné (S7), annulé ou perdu.

_La liste de colisage_

- le CSV se lit avec une virgule, un point-virgule ou une tabulation, en UTF-8 ou
  en Windows-1252, par un petit lecteur testé ;
- la première ligne porte les en-têtes, et la colonne du carton est
  obligatoire ;
- une liste vaut pour **un fournisseur** : elle remplace ses lignes du
  conteneur, pas celles des autres. L'ancienne liste reste écrite ;
- elle se rattache aux seules commandes passées de ce fournisseur, dans leur
  ordre de passage ;
- corriger ensuite une ligne à la main ne réécrit pas les cartons annoncés ;
- le fichier dort au stockage du fournil (`ProductionDocumentStore`), sous
  `folie-shop/`, comme celui des événements.

_L'à venir et les retards_

- les achats publient leur part (`IncomingSupplyReader`) et la montrent ;
  `IncomingStockReader`, qui y ajoute les transferts, vient avec eux (S6) ;
- un conteneur sans date prévue prend celle que sa commande estime ;
- l'avis s'adresse à `folie_shop_purchasing:write` et s'inscrit **avant** sa
  marque « déjà signalé » : une panne entre les deux ne perd pas le retard, et
  la clé de l'avis empêche de sonner deux fois. Il ouvre `/folie-shop` tant que
  les conteneurs n'ont pas d'écran.

### 4.6 Le change

Une commande en dollars se paie en euros, et un conteneur peut porter des
commandes de plusieurs fournisseurs et de plusieurs devises. La réception
fixe donc **un taux par devise**, saisi par Hugo (celui de la banque le jour du
paiement, ou du jour de la réception si le paiement n'est pas fait), avec sa
date et sa source en texte.

Une devise a son exposant ISO 4217 (2 pour le dollar et le yuan, 0 pour le
yen) : un prix « en unité mineure » est un entier dans cet exposant, et la
devise sans exposant connu est refusée. La conversion se fait **par ligne**
(pièces × prix, converti en millicentimes d'euro, arrondi une fois), jamais
par pièce : une conversion par pièce arrondie ne redonnerait pas le total de
la ligne. Le prix fournisseur reste écrit dans sa devise. Un écart de change
constaté au paiement réel relève de la comptabilité, pas de la valeur du stock
(§ 13, Q3).

### 4.7 `SupplierInvoice` — la facture fournisseur, et le rapprochement

Une facture : fournisseur, numéro, date, devise, et des lignes rattachées aux
lignes de commande `(pièces facturées, prix unitaire)`. Le rapprochement
compare, par ligne de commande, **commandé — reçu — facturé**, et à prix
égal :

| Écart                           | Ce que l'écran montre                |
| ------------------------------- | ------------------------------------ |
| facturé > reçu                  | « 12 pièces facturées non reçues »   |
| prix facturé ≠ prix de commande | « +0,40 $ par pièce sur 200 pièces » |
| reçu > facturé                  | « 30 pièces reçues non facturées »   |

Une facture se **valide** quand ses écarts sont acceptés un par un (avec un
motif) ou nuls. Le système ne paie rien et ne tient pas la comptabilité
fournisseur : il donne à la comptabilité un état fiable de ce qui est dû
(§ 11).

**Un écart de prix validé est traité comme un frais tardif** (§ 4.5) : sa
valeur, positive ou négative, revalorise la fraction en stock et laisse le
reste en écart de coût. La valeur du stock suit donc le coût d'acquisition
réel, pas le prix de la commande. Un écart négatif (un avoir, une baisse) ne
fait jamais passer la valeur d'un SKU sous zéro : ce qui dépasserait va en
écart (§ 9.2).

---

### 4.8 `SupplierReturn` — le retour au fournisseur

Des pièces défectueuses ou envoyées par erreur repartent chez le
fournisseur. Un retour fournisseur porte le fournisseur, la commande
d'origine si on la connaît, un motif par ligne (défaut, erreur de taille ou de
couleur, surplus), et l'emplacement d'où partent les pièces (le plus souvent
la quarantaine).

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> shipped: expédier (sortie du stock)
    draft --> cancelled: abandonner
    shipped --> settled: avoir reçu, ou refus constaté
    settled --> [*]
    cancelled --> [*]
```

- **Expédier** écrit un mouvement `supplier_return` par ligne, valorisé au
  coût moyen comme toute sortie : les pièces quittent le stock et sa valeur.
- **Solder** rattache l'**avoir** du fournisseur, un document distinct de la
  facture (`SupplierCredit`), rapproché **sur le retour** et non sur les
  lignes de commande : il ne fait jamais baisser le « facturé » d'une commande
  ni ne revalorise le stock, puisque les pièces sont déjà sorties. Le
  montant de l'avoir, son montant converti en euros est comparé à la valeur sortie, et la
  différence est un écart de coût de la période. Un refus du fournisseur solde
  à zéro : toute la valeur sortie est une perte, nommée comme telle.
- Un retour fournisseur ouvert empêche d'archiver le fournisseur.

**Tranché au bâti de S7** (2026-12-15), à confirmer par Hugo :

_La facture_

- une ligne vise un article de commande (un SKU), une seule fois par facture, et
  toujours dans la devise de la commande ;
- les trois sortes d'écart demandent un motif, « reçu non facturé » compris :
  une facture partielle en demande donc un ;
- un écart de prix ne se valide pas tant que des pièces de la ligne sont
  attendues : on réceptionne d'abord. Une commande qui n'attend plus rien
  revalorise ses seules pièces reçues ;
- une acceptation vaut pour l'écart lu. S'il change avant la validation, elle est
  redemandée ;
- l'écart se convertit au taux figé de la réception où les pièces sont entrées,
  réceptions dans l'ordre, après celles qu'une facture validée couvre déjà.

_Corriger une erreur validée_

- une facture validée et un frais tardif se **contre-passent** une fois, avec un
  motif : ce qu'ils avaient écrit est relu au registre, jamais recalculé, et
  repris en entier. Le stock ne rend **jamais plus** que ce que l'original y avait
  mis, même s'il a remonté depuis ; le reste va en écart de coût. L'original
  reste écrit ;
- la facture la plus récente d'abord : une facture dont les pièces servent de
  base à une autre ne se contre-passe pas avant elle.

_Le retour au fournisseur_

- son numéro est `RF-<année>-<numéro>` ; une ligne par article et par adresse ;
- un brouillon ne réserve rien : le disponible se vérifie à l'expédition. Ni une
  pièce promise ni une pièce déjà dans un carton ne part ;
- l'écart entre la valeur sortie et l'avoir se répartit au prorata de la valeur
  sortie. Un avoir plus grand donne un écart négatif ;
- ⚠️ un retour **expédié par erreur** n'a pas de contre-passation : on le solde
  par un refus, et un inventaire remet les pièces.

## 5. Le stock

### 5.1 `Location` — l'emplacement

| Type        | `kind`       | Ce qu'il fait                                                                                      |
| ----------- | ------------ | -------------------------------------------------------------------------------------------------- |
| Entrepôt    | `warehouse`  | reçoit les conteneurs et les retours, expédie les transferts                                       |
| Boutique    | `shop`       | reçoit des transferts, vend au comptoir (caisse à part, § 8)                                       |
| En ligne    | `online`     | le stock que la boutique en ligne peut vendre ; physiquement dans un entrepôt                      |
| Quarantaine | `quarantine` | l'abîmé et le douteux d'un entrepôt, sur ses propres adresses : ne se vend pas, ne disparaît pas   |
| Transit     | `transit`    | ce qui voyage entre deux emplacements : un seul par société, une seule adresse technique `TRANSIT` |

**La boutique en ligne est un emplacement, comme une boutique** : Hugo veut
« répartir » vers les points de vente physiques **et** digitaux. Son stock lui est
alloué, et la boutique en ligne ne vend que ce qu'on lui a
donné. Physiquement, ses pièces dorment dans un entrepôt (`hostedIn`) et
**partagent ses adresses** : une étagère porte des pièces de l'entrepôt et des
pièces promises au web, et le solde dit combien de chacune (§ 5.3). Un
transfert entre un entrepôt et l'emplacement en ligne qu'il héberge est une
**allocation** (`allocate`), **immédiate** (pas de transit, pas de comptage d'arrivée) et ne bouge rien sur
l'étagère : il fait passer des pièces d'une adresse, de l'entrepôt à
l'en-ligne. La **désallocation** est le même geste en sens inverse, refusé
au-delà du disponible de l'en-ligne (on ne reprend pas une pièce promise à un
panier). **Les adresses** : une allocation prend d'abord sur les étagères où
l'en-ligne a déjà des pièces de ce SKU, puis dans l'ordre des adresses ; une
désallocation rend dans l'ordre inverse. L'écran propose cette répartition et
l'équipe peut la changer avant de valider : le solde par adresse dit toujours
une vérité choisie, jamais une vérité inventée. Décidé par Hugo le 2026-12-14 : allouer de la ressource à un canal
de vente lui donne son stock. Ce choix fixe la clé du solde.

**Le transit est un emplacement.** Un transfert expédié met ses pièces au
transit, sur sa seule adresse technique `TRANSIT` ; elles en sortent à l'arrivée. La somme des
emplacements reste donc toujours le stock de la société, transit compris : une
pièce qui voyage reste dans la valeur du stock, et une pièce perdue en route
sort du transit par un `write_off`.

**Invariants** : on n'archive pas un emplacement qui a du physique ou des
réservations, ni un entrepôt qui héberge un emplacement en ligne ou une
quarantaine actifs.

### 5.2 `Bin` — l'adresse

Un emplacement physique (entrepôt, boutique) a des adresses (`A-03-2` : allée,
étagère, niveau, en texte normalisé, unique dans l'emplacement). **Tout
emplacement physique naît avec une adresse `GENERAL`** : une boutique, ou un
entrepôt pas encore adressé, n'en a pas d'autre, et rien n'oblige à adresser.
Une adresse obligatoire évite une clé nullable dans l'unicité du solde, et
ajouter les adresses plus tard aurait demandé une migration de données (§ 0 du
`CLAUDE.md`). **L'emplacement en ligne n'a pas d'adresses à lui** : il
utilise celles de l'entrepôt qui l'héberge, et c'est le seul partage. **La
quarantaine a les siennes** (`QUARANTAINE` à sa naissance, puis celles qu'on
lui donne) : l'abîmé se range à part, et un inventaire d'étagère n'a jamais à
départager l'abîmé du vendable. Le transit a sa seule adresse `TRANSIT`. Une
adresse qui porte du physique ne s'archive pas.

Une réception range à une **adresse de réception** de l'entrepôt ; le
**rangement** (`bin_move`) déplace ensuite vers l'étagère, en deux mouvements
de même emplacement, de même SKU et de signe opposé, dans la même
transaction. La liste de préparation d'un transfert est triée par adresse.

### 5.3 Les mouvements et les soldes

`StockMovement` est **le registre** : une ligne par entrée ou sortie, avec
`location`, `bin`, `item_ref`, `lot_ref`, `delta` signé dans l'unité de l'article, `valueMillicents` signé
(la valeur qui entre ou qui sort, § 9), `reason`, `sourceType` + `sourceId`,
`occurredAt` du `Clock` et `actor`. Une **revalorisation** est un mouvement de
`delta` nul et de valeur non nulle. Le registre ne se met jamais à jour et ne
se supprime pas.

Le solde est tenu par **deux tables, une par question** :

- `StockLevel` `(location, bin, item_ref, lot_ref) → onHand` dit **où est la pièce, et à qui
  elle est**. Une étagère de l'entrepôt peut porter deux lignes pour un même
  SKU : celle de l'entrepôt et celle de l'en-ligne qu'il héberge.
- `StockAllocation` `(location, item_ref, lot_ref) → (onHand, reserved, webSafety)` dit
  **si elle est libre** (`webSafety` : le stock de sécurité qu'une boutique
  ouverte au web garde hors de sa portée, § 7.4 ; zéro ailleurs). Un panier promet une pièce de la boutique en ligne, pas une
  étagère : la réservation se tient à l'emplacement.

Les deux sont réécrites dans la même transaction que les mouvements. Le
physique d'un emplacement égale toujours la somme de ses lignes d'adresse, et
les deux se reconstruisent du registre, qui porte l'emplacement **et**
l'adresse. En base : `CHECK (on_hand >= 0)` sur l'adresse,
`CHECK (reserved >= 0 AND on_hand >= reserved AND web_safety >= 0)` sur
l'emplacement. Le disponible est `onHand − reserved` ; le disponible **offert
au web** est `onHand − reserved − webSafety`, et une réservation posée pour une
commande en ligne teste **cette** quantité dans son `UPDATE` conditionnel. La
lecture et l'écriture emploient donc la même formule.

Un prélèvement pour une boutique ne lit que les lignes de l'entrepôt : les
pièces promises au web ne peuvent pas partir dans un transfert, même posées
sur la même étagère. Un **inventaire** compte une étagère entière, où ne
cohabitent que l'entrepôt et l'en-ligne (la quarantaine a ses adresses,
§ 5.2) ; un écart négatif s'impute d'abord à la ligne de l'entrepôt, puis,
s'il ne suffit pas, à celle de l'en-ligne ; un écart positif va à l'entrepôt.
**Le solde devient toujours le compté.** Si l'en-ligne descend ainsi sous son
réservé, les réservations en surplus sont relâchées dans la même transaction,
les plus récentes d'abord, et réacheminées comme au § 7.4 ; l'équipe est
avertie des commandes touchées, par leur nom.

La règle « jamais sous zéro, jamais plus promis que présent » est tenue deux
fois : par l'agrégat qui refuse le geste, et par la base qui refuse
l'écriture si deux gestes se croisent. Les gestes concurrents se départagent
sur la ligne du solde (`UPDATE … WHERE on_hand - reserved >= :qty`, une ligne
touchée ou un refus), jamais par une lecture suivie d'une écriture. Un geste
qui touche plusieurs SKU les verrouille **dans l'ordre des SKU**, pour que deux
paniers croisés ne s'interbloquent pas.

| Raison            | Signe | Écrite par                                        |
| ----------------- | ----- | ------------------------------------------------- |
| `receipt`         | +     | la réception                                      |
| `receipt_damaged` | +     | la réception, en quarantaine                      |
| `bin_move`        | ±     | le rangement d'une adresse à une autre            |
| `allocate`        | ±     | entre un entrepôt et l'en-ligne qu'il héberge     |
| `transfer_out`    | −     | le départ d'un transfert (vers le transit)        |
| `transfer_in`     | +     | l'arrivée d'un transfert (depuis le transit)      |
| `count_adjust`    | ±     | un inventaire                                     |
| `write_off`       | −     | une perte, une casse, un vol, avec un motif       |
| `shop_sales`      | −     | les ventes d'une boutique, saisies (§ 8)          |
| `sale`            | −     | une commande en ligne expédiée (plan boutique)    |
| `customer_return` | +     | un retour client remis en vente (§ 7.3)           |
| `return_damaged`  | +     | un retour client mis en quarantaine               |
| `revaluation`     | 0     | un frais tardif, un écart de facture (§ 4.5)      |
| `supplier_return` | −     | un retour au fournisseur (§ 4.8)                  |
| `kit_assembly`    | ±     | l'assemblage ou le désassemblage d'un kit (§ 7.5) |

La route d'entretien recalcule les soldes à partir du registre et **rend la
liste des écarts trouvés, sans rien corriger** : réécrire un solde sans
mouvement violerait la règle 2. Un écart réel se corrige par un inventaire.

### 5.4 `StockReservation` — la promesse

Une réservation porte un **détenteur opaque** (`holderType`, `holderId` : un
panier, un transfert préparé, une précommande), un emplacement, un SKU, une
quantité, une **échéance** facultative et un **état** : `live`, `consumed`,
`released`, `expired`.

**Chaque transition est conditionnelle sur la ligne de la réservation** :
`UPDATE reservation SET state = … WHERE id = … AND state = 'live'`, et le
réservé de l'emplacement ne baisse **que si une ligne a été touchée**, dans
la même transaction. Le cron, la relâche opportuniste et la consommation
peuvent donc se croiser sur la même réservation : un seul gagne, et le
réservé ne baisse qu'une fois.

- **Poser** : relâcher d'abord, dans la même transaction, les réservations
  expirées de cet emplacement et de ce SKU, puis augmenter le réservé par
  l'`UPDATE` conditionnel du § 5.3. Deux paniers sur la dernière pièce, le
  second reçoit « plus disponible ».
- **Consommer** (la commande part, le transfert est expédié) : la réservation
  passe à `consumed` et le réservé baisse ; les mouvements de sortie disent de
  quelles adresses sortent les pièces, choisies au prélèvement (au scan), et
  une ligne peut sortir de plusieurs adresses. Une réservation qui n'est plus
  `live` ne se consomme pas : le geste est refusé, et la commande le sait.
- **Relâcher** (panier abandonné, transfert annulé) : `released`.
- **Expirer** : le cron de cinq minutes du Worker passe à `expired` les
  réservations échues, une par une, par la même transition conditionnelle.

**La lecture et l'écriture disent le même disponible.** La lecture publiée
rend `onHand − réservé des réservations vivantes et non échues`. L'écriture
relâche les échues de ce SKU avant de tester la colonne : un disponible
affiché par la boutique n'est donc jamais refusé à cause d'un panier expiré.

La durée de vie d'une réservation de panier, et le moment où on la pose,
appartiennent au plan de la boutique ; le stock fournit le mécanisme.

**Tranché au bâti de S2** (2026-12-15) :

- un détenteur se désigne par `(holderType, holderId)` : consommer ou relâcher
  vise **toutes** ses réservations vivantes, sans geste partiel ;
- la pose dit son audience (`internal` ou `web`) ; seul `web` teste le stock
  de sécurité, et l'audience n'est pas stockée ;
- une réservation échue mais pas encore balayée se consomme si elle gagne la
  course : son réservé compte encore, rien ne se désaccorde ;
- une consommation sort **exactement** la quantité réservée, par emplacement,
  article et lot ;
- la réservation porte le lot, `NONE` par défaut, comme la clé du solde.

### 5.5 L'à venir

L'**à venir** d'un SKU pour un emplacement, c'est :

- pour un entrepôt : le reste à recevoir des conteneurs qui y vont, plus le
  reste à mettre en conteneur des commandes passées qui le désignent ;
- pour un point de vente : ce qui est en transit vers lui.

Avec, à chaque fois, la date d'arrivée prévue (celle du conteneur, ou celle du
transfert). Les achats publient leur part (`IncomingSupplyReader`), le stock
l'assemble avec ses transferts.

### 5.6 `Receipt` — la réception

Ouverte sur un conteneur arrivé, à une adresse de réception. **Une ligne par
ligne du conteneur, donc par ligne de commande fournisseur** : c'est elle qui
porte le prix, la devise et le fournisseur, et c'est par elle que le reçu
revient aux achats. Chaque ligne a la quantité **attendue** (recopiée à
l'ouverture) et la quantité **comptée**, répartie en **bonne** et **abîmée**.

**Le comptage se fait au scan** (§ 6). Un scan désigne un SKU ; quand ce SKU
figure sur plusieurs lignes du conteneur (deux commandes), le compté
s'impute **dans l'ordre de passage des commandes**, chaque ligne jusqu'à son
attendu, et le surplus va à la dernière. Le scan d'un carton de la liste de
colisage (§ 4.4 bis) va à sa ligne. Un code inconnu est mis de côté, nommé,
jamais ignoré, et la saisie au clavier reste possible.

**Une pièce non annoncée** (un SKU qui n'est sur aucune ligne du conteneur)
doit être, avant validation, soit **rattachée** à une ligne de commande
passée du même fournisseur (elle en prend le prix), soit **déclarée hors
commande** : elle entre alors au dernier coût moyen connu du SKU, ou à zéro
s'il n'en a jamais eu, et sa valeur est un écart nommé (§ 9.3). Une réception
ne se valide pas avec une pièce ni rattachée ni déclarée.

**Valider la réception** écrit, dans une seule transaction :

- un mouvement `receipt` par ligne pour la quantité bonne, à l'adresse de
  réception, avec sa **valeur** (§ 9.1) ;
- un mouvement `receipt_damaged` vers la quarantaine, pour l'abîmé, avec sa
  part de la valeur (il a été payé) ;
- la quantité et la valeur de chaque SKU reçu (§ 9.2) ;
- le service des précommandes de ces SKU, par le port
  `ReceiptAllocationPolicy` (§ 7.2), vide jusqu'au lot qui les ouvre ;
- **le reçu, rendu aux achats dans la même transaction**, par un port que le
  stock déclare et que les achats implémentent : `PurchaseReceiptDesk`
  (`stock/channels/purchasing/`), sur le modèle de `BinDesk`
  (`packing/channels/delivery/`). Les achats y passent le conteneur à
  `received`, ajoutent le reçu à chaque ligne de commande, soldent la
  commande quand tout est reçu, et inscrivent leurs propres faits. Le stock
  n'écrit aucune table des achats ; les achats ne lisent aucune table du
  stock.

Une réception validée ne se modifie plus. Une erreur de comptage se corrige
par un inventaire (§ 5.8), qui laisse sa trace.

**Tranché au bâti de S5** (2026-12-15), à confirmer par Hugo :

_La réception_

- un conteneur a **une** réception, ouverte une fois son arrivée constatée.
  Elle range à `GENERAL` si on ne choisit pas d'adresse, et l'adresse se change
  jusqu'à la validation ;
- le compté se tient **par SKU** ; la ligne de commande s'en déduit. L'ordre
  des lectures ne change donc rien : un carton scanné avant ou après des pièces
  libres donne la même imputation ;
- **l'abîmé** se lit des dernières commandes vers les premières : la plus
  ancienne garde les pièces bonnes ;
- l'abîmé entre dans **la** quarantaine en service de l'entrepôt, à son adresse
  de naissance. S'il n'y en a aucune, ou plusieurs, la validation est refusée en
  les nommant. Un entrepôt peut donc toujours en ouvrir plusieurs, mais pas
  recevoir d'abîmé tant qu'elles sont plusieurs ;
- une réception où **rien** n'est compté ne se valide pas. Un conteneur arrivé
  vide n'a pas de geste en v1.

_Le scan_

- un code désigne un SKU, un GTIN, un carton de la liste de colisage en vigueur
  (son numéro) ou un carton fournisseur (son code-barres) d'un fournisseur du
  conteneur. S'il en désigne **deux**, il est mis de côté, comme un code inconnu ;
- un code mis de côté retient la validation jusqu'à ce qu'on l'écarte, après
  avoir compté la pièce à la main ; la lecture reste écrite ;
- un carton de la liste ne se compte qu'une fois ; un carton fournisseur,
  autant de fois qu'on le lit ;
- la correction à la main pose le compté d'un SKU et remplace les lectures.

_Les pièces non annoncées_

- elles se rattachent à une commande **passée**, du **même SKU**, d'un
  fournisseur du conteneur, même épuisée. Une pièce d'une autre taille que celle
  commandée se déclare hors commande ;
- rattachées et reçues, elles comptent dans l'expédié de leur commande : elles
  ne restent plus à venir, et la commande ne s'annule plus ;
- le hors commande **ne porte aucun frais d'approche** : il entre au coût
  moyen, qui les contient déjà.

_Le change, les frais, la valeur_

- un taux s'écrit comme la banque l'affiche, **combien d'unités de la devise
  valent un euro** (1 € = 1,0832 $), avec six décimales au plus, un jour passé
  ou aujourd'hui, et une source obligatoire. L'euro n'en a pas ;
- on paie ce qu'on a **reçu** : la valeur d'une ligne est pièces reçues × prix,
  surplus compris. Une ligne qui n'a rien reçu ne porte aucun frais ;
- un frais « à la valeur » dont toutes les lignes sont gratuites se répartit aux
  pièces ;
- quand aucune ligne de commande n'a reçu de pièce (tout est hors commande), les
  frais n'entrent pas au stock : la réception garde ce montant, **non
  réparti**. S7 le mettra dans les écarts de coût ;
- le taux manquant retient la validation : le dépôt lit la devise, jamais le
  taux.

_Les achats_

- le reçu s'écrit par conteneur et article de commande, et se lit sur la fiche
  de la commande. Une commande se solde seule quand **chaque** article est reçu
  en entier ; un surplus ne compense pas un manque ailleurs ;
- un conteneur reçu plus court **ne rend pas** le manque au reste à expédier
  (§ 4.3 : commandé moins mis en conteneur) : la commande reste ouverte, et
  Hugo la solde ;
- `ReceivedQuantitiesReader` (§ 11) vient avec S7, qui la lira ;
- `stock.received` et `shipment.received` ne vont qu'au **journal**, comme les
  faits de S3 et S4 : personne ne les écoute encore.

### 5.7 `Transfer` — la répartition

D'un emplacement à un autre, des lignes `(SKU, quantité)`, et une date
d'arrivée prévue.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> prepared: préparer (réserve à l'origine)
    prepared --> draft: remettre en brouillon (relâche)
    draft --> cancelled: abandonner
    prepared --> shipped: expédier (sortie de l'origine)
    prepared --> cancelled: annuler (relâche)
    shipped --> received: réceptionner (entrée à la destination)
    received --> [*]
    cancelled --> [*]
```

- **Préparer** pose une réservation par ligne à l'origine : la pièce ne peut
  plus partir dans un panier pendant qu'on fait le carton. Refusé si une ligne
  dépasse le disponible, avec le SKU et la quantité disponible dans le
  message. La liste de préparation est triée par adresse, et le prélèvement se
  scanne.
- **Expédier** consomme les réservations et écrit les `transfer_out` de
  l'origine et leur entrée au transit, avec leur valeur. Entre l'expédition et
  l'arrivée, les pièces sont **au transit** : elles sont l'à venir de la
  destination, et elles restent dans la valeur du stock.
- **Réceptionner** saisit, au scan, ce qu'on a compté à l'arrivée. Le compté
  entre (`transfer_in`, sortie du transit) ; un manquant sort du transit par
  un `write_off` motivé « perdu en transit », visible.
- Entre un entrepôt et l'emplacement en ligne qu'il héberge, les trois gestes
  n'en font qu'un (§ 5.1).

Un transfert peut naître d'une **proposition de réassort** (§ 10.1).

**Tranché au bâti de S6a** (2026-12-15), à confirmer par Hugo :

_Le transfert_

- son numéro est `TR-<année>-<numéro>`, tiré au brouillon dans l'année de Paris.
  Son trajet ne change jamais : un autre trajet est un autre transfert ;
- un transfert préparé se **remet en brouillon** : c'est la sortie quand une
  pièce ne se trouve pas, puisqu'une expédition sort exactement ce qui est
  réservé. Ce qui est déjà pris reste noté ;
- le prélevé égale la ligne, SKU par SKU, ou l'expédition est refusée. Les
  pièces qu'un autre transfert préparé a déjà prises ne sont plus proposées ;
- une pièce comptée au-delà de l'expédié n'entre pas : on recompte, ou on
  réceptionne l'expédié, on inventorie l'origine et on refait un transfert ;
- rien de compté demande de confirmer que **tout est perdu** ;
- le jour prévu se corrige jusqu'à la réception ; il est obligatoire au départ ;
- un emplacement vers lequel un transfert est préparé ou en route ne s'archive
  pas : ses pièces n'auraient plus où entrer.

_L'allocation et le rangement_ (§ 5.1, § 5.2)

- l'écriture porte toujours ses adresses : l'écran demande la proposition, puis
  la renvoie telle quelle ou corrigée ;
- elles n'ont pas de table : le registre et un fait du journal, reliés par
  l'identifiant du geste, en sont la trace ;
- une pièce **réservée** se range comme une autre : la réservation se tient à
  l'emplacement, pas à l'étagère.

### 5.8 `StockCount` — l'inventaire

Sur un emplacement, pour tout son stock, une liste de SKU ou une liste
d'adresses. On saisit le compté, au scan de préférence. Le solde attendu est
**figé à l'ouverture** : un mouvement entre l'ouverture et la validation (un
transfert parti) est compté à part, sinon on corrigerait deux fois.

```mermaid
stateDiagram-v2
    [*] --> counting
    counting --> pending_approval: terminer, écart au-delà du seuil
    counting --> validated: terminer, écart sous le seuil
    pending_approval --> validated: approuver (une autre personne)
    pending_approval --> counting: renvoyer au comptage
    validated --> [*]
```

**Les quatre yeux.** Quand l'écart valorisé dépasse le seuil (réglé en euros),
l'inventaire passe **à approuver**. L'approbation demande
`folie_shop_stock_value:write` **et** une personne différente de celle qui a
ouvert l'inventaire et de celles qui ont compté : l'agrégat le vérifie, une
permission seule ne sépare pas deux personnes. Le seuil se compare côté
serveur ; la personne qui compte voit « à faire approuver », jamais la valeur.
Une perte (`write_off`) au-delà du même seuil suit le même chemin.

La validation écrit un `count_adjust` par écart, valorisé comme au § 9.2.

**L'inventaire tournant** (§ 10.4) n'est rien d'autre qu'une suite de petits
inventaires que le système propose.

**Tranché au bâti de S6b** (2026-12-15), à confirmer par Hugo :

_Compter sans corriger deux fois_

- l'attendu figé à l'ouverture ne sert qu'à l'écran. L'écart d'une ligne est
  **compté moins ce que le système croyait au moment où on l'a comptée**, et il
  s'applique au solde du moment de la validation ;
- le solde d'une étagère additionne l'entrepôt et l'en-ligne, sans les pièces
  déjà dans le carton d'un transfert préparé : elles n'y sont plus ;
- si le solde bouge entre deux lectures d'une même ligne, même s'il revient,
  la ligne se recompte depuis zéro. Si un autre inventaire a corrigé l'étagère
  entre-temps, aussi ;
- l'étagère ne couvre plus l'écart : la validation est refusée, et dit quoi
  recompter ;
- un compté à la main et une remise à zéro portent eux aussi un identifiant
  tiré au poste. Sans lui, un renvoi tardif relirait un solde qui a bougé, et
  inventerait un écart.

_Ce qu'on compte_

- un entrepôt, une boutique ou une quarantaine. L'en-ligne se compte avec son
  entrepôt, et le transit ne se compte pas ;
- un article demandé par son nom et introuvable a sa ligne, à zéro : il faut
  dire qu'il n'y est pas ;
- son numéro est `INV-<année>-<numéro>`, celui d'une perte
  `PER-<année>-<numéro>`.

_Les quatre yeux_

- tant qu'aucun seuil n'est réglé, **tout** écart et toute perte attendent une
  autre personne ;
- un écart se pèse en additionnant les valeurs absolues : un plus ne compense
  pas un moins. Il attend si cette somme est **strictement** au-dessus du seuil ;
- des pièces **sans coût connu** attendent toujours une autre personne, à
  l'inventaire comme en perte : leur zéro veut dire « inconnu », pas « sous le
  seuil » ;
- qui a ouvert, lu une pièce, écarté un code ou terminé n'approuve pas, même
  après un renvoi au comptage. La base le refuse aussi ;
- qui répond de la valeur du stock voit ce qui attend, avec sa valeur, sans
  avoir le droit de compter.

_Une perte_

- elle ne touche ni une pièce promise, ni une pièce déjà dans un carton. En
  attente, elle ne réserve rien : le disponible se revérifie à l'approbation ;
- son motif est abîmé, volé, égaré, échantillon ou autre ; « autre »
  s'explique ;
- une perte en route reste écrite aussitôt. Au-dessus du seuil, ou sans seuil
  réglé, elle sonne chez les porteurs de `folie_shop_stock_value`.

_Les promesses en surplus_ (inventaire et ventes de boutique)

- les plus récentes tombent d'abord, et chaque détenteur **en entier**. Un
  transfert préparé revient au brouillon, ce qui en était pris reste noté ;
- l'équipe le lit à la cloche et sur la fiche de l'inventaire ou des ventes,
  par le numéro du transfert. Réacheminer une commande web vient avec S9 ;
- une promesse née pendant le geste le fait refuser (« réessayez ») : rien
  n'est écrit, et rien ne s'interbloque.

## 6. Le scan et les étiquettes

**Ce qu'on scanne** : le GTIN d'une déclinaison (déjà au catalogue), le code
d'un carton fournisseur (§ 4.2), le code d'une adresse, et, pour une pièce
sans GTIN, une **étiquette interne** qui porte son SKU en Code 128.

- Le catalogue publie une lecture de plus, `VariantByBarcodeReader` (par lot
  de codes : le SKU, ou rien). Le GTIN est unique dans le catalogue (C4b) ;
  un SKU se lit tel quel.
- **Les étiquettes** : une page imprimable par lot (SKU, quantité
  d'étiquettes ; nom, taille, couleur, prix, code), au format d'une planche
  standard. Le back-office l'imprime depuis une réception ou une liste.
- **Les lecteurs** : une douchette USB ou Bluetooth tape le code comme un
  clavier, suivi d'une validation ; le champ de scan des écrans la reçoit sans
  rien installer. La caméra d'un téléphone passe par l'API `BarcodeDetector` du
  navigateur, ou une bibliothèque de lecture quand elle manque (iOS).
- **Ce qu'un scan fait** : il ajoute une pièce (ou un carton) à la ligne du
  SKU, montre la ligne et son écart, et signale d'un son et d'une couleur un
  code inconnu ou un SKU qui n'est pas attendu. Le compté reste corrigeable à
  la main avant validation.
- **Sans réseau** : un entrepôt a souvent un wifi troué. L'écran de comptage
  (réception, préparation, inventaire) garde chaque scan dans le navigateur
  (IndexedDB, par `idb`) et les envoie par lots dès que le réseau revient.
  Chaque scan porte un identifiant tiré au poste, et la base tient
  `UNIQUE (session de comptage, identifiant du scan)` : l'envoi fait
  `INSERT … ON CONFLICT DO NOTHING`, donc un scan renvoyé, seul ou dans un lot
  recomposé, n'est compté qu'une fois. (Le décorateur `@Idempotent` du dépôt est
  déclaratif et ne dédoublonne rien : vérifié le 2026-12-14.) Le comptage est un brouillon, donc rien ne se perd
  et rien ne se compte double ; seule la **validation** demande le réseau, et
  elle refuse tant que des scans attendent d'être envoyés. L'écran montre en
  permanence combien de scans sont en attente.

**Tranché au bâti de S11** (2026-12-16), à confirmer par Hugo :

- une lecture s'écrit sur le poste **avant** d'être montrée comptée, et n'en sort
  qu'une fois le lot accepté par le serveur, ou sur un retrait confirmé ;
- un poste n'envoie que les lectures de la **personne connectée**. Celles d'une
  autre attendent sa reconnexion : sinon elle pourrait approuver un inventaire
  qu'elle a compté elle-même ;
- valider, finir ou expédier attend que rien ne reste à envoyer sur ce poste. Un
  autre poste ne se voit pas : le récapitulatif demande de vérifier ;
- l'inventaire montre la quantité attendue pendant le comptage ;
- les étiquettes s'impriment sur une planche A4 : 24 de 70 × 37 mm, ou 65 de
  38,1 × 21,2 mm. Un article qui a un GTIN de 12 ou 13 chiffres porte un EAN-13,
  les autres leur référence. Le QR dit **exactement le texte des barres** : deux
  textes différents compteraient la pièce deux fois. Sur la petite planche, une
  référence ne tient qu'en QR, qu'une douchette à code-barres simple ne lit pas ;
- là où le navigateur n'a pas de lecteur (Safari), un moteur **servi par nous** le
  remplace (`barcode-detector`), chargé au premier allumage de la caméra.

---

## 7. La boutique en ligne : réservation, précommande, retours

### 7.1 La réservation

Le mécanisme est au § 5.4 ; la boutique décide quand le poser.

### 7.2 La précommande sur arrivage

Une déclinaison peut être **ouverte en précommande** à l'emplacement en
ligne, avec un **contingent** : le nombre de pièces que la boutique a le droit
de vendre sur ce qui est à venir. Le contingent est une ligne
`PreorderQuota (location, item_ref) → (cap, reserved)`, avec
`CHECK (reserved >= 0 AND cap >= reserved)` : une précommande pose une
réservation `preorder` sur cette ligne, par le même `UPDATE` conditionnel que
le physique. Deux ouvertures ou deux précommandes concurrentes se départagent
sur elle.

**Ouvrir ou relever un contingent** lit l'à venir des achats
(`IncomingSupplyReader`) au moment du geste et refuse un `cap` qui dépasse
l'à venir de l'entrepôt hôte moins les contingents déjà ouverts sur ce SKU.
Les achats peuvent ensuite réduire l'à venir sans que le stock le décide (une
commande réduite, soldée, un conteneur court) : un `@DurableHandler` du stock
écoute `purchase_order.line_reduced`, `purchase_order.closed`,
`shipment.lost` et `shipment.destination_changed` et, quand un contingent
dépasse désormais l'à venir de son entrepôt,
le **signale** dans la cloche avec les précommandes touchées. Il ne réduit
jamais un contingent sous ses précommandes : ce sont des clients.

Un conteneur **reçu plus court** que prévu se règle dans la réception
elle-même, pas par un fait (ci-dessous).

**À la validation de la réception, dans la même transaction**
(`ReceiptAllocationPolicy`), les précommandes sont servies d'abord, par ordre d'arrivée : pour chacune, autant
de pièces que possible passent de l'entrepôt à l'en-ligne (`allocate`,
immédiat puisque l'en-ligne est hébergé) et la réservation passe du
contingent au physique : le réservé **et le plafond** du contingent baissent
de la quantité servie. Sans la baisse du plafond, la place libérée
autoriserait une nouvelle précommande sur des pièces déjà arrivées et déjà
promises. Le contingent se referme de lui-même quand son plafond retombe à
zéro. Rien ne s'intercale entre l'entrée des pièces et leur
affectation. Celles qui ne peuvent pas être servies sont signalées par leur
nom ; prévenir le client, rembourser, relève de la commande et de ses
e-mails (interrupteur manuel par défaut, comme tout e-mail d'argent).

La date promise au client est l'arrivée prévue (celle du conteneur s'il est
parti, celle de la commande sinon, § 4.3) plus le délai de mise en ligne ; un retard (§ 4.4) liste les précommandes touchées.

### 7.3 `CustomerReturn` — le retour client

Un retour arrive à un entrepôt, rattaché à une commande et à ses lignes
(référence opaque : la commande appartient à son plan). Chaque pièce est
**contrôlée** et reçoit un verdict. Une pièce remise en vente rentre **au
stock du canal qui l'avait vendue** : à l'en-ligne hébergé par cet entrepôt
pour une vente en ligne, à l'entrepôt pour une vente expédiée depuis une
boutique (§ 7.4) ; la répartition reprend ensuite son cours.

| Verdict         | Mouvement         | Où                                                   |
| --------------- | ----------------- | ---------------------------------------------------- |
| remise en vente | `customer_return` | une adresse de l'entrepôt, au stock du canal vendeur |
| abîmée          | `return_damaged`  | la quarantaine                                       |
| perdue          | aucun             | signalée : le colis est arrivé incomplet             |

La pièce rentre **à la valeur avec laquelle elle était sortie**, que le
stock **relit dans son propre registre** : le mouvement `sale` porte la ligne
de commande en `sourceId` et sa valeur ; la commande ne donne que la
référence de la ligne et le nombre de pièces, jamais un montant. Valeur
rendue = valeur sortie × pièces retournées ÷ pièces vendues, la dernière pièce
retournée de la ligne reprenant le reste exact. L'entrée repondère le coût
moyen (§ 9.2). Un entrepôt qui n'héberge pas d'en-ligne reçoit la pièce
remise en vente sur son propre stock. Le retour d'un kit virtuel (§ 7.5) se
contrôle composant par composant. Le stock ne se valorise jamais au prix de
vente. Le remboursement appartient à la commande ; le stock ne dit que
ce qui est rentré, et publie `stock.returned`.

---

### 7.4 Les sources d'une commande en ligne : le web, et les boutiques

Par défaut, une commande en ligne ne se sert que du stock du web. Deux
pratiques omnicanales s'y ajoutent, chacune réglée **par boutique** et
**désactivée par défaut** :

- **Le retrait en boutique** (commander en ligne, retirer en boutique) : la
  commande réserve sur le stock **de la boutique choisie**, que la boutique en
  ligne lit par `AvailableStockReader` pour cette boutique.
- **L'expédition depuis une boutique** : quand le stock du web ne suffit pas,
  la commande peut être servie par une boutique qui l'accepte, dans l'ordre de
  priorité des boutiques. La réservation se pose sur la boutique choisie ; la
  pièce part de la boutique (`sale`, depuis cet emplacement).

**Le risque est écrit, et c'est lui qui règle le mécanisme.** La caisse d'une
boutique est hors du système (§ 8) : ses ventes du jour ne descendent le
stock qu'à la saisie. Une boutique ouverte au web porte donc un **stock de
sécurité** par SKU (défaut : 2 pièces) que le web ne voit jamais, et le
disponible offert au web est `physique − réservé − sécurité`, jamais négatif.
Une commande servie par une boutique où la pièce manque malgré tout est
**réacheminée** : la réservation est relâchée, la source suivante est
essayée, et si aucune ne sert, l'équipe est avertie par son nom. Le jour où la
caisse est branchée en temps réel (§ 13, Q2), le stock de sécurité peut
baisser.

**Le choix de la source** est une règle pure du domaine (`FulfillmentRouting`) :
en entrée les disponibles par source et la commande, en sortie un plan de
service ligne par ligne, testé à part ; on préfère servir une commande d'une
seule source plutôt que la couper en deux colis.

### 7.5 Les kits

Un kit est une déclinaison du catalogue comme une autre (un coffret a son
SKU, son prix, ses images). Ce qui le rend kit est sa **recette**, tenue par
le stock : `KitRecipe (kitSku) → [(composantSku, quantité)]`, au moins un
composant, pas de kit dans un kit, pas deux fois le même composant. Deux
façons de le tenir, choisies par kit :

| Façon        | Le stock du kit                                                           | La vente                                        | Quand                                  |
| ------------ | ------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| **assemblé** | réel : un **ordre d'assemblage** consomme les composants et crée des kits | sort le kit                                     | un coffret qu'on prépare à l'avance    |
| **virtuel**  | calculé : min(disponible du composant ÷ quantité)                         | sort les composants, un mouvement par composant | un lot promotionnel, monté au colisage |

**Réserver un kit virtuel** pose, dans une transaction et dans l'ordre des
SKU, une réservation par composant, **tout ou rien** : si un composant
manque, aucune n'est posée. Un kit virtuel ne s'ouvre pas en précommande en
v1 (un kit assemblé, si : c'est un SKU comme un autre).

L'**assemblage** (et le désassemblage) écrit, dans une transaction, les
sorties `kit_assembly` des composants et l'entrée du kit : la valeur du kit
est **exactement** la somme des valeurs sorties, au millicentime, donc
l'assemblage ne crée ni ne détruit de valeur. Au **désassemblage**, la valeur
sortie du kit se répartit entre les composants au prorata de leur coût moyen
du moment (quantité × coût moyen), au plus fort reste ; un composant sans coût
moyen connu fait répartir au nombre de pièces. Une recette utilisée ne change
plus (elle s'archive, comme un carton fournisseur). La marge d'un kit virtuel
se lit sur la somme des sorties de ses composants.

### 7.6 Ce qui a été tranché en bâtissant S9 et S10

Le 2026-12-16, à confirmer par Hugo.

_La vente en ligne, vue du stock_ (aucun appelant à ce jour)

- chaque ligne de commande est son propre détenteur, et n'a qu'une promesse.
  Vendre une ligne deux fois ne sort ses pièces qu'une fois ;
- le stock de sécurité se lit au moment de réserver : un réglage vaut aussitôt
  pour tous les articles de la boutique ;
- une ligne que sa boutique ne peut plus servir est réacheminée en entier, vers
  une source qui expédie, ou pas du tout ;
- une pièce rendue revient à la valeur de sa sortie. Une pièce dite perdue
  n'épuise pas le droit au retour : arrivée plus tard, elle se rend ;
- annuler une commande fournisseur ou un conteneur réduit l'à venir, et prévient
  donc aussi des précommandes touchées ;
- seule une **réception** sert les précommandes. Des pièces entrées autrement ne
  les servent pas.

_Les kits_

- une recette ne change jamais : elle s'archive, et une autre la remplace.
  Archivée, elle sert encore à désassembler ;
- un article ne devient virtuel que s'il n'a ni pièces, ni promesse, ni arrivée,
  ni seuil, ni écart ouvert ;
- un kit virtuel ne se commande, ne se reçoit, ne se transfère ni ne se compte.
  Ses ventes sortent ses composants, et c'est sur eux que les prévisions les
  lisent ;
- deux kits virtuels qui partagent un composant montrent chacun leur disponible :
  ils ne s'additionnent pas.

## 8. Les boutiques physiques et leur caisse

Rien ne s'encaisse au comptoir par notre système : une boutique a sa propre
caisse, qui doit être certifiée (NF 525). Le stock d'une boutique descend donc
par **une saisie des ventes** (`shop_sales`, un lot par jour : SKU et
quantité, idéalement l'export de la caisse), et l'inventaire rattrape le
reste. Une intégration avec la caisse (import du ticket, ou appel de la caisse)
sera un plan à part, quand la caisse sera choisie (§ 13, Q2).

**Une vente saisie est un constat, pas une demande** : elle a déjà eu lieu,
et le système ne peut pas la refuser. Pour chaque ligne, dans l'ordre des
SKU et dans une transaction :

1. si la vente ferait passer le physique sous le réservé de la boutique (des
   retraits web, § 7.4), les réservations en surplus sont relâchées, les plus
   récentes d'abord, et réacheminées vers une autre source ; l'équipe est
   avertie par le nom des commandes ;
2. le mouvement `shop_sales` sort **ce qui est au physique**, au plus ;
3. ce qui dépasse (la caisse a vendu une pièce que le système croyait
   absente) devient un **écart ouvert** `StockDiscrepancy` nommé (boutique,
   SKU, pièces), qui n'écrit aucun mouvement et propose un inventaire de ce
   SKU dans cette boutique. L'inventaire le ferme.

Les `CHECK` tiennent donc toujours, et aucun fait réel n'est perdu : il est
soit écrit, soit ouvert en écart, jamais refusé.

**Tranché au bâti de S6b** (2026-12-15), à confirmer par Hugo :

- un lot par boutique et par jour de Paris, jamais un jour à venir. Un second
  lot du même jour se dit **complément**, ou il est refusé ;
- un SKU que le catalogue ignore est une faute de frappe : tout le lot est
  refusé, et le refus le nomme ;
- les pièces sortent de `GENERAL`, puis des adresses dans l'ordre de leur code,
  et en dernier de celles qui sont dans un carton ;
- un article n'a qu'un écart ouvert par boutique ; les ventes suivantes
  l'augmentent, et chacune y reste nommée ;
- un inventaire validé ferme l'écart s'il a cherché l'article **partout** dans
  la boutique et **après** la dernière vente qui l'a creusé, même s'il n'a rien
  trouvé à corriger. Un geste ouvre l'inventaire des articles en écart.

⚠️ **Saisir les ventes avant de compter.** Une vente déjà faite et pas encore
saisie manque sur l'étagère : l'inventaire la retire, puis sa saisie la retire
une seconde fois. Le système ne peut pas le voir.

## 9. Le coût et la valeur du stock

### 9.1 La valeur qui entre à la réception

Pour chaque ligne de réception : le prix fournisseur converti en euros par
ligne (§ 4.6), plus sa part des frais d'approche du conteneur (§ 4.5), en
millicentimes. C'est une **valeur de ligne**, écrite sur le mouvement
`receipt` (ou réparti entre `receipt` et `receipt_damaged` au prorata des
pièces, au plus fort reste).

### 9.2 Le coût moyen pondéré, tenu par la valeur

La méthode est le **coût unitaire moyen pondéré** (CUMP), admise pour la
valorisation des stocks et la plus simple à tenir. Il est tenu **par SKU, pour
toute la société** : un transfert ne change pas ce qu'une pièce a coûté.

Le stock ne garde pas un coût unitaire arrondi, mais **deux entiers par SKU** :
`StockValue (item_ref) → (quantity, valueMillicents)`, tous lots confondus, réécrits dans la même
transaction que les mouvements. Le coût moyen est leur quotient, calculé à la
lecture. Ainsi aucun arrondi ne s'accumule, et la valeur totale est toujours
exactement la somme des valeurs du registre.

`quantity` compte **toutes les pièces possédées** : entrepôts, boutiques,
en-ligne, quarantaine et transit. L'abîmé a été payé et pèse dans le coût
moyen jusqu'à ce qu'il sorte par une perte.

| Geste                                                         | Quantité                | Valeur                                                                                                                                                                                  |
| ------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| entrée achetée (`receipt`, `receipt_damaged`)                 | + n                     | + valeur de la ligne (§ 9.1)                                                                                                                                                            |
| retour client                                                 | + n                     | + valeur sortie avec la vente                                                                                                                                                           |
| inventaire positif                                            | + n                     | + arrondi(valeur × n ÷ quantité), au coût moyen ; si la quantité est nulle, au dernier coût moyen connu ; pour un SKU jamais valorisé, zéro, et l'entrée est signalée comme écart nommé |
| sortie (vente, perte, inventaire négatif, retour fournisseur) | − n                     | − arrondi(valeur × n ÷ quantité) ; **la dernière pièce emporte toute la valeur restante**                                                                                               |
| déplacement (transfert, rangement, `allocate`, désallocation) | 0                       | 0 : les deux mouvements portent la même valeur, de signe opposé                                                                                                                         |
| assemblage d'un kit                                           | composants − n, kit + m | la valeur sortie des composants entre, exactement, au kit                                                                                                                               |
| revalorisation (§ 4.5, § 4.7)                                 | 0                       | + ou − la part revalorisée ; jamais sous zéro, le dépassement va en écart                                                                                                               |

Le « dernier coût moyen connu » est gardé sur la même ligne quand la quantité
retombe à zéro, en millicentimes.

### 9.3 Ce qu'on en lit

- **La valeur du stock** à un instant : la somme des `StockValue`, par SKU,
  et par emplacement au prorata des pièces. **À une date passée** : la somme
  des `valueMillicents` du registre jusqu'à cette date, qui est exacte
  puisque chaque variation de valeur, revalorisations comprises, est un
  mouvement. C'est ce que demande l'inventaire de fin d'exercice.
- **La marge** d'une vente : prix de vente HT moins la valeur portée par le
  mouvement `sale`. Le stock la publie par SKU et par période ; l'analytics la
  croise.
- **Les écarts de coût** de la période (frais tardifs et écarts de facture sur
  des pièces sorties, dépassements sous zéro) et **les pertes** (`write_off`,
  `count_adjust` négatifs), valorisés.
- **Un export comptable** du mois : entrées, sorties, pertes, écarts,
  variation de stock, en CSV. Le format se tranche avec la comptabilité
  (§ 13, Q6) ; le stock n'écrit pas d'écriture comptable.

**Tranché au bâti de S7** (2026-12-15), à confirmer par Hugo :

- **la marge n'est pas publiée** : le stock ignore le prix de vente. Il publie le
  coût des ventes (`SalesCostReader`), par SKU et par période ; la marge se
  lira là où les ventes portent leur prix ;
- une période compte en jours de Paris. Ouverture, mouvements et clôture
  s'enchaînent au millicentime ;
- un inventaire en plus est une entrée, un inventaire en moins une perte ;
- les frais qu'aucune ligne ne pouvait porter à la réception se lisent avec les
  écarts de coût, sans y être recopiés ;
- l'export ne sort que pour un **mois fini** : il ne changera plus. Ses totaux
  sont l'arrondi de la somme exacte, et une ligne « Arrondi » dit la différence
  avec le détail. Son format reste à confirmer (§ 13, Q6).

Les colonnes de valeur sont en `bigint` : un stock de quelques millions
d'euros dépasse déjà l'entier 32 bits en millicentimes.

## 10. Piloter : seuils, retards, inventaire tournant, prévisions

### 10.1 `ReplenishmentRule` — les seuils de réassort

Par `(emplacement de vente, SKU)` : un **minimum** et une **cible**, en pièces
(entiers, minimum ≤ cible). Quand le disponible plus l'à venir de
l'emplacement passe sous le minimum, le système **propose** un transfert
depuis l'entrepôt qui a le plus de disponible, pour remonter à la cible, et
jamais plus que ce disponible. Les propositions se regroupent par trajet
(entrepôt → boutique) en un brouillon de transfert, que l'équipe relit,
corrige et prépare. Rien ne part tout seul.

Les seuils se posent en lot (pour un produit : toutes ses tailles, ou une
courbe de tailles), et les prévisions (§ 10.3) les suggèrent.

### 10.2 Les retards

Au § 4.4 pour les conteneurs. Un transfert en transit au-delà de sa date
prévue est « en retard » de la même façon, et passe par le même balayage
nocturne.

### 10.3 Les prévisions

Une lecture calculée, sans apprentissage automatique : par SKU et par
emplacement, la **vitesse de vente** (pièces par semaine sur 4, 12 et
52 semaines, à partir des mouvements `sale` et `shop_sales`, sans les semaines
de rupture, qui sous-estimeraient la demande : une semaine où le physique de
l'emplacement est passé à zéro, ce que le registre sait dire puisqu'il porte
chaque variation du physique ; le réservé, lui, n'est pas historisé),
la **couverture** (semaines de disponible au rythme actuel), et une
**proposition de commande fournisseur** :

```
à commander = vitesse × (délai fournisseur + délai de transport + couverture voulue)
              − (disponible + à venir)
```

ramenée aux cartons du fournisseur (§ 4.2), et répartie entre les tailles
selon la **courbe de tailles** observée du modèle, et corrigée de l'indice
de saisonnalité (§ 10.3 bis) pour un produit permanent ; un produit de saison
se planifie par le plan de ventes, pas par cette formule. Elle remplit un brouillon
de commande fournisseur ; Hugo décide. La couverture voulue se règle par
catégorie.

### 10.3 bis Les saisons et le budget d'achat

Une marque textile n'achète pas au fil de l'eau : elle achète **une saison**
des mois avant de la vendre. Le plan d'achat se tient donc par saison.

- **`Season`** : un code (`PE27`), ses dates de vente, ses dates d'achat, et
  la liste de ses produits (l'**assortiment**, tenu par les achats : un produit
  peut être permanent, `carry-over`, et figurer dans plusieurs saisons).
- **Le budget d'achat** (`OpenToBuy`) : par saison et par catégorie, un
  montant en euros de coût. L'écran dit, à tout moment, le **budget**,
  l'**engagé** (les commandes passées, converties au **taux de plan** de la
  saison, une saisie par devise), le **reçu** (au coût réel, § 9.1) et le
  **reste à acheter**. Une commande qui ferait dépasser le budget n'est pas
  refusée — c'est une décision de Hugo — mais elle le dit, avec le montant du
  dépassement, et le dépassement validé est tracé.
- **Le plan de ventes** : par produit de l'assortiment, une quantité visée
  pour la saison, répartie entre les tailles par la **courbe de tailles** de
  la catégorie (observée sur les saisons passées, saisie tant qu'il n'y en a
  pas). Le besoin d'achat = plan − disponible − à venir, ramené aux cartons,
  remplit un brouillon de commande.
- **Un produit neuf** n'a pas d'historique : on lui désigne un ou plusieurs
  **produits de référence** (« comme le t-shirt col rond de l'an dernier »),
  dont la vente de la saison correspondante sert de première estimation.
  Un produit archivé peut servir de référence, jamais entrer dans
  l'assortiment.
- **L'écoulement** (`sell-through`) : par saison, produit et taille, la part
  vendue de ce qui a été reçu, semaine après semaine de la saison. C'est la
  mesure qui dit, en cours de saison, quoi réassortir et quoi solder (les
  soldes elles-mêmes appartiennent aux prix, pas au stock).
- **La saisonnalité des permanents** : un indice par semaine de l'année et par
  catégorie, appris sur l'historique dès qu'il couvre un an ; avant, il vaut 1
  et le plan le dit. Les prévisions du § 10.3 le multiplient.

### 10.4 L'inventaire tournant

Chaque SKU est classé par sa part des ventes en valeur : **A** (les 20 % qui
font 80 % des ventes), **B**, **C**. Le système propose chaque jour une petite
liste à compter par entrepôt, pour que chaque A soit compté une fois par mois,
chaque B par trimestre, chaque C par an, plus tout SKU dont le solde a été
signalé douteux (un scan a trouvé une étagère vide). La liste devient un
inventaire (§ 5.8) sur ces SKU ; les fréquences se règlent.

### 10.5 Ce qui a été tranché en bâtissant S8

Le 2026-12-16, à confirmer par Hugo.

_Le réassort_

- un stock rare sert **chacun jusqu'à son minimum**, puis seulement chacun
  jusqu'à sa cible ; le plus démuni d'abord. Un besoin n'a qu'un entrepôt
  d'origine, et l'en-ligne n'est servi que par celui qui l'héberge ;
- ce qui est déjà en brouillon vers l'emplacement compte : deux clics ne
  proposent pas deux fois les mêmes pièces. Les quantités se recalculent au clic ;
- un transfert en retard sonne par le passage de nuit des conteneurs.

_L'inventaire tournant_

- les classes suivent le **coût** des ventes sur 12 mois, faute de prix de vente
  au stock, pour toute la société. Un article sans coût connu est classé C ;
- un article compté est un article qu'un inventaire **validé** a cherché partout
  dans l'entrepôt. Les inventaires d'avant S8 ne sont pas repris : au départ tout
  se lit « jamais compté ».

_Le comptage sans réseau_

- une lecture porte son **ancienneté**, une durée, pour ne pas dépendre de
  l'horloge du poste. Si l'étagère a bougé depuis, la ligne se recompte.

_Les saisons et le budget_

- une commande choisit sa saison au brouillon, ou n'en a pas ;
- l'accord d'un dépassement se donne sous `folie_shop_stock_value`, par quelqu'un
  qui voit les montants ; passer la commande reste aux achats. L'accord tombe si
  le dépassement grandit. Un taux de plan manquant demande le même accord ;
- une catégorie sans budget ne bloque rien, et s'affiche comme telle ;
- le budget suit le coût à la réception : un frais tardif ou un écart de facture
  ne l'ajuste pas.

_Les prévisions_

- la vitesse de référence est celle de 12 semaines finies, ou de 52 si moins de 4
  ont été observées. Sans semaine observée, il n'y a **aucun chiffre** ;
- la saisonnalité est le rapport entre les semaines à venir et les semaines
  mesurées : multiplier par l'indice seul compterait la saison deux fois ;
- un permanent suit sa vitesse, un produit de saison son plan, jamais les deux ;
- ⚠️ un produit dans **deux saisons ouvertes** voit son stock déduit des deux
  plans : le garder dans une seule saison de vente à la fois.

---

## 11. Ce que les deux sous-contextes publient (`channels/`)

Lectures, toutes par lot (« le propriétaire parle de ce qui est à lui ») :

| Lecture                       | Publié par   | Pour qui                     | Rend                                                                                                                                        |
| ----------------------------- | ------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `AvailableStockReader`        | le stock     | la boutique en ligne         | par SKU et par source (web, chaque boutique ouverte au web), le disponible offert, et le contingent de précommande ; un kit virtuel calculé |
| `IncomingStockReader`         | le stock     | l'écran, la boutique         | par SKU et emplacement, l'à venir et sa date prévue                                                                                         |
| `StockOnHandReader`           | le stock     | l'analytics, l'écran         | par SKU et emplacement, physique, réservé, disponible                                                                                       |
| `StockValuationReader`        | le stock     | la comptabilité, l'analytics | par période, valeur, entrées, sorties, pertes, écarts                                                                                       |
| `ReceivedQuantitiesReader`    | le stock     | les achats                   | par ligne de commande, le reçu                                                                                                              |
| `IncomingSupplyReader`        | les achats   | le stock                     | par SKU et entrepôt, le reste à recevoir et la date prévue                                                                                  |
| `SupplierLiabilityReader`     | les achats   | la comptabilité              | par fournisseur, ce qui est facturé et validé, en devise                                                                                    |
| `VariantByBarcodeReader`      | le catalogue | le stock                     | par code, le SKU                                                                                                                            |
| `VariantClassificationReader` | le catalogue | le stock, les achats         | par SKU : produit, catégorie, taille, couleur, référence fournisseur                                                                        |

Faits du stock (boîte d'envoi, même transaction) : `stock.received`,
`stock.allocated`, `stock.kit_assembled`, `supplier_return.shipped`,
`stock.transferred`, `stock.adjusted`, `stock.returned`, `stock.depleted`
(le disponible en ligne d'un SKU passe à zéro) et `stock.replenished` (il
repasse au-dessus). Faits des achats : `purchase_order.placed`,
`purchase_order.line_reduced`, `purchase_order.closed`, `shipment.received`,
`shipment.departed`, `shipment.eta_changed`, `shipment.arrived`,
`supplier_invoice.validated`. Avec le préfixe du bloc dans les valeurs
écrites (`folie_shop_stock.received`), comme le catalogue.

## 12. Ce que le stock écoute du catalogue

Par `@DurableHandler` (`durable-cross-block`). Les noms sont dits sans leur
préfixe ; les valeurs écrites sont `folie_shop_variant.added`,
`folie_shop_product.archived`, etc.

- `variant.added` : rien à créer (un solde absent vaut zéro). Le fait sert
  à l'écran « produits sans stock ».
- `variant.discontinued` : la déclinaison ne peut plus entrer dans une
  nouvelle commande fournisseur ni une précommande ; son stock reste et se
  vend.
- `variant.reactivated` : elle redevient commandable.
- `product.archived` : un produit archivé qui a encore du stock est signalé
  dans l'écran du stock (« 42 pièces d'un produit archivé »). Le catalogue ne
  refuse pas l'archivage ; le stock ne le refuse pas non plus, il le montre.

Tous ces faits partent à la boîte d'envoi (`CATALOGUE_DURABLE_FACTS`,
`catalogue/channels/catalogue-facts.ts`), `variant.reactivated` et
`product.archived` compris. **Le stock n'a pourtant aucun abonné** : « ce qui
reste d'un produit archivé » et « les déclinaisons sans stock » se lisent à la
demande, en croisant ses soldes avec deux lectures du catalogue
(`ArchivedVariantsReader`, `ActiveVariantsReader`). Rien à tenir d'un fait à
l'autre, donc rien qui se désaccorde. Commander une déclinaison arrêtée est
refusé par les achats, qui lisent le catalogue au geste (`orderable-skus.ts`).

`VariantByBarcodeReader` normalise le code lu comme le catalogue normalise le
GTIN (`gtin_key`, complété à 14 chiffres) : un UPC-A à 12 chiffres et l'EAN-13
de la même déclinaison donnent le même SKU.

## 12 bis. Ce que le plan de la boutique devra tenir

Le plan de la boutique n'est pas écrit. Le stock lui fournit des mécanismes,
et ce plan-là devra s'engager sur ce qui suit, sans quoi S9 ne se bâtit pas :

- **la vente** : écrire `sale` par la porte du stock, avec la ligne de
  commande en `sourceId`, en consommant une réservation `live` ;
- **le panier** : la durée de vie d'une réservation et le moment où on la
  pose ;
- **le retour** : donner au stock la ligne de commande et le nombre de pièces,
  jamais une valeur ;
- **la source** : dire au client d'où part sa commande, et le prévenir quand
  elle est réacheminée (e-mail à interrupteur manuel par défaut) ;
- **la précommande** : la date promise, et ce qu'on fait d'une précommande non
  servie (prévenir, rembourser).

## 13. Ce que Hugo tranche avant le bâti

- ~~Q1~~ — **Tranché par Hugo le 2026-12-14** : la boutique en ligne a son
  stock à elle, alloué depuis l'entrepôt où il dort physiquement (§ 5.1). La
  clé du solde `(emplacement, adresse, article, lot)` en découle.
- **Q2 — Les boutiques physiques** : la saisie des ventes par lot (§ 8)
  suffit-elle au départ, et quelle caisse est prévue ?
- **Q3 — Le taux de change** : saisi à la réception (§ 4.6, proposé), ou
  celui du paiement réel quand il est connu ? Bâti comme proposé (S5), la
  question reste ouverte.
- **Q4 — Les dates d'un conteneur** : à la main dans le back-office (v1
  proposée), ou par un suivi transporteur plus tard ? Bâti à la main (S4).
- **Q5 — Le scan** : douchettes en entrepôt, téléphones, ou les deux ? Cela
  décide de l'écran de réception (grand écran ou mobile d'abord).
- **Q6 — L'export comptable** : quel format attend la comptabilité (ou
  l'expert-comptable) pour le stock et les factures fournisseur ? Et le
  traitement des écarts de coût (§ 4.5, § 9) lui convient-il ?
- **Q7 — Le stock de sécurité** d'une boutique ouverte au web (§ 7.4) : 2
  pièces par SKU par défaut, à régler par boutique.

**Ce qui ne se change plus après le premier merge**, et que Hugo valide en
connaissance de cause : la clé du solde `(emplacement, adresse, article,
lot)`, avec `item_ref` opaque, l'unité par article et le lot `NONE` (§ 2) ; la
quarantaine sur ses propres adresses ; un seul transit par société, sur une
seule adresse ; un seul en-ligne hébergé par entrepôt ; le stock de sécurité
dans la condition de réservation ; les trois noms de ressources de droits ; le
coût moyen par SKU pour toute la société plutôt que par emplacement ; la
valeur tenue en millicentimes `bigint` ; les noms des faits, qui sont des
valeurs écrites.

## 14. Les lots

L'état de chaque lot est dans « Où on en est », en tête.

| Lot | Contenu                                                                                                                                                                                                                                                                                                                                                                          | Qui         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| S1  | `item_ref`, unité par article et `lot_ref` dans la clé ; les trois ressources de droits ; la porte `folie-shop-subcontexts` ; emplacements et adresses (`GENERAL`, quarantaine sur ses adresses, en-ligne hébergé, transit) ; registre des mouvements avec sa valeur ; soldes par adresse et par emplacement ; `StockValue` ; leurs `CHECK` ; reconstruction qui rend les écarts | `batisseur` |
| S2  | Réservations : poser, consommer, relâcher, expirer, transitions conditionnelles, ordre des verrous ; le balayage                                                                                                                                                                                                                                                                 | `batisseur` |
| S3  | `VariantClassificationReader` au catalogue ; fournisseurs, cartons fournisseur, commandes fournisseur (destination, date estimée) en cartons ou en pièces, prix en devise et exposant ISO 4217                                                                                                                                                                                   | `batisseur` |
| S4  | Conteneurs : lignes, dates, `eta_changed`, frais d'approche ; import de la liste de colisage ; l'à venir ; le balayage des retards et la cloche                                                                                                                                                                                                                                  | `batisseur` |
| S5  | Lecture par code-barres au catalogue ; réception par ligne de commande au scan, imputation entre commandes, pièces non annoncées, cartons, abîmé, `PurchaseReceiptDesk` ; change, répartition des frais, valeur à l'entrée. La validation appelle un port `ReceiptAllocationPolicy`, vide jusqu'à S9                                                                             | `batisseur` |
| S6  | Transferts (préparer, expédier, réceptionner), allocation et désallocation, rangement, inventaires et leur imputation, approbation à quatre yeux, pertes, ventes de boutique saisies comme constat et écarts ouverts ; abonnés au catalogue (`variant.reactivated` et `product.archived` à la boîte d'envoi)                                                                     | `batisseur` |
| S7  | Factures fournisseur et rapprochement ; frais tardifs, écarts de prix et revalorisations ; retours au fournisseur et avoirs (`SupplierCredit`) ; valorisation, marge, export                                                                                                                                                                                                     | `batisseur` |
| S8  | Seuils et propositions de transfert ; saisons, assortiment, budget d'achat, plan de ventes, courbes de tailles, produits de référence, écoulement ; prévisions et propositions de commande ; inventaire tournant                                                                                                                                                                 | `batisseur` |
| S9  | Avec le plan de la boutique, qui les appelle : précommande (le port de S5 la sert) ; retours clients ; sources d'une commande en ligne (retrait et expédition depuis une boutique, stock de sécurité, `FulfillmentRouting`)                                                                                                                                                      | `batisseur` |
| S10 | Kits : recettes, assemblage et désassemblage, kits virtuels dans le disponible                                                                                                                                                                                                                                                                                                   | `batisseur` |
| S11 | Les écrans, dont le comptage au scan qui tient sans réseau                                                                                                                                                                                                                                                                                                                       | `pablo`     |

S11 se découpe comme C9 (un écran ou deux par sous-lot), et chaque sous-lot
suit le lot d'API dont il dépend plutôt que d'attendre la fin. Chaque lot
ajoute ses tables par une migration additive, lue par `lecteur-de-migrations`,
et passe par `brutus-tester` sur son domaine. Les lots qui touchent l'argent
(S5, S7, S8, S10) sont testés jusqu'au millicentime, et la somme du registre
est comparée à `StockValue` à la fin de chaque e2e. Les courses (deux paniers,
deux transferts, réservation contre expiration, deux précommandes) ont chacune
leur e2e contre la vraie base, gestes lancés en parallèle.
