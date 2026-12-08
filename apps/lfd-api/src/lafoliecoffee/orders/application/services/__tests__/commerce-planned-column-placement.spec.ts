import type { PlannedColumnPlacementRequest } from "../../../../../recurring/channels/commerce/index.js";
import { CommercePlannedColumnPlacement } from "../commerce-planned-column-placement.js";
import { PLANNED_BUYER_LEFT, PLANNED_PUBLIC_PAYER } from "../planned-column-refusals.js";
import type {
  UnattendedBuyerRefusal,
  UnattendedOrderOutcome,
  UnattendedOrderRequest,
} from "../unattended-order-placement.js";
import { UnattendedOrdering } from "../unattended-ordering.js";

/** Un double du port : il rend ce qu'on lui dit, et retient ce qu'on lui a demandé. */
class StubOrdering extends UnattendedOrdering {
  readonly placed: UnattendedOrderRequest[] = [];

  constructor(
    private readonly refusal: UnattendedBuyerRefusal | null,
    private readonly outcome: UnattendedOrderOutcome,
  ) {
    super();
  }

  buyerRefusal(): Promise<UnattendedBuyerRefusal | null> {
    return Promise.resolve(this.refusal);
  }

  place(request: UnattendedOrderRequest): Promise<UnattendedOrderOutcome> {
    this.placed.push(request);
    return Promise.resolve(this.outcome);
  }
}

const PLACED: UnattendedOrderOutcome = { kind: "placed", orderId: "o_1", orderNumber: "LFC-0001" };

const REQUEST: PlannedColumnPlacementRequest = {
  columnId: "col_1",
  serviceDay: "2030-01-15",
  buyerUserId: "u_buyer",
  companyId: "co_1",
  routing: {
    method: "pickup",
    deliveryAddress: null,
    pickupAddressId: "pk_1",
    window: { start: "08:00", end: "10:00" },
  },
  lines: [{ sku: "VIE-001-1", quantity: 3 }],
};

describe("CommercePlannedColumnPlacement", () => {
  it("l'acheteur parti : refus nommé, rien n'est passé", async () => {
    const ordering = new StubOrdering("buyer_left", PLACED);
    const outcome = await new CommercePlannedColumnPlacement(ordering).place(REQUEST);
    expect(outcome).toEqual({ kind: "refused", ...PLANNED_BUYER_LEFT });
    expect(ordering.placed).toHaveLength(0);
  });

  it("un payeur public : refus nommé, rien n'est passé", async () => {
    const ordering = new StubOrdering("public_payer", PLACED);
    const outcome = await new CommercePlannedColumnPlacement(ordering).place(REQUEST);
    expect(outcome).toEqual({ kind: "refused", ...PLANNED_PUBLIC_PAYER });
    expect(ordering.placed).toHaveLength(0);
  });

  it("passe la colonne avec sa provenance, sans note, aux CGV en vigueur", async () => {
    const ordering = new StubOrdering(null, PLACED);
    const outcome = await new CommercePlannedColumnPlacement(ordering).place(REQUEST);
    expect(outcome).toEqual(PLACED);
    expect(ordering.placed).toEqual([
      {
        companyId: "co_1",
        buyerUserId: "u_buyer",
        serviceDay: "2030-01-15",
        routing: REQUEST.routing,
        lines: REQUEST.lines,
        note: "",
        salesTerms: null,
        provenance: { plannedColumnId: "col_1" },
      },
    ]);
  });

  it("relaie le refus de la passation avec sa cause et sa phrase, sans le drapeau « final »", async () => {
    const ordering = new StubOrdering(null, {
      kind: "refused",
      cause: "unavailable_sku",
      reason: "Article inconnu au catalogue : VIE-001-1.",
      final: false,
    });
    const outcome = await new CommercePlannedColumnPlacement(ordering).place(REQUEST);
    expect(outcome).toEqual({
      kind: "refused",
      cause: "unavailable_sku",
      reason: "Article inconnu au catalogue : VIE-001-1.",
    });
  });
});
