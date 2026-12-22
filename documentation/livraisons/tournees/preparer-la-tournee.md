# Préparer la tournée — la carte du chantier

Ce document dit ce que « préparer la tournée » recouvre, où vit chaque morceau
et dans quel document d'état il est décrit. Les numéros de lot et les
repères de décision (`L9-C7`, `Q10`…) sont ceux que le code cite ; ils
renvoient ici.

## Partie 1 — l'explication simple

Le matin, avant que le véhicule parte, quatre gestes :

1. **Savoir ce qui part** : quelles commandes, à quelles adresses, pour quelle
   heure.
2. **Savoir comment livrer chaque adresse** : contact, consignes, procédure,
   signature.
3. **Mettre les arrêts dans un ordre**, véhicule par véhicule.
4. **Charger sans rien oublier**, dans l'ordre inverse des arrêts.

```mermaid
flowchart LR
  A["Arrêt du plan du fournil"] --> C["Composer : répartir puis ordonner"]
  F["Flotte, point de départ, réglages"] --> C
  C --> K["Coliser dans des bacs"]
  K --> L["Charger : plan de chargement"]
  L --> P["Partir : la garde passe au livreur"]
  P --> D["À la porte : remettre ou déposer"]
  S["Simulateur : arrêts inventés"] -.même calcul.-> C
```

La composition est automatique à l'arrêt du plan ; le bureau corrige à
l'écran des tournées, au glisser-déposer. Un **simulateur** rejoue le même
calcul sur des arrêts inventés, pour régler le calculateur sans toucher aux
vraies commandes.

## Partie 2 — technique

### Où vit chaque lot

| Lot                                  | Ce que c'est                                                                                    | Le document d'état                                                                                                                                                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1**                                | la feuille de route du jour, en lecture : arrêts, contacts, consignes, procédure, état du bac   | ci-dessous ; le PDF du jour : [`dossier-des-tournees.md`](dossier-des-tournees.md)                                                                                                                                                     |
| **2**, **2 bis**                     | la flotte (véhicules, espace utile, froid, énergie), le point de départ, les réglages du calcul | ci-dessous ; la géométrie : [`../chargement/geometrie-du-plancher.md`](../chargement/geometrie-du-plancher.md)                                                                                                                         |
| **3**, **7**, **7 bis**, **7 ter**   | composer : répartir puis ordonner, « Proposer », les créneaux, la marge                         | [`composition-automatique.md`](composition-automatique.md), [`algorithme-de-preparation-de-tournee.md`](algorithme-de-preparation-de-tournee.md)                                                                                       |
| **4**, **4 bis**                     | les bacs, le colisage typé, le scan au bac, le plan de chargement                               | [`../../colisage/colisage.md`](../../colisage/colisage.md), [`../../colisage/chargement-les-bacs.md`](../../colisage/chargement-les-bacs.md), [`../chargement/algorithme-de-chargement.md`](../chargement/algorithme-de-chargement.md) |
| **5**                                | la fenêtre obligatoire d'une livraison (créneau ou échéance)                                    | [`composition-automatique.md`](composition-automatique.md) (CA1b, CA3b), [`../fenetres-de-livraison.md`](../fenetres-de-livraison.md)                                                                                                  |
| **6**                                | la porte                                                                                        | [`../livreur/a-la-porte.md`](../livreur/a-la-porte.md), [`../livreur/app-coursier-ma-tournee.md`](../livreur/app-coursier-ma-tournee.md)                                                                                               |
| **8**, **8 bis**, **10**, **10 ter** | OSRM, les durées par la route, les tuiles, la carte                                             | [`../../ops/planificateur-de-tournees.md`](../../ops/planificateur-de-tournees.md)                                                                                                                                                     |
| **9**                                | le simulateur                                                                                   | ci-dessous                                                                                                                                                                                                                             |
| **10 bis**                           | l'écran des tournées (`/livraison/tournees`), au glisser-déposer `@angular/cdk`                 | `livraison/rounds-page/`, `rounds-board/`, `round-column/` du back-office                                                                                                                                                              |
| **11**                               | la position au geste, « Y aller »                                                               | [`../livreur/gps-y-aller-et-position.md`](../livreur/gps-y-aller-et-position.md)                                                                                                                                                       |
| **Q10**                              | le schéma Postgres de la livraison                                                              | [`../architecture/architecture-isolation-livraison.md`](../architecture/architecture-isolation-livraison.md) § 5 bis                                                                                                                   |
| **L4-C21**, droits                   | les droits de la livraison                                                                      | [`../droits/droits-par-geste.md`](../droits/droits-par-geste.md), [`../droits/tableau-droits-livraison.md`](../droits/tableau-droits-livraison.md)                                                                                     |

### Lot 1 — la feuille de route

`GET admin/delivery/run-sheet` (`handover/http/delivery-run-sheet.controller.ts`, sous `delivery_run_sheet`,
lu par le canal `handover/channels/commerce/delivery-run-sheet.reader.ts`) :
pour un jour, les livraisons triées par fenêtre, avec référence, enseigne,
adresse livrée, fenêtre, contact, signature, note et procédure de l'adresse,
état du bac, point GPS. **Aucun montant.** Elle partage avec la file du
comptoir le filtre « attendu ce jour » : une seule vérité sur ce qui part.

Une commande garde le lien vers l'adresse du carnet
(`orders.delivery_address_id`), écrit à la passation par l'agrégat pour les
trois portes, l'adresse **confirmée sous le mur** de la société, `null`
sinon. Une commande sans lien le dit (« adresse non reliée au carnet ») ; on
ne devine jamais l'adresse en comparant des textes. La procédure n'est servie
qu'à qui lit `delivery_procedures:read` (DG-D8).

### Lot 2 — la flotte, le départ, les réglages

Tables du schéma `delivery` (`prisma/schema/delivery.prisma`) :
`delivery_vehicle` (espace utile, caisse réfrigérée, énergie, passages de
roue), `delivery_departure` (le point de départ), `delivery_routing_settings`
(durée d'arrêt, marge, contenant par défaut, jeu entre bacs…). Routes
`vehicles.controller.ts`, `departure.controller.ts`,
`routing-settings.controller.ts`, écrans `livraison/vehicles-page/`,
`departure-page/`, `routing-settings-card/`. La lecture de la flotte et des
réglages est ouverte à qui lit les tournées (`delivery_rounds:read`, Hugo,
2026-09-29, Q10 « A ») ; l'écriture reste sous `delivery_settings:write`.

### Lot 9 — le simulateur

- **L9-C1 — une lecture.** `POST admin/delivery/simulator`
  (`delivery/http/delivery-simulator.controller.ts`, `delivery_rounds:read`)
  prend le scénario entier — arrêts, véhicules, réglages — et rend une
  proposition au format de « Proposer », sans identifiant de commande. Rien
  n'est écrit.
- **L9-C2 — un arrêt inventé** : un libellé, un point GPS collé, une fenêtre
  facultative, un temps sur place facultatif (1 à 120 min). Aucun géocodage
  par le réseau. Bornes : 1 à 60 arrêts, 1 à 10 véhicules.
- **L9-C3 — des véhicules par leur nom** : on simule « et avec quatre
  camionnettes ? » sans en créer ; l'écran part de la flotte active.
- **L9-C4 — les réglages du scénario** reprennent ceux du calcul, mêmes refus
  du domaine, préremplis, jamais écrits.
- **L9-C5 — même calcul, même matrice** : `proposeRounds` en tournées neuves
  sur la `DistanceMatrix` injectée, donc par la route (OSRM).
- **L9-C6 — l'écran** : l'onglet « Simulateur » de l'espace Livraison
  (`livraison/simulator-page/`), le résultat au format de « Proposer ».
- **L9-C7 — les scénarios enregistrés** (Hugo, 2026-09-29) : nommer,
  enregistrer, rouvrir, dupliquer (« X (copie) »), archiver — jamais de
  suppression. Table `delivery.delivery_simulation_scenario`
  (`20260929210000_les_scenarios_du_simulateur`), nom unique parmi les
  non-archivés, sans journée (exception écrite dans
  `test/day-change-triggers.e2e-spec.ts`). Agrégat `SimulationScenario` ; le
  `jsonb` repasse par `deliverySimulationPayloadSchema` à chaque relecture, et
  un scénario devenu invalide se rouvre en 409 qui le nomme. Routes
  `admin/delivery/simulator/scenarios` (lecture `delivery_rounds:read`,
  écriture `delivery_rounds:write`), quatre faits
  `delivery_simulation_scenario.*`.
- **L9-C8 — partir d'une vraie journée** (Hugo, 2026-09-29) :
  `GET admin/delivery/simulator/from-day?day=` copie les livraisons non
  annulées qui ont un point en arrêts inventés (`j1`, `j2`…), avec leur nom,
  leur créneau et leur temps sur place, et la flotte active ce jour-là. Aucun
  lien vers les commandes : rien ne peut écrire dans la vraie composition. Les
  livraisons sans point sont listées à part.
- Contrat : `packages/contracts/backoffice/src/delivery-simulator.ts`. Tests :
  `test/delivery-simulator.e2e-spec.ts`,
  `test/delivery-simulation-scenarios.e2e-spec.ts`.

## Reste à faire

- **Le suivi des camionnettes en direct** : la position n'est relevée qu'au
  geste, jamais en continu. Le suivre en direct demande d'abord le cadre CNIL
  de la géolocalisation des salariés (information préalable, suivi limité à
  la tournée, de « Partir » au retour, conservation courte), écrit et annoncé
  avant la première position enregistrée.
- **Les étiquettes physiques des bacs** : rien pour l'instant (Hugo,
  2026-09-29).
- Le prix de la marge et le glisser-déposer tactile :
  [`todo-calculateur.md`](todo-calculateur.md).
