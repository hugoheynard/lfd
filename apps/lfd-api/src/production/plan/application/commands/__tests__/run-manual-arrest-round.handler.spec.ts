import type { PlacedResupply } from "../../../../channels/commerce/day-resupplies.reader.js";
import { ResupplyTime } from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";
import { ArrestSetting } from "../../__tests__/plan-arrest-setting-doubles.js";
import { at, EVE_AT_21, order, subject, TODAY, TOMORROW } from "./auto-close-round.scene.js";

/**
 * L'heure d'arrêt est la veille à 21:00 ; le secours, ce que le test pose. Le
 * soir, le plan du jour même est arrêté depuis la veille, comme un vrai soir.
 */
function manual(time: string, day = TODAY, fallback: ArrestSetting = AT_FOUR) {
  const s = subject(time, EVE_AT_21, day, new ResupplyTime(), fallback);
  if (day === TODAY) {
    s.fournil.closedPlans.add(TODAY);
  }
  return s;
}
const AT_FOUR = ArrestSetting.manual({ daysBefore: 0, time: "04:00" });
const EVE_LATE = ArrestSetting.manual({ daysBefore: 1, time: "23:00" });

const RESUPPLY: PlacedResupply = {
  resupplyId: "r1",
  siteId: "s1",
  siteLabel: "Village",
  name: null,
  servedByTransfer: true,
  arrivalBy: null,
  lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 3, saleUnit: "piece" }],
};

describe("en manuel, l'heure passée", () => {
  it("n'arrête rien et sonne une seule fois sur plusieurs tours, sans prendre de tentative", async () => {
    const s = manual("21:02");
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).outcome).toBe("awaiting");
    s.clock.advanceMs(5 * 60 * 1000);
    expect((await s.handler.execute()).outcome).toBe("awaiting");

    expect(s.closer.closed).toEqual([]);
    expect(s.fournil.attempts.size).toBe(0);
    expect(s.bell.notices).toHaveLength(1);
    expect(s.bell.notices[0]).toMatchObject({
      kind: "production.plan_awaiting_arrest",
      idempotencyKey: `notification:production.plan_awaiting_arrest:${TOMORROW}`,
      audience: "production_count_stop:write",
      subject: "Le plan du mercredi 7 octobre attend d'être arrêté",
    });
    expect(s.bell.notices[0]?.body).toContain("mercredi 7 octobre à 04:00");
  });

  it("des réassorts seuls attendent aussi ; une journée vide n'attend personne", async () => {
    const filled = manual("21:02");
    filled.resupplies.current = [RESUPPLY];
    const empty = manual("21:02");

    expect((await filled.handler.execute()).outcome).toBe("awaiting");
    expect((await empty.handler.execute()).outcome).toBe("nothing");
    expect(empty.bell.notices).toEqual([]);
  });

  it("jour fermé : ni alerte ni secours", async () => {
    for (const time of ["21:02", "23:02"]) {
      const s = manual(time, TODAY, EVE_LATE);
      s.commerce.orders.set(TOMORROW, [order("o1")]);
      s.closedDays.days.set(TOMORROW, "fiche_1");

      expect((await s.handler.execute()).outcome).toBe("nothing");
      expect(s.closer.closed).toEqual([]);
      expect(s.bell.notices).toEqual([]);
    }
  });

  it("de retour en automatique le soir même, le tour suivant arrête", async () => {
    const setting = ArrestSetting.manual({ daysBefore: 0, time: "04:00" });
    const s = manual("21:02", TODAY, setting);
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    await s.handler.execute();

    setting.posed = null;

    expect((await s.handler.execute()).outcome).toBe("closed");
    expect(s.closer.closed).toEqual([TOMORROW]);
  });
});

describe("en manuel, l'arrêt de secours", () => {
  it("la veille : arrête une fois à son heure, et le dit", async () => {
    const before = manual("22:58", TODAY, EVE_LATE);
    before.commerce.orders.set(TOMORROW, [order("o1")]);
    const s = manual("23:00", TODAY, EVE_LATE);
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await before.handler.execute()).outcome).toBe("awaiting");
    expect((await s.handler.execute()).outcome).toBe("closed");
    expect((await s.handler.execute()).outcome).toBe("nothing");

    expect(s.closer.closed).toEqual([TOMORROW]);
    expect(s.bell.notices.map((notice) => notice.kind)).toEqual([
      "production.plan_fallback_arrested",
    ]);
  });

  it("le jour même : l'alerte d'aujourd'hui se tait avant lui, puis il arrête", async () => {
    const s = manual("03:55", TOMORROW);
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect(await s.handler.execute()).toMatchObject({
      todayOutcome: "awaiting",
      todayOverdue: false,
    });
    s.clock.advanceMs(5 * 60 * 1000);
    expect(await s.handler.execute()).toMatchObject({
      todayOutcome: "closed",
      todayOverdue: false,
    });
    expect(s.closer.closed).toEqual([TOMORROW]);
    expect(s.bell.notices.map((notice) => notice.kind)).toEqual([
      "production.plan_awaiting_arrest",
      "production.plan_fallback_arrested",
    ]);
  });

  /** Le cron passe toutes les cinq minutes : 23:58 se joue après minuit. */
  it("posé à 23:58 la veille, il s'exécute au premier tour d'après minuit", async () => {
    const s = manual("00:01", TOMORROW, ArrestSetting.manual({ daysBefore: 1, time: "23:58" }));
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).todayOutcome).toBe("closed");
  });

  it("reprend une tentative vide d'avant la bascule, une seule fois", async () => {
    const s = manual("23:01", TODAY, EVE_LATE);
    s.fournil.attempts.set(TOMORROW, "empty");
    s.fournil.attemptedAt.set(TOMORROW, at("21:02"));
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).outcome).toBe("closed");
    expect(s.fournil.attempts.get(TOMORROW)).toBe("closed");
  });

  it("resté vide, il ne se retente pas", async () => {
    const s = manual("23:01", TODAY, EVE_LATE);

    expect((await s.handler.execute()).outcome).toBe("empty");
    s.clock.advanceMs(5 * 60 * 1000);
    expect((await s.handler.execute()).outcome).toBe("nothing");
  });

  /** La cloche d'attente a sa nature : sur la même clé, elle avalerait l'échec. */
  it("échoué après l'alerte d'attente, il sonne quand même", async () => {
    const s = manual("21:02", TODAY, EVE_LATE);
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    await s.handler.execute();
    s.clock.set(at("23:01"));
    s.closer.failure = new TypeError("Stripe injoignable");

    expect((await s.handler.execute()).outcome).toBe("failed");
    expect(s.bell.notices.map((notice) => notice.kind)).toEqual([
      "production.plan_awaiting_arrest",
      "production.plan_not_arrested",
    ]);
  });
});

describe("en manuel, une journée d'aujourd'hui restée vide", () => {
  /** Sans la tentative prise, une commande de l'après-midi l'arrêterait d'office. */
  it("le secours la tente une fois, et une commande arrivée ensuite ne la fait pas arrêter", async () => {
    const s = manual("04:01", TOMORROW);

    expect((await s.handler.execute()).todayOutcome).toBe("empty");
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    s.clock.set(at("15:00", TOMORROW));

    expect((await s.handler.execute()).todayOutcome).toBe("nothing");
    expect(s.closer.closed).toEqual([]);
  });
});

describe("une journée rouverte", () => {
  it("n'est jamais reprise par le secours ; une alerte par réouverture", async () => {
    const s = manual("23:01", TODAY, EVE_LATE);
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    s.fournil.reopenedAt.set(TOMORROW, at("21:30"));

    expect((await s.handler.execute()).outcome).toBe("reopened");
    expect((await s.handler.execute()).outcome).toBe("reopened");
    expect(s.bell.notices).toHaveLength(1);

    s.fournil.reopenedAt.set(TOMORROW, at("23:00"));
    await s.handler.execute();

    expect(s.bell.notices.map((notice) => notice.kind)).toEqual([
      "production.plan_not_arrested",
      "production.plan_not_arrested",
    ]);
    expect(s.closer.closed).toEqual([]);
  });

  it("n'est pas reprise non plus par le tour automatique", async () => {
    const s = subject("21:02");
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    s.fournil.reopenedAt.set(TOMORROW, at("21:01"));

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.closer.closed).toEqual([]);
  });
});

describe("le mode manuel posé après l'heure du secours", () => {
  it("n'arrête pas d'office le plan d'aujourd'hui ; une alerte le demande", async () => {
    const setting = ArrestSetting.manualSince(
      { daysBefore: 0, time: "04:00" },
      at("14:00", TOMORROW),
    );
    const s = manual("14:05", TOMORROW, setting);
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).todayOutcome).toBe("unarmed");
    await s.handler.execute();

    expect(s.closer.closed).toEqual([]);
    expect(s.fournil.attempts.size).toBe(0);
    expect(s.bell.notices.map((notice) => notice.kind)).toEqual(["production.plan_not_arrested"]);
  });

  it("posé avant, le secours sonne", async () => {
    const setting = ArrestSetting.manualSince({ daysBefore: 0, time: "04:00" }, at("22:00"));
    const s = manual("04:01", TOMORROW, setting);
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).todayOutcome).toBe("closed");
  });
});
