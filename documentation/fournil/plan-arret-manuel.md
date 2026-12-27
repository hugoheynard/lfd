# Plan — l'arrêt du plan, automatique ou manuel

> 📝 **Rien n'est bâti.** Demandé par Hugo le 2026-12-26, pour un usage de tous
> les jours. Il revient sur sa décision du 2026-10-21 (« manuel / automatique
> n'a plus de sens »), que décrit [`arret-du-plan.md`](arret-du-plan.md),
> « Une seule heure ». Code ouvert le 2026-12-26.

# Partie 1 — en simple

**Un interrupteur, une seule heure.** L'heure limite ne change pas de rôle : elle
ferme la boutique pour le lendemain dans les deux modes. L'interrupteur dit
seulement qui arrête le plan ensuite.

|                              | Automatique (aujourd'hui)                           | Manuel                                             |
| ---------------------------- | --------------------------------------------------- | -------------------------------------------------- |
| Avant l'heure                | personne n'arrête                                   | personne n'arrête                                  |
| À l'heure                    | le plan s'arrête seul                               | la cloche sonne : « le plan attend d'être arrêté » |
| Après l'heure, client        | refusé pour le lendemain                            | refusé pour le lendemain                           |
| Après l'heure, saisie équipe | refusée, puis « hors plan » une fois le plan arrêté | à décider (question 1)                             |
| Liste à coliser, tournées    | à l'heure                                           | quand quelqu'un arrête                             |
| Personne n'a arrêté          | sans objet                                          | l'arrêt de secours (question 2)                    |

**L'équipe est tenue à l'heure limite comme le client.** Entre l'heure et l'arrêt,
elle est refusée elle aussi, sauf dérogation pendant le rattrapage ; ce n'est
qu'une fois le plan **arrêté** qu'elle est reçue « hors plan ». En manuel, sans
rien changer d'autre, cette attente durerait jusqu'au geste : plus personne ne
pourrait ajouter une commande au plan encore ouvert. L'interrupteur seul
n'apporterait donc rien. D'où la question 1.

```mermaid
flowchart LR
  H["Heure limite passée"] --> M{Mode}
  M -- automatique --> A["Le plan s'arrête seul"]
  M -- manuel --> C["Cloche et push au Prod manager"]
  C --> G["Quelqu'un arrête le plan"]
  C --> O["Personne n'arrête"]
  O --> S["Arrêt de secours à l'heure choisie"]
  A --> F["Fournil, colisage, tournées, dossier"]
  G --> F
  S --> F
```

## Ce qu'un oubli coûte

Tant que le plan du jour n'est pas arrêté :

- pas de fournée, pas de liste à coliser, pas de tournée, pas de dossier du jour ;
- **la vente en ligne du jour même sur stock reste fermée** : elle ne s'ouvre
  qu'une fois le plan d'aujourd'hui arrêté. Une galette en vitrine ne se
  vendrait pas en ligne ce jour-là.

## Ce que Hugo a à décider

1. **L'équipe peut-elle saisir après l'heure, tant que le plan est ouvert ?**
   Proposition : oui, en manuel seulement. La commande prise au téléphone entre
   alors dans le compte du fournil : c'est le gain du manuel. Contrepartie :
   l'équipe n'a plus besoin de dérogation pendant ce temps, donc aucune surtaxe
   de retard.
2. **Un arrêt de secours ?** Proposition : oui, à une heure réglable, 04:00 au
   départ. Personne n'a arrêté : le plan s'arrête seul et la cloche le dit. Sans
   lui, un oubli dure jusqu'à ce que quelqu'un s'en aperçoive.
3. **Qui bascule l'interrupteur ?** Proposition : `production_settings`, comme les
   jours fermés. Arrêter le plan reste sous `production_count_stop`.

# Partie 2 — technique

## 1. Décisions

### M1 — Une table neuve, jamais l'ancienne colonne

`production.production_settings.close_mode` existe encore, sans lecteur, et peut
porter un `manual` d'avant le 2026-10-21 : la relire rétablirait un vieux choix
au déploiement. Sa contrainte exige en plus une heure par mode.

Table neuve `production.production_plan_arrest_setting`, une ligne au plus :
`mode` (`automatic` ou `manual`), `fallback_time` (`HH:MM`, requis en manuel si la
question 2 est « oui »), `updated_by`, `updated_at`. Migration additive, aucune
ligne insérée : **sans ligne, automatique**, donc déployer ne change rien.

### M2 — Le réglage vit au fournil

Le mode dit comment le fournil fige son plan : agrégat `PlanArrestSetting` dans
`production/plan`, sa route sous `admin/production/settings`, son fait au journal
avec sa phrase. `production → lafoliecoffee` reste interdit. Si la question 1
est « oui », le fournil publie une lecture étroite dans
`production/channels/commerce/` — « ce plan attend-il un arrêt à la main ? » — que
`OrderDrafting.ensureNotTooLate` consulte pour la seule saisie de l'équipe. La
limite propre d'un article (référentiel) reste opposée.

### M3 — Le tour, en manuel

`closeStep` reçoit le mode et rend un pas de plus, `alert_awaiting` : heure
passée, plan ouvert, journée non fermée, avec des commandes ou des réassorts. La
cloche réutilise la nature `production.plan_not_arrested`, une par journée. Aucune
tentative n'est prise en base : la prendre empêcherait l'arrêt automatique si l'on
rebascule le soir même.

L'arrêt de secours est une tentative ordinaire (`production_auto_close_attempt`,
une par journée) sur la journée **d'aujourd'hui**, à `fallback_time`. Il ne
concerne que le mode manuel : la règle « jamais arrêté d'office le jour même »
tient en automatique. Une journée rouverte à la main n'est pas reprise par le
secours : elle a été arrêtée une fois.

### M4 — L'arrêt à la main ne change pas

Toujours refusé avant l'heure (`refuseCloseBeforeCutoff`) : le balayage des
règlements en suspens annulerait le paiement d'un client qui commande encore. En
manuel, ce balayage a lieu à l'arrêt, donc plus tard ; un client qui finit de payer
entre-temps entre dans le plan.

### M5 — Basculer après l'heure

- **Vers automatique** : le tour suivant, dans les cinq minutes, arrête le plan du
  lendemain. La confirmation le dit avant d'enregistrer.
- **Vers manuel** : sans effet sur un plan déjà arrêté.

### M6 — Les écrans

- **Production › Arrêt du plan** : l'interrupteur, en ligne « libellé, valeur,
  Modifier » avec dialogue centré, comme la page de l'heure limite.
- **Heure limite et rattrapage** : l'encart « le plan du fournil se fige » devient,
  en manuel, « peut être arrêté à la main ». Le mode se lit avec
  `production_settings:read` ; sans ce droit, une phrase vraie dans les deux modes.
- **Prévisionnel** : « Arrêt automatique lundi à 23:00 » devient « À arrêter à la
  main, à partir de lundi 23:00 ». L'état « en retard » garde ses seuils.
- `ProductionSettingsView` gagne un champ facultatif ; `automaticClose` garde son
  nom et son sens (l'heure), un front en ligne le lit.

## 2. Lots

| Lot | Contenu                                                              | Dépend de |
| --- | -------------------------------------------------------------------- | --------- |
| 1   | API : table, agrégat, route, journal, tour, secours, contrats, e2e   | —         |
| 2   | Back-office : interrupteur, encart, prévisionnel, phrases du journal | 1         |

L'API part avant l'écran : sans ligne en base, elle se comporte comme aujourd'hui.

**Preuves attendues.** Sans ligne, les suites de l'arrêt passent sans
modification. En manuel : heure passée, aucun arrêt, une seule alerte sur
plusieurs tours ; client refusé pour demain ; saisie de l'équipe reçue dans le plan (question 1),
et toujours refusée en automatique ; arrêt à la main accepté ; secours exécuté une fois, à son heure ;
retour en automatique le soir même suivi d'un arrêt au tour suivant ; jour fermé :
ni alerte ni secours.

## 3. Risques

- **L'argent** : la question 1 retire la surtaxe d'une saisie tardive de l'équipe.
  Le plan passe devant `vitruve` avant d'être bâti.
- **L'habitude** : chaque soir demande un geste. La cloche ne vaut que si une
  personne qui tient `production_count_stop` la reçoit à cette heure.
- **Le secours tombe tard** : le fournil qui commence avant `fallback_time` n'a
  pas de compte à produire. L'heure se règle avant celle de la première fournée.
