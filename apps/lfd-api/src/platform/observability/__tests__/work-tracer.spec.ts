import { SentryWorkTracer } from "../work-tracer.js";

/**
 * Le traceur est une sonde : sans Sentry initialisé, et hors de toute
 * transaction suivie, le travail s'exécute et rend son résultat tel quel.
 */
describe("SentryWorkTracer", () => {
  const tracer = new SentryWorkTracer();

  it("rend le résultat d'un travail synchrone", () => {
    expect(tracer.trace("function", "un.calcul", () => 42)).toBe(42);
  });

  it("rend le résultat d'un travail asynchrone", async () => {
    await expect(tracer.trace("db.read", "une.lecture", () => Promise.resolve("lu"))).resolves.toBe(
      "lu",
    );
  });

  it("laisse passer l'erreur du travail", () => {
    expect(() =>
      tracer.trace("function", "un.refus", () => {
        throw new RangeError("refusé");
      }),
    ).toThrow(RangeError);
  });
});
