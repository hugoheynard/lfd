import { MemoryOrderCollections } from "../../commands/__tests__/collection-doubles.js";
import { OrderCollection } from "../../../domain/entities/order-collection.js";
import { OrderCollectionTransitionError } from "../../../domain/errors/collection-errors.js";
import { MemoryOrderBillableAmounts, memoryNothingDue } from "./invoice-issuer-doubles.js";

/**
 * L'écrivain des lignes `nothing_due` à l'émission (plan
 * `plan-commandes-a-zero-et-offertes.md`, § 2.1) : chaque bon cité à
 * montant facturable nul passe par l'agrégat, jamais par un écrasement.
 */

const AT = new Date("2026-10-25T09:00:00.000Z");

function scene(amounts: Readonly<Record<string, number>>) {
  const billable = new MemoryOrderBillableAmounts();
  for (const [orderId, cents] of Object.entries(amounts)) {
    billable.amounts.set(orderId, cents);
  }
  const collections = new MemoryOrderCollections();
  return { collections, recording: memoryNothingDue(billable, collections) };
}

describe("NothingDueRecording — le bon à zéro reçoit sa ligne à l'émission", () => {
  it("un bon à zéro sans ligne en reçoit une « rien à régler » ; un bon positif, rien", async () => {
    const { collections, recording } = scene({ zero: 0, positive: 5_000 });

    await recording.record(["positive", "zero"]);

    expect(collections.saved.get("zero")?.toPersistence()).toMatchObject({
      state: "nothing_due",
      amountCents: 0,
    });
    expect(collections.saved.has("positive")).toBe(false);
  });

  it("une ligne ouverte d'un bon à zéro change d'état, sans être remplacée", async () => {
    const { collections, recording } = scene({ zero: 0 });
    const excluded = OrderCollection.due("zero", 1_000, AT);
    excluded.exclude("no_mandate", AT);
    collections.saved.set("zero", excluded);

    await recording.record(["zero"]);

    expect(collections.saved.get("zero")).toBe(excluded);
    expect(excluded.toPersistence()).toMatchObject({
      state: "nothing_due",
      exclusionReason: null,
    });
  });

  it("une ligne déjà « rien à régler » n'est pas réécrite", async () => {
    const { collections, recording } = scene({ zero: 0 });
    const line = OrderCollection.nothingDue("zero", AT);
    collections.saved.set("zero", line);

    await recording.record(["zero"]);

    expect(line.toPersistence().updatedAt).toBe(AT);
  });

  it("une ligne engagée d'un bon à zéro est refusée par l'agrégat : l'émission échoue", async () => {
    const { collections, recording } = scene({ zero: 0 });
    const batched = OrderCollection.due("zero", 1_000, AT);
    batched.batch("lot_1", 1, AT);
    collections.saved.set("zero", batched);

    await expect(recording.record(["zero"])).rejects.toBeInstanceOf(OrderCollectionTransitionError);
  });
});
