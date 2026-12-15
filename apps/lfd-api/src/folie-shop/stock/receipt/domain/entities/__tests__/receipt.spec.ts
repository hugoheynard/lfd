import {
  CurrencyNotInReceiptError,
  ExchangeRateMissingError,
  InvalidCountError,
  NothingCountedError,
  NothingReceivedError,
  OrderItemNotAttachableError,
  PurchasePriceMissingError,
  ReceiptValidatedError,
  ScanNotSetAsideError,
  ScansSetAsideError,
  ShipmentNotReceivableError,
  SkuAnnouncedError,
  UnexpectedItemsPendingError,
} from "../../errors/receipt-errors.js";
import { ExchangeRate } from "../../value-objects/exchange-rate.js";
import { countedLines } from "../receipt-state.js";
import { scanTarget, type ScanTarget, type SetAsideOutcome } from "../receipt-scan.js";
import type { Receipt } from "../receipt.js";
import {
  announced,
  AT,
  carton,
  openedReceipt,
  piece,
  purchase,
  RATE_DAY,
  usdRate,
} from "./receipt-fixtures.js";

let scans = 0;
function scan(
  receipt: Receipt,
  target: ScanTarget | SetAsideOutcome,
  condition: "good" | "damaged" = "good",
): string {
  scans += 1;
  const scanId = `scan-${String(scans)}`;
  receipt.record({ scanId, code: `code-${scanId}`, condition }, target, AT);
  return scanId;
}

const linesOf = (receipt: Receipt) =>
  countedLines(receipt.toPersistence()).map(({ orderItemId, good, damaged }) => [
    orderItemId,
    good,
    damaged,
  ]);

const attachable = (sku = "TEE") => ({
  orderItemId: "it-9",
  orderReference: "PO-9",
  supplierName: "Atelier Ningbo",
  currencyCode: "USD",
  sku,
  remaining: 4,
});

describe("ouvrir une réception", () => {
  it("recopie l'attendu de chaque ligne, dans l'ordre des commandes", () => {
    const state = openedReceipt().toPersistence();
    expect(state.status).toBe("counting");
    expect(state.lines.map((line) => [line.orderItemId, line.expected, line.attached])).toEqual([
      ["it-1", 10, false],
      ["it-2", 5, false],
      ["it-3", 8, false],
    ]);
  });

  it("refuse un conteneur qui n'est pas arrivé, en disant son état", () => {
    const enRoute = announced({ awaitsReceipt: false, stateLabel: "en route" });
    expect(() => openedReceipt(enRoute)).toThrow(ShipmentNotReceivableError);
    expect(() => openedReceipt(enRoute)).toThrow(/en route/);
  });
});

describe("compter au scan", () => {
  it("ajoute une pièce, bonne ou abîmée, à la première commande qui l'attend", () => {
    const receipt = openedReceipt();
    for (let n = 0; n < 11; n += 1) scan(receipt, piece("MUG"));
    scan(receipt, piece("MUG"), "damaged");
    expect(linesOf(receipt)).toEqual([
      ["it-1", 10, 0],
      ["it-2", 1, 1],
      ["it-3", 0, 0],
    ]);
  });

  it("un carton compte son contenu à sa ligne, quel que soit l'ordre des lectures", () => {
    const cartonFirst = openedReceipt();
    scan(cartonFirst, carton("c-1", "it-2", "MUG", 5));
    for (let n = 0; n < 3; n += 1) scan(cartonFirst, piece("MUG"));
    const cartonLast = openedReceipt();
    for (let n = 0; n < 3; n += 1) scan(cartonLast, piece("MUG"));
    scan(cartonLast, carton("c-1", "it-2", "MUG", 5));
    expect(linesOf(cartonFirst)).toEqual([
      ["it-1", 3, 0],
      ["it-2", 5, 0],
      ["it-3", 0, 0],
    ]);
    expect(linesOf(cartonLast)).toEqual(linesOf(cartonFirst));
  });

  it("le même carton relu ne se recompte pas, et la lecture reste écrite", () => {
    const receipt = openedReceipt();
    scan(receipt, carton("c-1", "it-1", "MUG", 10));
    scan(receipt, carton("c-1", "it-1", "MUG", 10));
    expect(receipt.toPersistence().counts).toMatchObject([{ sku: "MUG", good: 10 }]);
    expect(receipt.newScans.map((written) => written.outcome)).toEqual([
      "counted",
      "carton_already_counted",
    ]);
  });

  it("deux cartons fournisseur identiques comptent deux fois", () => {
    const receipt = openedReceipt();
    const pack: ScanTarget = {
      kind: "pack",
      id: "pk-1",
      contents: [
        { sku: "MUG", pieces: 2, orderItemId: null },
        { sku: "CAP", pieces: 1, orderItemId: null },
      ],
    };
    scan(receipt, pack);
    scan(receipt, pack);
    expect(receipt.toPersistence().counts).toMatchObject([
      { sku: "MUG", good: 4 },
      { sku: "CAP", good: 2 },
    ]);
  });

  it("un carton dont la ligne a quitté le conteneur compte comme des pièces libres", () => {
    const receipt = openedReceipt();
    scan(receipt, carton("c-1", "it-gone", "MUG", 4));
    expect(linesOf(receipt)[0]).toEqual(["it-1", 4, 0]);
  });

  it("un code inconnu est mis de côté, retient la validation, puis s'écarte", () => {
    const receipt = openedReceipt();
    receipt.setRate(usdRate());
    scan(receipt, piece("MUG"));
    const scanId = scan(receipt, "unknown_code");
    expect(() => receipt.assertReady()).toThrow(ScansSetAsideError);
    expect(() => receipt.assertReady()).toThrow(`code-${scanId}`);
    receipt.dismissScan(scanId, AT);
    expect(receipt.dismissals).toEqual([{ scanId, at: AT }]);
    expect(() => receipt.assertReady()).not.toThrow();
    expect(() => receipt.dismissScan(scanId, AT)).toThrow(ScanNotSetAsideError);
  });

  it("un code que deux choses portent n'est pas tranché à la place de l'équipe", () => {
    const parcel = { kind: "carton", id: "c-1", contents: [] } as const;
    expect(scanTarget("MUG", [parcel])).toBe("ambiguous_code");
    expect(scanTarget(undefined, [parcel, { ...parcel, id: "c-2" }])).toBe("ambiguous_code");
    expect(scanTarget(undefined, [])).toBe("unknown_code");
    expect(scanTarget(undefined, [parcel])).toBe(parcel);
    expect(scanTarget("MUG", [])).toEqual(piece("MUG"));
  });
});

describe("corriger le compté à la main", () => {
  it("remplace ce que les lectures avaient donné, sans déranger la ligne du carton", () => {
    const receipt = openedReceipt();
    scan(receipt, carton("c-1", "it-2", "MUG", 5));
    expect(receipt.correctCount("MUG", { good: 4, damaged: 0 })).toBe(true);
    expect(linesOf(receipt).slice(0, 2)).toEqual([
      ["it-1", 0, 0],
      ["it-2", 4, 0],
    ]);
    expect(receipt.correctCount("MUG", { good: 4, damaged: 0 })).toBe(false);
  });

  it("remis à zéro, le compté repart de la première commande", () => {
    const receipt = openedReceipt();
    scan(receipt, carton("c-1", "it-2", "MUG", 5));
    receipt.correctCount("MUG", { good: 0, damaged: 0 });
    scan(receipt, piece("MUG"));
    expect(linesOf(receipt)[0]).toEqual(["it-1", 1, 0]);
  });

  it.each([-1, 1.5, 1_000_001, Number.NaN])("refuse %p pièces", (good) => {
    expect(() => openedReceipt().correctCount("MUG", { good, damaged: 0 })).toThrow(
      InvalidCountError,
    );
  });
});

describe("une pièce que le conteneur n'annonçait pas", () => {
  function withTee(): Receipt {
    const receipt = openedReceipt();
    receipt.setRate(usdRate());
    scan(receipt, piece("TEE"));
    return receipt;
  }

  it("retient la validation tant qu'elle n'est ni rattachée ni déclarée", () => {
    expect(() => withTee().assertReady()).toThrow(UnexpectedItemsPendingError);
  });

  it("rattachée, elle devient une ligne de cette commande", () => {
    const receipt = withTee();
    expect(receipt.attach("TEE", attachable(), "line-9")).toBe(true);
    expect(receipt.attach("TEE", attachable(), "line-10")).toBe(false);
    expect(linesOf(receipt).at(-1)).toEqual(["it-9", 1, 0]);
    expect(() => receipt.assertReady()).not.toThrow();
  });

  it("change d'avis : hors commande, puis rattachée", () => {
    const receipt = withTee();
    receipt.attach("TEE", attachable(), "line-9");
    expect(receipt.declareOffOrder("TEE")).toBe(true);
    expect(receipt.declareOffOrder("TEE")).toBe(false);
    expect(receipt.toPersistence().lines).toHaveLength(3);
    expect(receipt.offOrder).toMatchObject([{ sku: "TEE", good: 1 }]);
    receipt.attach("TEE", attachable(), "line-10");
    expect(receipt.offOrder).toEqual([]);
    expect(receipt.toPersistence().lines).toHaveLength(4);
  });

  it("refuse un SKU annoncé, pas compté, ou une commande d'un autre SKU", () => {
    const receipt = withTee();
    scan(receipt, piece("MUG"));
    expect(() => receipt.declareOffOrder("MUG")).toThrow(SkuAnnouncedError);
    expect(() => receipt.attach("MUG", attachable("MUG"), "x")).toThrow(SkuAnnouncedError);
    expect(() => receipt.declareOffOrder("HAT")).toThrow(NothingCountedError);
    expect(() => receipt.attach("TEE", attachable("HAT"), "x")).toThrow(
      OrderItemNotAttachableError,
    );
    expect(() => receipt.attach("TEE", undefined, "x")).toThrow(OrderItemNotAttachableError);
  });
});

describe("le change", () => {
  it("se saisit pour les devises des commandes, jamais pour l'euro", () => {
    const receipt = openedReceipt();
    expect(receipt.setRate(usdRate())).toBe(true);
    expect(receipt.setRate(usdRate())).toBe(false);
    expect(receipt.setRate(usdRate("1.3"))).toBe(true);
    expect(receipt.toPersistence().rates).toHaveLength(1);
    for (const currencyCode of ["EUR", "CNY"]) {
      const rate = ExchangeRate.of({
        currencyCode,
        perEuro: "1",
        ratedOn: RATE_DAY,
        source: "x",
        today: RATE_DAY,
      });
      expect(() => receipt.setRate(rate)).toThrow(CurrencyNotInReceiptError);
    }
  });

  it("manque : la validation le dit, par devise reçue seulement", () => {
    const receipt = openedReceipt();
    scan(receipt, piece("MUG"));
    expect(() => receipt.assertReady()).toThrow(ExchangeRateMissingError);
    expect(() => receipt.assertReady()).toThrow(/USD/);
  });
});

describe("valider la réception", () => {
  it("valorise les lignes reçues, et les frais au millicentime", () => {
    const receipt = openedReceipt();
    receipt.setRate(usdRate("1.25"));
    receipt.correctCount("MUG", { good: 11, damaged: 1 });
    // 10 mugs à 5 $ = 40 € ; 2 mugs à 10 $ = 16 € ; 7,01 € de frais à la valeur.
    const valued = receipt.validate(
      purchase({ "it-1": 500, "it-2": 1000, "it-3": 900 }, [
        { amountCents: 701, allocation: "value" },
      ]),
      AT,
    );
    expect(valued.unallocatedMillicents).toBe(0n);
    expect(valued.lines).toMatchObject([
      {
        orderItemId: "it-1",
        good: 10,
        damaged: 0,
        goodsMillicents: 4_000_000n,
        landedMillicents: 500_714n,
      },
      {
        orderItemId: "it-2",
        good: 1,
        damaged: 1,
        goodsMillicents: 1_600_000n,
        landedMillicents: 200_286n,
      },
    ]);
    expect(receipt.toPersistence()).toMatchObject({ status: "validated", validatedAt: AT });
  });

  it("est définitive : plus aucun geste ne passe", () => {
    const receipt = openedReceipt();
    receipt.setRate(usdRate());
    scan(receipt, piece("MUG"));
    const prices = purchase({ "it-1": 500, "it-2": 1, "it-3": 1 });
    receipt.validate(prices, AT);
    const gestures = [
      () => receipt.validate(prices, AT),
      () => scan(receipt, piece("MUG")),
      () => receipt.correctCount("MUG", { good: 2, damaged: 0 }),
      () => receipt.setRate(usdRate("2")),
      () => receipt.changeBin("w-a1"),
      () => receipt.declareOffOrder("TEE"),
      () => receipt.dismissScan("scan", AT),
    ];
    for (const gesture of gestures) expect(gesture).toThrow(ReceiptValidatedError);
  });

  it("refuse une réception où rien n'est compté", () => {
    const receipt = openedReceipt();
    expect(() => receipt.assertReady()).toThrow(NothingReceivedError);
    receipt.correctCount("MUG", { good: 1, damaged: 0 });
    receipt.correctCount("MUG", { good: 0, damaged: 0 });
    expect(() => receipt.assertReady()).toThrow(NothingReceivedError);
  });

  it("n'invente pas un prix que les achats n'ont pas rendu", () => {
    const receipt = openedReceipt();
    receipt.setRate(usdRate());
    scan(receipt, piece("MUG"));
    expect(() => receipt.validate(purchase({}), AT)).toThrow(PurchasePriceMissingError);
    expect(receipt.toPersistence().status).toBe("counting");
  });
});
