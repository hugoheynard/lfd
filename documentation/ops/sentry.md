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
  - `sendDefaultPii: false` : ni IP, ni en-têtes, ni cookies, ni utilisateur ;
  - la chaîne de requête est retirée des URL, dans les erreurs (`beforeSend`)
    et dans les traces (`beforeSendSpan` : Sentry 11 envoie les spans un par
    un et ignore `beforeSendTransaction`).
- `AppErrorFilter` appelle `captureException` sur les 500 ; Sentry éteint,
  l'appel ne fait rien.
- `container/worker.ts` transmet `SENTRY_DSN` au container (`RUNTIME_KEYS`).
- Les fronts passent par `provideSentry` (`packages/front-ops/src/sentry.ts`) :
  SDK chargé à la demande, erreurs d'avant son arrivée gardées en file,
  `sendDefaultPii: false`, utilisateur et corps de requête retirés.
- Côté Sentry (projet `node-nestjs`, région UE) : nettoyage des données côté
  serveur et filtres par défaut actifs, stockage des adresses IP bloqué.

## Reste à faire

- Ajouter au texte **publié** de la politique de confidentialité (back-office,
  Contenu › Mentions légales › Confidentialité, paragraphe « Qui reçoit vos
  données ») la ligne Sentry, déjà écrite dans
  [`../legal/texte-politique-de-confidentialite.md`](../legal/texte-politique-de-confidentialite.md).
  Sentry est inscrit aux sous-traitants de
  [`../legal/rgpd-livreur.md`](../legal/rgpd-livreur.md) § 4.
- Vérifier que le contrat de sous-traitance (DPA) de Sentry est accepté pour
  l'organisation.
- Téléverser les _source maps_ des fronts au build, sans quoi leurs piles
  restent minifiées.
