import { NOTHING_PERSONAL, safeBreadcrumb, safeEvent, safeTransaction } from "../sentry-privacy.js";

const SECRET = /marie|temoin|aB3dE5/iu;

describe("ce qu'un navigateur envoie à Sentry", () => {
  it("chaque porte de sortie du SDK a son filtre", () => {
    expect(NOTHING_PERSONAL).toEqual({
      sendDefaultPii: false,
      beforeSend: safeEvent,
      beforeSendTransaction: safeTransaction,
      beforeBreadcrumb: safeBreadcrumb,
    });
  });

  it("une erreur : la page sans paramètres ni jeton, rien de la personne", () => {
    const event = safeEvent({
      type: undefined,
      message: "panne",
      user: { email: "marie@exemple.fr", ip_address: "203.0.113.9" },
      request: {
        url: "https://site/payer/aB3dE5fG7hJ9kL1mN3pQ5r?email=marie@exemple.fr#temoin",
        headers: { Referer: "https://site/?q=marie" },
        cookies: { panier: "temoin" },
        data: "marie",
      },
    });
    expect(event).toEqual({
      type: undefined,
      message: "panne",
      request: { url: "https://site/payer/[jeton]" },
    });
  });

  it("une mesure de navigation garde ses durées, pas ses paramètres", () => {
    const measured = safeTransaction({
      type: "transaction",
      transaction: "/payer/aB3dE5fG7hJ9kL1mN3pQ5r",
      user: { id: "marie" },
      contexts: {
        trace: { trace_id: "t", span_id: "s", data: { url: "https://site/x?email=marie" } },
      },
      spans: [
        {
          span_id: "s1",
          trace_id: "t",
          start_timestamp: 1,
          timestamp: 2,
          description: "GET https://api/clients?email=marie@exemple.fr",
          data: {
            "http.url": "https://api/clients?email=marie@exemple.fr",
            "http.query": "?email=marie@exemple.fr",
            "lcp.url": "https://site/photo.webp?temoin=1",
            "http.response.status_code": 200,
          },
        },
      ],
    });
    expect(JSON.stringify(measured)).not.toMatch(SECRET);
    expect(measured.spans?.[0]).toMatchObject({
      start_timestamp: 1,
      timestamp: 2,
      description: "GET https://api/clients",
      data: { "http.url": "https://api/clients", "http.response.status_code": 200 },
    });
  });

  it("des actions précédentes, ni la console, ni l'élément cliqué, ni la saisie", () => {
    for (const category of ["console", "ui.click", "ui.input", "sentry.event"]) {
      expect(safeBreadcrumb({ category, message: "commande de Marie" })).toBeNull();
    }
    expect(safeBreadcrumb({ message: "Marie" })).toBeNull();
  });

  it("un appel et un changement de page restent, sans leurs paramètres", () => {
    expect(
      safeBreadcrumb({
        category: "fetch",
        timestamp: 3,
        message: "marie",
        data: { method: "GET", url: "/api/x?email=marie", status_code: 500, body: "marie" },
      }),
    ).toEqual({
      category: "fetch",
      timestamp: 3,
      data: { method: "GET", url: "/api/x", status_code: 500 },
    });
    expect(
      safeBreadcrumb({
        category: "navigation",
        data: { from: "/billets#temoin", to: "/retrait/temoin" },
      })?.data,
    ).toEqual({ from: "/billets", to: "/retrait/[jeton]" });
  });
});
