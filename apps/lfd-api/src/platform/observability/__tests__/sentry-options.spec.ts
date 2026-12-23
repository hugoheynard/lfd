import {
  sentryOptionsFrom,
  spanWithoutQueryString,
  TRACES_SAMPLE_RATE,
  withoutQueryString,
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
      sendDefaultPii: false,
      dataCollection: { httpBodies: [], stackFrameVariables: false, databaseQueryData: false },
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

describe("withoutQueryString", () => {
  it("retire la chaîne de requête, qui peut porter une adresse e-mail", () => {
    const event = withoutQueryString({
      request: {
        url: "https://api/admin/orders?email=a@b.fr&page=2",
        query_string: "email=a@b.fr",
      },
    });
    expect(event.request?.url).toBe("https://api/admin/orders");
    expect(event.request).not.toHaveProperty("query_string");
  });

  it("laisse passer un événement sans requête", () => {
    const event = {};
    expect(withoutQueryString(event)).toBe(event);
  });
});

describe("spanWithoutQueryString", () => {
  it("retire la chaîne de requête des URL d'un span, que Sentry 11 envoie un par un", () => {
    const span = spanWithoutQueryString({
      attributes: {
        "url.full": "https://api/admin/orders?email=a@b.fr",
        "http.target": "/admin/orders?email=a@b.fr",
        "url.query": "email=a@b.fr",
        "http.route": "/admin/orders",
      },
    });
    expect(span.attributes).toEqual({
      "url.full": "https://api/admin/orders",
      "http.target": "/admin/orders",
      "http.route": "/admin/orders",
    });
  });
});
