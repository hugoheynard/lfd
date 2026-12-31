# Saisir une commande pour un client, pro ou particulier

> **Doc d'état, 2026-12-31.** Décidé par Hugo le 2026-11-21 (une seule saisie pro, « il faut
> simplifier ») et le 2026-12-30 (la même saisie pour les particuliers). Le lien de
> règlement reste refusé au comptoir (E4).

## En simple

On choisit d'abord **« Commande pro » ou « Commande particulier »**. Ensuite, l'écran est le
même : les articles à gauche, le panier à droite, et sur un petit écran le panier derrière
une barre en bas. Ce qui est pareil est écrit une seule fois ; quand on l'améliore, les deux
en profitent.

```mermaid
flowchart LR
  E["Pro ou particulier ?"] --> P["/nouvelle-commande/:id<br/>la société"]
  E --> Q["/nouvelle-commande/particulier<br/>LA personne"]
  P --> C["Même écran : articles, acheminement, panier, calcul, brouillon"]
  Q --> C
  C --> A["/admin/orders"]
  C --> B["/admin/counter/particular-orders"]
  C --> O["/admin/offered-orders/particular"]
```

### Ce que chacun peut faire

|                                          | Pro                           | Particulier                                           |
| ---------------------------------------- | ----------------------------- | ----------------------------------------------------- |
| Articles et prix                         | son rayon, en HT              | le rayon public, en TTC                               |
| Options d'un article (tranchage)         | celles des pros               | celles des particuliers                               |
| Ses commandes passées, ses habitudes     | oui                           | oui, sans adresse ni coordonnées                      |
| Retrait, livraison, créneau proposé      | oui                           | oui ; livrée si elle est offerte ou déjà réglée       |
| Carnet d'adresses, vente sur stock       | oui                           | non                                                   |
| Offrir la commande, ou la livraison      | sous le droit d'offrir        | sous le droit d'offrir                                |
| Passer outre la limite d'un produit      | sous son droit, avec un motif | sous son droit, avec un motif                         |
| Dérogation d'heure limite                | oui                           | non : elle est tenue par société                      |
| Brouillon, avec le nom de qui l'a laissé | un par société                | un par personne                                       |
| Règlement                                | au compte, par lien, offerte  | à la caisse, déjà réglée, application tierce, offerte |

**Une livraison offerte est définitive** : l'écran le dit avant de valider. La facture ne la
réclame pas. Elle ne se propose ni sur un retrait, ni sur une commande déjà offerte.

### Le comptoir, pour un pro

Le comptoir se reconnaît à une chose : **il passe son point de retrait**.

|                       | Avec le point du comptoir                                      | Sans point                             |
| --------------------- | -------------------------------------------------------------- | -------------------------------------- |
| Règlement             | au compte (le lien est refusé, E4)                             | lien ou compte                         |
| Retrait immédiat      | proposé (avec `handover_counter:write`)                        | non                                    |
| Trace sur la commande | « comptoir »                                                   | « commercial »                         |
| Lien retour           | le choix du compte                                             | l'écran d'où l'on vient                |
| Après validation      | le choix du compte, qui montre le lien et l'issue de la remise | la commande, dans le dossier du compte |

Une commande **offerte** à un particulier suit la même trace. Réglée en boutique, elle est
toujours « comptoir » : la base l'exige.

## Technique

Écrans dans `apps/lfd-backoffice-frontend/src/app/commandes/nouvelle-commande/` (pro et pièces
communes) et `apps/lfd-backoffice-frontend/src/app/comptoir/` (particulier).

### Les pièces communes

| Pièce                                                    | Ce qu'elle porte                                          |
| -------------------------------------------------------- | --------------------------------------------------------- |
| `order-entry-shell/`                                     | refus, articles, panier à droite ou barre du bas          |
| `source-produits/`                                       | catalogue, commandes passées, habitudes                   |
| `EstimateDesk`                                           | le montant, son délai, son échec, « Recalculer »          |
| `OrderPlacing`                                           | l'envoi, une fois par geste, et la sortie de chaque refus |
| `DraftKeeper`, `draft-notice/`                           | le brouillon du client, quand et par qui                  |
| `acheminement-commande/`                                 | retrait et livraison                                      |
| `panier-lines/`, `limit-override/`, `panier-validation/` | le panier                                                 |

Aucune ne demande « est-ce un particulier ? » : la page règle leurs entrées. La page pro
assemble `pro/`, celle du particulier ses `particular-*`. Aucun écran ne calcule un montant.

### Ce qui reste séparé, et pourquoi

| Séparé                                                  | Pourquoi                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Les trois routes et leurs contrats                      | un corps commun saurait dire « particulier, au compte » : aujourd'hui, inexprimable    |
| Les deux murs (`ensureOrderMember`, `ensureParticular`) | l'un exige un membre de la société, l'autre refuse tout membre d'une société           |
| Les règlements (`StaffSettlement`, `SettlementVenue`)   | comment nous encaissons ; où l'argent est pris hors de chez nous                       |
| Les noms des gestes dans le registre des intentions     | une clé en vol pendant un déploiement ne serait plus reconnue : une commande en double |
| Les deux tables de brouillons                           | chacune a sa clé et sa suppression en cascade                                          |
| Le choix de la personne et le choix du compte           | « ne jamais mélanger deux particuliers » (Hugo, 2026-11-20)                            |

### L'écriture, au serveur

Les trois passations écrivent par un seul service, `StaffOrderWriting`
(`apps/lfd-api/src/lafoliecoffee/orders/application/services/staff-order-writing.ts`) : la
journée tenue, la commande, les limites consignées, le fait, la clé scellée, puis
l'événement. Chacune garde sa préparation, son mur et son règlement
(`staff-order-settlement.ts` pour un pro). `placement-write-order.spec.ts` tient l'ordre.

- **Livraison offerte** : `offerDelivery` sur la passation et le devis, gardé par
  `ensureMayOffer`, appliqué par `withOfferedDelivery` (`order-offering.ts`). Hors de la forme
  partagée avec le reliquat, dont le port est déjà offert. Il n'entre dans l'intention que
  coché, et le brouillon le garde. `staff-offered-delivery-invoice` suit la commande jusqu'à sa
  facture.
- **Commandes passées d'un particulier** : `GET /admin/counter/particulars/:buyerUserId/orders`
  (les trente dernières, avec leurs lignes) et `/skus` (douze mois), sous
  `b2b_place_order:write`, murées par `ensureParticular`. Seulement ses commandes sans société.

### D'où l'on saisit

- **L'origine** : `orderEntryOriginOf(point, canCounter)` (`order-entry-origin.ts`) —
  `counter` quand `?point=` est là **et** que la personne a `b2b_counter:read` ; sans ce droit,
  un point tapé dans l'adresse fabriquerait la trace.
- **Le serveur** : `entryOrigin: counter` refuse le lien d'un pro (`ensureCounterSettlement`,
  `order-supply-rules.ts`).
- **La société** se lit selon les droits de la personne : la fiche
  (`CommercialOrderEntrySource`) avec `b2b_companies:read`, le détail du comptoir
  (`CounterOrderEntrySource`) sinon.
- **La garde** de `/nouvelle-commande/:id` : `b2b_place_order:write` et l'un de
  `b2b_companies:read` ou `b2b_counter:read`. Le choix du compte (`/nouvelle-commande/pro`)
  reste au comptoir (`b2b_counter:read`), parce qu'il lit `GET /admin/counter/customers`.
- **Le retour** : `backLinkOf(origin, retour)` reprend l'adresse exacte de `?retour=` ; au
  comptoir, le choix du compte, l'origine et le point suivant.
- **L'ancienne adresse** `/comptes-clients/:id/nouvelle-commande` renvoie vers
  `/nouvelle-commande/:id?retour=/comptes-clients/:id/commandes`. Les anciennes adresses du
  comptoir (`/comptoir/nouvelle-commande/:rest`) arrivent sans point, donc en mode commercial.

### Mettre en production

**L'API avant l'écran** : une API ancienne ignorerait une livraison offerte et la
facturerait. Retour arrière : l'écran d'abord.
