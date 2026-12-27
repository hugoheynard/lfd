# L'arrêt du plan de production

Ce que l'arrêt fait aux commandes (jour plus proposé, client refusé, équipe
refusée elle aussi une fois l'heure limite passée), avec les autres limites de commande :
[`../limites-de-commande/README.md`](../limites-de-commande/README.md). Le
contexte qui le porte : [`architecture-contexte-production.md`](architecture-contexte-production.md).

## En bref

**Arrêter le plan d'une journée, c'est figer ce que le fournil va produire.**
Tant qu'un plan n'est pas arrêté, rien ne part en fournée : pas de compte à
produire, pas de liste à coliser, pas de tournée composée, pas de dossier du
jour.

- L'heure d'arrêt du plan du jour J est la plus tardive de deux heures : la fin
  du rattrapage de l'heure limite générale pour J (« la veille, 23 h » et son
  rattrapage) et l'**heure du réassort** (« la veille, 20:00 » par défaut). Les
  deux se règlent dans Réglages › Commandes › Heure limite.
- **Automatique** (sans réglage) : le plan s'arrête tout seul à cette heure.
  **Manuel** : une personne l'arrête à partir de cette heure, et l'arrêt de
  secours le fait à sa place si elle oublie. Le choix est dans Production ›
  Arrêt du plan.
- Un arrêt à la main **avant** cette heure est refusé dans les deux modes.
- Une journée arrêtée par erreur se **rouvre** depuis le Prod manager, tant
  que rien n'a commencé en aval.
- Une commande arrivée après l'arrêt n'est pas perdue : « Reprendre le
  tirage » (le retirage, sur la fiche d'atelier) l'ajoute.

|                              | Automatique                                    | Manuel                                                          |
| ---------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| À l'heure d'arrêt            | le plan s'arrête seul                          | la cloche sonne : « le plan attend d'être arrêté »              |
| Client, après l'heure limite | refusé                                         | refusé                                                          |
| Équipe, après l'heure limite | refusée, sauf dérogation pendant le rattrapage | reçue dans le plan, sans surtaxe, jusqu'à l'arrêt ou au secours |
| Liste à coliser, tournées    | à l'heure d'arrêt                              | à l'arrêt                                                       |
| Personne n'a arrêté          | sans objet                                     | l'arrêt de secours, puis une cloche                             |

```mermaid
sequenceDiagram
    participant É as Écran ou tour automatique
    participant F as Fournil (production)
    participant C as Commerce
    participant L as Livraison
    participant K as Colisage
    É->>F: arrêter le plan du jour J
    F->>C: annuler les paiements restés en suspens pour J
    F->>F: verrou de la journée J, relecture
    F->>C: les commandes et les réassorts de J (sous le verrou)
    alt déjà arrêtée
        F-->>É: « déjà arrêté » (le fait est réannoncé)
    else ouverte, avec commandes ou réassorts
        F->>F: fige le plan et le compte à produire
        F-->>C: production.day_closed (commandes inscrites au plan)
        F-->>L: production.day_closed (tournées composées)
        F-->>K: la liste à coliser
    else ouverte, vide
        F-->>É: refus « rien à arrêter »
    end
```

---

## Partie technique

### L'heure de l'arrêt

`PlanStopRules` (`apps/lfd-api/src/production/plan/application/services/plan-stop-rules.ts`)
est le seul lecteur de la règle : le tour, le refus d'un arrêt anticipé, le
prévisionnel, la page Production › Arrêt du plan et la saisie de l'équipe en
manuel. Il lit l'heure limite générale
(`channels/commerce/order-cutoff-rules.reader.ts`) et l'heure du réassort
(`ResupplyCutoffTimeReader`). L'instant d'arrêt : `planClosesAt`
(`day/domain/services/latest-order-cutoff.ts`) ; le refus anticipé :
`domain/services/early-close.ts`. Quand l'heure du réassort est la plus
tardive, tout ce qui suit l'arrêt se décale d'autant.

Un arrêt à la main avant l'heure est refusé en 409,
`production.day.before_order_cutoff`, **avant** le balayage des paiements :
« Le plan du mardi 8 septembre s'arrête tout seul à l'heure limite générale,
rattrapage compris : le lundi 7 septembre à 23:00. … Pour figer le plan plus
tôt, avancez l'heure limite dans Réglages › Commandes › Heure limite. » Une
journée déjà arrêtée se réannonce sans ce contrôle — à condition de l'être
encore sous le verrou : rouverte entre-temps, elle le repasse. En manuel, il dit « peut être
arrêté à partir de ». Sans heure limite posée, rien n'arrête le plan tout seul et
l'arrêt à la main reste ouvert.

### Une seule heure (décidé par Hugo le 2026-10-21)

L'heure limite générale déclenche l'arrêt, dans les deux modes : le mode dit
seulement **qui** arrête.

- **L'heure d'arrêt est la fin du rattrapage**, pas l'heure limite nue : une
  commande passée dans le rattrapage avec dérogation n'arrive jamais sur un plan
  figé. L'heure du réassort peut seulement la repousser.
- **Un arrêt anticipé est refusé**, jamais accepté avec un avertissement :
  pour figer plus tôt, on avance l'heure limite, et le refus le dit.
- **L'heure limite n'a pas d'interrupteur** : une heure limite qu'on coupe ne
  déclencherait plus l'arrêt du plan
  ([`../limites-de-commande/reglages-generaux.md`](../limites-de-commande/reglages-generaux.md) § 2).
- **Le jour même garde son réglage, sur sa page** (Réglages › Commandes › Jour
  même, `order_cutoff_settings.same_day_allowed`, droit `lfc_order_settings`) :
  il se repensera avec la commande du jour sur stock.
- **L'écran de l'heure limite dit la conséquence** : « Heure limite générale —
  arrêt du plan de production pour le lendemain » ; passé cette heure, la
  boutique ne prend plus de commande pour le lendemain et le plan se fige.
- `production_settings.close_mode`, `close_at`, `alert_at` restent en base, ni lus
  ni écrits : `close_mode` peut porter un vieux « manual », qu'il ne faut pas
  relire.

### Automatique ou manuel (décidé par Hugo le 2026-12-27)

`PlanArrestSetting` (`plan/domain/entities/plan-arrest-setting.ts`), une ligne au
plus dans `production.production_plan_arrest_setting`. **Sans ligne :
automatique.** `PUT admin/production/settings/plan-arrest`, sous
`production_settings` ; arrêter le plan reste sous `production_count_stop`.

- **Le secours est obligatoire en manuel, sans valeur proposée** : un jour (« la
  veille » ou « le jour même ») et une heure. Le type, l'agrégat et une contrainte
  en base le tiennent. Repasser en automatique l'oublie.
- **Pas de manuel sans heure limite générale** (409,
  `production.plan_arrest.no_general_cutoff`) : ni cloche ni secours.
- **L'heure du secours** (`planFallbackAt`, son seul calcul) est la plus tardive
  de l'heure posée et de l'heure d'arrêt : repousser l'heure limite le repousse,
  jamais d'un jour. Une heure sautée au passage à l'heure d'été se lit une heure
  plus tard.
- **Le manuel posé après l'heure du secours** ne le fait pas sonner pour la
  journée en cours (`isArmedFor`) : une cloche demande d'arrêter à la main.
- **De retour en automatique après l'heure**, le tour suivant arrête le plan du
  lendemain. Après minuit, celui du jour reste à arrêter à la main.

**La saisie de l'équipe.** En manuel, elle entre au plan jusqu'à l'arrêt ou au
secours, sans dérogation dépensée ni surtaxe, rattrapage compris, et même si le
« jour même » lui est fermé. Le fournil répond par
`channels/commerce/plan-awaiting-arrest.reader.ts` (`acceptsStaffEntry`) ; le
commerce ne demande que si l'heure limite ou le « jour même » retient la saisie
(`orders/application/services/pending-arrest-deadline.ts`). La limite propre d'un
article reste opposée. Jamais un client, ni l'échéance d'un panier récurrent.
L'estimation porte alors `awaitingPlanArrest`, et l'écran prévient qu'un lien de
paiement non réglé est annulé à l'arrêt.

**Le réassort garde son heure** dans les deux modes : passé celle-ci, il est
refusé même si le plan est encore ouvert.

### Le handler, étape par étape

`application/commands/close-production-day.handler.ts` ; avant le verrou
`application/services/plan-arrest-admission.ts`, sous le verrou
`plan-intake-reading.ts`, écriture et faits `plan-arrest-recording.ts`.

1. **Pas avant l'heure** — contrôlé avant le balayage si l'en-tête lu hors
   verrou dit « ouverte », puis repris sous le verrou si la journée y est
   relue ouverte (e2e `production-day-close-race`).
2. **Balayer d'abord** — le fournil demande au commerce de trancher les
   règlements restés en l'air pour J (`PendingSettlementSweeper`,
   [`../commandes/reglement/architecture-abandon-du-reglement.md`](../commandes/reglement/architecture-abandon-du-reglement.md)),
   à chaque appel, réannonce comprise. Le refus « journée vide » vient après.
3. **Une seule décision, sous le verrou** — verrou consultatif sur la clé de
   la journée, puis rechargement (`day/infrastructure/prisma-production-day.lock.ts`).
   Deux arrêts simultanés ne ferment qu'une fois ; le second réannonce. Sous
   le même verrou sont lus les commandes (`DayOrdersReader`), les réassorts
   « pour demain » envoyés et non annulés (`DayResuppliesReader`, implémenté
   par `lafoliecoffee/resupply/infrastructure/production-day-resupplies.ts`) et
   les retraits de l'annulation staff. La passation, la révision et l'envoi
   d'un réassort prennent ce verrou par leur guichet (`PlanAdmissionDesk`,
   `ResupplyPlanGate`) : admis avant l'arrêt, figé ; arrivé après, refusé
   « plan arrêté » (ou reçu « hors plan » si l'équipe l'avait composé avant
   l'arrêt ; composé après l'heure limite, il est refusé).
4. **Figer** — commandes (`production_order`, avec la copie de l'en-tête du
   bon), réassorts (`production_resupply`), et le compte à produire = commandes
   - réassorts. `packing_owner = packing`.
5. **Écrire ensemble** — `production_day.closed` au journal et
   `production.day_closed` dans la boîte d'envoi, dans l'unité de travail qui
   tient le verrou ; puis un `production.packing_list_drawn` par commande et un
   `production.resupply_list_drawn` par réassort d'un point servi par
   transfert ([`../colisage/colisage.md`](../colisage/colisage.md)). Les
   abonnés tournent après validation, chacun dans sa transaction.
6. **La réannonce n'est pas un arrêt de plus** — rien n'est recalculé, aucun
   fait n'est écrit au journal, le fait est republié sous une clé neuve avec la
   liste à coliser. C'est le filet : il fait apprendre au commerce les
   commandes d'un retirage.
7. **L'accusé** — `{ date, absorbed, alreadyClosed, closedAt }`, l'accusé du
   geste et non un modèle de lecture ; même chose pour le retirage et la
   réouverture.

Une journée ouverte arrêtée par un lancement « au plus tôt »
([`../reassort-boutiques/au-plus-tot.md`](../reassort-boutiques/au-plus-tot.md))
n'a jamais publié `production.day_closed`, et sa réannonce n'en publie pas :
`ProductionDay.openedByLaunch` la reconnaît, l'instant étant déduit, pas
stocké.

Passé l'arrêt, un réassort « pour demain » ne s'envoie plus (le comptoir :
« demandez au fournil » ; le fournil : produire hors plan) et ne s'annule plus
(« réceptionnez avec un écart ») : le retirage n'en absorbe donc aucun, il
garde ceux qui sont figés.

### Rouvrir une journée arrêtée

Prod manager : bouton « Rouvrir la journée du … » à côté de l'arrêt et dans le
dossier du jour d'une journée arrêtée (`previsionnel/reopen-day/`). La
confirmation dit l'effet. Route `POST admin/production/batch/:date/reopen`,
droit `production_count_stop:write`, `ProductionDay.reopen`.

**Refusée**, avec le cas nommé, dès qu'une fournée non annulée existe (ou une
ligne cochée par l'ancien poste), qu'un colisage a commencé (contenant ouvert
même annulé, ligne au bac, bac fermé), ou qu'une tournée est chargée ou
partie. Le fournil le demande sous son verrou par `DayPackingProgressReader`
et `DayDispatchProgressReader`. L'autre moitié de la garde : les gestes du
colisage (ouvrir un contenant, « Proposer », mettre au bac, fermer le bac,
fiche de réassort) et de la livraison (charger un bac, faire partir une
tournée) prennent le même verrou en mode **partagé** (`ArrestedPlanHold`) et
refusent si le plan est `reopened` (`packing.plan_reopened`,
`delivery.plan_reopened`). Une journée jamais arrêtée passe cette garde.

```mermaid
sequenceDiagram
    participant É as Prod manager
    participant F as Fournil
    participant C as Commerce
    participant K as Colisage
    participant L as Livraison
    É->>F: rouvrir J
    F->>F: verrou de J
    F->>K: le colisage de J a-t-il commencé ?
    F->>L: une tournée de J est-elle chargée ou partie ?
    F->>F: relecture, reopen (refus éventuel)
    F-->>C: production.day_reopened
    F-->>K: production.day_reopened
    F-->>L: production.day_reopened
    C->>C: confirmed vers placed (commandes confirmées par CET arrêt)
    K->>K: retire la liste à coliser de J (fiches intouchées)
    L->>L: oublie le plan arrêté, sort les arrêts des tournées au dépôt
```

**Défait** : l'arrêt, les commandes inscrites, le compte, le retirage (la trace
reste : `reopened_at`, `reopened_by`, `production_day.reopened` au journal) ;
au commerce, les commandes dont `confirmed_at` est l'instant de cet arrêt ; au
colisage, la liste du jour et les fiches de réassort intouchées
(`withdrawn_at`) ; à la livraison, le plan appris et les arrêts posés dans les
tournées au dépôt. Les réassorts figés redeviennent annulables.

**Pas défait** : les tournées elles-mêmes, les transferts internes, le dossier
déjà envoyé, les fournées annulées, le drapeau « reçue hors plan », la
tentative d'arrêt automatique du jour — une journée rouverte s'arrête à la
main, et ni le tour ni le secours ne la reprennent.

Chaque abonné ne défait que si la journée est **toujours ouverte**, lu par
`ArrestedPlanHold` sous le verrou partagé jusqu'à son `COMMIT` (e2e
`reopened-fact-rearrest-race`). Le fait de la liste à coliser porte la
réouverture dans sa clé, sans quoi la boîte d'envoi avalerait le nouveau
tirage. E2e : `production-day-reopened`.

### L'arrêt automatique et les alertes

Le Worker appelle toutes les cinq minutes `POST admin/production/auto-close`
(`apps/lfd-api/container/worker.ts`, jeton du Worker). Tour :
`domain/services/auto-close-round.ts`, `run-auto-close-round.handler.ts` ;
arrêt signé « automatiquement » `application/services/bus-automatic-day-closer.ts` ;
alertes `plan-arrest-bell.ts`.

| Situation                                                                            | Ce qui se passe                                                                                              |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| le lendemain est fermé, déjà arrêté, ou aucune heure limite n'est posée              | rien                                                                                                         |
| l'heure d'arrêt du lendemain est passée                                              | l'arrêt, **une seule tentative par journée** (`production_auto_close_attempt`, prise par une seule instance) |
| … le lendemain est vide                                                              | alerte « Rien à arrêter pour le … : aucune commande »                                                        |
| … l'arrêt échoue                                                                     | alerte avec la raison ; pas de nouvelle tentative                                                            |
| … la tentative reste en cours plus de 15 minutes                                     | alerte « L'arrêt automatique du plan du … n'a pas abouti »                                                   |
| l'arrêt d'aujourd'hui tombe aujourd'hui (rattrapage après minuit)                    | même tentative (`todayOutcome`)                                                                              |
| le plan d'aujourd'hui n'est pas arrêté, porte des commandes, et son heure est passée | alerte « Le plan d'aujourd'hui n'a pas été arrêté » ; jamais arrêté d'office : la fournée est déjà au four   |

En manuel (`domain/services/manual-arrest.ts`), pour demain comme pour
aujourd'hui :

| Situation                                                | Ce qui se passe                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| l'heure est passée, des commandes ou réassorts attendent | alerte « Le plan du … attend d'être arrêté » ; aucune tentative prise           |
| l'heure du secours est passée                            | une tentative ; une tentative vide d'avant le secours se reprend                |
| … elle arrête                                            | alerte « … a été arrêté par le secours »                                        |
| … la journée est vide                                    | alerte « Rien à arrêter » ; une commande arrivée ensuite ne la fait pas arrêter |
| … la journée a été rouverte                              | jamais reprise : une alerte par réouverture                                     |
| … le mode manuel a été posé après cette heure            | pas d'arrêt : une alerte demande de l'arrêter à la main                         |

Les alertes vont à la cloche et en push, aux personnes qui ont
`production_count_stop`, une par type et par journée, et ouvrent le
prévisionnel.

### Production › Arrêt du plan

La page (`production/plan-settings/plan-close-page/`) dit qui arrête le plan et
quand le secours sonnera vraiment, « Modifier » ouvrant un dialogue. L'heure
d'arrêt s'y lit seulement, avec un lien vers Réglages › Commandes
(`GET admin/production/settings` rend `automaticClose: { daysBefore, time }`,
ou `null`, et `planArrest`). Elle tient aussi le **calendrier des jours fermés** du fournil
(`production_closed_day`, `POST|DELETE admin/production/settings/closed-days`) :
la veille d'un jour fermé, ni arrêt ni alerte.

### Au prévisionnel

L'état de chaque colonne vient du serveur (`domain/services/forecast-day-state.ts`) :

| État                            | Rendu                                             |
| ------------------------------- | ------------------------------------------------- |
| plan non arrêté, en retard      | colonne rouge, « Plan non arrêté », barres rouges |
| production du jour, plan arrêté | surcouche accent, « Arrêté »                      |
| journée future arrêtée          | « Arrêté » dans l'en-tête                         |
| journée passée                  | surcouche grise                                   |
| jour fermé                      | hachures, « Fournil fermé »                       |

Un bandeau rouge, sur toutes les semaines, dit que le plan d'aujourd'hui n'est
pas arrêté ; le bouton du soir n'apparaît qu'une fois l'heure passée. En manuel,
la colonne porte `manualArrest` : avant l'heure, une ligne dit à partir de quand
le plan s'arrête à la main ; ensuite « À arrêter », sans rouge, avec l'heure du
secours. La journée ne passe en retard qu'après lui. Les deux
boutons suivent `production_count_stop:write` ; sans ce droit, le bandeau
reste sans bouton. La page se relit toutes les 60 secondes. Le reste de
l'écran : [`le-previsionnel.md`](le-previsionnel.md).

### Les droits

| Droit                   | Ce qu'il donne                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `production_count_stop` | arrêter et rouvrir le plan ; recevoir les alertes                                                                                                                        |
| `production_settings`   | choisir qui arrête le plan et l'heure du secours ; tenir les jours fermés                                                                                                |
| `production_plan`       | lire le plan. Son `write` ne donne rien : [`../droits-et-permissions/todo-ressources-en-lecture-seule.md`](../droits-et-permissions/todo-ressources-en-lecture-seule.md) |

Les ressources s'accordent à l'écran (`/admin/staff-roles`), jamais par
migration.

## Reste à faire

- Dans la course « arrêt anticipé contre réouverture », le balayage des
  règlements a déjà tourné quand le refus tombe sous le verrou : il a tranché
  les règlements d'une journée qu'on croyait arrêtée.
- `production_plan:write` proposé à l'écran des rôles sans rien donner (TODO
  ci-dessus).
