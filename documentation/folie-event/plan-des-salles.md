# Folie Event — des salles décorées, reliées, et tout au glisser

> ⬜ **Plan, rien n'est bâti** (2026-12-23). Demandé par Hugo le même jour. Il complète
> [`plan-de-table.md`](plan-de-table.md), qui décrit ce qui existe : une salle est un
> rectangle avec ses tables, et une soirée en prend **une** copie à l'ouverture de son plan.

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

**Une soirée peut avoir plusieurs salles** posées côte à côte. Deux salles se rejoignent
par un **passage**, une ouverture dans leurs murs. Si une table porte un numéro déjà pris,
elle reçoit le suivant, et l'écran le dit.

## Ce que Hugo doit trancher

1. **Une sortie de secours bouchée** : prévenir en rouge (proposé), ou refuser ?
2. **Les murs intérieurs** : des cloisons droites (proposé), ou aussi des salles en L ou en
   biais, plus longues à bâtir ?

# Partie 2 — La technique

- **Le décor** est une liste rangée avec la salle, comme ses tables, et copiée avec elle
  dans le plan : `kind` (`block`, `zone`, `door`, `exit`), nom, position, dimensions,
  rotation. Une seule règle de validation, partagée par la salle et le plan.
- **Plusieurs salles** : le plan reste un seul sol. Chaque salle posée y est un rectangle
  avec sa position ; ses tables et son décor sont décalés d'autant. Ni les places, ni les
  tablées, ni les codes ne changent. Un plan déjà ouvert devient un plan à une salle.
- **Déplacer une salle** emporte ses tables et leurs convives ; **la retirer** demande
  qu'elle soit vide, comme une table aujourd'hui.
- **Les avertissements** se calculent à l'écran, avec la géométrie qui existe déjà
  (`packages/seating-ui/src/model/geometry.ts`).
- **Au clavier** : chaque glisser garde un équivalent, une liste « Ajouter… ».

| Lot | Contenu                                                       | Migration |
| --- | ------------------------------------------------------------- | --------- |
| S0  | le mot « espace », et le choix des espaces d'un événement     | additive  |
| S1  | glisser une table depuis la bibliothèque, jusqu'à son endroit | non       |
| S2  | le décor d'une salle : blocs, zones, portes, sorties          | additive  |
| S3  | plusieurs salles dans une soirée, glissées, avec passages     | additive  |
