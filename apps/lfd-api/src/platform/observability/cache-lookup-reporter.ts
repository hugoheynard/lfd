import * as Sentry from "@sentry/nestjs";

/**
 * Port **CacheLookupReporter** — « ce cache vient d'être consulté, et il a
 * servi, ou non ». Une sonde : elle ne lève jamais.
 */
export abstract class CacheLookupReporter {
  abstract report(cache: string, hit: boolean): void;
}

/**
 * Le passage par un cache, signalé à Sentry sous la forme que son écran
 * « Caches » lit : un span `cache.get` avec `cache.hit`. Sentry en tire le
 * taux de réussite par cache et par route.
 *
 * La clé du span est le NOM du cache, jamais la clé consultée : une clé peut
 * être l'identifiant d'une personne, et ce qui part chez Sentry est tenu hors
 * du registre RGPD. Hors d'une transaction suivie (`onlyIfParent`), et sans
 * Sentry initialisé, rien ne part.
 */
export class SentryCacheLookupReporter extends CacheLookupReporter {
  report(cache: string, hit: boolean): void {
    Sentry.startInactiveSpan({
      op: "cache.get",
      name: cache,
      onlyIfParent: true,
      attributes: { "cache.hit": hit, "cache.key": [cache] },
    }).end();
  }
}
