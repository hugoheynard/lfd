# Les paniers récurrents

## Partie 1 — l'explication simple

Un client pro enregistre un **panier récurrent** : « ces articles, toutes les
semaines (ou toutes les deux semaines, ou tous les mois), à ce point de retrait
ou à cette adresse, à ce créneau ». Le système en fait passer, à chaque
échéance, **une vraie commande**, exactement comme si le client l'avait passée
lui-même ce jour-là : prix du jour, mêmes limites, même heure limite, même mur.

```mermaid
flowchart LR
  W["Worker, cron horaire"] --> S["balayage des échéances dues"]
  S --> P["passer l'échéance comme le client"]
  P -->|"accepte"| O["commande passée, provenance récurrente"]
  P -->|"refuse"| A["échéance refusée, cloche du staff"]
  O --> M["accusé de commande habituel"]
```

Les règles (décidées par Hugo le 2026-11-23 et le 2026-11-24) :

1. **Les pros seulement.** Un panier sans société (perso, ou d'avant la
   colonne) ne produit rien ; un panier de payeur public ne s'ouvre pas.
   L'écran le dit.
2. **Jamais une commande amputée.** Si une ligne ne passe plus (article
   retiré, réservé ailleurs, limite dépassée, trop tard, acheteur parti, pas
   de règlement possible), l'échéance entière n'est pas passée et le **staff
   seul** est prévenu par la cloche du back-office ; le commercial appelle. Le
   client voit « Cette commande n'a pas pu être passée : nous vous
   contactons ».
3. **Une seule arithmétique.** Le panier ne calcule aucun prix : la commande se
   compose comme celle du client.
4. **Une échéance, au plus une commande**, tenu en base.
5. **Une machine n'a aucun passe-droit** : ni dérogation d'heure limite, ni
   frais de retard, ni dépassement de limite, ni réception hors plan.
6. **Au compte seulement** : sans crédit réellement accordé, l'échéance est
   refusée.
7. **Le calendrier** : une échéance est créée 8 semaines à l'avance, et se
   passe **7 jours** avant son jour de service. Un mois qui n'a pas le
   quantième (le 31) prend le dernier jour du mois.
8. **Le créneau** choisi à l'ouverture est honoré, même si le point ne le
   propose plus ce jour-là.
9. **Les CGV** : préavis de 30 jours, arrêt libre. Le dépôt d'un nouveau PDF
   des CGV envoie à chaque acheteur un e-mail avec le texte et sa date
   d'effet ; sans arrêt du panier, il s'applique aux échéances dont le jour
   suit cette date. Contester, c'est arrêter le panier, sans frais. Aucune
   échéance n'est jamais bloquée pour une question de CGV.

Le client, sur `/paniers-recurrents` de son espace société, voit chaque panier
et ses gestes (pause, reprise, arrêt confirmé), l'annonce des nouvelles CGV,
et « Mes prochaines commandes » : sauter, modifier les quantités, rétablir.
Une échéance passée mène à sa commande. Le back-office montre les paniers de
la fiche client et leurs échéances, en lecture seule, les refusées et manquées
avec la phrase du refus.

### Le cycle d'une échéance

```mermaid
stateDiagram-v2
  [*] --> planned : créée à l'avance
  planned --> skipped : le client la saute
  skipped --> planned : il la rétablit
  planned --> placed : passée par le commerce
  planned --> refused : refus que le staff peut corriger
  refused --> placed : la cause corrigée, au passage suivant
  refused --> missed : heure limite passée
  planned --> missed : heure limite passée
  planned --> cancelled : panier arrêté, ou jour tombé en pause
  refused --> cancelled : panier arrêté, ou jour tombé en pause
  placed --> [*]
  missed --> [*]
```

Un refus se rejoue à chaque passage tant que l'heure limite est ouverte : le
staff qui corrige la cause voit l'échéance repartir. La cloche ne sonne qu'au
premier refus d'une cause, et pour une échéance manquée. Après l'heure limite,
l'échéance est manquée, jamais rattrapée. À la reprise d'une pause, les
échéances d'avant la reprise sont annulées : ni dues, ni manquées.

## Partie 2 — technique

### Le bloc

`apps/lfd-api/src/recurring/` — `basket/` (le gabarit), `occurrence/`
(l'échéance, la création à l'avance, le balayage), `channels/commerce/`.
Schéma Postgres `recurring`, sans clé étrangère vers personne ; migration
`20261125090000_le_bloc_des_paniers_recurrents` (son retour arrière, à jouer à
la main, est [`migration-inverse-du-bloc-recurrent.sql`](migration-inverse-du-bloc-recurrent.sql)).
Le bloc n'importe que `platform`, `staff` et `mail/channels/` ; le commerce ne
l'atteint que par `recurring/channels/`, et `appBootstrap/wiring/recurring/recurring-feed.module.ts`
relie les ports.

- **`basket`** : `buyer_user_id` (le mur), `company_id` opaque et nullable,
  `status` (`active | paused | cancelled`, jamais de suppression physique),
  cadence, dates, acheminement et créneau figés, CGV acceptées et annoncées.
  Le calendrier pur : `calendarDays`
  (`recurring/basket/domain/services/occurrence-calendar.ts`).
- **`occurrence`** : une ligne par `(basket_id, service_day)`, unique, avec
  `place_on = service_day − 7`, l'état, la dérogation (`lines`, `note`),
  `order_id` opaque, `cause`, `reason`, `settled_at` ; un CHECK tient la forme
  de chaque état. Création à l'avance : `advancePlan`, `ADVANCE_WEEKS = 8`
  (`recurring/occurrence/domain/services/advance-planning.ts`), pour un panier
  actif d'une société seulement.

### Ce que le bloc demande, ce qu'il publie

Déclarés dans `recurring/channels/commerce/`, implémentés par le commerce :
`OccurrencePlacement` (« passe cette échéance » → passée ou refusée, implémenté
par `lafoliecoffee/orders/application/services/recurring-occurrence-placement.ts`),
`BasketBuyerStanding`, `BasketArticles`, `BasketPickupPoints`,
`BasketSalesTerms`, `BasketBuyerContacts`. Publiés : `RecurringBasketCounts`
(lu par la fiche client), `RecurringSkuUsage` (lu par l'usage des
références), et les faits durables `recurring.basket_*` et
`recurring.occurrence_placed | _refused | _missed` (`basket-facts.ts`,
`occurrence-facts.ts`). Les faits du journal gardent leurs types
`subscription.*`.

### La passation d'une échéance

- **La porte du client, pas celle de l'équipe** : `placedByStaffId` nul, la
  composition par `OrderDrafting` sous `RECURRING_OCCURRENCE_POLICY`
  (`lafoliecoffee/orders/application/services/unattended-order-placement.ts`) :
  dérogation d'heure limite ignorée, créneau `SUBSCRIPTION_WINDOW` honoré. Les
  refus se traduisent par `recurringRefusalOf` (`recurring-refusal.ts`).
- **Une échéance, au plus une commande** : la commande porte
  `from_subscription_id` et `from_occurrence_day`, qu'un déclencheur
  (`orders_keep_recurring_provenance`) empêche de modifier ; l'index unique
  partiel `orders_one_per_occurrence` refuse la seconde. La passation
  reconnaît cette violation **par le nom de la contrainte**, relit la commande
  existante et la rend comme passée : un rejeu, pas un doublon. Le bloc
  inscrit ensuite l'issue sous condition d'état ; une inscription perdue se
  répare au passage suivant.
- **Les CGV figées** sur la commande sont celles que le panier applique à son
  **jour de service**, imposées par le port, pas lues au contenu à l'instant de
  la passation.
- **Aucun e-mail propre** : l'accusé part du fait de commande passée, comme
  pour toute commande.

### Le balayage et la cloche

- `POST /admin/subscriptions/sweep`
  (`recurring/occurrence/http/recurring-occurrences-sweep.controller.ts`,
  `RecomputeGuard`, idempotent), appelé par le cron **horaire** du Worker
  (`hourlySweeps`, `apps/lfd-api/container/worker.ts`) : une échéance se passe
  une semaine avant son jour, et chaque passage lit une base facturée à
  l'opération. Une erreur technique est comptée et réessayée, jamais inscrite.
- La cloche : `OccurrenceIssueBell`, deux `@DurableHandler` sur
  `recurring.occurrence_refused` et `_missed`, adressés au seul droit
  `b2b_subscriptions:read`, avec un lien vers les paniers de la fiche client.

### Les CGV d'un panier

Le dépôt du PDF d'un texte de CGV émet `content.sales_terms_published`
(décidé par Hugo le 2026-11-25) ; l'abonné `AnnounceSalesTermsToBaskets` note
sur chaque panier actif ou en pause la version à venir et sa date d'effet
(envoi + 30 jours), puis demande au bloc `mail` l'e-mail
`customer.recurring-sales-terms-changed` (PDF joint par référence, en
français : la langue d'un client n'est pas encore rangée). Un dépôt sans
révision plus récente n'annonce rien (`Basket.announceSalesTerms`).

### Les écrans et l'API

`GET /subscriptions/mine` et `GET /admin/companies/:id/subscriptions` servent
les échéances (quatre semaines passées et toutes celles créées à l'avance) en
une requête par liste ; la vue du client ne porte d'un refus que l'état, la
vue admin ajoute `cause`, `reason`, `settledAt`. Sauter une échéance est admis
depuis `planned` et `refused` ; une dérogation ne vise qu'un jour déjà créé
(sinon 404). `DELETE /subscriptions/:id/occurrences/:date` rétablit le
gabarit.

## Questions ouvertes

- **L'acceptation des CGV à l'ouverture est implicite** : l'écran de création
  affiche la règle et un lien, sans case à cocher. À trancher.
- La rédaction exacte de la règle des 30 jours est à faire valider par le
  rédacteur des CGV.
- Les paniers des payeurs publics et des particuliers, et le règlement par
  carte enregistrée, sont remis à plus tard.
