/**
 * E2E — **le commerce injoignable ferme la conversion** (plan
 * `documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 5). Le calendrier des émissions est doublé par une panne : la page le dit
 * « injoignable », et la conversion, ouverte, est refusée en 409 nommé.
 */
import { IssuanceCalendar } from "../src/invoicing/channels/calendar/index.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const BASE = "/admin/accounting/v1-conversion";

/** Le commerce ne répond pas. */
class UnreachableCalendar extends IssuanceCalendar {
  forbiddenUntil(): Promise<Date | null> {
    return Promise.reject(new TypeError("le commerce ne répond pas"));
  }
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: IssuanceCalendar, value: new UnreachableCalendar() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

describe("le calendrier des émissions ne répond pas", () => {
  it("la page le dit, et la conversion ouverte est refusée", async () => {
    const staff = () => ctx.asSub(E2E_STAFF_SUB);
    await staff().post(`${BASE}/window`).set(INTENT_KEY, freshIntent()).expect(204);
    await staff().post(`${BASE}/dry-runs`).expect(204);

    const state = jsonBody<{ calendar: { status: string } }>(await staff().get(BASE).expect(200));
    const refused = await staff()
      .post(`${BASE}/conversions`)
      .set(INTENT_KEY, freshIntent())
      .expect(409);

    expect(state.calendar.status).toBe("unreachable");
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "accounting.invoice.v1_conversion_calendar_unreachable",
    );
  });
});
