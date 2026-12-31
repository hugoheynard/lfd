# Plan — une seule saisie pour les pros et les particuliers

> **Plan, 2026-12-30. L0 à L5 et L7 bâtis sur `dev` ; reste L6 et D7.** Demandé par Hugo le 2026-12-30, qui a
> constaté que les capacités diffèrent entre pro et particulier. L'existant décrit
> ici a été ouvert dans le code le même jour. Contredit par `vitruve` : trois
> objections bloquantes et huit sérieuses, reprises dans les lots (§ 6).

## Partie 1 — en simple

### Le problème

L'équipe a deux écrans pour noter une commande : un pour les pros, un pour les
particuliers. Ils se ressemblent, mais ce sont **deux constructions séparées**.
Quand on améliore l'un, l'autre ne bouge pas. « Passer outre une limite » et le
brouillon ont dû être bâtis deux fois. D'autres améliorations n'ont jamais traversé.

Le cas le plus gênant est chez les particuliers : **si le prix change pendant la
saisie, l'écran refuse la commande et garde l'ancien total**. Recliquer donne le
même refus. Il faut modifier la saisie pour s'en sortir, et rien ne le dit.

### Ce qu'on propose

**Un seul écran de saisie, qui sait pour qui il travaille.** Le client est une
société ou une personne. Tout ce qui est pareil est écrit une fois : les articles,
le calcul, l'acheminement, les limites, la validation, le brouillon. Ce qui doit
rester différent devient un **réglage du client**, visible à un seul endroit.

**Ce qui ne change pas :** les adresses des écrans, les droits, les prix, les
règlements, les conditions de vente, et le choix de la personne (on clique toujours
sur LA personne, jamais de rattachement automatique).

```mermaid
flowchart LR
  subgraph A["Aujourd'hui"]
    A1["Pro"] --> A2["Page, panier, acheminement"] --> A3["Calcul et prix du serveur"]
    B1["Particulier"] --> B2["Autre page, autre panier, autre acheminement"] --> A3
  end
  subgraph C["Demain"]
    C1["Pro"] --> C3["Une page, un panier, un acheminement"]
    C2["Particulier"] --> C3
    C3 --> C4["Calcul et prix du serveur, inchangés"]
  end
```

### Dans quel ordre

Huit petits lots, chacun livrable seul, sans migration de base. On commence par
**un filet de tests** et par **réparer le calcul côté particulier**. L'ordre
pressenti (panier, page, serveur) est gardé, avec deux étapes de plus avant le
panier : il s'appuie sur le calcul et sur l'acheminement, qui doivent être communs
d'abord. Si l'on s'arrête en route, ce qui est livré reste utile.

### Ce que Hugo a décidé

**Le 2026-12-30** : un seul écran (D1). Le choix « Commande pro » ou « Commande
particulier » **reste la première étape**, sur mobile comme sur ordinateur : il
ouvre l'écran réglé pour ce client. Il ne fait que le préparer : la clientèle et le
prix viennent toujours du client choisi, au serveur. Depuis une fiche ou un
brouillon, l'étape est sautée, comme aujourd'hui.

### Ce que Hugo doit décider

Chaque question attend son lot. Tant que D2 n'est pas tranchée, les trois routes
restent.

| #   | Question                                                                                                                   | Recommandation                                                                                                          | Avant |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----- |
| D1  | Le 2026-11-20, « la saisie particulier et la saisie pro » est rangée parmi ce qui ne se mélange jamais. On lève la règle ? | **Oui, pour l'écran seulement.** Personnes, prix, règlements et routes du serveur restent séparés.                      | ✅    |
| D2  | Une seule adresse au serveur, ou les trois d'aujourd'hui ?                                                                 | **Garder les trois.** Les réunir n'apporte rien à l'équipe, et rendrait possible un particulier « au compte ».          | L1    |
| D3  | Le créneau de retrait : proposé d'office au pro, jamais au particulier. On aligne ?                                        | **Oui, proposé et marqué « à confirmer »** : le total s'affiche tout de suite. À part, après L3.                        | ✅    |
| D4  | Montrer à la saisie les commandes passées et les habitudes d'un particulier ?                                              | **Oui**, à qui peut saisir une commande, sans coordonnées en plus.                                                      | L6    |
| D5  | « Commande sur stock » et « Retrait immédiat » pour un particulier ?                                                       | **Non.** Au comptoir, il achète à la caisse de la boutique.                                                             | —     |
| D6  | Offrir la livraison dès la saisie d'un pro, comme pour un particulier ?                                                    | **Oui**, sous le droit d'offrir, en disant avant de valider que **c'est définitif**. Pas sur une commande déjà offerte. | L6    |
| D7  | Une offerte à un particulier est toujours notée « commercial », même saisie au comptoir. On corrige ?                      | **Oui, pour les suivantes** : « comptoir » quand la saisie vient d'un point, comme pour un pro.                         | L7    |
| D8  | Réunir aussi l'écriture de la commande au serveur ?                                                                        | **Oui, en dernier et seul**, ou jamais si L0 à L6 suffisent.                                                            | L7    |

## Partie 2 — technique

### 1. Les capacités, une par une

« Voulu » : une règle écrite ou un choix de Hugo le porte. « Oubli » : rien ne le
justifie, l'amélioration n'a pas traversé. « À décider » : renvoi à la question.

#### 1.1 Le calcul et la validation

| Capacité                                                    | Pro | Particulier                        | Verdict                   |
| ----------------------------------------------------------- | --- | ---------------------------------- | ------------------------- |
| Total calculé au serveur, une passation par clé             | oui | oui                                | commun                    |
| Délai maximal du devis (15 s)                               | oui | non : attente sans fin             | **oubli**, L1             |
| Raison d'un devis en échec, « Recalculer »                  | oui | non : « Calcul du montant… » reste | **oubli**, L1             |
| Total changé : l'écart dit, « Valider au nouveau total »    | oui | non : le même refus en boucle      | **oubli**, L1             |
| Livraison fermée pendant la saisie : réglage relu           | oui | oui                                | commun, depuis L4         |
| « Trop tard » : bouton « Changer la date »                  | oui | oui                                | commun, depuis L4         |
| Motif de dépassement refusé au serveur : on ramène au champ | oui | oui                                | commun, depuis L4         |
| « Trop tard » nomme le produit qui ferme                    | oui | oui                                | commun, depuis L4         |
| Dérogation d'heure limite                                   | oui | non                                | voulu : tenue par société |

#### 1.2 Les articles

| Capacité                               | Pro                   | Particulier                    | Verdict                   |
| -------------------------------------- | --------------------- | ------------------------------ | ------------------------- |
| Rayon et prix du client                | HT, ses prix négociés | TTC public                     | voulu                     |
| Rayon illisible                        | prix d'étiquette, dit | la saisie ne s'ouvre pas       | voulu                     |
| Articles « Équipe seulement »          | oui                   | non                            | voulu : réservés aux pros |
| Options de ligne (tranchage)           | oui                   | non : la table ne les sert pas | **oubli**, L6             |
| Passer outre la limite d'un produit    | oui                   | oui, bâti deux fois            | commun à réunir, L4       |
| Commandes passées, habitudes           | oui                   | non                            | D4                        |
| Prise sur la vitrine, retrait immédiat | oui                   | non                            | D5                        |

#### 1.3 L'acheminement

| Capacité                                 | Pro                               | Particulier                                | Verdict                              |
| ---------------------------------------- | --------------------------------- | ------------------------------------------ | ------------------------------------ |
| Points et créneaux                       | ceux de sa clientèle, pro compris | publics seulement                          | voulu                                |
| Premier créneau proposé, « à confirmer » | oui                               | oui, sauf depuis un bon (Hugo, 2026-12-30) | commun                               |
| Carnet d'adresses                        | oui                               | non : adresse dictée                       | voulu : pas de carnet lu à la saisie |
| Complément d'adresse                     | non : l'écran ne le demande pas   | oui, depuis L2                             | **oubli** pro                        |
| Secteur et frais dits avant le devis     | oui                               | oui, depuis L2                             | commun                               |
| Heures de la zone, quand elle les génère | proposées, imposées               | non proposées ; l'heure reste libre        | voulu ; une aide en échéance, L2     |
| Échéance, créneau ou heure fixe au choix | non : le mode est à l'adresse     | oui                                        | voulu (Hugo, 2026-12-29)             |
| Livrer une commande à payer au retrait   | sans objet                        | non                                        | voulu                                |
| « Offrir la livraison » à la saisie      | non                               | oui                                        | D6                                   |

#### 1.4 Le règlement, le brouillon, l'écran

| Capacité                                                  | Pro                    | Particulier                                                                       | Verdict                               |
| --------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------- | ------------------------------------- |
| Règlement                                                 | au compte, ou par lien | caisse de la boutique, application tierce, ou facturée ailleurs (bon d'événement) | voulu                                 |
| CGV figées                                                | celles de sa clientèle | particuliers                                                                      | voulu                                 |
| Délai d'annulation figé                                   | non                    | oui                                                                               | voulu                                 |
| Engagement, référence, facture à part, commande planifiée | oui                    | non                                                                               | voulu : affaires de société           |
| Offerte                                                   | oui                    | oui, par ses propres routes                                                       | commun à l'écran, L4                  |
| Trace d'une offerte saisie au comptoir                    | « comptoir »           | « commercial »                                                                    | D7                                    |
| Bon de l'atelier d'un événement                           | non                    | oui                                                                               | voulu                                 |
| Brouillon partagé, un par client                          | oui                    | oui, bâti deux fois                                                               | commun à réunir, L5                   |
| Brouillon repris : par qui                                | non, quand seulement   | oui                                                                               | **oubli** pro, L5                     |
| Brouillon illisible                                       | toute la page tombe    | dit, la saisie continue                                                           | **oubli** pro, L5                     |
| Panier en tiroir, téléphone et tablette                   | oui                    | oui                                                                               | commun, depuis L4                     |
| « Client suivant »                                        | non                    | oui                                                                               | voulu : le pro s'ouvre par son compte |

### 2. L'existant

Pages, paniers et acheminement : 4 154 lignes côté pro, 1 301 côté particulier,
plus 792 lignes d'état et 114 lignes de champs de livraison propres au particulier.

```mermaid
flowchart TB
  subgraph F["Back-office"]
    PP["NouvelleCommandePage"] --> PC["PanierCommande"] --> AC["AcheminementCommande"]
    PP --> DS["DraftStore"]
    QP["ParticularOrderPage"] --> QC["ParticularCart"] --> DF["ParticularDeliveryFields"]
    QP --> OD["ParticularOfferDraft, SettlementDraft, signaux de la page"]
    PP & QP --> CO["Communs : SourceProduits, CartStore, order-estimate, item-limits"]
    MO["ModifierCommandePage, les deux clientèles"] --> AC
    MO --> DS
    RE["Transformer un reliquat pro"] --> AC
  end
  subgraph S["API, orders"]
    R1["/admin/orders"] --> P1["StaffOrderPlacement"]
    R2["/admin/counter/particular-orders"] --> P2["ShopTillParticularPlacement"]
    R3["/admin/offered-orders/particular"] --> P3["OfferedParticularPlacement"]
    P1 & P2 & P3 --> OR["OrderDrafting : prix, livraison, heure limite"]
  end
  PP --> R1
  QP --> R2
  QP --> R3
```

Trois faits orientent le plan :

- **« Modifier une commande » sert déjà les deux clientèles** avec
  `AcheminementCommande` et `DraftStore` : `companyId === null` y ouvre le choix
  échéance, créneau ou heure fixe (`timingChoice`). La réunion de l'acheminement
  est donc éprouvée ; seule la saisie ne l'a pas suivie.
- **La page pro n'a presque pas de tests à elle** : une seule spec la monte
  (`shelf-reading.spec.ts`), gabarit vidé, pour le stock de la vitrine. La
  passation, le total changé, la dérogation et le brouillon n'y sont pas éprouvés.
  D'où le lot L0.
- **`companyId` obligatoire est un mur, pas seulement une gêne** : c'est lui qui
  rend inexprimable une commande « au compte » sans société.

### 3. La cible

```mermaid
flowchart TB
  A1["/nouvelle-commande/:id"] --> K1["Page pro"]
  A2["/nouvelle-commande/particulier"] --> CH["Choix de LA personne, ou bon de l'atelier"] --> K2["Page particulier"]
  K1 & K2 --> PA["Pièces communes de la saisie"]
  PA --> B1["Articles"]
  PA --> B2["Acheminement"]
  PA --> B3["Panier et validation"]
  PA --> B4["Calcul du montant"]
  PA --> B5["Brouillon"]
  K1 --> G1["Règlement d'une société"]
  K2 --> G2["Règlement hors de chez nous"]
  G1 & G2 --> B3
  K1 --> R1["/admin/orders"]
  K2 --> R2["/admin/counter/particular-orders"]
  K2 --> R3["/admin/offered-orders/particular"]
```

- **Deux pages minces, les mêmes pièces.** Chaque page garde ce qui est à elle :
  choisir son client, le lire, composer SON corps, appeler SES routes. Tout le reste
  est monté, pas recopié :

  | Pièce                                                    | Ce qu'elle porte                                          |
  | -------------------------------------------------------- | --------------------------------------------------------- |
  | `order-entry-shell/`                                     | refus, articles, panier à droite ou barre du bas          |
  | `EstimateDesk`                                           | le montant, son délai, son échec, « Recalculer »          |
  | `OrderPlacing`                                           | l'envoi, une fois par geste, et la sortie de chaque refus |
  | `DraftKeeper`, `draft-notice/`                           | le brouillon du client, quand et par qui                  |
  | `AcheminementCommande`                                   | retrait et livraison                                      |
  | `panier-lines/`, `limit-override/`, `panier-validation/` | le panier                                                 |

- **Les règles sont les entrées de ces pièces** (créneaux publics seuls, carnet,
  créneau proposé…). Aucune ne demande « est-ce un particulier ? » : la page règle.
- **Le règlement** reste deux composants, projetés dans le panier.
- **HT ou TTC** suit le règlement (`orderTotalRows`), comme aujourd'hui, jamais le
  type de client : un pro qui paie par lien lit déjà un TTC. Aucun écran ne calcule.

#### Ce qui ne doit PAS être réuni

| Reste séparé                                            | Pourquoi                                                                                                         |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Les trois routes et leurs contrats                      | Un corps commun saurait dire « particulier, au compte » ou « société, à la caisse » ; aujourd'hui, inexprimable. |
| Les deux murs (`ensureOrderMember`, `ensureParticular`) | L'un exige un membre de la société, l'autre refuse tout membre d'une société.                                    |
| Les règlements (`StaffSettlement`, `SettlementVenue`)   | Comment nous encaissons ; où l'argent est pris hors de chez nous.                                                |
| Les noms des gestes dans le registre des intentions     | Une clé en vol pendant un déploiement ne serait plus reconnue : une commande en double.                          |
| Les deux tables de brouillons                           | Chacune a sa clé et sa suppression en cascade. Les fondre serait une migration pour rien de visible.             |
| Le choix de la personne et le choix du compte           | « Ne jamais mélanger deux particuliers » (Hugo, 2026-11-20).                                                     |
| Les pages « Modifier » et « Transformer un reliquat »   | Elles partagent des briques, pas un parcours. Elles **contraignent** L2 : leurs specs doivent rester vertes.     |

### 4. Les lots

**Règles communes.** Une brique neuve naît à côté ; le particulier l'adopte
d'abord, le pro ensuite, dans un commit à part. Une spec existante ne change que
si elle monte un composant remplacé, et ses cas sont repris un à un. À chaque
lot : specs ciblées, portes, typechecks, build AOT, essai des deux saisies au
navigateur. Aucune migration, aucun droit neuf.

**Le garde-fou de l'argent** : pour chaque saisie de référence, le corps envoyé au
devis puis à la passation, et la route appelée, sont **identiques avant et après**
le lot. L0 les écrit, tous les lots suivants les gardent.

**Retour arrière, sauf mention** : annuler le commit et redéployer le back-office.
Aucune donnée à défaire.

#### L0 — Le filet ✅

- **Change** : rien à l'écran. Des specs sur les deux pages : corps et route par
  saisie — pro au compte, par lien, offerte, comptoir, retrait immédiat, sur stock,
  organisme public, restaurant ; particulier à la caisse, prépayé, application
  tierce, offerte, livré, livraison offerte, bon de l'atelier. Puis total changé,
  dérogation, brouillon repris, double clic.
- **Côté API** : une e2e de parité devis et passation pour le particulier, sœur de
  `staff-estimate-parity` : à la caisse, livrée avec frais, livraison offerte. Et une
  trace complète de l'ordre des écritures, pro et particulier : celle de
  `particular-placements.spec` ne voit ni la journée tenue, ni les limites
  consignées, ni les faits. L7 en dépend.
- **Où** : `nouvelle-commande-page.spec.ts`, `particular-order-page.body.spec.ts`,
  `particular-estimate-parity.e2e-spec.ts`, `placement-write-order.spec.ts`.
- **Retour arrière** : sans objet.

#### L1 — Le calcul du montant, commun ✅

- **Change** : une classe `EstimateDesk` tient le devis courant, sa fraîcheur, le
  délai maximal, l'échec dit, « Recalculer » et l'écart de total. Le particulier
  l'adopte (**L1a**, la réparation que l'équipe verra), puis le pro (**L1b**).
- **À tenir** : l'écart détaillé d'un pro est en HT (`estimateChangesOf`). Pour un
  particulier, seule la phrase du total TTC s'affiche, comme sur « Modifier ».
- **Tests** : devis sans réponse ; devis refusé puis recalculé ; total changé, puis
  confirmé **sous la même clé** ; une réponse d'une saisie d'avant est ignorée.

#### L2 — L'acheminement, commun ✅

- **En deux temps** : **L2a** donne au composant ses entrées explicites, sans rien
  changer à l'écran des pros ; **L2b** le fait adopter par le particulier.
- **Change** : la saisie particulier prend `AcheminementCommande` et `DraftStore`.
  Elle gagne le secteur, les frais, le complément d'adresse et, en échéance, les
  heures de la zone en aide. `ParticularDeliveryFields` disparaît.
- **Huit pièges, chacun avec son test** :
  1. un point vide y vaut « le point par défaut » ; un bon dont le point est fermé
     doit rester **à choisir**, jamais remplacé par le seul ouvert ;
  2. le point du comptoir y ouvre aussi « Retrait immédiat » : proposer le point et
     proposer le raccourci deviennent deux entrées ;
  3. les créneaux « réservés aux pros » y sont listés : pas pour un particulier ;
  4. le premier créneau y est proposé d'office : non, tant que D3 n'est pas tranchée ;
  5. **à payer au retrait, la commande se retire**, même si « Livraison » avait été
     choisi avant. Le mode effectif se déduit du règlement, à la saisie comme à la
     reprise d'un brouillon ; sinon elle part en livraison et le serveur la refuse ;
  6. **deux heures aujourd'hui, une seule dans `DraftStore`** : celle du retrait et
     celle de la livraison. La reprise lit celle du mode effectif ; l'enregistrement
     remplit le champ de ce mode, pour qu'un ancien écran sache relire ;
  7. **l'heure tapée vit dans le composant** : reprendre ou jeter un brouillon pendant
     la saisie doit l'effacer. Sinon l'écran montre une heure et en envoie une autre ;
  8. des zones **non lues** ne sont pas « aucune tournée ne dessert » : l'écran le dit,
     et laisse le serveur juger.
- **Aussi** : « réglage de livraison illisible » garde sa phrase à lui, qui n'est pas
  « livraison fermée ». Une heure à moitié tapée, et son mode, ne sont plus gardés au
  brouillon.
- **Contrat** : `address.ligne2`, facultatif et vide par défaut, au brouillon du
  particulier. **L'API se déploie avant l'écran**, sinon le complément se perd sans
  rien dire. Une API d'avant ne le rend pas : l'écran le lit alors comme vide.
- **Où** : `acheminement-reglages.spec.ts` et les specs de la page particulier.
- **Tests** : les huit pièges ; un brouillon d'avant dans le nouvel écran, et
  l'inverse, ce qui rend le retour arrière sûr ; les specs d'`AcheminementCommande`, de
  « Modifier » et des reliquats, inchangées ; `counter-particular-order`,
  `counter-particular-prepaid`, `offered-particular-order`.

#### L3 — Le créneau proposé ✅

- **Change** : la règle « créneau proposé » s'allume pour le particulier, avec la
  mention « à confirmer avec le client ». Un lot à part, pour s'annuler seul.
- **À tenir** : un créneau seulement proposé ne se garde pas au brouillon, il se
  repropose à la reprise ; depuis un bon, l'heure est écrite et se choisit.
- **Tests** : proposé et marqué ; changer de point ou reprendre un bon le remet à
  choisir.

#### L4 — Le panier, commun ✅

- **Change** : `PanierCommande` se coupe en briques — lignes et montants, limite
  passée, ce qui retient, validation et confirmation —, puis le particulier les
  adopte avec le tiroir des petits écrans. Le règlement est projeté.
  Le refus « trop tard » nomme le produit des deux côtés.
- **À tenir** : les phrases de confirmation disent où va l'argent ; elles restent
  propres à chaque règlement, mot pour mot.
- **Tests** : les cas de `particular-cart.spec` et de `panier-commande.spec`,
  repris un à un ; une capture au téléphone, à la tablette et en large.
- **Bâti ainsi** : `panier-lines/`, `limit-override/` et `panier-validation/`, montés
  par les deux paniers ; `ParticularCart` ne fait plus que les assembler.
  La validation du particulier passe en tête, comme pour un pro.

#### L5 — La page, commune ✅

- **Change** : les pièces communes de la page. Le particulier d'abord
  (**L5a**), le pro ensuite (**L5b**), dans son propre commit : il se met en production
  à part. Le brouillon commun prend le meilleur des deux : une lecture en échec dite
  sans fermer la page, jamais un panier écrasé. Reste à dire l'auteur chez un pro :
  l'API ne rend que `savedByStaffId`.
- **Découpé** : l'acheminement sépare ses règles (`acheminement-commande/state/` : nature
  de la commande, point de retrait, retrait sur stock, adresse, heure de livraison) de
  ses champs ; la page du particulier sépare ses lectures (`particular-readings.ts`), sa
  saisie (`particular-entry-state.ts`), son brouillon (`particular-drafting.ts`) ;
  celle des pros, dans `pro/`, ses lectures, sa vente sur stock, son brouillon et ce qui
  suit la commande. `cart-drawer.ts` et `draft-notice/` servent aux deux, et
  `panier-commande/state/` tient les règles du panier d'un pro. Les deux pages de reliquat prennent
  `EstimateDesk` : un montant qui ne vient pas se dit et se recalcule.
- **À tenir** : les adresses, `?point=`, `?retour=`, `?brouillon=`,
  `?evenement=&bon=` et les gardes de routes ne changent pas. « Client suivant » et
  « Changer de personne » restent des gestes du particulier.
- **Tests** : tout L0 ; l'onglet « Brouillons » ouvre les deux saisies ; une réponse
  arrivée après un changement de client est jetée.

#### L6 — Les capacités qui manquaient

Trois ajouts indépendants, écrits une fois. **L'API se déploie avant l'écran** : une
API ancienne ignorerait une livraison offerte et la facturerait.

- **Options de ligne du particulier** : `optionGroups`, champ facultatif déjà au
  contrat, servi par `GET /admin/counter/particular-orders/shelf-prices` à la
  clientèle publique, puis posé au panier par `cart.offerOptions`. Le serveur sait déjà les juger à la passation.
- **Commandes passées et habitudes (D4)** : deux lectures neuves sous la surface du
  comptoir et `b2b_place_order:write`, murées par `ensureParticular`, un inconnu en 404. Elles ne rendent que les commandes **sans société** de la personne, **avec
  leurs lignes** : le détail d'une commande demande `b2b_orders:read`, que le
  comptoir n'a pas forcément.
- **Livraison offerte à la saisie d'un pro (D6)** : `offerDelivery` facultatif sur la
  passation et le devis de `/admin/orders`, **hors de la forme partagée**
  (`adminOrderEntryShape`), que le reliquat reprend et où le port est déjà imposé.
  Gardé par `ensureMayOffer`, inscrit dans le sujet de l'intention **seulement quand
  il est coché** (les clés en vol gardent leur sujet), refusé avec une commande
  offerte, et gardé au brouillon : sinon une reprise facturerait le port promis.
  Rien de neuf pour la facturation : une modification sait déjà offrir la livraison
  d'un pro. Une e2e suit une telle commande jusqu'à sa facture.
- **Retour arrière** : l'écran d'abord, l'API ensuite.

#### L7 — L'écriture, au serveur (D8 ✅, D7 à faire)

- **Change** : les trois passations écrivent la même suite — le cas d'usage, la
  journée tenue, la commande, les limites consignées, le fait, la clé scellée, puis
  l'événement. Cette suite est un seul service, `StaffOrderWriting`
  (`staff-order-writing.ts`). Chacune garde sa préparation,
  son mur, son règlement et sa route. La saisie pro y ajoute ce qu'elle a seule : la
  dérogation dépensée, la carte rattachée et rendue en cas d'échec, la commande
  planifiée soldée.
- **D7** : `entryOrigin` facultatif au contrat de l'offerte. L'écran l'envoie avec la
  règle du pro (`orderEntryOriginOf` : un point, et le droit du comptoir) ; absent,
  « commercial » comme aujourd'hui. La commande réglée en boutique reste « comptoir »
  dans tous les cas : la base l'exige.
- **Tests** : la trace d'écritures posée en L0 ;
  `admin-place-order`, `offered-particular-order`, `counter-particular-*`,
  `backorder-particular`, `backorder-conversion`, `staff-estimate-parity`, toutes
  inchangées ; un échec à chaque étape ne laisse ni commande, ni lien.
- **Retour arrière** : annuler le commit et redéployer l'API. Aucune donnée ne
  change de forme. Un déploiement à lui seul.

À la fin, [`une-seule-saisie.md`](une-seule-saisie.md) décrit l'état des deux
clientèles, les documents voisins sont corrigés, et ce plan disparaît.

### 5. Les risques

| Risque                                           | Ce qui le tient                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Un prix ou une route qui change sans bruit       | Les corps de L0 ; le serveur compose toujours, et refuse un total qui n'a pas été vu.                  |
| La prise de commande interrompue                 | Un lot par déploiement ; le particulier d'abord ; le pro bascule dans un commit à part.                |
| Une page unique qui devient un nid de conditions | Les règles sont des entrées des pièces ; un `kind === 'person'` dans la page se refuse à la relecture. |
| « Modifier » ou un reliquat cassés par ricochet  | Leurs specs restent vertes sans être touchées.                                                         |
| Une autre session travaille sur ces mêmes écrans | Un lot à la fois sur ces dossiers ; relire `git log` avant chaque lot.                                 |

### 6. Ce que la contradiction a changé

`vitruve`, 2026-12-30. Trois bloquants, tous dans L2, qui n'était pas livrable tel
quel : le mode de livraison resté sous « à payer au retrait » (piège 5), deux heures
fondues en une (piège 6), l'heure affichée différente de l'heure envoyée (piège 7).

Huit sérieux :

| Objection                                                   | Suite                         |
| ----------------------------------------------------------- | ----------------------------- |
| `offerDelivery` atteindrait le reliquat                     | L6, hors de la forme partagée |
| Le brouillon pro perdrait la livraison offerte              | L6, champ au brouillon        |
| Une livraison offerte est définitive, et le plan le taisait | D6                            |
| Les heures de la zone, classées « oubli » à tort            | § 1.3 corrigé                 |
| Commandes passées sans leurs lignes : erreur au clic        | L6, lignes servies            |
| La spec citée ne tenait pas l'ordre des écritures           | L0, trace complète            |
| Ce qui fait « le comptoir » n'était pas dit                 | L7, D7                        |
| Des zones non lues bloqueraient la livraison                | piège 8                       |

**Pas vérifié** : rien n'a été exécuté, les défauts décrits sont établis à la lecture
du code. Les lecteurs de l'origine d'une commande sont repérés (liste, fiche,
révision), à relire avant L7.
