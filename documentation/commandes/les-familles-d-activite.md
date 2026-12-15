# Les familles d'activité, réglables — et le CA par activité

> 🟦 Bâti le 2026-12-15, sur `dev`, demandé par Hugo (« fais le réglage
> commun puis la carte »). Pas encore en production.

## 1. En deux mots

Un client pro est une société ; elle porte un **code NAF** (son activité,
résolu depuis le SIRET). Des dizaines de codes existent : on les **regroupe en
familles** — Restauration, Hôtellerie, Café-bar… — pour lire le CA et les
audiences en quelques parts lisibles.

Ces familles sont **un réglage**, un seul, lu par tous les écrans :

```
Réglages ▸ Commercial ▸ Familles d'activité          (on règle ici)
        │
        ├──► Analytics ▸ Chiffre d'affaires ▸ carte « Par activité »   (anneau, %, CA)
        └──► Analytics ▸ Audiences ▸ coupe « Activité »
```

Une famille = un nom + des débuts de code NAF (`56.1`, `56.30`…). Un code qui
ne tombe dans aucune famille compte en **« Autre activité »** ; une société
sans code, en **« Activité non renseignée »**. Ces deux cases ne se règlent pas :
elles disent ce que le réglage ne couvre pas.

**La règle qui ne plie pas : un code NAF tombe dans une seule famille.** Sinon
un même euro serait compté deux fois et les parts dépasseraient 100 %. L'écran
refuse donc deux familles qui se recouvrent (`56` et `56.10`).

Ce qui ne change pas : la liste des **NAF ciblés** du marché (Réglages ▸
Commercial ▸ Marchés) et le « CA par secteur » de Croissance. Ils servent à
compter le marché adressable par code postal, code par code ; c'est un autre
usage, et les fondre aurait cassé leurs comptages figés.

## 2. Partie technique

### 2.1 Le contexte `lafoliecoffee/activity-families/`

Un contexte neuf du commerce, aux quatre couches. Il possède la table et publie
sa lecture ; audiences et growth la lisent par son `index.ts`, jamais la table.

**L'agrégat `ActivityFamilyCatalog`** — tout le catalogue, parce que
l'invariant (« aucun recouvrement ») porte sur l'ensemble :

- `ActivityFamily` : `id` (clé stable), `label`, `prefixes: NafPrefix[]`.
- `NafPrefix` (value object) : normalisé sans espace ni point, en majuscules ;
  forme `^\d{2}(\d{1,2}[A-Z]?)?$` (`56`, `561`, `5610`, `5610A`). Refus :
  `InvalidNafPrefixError` (400), qui cite la saisie.
- Invariants, refus en `DomainError` (400) nommant les familles en cause :
  - libellé non vide, ≤ 60 caractères, unique sans casse ;
  - au moins un préfixe par famille ;
  - **aucun préfixe n'est le début d'un autre**, dans la même famille ou non
    (`OverlappingNafPrefixesError` : « 56 (Restauration) recouvre 56.10
    (Cafés) ») ;
  - au plus **10 familles** (l'anneau reste lisible ; deux cases fixes s'y
    ajoutent).
- `ActivityFamilyCatalog.replace(families)` : la seule écriture, la liste
  entière dans l'ordre de l'écran. Une famille absente de la nouvelle liste est
  **archivée**, pas effacée.
- `familyOf(nafCode)` : la famille d'un code tel que la base le porte, ou
  `"other"`, ou `"unknown"` pour un code vide. Pur.
- Cases fixes : `other` « Autre activité », `unknown` « Activité non
  renseignée ». Un `id` de famille ne peut pas prendre ces deux valeurs.

### 2.2 La table

`public.activity_families` — migration **additive** :

| colonne       | type          |                                  |
| ------------- | ------------- | -------------------------------- |
| `id`          | `text` PK     | clé stable ; ULID pour une neuve |
| `label`       | `text`        |                                  |
| `prefixes`    | `text[]`      | normalisés                       |
| `position`    | `int`         | ordre de l'écran                 |
| `archived_at` | `timestamptz` | null = active                    |
| `created_at`  | `timestamptz` |                                  |
| `updated_at`  | `timestamptz` |                                  |

La migration **sème** les quatre familles d'aujourd'hui, avec leurs clés
actuelles (`hospitality`, `restaurant`, `cafe_bar`, `food_retail`) : la coupe
« Activité » des audiences garde ses clés et ses chiffres le jour du
déploiement. Retour arrière : `DROP TABLE`, rien d'autre n'en dépend en base.

Le dépôt : `load(): ActivityFamilyCatalog` (actives, par `position`) et
`save(catalog)` dans une transaction — upsert des présentes, `archived_at` posé
sur les absentes. Une famille archivée réapparue sous le même `id` se
désarchive.

### 2.3 Les routes

`@AdminSurface("b2b_growth")`, comme les marchés :

- `GET /admin/activity-families` → `{ families: [{ id, label, prefixes }] }`.
- `PUT /admin/activity-families` ← `{ families: [{ id?, label, prefixes }] }` :
  sans `id`, une famille neuve — sauf si une famille active porte déjà ce nom,
  dont elle reprend la clé. Idempotent : rejoué, il pose le même état.
  Renvoie la liste relue.

Contrat dans `packages/contracts/backoffice/src/activity-families.ts`.

### 2.4 La lecture publiée

`ActivityFamiliesReading` (port étroit, déclaré et implémenté par le contexte,
exporté par son `index.ts`) : `catalog(): Promise<ActivityFamilyCatalog>`.

### 2.5 Audiences

`audienceDimensionRules(catalog)` (`audiences/domain/audience-dimensions.ts`) : la coupe `activity` a
pour cases les familles du catalogue, puis `other`, puis `unknown`. Le handler
du tableau lit le catalogue par `ActivityFamiliesReading`. Le libellé de la
case vide reste « Activité non renseignée ».

### 2.6 Le CA par activité

`RevenueReportView` porte :

```ts
readonly byActivity: readonly RevenueActivityShare[];
// RevenueActivityShare = RevenueShare<string> & { label: string }
```

- Assiette : les commandes du CA **portées par une société** (`company_id` non
  nul) — les particuliers n'ont pas de NAF. La carte le dit sous son titre, et
  son centre porte le **CA pro**, pas le total.
- Une requête (`activityTallies`) : `GROUP BY période, c.naf_code` sur
  `orders ⋈ companies`, même `revenueScope` que le reste. Le domaine replie les
  codes en familles avec `catalog.familyOf`, dans l'ordre du catalogue, puis
  `other`, puis `unknown`. Une famille sans vente sur les deux périodes est
  montrée à zéro (assiette stable).
- Le NAF lu est celui de la société **aujourd'hui** : une société qui change
  d'activité déplace son historique. Assumé — le NAF n'est pas figé sur la
  commande, et le figer demanderait une colonne et un rattrapage.

### 2.7 Le front

- **Réglages ▸ Commercial ▸ Familles d'activité** (`/reglages/commercial/familles-d-activite`,
  `b2b_growth:read` pour voir, écriture selon le droit) : une ligne par
  famille — nom, débuts de code en pastilles, monter/descendre, retirer — un
  bouton « Ajouter une famille », « Enregistrer ». Le refus du serveur
  s'affiche tel quel. Lien depuis l'écran Marchés.
- **Chiffre d'affaires** : la carte `app-revenue-share-card`
  « Par activité », centre = CA pro, sous-titre « Clients pros, d'après le code
  NAF de leur société ». La palette de l'anneau compte 12 couleurs.
- **Audiences** : les cases viennent du serveur.

## 3. Choix assumés

- **Écriture de la liste entière plutôt que geste par famille** : l'invariant
  porte sur l'ensemble ; un `PUT` du tout le vérifie d'un coup. Deux personnes
  qui enregistrent en même temps : la dernière gagne. Accepté pour un réglage
  rare.
- **Pas de lien avec les NAF ciblés du marché** (§ 1).
