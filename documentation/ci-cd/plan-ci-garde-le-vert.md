# Plan — la CI garde ce qui est déjà vert

> 🟦 **C1 et C2 bâtis le 2026-12-27 : la CI affiche, elle ne saute rien de plus. C3 reste à décider.** Demandé par Hugo : « pourquoi relancer
> toute la CI au lieu de reprendre le lot cassé et la suite ».

## 1. En simple

Aujourd'hui, un seul morceau rouge fait tout recommencer : la CI se compare au
dernier commit **entièrement** vert. Demain, chaque domaine (API, back-office,
boutique…) se compare au dernier commit où **lui** était vert.

```mermaid
flowchart LR
  A[Commit 1 : captures du back-office rouges, API verte] --> B[Commit 2 : captures refaites]
  B --> C{Aujourd'hui}
  B --> D{Demain}
  C --> E[Tout le back-office ET toute l'API]
  D --> F[Le back-office seul]
```

## 2. Ce qui existe (ouvert le 2026-12-27)

- `dev-toolbox/ci/last-green-base.mjs` choisit **une** base : le dernier run
  entièrement vert, ancêtre de HEAD.
- `dev-toolbox/ci/affected.mjs` en déduit les domaines à lancer, par le graphe de
  turbo. Dans le doute, il lance tout.
- `ci-gate` accepte `success` et `skipped` ; le déploiement attend un run vert sur
  le SHA exact.
- Sur `dev`, un nouveau push annule le run en cours (`cancel-in-progress`).

**Mesuré** sur le run `52102312709` : 23 minutes environ, dont l'API pour
l'essentiel (20 éclats e2e, de 7 à 15 minutes chacun). Le back-office seul
tiendrait en 9 minutes environ (tests les plus longs : 7 min 35, après 49 s de
périmètre).

**Le 2026-12-27**, deux corrections ont tout relancé : les captures du back-office
(run `52089235886` : les 25 jobs de l'API étaient verts, tous refaits au suivant) et l'aperçu de la boutique.

## 3. La règle

**Un domaine est prouvé à un commit si un run de ce commit a TOUS ses jobs en
`success`.** Sa base est le plus récent, parmi les ancêtres de HEAD : ce commit, ou
le dernier run entièrement vert.

- 🔴 **`skipped` ne prouve rien** dans un run qui n'est pas entièrement vert : un
  job sauté par le périmètre et un job sauté parce que le run a été annulé
  peuvent porter le même mot.
- 🔴 **Le nombre de jobs compte** : l'API n'est prouvée qu'avec ses 20 éclats, ses
  3 lints, son typecheck et ses unitaires. Un éclat manquant, et rien n'est prouvé.
- **Le domaine entier, jamais un éclat** : le découpage des e2e suit les durées,
  l'éclat 8 d'un commit n'est pas celui d'un autre.
- **Dans le doute, tout se lance** : API GitHub muette, nom de job inconnu, aucune
  preuve ancêtre.
- Les portes du dépôt tournent toujours. Un fichier de la racine relance chaque
  domaine dont la preuve lui est antérieure.
- Une pull request ne change pas : sa base reste la branche visée.

## 4. Le bâti

| Lot | Contenu                                                                             |
| --- | ----------------------------------------------------------------------------------- |
| C1  | Un script neuf : une base par domaine, fonction pure et ses tests, sans la brancher |
| C2  | Le job « Périmètre » **affiche** ce qu'il ferait, et lance comme aujourd'hui        |
| C3  | Après une semaine sans écart injustifié, il décide                                  |

- `dev-toolbox/ci/area-bases.mjs` lit les jobs de chaque domaine dans `ci.yml` : pas
  de table recopiée. Une condition de périmètre illisible, et tout se lancerait.
- Le job « Périmètre » affiche la base de chaque domaine ; `ci-gate` avertit quand un
  domaine qui aurait été sauté est rouge. **C'est cet avertissement qu'on lit avant C3.**
  Un test instable le déclenche aussi : chaque cas se regarde.
- **Rejoué le 2026-12-27** sur le correctif des captures (`b57b1dd345`) : seul le
  back-office se serait lancé.
- Retour arrière : une ligne, revenir à la base unique.

## 5. Ce que ça ne règle pas

- **Un push annule le run en cours** : les domaines inachevés n'ont pas de preuve.
  C'est ce qui s'est passé pour l'API le 2026-12-27. Ne plus annuler sur `dev`
  ferait attendre le push suivant. À décider après C3, sur des mesures.
- **Les échecs évitables** : les tests liés au changement ne couvraient pas
  l'aperçu de la boutique ni les captures. Une vérification avant le push les
  aurait vus ; c'est un autre chantier.
