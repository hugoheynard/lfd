# La commande — du rayon à la remise

**Ouvert le 2026-09-07.** L'entrée du dossier. Les documents qui suivent décrivent la vie
d'une commande ; celui-ci dit **de quoi elle est faite** et **par quelle porte
entrer**. Il ne remplace aucun d'eux.

> **Pourquoi un dossier `order/` et pas `b2b/`.** La commande traversait `b2b/`
> mêlée à l'identité, au SEPA, au catalogue et aux tournées, plus un lot dans
> `todos/`. Rangée ainsi, elle se lisait en sept morceaux dont aucun ne disait
> le tout — exactement ce qui rendait le sujet illisible. Le prix a fait la même
> sortie une semaine plus tôt ([`../pricing/`](../pricing/README.md)).
>
> **Depuis le 2026-09-17, les plans et les TODO de la commande vivent ici
> aussi** (Hugo) : `flux-de-commande`, `plan-commande-sans-compte`,
> `plan-heure-limite-par-clientele` et `plan-creneaux-de-retrait` venaient de
> `b2b/`, les deux `todo-*` de `todos/` — même règle que `comptabilite/`.
>
> **Depuis le 2026-10-21, les limites de commande ont leur dossier**,
> [`../limites-de-commande/`](../limites-de-commande/README.md) (Hugo) : l'heure
> limite, son démontage et la limite par clientèle en sont partis.

> **Depuis le 2026-10-24, le dossier est rangé en sous-dossiers** (Hugo) :
> un sujet par dossier, l'entrée et les vues transverses restent ici.

| Sous-dossier                      | Ce qu'on y trouve                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`passation/`](passation)         | passer une commande : sans compte, sans société, par l'équipe, deux fois, son numéro, l'ouverture, les réglages, les créneaux                                                                                                                                                                                                                                                                     |
| [`boutique/`](boutique)           | la boutique où l'on commande : rayon, cartes, fiche, récapitulatif                                                                                                                                                                                                                                                                                                                                |
| [`la-commande/`](la-commande)     | ce qu'est une commande : ce qu'elle porte, ses états, son QR, sa date de réception, son adresse                                                                                                                                                                                                                                                                                                   |
| [`modification/`](modification)   | ce qui bouge après la passation : modifier une commande, la carte (plans M2, S2)                                                                                                                                                                                                                                                                                                                  |
| [`reliquat/`](reliquat)           | ce qui ne part pas complet : le départ incomplet, le reliquat de commande, et leur reste à faire                                                                                                                                                                                                                                                                                                  |
| [`annulation/`](annulation)       | annuler, par le client ou le staff, et ses verrous                                                                                                                                                                                                                                                                                                                                                |
| [`reglement/`](reglement)         | qui paie, quand : compte de production, abandon, carte réglée, commandes épargnées, régler une sélection                                                                                                                                                                                                                                                                                          |
| [`bon-et-pieces/`](bon-et-pieces) | les papiers : bon de commande, TTC, pièces en R2, conservation, export, agrégation, TVA du port                                                                                                                                                                                                                                                                                                   |
| [`back-office/`](back-office)     | les écrans staff des commandes : la page Commandes (état), les couleurs et le tri par départ (état partiel) ; plan : les rattrapages dans Commandes ([`plan-rattrapages-dans-commandes.md`](back-office/plan-rattrapages-dans-commandes.md)), constater plusieurs commandes d'un coup ([`plan-constater-en-lot.md`](back-office/plan-constater-en-lot.md)), les rattrapages dans Commandes (plan) |

À la racine : ce README, les parcours ([`flux-de-commande.md`](flux-de-commande.md)),
l'audit ([`audit-flux-de-commande.md`](audit-flux-de-commande.md)), le carnet
d'observations ([`observations-flux-de-commande.md`](observations-flux-de-commande.md))
et le jeu de données par étapes ([`architecture-jeu-de-donnees-par-etapes.md`](architecture-jeu-de-donnees-par-etapes.md)), et le bon de livraison ([`bon-de-livraison.md`](bon-de-livraison.md)) avec le plan-cadre qui le porte.

---

## 1. La chaîne, en un schéma

```mermaid
flowchart TD
  subgraph Avant["Avant la commande"]
    Rayon["Rayon<br/>GET /shop/catalogue"] --> Panier["Panier en base<br/>PUT /shop/cart"]
    Panier --> Devis["Devis serveur<br/>POST /shop/quote"]
  end

  Devis --> Portes{"Deux portes"}
  Portes -->|le client| Client["POST /orders"]
  Portes -->|l'équipe| Staff["POST /admin/orders"]

  subgraph Passation["La passation"]
    Client --> Compose["OrderDrafting<br/>prix ré-résolus, acheminement"]
    Staff --> Compose
    Compose --> Limite{"Heure limite<br/>dépassée ?"}
    Limite -->|dérogation| Surtaxe["Surtaxe de retard"]
    Limite -->|non| Agregat
    Surtaxe --> Agregat["Agrégat Order<br/>sous-total · TVA · TTC"]
    Agregat --> Reglement{"Règlement"}
    Reglement -->|carte| Intent["Intention Stripe"]
    Reglement -->|au compte| Differe["not_required"]
  end

  Intent --> Ecrite[("Commande écrite<br/>statut placed")]
  Differe --> Ecrite

  subgraph Apres["Après"]
    Ecrite --> Prod["Plan de production<br/>GET /admin/production/batch"]
    Ecrite --> QR["Jeton de retrait<br/>(retrait et livraison)"]
    QR --> Scan["Scan au comptoir<br/>POST /admin/production/handover/:token"]
    Scan --> Fulfilled[("fulfilled")]
  end
```

**Une phrase par étape, et c'est tout ce qu'il faut retenir :**

| Étape            | Ce qu'elle décide                                                               | Où c'est écrit                                                                                         |
| ---------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Deux portes**  | le client pour lui-même, ou l'équipe pour lui — jamais deux natures de commande | [`commande-passee-par-l-equipe.md`](passation/commande-passee-par-l-equipe.md)                         |
| **Le mur**       | sans société la commande n'est qu'à son auteur ; avec, il faut en être membre   | [`architecture-flux-commande-zero-friction.md`](passation/architecture-flux-commande-zero-friction.md) |
| **L'heure**      | jusqu'à quand on prend commande, la grâce, la dérogation et la surtaxe          | [`../limites-de-commande/README.md`](../limites-de-commande/README.md)                                 |
| **Le clos**      | une commande se corrige par **révision**, sous le même numéro (pas d'avenants)  | [`modifier-une-commande.md`](modification/modifier-une-commande.md)                                    |
| **L'avancement** | les états, les transitions, et qui a le droit de les écrire                     | [`architecture-cycle-de-vie-commande.md`](la-commande/architecture-cycle-de-vie-commande.md)           |

---

## 2. Le vocabulaire, en sept lignes

| Mot                 | Ce qu'il désigne ici                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Zéro friction**   | commander sans société. `companyId = null` : le mur est l'auteur, le règlement est la carte.                                                    |
| **Provenance**      | `placedByStaffId` + `fromSubscriptionId`. Un **attribut**, jamais un `kind` : self-service, back-office ou récurrent.                           |
| **Acheminement**    | coursier (zone + adresse figée) **ou** retrait (point figé). Jamais les deux, jamais ni l'un ni l'autre.                                        |
| **Convenu**         | la tranche, le contact, la signature — figés **avec leur provenance** (défaut du réglage, ou choix).                                            |
| **Dérogation**      | l'autorisation, à usage unique, de passer après l'heure limite. Se **consomme** après persistance.                                              |
| **Surtaxe**         | ce que le retard coûte. Terme de panier, jamais un prix d'article. Ne s'applique qu'avec une dérogation.                                        |
| **Jeton de remise** | un secret aléatoire, pas le numéro de commande. Émis pour **les deux** acheminements depuis le 2026-09-07 — le coursier scanne aussi.           |
| **Colisage**        | le scan qui déclare une commande **prête**. Se lit par le NUMÉRO, pas par un secret : c'est un fait interne, sans seconde partie à représenter. |

---

## 3. Par quelle porte entrer

**Je veux COMPRENDRE.**

| La question                                                                                    | Le document                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Le parcours entier, de la prise à la facture, en schémas ?                                     | [`parcours-complet.md`](parcours-complet.md) (état, relu contre le code le 2026-10-25 : en service, bâti sur `dev`, prévu)                                                                                                                     |
| Qu'est-ce qu'un bon de livraison, un départ incomplet, un montant facturable ?                 | [`bon-de-livraison.md`](bon-de-livraison.md) (état, 2026-10-25 : E1–E6d bâtis, E1/E2/E4a en production)                                                                                                                                        |
| Comment on commande sans avoir d'entreprise ?                                                  | [`architecture-flux-commande-zero-friction.md`](passation/architecture-flux-commande-zero-friction.md)                                                                                                                                         |
| La liste de la commande de l'équipe au prix du client (P1) ?                                   | [`plan-liste-au-prix-du-client.md`](passation/plan-liste-au-prix-du-client.md)                                                                                                                                                                 |
| Le chemin du prix sur le panier de la commande de l'équipe (mis de côté) ?                     | [`plan-chemin-du-prix-dans-la-saisie.md`](passation/plan-chemin-du-prix-dans-la-saisie.md)                                                                                                                                                     |
| Comment un commercial commande **pour** un client ?                                            | [`commande-passee-par-l-equipe.md`](passation/commande-passee-par-l-equipe.md)                                                                                                                                                                 |
| Comment le commercial met de côté, sur la vitrine, ce qu'un client vient retirer aujourd'hui ? | [`plan-retrait-du-jour-sur-stock.md`](passation/plan-retrait-du-jour-sur-stock.md) (2026-11-29)                                                                                                                                                |
| Qui peut commander, sous quelle forme, et où ça se règle ?                                     | [`qui-commande.md`](passation/qui-commande.md) (2026-11-29)                                                                                                                                                                                    |
| Jusqu'à quand on prend commande, et que coûte le retard ?                                      | [`../limites-de-commande/README.md`](../limites-de-commande/README.md)                                                                                                                                                                         |
| Où le staff voit toutes les commandes, filtrées, et le détail d'une commande ?                 | [`page-commandes.md`](back-office/page-commandes.md) (état, 2026-10-24)                                                                                                                                                                        |
| D'où vient la couleur d'une commande, et dans quel ordre le colisage la range ?                | [`tri-depart-et-couleurs.md`](back-office/tri-depart-et-couleurs.md) (état partiel, 2026-10-24)                                                                                                                                                |
| Comment l'équipe annule une commande, et ce que devient l'argent ?                             | [`annulation-par-le-staff.md`](annulation/annulation-par-le-staff.md)                                                                                                                                                                          |
| Ce qui reste à faire sur l'annulation                                                          | [`todo-annulation.md`](annulation/todo-annulation.md)                                                                                                                                                                                          |
| Comment un client annule lui-même sa commande ?                                                | [`annulation-par-le-client.md`](annulation/annulation-par-le-client.md)                                                                                                                                                                        |
| Un particulier peut-il annuler après l'arrêt du plan de production ?                           | [`plan-annulation-apres-production.md`](annulation/plan-annulation-apres-production.md) (plan C7, doc-first)                                                                                                                                   |
| Quels verrous l'annulation prend, et contre quoi ?                                             | [`verrous-de-l-annulation.md`](annulation/verrous-de-l-annulation.md)                                                                                                                                                                          |
| Pourquoi un numéro de commande court, et comment il se fabrique ?                              | [`plan-numero-de-commande-court.md`](passation/plan-numero-de-commande-court.md) (2026-10-23)                                                                                                                                                  |
| Comment commande, bon de livraison et facture se séparent ?                                    | [`bon-de-livraison.md`](bon-de-livraison.md) (état) ; ce qui reste : [`plan-commande-bon-de-livraison-facture.md`](plan-commande-bon-de-livraison-facture.md) (partiellement bâti) et [`reliquat/todo-reliquat.md`](reliquat/todo-reliquat.md) |
| Que fait-on d'une commande qui ne peut pas partir complète ?                                   | [`reliquat.md`](reliquat/reliquat.md) et [`bon-de-livraison.md`](bon-de-livraison.md)                                                                                                                                                          |
| Quel jour une commande a-t-elle été reçue, et pourquoi une remise a toujours ce jour ?         | [`date-de-reception.md`](la-commande/date-de-reception.md) (état, 2026-10-24)                                                                                                                                                                  |
| Que se passe-t-il quand un client veut changer sa commande ?                                   | [`modifier-une-commande.md`](modification/modifier-une-commande.md) (doc d'état, 2026-11-10)                                                                                                                                                   |
| Que porte une commande, et d'où vient chaque information ?                                     | [`architecture-ce-que-porte-la-commande.md`](la-commande/architecture-ce-que-porte-la-commande.md)                                                                                                                                             |
| Quels états une commande traverse, et qui les écrit ?                                          | [`architecture-cycle-de-vie-commande.md`](la-commande/architecture-cycle-de-vie-commande.md)                                                                                                                                                   |
| Comment la commande alimente le plan de production ?                                           | [`architecture-flux-commande-prod.md`](la-commande/architecture-flux-commande-prod.md) — **topologie obsolète**                                                                                                                                |
| Quels parcours existent, par profil de client ?                                                | [`flux-de-commande.md`](flux-de-commande.md)                                                                                                                                                                                                   |
| Comment un visiteur commande sans compte ?                                                     | [`architecture-commande-sans-compte.md`](passation/architecture-commande-sans-compte.md)                                                                                                                                                       |
| Comment le comptoir commande-t-il pour un pro sans la fiche client ?                           | [`../comptoir/architecture-commande-au-comptoir.md`](../comptoir/architecture-commande-au-comptoir.md)                                                                                                                                         |
| Où voir, pour un jour, où en est chaque commande et lesquelles sont en retard ?                | [`../supervision/architecture-supervision-du-jour.md`](../supervision/architecture-supervision-du-jour.md)                                                                                                                                     |
| Quelle journée un client public peut demander ?                                                | [`../limites-de-commande/plan-heure-limite-par-clientele.md`](../limites-de-commande/plan-heure-limite-par-clientele.md) — doc-first                                                                                                           |
| Quel créneau de retrait un visiteur peut choisir ?                                             | [`plan-creneaux-de-retrait.md`](passation/plan-creneaux-de-retrait.md)                                                                                                                                                                         |
| Où en est notre commande face à Salesforce (OMS, B2C, B2B) ?                                   | [`comparaison-salesforce.md`](comparaison-salesforce.md) (étude, 2026-10-31)                                                                                                                                                                   |
| Quels écrans le client traverse, et avec quels mots ?                                          | [`flux-de-commande.md`](flux-de-commande.md)                                                                                                                                                                                                   |
| De quoi est faite la pièce qu'on imprime, envoie, affiche ?                                    | [`architecture-bon-de-commande.md`](bon-et-pieces/architecture-bon-de-commande.md)                                                                                                                                                             |
| Où sont rangés les papiers d'un client, et sous quelle clé ?                                   | [`architecture-pieces-en-r2.md`](bon-et-pieces/architecture-pieces-en-r2.md)                                                                                                                                                                   |

**Je veux IMPLÉMENTER.**

| Ce que je m'apprête à faire                      | Le document                                                                                                                  |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Ajouter une remise, un frais, une taxe au panier | [`../pricing/boutique-et-panier/ajouter-un-terme-au-panier.md`](../pricing/boutique-et-panier/ajouter-un-terme-au-panier.md) |
| Toucher au calcul d'un prix de ligne             | [`../pricing/README.md`](../pricing/README.md)                                                                               |
| Retirer `OrderCutoff`                            | [`../limites-de-commande/demontage-order-cutoff.md`](../limites-de-commande/demontage-order-cutoff.md)                       |
| Rendre le bon de commande dans un format de plus | [`architecture-bon-de-commande.md`](bon-et-pieces/architecture-bon-de-commande.md)                                           |
| Écrire le gabarit du courriel de confirmation    | [`architecture-bon-de-commande.md`](bon-et-pieces/architecture-bon-de-commande.md) §4                                        |
| Émettre un document comptable                    | [`../b2b/architecture-facturation.md`](../b2b/architecture-facturation.md) — doc-first                                       |

**Je veux savoir CE QUI CLOCHE.**

|                                                        |                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L'état du flux, de bout en bout                        | [`audit-flux-de-commande.md`](audit-flux-de-commande.md) — **nettoyé contre le code le 2026-09-18** : sept défauts fermés, sept ouverts dont deux nouveaux (T13, T14). Le §2 est l'état du jour.                                                    |
| Le calcul du prix et du panier                         | [`../pricing/ce-qui-reste-a-faire.md`](../pricing/ce-qui-reste-a-faire.md)                                                                                                                                                                          |
| Ce qui reste ouvert dans l'annulation                  | « Reste ouvert » de [`annulation-par-le-staff.md`](annulation/annulation-par-le-staff.md) et de [`annulation-par-le-client.md`](annulation/annulation-par-le-client.md) — le filtre « remboursement à faire », et les choix métier bâtis sur défaut |
| Combien de temps on garde les bons en R2               | [`todo-conservation-des-bons-en-r2.md`](bon-et-pieces/todo-conservation-des-bons-en-r2.md)                                                                                                                                                          |
| L'export des commandes pour le comptable               | [`todo-export-des-commandes-pour-le-comptable.md`](bon-et-pieces/todo-export-des-commandes-pour-le-comptable.md)                                                                                                                                    |
| Le relevé de cycle, avant la facture                   | [`plan-agregation-des-commandes.md`](bon-et-pieces/plan-agregation-des-commandes.md)                                                                                                                                                                |
| Le récapitulatif de commandes sélectionnées (boutique) | [`plan-recapitulatif-des-commandes.md`](boutique/plan-recapitulatif-des-commandes.md)                                                                                                                                                               |
| Ce que la plateforme laisse sans réponse               | [`../b2b/audit-flux-plateforme-admin.md`](../b2b/audit-flux-plateforme-admin.md)                                                                                                                                                                    |

---

## 4. Les quatre règles qui ne se négocient pas

1. **Le front n'envoie jamais un montant.** Il envoie des **identités** — un
   SKU, un point de retrait, un code postal, une date — et le serveur résout.
   Un prix qui monte depuis le navigateur est un prix qu'on ne peut pas opposer.
2. **Une commande passée est un fait clos.** Prix, TVA, nom, allergènes,
   acheminement convenu : tout est figé avec sa provenance. Ce qui bouge après
   est un **avenant**, jamais une correction en place.
3. **Une seule façon de composer un panier.** `OrderDrafting` sert les deux
   portes. Une seconde implémentation finirait par appliquer une autre remise —
   sur le chemin qu'on teste le moins.
4. **Ce qui n'est pas su s'écrit `NULL`, pas `0` ni `[]`.** Une version de
   catalogue absente, une trace de prix absente, des allergènes absents : `NULL`
   avoue une ignorance, un défaut fabrique une affirmation.

---

## 5. Ce que ce dossier ne couvre pas

- **Le prix** — étages, plancher, TVA, ventilation :
  [`../pricing/README.md`](../pricing/README.md).
- **La facturation** — l'émission des documents comptables :
  [`../b2b/architecture-facturation.md`](../b2b/architecture-facturation.md).
- **Le paiement** — Stripe, mandats SEPA, termes négociés : `../b2b/`.
  ⚠️ Le **règlement d'une commande** (qui paie, quand, et quelles commandes
  entrent au compte de production) est décrit ici :
  [`architecture-reglement-et-compte-de-production.md`](reglement/architecture-reglement-et-compte-de-production.md).
- **La livraison** — le bloc `delivery` et ses écrans :
  [`livraisons/README.md`](../livraisons/README.md).
