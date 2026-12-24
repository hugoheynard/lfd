# Les allergènes sortent du référentiel — le plan

> 🟨 **L'étape 1 est en production (2026-12-23). L'étape 2 est en cours**, demandée par
> Hugo le même jour : ses passages 1 et 2 sur quatre sont en production, le passage 3 bâti
> sur `dev`. L'étape 3 n'est pas bâtie. Le § 4 décrit l'état d'avant l'étape 1. Décidé par
> Hugo le 2026-12-22 : la liste
> des allergènes devient un bloc à part, parce qu'elle a deux usages — les fiches
> produit, et les convives du plan de table (branche `feat/folie-event`).
> Ce chantier touche la production ; il se fait sur `dev`. Contredit par `vitruve` le
> même jour, ses neuf points sont intégrés.

# Partie 1 — En simple

## 1. Ce qui change, ce qui ne change pas

```mermaid
flowchart LR
  A["Bloc allergens<br/>la liste et ses règles"]
  P["Référentiel<br/>ce que contient un produit"] -->|"lit la liste"| A
  S["Plan de table<br/>ce que craint un convive"] -->|"lit la liste"| A
  A -.->|"la liste a changé"| P
```

| Part dans `allergens`                       | Reste au référentiel                                 |
| ------------------------------------------- | ---------------------------------------------------- |
| catégories, allergènes, libellés, archivage | les allergènes d'un produit, d'un ingrédient         |
| le verrou des mentions officielles          | la matrice, les mentions d'étiquette, la propagation |
| les neuf gestes de l'écran « Allergènes »   | la réémission du catalogue vers la boutique          |

**L'équipe ne voit rien changer** : même écran, même adresse, même droit, mêmes
messages. **La boutique non plus** : les mentions servies aux clients sont les mêmes,
au caractère près.

## 2. Trois étapes, dans cet ordre

| Étape | Ce qu'on fait                                                           | Risque                              | Nécessaire au plan de table |
| ----- | ----------------------------------------------------------------------- | ----------------------------------- | --------------------------- |
| **1** | le code change de maison, les données ne bougent pas                    | faible : on revient au code d'avant | **oui**                     |
| **2** | l'ingrédient retient le **code** de l'allergène, plus un lien           | moyen : quatre déploiements         | non                         |
| **3** | les deux tables passent dans leur propre schéma ; **demande l'étape 2** | moyen : deux déploiements           | non                         |

Les étapes 2 et 3 rendent le bloc vraiment indépendant ; elles
n'apportent rien que l'équipe ou un client puisse voir.

## 3. Ce que Hugo doit trancher

| #   | Question                                                             | Proposition                                                                           |
| --- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1   | S'arrêter après l'étape 1 ?                                          | **tranché le 2026-12-23** : non, l'étape 2 se fait                                    |
| 2   | L'écran « Allergènes » reste-t-il dans les réglages du référentiel ? | oui : c'est là que l'équipe le cherche                                                |
| 3   | Qui règle la liste ? Un droit à part ?                               | non : le droit actuel du catalogue (`pim_catalog`), tant qu'une seule équipe la tient |

---

# Partie 2 — La technique

## 4. L'existant, ouvert le 2026-12-22

`apps/lfd-api/src/pim/reference/allergens/` tient déjà ses quatre couches. Ce qui le
rattache au référentiel :

| Lien                                                                                                         | Où                                                                                                    | À l'étape 1                                                   |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| 🔴 **Sept gestes sur neuf réémettent tout le catalogue**, après leur transaction                             | `CatalogReemission.everything()`, sauf les deux créations                                             | un canal retour que le référentiel implémente (§ 5.2)         |
| Le catalogue de saisie se sert sous le numéro `pim`                                                          | `read-allergen-reference.ts`, par `PimContents`                                                       | cette lecture **reste** au référentiel                        |
| Ses neuf faits vivent dans `PIM_EVENTS`                                                                      | `pim/journal/pim-journal.ts`                                                                          | un `AllergensJournal`, comme `media/journal/media-journal.ts` |
| Il lit la base par `PimPrismaService`                                                                        | `pim/database/pim-prisma.service.ts`                                                                  | une surface énumérée à lui, deux modèles                      |
| Deux aides partagées                                                                                         | `pim/shared/assert-free.ts`, `pim/shared/json-readers.ts`                                             | `platform/i18n/` pour le texte ; la première se recopie       |
| 25 fichiers du référentiel l'importent, et 12 suites de tests (comptés en résolvant les chemins, pas au nom) | matrice, fiche réglementaire, création de fiche, ingrédients, faits vers la boutique, cinq modules    | ils passent au canal (§ 5.1)                                  |
| 🔴 Trois adaptateurs des ingrédients lisent `allergen_entry.code` **par la relation Prisma**                 | `prisma-cited-allergens.reader`, `prisma-ingredient-citations.reader`, `prisma-ingredient.repository` | dette déclarée jusqu'à l'étape 2 (§ 5.4)                      |
| Une clé étrangère : `ingredient_allergen.entry_id → allergen_entry`                                          | `prisma/schema/pim/regulatory-sheet.prisma`                                                           | déclarée dans `prisma-model-ownership-debt.json`              |
| Des déclencheurs font avancer le numéro `pim` à chaque écriture des deux tables                              | migration `20261112210000_le_journal_du_referentiel`                                                  | inchangés                                                     |
| Deux déclencheurs gèlent les lignes officielles                                                              | migration `20260902120000_referentiel_allergenes`                                                     | inchangés                                                     |

`allergen-projection.ts` et `allergen-reference.ts` n'ont **plus aucun appelant hors
des tests** ; `allergen-mapping.ts` ne donne plus que le type `IncoCategory` et la liste
témoin de l'e2e. Ils suivent le bloc sans être retouchés : les retirer est un autre sujet.

## 5. L'étape 1 — le code

### 5.1 Le bloc et son canal

`apps/lfd-api/src/allergens/`, qui n'importe que `staff` et `platform`. Il **déclare et
tient lui-même** `allergens/channels/choices/` :

- `AllergenCatalogueReader` : l'actuel port **tel quel**, `knownCodes` compris, avec ses
  vues et le type `IncoCategory` ;
- `AllergenEntryIdsReader` : code → identifiant, jusqu'à l'étape 2.

Les deux appelants de `knownCodes` lisent aussi la liste entière : le séparer ne servirait
personne aujourd'hui. Il se séparera le jour où un lecteur ne voudra que les codes.

Le canal publie aussi un **double de lecture**, sous `channels/choices/__tests__/` : cinq
suites du référentiel montent aujourd'hui `in-memory-allergens.ts`, et la porte des
frontières lit aussi les tests.

`declaration-support.ts` importe aussi `ArchivedAllergenDeclaredError` : elle refuse une
**fiche** qui cite un allergène retiré. Elle passe au référentiel, avec son code d'erreur.

**Restent au référentiel** `IncoProjector` et `AllergenNaming` : ils disent ce qui
s'imprime sur une **étiquette**, à partir de la liste. Un convive n'a pas d'étiquette.
Ils passent dans `pim/catalogue/shared/domain/`, seule part que la matrice et le canal de la
boutique ont le droit de lire ; `ReadAllergenReferenceHandler` va dans
`pim/catalogue/shared/application/`.

`appBootstrap/wiring/allergens/` relie les deux ports, dans un module `@Global`, comme
`cited-allergens-feed.module.ts`. Aucun module de `pim/` n'importe `AllergensModule`.

### 5.2 Le canal retour : « la liste a changé »

Le bloc déclare `allergens/channels/followers/`, une classe abstraite :

```ts
export abstract class AllergenListFollower {
  /** Appelé APRÈS la transaction du geste, jamais dedans. */
  abstract listChanged(): Promise<void>;
}
```

Le référentiel l'implémente par `CatalogReemission.everything()`. **L'ordre, le moment et
les erreurs sont ceux d'aujourd'hui** : après la validation, une fiche en échec n'arrête
pas les autres ; une famille en échec, ou les règles en échec après les fiches, remontent à
l'écran. Un arrêt du serveur entre la validation et la réémission la perd : c'est déjà le
cas, et « réémettre tout » la rattrape.

Un fait durable serait plus conforme (`durable-cross-block` vise les abonnés du bus),
mais il **changerait ce que voit l'équipe** : un échec deviendrait muet. Ce n'est pas le
moment ; un appel direct par un port n'a pas ce défaut.

### 5.3 Ce qui ne bouge pas, et comment on le garantit

- **Les adresses** `/pim/allergens` et `/pim/reference/allergens`. `RouterModule` donne le
  préfixe `pim` au module depuis la racine, puisque `PimModule` ne le connaît plus.
- **Le droit** `pim_catalog`, **les codes d'erreur** `catalogue.allergen_*`, **les noms
  des faits** `allergen_category.*` et `allergen_entry.*` : des valeurs déjà écrites ou
  déjà lues.
- **Les contrats** restent dans `@lfd/pim-contracts` : un paquet n'est pas un bloc, et le
  front les lit.
- **Aucune migration.** Les tables restent dans le schéma `pim`, écrites par un autre
  bloc ; `delivery` a vécu ainsi dans `production` avant son propre schéma.

### 5.4 Les portes, armées AVANT le déménagement

Un dossier qu'une porte ne nomme pas est ignoré, pas refusé.

| Porte                                           | Ce qu'on y écrit                                                                                                                                                                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `context-boundaries`, et `CLAUDE.md` § 3        | le bloc `allergens` ; `pim → allergens` par `allergens/channels/` ; `allergens → pim` interdit                                                                                                                                       |
| `prisma-model-ownership`                        | `allergens` dans `BLOCKS`, **et** les deux modèles dans `declaredOwners`, avec leur relation (`entry`) : sans elle, les trois lectures par relation resteraient invisibles. La clé étrangère et ces trois fichiers, datés et motivés |
| 🔴 `journal-tracked`                            | une zone `allergens` avec `AllergensJournal` : ses zones sont une liste en dur, et sans elle les neuf gestes ne seraient plus contrôlés, porte verte                                                                                 |
| `pim-subcontexts`                               | `allergens` quitte la liste des référentiels                                                                                                                                                                                         |
| `pim-versioned-tables.spec.ts`                  | les deux adaptateurs changent de chemin : la spec les cherche sous `src/pim/`                                                                                                                                                        |
| la table des schémas de `schema-ops.counter.ts` | rien : elle range par schéma Postgres, qui ne change pas                                                                                                                                                                             |

Le nom de relation `entry` est trop courant : la porte accusait la lecture du journal
comptable. La déclaration porte donc aussi `through`, la relation par laquelle on y arrive
(`allergens`).

En A1.1, les adaptateurs sont encore sous `pim/` alors que leurs tables sont promises à
`allergens` : ils s'inscrivent en dette, et en sortent en A1.3. La porte refuse aussi bien
un oubli qu'une dette périmée.

`pim-subcontexts.test.mjs` cite des chemins fictifs sous `allergens/` : à adapter.

### 5.5 Les sous-lots

| Lot  | Contenu                                                                                                                                            | Preuve                                                                                     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A1.0 | un e2e témoin : les réponses des deux adresses, une fiche émise et la matrice, figées                                                              | il passe **avant** toute modification                                                      |
| A1.1 | les portes et la matrice, sur un bloc encore vide                                                                                                  | `pnpm lint:gates`                                                                          |
| A1.2 | `IncoProjector`, `AllergenNaming` et la lecture de saisie passent à `pim/catalogue/shared/`                                                        | suites existantes ; celle des deux lectures se coupe en deux, une moitié part avec le bloc |
| A1.3 | le déménagement, les canaux et leurs doubles, le journal et le sien, le branchement                                                                | le témoin, et `pim-allergens.e2e-spec.ts` inchangé hors imports                            |
| A1.4 | la doc : tout ce que rend `grep -rlE 'reference/allergens\|pim/allergens/' documentation`, en triant le code (à repointer) de la route (inchangée) | `doc-references`                                                                           |

Un seul déploiement. **Retour arrière : redéployer le code d'avant.**

## 6. L'étape 2 — l'ingrédient retient un code

Une fiche produit garde déjà des **codes** (`variant_allergens`) ; seul l'ingrédient garde
un identifiant de ligne. Le code est une identité qui ne change pas.

La migration passe **avant** le nouveau code : à chaque déploiement, l'ancien binaire doit
encore pouvoir enregistrer un ingrédient. D'où quatre passages.

**Passage 1 ✅ en production** (`20261228160000_l_ingredient_retient_le_code_de_l_allergene`).
**Passage 2 ✅ en production** (`20261229090000_l_ingredient_se_lit_par_le_code_de_l_allergene`).
**Passage 3 ✅ en production** (`20261229130000_l_ingredient_se_designe_par_le_code_de_l_allergene`).
🔴 **Un passage par déploiement, une fois le précédent en service** : l'ancien binaire sert
encore pendant la migration du suivant.

| #   | Migration                                                                                                      | Code                                                      |
| --- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1   | `entry_code`, nullable, rempli depuis `entry_id`                                                               | écrit les deux, lit `entry_id`                            |
| 2   | **remplit à nouveau** les lignes écrites par l'ancien binaire pendant le 1, puis rend `entry_code` obligatoire | lit `entry_code`, écrit encore les deux                   |
| 3   | clé primaire `(ingredient_id, entry_code)` ; `entry_id` devient nullable                                       | cesse d'écrire `entry_id` ; `AllergenEntryIdsReader` part |
| 4   | `entry_id` et sa clé étrangère partent                                                                         | rien : plus personne ne lit la colonne                    |

Les trois lectures par relation disparaissent au passage 2. Au passage 2, on revient au
code **du passage 1** sans rien perdre ; un code plus ancien n'enregistrerait plus un
allergène d'ingrédient, faute d'écrire la colonne, et demande d'abord un `DROP NOT NULL`.
Au passage 3, on revient au code
**du passage 2** sans migration : il ne lit que le code. Revenir plus loin demande d'abord de
remplir `entry_id` (le SQL est en tête de la migration). Après le 4, revenir demande une
migration.

**Le code d'un allergène maison est gelé en base** par `allergen_entry_code_lock`, posé au
passage 1 : aucun geste ne le change, et il devient la clé. Celui d'un allergène officiel
l'est par le verrou des lignes officielles.

**Ce qu'on perd**, dès le passage 3 pour les lignes neuves : la base ne refusera plus un code inconnu, ni l'effacement d'un allergène
cité. Le premier est déjà refusé par le geste ; le second n'a aucun geste.

## 7. L'étape 3 — les tables dans leur schéma

**Pas avant l'étape 2** : la clé étrangère des ingrédients traverserait deux schémas.

Deux précédents, `20260930140000_la_livraison_a_son_schema` et, plus récent,
`20261203110000_la_societe_dans_son_schema`, qui vérifie en fin de migration que tout est en
place : `ALTER TABLE … SET SCHEMA`
ne réécrit aucune ligne ; contraintes, index et déclencheurs suivent.

1. **Déplacer** vers `allergens`, avec deux **vues** `pim.allergen_category` et
   `pim.allergen_entry` pour l'ancien binaire, qui sert encore quelques secondes.
   `lock_timeout` court : mieux vaut échouer que faire attendre.
2. **Retirer les vues** au déploiement suivant.

**Trois gardes à adapter dans le même commit** : `test/pim-changes.e2e-spec.ts`,
`PIM_VERSIONED_TABLES` et `pim-versioned-tables.spec.ts` supposent toutes les tables dans le
schéma `pim`.

**Deux points à concevoir avant de bâtir cette étape :**

- les deux fonctions de gel vivent dans le schéma `pim`, et le runbook dicte leurs noms
  pour corriger une ligne officielle : il se réécrit **dans le même commit** ;
- le déclencheur du numéro `pim` ferait écrire une table d'`allergens` dans une table du
  référentiel. `AllergenListFollower` gagnerait alors un second moment, **dans** la
  transaction, où le référentiel avance lui-même son numéro.

## 8. Les tests

- **Témoin** (A1.0) : réponses identiques avant et après, dans les trois langues.
- **Chaque geste réémet, une fois, après sa transaction** : les sept ; les deux créations,
  jamais ; un geste rejoué à l'identique, jamais.
- **Une famille en échec, et les règles en échec,** remontent toujours à l'écran.
- **Le numéro `pim`** avance quand un libellé change : une fiche en cache se relit.
- **Le verrou officiel** : `pim-allergens.e2e-spec.ts`, inchangé hors imports.
- **Étape 2** : un ingrédient lu avant, pendant et après la bascule rend les mêmes codes ;
  à chaque passage, le geste de l'ancien code s'enregistre encore sur la base migrée.
