import { ContainersCountedError } from "../../errors/packing-container-errors.js";
import { PackingSheetHandedOverError } from "../../errors/packing-problem-errors.js";
import { PackingSheetWithdrawnError } from "../../errors/packing-withdrawal-errors.js";
import type { PackingContainerState } from "../order-contents.js";
import { PackingSheet } from "../packing-sheet.js";

/**
 * **La commande ne partira jamais** — `PackingSheet.closeUndelivered`
 * (`plan-pointage-avant-facture.md`, § 30 S2) : la seule sortie d'une
 * feuille fermée. Instants recopiés, jamais comparés à l'horloge.
 */

const AT = new Date(0);
const CLOSED_AT = new Date(1);
const MARK = { at: AT, by: "staff_1" };

function container(id: string, quantity: number, voided = false): PackingContainerState {
  return {
    id,
    nature: "bag",
    bin: null,
    opened: MARK,
    voided: voided ? MARK : null,
    lines: [{ sku: "CRO", quantity }],
  };
}

function sheet(
  overrides: {
    readonly containerList?: readonly PackingContainerState[];
    readonly packed?: { readonly at: Date; readonly by: string } | null;
    readonly containerMode?: "listed" | "counted";
    readonly withdrawnAt?: Date | null;
    readonly handedOverAt?: Date | null;
  } = {},
): PackingSheet {
  return PackingSheet.fromSnapshot({
    serviceDay: "2030-03-12",
    orderId: "ord_1",
    reference: "ORD-0001",
    packed: overrides.packed ?? null,
    containers: 0,
    lines: [{ sku: "CRO", productName: "Croissant", quantity: 4, packed: null, saleUnit: "piece" }],
    containerMode: overrides.containerMode ?? "listed",
    containerList: overrides.containerList ?? [],
    fulfillmentMethod: "pickup",
    withdrawnAt: overrides.withdrawnAt ?? null,
    handedOverAt: overrides.handedOverAt ?? null,
  });
}

describe("PackingSheet.closeUndelivered", () => {
  it("une feuille FERMÉE sort : contenants vivants annulés, feuille retirée, plus fermée", () => {
    const target = sheet({
      packed: MARK,
      containerList: [container("c1", 3), container("c2", 1), container("c0", 2, true)],
    });

    const released = target.closeUndelivered(CLOSED_AT, "staff_2");

    expect(released).toEqual([
      { sku: "CRO", quantity: 3 },
      { sku: "CRO", quantity: 1 },
    ]);
    expect(target.withdrawnAt).toBe(CLOSED_AT);
    // Une feuille retirée n'est jamais lue « colisée » : `packed_at` ne coexiste pas.
    expect(target.packed).toBeNull();
    const voided = target.containerList.map((entry) => entry.voided);
    expect(voided).toEqual([
      { at: CLOSED_AT, by: "staff_2" },
      { at: CLOSED_AT, by: "staff_2" },
      MARK,
    ]);
  });

  it("une feuille ouverte sans contenant sort aussi, sans rien rendre", () => {
    const target = sheet();

    expect(target.closeUndelivered(CLOSED_AT, "staff_2")).toEqual([]);
    expect(target.withdrawnAt).toBe(CLOSED_AT);
  });

  it("refuse une feuille déjà retirée — l'appelant l'écarte d'abord", () => {
    expect(() => sheet({ withdrawnAt: AT }).closeUndelivered(CLOSED_AT, "staff_2")).toThrow(
      PackingSheetWithdrawnError,
    );
  });

  it("refuse une feuille de l'ancien poste, sans rien muter", () => {
    const target = sheet({ containerMode: "counted", packed: MARK });

    expect(() => target.closeUndelivered(CLOSED_AT, "staff_2")).toThrow(ContainersCountedError);
    expect(target.withdrawnAt).toBeNull();
    expect(target.packed).toEqual(MARK);
  });

  it("refuse une feuille retirée par le client : ce qui était au sac est parti", () => {
    const target = sheet({ packed: MARK, handedOverAt: AT, containerList: [container("c1", 4)] });

    expect(() => target.closeUndelivered(CLOSED_AT, "staff_2")).toThrow(
      PackingSheetHandedOverError,
    );
    expect(target.containerList[0]?.voided).toBeNull();
  });
});
