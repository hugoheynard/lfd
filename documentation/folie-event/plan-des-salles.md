# Folie Event — des salles décorées, reliées, et tout au glisser

> ✅ **Bâti** (2026-12-26) : S0 à S3, essayé en local sous Chromium, pas déployé. Demandé par Hugo le même jour. Il complète
> [`plan-de-table.md`](plan-de-table.md), qui décrit ce qui existe : une salle est un
> rectangle décoré. Ses tables sont dans ses **mises en place**
> ([`plan-mises-en-place.md`](plan-mises-en-place.md)). Une soirée part de la copie d'une salle et
> peut en réunir plusieurs.

# Partie 1 — En simple

On dépose des **salles** dans la soirée, des **tables** dans les salles, des **gens** sur
les tables.

```mermaid
flowchart LR
  LS["Bibliothèque de salles"] -->|"glisser"| P["Le plan de la soirée"]
  LT["Bibliothèque de tables"] -->|"glisser"| P
  R["Les réservations"] -->|"glisser"| P
```

**Un lieu, des espaces** (précisé par Hugo le 2026-12-23) : le lieu est « La Folie Douce Les
Arcs » ; Folie Ground, La Petite Cuisine, La Fruitière, L'Atelier, La Terrasse sont ses
**espaces**. Les écrans disent « espace » ; le code et les adresses gardent `room` et `salles`.

🔴 **Ce qui manque** : un événement se rattache à un lieu, jamais à un espace. Il devra
dire où il se tient (« le cours de sport est au Folie Ground »), et l'écran prévenir quand
deux événements se tiennent au même endroit à la même heure.

Une salle porte son **décor** :

| Élément           | Ce que c'est                                      | Une table posée dessus             |
| ----------------- | ------------------------------------------------- | ---------------------------------- |
| Bloc physique     | bar, scène, poteau, cloison : le sol est pris     | signalée : elle ne tient pas là    |
| Zone d'exclusion  | passage, piste de danse, accès : le sol est libre | signalée : « empiète sur… »        |
| Porte             | sur un mur, avec sa largeur                       | signalée si elle bouche le passage |
| Sortie de secours | une porte, dessinée et nommée autrement           | signalée en rouge, la plus visible |

Un bloc et une zone portent un **nom**. L'un est plein, l'autre hachuré : on les
distingue sans la couleur.

**On prévient, on ne refuse pas**, comme pour deux tables qui se chevauchent aujourd'hui.
🔴 L'outil aide à voir ; il ne dit pas qu'une salle est aux normes de sécurité.

**Une soirée peut avoir plusieurs salles** posées côte à côte. Là où deux salles se touchent,
leur mur s'ouvre tout seul : c'est le **passage**. Si l'une y a une porte, le mur reste et on
passe par la porte. Si une table porte un numéro déjà pris,
elle reçoit le suivant, et l'écran le dit.

## Ce que Hugo doit trancher

1. **Une sortie de secours bouchée** : prévenir en rouge (proposé), ou refuser ?
2. **Les murs intérieurs** : des cloisons droites (proposé), ou aussi des salles en L ou en
   biais, plus longues à bâtir ?

# Partie 2 — La technique

- **Le décor** est une liste rangée avec la salle, et copiée avec elle
  dans le plan : `kind` (`block`, `zone`, `door`, `exit`), nom, position, dimensions,
  rotation. Une seule règle de validation, partagée par la salle et le plan.
- **Les avertissements** se calculent à l'écran, avec la géométrie qui existe déjà
  (`packages/seating-ui/src/model/geometry.ts`).
- **Au clavier** : chaque glisser garde un équivalent, une liste « Ajouter… ».

### Où se tient un événement (S0, bâti)

Un lieu (« La Folie Douce Les Arcs ») contient des espaces. Un événement choisit son lieu,
puis un ou plusieurs de ses espaces.

- **Jauge d'un espace** : combien de personnes y tiennent en même temps, facultative.
- **Maximum d'un lieu** : la somme des jauges de ses espaces en service, si **tous** en ont
  une ; sinon le nombre saisi sur la fiche du lieu, qui dit combien d'espaces attendent.
- **Jauge exploitable d'un événement** : la somme de ses espaces choisis. Aucun choix, ou une
  jauge manquante : celle du lieu. Elle sert à l'avertissement d'une séance trop grande et au
  compteur de la porte. Elle ne change jamais seule le nombre de places en vente.
- **Événement récurrent** : son choix vaut pour toutes ses dates, sauf celles qui ont le leur.
  Rien n'est recopié : le changer là-bas change les dates qui le suivent.
- **Même endroit, même heure** : signalé sur l'événement et au calendrier de la semaine,
  jamais refusé.
- **Changer de lieu** : les espaces de l'ancien lieu ne comptent plus.
- **La copie d'un événement** se tient au même endroit (`copied-spaces.ts`) : elle reprend ses
  espaces, ou ceux de son événement récurrent, dans la transaction qui l'écrit. Dans un autre lieu,
  ou pour un espace archivé depuis, rien ne suit. Le plan de table, lui, ne se copie pas ici : il se
  reprend d'une date à l'autre à son ouverture.
- **« Nécessite un plan de table »** se coche sur l'événement, ou sur l'événement récurrent que ses
  dates recopient (`needs_seating_plan`, faux par défaut). La carte du plan de table ne se montre
  que coché. Décocher la cache sans effacer aucun plan : c'est un choix d'écran, le bloc `seating`
  n'en sait rien et ne refuse rien.

#### Attribuer après la vente (bâti, demandé par Hugo le 2026-12-24)

On vend d'abord, on attribue les espaces ensuite. Le plafond de la vente est le nombre de **places de la séance**, que
l'équipe saisit ; ni les espaces ni leur absence ne l'arrêtent.

- **La carte « Où ça se tient »** compare les billets valables de la séance la plus demandée aux espaces cochés, en
  direct, et propose ceux qu'il faut : ceux déjà cochés, complétés avec **le moins de places en trop**. Un espace pris à
  la même heure, archivé ou sans jauge n'est jamais proposé. Attribuer reste un geste.
- **La semaine** dit « Espaces à attribuer » ou « Salle trop petite » sur un événement en ligne.
- **La cloche** prévient qui écrit au programme : quand les billets dépassent les espaces attribués, et la veille si
  aucun ne l'est. Le balayage horaire des rappels s'en charge, donc avec une heure de retard au plus ; chaque alerte
  ne sonne qu'une fois, et sonne à nouveau si les espaces ajoutés sont dépassés à leur tour.
- Un panier en cours n'est pas un billet : il ne compte pas. Un lieu sans espace ne signale rien.
- **Un événement récurrent** ne compare rien : chaque date a ses ventes, donc ses espaces.

Code : `ticketing/dashboard/domain/space-fit.ts` et `application/warn-of-spaces.ts` ; la proposition, à l'écran,
`data/space-need.ts`.

🔴 La somme des jauges n'est pas une autorisation. Si le maximum officiel du lieu est plus
bas, les jauges des espaces doivent en tenir compte : la porte affiche leur somme.

Code : `programme/spaces/` (le choix), `programme/venue/domain/venue-attendance.ts` (les deux
sommes), canal `seating/channels/places/` (les espaces, déclaré et tenu par le plan de table)
et `programme/channels/event-spaces.ts` (lu par le tableau de bord).

### L'éditeur d'un espace (S2a, bâti)

Il se présente comme un logiciel de dessin (demandé par Hugo le 2026-12-23) : ce qu'on pose
à gauche, le plan au centre, les réglages de l'objet choisi à droite.

- **Une porte** est toujours dans un mur : son mur, la distance de son milieu au coin, sa
  largeur (50 cm à 6 m), un nom facultatif. À partir de 1,60 m, elle a deux battants.
- **Poser** : glisser l'élément jusque sur le plan, la porte se colle au mur le plus proche.
  Ou « + », au clavier compris : elle va sur un mur libre.
- **Déplacer** : la glisser, d'un mur à l'autre au besoin, ou les flèches.
- **Une sortie de secours** est une porte, verte et marquée « SORTIE ». Son passage compte
  1,50 m devant elle ; table, cloison ou meuble dedans, l'alerte est rouge et passe la première.
  Une zone à garder libre devant elle est à sa place. 🔴 1,50 m est un repère de l'écran, pas une
  norme : seul le dossier de sécurité du lieu dit ce qui est exigé.
- **Une cloison** est droite, d'un point à l'autre, en biais au besoin. On la prend par le
  milieu pour la déplacer, par un bout pour l'étirer ou la tourner ; ses bouts s'aimantent aux
  murs, aux autres cloisons, et à l'horizontale ou à la verticale. Elle porte un numéro.
- **Une porte sur une cloison** la suit quand elle bouge, s'ouvre du côté où on la pose, et part
  avec elle quand on la retire.
- **Un bar, un meuble, une zone à garder libre** : un rectangle avec un nom facultatif. On tire
  un coin pour le redimensionner, le coin d'en face ne bouge pas ; la poignée du dessus le
  tourne, calée tous les quinze degrés. Une zone est hachurée : le sol y est libre, mais une
  table n'y a pas sa place (passage, piste de danse).
- **Contour libre** (demandé par Hugo le 2026-12-23) : un double clic, ou « Contour libre » dans
  les réglages, ouvre n'importe quel bloc en points. Un carré déplace un point, un petit rond
  courbe un côté, les poignées de Bézier affinent, un double clic sur un côté ajoute un point.
  Les alertes suivent la vraie courbe. Le serveur garde de 3 à 60 points par bloc.
- **Rond, ovale ou demi-rond** : dans « Forme », pour tout bloc. « Bar rond », « Scène en
  demi-rond » et « Zone libre ronde » se glissent tout faits. Redimensionné, il reste rond ;
  un point repris à la main en fait un contour libre. C'est un contour comme un autre pour le
  serveur (`packages/seating-ui/src/model/round-shapes.ts`) : ni champ, ni migration.
- **Zone non concernée** (demandé par Hugo le 2026-12-23) : grise et maillée. À la différence
  d'une zone à garder libre, personne n'y va ; une table dedans se signale.
- **Texture** : uni, points, barres, hachures ou quadrillage, au choix pour chaque bloc. Une zone
  naît hachurée. Le contour et le nom disent la nature, la texture n'en décide pas.
- **En L ou en U** (demandé par Hugo le 2026-12-23) : une branche à un bout, ou aux deux, de la
  même profondeur que le corps ; la longueur, l'angle (45 à 170°, droit au départ) et l'arrondi
  du coin de chacune se règlent. Son bout se tire sur le plan. Le creux est libre : une table y
  tient.
- **Signalé, jamais refusé** : une table contre un bar ou un meuble, ou dans une zone ; une table dans le passage d'une porte ou contre une cloison, deux
  portes qui se chevauchent, une porte qui s'ouvre sur une cloison. **Refusé par le serveur** :
  une porte qui dépasse de son mur ou dont la cloison n'existe pas, une cloison hors de l'espace.
- **Repères** : une table glissée s'aligne sur les bords et le milieu des autres, et sur le
  milieu de l'espace ; un trait dit sur quoi. Une porte se centre dans son mur. ⌘ ou Ctrl tenu
  coupe l'aimant.
- **Cotes** : la table choisie dit sa distance, de plateau à plateau, à ce qu'elle rencontre
  de chaque côté, table ou mur ; la porte choisie, à chaque coin de son mur. Les chaises ne
  comptent pas dans une cote. Traits et chiffres gardent leur finesse à l'écran quel que
  soit le zoom.
- **Désélectionner** : un clic dans le vide du plan, ou Échap hors d'un glisser.
- **Annuler et rétablir** : ⌘Z et ⇧⌘Z (Ctrl sous Windows), cent étapes, tant que l'espace
  n'est pas enregistré. **Suppr** retire l'objet choisi.
- **Le plan d'une soirée** copie ce décor à son ouverture, avec les tables de la mise en place choisie. Elles s'y voient
  et préviennent ; elles ne s'y changent pas. Un plan déjà ouvert n'en a pas.

### Plusieurs espaces dans une soirée (S3, bâti)

Dans « Arranger les tables », la bibliothèque montre d'abord les espaces du lieu qui ne sont
pas encore dans le plan.

- **Poser** : glisser un espace jusque sur le plan, ou « + », qui le met contre le plus à droite.
  Il apporte son décor et les tables de la mise en place choisie. Ses murs s'aimantent à ceux des autres ; deux espaces se
  touchent, ils ne se recouvrent jamais.
- **Un numéro de table déjà pris** reçoit le premier libre après lui, et l'écran le dit. Les
  tables déjà là gardent le leur : le client et la porte lisent « Table 7, place 3 ».
- **Déplacer** : par son étiquette, ou les flèches. Ses tables et leurs convives le suivent.
- **Retirer** : seulement si personne n'y est assis, et jamais le dernier. Ses tables partent.
- **Le passage** ne s'enregistre pas, il se déduit : au moins 60 cm de mur commun, sans porte.
  Le mur reste derrière un bar, un meuble ou une zone non concernée posés contre lui.
- **Une table** passe d'un espace à l'autre, à la souris ou aux flèches ; jamais dans le vide
  entre eux. Les alertes disent de quel espace elles parlent.

Le plan range une liste d'espaces (`seating.plan.spaces`), chacun avec sa position et son décor
dans **son** repère : une porte dit toujours « mur du haut » de son espace. L'origine du plan ne
bouge pas, un espace posé à gauche a une position négative. L'espace d'une table n'est pas
écrit : c'est celui où est son centre. Un plan ouvert avant n'a qu'un espace, sans nom, que
l'écran appelle « Espace 1 ».

**Revenir en arrière** (`20270103160000`) : recréer `width_cm`, `length_cm`, `doors`,
`partitions` et `blocks` depuis `spaces->0`, puis retirer `spaces`. Sans perte seulement tant
qu'un plan n'a qu'un espace, à l'origine ; au-delà, les autres espaces sont perdus.

**Limites** : un espace ne se tourne pas ; un « Espace 1 » d'avant ne dit pas d'où il vient, donc
l'espace du lieu qu'il copie peut être ajouté une seconde fois ; il est une copie, corriger l'espace du lieu ne change
pas un plan ouvert ; le scan à l'entrée dit la table, pas l'espace. La fiche de service nomme l'espace de chaque
table dès que la soirée en réunit plusieurs.

Code : `seating/plan/domain/entities/plan-floor.ts` (les règles),
`packages/seating-ui/src/model/spaces.ts` (l'aimant et les passages), `floor-spaces/` (le dessin).

À venir : déplacement du plan à la main.

Code : `seating/shared/domain/{doors,partitions,blocks}.ts` (les règles), `packages/seating-ui/src/` :
`model/{doors,partitions,blocks,free-outline,round-shapes,alignment}.ts`, `floor-doors/`, `floor-partitions/`, `floor-blocks/`, `floor-guides/`, `element-library/`, `model/draft-history.ts`.

| Lot | Contenu                                                                                  | Migration                                        |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------ |
| S0  | ✅ bâti (2026-12-23) : l'espace, sa jauge, le choix d'un événement                       | additive                                         |
| S2a | ✅ bâti (2026-12-23) : portes, cloisons, bars, meubles, zones, la bibliothèque à glisser | additive                                         |
| S1  | ✅ bâti (2026-12-23) : glisser une table depuis la bibliothèque                          | non                                              |
| S2b | ✅ bâti (2026-12-26) : formes rondes, ovales et demi-rondes                              | non                                              |
| S3  | ✅ bâti (2026-12-23) : plusieurs espaces dans une soirée, glissés, avec passages         | cinq colonnes remplacées, avant tout déploiement |
