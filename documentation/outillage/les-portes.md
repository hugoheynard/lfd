# Les portes du dépôt

## En bref

Une **porte** est un petit script qui lit le dépôt et refuse ce qu'une règle
interdit : un prix fabriqué hors de sa porte, une adresse e-mail dans un
journal, un import qui traverse une frontière. Elles tournent toutes en CI
(`pnpm lint:gates`), au `pre-push`, et une par une à la demande
(`pnpm gate <nom>`).

Quand une porte est rouge, la sortie a toujours la même forme :

```
✗ price-door

  apps/lfd-api/src/lafoliecoffee/orders/x.ts:3  importe un rouage du prix (1×)

  Un prix se demande par `Pricer.load(…)` …          ← la porte : le cas

  ↳ règle    : Un prix se demande par la porte `Pricer.load`, pas par ses rouages.
  ↳ doc      : documentation/…                        ← le lanceur : pourquoi
  ↳ relancer : pnpm gate price-door                   ← et comment rejouer
```

- **la porte dit OÙ** : `chemin:ligne`, cliquable dans l'éditeur et le
  terminal ;
- **le lanceur dit POURQUOI et COMMENT** : la règle (`holds`), la doc qui la
  fonde (`doc`), la commande pour relancer — tirés du catalogue, donc
  identiques d'une porte à l'autre ;
- **en CI**, chaque endroit devient une annotation GitHub posée sur la ligne,
  et chaque porte rouge une annotation en tête du run.

## Les familles

`pnpm gate --list` donne la liste complète avec ce que chacune tient ; la voici
rangée par ce qu'elle protège.

| Famille                      | Portes                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Argent et prix               | money-units, price-door, price-pipeline, dated-decisions, typical-buyer, catalogue-authority, front-money-reads, pricing-snapshot-scope, card-accounts, order-deadline-door, orderable-door                                                                                                                                                                       |
| Frontières d'architecture    | context-boundaries, prisma-model-ownership, cross-schema-join, durable-cross-block, database-clients, import-cycles, controller-buses, handler-per-file, production-subcontexts, pim-subcontexts, pim-table-owners, pim-file-size, pim-data-neutral, company-role-readers, delivery-note-version-readers, day-version-door, catalogue-door, context-keyed-readers |
| Sécurité et RGPD             | subject-readers, auth0-id-readers, rgpd-staff, log-no-email, mail-key-no-pii, export-key-guard, company-archived-views, no-role-grants-in-migrations, cache-control, internal-objects-door                                                                                                                                                                        |
| Fiabilité des écritures      | write-idempotence, front-intent-keys, intent-key-gestures, events-tracked, journal-tracked, network-outside-transaction, sku-never-recycled, withdrawn-filter                                                                                                                                                                                                     |
| E-mails                      | mail-through-block, mail-receipt-admitted, mail-status-honest, mail-subject-declared, mail-attachment-by-reference                                                                                                                                                                                                                                                |
| Cache                        | cache-stamps, shelf-writes, shelf-changes-after-commit, context-version-columns, no-shelf-literals                                                                                                                                                                                                                                                                |
| Temps                        | clock-port, business-day, test-dates                                                                                                                                                                                                                                                                                                                              |
| Base et déploiement          | schema-drift, prisma-schema-layout, container-start, deployed-app-files, catalog-shared-deps, workflows, no-direct-env, runtime-keys, prod-dependencies                                                                                                                                                                                                           |
| Qualité du code et des tests | no-type-escapes, code-language, tests-colocated, spec-types, spec-http-offline, e2e-durations                                                                                                                                                                                                                                                                     |
| Front et fold                | fold-tokens, fold-unknown-attributes, fold-typography, router-links, api-types, copy-labels-coverage, route-access-table                                                                                                                                                                                                                                          |
| Documentation et générés     | doc-references, doc-substance, doc-orphans, mermaid, no-stale-commands, former-channel-name, shop-copy-digest, mail-copy-digest, rgaa-digest, pdf-specimens                                                                                                                                                                                                       |
| Les portes elles-mêmes       | gate-quality                                                                                                                                                                                                                                                                                                                                                      |

## Partie technique

### Le catalogue

`lint/lint-backend.json` déclare chaque porte : `name`, `script` (ou
`command`), `holds` (la règle en une phrase), `since`, `doc` (la doc qui la
fonde), `watch` (ce qu'elle lit, pour `pnpm lint:watch`), et `database` pour
celles qui demandent un Postgres. Le lanceur `lint/run.mjs` refuse un
catalogue incomplet, un `doc` qui ne mène à aucun fichier, et un compte du
§ 10 de `CLAUDE.md` qui ne dit plus la liste.

### La sortie commune : `dev-toolbox/gates/lib/report.mjs`

- `FAIL` / `OK` : ✗ et ✓, les seuls symboles ;
- `flag({ file, line, column?, message })` : écrit `  chemin:ligne  message`
  sur stderr et, si `GITHUB_ACTIONS=true`, l'annotation `::error file=…,line=…::` ;
- `located(file, line)` et `lineAt(text, index)` pour fabriquer l'endroit.

Pour garder des lignes justes, une porte qui retire les commentaires avant de
détecter les **remplace par des blancs** en gardant les sauts de ligne.

### La porte des portes : `gate-quality`

`dev-toolbox/gates/gate-quality.mjs` tient le format :

1. aucune autre croix ni coche que ✗ et ✓, dans les portes et dans `lib/` ;
2. chaque entrée du catalogue nomme sa `doc` ;
3. chaque script importe `dev-toolbox/gates/lib/report.mjs` et signale par `flag()` ;
4. chaque `flag({ … })` écrit en littéral nomme `line`, ou la ligne qui le
   précède dit pourquoi il n'y en a pas : `// sans ligne : <raison>` (une
   entrée de liste admise devenue inutile n'a pas d'endroit dans le code).

Il n'y a pas de dette : toutes les portes sont au format (2026-12-05), et
une porte neuve naît au format ou échoue.

### Les règles qui n'ont pas d'autre doc

Trois portes tiennent une règle qu'aucune doc d'état n'énonçait (relevé le
2026-12-05). Elles la disent ici, et leur `doc` pointe ce paragraphe.

- **`deployed-app-files` — une app conteneurisée ne déclare pas de `files`.**
  L'image de production est faite par `pnpm deploy`, qui ne copie que ce
  que `files` énumère quand il existe. Les clients Prisma sont générés dans
  `src/` : un `files` ajouté « pour faire propre » les ampute, le build
  passe, et le container meurt au démarrage. Les paquets de `packages/`,
  résolus par le workspace, gardent le droit au champ.
- **`router-links` — un lien absolu mène à une route qui existe.** Un
  `routerLink="/…"` ou un `router.navigate(["/…"])` mort ne casse ni la
  compilation ni les tests : il casse au clic. Les liens relatifs et les
  chemins calculés restent hors de portée.
- **`pim-data-neutral` — la couche modèle du référentiel front ignore les
  canaux.** Aucun fichier de `src/app/pim/data/` n'importe de
  `pim/channels/` ni de `pim/integration/` : un canal lit le catalogue, le
  catalogue ne décrit pas ses consommateurs. Les écrans, eux, peuvent
  afficher l'état d'un canal.

### Les portes tirées des échecs de CI

Le 2026-12-05, les trente derniers échecs de CI ont été relus un à un. La
moitié venait d'une règle que seule une spec tenait : visible en lisant le
code, elle ne se découvrait qu'en CI, huit minutes après le push. Quatre
portes la tiennent désormais en statique, et la spec reste en place.

- **`copy-labels-coverage` — un texte de la boutique a son libellé au
  back-office.** Chaque segment d'une clé du manifeste des textes a son
  libellé français dans le glossaire de l'écran « Textes de la boutique » ;
  sans lui, l'écran montre l'identifiant brut. Six runs tombés.
- **`route-access-table` — un écran du back-office est dans la table des
  droits.** Tout écran d'`app.routes.ts` figure dans `SCREENS` sous le droit
  qu'il annonce : un écran neuf sans ligne y serait ouvert sans que personne
  l'ait décidé. Trois runs.
- **`runtime-keys` — la configuration, le Worker, le déploiement et l'audit
  disent les mêmes variables.** Une variable lue mais jamais transmise vaut
  vide en production ; une variable transmise que personne ne lit est un
  secret qui traîne. Trois runs.
- **`prod-dependencies` — un paquet importé par l'API est une dépendance de
  production.** L'image ne contient que les `dependencies` : un paquet en
  `devDependencies` marche partout sauf en production, où l'API ne démarre
  pas (`pg`, 2026-12-05).
- **`write-idempotence` tient aussi la couverture du rejeu** : chaque route
  « par intention » a son scénario de rejeu, ou une ligne de dette. Quatre
  runs.

Ce qu'aucune porte ne voit : le budget de lectures du devis, les octets d'un
PDF, un gabarit Angular mal typé — il faut les exécuter.

### Après chaque écriture de Claude

`.claude/settings.json` branche `lint/claude-hook.mjs` en hook `PostToolUse`
sur `Edit|Write|MultiEdit` (décidé par Hugo le 2026-12-05, plutôt qu'au
pre-commit). Après chaque fichier écrit, il lance en arrière-plan les portes
qui le lisent — sans celles qui lisent tout le dépôt (`watch: ["**"]`),
celles qui demandent une base, et `spec-types` — et ne réveille Claude que
si l'une rougit, avec sa sortie. Une écriture neuve annule la passe en cours.
Un fichier du backend en concerne une soixantaine, une vingtaine de secondes
en parallèle ; l'écriture, elle, n'attend pas.

### Au push : les tests que le diff touche

Ce qu'aucune porte ne voit se teste au push vers `dev`, sur le seul diff
(`dev-toolbox/pre-push-tests.mjs`, branché dans `.githooks/pre-push` après les
portes et les typechecks) :

- **backend** : `jest --findRelatedTests` sur les sources changées — les
  specs qui les importent, même de loin (≈ 15 s) ;
- **fronts** : `ng test --include` sur les dossiers touchés, ou le premier
  dossier au-dessus qui porte des specs (≈ 50 s, compilation comprise) ;
- **budget de lectures du devis** : l'e2e `pricing-budget` quand le chiffrage
  ou le catalogue bouge, si le Postgres de dev tourne et qu'aucune autre
  chaîne e2e n'y est déjà.

Le build AOT et les suites complètes restent à la CI.
`LFD_PREPUSH_SKIP_TESTS=1 git push` les écarte pour un push.

### Ajouter une porte

1. le script dans `dev-toolbox/gates/`, qui signale par `flag()` avec la ligne ;
2. son test dans `dev-toolbox/__tests__/` ;
3. son entrée dans `lint/lint-backend.json`, `doc` comprise ;
4. le compte du § 10 de `CLAUDE.md`, et sa ligne dans le bandeau d'en-tête ;
5. sa ligne dans le tableau des familles ci-dessus.
