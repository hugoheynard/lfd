# Plan du stock de la Folie Shop

> **État : 📝 plan, rien de bâti** (2026-12-14). Le flux est celui de Hugo, et
> le suivi des achats en amont de la réception est décidé par Hugo le
> 2026-12-14 : « pour suivre ce qui va arriver ». Les autres choix de ce plan
> sont les miens ; chacun est écrit avec sa raison, et le § 9 liste ce que
> Hugo doit trancher avant le bâti.

## 1. En deux mots

On commande des produits à un fournisseur. Ils arrivent par conteneur, on les
range dans un ou plusieurs **entrepôts**, puis on les **répartit** entre les
points de vente : les boutiques physiques et la boutique en ligne.

Le système suit chaque pièce à chaque étape. On sait toujours :

- **ce qui est commandé et pas encore parti** (la commande fournisseur) ;
- **ce qui est en route**, dans quel conteneur, et pour quand (« ce qui va
  arriver ») ;
- **ce qui est là**, où, et en quelle quantité ;
- **ce qui voyage** d'un entrepôt vers un point de vente.

```mermaid
flowchart LR
    PO["Commande fournisseur<br/>(ce qu'on a commandé)"] --> C["Conteneur<br/>(ce qui est en route, avec sa date)"]
    C --> R["Réception à l'entrepôt<br/>(on compte ce qui est arrivé)"]
    R --> W["Stock de l'entrepôt"]
    W --> T["Transfert<br/>(la répartition)"]
    T --> S1["Boutique physique"]
    T --> S2["Boutique en ligne"]
```

Trois règles simples tiennent tout le reste :

1. **Le stock ne descend jamais sous zéro.** Un transfert qui prendrait plus
   que ce qu'il y a est refusé.
2. **Rien ne bouge sans trace.** Chaque entrée et chaque sortie est un
   mouvement écrit, daté, signé, et il ne s'efface pas. Une erreur se corrige
   par un mouvement inverse, jamais en réécrivant le passé.
3. **Ce qu'on compte fait foi.** À la réception d'un conteneur comme à
   l'arrivée d'un transfert, on saisit ce qu'on a **compté**, pas ce qui était
   annoncé. L'écart se voit, et il a un nom (manquant, en trop, abîmé).

---

## 2. Où ça vit

Deux sous-contextes du bloc `folie-shop`, dans le schéma `folie_shop`, comme
le catalogue (plan du catalogue, § 3 : un sous-contexte ne prend son propre
bloc que le jour où un deuxième métier s'en sert).

| Sous-contexte | Dossier                      | Ce qu'il possède                                                      |
| ------------- | ---------------------------- | --------------------------------------------------------------------- |
| Les achats    | `src/folie-shop/purchasing/` | fournisseurs, commandes fournisseur, conteneurs                       |
| Le stock      | `src/folie-shop/stock/`      | emplacements, mouvements, soldes, réceptions, transferts, inventaires |

**Pourquoi deux et pas un.** L'achat parle de ce qu'on **attend** ; le stock,
de ce qu'on **a**. La réception est le seul geste qui les relie : elle se fait
au stock, contre un conteneur des achats. Les achats publient ce qu'un
conteneur contient (`IncomingShipmentReader`) ; le stock ne lit pas leurs
tables. Le jour où le café achèterait au même fournisseur, les achats sortent
en bloc sans emporter le stock textile.

**La clé d'un article est le SKU** de la déclinaison (plan du catalogue,
§ 5.4 : il ne change jamais). Le stock ne lit pas les tables du catalogue : il
lit `SellableVariantsReader` et `VariantSnapshotReader`
(`catalogue/channels/`), et il écoute ses faits.

---

## 3. Les mots

| Français             | Anglais         | Ce que c'est                                                                                       |
| -------------------- | --------------- | -------------------------------------------------------------------------------------------------- |
| fournisseur          | `supplier`      | à qui on achète                                                                                    |
| commande fournisseur | `purchaseOrder` | ce qu'on a commandé, ligne par SKU                                                                 |
| conteneur            | `shipment`      | un envoi physique, avec ses dates prévues ; un conteneur maritime, un colis express ou une palette |
| emplacement          | `location`      | un lieu qui tient du stock : un entrepôt ou un point de vente                                      |
| mouvement            | `stockMovement` | une entrée ou une sortie, écrite une fois                                                          |
| solde                | `stockLevel`    | la quantité d'un SKU à un emplacement, tenue à jour par les mouvements                             |
| réception            | `receipt`       | le comptage d'un conteneur arrivé à un entrepôt                                                    |
| transfert            | `transfer`      | la répartition : un envoi d'un emplacement à un autre                                              |
| inventaire           | `stockCount`    | un comptage qui corrige le solde                                                                   |

« Conteneur » est le mot de Hugo. En anglais `shipment` : un envoi n'est pas
toujours un conteneur maritime, et le modèle est le même pour un colis de
réassort express.

---

## 4. Les agrégats et leurs règles

### 4.1 `Supplier` — le fournisseur

Nom, pays (`CountryCode`), contact, devise de facturation, délai habituel en
jours. **Invariant** : on n'archive pas un fournisseur qui a une commande
ouverte (`SupplierHasOpenOrdersError`, qui dit laquelle). Le nom est unique
parmi les fournisseurs non archivés.

### 4.2 `PurchaseOrder` — la commande fournisseur

Un fournisseur, une référence (la nôtre, `PO-2026-0001`, et celle du
fournisseur, facultative), des lignes `(SKU, quantité commandée)`.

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
  pas ») ; ce qui n'est pas venu sort des quantités attendues.
- **Annulée** : seulement tant qu'aucun conteneur n'emporte une de ses lignes.

Le reste à expédier d'une ligne = commandé − mis en conteneur. Il ne descend
jamais sous zéro : on ne met pas en conteneur plus que ce qui reste
(`ShipmentExceedsOrderError`). Un fournisseur qui envoie plus que commandé se
constate **à la réception** (une ligne « en trop »), pas au conteneur.

### 4.3 `Shipment` — le conteneur

Une référence (numéro de conteneur, de connaissement ou de suivi), un
transporteur en texte libre, l'entrepôt de destination, et des lignes
`(ligne de commande fournisseur, quantité)`. **Un conteneur peut porter
plusieurs commandes, et une commande partir en plusieurs conteneurs** : c'est
le cas ordinaire d'un fournisseur qui groupe.

```mermaid
stateDiagram-v2
    [*] --> planned
    planned --> in_transit: parti
    in_transit --> arrived: arrivé au dépôt
    arrived --> received: réception validée (au stock)
    planned --> cancelled: annuler
    received --> [*]
    cancelled --> [*]
```

Il porte trois dates, chacune nullable, car chacune s'ignore avant d'être
connue (mémoire « l'ignorance indicible devient une mesure ») : départ,
arrivée **prévue**, arrivée **réelle**. L'arrivée prévue change au fil du
voyage (retard au port) : chaque changement est un fait daté, et l'écran
« ce qui va arriver » montre la dernière.

Le conteneur ne bouge pas le stock. C'est la réception (§ 4.5) qui le fait,
et elle le fait passer à `received`.

### 4.4 `Location` — l'emplacement

| Type     | `kind`      | Ce qu'il fait                                                                 |
| -------- | ----------- | ----------------------------------------------------------------------------- |
| Entrepôt | `warehouse` | reçoit les conteneurs, expédie les transferts                                 |
| Boutique | `shop`      | reçoit des transferts, vend au comptoir (caisse à part, § 7)                  |
| En ligne | `online`    | le stock que la boutique en ligne peut vendre ; physiquement dans un entrepôt |

**La boutique en ligne est un emplacement, comme une boutique** : Hugo veut
« répartir » vers les points de vente physiques **et** digitaux. Son stock
est donc alloué par un transfert, et la boutique en ligne ne vend que ce
qu'on lui a donné. Physiquement, ses pièces dorment dans un entrepôt
(`hostedIn`) : le transfert d'un entrepôt vers « en ligne » hébergé dans le
même entrepôt est **immédiat** (pas de transit, pas de comptage d'arrivée).
C'est un choix de ma part, à confirmer (§ 9, Q1).

**Invariant** : on n'archive pas un emplacement qui a du stock, ni un
entrepôt qui héberge un emplacement en ligne actif.

### 4.5 `Receipt` — la réception

Ouverte sur un conteneur arrivé. Une ligne par ligne du conteneur, avec la
quantité **attendue** (recopiée à l'ouverture) et la quantité **comptée**
saisie, que l'on peut répartir en **bonne** et **abîmée**. On peut ajouter une
ligne qui n'était pas annoncée (un SKU en trop).

**Valider la réception** écrit, dans une seule transaction :

- un mouvement `receipt` par SKU pour la quantité bonne, à l'entrepôt ;
- un mouvement `receipt_damaged` vers un emplacement de quarantaine de
  l'entrepôt, pour l'abîmé (il ne se vend pas, il ne disparaît pas non plus) ;
- le passage du conteneur à `received`, et l'avancement des commandes
  fournisseur (reçu par ligne, soldée quand tout est reçu).

Une réception validée ne se modifie plus. Une erreur de comptage se corrige
par un inventaire (§ 4.8), qui laisse sa trace.

### 4.6 Les mouvements et les soldes

`StockMovement` est **le registre** : une ligne par entrée ou sortie
(`location`, `sku`, `delta` signé, `reason`, `sourceType` + `sourceId`,
`occurredAt` du `Clock`, `actor`). Il ne se met jamais à jour et ne se
supprime pas.

`StockLevel` est **le solde** `(location, sku) → onHand`, réécrit dans la
même transaction que les mouvements, avec une contrainte en base
`CHECK (on_hand >= 0)`. La règle « jamais sous zéro » est donc tenue deux
fois : par l'agrégat qui refuse le geste, et par la base qui refuse l'écriture
si deux gestes se croisent (mémoire « interdire plutôt que vérifier »). Les
deux gestes concurrents se départagent sur la ligne du solde
(`UPDATE … WHERE on_hand + delta >= 0`, une ligne touchée ou un refus), pas
par une lecture suivie d'une écriture.

| Raison            | Signe | Écrite par                                  |
| ----------------- | ----- | ------------------------------------------- |
| `receipt`         | +     | la réception                                |
| `receipt_damaged` | +     | la réception, en quarantaine                |
| `transfer_out`    | −     | le départ d'un transfert                    |
| `transfer_in`     | +     | l'arrivée d'un transfert                    |
| `count_adjust`    | ±     | un inventaire                               |
| `write_off`       | −     | une perte, une casse, un vol, avec un motif |
| `shop_sales`      | −     | les ventes d'une boutique, saisies (§ 7)    |
| `sale` / `return` | ∓     | la commande en ligne, plus tard (§ 8)       |

Le solde se reconstruit à partir du registre : une route d'entretien le
recalcule et dit s'il a trouvé un écart, comme « Reconstruire la vitrine ».

### 4.7 `Transfer` — la répartition

D'un emplacement à un autre, des lignes `(SKU, quantité)`.

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> shipped: expédier (sortie de l'origine)
    draft --> cancelled
    shipped --> received: réceptionner (entrée à la destination)
    received --> [*]
    cancelled --> [*]
```

- **Expédier** écrit les `transfer_out` : refusé si une ligne dépasse le solde
  de l'origine, avec le SKU et la quantité disponible dans le message.
- Entre les deux, les pièces sont **en transit** : elles ne sont plus à
  l'origine, pas encore à la destination, et l'écran du stock les montre à
  part.
- **Réceptionner** saisit ce qu'on a compté à l'arrivée. Le compté entre ; un
  manquant devient un `write_off` motivé « perdu en transit », visible.
- Vers un emplacement en ligne hébergé au même entrepôt, expédier et
  réceptionner sont **un seul geste** (§ 4.4).

### 4.8 `StockCount` — l'inventaire

Sur un emplacement, pour tout son stock ou une liste de SKU. On saisit le
compté ; la validation écrit un `count_adjust` par écart, et le solde devient
le compté. Le solde attendu est **figé à l'ouverture** : un mouvement entre
l'ouverture et la validation (un transfert parti) est compté à part, sinon on
corrigerait deux fois.

---

## 5. Ce que le stock publie (`channels/`)

Lectures, toutes par lot de SKU (« le propriétaire parle de ce qui est à
lui ») :

| Lecture                | Pour qui             | Rend                                                            |
| ---------------------- | -------------------- | --------------------------------------------------------------- |
| `AvailableStockReader` | la boutique en ligne | par SKU, la quantité disponible à l'emplacement en ligne        |
| `IncomingStockReader`  | l'écran, la boutique | par SKU, ce qui est commandé ou en route, avec l'arrivée prévue |
| `StockOnHandReader`    | l'analytics, l'écran | par SKU et par emplacement, le solde                            |

Faits (boîte d'envoi, même transaction) : `stock.received`,
`stock.transferred`, `stock.adjusted`, `stock.depleted` (le solde en ligne
d'un SKU passe à zéro) et `stock.replenished` (il repasse au-dessus). La
boutique écoutera les deux derniers pour « disponible seulement ».

## 6. Ce que le stock écoute du catalogue

Par `@DurableHandler` (`durable-cross-block` le demande même à l'intérieur
du bloc, puisque l'abonné est un autre sous-contexte) :

- `variant.added` : rien à créer (un solde absent vaut zéro). Le fait sert
  à l'écran « produits sans stock ».
- `variant.discontinued` : la déclinaison ne peut plus entrer dans une
  nouvelle commande fournisseur ; son stock reste et se vend.
- `variant.reactivated` : elle redevient commandable. **Il faut donc l'ajouter
  à `CATALOGUE_DURABLE_FACTS`** : il est émis au journal aujourd'hui
  (`reactivate-variant.ts`), pas à la boîte d'envoi. C'est la question ouverte
  du catalogue, tranchée ici.
- `product.archived` : un produit archivé qui a encore du stock est signalé
  dans l'écran du stock (« 42 pièces d'un produit archivé »). Le catalogue ne
  refuse pas l'archivage ; le stock ne le refuse pas non plus, il le montre.

---

## 7. Les boutiques physiques et leur caisse

Rien ne s'encaisse au comptoir par notre système : une boutique a sa propre
caisse, qui doit être certifiée (NF 525). Le stock d'une boutique descend donc
par **une saisie des ventes** (`shop_sales`, un lot par jour : SKU et
quantité), en attendant une intégration avec la caisse, et l'inventaire
rattrape le reste. Une intégration (import du ticket de caisse, ou appel de la
caisse) sera un plan à part, quand la caisse sera choisie (§ 9, Q2).

## 8. Ce qui reste hors de ce plan

- **La réservation au panier** et la vente en ligne (`sale`, `return`) : avec
  le plan de la boutique, qui lira `AvailableStockReader` et posera ses
  réservations. Deux paniers sur la dernière pièce se règlent là.
- **Le coût d'achat et la valeur du stock** : la commande fournisseur porte
  des quantités, pas de prix, en v1 (§ 9, Q3). Le jour où elle porte un prix,
  le plan passe par `vitruve` (l'argent).
- **Les retours au fournisseur** et les réclamations sur un abîmé.

## 9. Ce que Hugo tranche avant le bâti

- **Q1 — La boutique en ligne a son stock à elle** (alloué par transfert,
  § 4.4), ou elle vend directement ce qu'il y a dans un entrepôt désigné ? Le
  premier permet de garder du stock pour les boutiques physiques ; le second
  évite un geste de répartition pour le web.
- **Q2 — Les boutiques physiques** : la saisie des ventes par lot (§ 7)
  suffit-elle au départ, et quelle caisse est prévue ?
- **Q3 — Le prix d'achat** : la commande fournisseur porte-t-elle un prix
  unitaire et une devise dès la v1 (pour la valeur du stock et la marge), ou
  plus tard ?
- **Q4 — Les dates d'un conteneur** : qui les met à jour ? À la main dans le
  back-office (v1 proposée), ou par un suivi transporteur plus tard ?

## 10. Les lots

| Lot | Contenu                                                                                                                | Qui         |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------- |
| S1  | Emplacements (entrepôt, boutique, en ligne, quarantaine), registre des mouvements, soldes avec `CHECK`, reconstruction | `batisseur` |
| S2  | Fournisseurs et commandes fournisseur (brouillon, passée, soldée, annulée)                                             | `batisseur` |
| S3  | Conteneurs : lignes, dates, faits de retard ; lecture « ce qui va arriver »                                            | `batisseur` |
| S4  | Réception : comptage, abîmé en quarantaine, avancement des commandes                                                   | `batisseur` |
| S5  | Transferts, inventaires, pertes ; ventes de boutique saisies ; abonnés au catalogue (`variant.reactivated` durable)    | `batisseur` |
| S6  | Lectures publiées et faits du stock (§ 5)                                                                              | `batisseur` |
| S7  | Les écrans du back-office : stock par emplacement, ce qui va arriver, commandes, conteneurs, réception, transferts     | `pablo`     |

Chaque lot ajoute ses tables par une migration additive, lue par
`lecteur-de-migrations`, et passe par `brutus-tester` sur son domaine.
