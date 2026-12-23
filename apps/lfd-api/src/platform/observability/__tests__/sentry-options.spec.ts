import {
  NOTHING_PERSONAL,
  sentryOptionsFrom,
  spanWithoutPerson,
  TRACES_SAMPLE_RATE,
  withoutPerson,
} from "../sentry-options.js";

describe("sentryOptionsFrom", () => {
  it("laisse Sentry éteint sans DSN", () => {
    expect(
      sentryOptionsFrom({ dsn: undefined, environment: "production", release: "abc" }),
    ).toBeNull();
    expect(sentryOptionsFrom({ dsn: "   ", environment: "production", release: "abc" })).toBeNull();
  });

  it("trace toutes les requêtes et n'envoie aucune donnée personnelle par défaut", () => {
    const options = sentryOptionsFrom({
      dsn: "https://key@o1.ingest.sentry.io/1",
      environment: "production",
      release: "0444e5d49",
    });
    expect(options).toMatchObject({
      dsn: "https://key@o1.ingest.sentry.io/1",
      environment: "production",
      release: "0444e5d49",
      tracesSampleRate: TRACES_SAMPLE_RATE,
      dataCollection: NOTHING_PERSONAL,
    });
    expect(TRACES_SAMPLE_RATE).toBe(1);
  });

  it("omet la révision absente et nomme l'environnement par défaut", () => {
    const options = sentryOptionsFrom({
      dsn: "https://k@s/1",
      environment: undefined,
      release: "",
    });
    expect(options?.environment).toBe("development");
    expect(options).not.toHaveProperty("release");
  });
});

describe("withoutPerson", () => {
  it("ne garde de la requête que son adresse et sa méthode", () => {
    const event = withoutPerson({
      request: {
        url: "https://api/admin/orders?email=a@b.fr&page=2",
        method: "GET",
        query_string: "email=a@b.fr",
        headers: { "x-folie-event-access": "lien" },
        cookies: { panier: "42" },
      },
      user: { ip_address: "203.0.113.9" },
    });
    expect(event).toEqual({ request: { url: "https://api/admin/orders", method: "GET" } });
  });

  it("masque un jeton dans le chemin, et garde nos identifiants", () => {
    const urlOf = (path: string) =>
      withoutPerson({ request: { url: `https://api/${path}` } }).request?.url;
    expect(urlOf("mail/unsubscribe/eyJhbGciOi1234.abcDEF_567-xyz")).toBe(
      "https://api/mail/unsubscribe/[jeton]",
    );
    for (const kept of [
      "admin/orders/01JFV3Q8ZK5T7W9XABCDEFGHJK",
      "admin/orders/ord_01JFV3Q8ZK5T7W9XABCDEFGHJK",
      "pim/ingredients/beurre-de-savoie-aop-demi-sel",
    ]) {
      expect(urlOf(kept)).toBe(`https://api/${kept}`);
    }
  });

  it("des actions précédentes, ne garde que les appels sortants, sans leurs paramètres", () => {
    const event = withoutPerson({
      breadcrumbs: [
        { category: "console", message: "commande de Marie" },
        {
          category: "http",
          timestamp: 12,
          data: {
            url: "https://auth/users?email=a@b.fr",
            method: "GET",
            status_code: 200,
            "http.query": "email=a@b.fr",
          },
        },
      ],
    });
    expect(event.breadcrumbs).toEqual([
      {
        category: "http",
        timestamp: 12,
        data: { url: "https://auth/users", method: "GET", status_code: 200 },
      },
    ]);
  });

  it("laisse passer un événement sans requête", () => {
    const event = {};
    expect(withoutPerson(event)).toBe(event);
  });
});

describe("spanWithoutPerson", () => {
  it("retire la chaîne de requête des URL d'un span, que Sentry 11 envoie un par un", () => {
    const span = spanWithoutPerson({
      attributes: {
        "url.full": "https://api/admin/orders?email=a@b.fr",
        "http.target": "/admin/orders?email=a@b.fr",
        "url.query": "email=a@b.fr",
        "http.route": "/admin/orders",
        "user_agent.original": "Firefox",
        "client.address": "203.0.113.9",
        "http.request.header.x_folie_event_access": "lien",
      },
    });
    expect(span.attributes).toEqual({
      "url.full": "https://api/admin/orders",
      "http.target": "/admin/orders",
      "http.route": "/admin/orders",
    });
  });
});
