import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import {
  FixedBasketDiscounts,
  RecordingNoteDiscounts,
  departureRecorderOf,
} from "../../__tests__/departure-doubles.js";
import { remittedOrder } from "../../__tests__/delivered-correction-doubles.js";

/**
 * Les parts de remise d'un bon corrigé après la remise (`plan-pointage-avant-facture.md`,
 * § 34, B2) : elles REMPLACENT les anciennes, aucune quand le bon n'a plus de
 * remise.
 */

describe("DeliveryNoteDepartureRecorder.rewriteAfterCorrection", () => {
  it("un bon sans remise : les anciennes parts partent, aucune ne s'écrit", async () => {
    const parts = new RecordingNoteDiscounts();
    parts.byNote.set("dn_1", [
      { orderDiscountId: "od_1", amountCents: 100, amountTtcCents: null, vatShares: [] },
    ]);
    const note = DeliveryNote.planFromOrder("dn_1", remittedOrder(), new Date(1_000));

    await departureRecorderOf(new FixedBasketDiscounts(), parts).rewriteAfterCorrection(note);

    expect(parts.byNote.has("dn_1")).toBe(false);
  });
});
