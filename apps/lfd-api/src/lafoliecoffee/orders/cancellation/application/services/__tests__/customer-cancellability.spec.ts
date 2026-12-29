import type { CustomerCancellationStage } from "@lfd/contracts";

import { CancellationAllowanceGate } from "../cancellation-allowance-gate.js";
import { CancellationRule } from "../cancellation-rule.js";
import { CustomerCancellability } from "../customer-cancellability.js";
import { CustomerCancellationPolicyGate } from "../customer-cancellation-policy.js";
import {
  cancellationSubject,
  FixedInscriptions,
  FixedSubjects,
  ScriptedEngagements,
} from "../../commands/__tests__/cancellation-doubles.js";
import {
  customerSubject,
  FixedCancellationSettings,
} from "../../commands/__tests__/customer-cancellation-doubles.js";
import {
  FixedPackingStates,
  previewOf,
} from "../../../../application/commands/__tests__/packing-state-doubles.js";
import type { CancellationSubject } from "../../../domain/ports/cancellation-subject.reader.js";

/**
 * L'annulabilité affichée au client (plan, C6.8) : la même règle que le
 * geste, sans verrou, et le réglage pour un particulier. `NOW` n'est comparé
 * qu'aux dates de la fixture, jamais à l'horloge.
 */
const NOW = new Date(Date.UTC(2030, 0, 10, 9));
const SERVICE_DAY = "2030-01-15";

function serviceOf(options: {
  readonly order?: Partial<CancellationSubject>;
  readonly inscribed?: string;
  readonly delay?: boolean;
  readonly stage?: CustomerCancellationStage;
  readonly packing?: FixedPackingStates;
}) {
  const order = cancellationSubject({ serviceDay: SERVICE_DAY, ...options.order });
  const settings = new FixedCancellationSettings({
    delayEnabled: options.delay ?? true,
    hoursBefore: 24,
    b2cCancellableUntil: options.stage ?? "production_plan",
  });
  return new CustomerCancellability(
    new FixedSubjects(order),
    new FixedInscriptions(options.inscribed === undefined ? {} : { ord_1: options.inscribed }),
    previewOf(
      new CancellationRule(new ScriptedEngagements({ kind: "free" })),
      new CancellationAllowanceGate(settings),
      options.packing,
    ),
    new CustomerCancellationPolicyGate(settings),
  );
}

const PERSONAL = customerSubject({ serviceDay: SERVICE_DAY });

describe("CustomerCancellability", () => {
  it("annulable : jusqu'à quand, et rien de prélevé pour une carte non payée", async () => {
    expect(await serviceOf({}).of(PERSONAL, NOW, true)).toEqual({
      cancellable: true,
      until: "2030-01-13T23:00:00.000Z",
      money: { kind: "nothing_charged" },
      voucherReturned: false,
    });
  });

  it("payée : le remboursement annoncé ; un bon : il revient", async () => {
    const view = await serviceOf({
      order: {
        paymentStatus: "paid",
        loyaltyVoucherId: "v_1",
        refunds: { refundableCents: 2_110, inFlightCents: 0 },
      },
    }).of(PERSONAL, NOW, true);
    expect(view).toMatchObject({
      cancellable: true,
      money: { kind: "refund", amountCents: 2_110 },
      voucherReturned: true,
    });
  });

  it("un pro : pas d'échéance, délai imposé ou non", async () => {
    const pro = customerSubject({ companyId: "co_1", serviceDay: SERVICE_DAY });
    expect(await serviceOf({ delay: true }).of(pro, NOW, true)).toMatchObject({
      cancellable: true,
      until: null,
    });
  });

  it("inscrite au fournil : « en préparation », même sans délai imposé", async () => {
    expect(
      await serviceOf({ inscribed: SERVICE_DAY, delay: false }).of(PERSONAL, NOW, true),
    ).toEqual({
      cancellable: false,
      code: "in_preparation",
      until: null,
    });
  });

  /** Décision du 2026-10-13 : sans délai imposé, le particulier annule comme un pro. */
  it("délai désactivé : annulable même au-delà du délai, sans échéance", async () => {
    const late = new Date(Date.UTC(2030, 0, 14, 9));
    expect(await serviceOf({ delay: false }).of(PERSONAL, late, true)).toMatchObject({
      cancellable: true,
      until: null,
    });
  });

  it("trop tard : `too_late`, avec l'échéance passée", async () => {
    const late = new Date(Date.UTC(2030, 0, 14, 9));
    expect(await serviceOf({}).of(PERSONAL, late, true)).toEqual({
      cancellable: false,
      code: "too_late",
      until: "2030-01-13T23:00:00.000Z",
    });
  });

  it("visible mais pas annulable par ce compte : le refus du mur", async () => {
    expect(await serviceOf({}).of(PERSONAL, NOW, "not_allowed")).toMatchObject({
      cancellable: false,
      code: "not_allowed",
    });
  });

  describe("plan A1 — l'aperçu suit le réglage", () => {
    it("« prête » : une commande de retrait inscrite s'annule, à l'aperçu aussi", async () => {
      const preview = await serviceOf({
        inscribed: SERVICE_DAY,
        delay: false,
        stage: "ready",
        order: { fulfillmentMethod: "pickup" },
      }).of(PERSONAL, NOW, true);

      expect(preview).toMatchObject({ cancellable: true });
    });

    it("« prête » : une livraison inscrite reste « en préparation »", async () => {
      const preview = await serviceOf({
        inscribed: SERVICE_DAY,
        delay: false,
        stage: "ready",
        order: { fulfillmentMethod: "delivery" },
      }).of(PERSONAL, NOW, true);

      expect(preview).toEqual({ cancellable: false, code: "in_preparation", until: null });
    });

    it("lot A1.3 : « prête », bac fermé au colisage — « prête », le bouton disparaît", async () => {
      const packing = new FixedPackingStates({ ord_1: "packed" });
      const preview = await serviceOf({
        inscribed: SERVICE_DAY,
        delay: false,
        stage: "ready",
        order: { fulfillmentMethod: "pickup" },
        packing,
      }).of(PERSONAL, NOW, true);

      expect(preview).toEqual({ cancellable: false, code: "ready", until: null });
      expect(packing.asked).toEqual([["ord_1"]]);
    });

    it("lot A1.3 : pas inscrite, le colisage n'est pas interrogé", async () => {
      const packing = new FixedPackingStates({ ord_1: "packed" });

      await serviceOf({ delay: false, stage: "ready", packing }).of(PERSONAL, NOW, true);

      expect(packing.asked).toEqual([]);
    });
  });
});

describe("CustomerCancellability — facturée par l'organisateur d'un événement", () => {
  const venue = { settlementVenue: "billed_outside", paymentStatus: "not_required" } as const;
  const subject = customerSubject({ serviceDay: SERVICE_DAY, settlementVenue: "billed_outside" });

  it("🔴 renvoie à l'organisateur, même quand le fournil l'a inscrite", async () => {
    const expected = { cancellable: false, code: "billed_by_organizer", until: null };

    expect(await serviceOf({ order: venue }).of(subject, NOW, true)).toEqual(expected);
    expect(
      await serviceOf({ order: venue, inscribed: SERVICE_DAY }).of(subject, NOW, true),
    ).toEqual(expected);
  });

  it("déjà annulée, elle le dit : l'organisateur n'y peut plus rien", async () => {
    const cancelled = serviceOf({ order: { ...venue, status: "cancelled" } });

    expect(await cancelled.of(subject, NOW, true)).toMatchObject({ code: "already_cancelled" });
  });
});
