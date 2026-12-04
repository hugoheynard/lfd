# Sentry — erreurs et traces de l'API

## En bref

Sentry reçoit deux choses de l'API :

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

Sans la variable `SENTRY_DSN`, rien ne part : Sentry reste éteint, en local
comme en production.

## Allumer, éteindre

- **Allumer** : poser le secret sur le Worker de l'API, puis redéployer (une
  variable posée demande une image neuve) :

  ```bash
  wrangler secret put SENTRY_DSN --config apps/lfd-api/wrangler.jsonc
  ```

  Le DSN se lit dans Sentry : projet `node-nestjs` → Client Keys (DSN).

- **Éteindre** : retirer le secret et redéployer.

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
- Côté Sentry (projet `node-nestjs`, région UE) : nettoyage des données côté
  serveur et filtres par défaut actifs, stockage des adresses IP bloqué.

## Reste à faire

- Inscrire Sentry au registre RGPD (`documentation/legal/rgpd-registre.json`)
  comme sous-traitant, avant d'allumer en production.
- Les deux fronts ne sont pas encore branchés.
