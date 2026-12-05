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
| Base et déploiement          | schema-drift, prisma-schema-layout, container-start, deployed-app-files, catalog-shared-deps, workflows, no-direct-env                                                                                                                                                                                                                                            |
| Qualité du code et des tests | no-type-escapes, code-language, tests-colocated, spec-types, spec-http-offline, e2e-durations                                                                                                                                                                                                                                                                     |
| Front et fold                | fold-tokens, fold-unknown-attributes, fold-typography, router-links, api-types                                                                                                                                                                                                                                                                                    |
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
3. chaque script importe `./lib/report.mjs` et signale par `flag()` ;
4. chaque `flag({ … })` écrit en littéral nomme `line`, ou la ligne qui le
   précède dit pourquoi il n'y en a pas : `// sans ligne : <raison>` (une
   entrée de liste admise devenue inutile n'a pas d'endroit dans le code).

2 et 3 partent d'une dette comptée, `dev-toolbox/gates/gate-quality-debt.json`,
qui ne peut que décroître : une porte mise en règle qui reste inscrite échoue
aussi. Une porte neuve naît donc au format.

### Ajouter une porte

1. le script dans `dev-toolbox/gates/`, qui signale par `flag()` avec la ligne ;
2. son test dans `dev-toolbox/__tests__/` ;
3. son entrée dans `lint/lint-backend.json`, `doc` comprise ;
4. le compte du § 10 de `CLAUDE.md`, et sa ligne dans le bandeau d'en-tête ;
5. sa ligne dans le tableau des familles ci-dessus.
