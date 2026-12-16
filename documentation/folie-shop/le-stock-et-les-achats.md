# Le stock et les achats de la Folie Shop

> 🟦 **Doc d'état** (2026-12-16). Le socle, les achats, les conteneurs et la
> réception sont **en production**. Le reste est bâti sur la branche
> `feat/folie-shop-stock-s6`, pas encore livré. Rien ne vend en ligne : la
> boutique n'existe pas encore. Le pourquoi de chaque choix, et ce qui reste à
> confirmer, sont dans [`plan-stock.md`](plan-stock.md).

# Partie 1 — En simple

## Ce que fait l'outil

Il suit chaque pièce, de la commande au fournisseur jusqu'à la vente en
boutique, et ce qu'elle a coûté.

```mermaid
flowchart LR
    A["Commander"] --> B["Conteneur en route"]
    B --> C["Recevoir au scan"]
    C --> D["Entrepôt"]
    D --> E["Boutiques"]
    D --> F["Stock du web"]
    E --> G["Ventes saisies"]
    F -.-> H["Vente en ligne, à venir"]
```

## Les mots

| Mot             | Ce que c'est                                                                           |
| --------------- | -------------------------------------------------------------------------------------- |
| **Emplacement** | Un entrepôt, une boutique, le stock du web, la quarantaine, ou « en route ».           |
| **Adresse**     | Une étagère dans un emplacement, comme `A-01`.                                         |
| **Physique**    | Les pièces vraiment là.                                                                |
| **Réservé**     | Les pièces déjà promises à un transfert ou à un panier.                                |
| **Disponible**  | Le physique moins le réservé.                                                          |
| **À venir**     | Ce qui est commandé, en conteneur, ou en transfert.                                    |
| **Valeur**      | Ce que les pièces ont **coûté**, transport et douane compris. Jamais le prix de vente. |

## Les trois règles qui tiennent tout

1. **Rien ne s'efface.** Chaque entrée et chaque sortie est écrite pour
   toujours. Une erreur se corrige par un geste de plus, pas en réécrivant.
2. **Le stock ne descend jamais sous zéro**, et une pièce promise ne part pas
   ailleurs. Deux personnes ne prennent pas la même dernière pièce.
3. **Une correction importante demande deux personnes.** Au-dessus d'un seuil en
   euros, celle qui a compté ou déclaré ne peut pas approuver.

## La journée de l'équipe

**Le conteneur arrive.** On ouvre sa réception et on scanne. Sans réseau, le
poste garde les lectures et les envoie au retour. L'abîmé part en quarantaine.
Rien n'entre au stock avant la validation, qui est définitive.

**On scanne** avec une douchette, ou avec la caméra d'un téléphone, iPhone compris.
Une pièce sans code-barres reçoit une étiquette imprimée depuis l'outil.

**Le fournisseur envoie sa liste de colisage** en Excel ou en CSV : l'outil la lit,
montre ce qu'il a compris, et n'écrit rien avant la confirmation.

**Une boutique manque de pièces.** Le réassort propose un transfert quand elle
passe sous son seuil. On le relit, on prépare le carton, on l'expédie, et la
boutique compte à l'arrivée.

**On compte.** Un inventaire complet, ou la petite liste du jour : les articles
qui pèsent le plus reviennent plus souvent.

**La facture du fournisseur arrive.** L'outil met en face ce qu'on a commandé,
reçu, et ce qu'il demande. Chaque écart s'accepte avec un motif.

## Où cliquer

| Je veux                                     | Menu Folie Shop               |
| ------------------------------------------- | ----------------------------- |
| Savoir combien il reste d'un article        | Stock → Le stock → Articles   |
| Recevoir, transférer, ranger, réassortir    | Stock → Mouvements            |
| Inventaire, perte, ventes d'une boutique    | Stock → Contrôler             |
| Savoir ce que vaut le stock, approuver      | Stock → Valeur                |
| Faire des coffrets                          | Stock → Kits                  |
| Imprimer des étiquettes                     | Stock → Le stock → Étiquettes |
| Commander, suivre un conteneur, une facture | Achats → Commander            |
| Saisons, budget, prévisions, propositions   | Achats → Planifier            |

## Les pièges

- ⚠️ **Saisir les ventes et les pertes avant de compter.** Sinon une pièce déjà
  vue manquante est retirée deux fois, et l'outil ne peut pas le deviner.
- ⚠️ **Un produit dans une seule saison de vente à la fois** : sinon son stock est
  déduit des deux plans, et on commande trop peu.
- ⚠️ **Un retour au fournisseur expédié par erreur ne s'annule pas** : on le solde
  comme refusé, puis un inventaire remet les pièces.

## Qui voit quoi

Trois droits, accordés à l'écran des rôles. Aucun n'est donné d'office.

| Droit                    | Ouvre                                                                     |
| ------------------------ | ------------------------------------------------------------------------- |
| `folie_shop_stock`       | Les pièces et les gestes d'entrepôt et de boutique. **Aucun montant.**    |
| `folie_shop_purchasing`  | Fournisseurs, commandes, conteneurs, saisons. **Aucun montant.**          |
| `folie_shop_stock_value` | Tous les montants : prix d'achat, factures, budget, valeur, approbations. |

# Partie 2 — Technique

## 1. Les sous-contextes

Dans `apps/lfd-api/src/folie-shop/`, schéma Postgres `folie_shop`, routes sous
`/folie-shop/admin`.

```mermaid
flowchart TB
    subgraph ACH["purchasing"]
      P1["supplier, supplier-pack, purchase-order"]
      P2["shipment, packing-list, landed-cost"]
      P3["supplier-invoice, supplier-return"]
      P4["planning : season, budget, sales-plan, forecast, proposal"]
    end
    subgraph STK["stock"]
      L["ledger : la seule écriture"]
      M["receipt, transfer, allocation, bin-move, count, write-off, shop-sales, kit"]
      V["valuation, revaluation"]
      W["online-sale, preorder, customer-return, fulfillment"]
      M --> L
      W --> L
      V --> L
    end
    CAT["catalogue"]
    ACH -->|"channels"| STK
    STK -->|"channels"| ACH
    ACH -->|"channels"| CAT
    STK -->|"channels"| CAT
```

Un sous-contexte n'atteint l'autre que par ses `channels/` : jamais ses tables, ni
ses handlers. La porte `folie-shop-subcontexts` le tient, avec la carte qui donne
un propriétaire à chaque modèle.

## 2. Le registre, et sa seule porte

**`PostStockMovementsCommand` est la seule écriture au stock** (`stock/ledger/`).
Aucune route ne l'expose : un mouvement naît d'un geste nommé. Dans une
transaction, elle :

1. garde les emplacements sous un verrou partagé, qui s'exclut avec l'archivage ;
2. verrouille la valeur de chaque article, dans l'ordre des SKU ;
3. écrit les mouvements, puis les soldes. Une sortie au-delà du libre est refusée
   par la ligne du solde, et tout s'annule.

| Table              | Ce qu'elle tient                                           |
| ------------------ | ---------------------------------------------------------- |
| `stock_movement`   | Le registre : pièces et valeur signées, en ajout seul      |
| `stock_level`      | Le physique, par emplacement, adresse, article et lot      |
| `stock_allocation` | Le physique et le réservé, par emplacement, article et lot |
| `stock_value`      | Quantité et valeur d'un article, pour toute la société     |

**L'invariant :** la somme du registre égale `stock_value` et les soldes.
`GET stock/checks/balances` et `GET stock-value/checks` rendent les écarts ; une
réponse vide est la bonne.

## 3. L'argent

- Les montants sont des **entiers**, en millicentimes d'euro (`bigint`). Une page
  les reçoit en texte.
- Le coût moyen n'est jamais gardé arrondi : c'est le quotient de la valeur par la
  quantité. La dernière pièce emporte le reste exact.
- Un montant se répartit **au plus fort reste** : la somme des parts redonne le
  montant.
- Un coût connu **après** la réception (frais tardif, écart de facture) revalorise
  la part encore en stock, mesurée une fois par article et par geste. Le reste va
  dans `stock_cost_variance`.
- Annuler un de ces coûts relit ce qu'il avait écrit. Le stock ne rend jamais plus
  que ce que l'original y avait mis ; original et annulation font zéro.
- Le stock ignore le **prix de vente** : il publie le coût des ventes
  (`SalesCostReader`), jamais une marge.

## 4. Les réservations et les gestes simultanés

Une réservation monte le réservé par un `UPDATE` conditionnel : zéro ligne
touchée, la pièce n'est plus disponible. Elle se consomme, se relâche ou expire.

Les verrous suivent un seul ordre. Celui des achats est écrit sur
`PurchaseOrderRepository`, et nulle part ailleurs. Un emplacement se verrouille
après son hôte.

## 5. Le comptage et le scan

- Chaque lecture porte un identifiant tiré au poste : renvoyée, elle ne compte
  qu'une fois.
- Au navigateur, la file (`stock/scan/`, IndexedDB par `idb`) écrit la lecture
  **avant** de la montrer comptée. Elle n'envoie que celles de la personne
  connectée : sinon quelqu'un pourrait approuver son propre inventaire.
- L'écart d'un inventaire est le compté moins le solde **au moment du comptage**,
  appliqué au solde de la validation. Une lecture faite sans réseau porte son
  ancienneté ; si l'étagère a bougé depuis, la ligne se recompte.

- La caméra passe par le lecteur du navigateur. Là où il manque (Safari), un moteur
  servi par le back-office prend le relais (`stock/scan/data/fallback-reader.ts`).
  Il se charge au premier allumage, donc avec du réseau.

## 6. Ce qui se publie

**Les lectures** sont rangées dans `stock/channels/index.ts` et
`purchasing/channels/index.ts`, chacune avec son lecteur.

**Les faits durables** (boîte d'envoi) :

| Émis par | Faits                                                                          | Écoutés par                                     |
| -------- | ------------------------------------------------------------------------------ | ----------------------------------------------- |
| achats   | ligne réduite, commande soldée ou annulée, conteneur perdu, annulé ou redirigé | le stock, qui prévient des précommandes en trop |
| stock    | retour client, ligne réacheminée, ligne non servie, précommandes servies       | personne encore : la boutique en ligne          |

Les autres gestes sont au **journal**, sans jamais un montant.

**Les tâches planifiées** : les réservations échues, et chaque nuit les
conteneurs puis les transferts en retard.

## 7. La vente en ligne

Les portes existent et sont éprouvées : `AvailableStockReader`, `OnlineSaleDesk`,
`PreorderDesk`, `FulfillmentRouting`. **Personne ne les appelle** (vérifié le
2026-12-16). Ce que la boutique devra tenir est au § 12 bis de
[`plan-stock.md`](plan-stock.md).

## 8. Vérifier

- **E2e** : `apps/lfd-api/test/folie-shop-*.e2e-spec.ts`, dont les gestes lancés en
  parallèle.
- **Contrats** : `stock-wire.spec.ts` et `purchasing-wire.spec.ts` confrontent les
  types des écrans aux vues du serveur. Une route ajoutée sans preuve les rougit.

## 9. Ce qui reste

- La boutique en ligne, qui attend son plan.
- Le format de l'export comptable, avec la comptabilité.
- La durée de conservation du nom de qui a compté, approuvé ou saisi
  (`documentation/legal/rgpd-registre.json`).
- Un conteneur en retard ne liste pas les précommandes qu'il touche.
- Des essais sur place : un vrai iPhone, une vraie douchette, une planche
  d'étiquettes sur papier, un vrai fichier Excel de fournisseur.

Le plan sera retiré quand la boutique en ligne sera branchée : d'ici là, le code
renvoie encore à ses sections.
