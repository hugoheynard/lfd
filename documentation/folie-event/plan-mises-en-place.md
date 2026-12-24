# Folie Event — l'espace d'un côté, ses mises en place de l'autre

> ✅ **Bâti le 2026-12-24** sur `feat/folie-event-seating`, rien n'est déployé. Demandé par Hugo le même jour : « distinguer la structure de l'espace,
> meubles, zones, portes, de la pose des tables ». Contredit par `vitruve` le même
> jour, ses huit objections sont dans le texte. Il suit
> [`plan-des-salles.md`](plan-des-salles.md), qui décrit l'espace et son décor.

# Partie 1 — En simple

On dessine l'espace une fois, puis autant de **mises en place** qu'on veut.

```mermaid
flowchart LR
  E["L'espace<br/>murs, portes, meubles, zones<br/>jauge par défaut"] --> D["Mise en place<br/>« Dîner assis »"]
  E --> C["Mise en place<br/>« Cabaret »"]
  E --> V["Sans table"]
  D -->|"copie"| S["Le plan de la soirée"]
  C -->|"copie"| S
  V -->|"copie"| S
```

- **L'espace** garde son nom, sa taille, son décor et sa jauge par défaut. Il n'a plus de table.
- **Une mise en place** est un nom et des tables posées dans CET espace. Le décor s'y voit, il ne s'y
  change pas.
- **En ouvrant le plan d'une soirée**, ou en y ajoutant un espace, on choisit la mise en place, ou
  « sans table ». La soirée en prend une copie : la corriger ensuite ne change aucun plan ouvert.
- **Vos tables déjà dessinées sont gardées** : elles deviennent la mise en place « Mise en place de
  base » de leur espace.

**Si on change les murs** et qu'une table se retrouve dehors, l'enregistrement de l'espace est
refusé, en nommant la mise en place à corriger. Une table prise dans un nouveau bar, elle, s'avertit
pendant qu'on dessine : l'écran de l'espace peut montrer chaque mise en place en transparence.

**Sur un plan déjà ouvert**, on change la mise en place d'un espace tant que personne n'y est assis.

## Ce que Hugo doit trancher

| #   | Question                                     | Proposition                                                                                 |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Une mise en place a-t-elle sa propre jauge ? | **Pas dans ce lot** : la jauge reste celle de l'espace ; la mise en place montre ses places |

# Partie 2 — La technique

## 1. Ce qui existait avant, ouvert le 2026-12-24

| Fait                                                                                                  | Où                                     |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Les tables d'un espace sont une colonne `seating.room.tables` (JSONB), écrite avec le reste du dessin | `prisma/schema/seating.prisma`         |
| L'agrégat les tient : centre dans le sol, numéros uniques                                             | `room/domain/entities/seating-room.ts` |
| Deux gestes en prennent copie : ouvrir un plan, y ajouter un espace                                   | `plan/application/room-copier.ts`      |
| `seating` n'a jamais été déployé : ni table, ni donnée en production                                  | `plan-mise-en-ligne.md`, étape 1       |

## 2. Le modèle

`seating.setup` : `id`, `room_id` (clé étrangère vers `room`, même schéma, `RESTRICT`), `name`,
`tables` JSONB, `archived_at`, `version`. Le lieu n'est pas recopié : il se lit sur l'espace.

`SeatingSetup` est un agrégat à part, pas une liste dans `SeatingRoom` : deux personnes corrigent
deux mises en place sans se gêner. **Une seule règle les lie : le centre de chaque table est dans le
sol de l'espace.** Elle vit dans le domaine, jamais dans un handler :

| Geste                                 | Verrou                          | Qui refuse, et quoi                                                                                                             |
| ------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Dessiner une mise en place            | l'espace                        | `SeatingSetup.draw(…, room)` : une table hors du sol, un nom vide, un espace archivé                                            |
| Corriger, remettre en service         | l'espace, puis la mise en place | la même règle ; une archivée se corrige, sinon un espace rétréci la bloquerait pour toujours                                    |
| Archiver                              | l'espace, puis la mise en place | rien                                                                                                                            |
| Corriger l'espace                     | l'espace                        | `SeatingRoom.correct(…, setups)`, qui reçoit celles en service : « La mise en place « Cabaret » a des tables hors de l'espace » |
| Copier dans un plan                   | aucun                           | `SeatingRoom.copyWith(setup)` : archivé, d'un autre espace, ou hors du sol si l'un des deux a changé entre les deux lectures    |
| Changer la mise en place dans un plan | le plan                         | `SeatingPlan.layOut` : quelqu'un est assis à une table qui partirait                                                            |

Toujours l'espace avant la mise en place : pas d'interblocage. `rehydrate` ne revérifie pas le sol :
une archivée hors du sol se lit et se corrige. Un nom est unique par espace, parmi celles en service
(index partiel).

## 3. La migration

`20270103180000`, un seul passage, possible parce que rien n'est déployé (§ 1) :

1. créer `seating.setup` ;
2. pour chaque espace dont `tables` n'est pas vide, archivé compris, créer « Mise en place de base » :
   mêmes tables, `id` = celui de l'espace (unique dans la table neuve, et le SQL n'invente pas
   d'identifiant), `version` 1, en service ;
3. retirer `seating.room.tables` ;
4. donner `setupId: null` aux espaces des plans déjà ouverts : on ne sait pas d'où ils viennent.

**Retour arrière** : rajouter la colonne avec `[]` par défaut, y recopier la mise en place d'`id`
égal à celui de l'espace **seulement si elle est en service** (en service, elle tient dans le sol, ce
que l'ancien code exige), retirer `setup`. Les autres seraient perdues : les sauvegarder avant. 🔴 Si `feat/folie-event` partait en production sans ce lot, le retrait de la
colonne redeviendrait un geste en trois déploiements.

## 4. Les contrats et les routes

- `SeatingRoomView` et ses deux payloads perdent `tables`. La vue gagne `setups`, **avec leurs
  tables**, celles en service : l'écran compte les places et avertit sans autre lecture.
- `SeatingSetupView` : `id`, `roomId`, `name`, `tables`, `archived`, `version`.
- `OpenSeatingPlanPayload` et `AddSeatingSpacePayload` gagnent `setupId`, `null` : sans table. Un
  `setupId` sans espace se refuse. `SeatingPlanSpaceView` le garde : on sait d'où vient la soirée.
- Routes : `GET|POST /seating/rooms/:id/setups` (archivées comprises), `GET|PUT /seating/setups/:id`,
  `POST /seating/setups/:id/archive|restore`,
  `PUT /seating/plans/:type/:id/spaces/:number/setup`. Le mur est celui du lieu ; ailleurs, 404.
- Journal : `seating_setup.{drawn,corrected,archived,restored}` avec tables et places, sans le nom ;
  `seating_room.*` perd ces deux nombres, qui n'y voudraient plus rien dire (jamais déployé) ;
  `seating_plan.{opened,space_added}` gagnent `setupId` ; `seating_plan.space_laid_out` est neuf.

## 5. Les écrans

- **La page d'un espace** a deux onglets : « La structure » (le dessin d'aujourd'hui, sans la
  bibliothèque de tables) et « Mises en place » (la liste, et « Nouvelle mise en place »). La structure
  montre au choix une mise en place en transparence, et ses alertes portent sur toutes.
- **La page d'une mise en place** : son nom, l'espace dessous, figé, et la bibliothèque de tables.
  Annuler, rétablir et l'avertissement en quittant, comme pour l'espace.
- **Dupliquer une mise en place** : « Cabaret » se fait souvent en retouchant « Dîner assis ».
- **Ouvrir un plan** : l'espace, puis sa mise en place. Une seule en service : elle est proposée.
- **Ajouter un espace à une soirée** : la bibliothèque montre un élément par mise en place, et un
  « sans table », rangés par espace ; tous disparaissent quand l'espace est posé.
- **Choisir un espace dans le plan** montre sa mise en place, et permet d'en changer.
- **La liste des espaces d'un lieu** dit combien de mises en place chacun a, plus ses tables.

## 6. Les limites

- Un plan ouvert avant ce lot, ou venu d'une mise en place archivée depuis, garde ses tables ;
  l'écran ne nomme pas d'où elles viennent.
- Un espace archivé dans le lieu ne propose plus ses mises en place aux soirées où il est déjà posé.
- Un espace du lieu agrandi après l'ouverture d'un plan : une mise en place redessinée peut ne plus
  tenir dans la copie. Le geste se refuse et le dit ; retirer l'espace, puis le reposer.
- La reprise des données n'a pas de test automatique : jouée à la main, retour arrière compris.
