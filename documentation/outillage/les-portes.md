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

| Famille                      | Portes                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Argent et prix               | money-units, price-door, price-pipeline, dated-decisions, typical-buyer, catalogue-authority, front-money-reads, pricing-snapshot-scope, card-accounts, order-deadline-door, orderable-door, order-lines-paid-or-prepared                                                                                                                                                                                                                                               |
| Frontières d'architecture    | context-boundaries, contracts-audiences, prisma-model-ownership, cross-schema-join, durable-cross-block, database-clients, import-cycles, controller-buses, query-schema, agent-reads, admin-surface-write-not-read, handler-per-file, production-subcontexts, folie-shop-subcontexts, pim-subcontexts, pim-table-owners, pim-file-size, pim-data-neutral, company-role-readers, delivery-note-version-readers, day-version-door, catalogue-door, context-keyed-readers |
| Sécurité et RGPD             | subject-readers, auth0-id-readers, rgpd-staff, sentry-privacy, log-no-email, mail-key-no-pii, export-key-guard, company-archived-views, no-role-grants-in-migrations, cache-control, internal-objects-door                                                                                                                                                                                                                                                              |
| Fiabilité des écritures      | write-idempotence, front-intent-keys, intent-key-gestures, events-tracked, journal-tracked, network-outside-transaction, sku-never-recycled, withdrawn-filter                                                                                                                                                                                                                                                                                                           |
| E-mails                      | mail-through-block, mail-receipt-admitted, mail-status-honest, mail-subject-declared, mail-attachment-by-reference                                                                                                                                                                                                                                                                                                                                                      |
| Cache                        | cache-stamps, shelf-writes, shelf-changes-after-commit, context-version-columns, no-shelf-literals                                                                                                                                                                                                                                                                                                                                                                      |
| Temps                        | clock-port, business-day, test-dates                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Base et déploiement          | schema-drift, prisma-schema-layout, container-start, deployed-app-files, catalog-shared-deps, workflows, no-direct-env, runtime-keys, prod-dependencies                                                                                                                                                                                                                                                                                                                 |
| Qualité du code et des tests | no-type-escapes, tolerant-search, light-images, code-language, tests-colocated, spec-types, spec-http-offline, e2e-durations                                                                                                                                                                                                                                                                                                                                            |
| Front et fold                | fold-tokens, fold-unknown-attributes, fold-typography, router-links, api-types, copy-labels-coverage, route-access-table, front-domain-imports                                                                                                                                                                                                                                                                                                                          |
| Documentation et générés     | doc-references, doc-substance, doc-orphans, mermaid, no-stale-commands, former-channel-name, shop-copy-digest, mail-copy-digest, rgaa-digest, pdf-specimens                                                                                                                                                                                                                                                                                                             |
| Les portes elles-mêmes       | gate-quality                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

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

### Les mécanismes que les portes nomment

Ce qu'il faut connaître pour sortir d'une porte rouge, quand son `holds` ne le
dit pas :

| Porte                          | Le mécanisme                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `network-outside-transaction`  | Tout adaptateur qui appelle le réseau (`fetch`, Stripe, stockage, Resend, Auth0, OSRM, BAN, web-push) pose `assertOutsideTransaction`, qui journalise (`NETWORK_IN_TRANSACTION=report`, le défaut) ou refuse (`enforce`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `intent-key-gestures`          | Un geste du staff qui envoie un e-mail porte la clé d'intention de l'écran : en-tête `Idempotency-Key`, champ obligatoire de la commande, lu par le contrôleur.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `write-idempotence`            | `@Idempotent` avec sa raison, ou `@IntentKey()` et un handler qui scelle son intention par `runSealed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `shelf-changes-after-commit`   | Le signal des rayons part par `DeferredShelfChanges` → `AfterCommit`, la file d'après validation, posée aussi sur une transaction directe.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `catalogue-door`               | Un fichier servi qui lit une table de l'instantané est le chargeur, un repli qu'un adaptateur `Snapshot*` enveloppe, ou un chemin hors du devis et du rayon inscrit avec sa raison.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `order-lines-paid-or-prepared` | Le cadeau d'une commande est dans `order_gifts`, à part de ses lignes : une lecture qui prépare la commande l'ajoute (`preparedLinesOf`), une lecture d'argent ou de statistique s'inscrit au payé, avec son nombre et sa raison.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mail-through-block`           | Hors du bloc `mail`, injecter `MAILER` ou `MAIL_TRANSPORT` échoue : on passe par la porte `Mail`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `mail-attachment-by-reference` | Une pièce jointe ne part plus en octets (`pdfBase64`) : le document envoyé est l'exemplaire gardé, rangé au stockage et joint par `pdfStored`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `internal-objects-door`        | `uncachedInternalCall` pour joindre, `withNoStore` pour répondre, chaque préfixe rejoué par le test du faux cache, et le Worker se compile avec la passerelle pure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `cache-stamps`                 | Le registre des sujets est `apps/lfd-api/src/platform/cache/cache-subjects.ts` ; un cache se crée par `StampedCaches` avec un sujet inscrit et une audience ; `lru-cache` ne s'importe que dans `platform/cache/`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `typical-buyer`                | L'acheteur « type » (un pro sans société, pour l'aperçu du staff) ne se fabrique que dans `pricing/application/price-grid-*`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `rgpd-staff`                   | Le registre est `documentation/legal/rgpd-registre.json` ; les durées de conservation pas encore décidées y sont comptées.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `mail-copy-digest`             | Le manifeste est `apps/lfd-api/src/mail/templates/copy/mail-copy-manifest.json` (chaque texte, ses variables permises et obligatoires) ; `pnpm tool mail-copy:digest` le régénère.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `tolerant-search`              | Le moteur est `packages/contracts/shared/src/text-search.ts` : `searchBy` filtre une liste (les exactes, sinon les approchées ; un numéro ne s'approche jamais), `searchProducts` (`@lfd/b2b-ui/search`) cherche et classe des articles. En base, on résout d'abord les textes qui répondent, puis on filtre dessus (`apps/lfd-api/src/media/infrastructure/label-candidates.ts`). Sur une grande table, on cherche d'abord exactement en SQL (`foldedText`), et on ne lit les noms pour les fautes que si rien ne répond (`order-search-names.ts`, `prisma-guest-list.reader.ts`). Un repli qui n'est pas une recherche s'inscrit dans `NOT_A_SEARCH` avec sa raison. 🔴 Elle ne voit pas les recherches en SQL qui replient les accents sans tolérer de faute : clients (`prisma-client.finder.ts`), ventes par produit (`prisma-product.finder.ts`), événements (`prisma-event-search.ts`). |
| `rgaa-digest`                  | La grille d'audit est `documentation/accessibilite/grille-audit-rgaa.json` ; `pnpm tool rgaa:digest` régénère le suivi.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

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

### Pourquoi chaque porte existe

`holds` dit la règle ; ce tableau dit ce qui arrive sans elle — la panne
qu'elle empêche, souvent une panne qu'aucun test ne voit. Les portes dont
la raison est déjà dite plus haut, ou évidente à la lecture de `holds`, n'y
figurent pas.

| Porte                                                                            | Ce qui arrive sans elle                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `business-day`                                                                   | Un jour converti en UTC tombe la veille à Paris une partie de l'année : une échéance, un prix daté ou une heure limite glisse d'un jour sans qu'un test d'été le voie.                                                                                                     |
| `price-pipeline`, `price-door`                                                   | Deux chemins pour fabriquer un prix finissent par donner deux prix ; le devis et la facture divergent.                                                                                                                                                                     |
| `dated-decisions`                                                                | Une décision de prix sans fenêtre se voit appliquer, par une lecture datée, les valeurs d'aujourd'hui — en silence.                                                                                                                                                        |
| `prisma-model-ownership`                                                         | Une frontière qu'on ne franchit qu'en SQL est franchie quand même : le graphe d'imports ne voit pas une classe qui interroge les tables d'un autre bloc. Une table que personne n'écrit n'a pas de propriétaire, et la porte se tait.                                      |
| `cross-schema-join`                                                              | Une requête qui joint deux schémas lie deux blocs par la base ; la liste des schémas est lue dans le `datasource`, jamais recopiée.                                                                                                                                        |
| `fold-unknown-attributes`                                                        | Un attribut inconnu sur un composant fold est du HTML valide : Angular l'ignore, le composant rend son défaut, et ni le typecheck, ni ESLint, ni le build AOT, ni les tests ne le disent.                                                                                  |
| `prisma-schema-layout`                                                           | Prisma ne regarde pas où vit un fichier : un modèle rangé sous `pim/` qui déclare `@@schema("public")` compile, la migration est juste, et l'arborescence ment.                                                                                                            |
| `spec-types`                                                                     | Les specs ont leur propre tsconfig, qu'un `tsc --noEmit` ordinaire ne lit pas : une spec mal typée ne se découvrait qu'en CI.                                                                                                                                              |
| `subject-readers`                                                                | Le `sub` d'une personne est un identifiant chez un tiers ; servi comme auteur ou affiché, il fuit hors de l'identité.                                                                                                                                                      |
| `auth0-id-readers`                                                               | Le même identifiant, une fois rangé en base, a déjà été écrit en clair dans un log de production.                                                                                                                                                                          |
| `no-shelf-literals`                                                              | Une table de rayons en dur a mis le catalogue pro en 500 le jour où le référentiel a créé une famille qu'elle ne connaissait pas.                                                                                                                                          |
| `no-role-grants-in-migrations`                                                   | Une migration qui accorde un droit passe outre l'écran qui les règle, et personne ne l'a décidé.                                                                                                                                                                           |
| `durable-cross-block`                                                            | Un abonné sur le bus en mémoire perd le fait au redémarrage, et deux blocs restent en désaccord sans que personne le sache — y compris un abonné de son bloc qui appelle un port qu'un autre bloc implémente.                                                              |
| `rgpd-staff`                                                                     | Une colonne absente du registre est une donnée personnelle qu'on n'aura pas annoncée à la personne (texte d'information du livreur).                                                                                                                                       |
| `shop-copy-digest`, `mail-copy-digest`, `rgaa-digest`                            | Un texte changé sans régénérer son recueil fait mentir le document que d'autres lisent à la place du code.                                                                                                                                                                 |
| `doc-orphans`                                                                    | Une doc qu'aucune autre ne cite ne se retrouve que si l'on connaît déjà son nom.                                                                                                                                                                                           |
| `former-channel-name`                                                            | Le nom de l'ancien canal de vente en ligne est sorti du dépôt, faits passés compris ; seules les migrations appliquées le portent encore.                                                                                                                                  |
| `pdf-specimens`                                                                  | Un PDF sans exemple sur la planche ne se relit qu'en production.                                                                                                                                                                                                           |
| `company-role-readers`                                                           | Une dizaine de lecteurs recopiaient la condition du rôle (propre, ou hérité du principal par ses sites) ; chaque copie oubliée était une fuite entre sites frères.                                                                                                         |
| `typical-buyer`                                                                  | L'acheteur « type » (un pro sans société, pour l'aperçu du staff) fabriqué ailleurs que dans l'export de grille publierait un prix ou une promotion réservés.                                                                                                              |
| `cache-control`                                                                  | Un cache partagé servirait la réponse d'un appelant à un autre. Le middleware pose `private, no-store` (identifié) ou `private, no-cache` (visiteur).                                                                                                                      |
| `container-start`                                                                | Un container qui intercepte ses sorties refuse de démarrer sans `ContainerProxy` ni `ctx.exports` : l'API coupée, et rien d'autre ne le voit.                                                                                                                              |
| `shelf-writes`                                                                   | Un écrivain qui oublie `ShelfChanges` laisse un rayon faux en cache, sans qu'aucun test ne rougisse.                                                                                                                                                                       |
| `shelf-changes-after-commit`                                                     | Un signal émis avant l'écriture fait recalculer le rayon sur l'état d'avant, et le garde.                                                                                                                                                                                  |
| `context-keyed-readers`                                                          | Une clé maison sur `ClientWorkspace` laissait voir, le temps d'une requête, l'espace d'où l'on venait.                                                                                                                                                                     |
| `context-version-columns`                                                        | Une colonne oubliée dans l'`UPDATE OF` du déclencheur sert un catalogue périmé sans le dire.                                                                                                                                                                               |
| `catalogue-door`                                                                 | Une lecture directe d'une table de l'instantané contourne le catalogue en mémoire.                                                                                                                                                                                         |
| `order-lines-paid-or-prepared`                                                   | Une lecture des lignes seules, dans un atelier ou sur un papier, oublierait le cadeau sans erreur : la commande partirait sans lui.                                                                                                                                        |
| `mail-through-block`, `mail-receipt-admitted`                                    | Un envoi hors du bloc `mail` échappe à l'outbox, au relancement et au suivi ; l'envoi immédiat (`sendAndAwaitReceipt`) n'est admis que là où il faut le reçu de Resend.                                                                                                    |
| `intent-key-gestures`, `mail-key-no-pii`                                         | Une clé tirée au hasard renvoie l'e-mail au rejeu ; une clé construite avec une adresse écrit une donnée personnelle hors du registre.                                                                                                                                     |
| `log-no-email`                                                                   | Un log de production est gardé hors du registre RGPD : la personne s'y désigne par son identifiant.                                                                                                                                                                        |
| `mail-attachment-by-reference`                                                   | Tout document envoyé est l'exemplaire gardé, rangé au stockage, pas des octets refaits pour l'envoi.                                                                                                                                                                       |
| `mail-status-honest`                                                             | Un `mailSent` tiré d'une simple demande ou du réglage du mailer affirme une remise qui n'a pas eu lieu.                                                                                                                                                                    |
| `mail-subject-declared`                                                          | Un sujet étalé ou en variable ne se relit pas : on ne sait plus de quoi parle un e-mail.                                                                                                                                                                                   |
| `card-accounts`                                                                  | Un compte au registre et absent du CHECK voit ses paiements refusés par la base au premier encaissement ; un compte admis et absent du registre laisse des paiements qu'aucun adaptateur ne relit.                                                                         |
| `write-idempotence`, `front-intent-keys`                                         | Un rejeu (double clic, réseau qui relance) refait l'écriture ; une clé tirée au clic rouvre le doublon que la route ferme.                                                                                                                                                 |
| `internal-objects-door`                                                          | Le cache d'un point d'entrée du Worker a resservi un « absent » à l'API sans que l'objet le voie.                                                                                                                                                                          |
| `network-outside-transaction`                                                    | Un appel au milieu d'une transaction peut agir pour une écriture qui sera annulée, partir deux fois quand la transaction expire, et tient une connexion du pool pendant tout l'appel. La garde journalise (`NETWORK_IN_TRANSACTION=report`, défaut) ou refuse (`enforce`). |
| `no-stale-commands`                                                              | Une commande retirée encore citée envoie le lecteur dans une impasse.                                                                                                                                                                                                      |
| `production-subcontexts`, `pim-subcontexts`, `pim-table-owners`, `pim-file-size` | Un sous-contexte qui lit les tables d'un autre, ou une flèche à rebours, défait le découpage sans qu'un import de bloc le trahisse.                                                                                                                                        |
| `folie-shop-subcontexts`                                                         | Le catalogue, les achats et le stock de la Folie Shop sont dans le même bloc : un raccourci de l'un dans les tables de l'autre ne se verrait ni à `context-boundaries` ni à `prisma-model-ownership`.                                                                      |
| `order-deadline-door`                                                            | « Trop tard ? » jugé à deux endroits finit par répondre deux choses.                                                                                                                                                                                                       |
| `front-domain-imports`                                                           | Au back-office, trente paires de dossiers s'importent dans les deux sens : aucune ne se déplace plus seule. `import-cycles` ne le voit pas, il juge des fichiers.                                                                                                          |
| `spec-http-offline`                                                              | Sans `provideHttpClientTesting()`, l'API de dev, quand elle tourne, répond à la place de la fixture : quatorze tests rouges en local, verts en CI.                                                                                                                         |
| `orderable-door`                                                                 | Un lecteur qui compare `reservation === "other"` à la main ignore la carte du site, et vend au sous-compte ce que son principal lui a fermé.                                                                                                                               |
| `workflows`                                                                      | Un workflow n'est lu que par GitHub : une faute s'y découvre au lancement.                                                                                                                                                                                                 |
| `company-archived-views`                                                         | Un compte supprimé réapparaîtrait dans les vues du staff.                                                                                                                                                                                                                  |
| `schema-drift`                                                                   | Une `onDelete` oubliée ou un nom de contrainte périmé fait proposer à la prochaine migration de « corriger » la base, qui avait raison. Elle demande un Postgres : en CI, elle tourne dans le premier éclat des e2e.                                                       |
| `export-key-guard`                                                               | Posée ailleurs, la garde ouvrirait une route à la clé de la Direction, et à quiconque la lui aurait volée.                                                                                                                                                                 |
| `delivery-note-version-readers`                                                  | La facture et « livré = Σ des BL » lisent le bon courant ; une version figée lue à sa place facturerait l'ancien état.                                                                                                                                                     |
| `cache-stamps`                                                                   | Un cache sans déclencheur accordé sert une donnée périmée ; un cache fait main échappe à l'audience et à la purge.                                                                                                                                                         |
| `sentry-privacy`                                                                 | Un second branchement de Sentry, ou un nom ajouté à une erreur, enverrait des données de clients à un tiers sans qu'aucun test ne rougisse.                                                                                                                                |
| `database-clients`                                                               | Un second client écrirait sans que le signal d'écriture des caches le voie.                                                                                                                                                                                                |
| `pricing-snapshot-scope`                                                         | Un devis qui oublie le catalogue en mémoire reste juste, coûte plus cher en lectures, et aucun test ne rougit.                                                                                                                                                             |
| `clock-port`                                                                     | Quatre sites de temps métier lisaient le mur ; sans port, la logique temporelle est intestable. Ses dérogations (adaptateur, ingress, sondes de latence, log, cache de jeton) portent leur raison.                                                                         |
| `controller-buses`                                                               | Une route qui appelle un dépôt en direct n'a pas de cas d'usage nommé : elle ne se teste qu'à travers HTTP et se réécrit au prochain besoin.                                                                                                                               |
| `query-schema`                                                                   | Un filtre sans schéma mal écrit est ignoré : la route rend la liste entière, et l'appelant la prend pour le résultat filtré.                                                                                                                                               |
| `agent-reads`                                                                    | L'agent choisit une lecture sur sa phrase `@AgentRead` : sans elle, il essaie au hasard. Et un `GET` se rejoue et s'essaie : s'il trace, il inscrit des gestes que personne n'a faits.                                                                                     |
| `admin-surface-write-not-read`                                                   | Sur une surface en bascule, une permission explicite remplace l'action du verbe : un `POST` en `:read` s'ouvrirait à qui ne fait que lire, et aucun test ne rougirait.                                                                                                     |
| `no-type-escapes`                                                                | Un cast dans un test laisse un double dériver du port qu'il prétend jouer, sans que rien ne rougisse.                                                                                                                                                                      |

### Après chaque écriture de Claude

`.claude/settings.json` branche `lint/claude-hook.mjs` en hook `PostToolUse`
sur `Edit|Write|MultiEdit` (décidé par Hugo le 2026-12-05, plutôt qu'au
pre-commit). Après chaque fichier écrit, il lance en arrière-plan les portes
qui le lisent — sans celles qui lisent tout le dépôt (`watch: ["**"]`),
celles qui demandent une base, et `spec-types` — et ne réveille Claude que
si l'une rougit, avec sa sortie. Une écriture neuve annule la passe en cours.
Un fichier du backend en concerne une soixantaine, une vingtaine de secondes
en parallèle ; l'écriture, elle, n'attend pas.

Le même script, avec `--stop`, est le hook `Stop` : avant que Claude rende la
main, il attend la passe encore en cours et relit le verdict de la dernière. Une
porte rouge l'empêche de conclure une fois ; à la seconde tentative, il rend la
main en disant pourquoi il laisse le rouge. Passe et verdict sont rangés par
session, si bien que deux sessions dans le même dépôt ne s'annulent pas.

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
4. le compte du § 10 de `CLAUDE.md` ;
5. sa ligne dans le tableau des familles ci-dessus, et sa raison dans
   « Pourquoi chaque porte existe » quand elle n'a pas d'autre doc qui la dise.
