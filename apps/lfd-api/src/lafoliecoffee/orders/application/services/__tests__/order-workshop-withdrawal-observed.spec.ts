import {
  cancellationSubject,
  ScriptedDesk,
  ScriptedPackingDesk,
} from "../../../cancellation/application/commands/__tests__/cancellation-doubles.js";
import { ObservedClosureRefusedError } from "../../../cancellation/domain/errors/observed-cancellation-errors.js";
import { OrderNotCancellableError } from "../../../cancellation/domain/errors/order-cancellation-errors.js";
import { OBSERVED } from "../../../cancellation/domain/services/cancellation-allowance.js";
import { OrderWorkshopWithdrawal } from "../order-workshop-withdrawal.js";

/**
 * Les ateliers sous l'annulation constatée (`plan-pointage-avant-facture.md`,
 * § 30 S1) : le fournil sous `before_packing`, livraison comprise ; le
 * colisage par `closeUndelivered`, jamais `withdraw`.
 */

const STAFF = { kind: "staff", staffUserId: "fiche-marie" } as const;

describe("OrderWorkshopWithdrawal sous `observed`", () => {
  it.each(["pickup", "delivery"] as const)(
    "le fournil retire sous `before_packing` (%s)",
    async (fulfillmentMethod) => {
      const bakery = new ScriptedDesk("withdrawn");
      const workshops = new OrderWorkshopWithdrawal(bakery, new ScriptedPackingDesk());

      await workshops.withdraw(cancellationSubject({ fulfillmentMethod }), OBSERVED, STAFF);

      expect(bakery.allowances).toEqual(["before_packing"]);
    },
  );

  it("inscrite : le colisage FERME la feuille, il ne la retire pas", async () => {
    const trace: string[] = [];
    const packing = new ScriptedPackingDesk("packed", trace);
    const workshops = new OrderWorkshopWithdrawal(
      new ScriptedDesk("withdrawn_after_inscription", trace),
      packing,
    );

    const after = await workshops.withdraw(
      cancellationSubject({ status: "ready", fulfillmentMethod: "delivery" }),
      OBSERVED,
      STAFF,
    );

    expect(after).toBe(true);
    expect(trace).toEqual(["withdraw:2026-10-13:ord_1", "packing-close:2026-10-13:ord_1"]);
    expect(packing.calls).toEqual([]);
    expect(packing.closures).toEqual([{ day: "2026-10-13", orderId: "ord_1", by: "fiche-marie" }]);
  });

  it("pas inscrite : aucune feuille à fermer", async () => {
    const packing = new ScriptedPackingDesk();
    const workshops = new OrderWorkshopWithdrawal(new ScriptedDesk("withdrawn"), packing);

    await expect(workshops.withdraw(cancellationSubject(), OBSERVED, STAFF)).resolves.toBe(false);
    expect(packing.closures).toEqual([]);
  });

  it("vitrine : aucun atelier n'est appelé, même constatée", async () => {
    const trace: string[] = [];
    const workshops = new OrderWorkshopWithdrawal(
      new ScriptedDesk("withdrawn_after_inscription", trace),
      new ScriptedPackingDesk("withdrawn", trace),
    );

    await workshops.withdraw(cancellationSubject({ supply: "shelf" }), OBSERVED, STAFF);

    expect(trace).toEqual([]);
  });

  it.each(["delivery_bin_loaded", "counted_sheet"] as const)(
    "le colisage refuse (%s) : refus nommé de l'annulation constatée",
    async (outcome) => {
      const workshops = new OrderWorkshopWithdrawal(
        new ScriptedDesk("withdrawn_after_inscription"),
        new ScriptedPackingDesk("withdrawn", [], outcome),
      );

      const refusal = await workshops
        .withdraw(cancellationSubject(), OBSERVED, STAFF)
        .catch((error: unknown) => error);

      expect(refusal).toBeInstanceOf(ObservedClosureRefusedError);
      expect(refusal).toMatchObject({ code: `orders.observed_cancel.${outcome}` });
    },
  );

  it("le fournil dit « inscrite » (une autorisation qu'il n'applique pas) : refus « inscrite »", async () => {
    const workshops = new OrderWorkshopWithdrawal(
      new ScriptedDesk("inscribed"),
      new ScriptedPackingDesk(),
    );

    const refusal = await workshops
      .withdraw(cancellationSubject({ fulfillmentMethod: "delivery" }), OBSERVED, STAFF)
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(OrderNotCancellableError);
    expect(refusal).toMatchObject({ block: { kind: "inscribed" } });
  });
});
