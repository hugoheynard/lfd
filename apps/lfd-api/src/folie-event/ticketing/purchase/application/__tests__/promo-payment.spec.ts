import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { TICKET_TYPE } from "../../../registration/application/__tests__/registration-doubles.js";
import {
  ApplyPromoCodeCommand,
  ApplyPromoCodeHandler,
} from "../../../selection/application/apply-promo-code.js";
import { promoCode, PromoCodes } from "../../../selection/application/__tests__/promo-doubles.js";
import { PaySelectionCommand } from "../pay-selection.js";
import { orderSubject } from "../purchase-subject.js";
import { PAID_SESSION, purchaseScene } from "./purchase-scene.js";

/** 15 € la place, plancher à 13 € ; le code retire 20 %. */
function promoPurchaseScene() {
  const scene = purchaseScene({
    ...PAID_SESSION,
    ticketTypes: [{ ...TICKET_TYPE, priceCents: 1500, floorCents: 1300 }],
  });
  const codes = new PromoCodes();
  const code = promoCode({ maxUses: 1 });
  codes.rows.push(code);
  scene.selections.promoCounters.declare(code.id, code.maxUses);
  const applier = new ApplyPromoCodeHandler(
    scene.reader,
    scene.secrets,
    codes,
    scene.locks,
    scene.selections,
    new FixedIdGenerator("use"),
    scene.unitOfWork,
    scene.clock,
  );
  async function payingWithCode(email = "ana@example.fr") {
    const opened = await scene.holding(2, email);
    await applier.execute(new ApplyPromoCodeCommand(opened.id, opened.secret, "noel"));
    const started = await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));
    return { opened, started, subject: orderSubject(started.purchaseId) };
  }
  return { ...scene, applier, payingWithCode };
}

describe("Payer avec un code (plan-e4 § 5.3, § 5.6)", () => {
  it("le total porte la remise, ramenée au plancher, et les billets impriment le prix payé", async () => {
    const scene = promoPurchaseScene();
    const { opened, started, subject } = await scene.payingWithCode();

    // 20 % de 1500 = 1200, sous le plancher 1300 : la place paie 1300.
    expect(started.amountCents).toBe(2600);
    expect(scene.purchaseOf(opened.id).totalCents).toBe(2600);
    expect(scene.selections.rows.get(opened.id)?.promo?.state).toBe("paying");

    expect(await scene.settlement.onPaid(subject, "pay", 2600, "first")).toBe("applied");
    expect(scene.tickets.rows.map((ticket) => ticket.snapshot().print.priceCents)).toEqual([
      1300, 1300,
    ]);
    expect(scene.selections.rows.get(opened.id)?.promo?.state).toBe("converted");
    expect(scene.selections.promoCounters.of("pc1").used).toBe(1);
  });

  it("le paiement abandonné rend l'utilisation ; payé tard avec des places, elle est reprise au-delà du maximum, et comptée", async () => {
    const scene = promoPurchaseScene();
    const { opened, subject } = await scene.payingWithCode();
    scene.advance(26);
    expect(await scene.sweeper.execute()).toMatchObject({ abandoned: 1 });
    expect(scene.selections.promoCounters.of("pc1").used).toBe(0);

    // Un autre acheteur prend la dernière utilisation pendant ce temps.
    await scene.payingWithCode("bob@example.fr");
    expect(scene.selections.promoCounters.of("pc1").used).toBe(1);

    expect(await scene.settlement.onPaid(subject, "pay", 2600, "first")).toBe("applied");
    expect(scene.selections.rows.get(opened.id)?.promo?.state).toBe("converted");
    expect(scene.selections.promoCounters.of("pc1")).toMatchObject({ used: 1, overused: 1 });
  });

  it("payé tard sans place, l'utilisation reste rendue", async () => {
    const scene = promoPurchaseScene();
    const { opened, subject } = await scene.payingWithCode();
    scene.advance(26);
    await scene.sweeper.execute();
    scene.paid.retakes = false;
    expect(await scene.settlement.onPaid(subject, "pay", 2600, "first")).toBe("refused");
    expect(scene.selections.rows.get(opened.id)?.promo?.state).toBe("released");
    expect(scene.selections.promoCounters.of("pc1")).toMatchObject({ used: 0, overused: 0 });
  });
});
