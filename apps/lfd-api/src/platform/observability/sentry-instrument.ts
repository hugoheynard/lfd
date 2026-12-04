import * as Sentry from "@sentry/nestjs";

import { sentryOptionsFrom } from "./sentry-options.js";

/**
 * **Sentry, chargé AVANT l'application** (`node --import`, cf. le `CMD` du
 * Dockerfile). L'instrumentation des requêtes HTTP et de Prisma doit être en
 * place avant que ces modules soient importés ; `AppConfig` n'existe pas
 * encore à ce moment, d'où la lecture directe de l'environnement — ce fichier
 * est inscrit à l'allowlist de `process.env` pour cette seule raison.
 *
 * Sans `SENTRY_DSN`, rien ne s'initialise : aucun envoi, aucun coût, et les
 * appels `Sentry.captureException` du reste du code ne font rien.
 */
const options = sentryOptionsFrom({
  dsn: process.env["SENTRY_DSN"],
  environment: process.env["NODE_ENV"],
  release: process.env["APP_REVISION"],
});

if (options !== null) {
  Sentry.init({
    ...options,
    integrations: [Sentry.prismaIntegration()],
  });
}
