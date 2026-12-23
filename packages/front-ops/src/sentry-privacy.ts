import { safeUrl } from "@lfd/ops-contract";
import type { Breadcrumb, BrowserOptions, ErrorEvent as SentryErrorEvent } from "@sentry/angular";

type SentryTransaction = Parameters<NonNullable<BrowserOptions["beforeSendTransaction"]>>[0];

/** Les actions précédentes qui aident à corriger : un appel, un changement de page. */
const KEPT_BREADCRUMBS: ReadonlySet<string> = new Set(["fetch", "xhr", "navigation"]);
/** Où ces actions écrivent une adresse. */
const URL_KEYS: ReadonlySet<string> = new Set(["url", "from", "to"]);
/** Paramètres et fragment, que les mesures écrivent à part de l'adresse. */
const QUERY_KEYS: ReadonlySet<string> = new Set([
  "http.query",
  "http.fragment",
  "url.query",
  "url.fragment",
]);
const KEPT_BREADCRUMB_DATA: ReadonlySet<string> = new Set(["method", "status_code"]);

/**
 * 🔴 **Rien d'une personne ne part du navigateur vers Sentry.** Chaque porte de
 * sortie du SDK est ici : l'erreur, la mesure de navigation, et les actions qui
 * précèdent. `pnpm gate sentry-privacy` refuse un `init` qui en oublierait une.
 */
export const NOTHING_PERSONAL = {
  sendDefaultPii: false,
  beforeSend: safeEvent,
  beforeSendTransaction: safeTransaction,
  beforeBreadcrumb: safeBreadcrumb,
} satisfies BrowserOptions;

/** Le type d'erreur, la pile et la page : de quoi corriger, rien pour identifier. */
export function safeEvent(event: SentryErrorEvent): SentryErrorEvent {
  return withoutPerson(event);
}

/** Une mesure de navigation : ses étapes gardent leur durée, pas leurs paramètres. */
export function safeTransaction(event: SentryTransaction): SentryTransaction {
  const cleaned = withoutPerson(event);
  if (cleaned.transaction !== undefined) {
    cleaned.transaction = safeUrl(cleaned.transaction);
  }
  if (cleaned.spans !== undefined) {
    cleaned.spans = cleaned.spans.map((span) => ({
      ...span,
      ...(span.description === undefined ? {} : { description: safeText(span.description) }),
      data: safeData(span.data),
    }));
  }
  const trace = cleaned.contexts?.trace;
  if (trace?.data !== undefined) {
    cleaned.contexts = { ...cleaned.contexts, trace: { ...trace, data: safeData(trace.data) } };
  }
  return cleaned;
}

/** Ni texte de console, ni élément cliqué : ils portent des noms et des saisies. */
export function safeBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  if (crumb.category === undefined || !KEPT_BREADCRUMBS.has(crumb.category)) {
    return null;
  }
  const data = Object.entries(crumb.data ?? {}).flatMap(([key, value]) => {
    if (URL_KEYS.has(key) && typeof value === "string") {
      return [[key, safeUrl(value)]];
    }
    return KEPT_BREADCRUMB_DATA.has(key) ? [[key, value]] : [];
  });
  return {
    category: crumb.category,
    ...(crumb.timestamp === undefined ? {} : { timestamp: crumb.timestamp }),
    ...(crumb.level === undefined ? {} : { level: crumb.level }),
    data: Object.fromEntries(data),
  };
}

function withoutPerson<E extends SentryErrorEvent | SentryTransaction>(event: E): E {
  const cleaned: E = { ...event };
  const url = cleaned.request?.url;
  delete cleaned.user;
  delete cleaned.request;
  if (url !== undefined) {
    cleaned.request = { url: safeUrl(url) };
  }
  return cleaned;
}

/** « GET https://api/x?email=… » : l'adresse d'une étape suit sa méthode. */
function safeText(text: string): string {
  return text.split(" ").map(safeUrl).join(" ");
}

/** Toute valeur qui ressemble à une adresse se nettoie, quel que soit le nom que le SDK lui donne. */
function safeData<D extends object>(data: D): D {
  const cleaned: D = { ...data };
  for (const [key, value] of Object.entries(data)) {
    if (QUERY_KEYS.has(key)) {
      Reflect.deleteProperty(cleaned, key);
    } else if (typeof value === "string" && /:\/\/|[?#]/u.test(value)) {
      Reflect.set(cleaned, key, safeText(value));
    }
  }
  return cleaned;
}
