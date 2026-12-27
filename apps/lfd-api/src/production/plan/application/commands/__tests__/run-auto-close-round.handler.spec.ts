import type { OrderCutoffRule } from "../../../../day/index.js";
import { ResupplyTime } from "../../../../channels/commerce/__tests__/order-cutoff-doubles.js";
import { TODAY, TOMORROW, order, EVE_AT_21, subject } from "./auto-close-round.scene.js";

describe("l'arrêt automatique à l'heure limite générale (2026-10-21)", () => {
  it("arrête le plan du lendemain passé l'heure limite, une seule fois", async () => {
    const s = subject("21:02");
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    const first = await s.handler.execute();
    s.fournil.closedPlans.delete(TOMORROW); // même s'il se rouvrait, la trace tient
    const second = await s.handler.execute();

    expect(first).toEqual({
      tomorrow: TOMORROW,
      outcome: "closed",
      todayOutcome: "nothing",
      todayOverdue: false,
    });
    expect(second.outcome).toBe("nothing");
    expect(s.closer.closed).toEqual([TOMORROW]);
    expect(s.fournil.attempts.get(TOMORROW)).toBe("closed");
    expect(s.bell.notices).toEqual([]);
  });

  it("ne fait rien avant l'heure limite", async () => {
    const s = subject("20:55");
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.fournil.attempts.size).toBe(0);
  });

  /** Lot R3a (2026-10-21) : un seul arrêt, à la plus tardive des deux heures. */
  it("attend l'heure du réassort quand elle est plus tardive que l'heure générale", async () => {
    const before = subject("21:30", EVE_AT_21, TODAY, new ResupplyTime("22:00"));
    before.commerce.orders.set(TOMORROW, [order("o1")]);
    const after = subject("22:00", EVE_AT_21, TODAY, new ResupplyTime("22:00"));
    after.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await before.handler.execute()).outcome).toBe("nothing");
    expect((await after.handler.execute()).outcome).toBe("closed");
    expect(after.closer.closed).toEqual([TOMORROW]);
  });

  it("lendemain vide : trace `empty`, « rien à arrêter » une fois, plus de tentative", async () => {
    const s = subject("21:00");

    await s.handler.execute();
    s.clock.advanceMs(5 * 60 * 1000);
    await s.handler.execute();

    expect(s.fournil.attempts.get(TOMORROW)).toBe("empty");
    expect(s.bell.notices.map((notice) => [notice.kind, notice.idempotencyKey])).toEqual([
      [
        "production.plan_nothing_to_arrest",
        `notification:production.plan_nothing_to_arrest:${TOMORROW}`,
      ],
    ]);
    expect(s.bell.notices[0]).toMatchObject({
      subject: "Rien à arrêter pour le mercredi 7 octobre : aucune commande ni réassort",
      audience: "production_count_stop:write",
      link: "/production/previsionnel",
    });
  });

  it("une autre panne : trace `failed` et son message, une alerte, pas de nouvelle tentative", async () => {
    const s = subject("21:00");
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    s.closer.failure = new TypeError("Stripe injoignable");

    expect((await s.handler.execute()).outcome).toBe("failed");
    s.closer.failure = null;
    expect((await s.handler.execute()).outcome).toBe("nothing");

    expect(s.attempts.failures.get(TOMORROW)).toBe("Stripe injoignable");
    expect(s.closer.closed).toEqual([]);
    expect(s.bell.notices).toHaveLength(1);
    expect(s.bell.notices[0]).toMatchObject({
      kind: "production.plan_not_arrested",
      subject: "Le plan du mercredi 7 octobre n'est pas arrêté",
    });
    expect(s.bell.notices[0]?.body).toContain("Stripe injoignable");
  });

  it("une instance qui perd la prise ne tente rien", async () => {
    const s = subject("21:00");
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    s.attempts.lost = true;

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.closer.closed).toEqual([]);
  });

  it("jour fermé : ni arrêt, ni alerte, ni question au commerce", async () => {
    const s = subject("22:00");
    s.closedDays.days.set(TOMORROW, "fiche_1");

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.fournil.attempts.size).toBe(0);
    expect(s.bell.notices).toEqual([]);
    expect(s.commerce.asked).toEqual([TODAY]);
  });

  it("le jour fermé se lit pour le lendemain seulement", async () => {
    const s = subject("22:00");
    s.closedDays.days.set("2026-10-08", "fiche_1");
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).outcome).toBe("closed");
  });
});

describe("la tentative restée en suspens (Q8)", () => {
  /** Le processus est mort entre la prise et l'issue : la trace dit `pending` depuis `minutes`. */
  function stalledSince(s: ReturnType<typeof subject>, minutes: number): void {
    s.fournil.attempts.set(TOMORROW, "pending");
    s.fournil.attemptedAt.set(TOMORROW, new Date(s.clock.now().getTime() - minutes * 60 * 1000));
  }

  it("au-delà de quinze minutes : une alerte dédiée, une seule, sans retentative", async () => {
    const s = subject("21:20");
    s.commerce.orders.set(TOMORROW, [order("o1")]);
    stalledSince(s, 16);

    expect((await s.handler.execute()).outcome).toBe("stalled");
    s.clock.advanceMs(5 * 60 * 1000);
    expect((await s.handler.execute()).outcome).toBe("stalled");

    expect(s.closer.closed).toEqual([]);
    expect(s.fournil.attempts.get(TOMORROW)).toBe("pending");
    expect(s.bell.notices).toHaveLength(1);
    expect(s.bell.notices[0]).toMatchObject({
      kind: "production.plan_auto_close_stalled",
      idempotencyKey: `notification:production.plan_auto_close_stalled:${TOMORROW}`,
      audience: "production_count_stop:write",
      subject: "L'arrêt automatique du plan du mercredi 7 octobre n'a pas abouti",
    });
    expect(s.bell.notices[0]?.body).toContain("arrêtez-le à la main");
  });

  it("avant quinze minutes : rien encore", async () => {
    const s = subject("21:10");
    stalledSince(s, 10);

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.bell.notices).toEqual([]);
  });

  it("arrêtée entre-temps à la main : pas d'alerte", async () => {
    const s = subject("21:20");
    stalledSince(s, 16);
    s.fournil.closedPlans.add(TOMORROW);

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.bell.notices).toEqual([]);
  });
});

describe("le rattrapage de l'heure limite, et son absence", () => {
  const WITH_GRACE: OrderCutoffRule = { daysBefore: 1, time: "21:00", graceMinutes: 30 };

  /** Q3 (Hugo, 2026-10-21) : à la FIN du rattrapage, pas à l'heure limite. */
  it("attend la fin du rattrapage avant d'arrêter", async () => {
    const during = subject("21:25", WITH_GRACE);
    during.commerce.orders.set(TOMORROW, [order("o1")]);
    const after = subject("21:30", WITH_GRACE);
    after.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await during.handler.execute()).outcome).toBe("nothing");
    expect((await after.handler.execute()).outcome).toBe("closed");
  });

  it("sans heure limite posée, rien n'arrête le plan, et plus aucune alerte du soir", async () => {
    const s = subject("23:55", null);
    s.commerce.orders.set(TOMORROW, [order("o1")]);

    expect((await s.handler.execute()).outcome).toBe("nothing");
    expect(s.closer.closed).toEqual([]);
    expect(s.bell.notices).toEqual([]);
  });

  /**
   * Un rattrapage qui passe minuit : le plan d'AUJOURD'HUI s'arrête
   * aujourd'hui, à 00:30 — et n'est pas « en retard » avant.
   */
  it("arrête le plan d'aujourd'hui quand son rattrapage passe minuit", async () => {
    const midnight: OrderCutoffRule = { daysBefore: 1, time: "23:30", graceMinutes: 60 };
    const before = subject("00:20", midnight, TOMORROW);
    before.commerce.orders.set(TOMORROW, [order("o1")]);
    const after = subject("00:35", midnight, TOMORROW);
    after.commerce.orders.set(TOMORROW, [order("o1")]);

    const early = await before.handler.execute();
    const late = await after.handler.execute();

    expect(early).toMatchObject({ todayOutcome: "nothing", todayOverdue: false });
    expect(before.bell.notices).toEqual([]);
    expect(late).toMatchObject({ todayOutcome: "closed", todayOverdue: false });
    expect(after.closer.closed).toEqual([TOMORROW]);
  });
});

describe("le rattrapage d'aujourd'hui (S4)", () => {
  it("alerte une fois si le plan d'aujourd'hui porte des commandes sans être arrêté — sans l'arrêter", async () => {
    const s = subject("06:10");
    s.commerce.orders.set(TODAY, [order("o1")]);

    const report = await s.handler.execute();
    await s.handler.execute();

    expect(report.todayOverdue).toBe(true);
    expect(s.closer.closed).toEqual([]);
    expect(s.bell.notices).toHaveLength(1);
    expect(s.bell.notices[0]).toMatchObject({
      kind: "production.plan_today_not_arrested",
      idempotencyKey: `notification:production.plan_today_not_arrested:${TODAY}`,
      subject: "Le plan d'aujourd'hui n'a pas été arrêté",
    });
    expect(s.bell.notices[0]?.body).toContain("mardi 6 octobre");
  });

  it("se tait quand le plan d'aujourd'hui est arrêté — sans demander au commerce", async () => {
    const s = subject("06:10");
    s.commerce.orders.set(TODAY, [order("o1")]);
    s.fournil.closedPlans.add(TODAY);

    expect((await s.handler.execute()).todayOverdue).toBe(false);
    expect(s.commerce.asked).toEqual([]);
  });
});
