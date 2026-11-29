import { orderPointageBlockers, UNPOINTED_NAMED_MAX } from "../order-pointage-blocker.js";

/** Le manque d'une facture retenue faute de pointage (`plan-pointage-avant-facture.md`, § 28). */
function bon(
  index: number,
  notPointed: boolean,
): { reference: string; receivedOn: string; notPointed?: boolean } {
  return {
    reference: `ORD-${String(index).padStart(3, "0")}`,
    receivedOn: "2026-09-16",
    ...(notPointed ? { notPointed: true } : {}),
  };
}

describe("orderPointageBlockers — un seul manque par facture", () => {
  it("rien à dire quand tout est pointé", () => {
    expect(orderPointageBlockers([bon(1, false), bon(2, false)])).toEqual([]);
  });

  it("nomme les bons non pointés et dit la sortie", () => {
    const [blocker, ...others] = orderPointageBlockers([bon(1, true), bon(2, false), bon(3, true)]);

    expect(others).toEqual([]);
    expect(blocker?.code).toBe("order_not_pointed");
    expect(blocker?.message).toContain("2 bon(s) ne sont pas pointés : ORD-001, ORD-003.");
    expect(blocker?.message).toContain("pointez-les dans Comptabilité › Rattrapages");
    expect(blocker?.message).toContain("puis émettez la facture de cette clôture");
  });

  it("au-delà de dix, nomme les dix premiers et compte le reste", () => {
    const orders = Array.from({ length: UNPOINTED_NAMED_MAX + 3 }, (_, i) => bon(i + 1, true));

    const [blocker] = orderPointageBlockers(orders);

    expect(blocker?.message).toContain("13 bon(s) ne sont pas pointés");
    expect(blocker?.message).toContain("ORD-010 et 3 autre(s)");
    expect(blocker?.message).not.toContain("ORD-011");
  });
});
