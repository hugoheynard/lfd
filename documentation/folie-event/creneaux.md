# Folie Events — un événement récurrent et ses créneaux

**État** : bâti sur `feat/folie-event-seating`, à la demande de Hugo (2026-12-24). Rien n'est en production.

## En simple

Un club de sport propose un cours par matin, et du cycling chaque soir. C'est **un seul** événement
récurrent, avec un **créneau** par cours : ses jours, son heure, ses places, et s'il le faut son nom,
son texte et son affiche. Ce qui n'est pas propre au créneau vient de l'événement récurrent.

```mermaid
flowchart LR
  R["Folie Sport Club<br/>affiche, texte, lieu, tarifs, période"] --> A["Folie Pump<br/>lun 09:30"]
  R --> B["Folie Booty<br/>mar 09:30"]
  R --> C["Folie Cycling<br/>lun–ven 17:30"]
  A --> D1["lundi 4 janvier"]
  A --> D2["lundi 11 janvier"]
  C --> D3["lundi 4 janvier, au soir"]
```

- **Commun** : titre, texte, affiche, société, lieu, espaces, périodes et exceptions, « toutes les N semaines »,
  ouverture de la page, âge, conditions, plan de table, vente en cours de route, tarifs, encaissement.
- **Propre au créneau** : jours, heure, durée, portes, places ; au choix, nom, texte, affiche et thèmes.
- **Une date montre** le thème de sa semaine, sinon son créneau, sinon l'événement récurrent. L'affiche
  et le texte se cherchent chacun à part : un thème sans texte laisse celui du créneau.
- **Un créneau génère des séances** (mots retenus par Hugo le 2026-12-24) : le créneau est la règle,
  « lundi 9 h 30, Folie Pump » ; la séance est la date vendue, « lundi 4 janvier à 9 h 30 ».
- **Chaque jour d'un créneau est un événement complet**, avec ses billets, sa porte et son bilan.

Les thèmes servent à alterner : une semaine disco, une semaine années 80. Pour une seule affiche, on la
pose sur l'événement récurrent.

## Quand : des périodes, sauf…

Un événement récurrent a **une ou plusieurs périodes**, qui s'enchaînent : les vacances de Noël, puis celles de
février. On en retire des **exceptions** : « sauf le 1ᵉʳ janvier », « sauf du 10 au 15 janvier ».

- Entre deux périodes et pendant une exception, il n'a pas lieu : aucune date n'y est prévue, ni ajoutée.
- « Toutes les 2 semaines » et la suite des thèmes **continuent** d'une période à l'autre.
- Ajouter une exception se comporte comme raccourcir la période : les brouillons intacts s'écartent, une date
  publiée ou retouchée bloque le changement.
- Pour un seul cours annulé un seul jour, on **saute** le jour dans le calendrier : l'exception vaut pour tous
  les créneaux.

**L'écran demande un début et une fin**, pas une durée : « 09:30 → 10:15 », et « 45 min » se lit dessous.
Une fin qui ne suit pas le début est le lendemain.

## Modifier

- Un changement commun touche toutes les dates ; un changement d'un créneau ne touche que les siennes.
  Changer le texte de l'événement récurrent laisse les dates dont le créneau a le sien.
- Une date déjà retouchée à la main n'est jamais réécrite ; une date publiée ne l'est que sur accord.
- **Un créneau retiré** sort ses dates du calendrier : les brouillons intacts s'écartent, les dates
  publiées ou retouchées bloquent le changement.
- Retirer un créneau puis en refaire un pareil crée un créneau **neuf** : ses anciennes dates ne le
  suivent pas. L'écran le dit.

---

# La technique

## Le domaine

`apps/lfd-api/src/folie-event/programme/recurring/domain/`. Le créneau est dans
`entities/recurring-slots.ts`, ce que le public voit dans `entities/recurring-look.ts`, la recopie sur une
date dans `services/date-content.ts`.

- De un à douze créneaux ; les jours vont de 1 (lundi) à 7. **Deux créneaux ne tombent pas le même jour à la
  même heure**, un jour ajouté à la main compris.
- Le calendrier rend des **occurrences** `(créneau, jour)`. Sauter, reprendre, ajouter ou imposer un thème
  vise une occurrence : sauter le cours du matin laisse celui du soir.
- **Les semaines se comptent du lundi de la semaine de `startsOn`**, le premier jour de la première période : avec « toutes les 2 semaines », tous
  les créneaux tombent la même semaine.
- L'API garde une durée en minutes ; `data/end-time.ts`, au back-office, la traduit. Une séance datée se compte
  en minutes réelles, changement d'heure compris. Un créneau, qui a plusieurs jours, se compte en journées de
  24 heures : la date qui passe la nuit du changement d'heure finit une heure plus tôt ou plus tard, et se
  corrige sur sa propre fiche.
- De une à douze périodes, sans chevauchement (`entities/recurring-periods.ts`), sur 366 jours du premier au
  dernier ; soixante exceptions au plus.
- 320 dates au plus. Les quotas des tarifs se jugent contre la plus petite jauge.
- Un envoi qui ne parle ni du nom, ni du texte, ni de l'affiche les garde ; `null` les efface.
- Une date garde la copie de son thème quand le thème ne change pas. Sans thème, son affiche et son texte
  suivent le créneau et l'événement récurrent.
- L'adresse web d'une date prend le nom de son créneau et le jour ; prise, elle reçoit son numéro.

## Les données

`recurring_slot` porte le créneau ; `recurring_event_theme`, `recurring_event_day` et `event`
(`origin_slot_id`) le citent, clé étrangère vers un créneau **du même événement récurrent**. Un créneau
retiré s'archive et lâche son affiche. Le verrou est la ligne `recurring_event` : aucun geste ne verrouille
un créneau seul. En base : au moins un jour par créneau, et l'origine d'une date ne change pas.

`recurring_event` garde les périodes et les exceptions en JSON (`periods`, `exceptions`) ; `starts_on` et
`ends_on` sont le premier et le dernier jour de l'ensemble.

Migrations : `20270103220000` (les créneaux, avec un créneau repris par événement récurrent),
`20270103230000` (nom, texte et affiche) et `20270103240000` (périodes et exceptions).

## Les images

Une affiche vient de la médiathèque, sinon l'enregistrement se refuse. La médiathèque compte les événements
récurrents parmi ce qui montre une image (`posters/`) : elle ne supprime pas une affiche en service, et un
remplacement les suit.

## Les routes

`POST` et `PUT /folie-event/admin/recurring-events` prennent `slots`, chacun avec ses `themeIds`. Les gestes
d'un jour : `…/recurring-events/:id/slots/:slotId/days/:day/(skip|resume|add|theme)`.

## Ce qui reste

- **Une seule page publique par événement récurrent**, où l'on choisit son cours puis sa date. Chaque date a
  aujourd'hui sa page.
- Un événement récurrent ne s'archive pas.
