import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { SameDayOrderClosedError } from "../../../domain/errors/same-day-order-closed.error.js";
import {
  FixedClosedPlans,
  FixedSameDay,
  GATE_NOW,
  gateOf,
  RecordingAdmissionDesk,
  FixedAwaitingPlans,
} from "../../commands/__tests__/plan-doubles.js";
import { sameDayArticlesOver } from "../../../../order-cutoffs/application/__tests__/same-day-articles-doubles.js";
import { catalogItem } from "../../../../catalog/application/__tests__/sale-operations-doubles.js";
import { OrderPlanGate } from "../order-plan-gate.service.js";

/**
 * L'arrêt du plan et le jour même, lus pour la passation (lot O3,
 * `plan-reglages-commandes.md` §8, §8.1 S5, §8.3). L'horloge de `gateOf` est
 * le 1er janvier 2026 à midi, Paris.
 */

const DAY = "2026-10-15";
const TODAY = "2026-01-01";

describe("OrderPlanGate — l'arrêt du plan", () => {
  it("lit la journée demandée, sans verrou", async () => {
    const plans = new FixedClosedPlans(["2026-10-14"]);

    expect(await gateOf(plans).isClosed(DAY)).toBe(false);
    expect(plans.asked).toEqual([{ from: DAY, to: DAY }]);
  });

  it("dit arrêtée une journée dont le plan l'est", async () => {
    expect(await gateOf(new FixedClosedPlans([DAY])).isClosed(DAY)).toBe(true);
  });

  it("sous le verrou, voit ce que la lecture sans verrou avait manqué", async () => {
    const desk = new RecordingAdmissionDesk([DAY]);
    const gate = gateOf(new FixedClosedPlans(), desk);

    expect(await gate.isClosed(DAY)).toBe(false);
    expect(await gate.hold(DAY)).toBe(true);
    expect(desk.held).toEqual([DAY]);
  });

  it("sans journée demandée, ne lit ni ne verrouille rien", async () => {
    const plans = new FixedClosedPlans([DAY]);
    const desk = new RecordingAdmissionDesk([DAY]);
    const gate = gateOf(plans, desk);

    expect(await gate.isClosed(null)).toBe(false);
    expect(await gate.hold(null)).toBe(false);
    expect(plans.asked).toEqual([]);
    expect(desk.held).toEqual([]);
  });
});

describe("OrderPlanGate — le jour même (réglage)", () => {
  it("fermé par défaut : refuse aujourd'hui, en nommant la journée", async () => {
    await expect(gateOf().ensureNotTooSoon(TODAY, "public_online", GATE_NOW)).rejects.toMatchObject(
      {
        code: "orders.same_day_closed",
        fulfillmentDate: TODAY,
      },
    );
  });

  it("refuse a fortiori une journée passée", async () => {
    await expect(
      gateOf().ensureNotTooSoon("2025-12-31", "counter", GATE_NOW),
    ).rejects.toBeInstanceOf(SameDayOrderClosedError);
  });

  it("laisse passer demain", async () => {
    await expect(
      gateOf().ensureNotTooSoon("2026-01-02", "public_online", GATE_NOW),
    ).resolves.toBeUndefined();
  });

  it("ouvert par le réglage : aujourd'hui passe", async () => {
    const gate = gateOf(new FixedClosedPlans(), new RecordingAdmissionDesk(), true);

    await expect(gate.ensureNotTooSoon(TODAY, "pro_online", GATE_NOW)).resolves.toBeUndefined();
  });
});

/**
 * Lot L4 du circuit du jour J : le réglage se lit par clientèle (Hugo,
 * 2026-11-02 : « les nouveaux réglages font foi ») — l'interrupteur unique
 * n'est plus lu.
 */
describe("OrderPlanGate — le jour même, par clientèle (L4)", () => {
  function gateWith(sameDay: FixedSameDay): OrderPlanGate {
    return new OrderPlanGate(
      new FixedClosedPlans(),
      new RecordingAdmissionDesk(),
      sameDay,
      new FixedClock(GATE_NOW),
      sameDayArticlesOver([], [catalogItem("VIE-001", { name: "Croissant" })]),
      new FixedAwaitingPlans(),
    );
  }

  it("ouvert aux particuliers seulement : un pro en ligne et le comptoir sont refusés", async () => {
    const gate = gateWith(new FixedSameDay({ sameDayPublicAllowed: true }));

    await expect(gate.ensureNotTooSoon(TODAY, "public_online", GATE_NOW)).resolves.toBeUndefined();
    await expect(gate.ensureNotTooSoon(TODAY, "pro_online", GATE_NOW)).rejects.toBeInstanceOf(
      SameDayOrderClosedError,
    );
    await expect(gate.ensureNotTooSoon(TODAY, "counter", GATE_NOW)).rejects.toBeInstanceOf(
      SameDayOrderClosedError,
    );
  });

  it("ouvert aux pros sans l'option « en ligne » : le comptoir seulement", async () => {
    const gate = gateWith(new FixedSameDay({ sameDayProAllowed: true }));

    await expect(gate.ensureNotTooSoon(TODAY, "counter", GATE_NOW)).resolves.toBeUndefined();
    await expect(gate.ensureNotTooSoon(TODAY, "pro_online", GATE_NOW)).rejects.toBeInstanceOf(
      SameDayOrderClosedError,
    );
  });

  it("sélection : refuse l'article qui n'en est pas, pour aujourd'hui et en ligne seulement", async () => {
    const gate = gateWith(
      new FixedSameDay({
        sameDayPublicAllowed: true,
        sameDayPublicSelection: { operationKeys: [], skus: ["GAL-001-1"] },
      }),
    );
    const ask = (day: string, door: "public_online" | "counter", skus: readonly string[]) =>
      gate.ensureArticlesOpen(day, door, GATE_NOW, skus);

    await expect(ask(TODAY, "public_online", ["GAL-001-1", "VIE-001-1"])).rejects.toMatchObject({
      code: "orders.same_day_article_closed",
      articles: ["Croissant"],
    });
    await expect(ask(TODAY, "public_online", ["GAL-001-1"])).resolves.toBeUndefined();
    await expect(ask("2026-01-02", "public_online", ["VIE-001-1"])).resolves.toBeUndefined();
    await expect(ask(TODAY, "counter", ["VIE-001-1"])).resolves.toBeUndefined();
  });

  it("dit aujourd'hui à l'heure de Paris du serveur", () => {
    expect(gateWith(new FixedSameDay(false)).today()).toBe(TODAY);
  });
});

describe("OrderPlanGate — le jour même de l'équipe, plan en attente d'arrêt", () => {
  it("laisse entrer l'équipe aujourd'hui, réglage fermé", async () => {
    const gate = gateOf(undefined, undefined, false, new FixedAwaitingPlans([TODAY]));

    await expect(gate.ensureStaffNotTooSoon(TODAY, "counter", GATE_NOW)).resolves.toBeUndefined();
  });

  it("la refuse quand le plan n'attend pas", async () => {
    await expect(gateOf().ensureStaffNotTooSoon(TODAY, "counter", GATE_NOW)).rejects.toBeInstanceOf(
      SameDayOrderClosedError,
    );
  });

  it("n'ouvre rien aux clients", async () => {
    const gate = gateOf(undefined, undefined, false, new FixedAwaitingPlans([TODAY]));

    await expect(gate.ensureNotTooSoon(TODAY, "public_online", GATE_NOW)).rejects.toBeInstanceOf(
      SameDayOrderClosedError,
    );
  });
});
