# Sentry — erreurs et traces de l'API et des fronts

## En bref

Un seul projet Sentry (`node-nestjs`, région UE) reçoit l'API et les deux
fronts ; chaque front s'y distingue par l'étiquette `front`.

De l'API, deux choses :

- **les erreurs 500** (technique ou inconnue), avec leur route et leur pile ;
- **une trace par requête**, où chaque requête à la base est rattachée à la
  route qui l'a déclenchée. C'est ce qui dit quel écran coûte combien
  d'opérations à la base, facturée à l'opération.

```mermaid
flowchart LR
  R[Requête HTTP] --> N[NestJS]
  N --> P[Prisma]
  N -- erreur 500 --> S[(Sentry, région UE)]
  P -- un span par requête --> S
```

Des fronts (back-office et boutique) : les erreurs JavaScript, et 5 % des
traces de navigation. Le SDK ne se télécharge qu'après le premier rendu, et
jamais sans DSN.

Sans `SENTRY_DSN`, rien ne part : Sentry reste éteint, en local comme en
production.

## Allumer, éteindre

- **Allumer** : poser la **variable** GitHub `SENTRY_DSN` du dépôt, puis
  redéployer l'API et les deux fronts. Le déploiement de l'API la pose sur le
  Worker (`deploy_lfd_api.yml`), ceux des fronts l'écrivent dans leur build.

  ```bash
  gh variable set SENTRY_DSN --body "<le DSN>"
  ```

  Le DSN se lit dans Sentry : projet `node-nestjs` → Client Keys (DSN).

- **Éteindre** : vider la variable et redéployer les fronts ; pour l'API, la
  retirer de GitHub ne la retire pas du Worker :
  `wrangler secret delete SENTRY_DSN --config apps/lfd-api/wrangler.jsonc`,
  puis redéployer.

## Partie technique

- `apps/lfd-api/src/platform/observability/sentry-instrument.ts` est chargé par
  `node --import` (le `CMD` du `Dockerfile`) **avant** l'application :
  l'instrumentation HTTP et Prisma doit précéder l'import de ces modules.
  `AppConfig` n'existe pas encore, d'où sa lecture directe de l'environnement,
  admise par ESLint et par la porte `no-direct-env`.
- Prisma est instrumenté par Sentry lui-même (`prismaIntegration`, Prisma 7),
  sans `@prisma/instrumentation`.
- `sentry-options.ts` porte les réglages :
  - `tracesSampleRate: 1` : toutes les requêtes, pour compter juste ;
  - 🔴 `dataCollection: NOTHING_PERSONAL` : chaque collecte coupée une à une. Sentry
    11 collecte tout ce qu'on ne coupe pas, et ignore `sendDefaultPii`.
    `sentry-leaks.spec.ts` lit ce qui partirait vraiment ; le relire à chaque montée
    de version ;
  - des spans sont aussi retirés l'adresse IP, le navigateur et les en-têtes, que
    l'instrumentation HTTP écrit sans regarder ce réglage ;
  - un jeton dans le chemin d'une adresse (désinscription, accord) devient `[jeton]` ;
    des actions qui précèdent une erreur, seuls les appels sortants partent ;
  - la chaîne de requête est retirée des URL, dans les erreurs (`beforeSend`)
    et dans les traces (`beforeSendSpan` : Sentry 11 envoie les spans un par
    un et ignore `beforeSendTransaction`).
- `AppErrorFilter` appelle `captureException` sur les 500 ; Sentry éteint,
  l'appel ne fait rien.
- `container/worker.ts` transmet `SENTRY_DSN` au container (`RUNTIME_KEYS`).
- Les fronts passent par `provideSentry` (`packages/front-ops/src/sentry.ts`) :
  SDK chargé à la demande, erreurs d'avant son arrivée gardées en file,
  réglages dans `sentry-privacy.ts` : d'une erreur, la page sans paramètres ni jeton ;
  d'une mesure, ses durées ; des actions précédentes, seulement les appels et les
  changements de page. Ni console, ni élément cliqué, ni saisie.
- Côté Sentry (projet `node-nestjs`, région UE) : nettoyage des données côté
  serveur et filtres par défaut actifs, stockage des adresses IP bloqué.

## 🔴 Rien d'une personne, et comment c'est tenu

Sentry collecte tout ce qu'on ne coupe pas. Quatre verrous, du plus dur au plus souple :

| Verrou                                                                           | Ce qu'il empêche                                                                                   |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| la compilation (`satisfies Required<DataCollection>` et `satisfies NodeOptions`) | une version de Sentry qui ajoute une collecte, ou retire un réglage, sans qu'on le décide          |
| `sentry-leaks.spec.ts`                                                           | lance Nest et Express avec les vrais réglages et lit ce qui partirait : corps, cookies, IP, jetons |
| `sentry-privacy.spec.ts` (`packages/front-ops`)                                  | la même chose pour chaque porte de sortie du SDK des écrans                                        |
| `pnpm gate sentry-privacy`                                                       | un second Sentry, ou une donnée ajoutée à la main à une erreur                                     |

`safeUrl` (`@lfd/ops-contract`) nettoie toute adresse, serveur et écrans : ni
paramètres, ni fragment, ni jeton. Une page neuve qui s'ouvre par un jeton s'ajoute à
sa liste `TOKEN_PAGES`.

Ce que rien ne tient : le **message** d'une erreur part tel quel. Une erreur ne cite
donc jamais un nom ni une adresse.

## Les caches dans Sentry

L'écran **Caches** de Sentry donne, route par route, la part des
consultations servies par un cache. L'API la lui signale par un span
`cache.get` (attribut `cache.hit`) à chaque passage, depuis un seul point :
`ReportedCacheOutcomes` (`apps/lfd-api/src/platform/metrics/`) compte les
issues pour l'onglet Cache de la Santé ET les signale
(`SentryCacheLookupReporter`, `platform/observability/`). Tout cache qui
compte ses issues est donc couvert : estampilles (staff, société, cloche),
règles de prix, client, écrans de journée, rayons, et les morceaux du
catalogue en mémoire (`catalogue/articles`, `catalogue/operations`,
`catalogue/cutoff`).

- Servi : `hit`, `memory` ; non servi : `miss`, `stale`, `stamp_moved`,
  `load`, `in-transaction`, `unstamped`, `fallback`, `unreadable`. La vie de
  l'écoute (`connected`, `heartbeat`…) n'est pas un passage.
- La clé du span est le **nom** du cache, jamais la clé consultée : un
  identifiant de personne ne part pas chez Sentry.
- La mémoire de requête (`platform/request-memo/`) n'est pas encore comptée.

Pour lire le nombre réel de requêtes SQL, filtrer `origin:auto.db.postgres` :
chaque requête apparaît aussi sous `origin:auto.db.prisma` (l'opération Prisma qui
l'enveloppe), et compter `span.op:db` seul la compte deux fois.

## Les source maps des fronts

Le build `cloudflare` des deux fronts produit des cartes « cachées »
(`sourceMap.hidden` dans `angular.json` : aucun `sourceMappingURL` dans les
.js). L'étape « Source maps → Sentry » de `deploy_lfd_backoffice.yml` et
`deploy_lfc_boutique.yml` :

1. injecte un identifiant de débogage dans chaque .js et sa carte
   (`sentry-cli sourcemaps inject`) — Sentry les rapproche par lui ;
2. téléverse les cartes au projet `node-nestjs` ;
3. **retire toutes les .map** du dossier publié, et échoue s'il en reste une :
   le code source ne se publie jamais.

Sans le secret GitHub `SENTRY_AUTH_TOKEN`, les étapes 1 et 2 sont sautées, la 3
a lieu quand même. Le jeton est un _Organization Auth Token_ de Sentry
(Settings › Auth Tokens) :

```bash
gh secret set SENTRY_AUTH_TOKEN
```

## Ce que Sentry dit au public

L'article « Détection des erreurs techniques » de la politique de
confidentialité publiée (back-office, Réglages › Légal › Confidentialité), en
trois langues ; Sentry figure aussi aux sous-traitants de
[`../legal/rgpd-livreur.md`](../legal/rgpd-livreur.md) § 4.
