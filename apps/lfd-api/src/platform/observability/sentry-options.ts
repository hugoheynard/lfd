/** Ce que l'environnement donne à Sentry, tel quel. */
export interface SentryEnvironment {
  readonly dsn: string | undefined;
  readonly environment: string | undefined;
  readonly release: string | undefined;
}

/** Les réglages passés à `Sentry.init`, hors intégrations. */
export interface SentryOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release?: string;
  readonly tracesSampleRate: number;
  readonly sendDefaultPii: false;
  readonly dataCollection: {
    readonly httpBodies: [];
    readonly stackFrameVariables: false;
    readonly databaseQueryData: false;
  };
  readonly beforeSend: <T extends SentryUrlCarrier>(event: T) => T;
  readonly beforeSendSpan: <T extends SentrySpanCarrier>(span: T) => T;
}

/** La part d'un span envoyé qui peut porter une adresse avec sa requête. */
export interface SentrySpanCarrier {
  attributes: Record<string, unknown>;
}

/** Les attributs d'un span qui portent une URL complète ou sa seule chaîne de requête. */
const URL_ATTRIBUTES = ["url.full", "http.url", "http.target"] as const;
const QUERY_ATTRIBUTES = ["url.query", "http.query"] as const;

/** La part d'un événement Sentry qui peut porter une adresse avec sa requête. */
export interface SentryUrlCarrier {
  request?: { url?: string; query_string?: unknown } | undefined;
}

/**
 * **Toutes** les requêtes sont tracées : la mesure sert à compter les
 * opérations facturées par la base, route par route, et un échantillon à
 * 10 % donnerait des comptes faux d'un facteur dix. Ce taux se baisse
 * quand le quota Sentry le demande.
 */
export const TRACES_SAMPLE_RATE = 1;

/**
 * Les réglages de Sentry, ou `null` quand aucun DSN n'est posé — Sentry
 * reste alors éteint.
 *
 * Aucune donnée personnelle ne part : `sendDefaultPii: false` retient
 * l'adresse IP, les en-têtes, les cookies et l'utilisateur, et la chaîne de
 * requête est retirée de chaque URL — un paramètre peut porter une adresse
 * e-mail ou un identifiant de personne, et un service tiers est hors du
 * registre RGPD tant qu'il n'y est pas inscrit.
 *
 * 🔴 `dataCollection` retient ce que Sentry joint par défaut à une erreur : le
 * corps de la requête, les variables de la pile et les paramètres des requêtes
 * en base. Une panne sur la saisie d'une allergie y enverrait une donnée de
 * santé (`documentation/folie-event/plan-de-table.md`, § 11).
 */
export function sentryOptionsFrom(env: SentryEnvironment): SentryOptions | null {
  const dsn = env.dsn?.trim() ?? "";
  if (dsn === "") {
    return null;
  }
  const release = env.release?.trim() ?? "";
  return {
    dsn,
    environment: env.environment?.trim() || "development",
    ...(release === "" ? {} : { release }),
    tracesSampleRate: TRACES_SAMPLE_RATE,
    sendDefaultPii: false,
    dataCollection: { httpBodies: [], stackFrameVariables: false, databaseQueryData: false },
    // Les erreurs passent par `beforeSend` ; les traces partent span par span
    // (le mode continu de Sentry 11), et ne passent que par `beforeSendSpan`.
    beforeSend: withoutQueryString,
    beforeSendSpan: spanWithoutQueryString,
  };
}

/** Retire la chaîne de requête de l'URL portée par l'événement. */
export function withoutQueryString<T extends SentryUrlCarrier>(event: T): T {
  const request = event.request;
  if (request === undefined) {
    return event;
  }
  delete request.query_string;
  if (request.url !== undefined) {
    request.url = request.url.split("?")[0] ?? request.url;
  }
  return event;
}

/** Retire la chaîne de requête des attributs d'URL d'un span. */
export function spanWithoutQueryString<T extends SentrySpanCarrier>(span: T): T {
  const attributes = span.attributes;
  for (const key of QUERY_ATTRIBUTES) {
    delete attributes[key];
  }
  for (const key of URL_ATTRIBUTES) {
    const value = attributes[key];
    if (typeof value === "string") {
      attributes[key] = value.split("?")[0] ?? value;
    }
  }
  return span;
}
