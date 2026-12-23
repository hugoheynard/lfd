import type { NodeOptions } from "@sentry/nestjs";

type DataCollection = NonNullable<NodeOptions["dataCollection"]>;

/** Ce que l'environnement donne à Sentry, tel quel. */
export interface SentryEnvironment {
  readonly dsn: string | undefined;
  readonly environment: string | undefined;
  readonly release: string | undefined;
}

/**
 * 🔴 **Chaque collecte de Sentry, coupée une à une.** Sentry 11 collecte tout ce
 * qu'on ne coupe pas : identité, cookies, en-têtes (les liens d'accès y voyagent),
 * corps, variables de la pile, valeurs passées à la base. `sendDefaultPii` n'y
 * existe plus et s'ignore en silence.
 *
 * Toute clé de `DataCollection` figure ici : `sentry-leaks.spec.ts` lit ce qui
 * partirait réellement, et une version de Sentry qui en ajoute une se relit.
 */
export const NOTHING_PERSONAL = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies DataCollection;

/** Les réglages passés à `Sentry.init`, hors intégrations. */
export interface SentryOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release?: string;
  readonly tracesSampleRate: number;
  readonly dataCollection: typeof NOTHING_PERSONAL;
  readonly beforeSend: <T extends SentryUrlCarrier>(event: T) => T;
  readonly beforeSendSpan: <T extends SentrySpanCarrier>(span: T) => T;
}

/** La part d'un span envoyé qui peut porter une adresse avec sa requête. */
export interface SentrySpanCarrier {
  attributes: Record<string, unknown>;
}

/**
 * Les attributs d'un span qui désignent une personne ou portent ce qu'elle envoie :
 * l'instrumentation HTTP les écrit sans consulter `dataCollection`.
 */
const PERSONAL_ATTRIBUTES = [
  "user_agent.original",
  "http.user_agent",
  "http.client_ip",
  "client.address",
  "client.port",
  "network.peer.address",
  "network.peer.port",
  "net.peer.ip",
  "net.peer.port",
] as const;
const PERSONAL_PREFIXES = ["user.", "http.request.header", "http.response.header"] as const;

/** Les attributs d'un span qui portent une URL complète ou sa seule chaîne de requête. */
const URL_ATTRIBUTES = ["url.full", "url.path", "http.url", "http.target"] as const;
const QUERY_ATTRIBUTES = ["url.query", "http.query"] as const;

/** Une des actions qui ont précédé l'erreur : un appel sortant, une ligne de console. */
export interface SentryBreadcrumb {
  category?: string;
  timestamp?: number;
  message?: string;
  data?: Record<string, unknown>;
}

/** La part d'un événement Sentry qui peut porter une adresse avec sa requête. */
export interface SentryUrlCarrier {
  request?: { url?: string; method?: string } | undefined;
  user?: unknown;
  breadcrumbs?: SentryBreadcrumb[] | undefined;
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
 * Aucune donnée personnelle ne part : `NOTHING_PERSONAL` coupe les collectes,
 * `withoutPerson` ne garde d'une requête que son adresse et sa méthode, et la
 * chaîne de requête est retirée de chaque URL — un paramètre peut porter une
 * adresse e-mail, et un service tiers est hors du registre RGPD tant qu'il n'y est
 * pas inscrit.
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
    dataCollection: NOTHING_PERSONAL,
    // Les erreurs passent par `beforeSend` ; les traces partent span par span
    // (le mode continu de Sentry 11), et ne passent que par `beforeSendSpan`.
    beforeSend: withoutPerson,
    beforeSendSpan: spanWithoutPerson,
  };
}

/**
 * D'une requête, l'adresse sans ses paramètres et la méthode ; de la personne, rien ;
 * des actions précédentes, seulement les appels sortants, réduits de même.
 */
export function withoutPerson<T extends SentryUrlCarrier>(event: T): T {
  delete event.user;
  const { url, method } = event.request ?? {};
  if (event.request !== undefined) {
    event.request = {
      ...(url === undefined ? {} : { url: safeUrl(url) }),
      ...(method === undefined ? {} : { method }),
    };
  }
  if (event.breadcrumbs !== undefined) {
    event.breadcrumbs = event.breadcrumbs.flatMap(safeBreadcrumb);
  }
  return event;
}

/** Sans adresse, c'est un texte libre (une ligne de console) : il ne part pas. */
function safeBreadcrumb({ category, timestamp, data }: SentryBreadcrumb): SentryBreadcrumb[] {
  const url = data?.["url"];
  if (typeof url !== "string") {
    return [];
  }
  const kept = { url: safeUrl(url), method: data?.["method"], status_code: data?.["status_code"] };
  return [
    {
      ...(category === undefined ? {} : { category }),
      ...(timestamp === undefined ? {} : { timestamp }),
      data: kept,
    },
  ];
}

/** Retire d'un span la personne, ses en-têtes et la chaîne de requête des URL. */
export function spanWithoutPerson<T extends SentrySpanCarrier>(span: T): T {
  const attributes = span.attributes;
  for (const key of Object.keys(attributes)) {
    if (PERSONAL_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      delete attributes[key];
    }
  }
  for (const key of [...QUERY_ATTRIBUTES, ...PERSONAL_ATTRIBUTES]) {
    delete attributes[key];
  }
  for (const key of URL_ATTRIBUTES) {
    const value = attributes[key];
    if (typeof value === "string") {
      attributes[key] = safeUrl(value);
    }
  }
  return span;
}

/** Nos identifiants (ULID, UUID, préfixés ou non) : utiles pour corriger, ils n'ouvrent rien. */
const RECORD_ID =
  /^(?:[a-z_]+_)?(?:[0-9A-HJKMNP-TV-Z]{26}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
/** Un jeton signé ou tiré au hasard : long, d'un seul tenant, chiffres et deux casses. */
const TOKEN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[\w.~%-]{20,}$/u;

/**
 * L'adresse sans ses paramètres, ni les jetons que des liens d'e-mail portent dans
 * leur chemin (désinscription, accord) : qui les lit agit à la place du client.
 */
function safeUrl(url: string): string {
  const path = url.split("?")[0] ?? url;
  return path
    .split("/")
    .map((segment) => (TOKEN.test(segment) && !RECORD_ID.test(segment) ? "[jeton]" : segment))
    .join("/");
}
