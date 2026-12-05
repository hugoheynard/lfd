import { MemoryOrderCollections } from "../../commands/__tests__/collection-doubles.js";
import { OrderCollection } from "../../../domain/entities/order-collection.js";
import { NothingDueOrderError } from "../../../domain/errors/nothing-due-errors.js";
import { AccountOrderRevaluing } from "../account-order-revaluing.js";
import { AccountOrderSettling } from "../account-order-settling.js";

/**
 * La comptabilité répond au solde d'une commande au compte (plan E6c2, § 4
 * BLOQUANT 5). L'instant n'est que recopié.
 */

const AT = new Date("2026-10-25T09:00:00.000Z");
const LATER = new Date("2026-10-25T10:00:00.000Z");

/** Compte les écritures : une ligne inchangée ne se réécrit pas. */
class CountingCollections extends MemoryOrderCollections {
  writes = 0;

  override saveAll(collections: readonly OrderCollection[]): Promise<void> {
    this.writes += 1;
    return super.saveAll(collections);
  }
}

describe("AccountOrderSettling — l'encaissement suit le solde", () => {
  it("recale la ligne due sur le montant facturable", async () => {
    const collections = new CountingCollections();
    collections.saved.set("o1", OrderCollection.due("o1", 1_000, AT));

    await new AccountOrderSettling(collections).alignOnSettlement("o1", 400, LATER);

    expect(collections.saved.get("o1")?.toPersistence().amountCents).toBe(400);
    expect(collections.writes).toBe(1);
  });

  it("sans ligne, rien à écrire : elle naîtra du montant facturable", async () => {
    const collections = new CountingCollections();

    await new AccountOrderSettling(collections).alignOnSettlement("o1", 400, LATER);

    expect(collections.saved.size).toBe(0);
    expect(collections.writes).toBe(0);
  });

  it("une ligne déjà au bon montant n'est pas réécrite", async () => {
    const collections = new CountingCollections();
    collections.saved.set("o1", OrderCollection.due("o1", 400, AT));

    await new AccountOrderSettling(collections).alignOnSettlement("o1", 400, LATER);

    expect(collections.writes).toBe(0);
  });
});

describe("AccountOrderSettling — un solde à zéro n'a rien à régler (plan des commandes à zéro, § 2.1)", () => {
  it.each(["due", "excluded"] as const)(
    "une ligne %s passe à « rien à régler », montant 0",
    async (state) => {
      const collections = new CountingCollections();
      const open = OrderCollection.due("o1", 1_000, AT);
      if (state === "excluded") {
        open.exclude("no_mandate", AT);
      }
      collections.saved.set("o1", open);

      await new AccountOrderSettling(collections).alignOnSettlement("o1", 0, LATER);

      expect(collections.saved.get("o1")?.toPersistence()).toMatchObject({
        state: "nothing_due",
        amountCents: 0,
        exclusionReason: null,
      });
      expect(collections.writes).toBe(1);
    },
  );

  it("une ligne engagée garde son état et son montant, même à zéro", async () => {
    const collections = new CountingCollections();
    const batched = OrderCollection.due("o1", 1_000, AT);
    batched.batch("lot_1", 1, AT);
    collections.saved.set("o1", batched);

    await new AccountOrderSettling(collections).alignOnSettlement("o1", 0, LATER);

    expect(collections.saved.get("o1")?.toPersistence()).toMatchObject({
      state: "batched",
      amountCents: 1_000,
    });
    expect(collections.writes).toBe(0);
  });

  it("un solde positif sur une ligne « rien à régler » est refusé, en nommant le cas", async () => {
    const collections = new CountingCollections();
    collections.saved.set("o1", OrderCollection.nothingDue("o1", AT));

    await expect(
      new AccountOrderSettling(collections).alignOnSettlement("o1", 400, LATER),
    ).rejects.toBeInstanceOf(NothingDueOrderError);
    expect(collections.writes).toBe(0);
  });
});

describe("AccountOrderRevaluing — une révision vers zéro (plan des commandes à zéro, § 2.1)", () => {
  it("une ligne due passe à « rien à régler »", async () => {
    const collections = new CountingCollections();
    collections.saved.set("o1", OrderCollection.due("o1", 1_000, AT));

    await new AccountOrderRevaluing(collections).revalue("o1", 0, LATER);

    expect(collections.saved.get("o1")?.toPersistence()).toMatchObject({
      state: "nothing_due",
      amountCents: 0,
    });
  });

  it("une révision qui remonte un bon « rien à régler » au-dessus de zéro est refusée", async () => {
    const collections = new CountingCollections();
    collections.saved.set("o1", OrderCollection.nothingDue("o1", AT));

    await expect(
      new AccountOrderRevaluing(collections).revalue("o1", 3_000, LATER),
    ).rejects.toThrow(/annuler et la repasser/);
    expect(collections.writes).toBe(0);
  });
});
