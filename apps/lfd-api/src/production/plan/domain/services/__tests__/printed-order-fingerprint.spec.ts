import {
  orderLine,
  producibleOrder,
} from "../../../../channels/commerce/__tests__/producible-order.fixture.js";
import type { ProducibleOrder } from "../../../../channels/commerce/day-orders.reader.js";
import { arrestPreviewOf } from "../../../../day/index.js";
import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import {
  changedSince,
  printedFingerprintsOf,
  printedOrderFingerprint,
} from "../printed-order-fingerprint.js";

/** Une commande telle que l'arrêt la figerait. */
function frozen(orderId: string, ...overrides: readonly Partial<ProducibleOrder>[]) {
  const merged = overrides.reduce<Partial<ProducibleOrder>>((all, one) => ({ ...all, ...one }), {});
  const order = producibleOrder(orderId, merged);
  const [snapshot] = arrestPreviewOf([order], new Set(), []).orders;
  if (snapshot === undefined) {
    throw new RangeError("la commande n'a pas été figée");
  }
  return snapshot;
}

const SHEET = {
  tradeName: "Les Trois Ponts",
  legalName: "SARL Trois Ponts",
  pickupLabel: null,
  address: { line1: "3 rue du Four", line2: "", postalCode: "75011", city: "Paris" },
  window: { start: "07:00", end: "08:00" },
  contact: { source: "order" as const, name: "Marie", phone: "0600000000" },
  signatureRequired: false,
  note: "Sonner deux fois",
  recurring: false,
  externalOrderNumber: null,
  crate: null,
  customerPhone: "",
  settlement: null,
  addressNote: "",
  procedure: [],
};

/**
 * Les empreintes de ces commandes avant que le bon ne porte la référence du
 * client, calculées par le code d'avant : une commande sans référence doit
 * les garder au caractère près, sans quoi chaque fiche déjà tirée se dirait
 * « Modifiée » au tirage suivant.
 */
const BEFORE_REFERENCE = {
  withSheet: "cdd9ff465c74209883babac524da389c717ae4f2fa6238ec2233691dc8538805",
  withoutSheet: "a6d1d1546cc915e3438bb716712a8687e5977bc29e07c17996d34858daab457d",
};

describe("l'empreinte d'une commande imprimée", () => {
  it("est la même pour deux tirages des mêmes commandes", () => {
    expect(printedOrderFingerprint(frozen("ord_1", { sheetDetails: SHEET }))).toBe(
      printedOrderFingerprint(frozen("ord_1", { sheetDetails: SHEET })),
    );
  });

  it.each([
    ["la quantité d'une ligne", { lines: [orderLine("VIE-001", 41, "Croissant")] }],
    ["l'échéance", { dueAt: "07:30" }],
    ["l'adresse", { sheetDetails: { ...SHEET, address: { ...SHEET.address, city: "Lyon" } } }],
    ["la fenêtre", { sheetDetails: { ...SHEET, window: { start: null, end: "08:00" } } }],
    ["la note", { sheetDetails: { ...SHEET, note: "" } }],
  ])("change quand %s change", (_what, change) => {
    const before = frozen("ord_1", { sheetDetails: SHEET });
    const after = frozen("ord_1", { sheetDetails: SHEET }, change);
    expect(printedOrderFingerprint(after)).not.toBe(printedOrderFingerprint(before));
  });

  it("sans référence du client, l'empreinte est celle d'avant la référence (§ 4)", () => {
    expect(printedOrderFingerprint(frozen("ord_1", { sheetDetails: SHEET }))).toBe(
      BEFORE_REFERENCE.withSheet,
    );
    expect(printedOrderFingerprint(frozen("ord_1"))).toBe(BEFORE_REFERENCE.withoutSheet);
  });

  it("change quand la référence du client apparaît, change ou disparaît", () => {
    const without = printedOrderFingerprint(frozen("ord_1", { sheetDetails: SHEET }));
    const given = printedOrderFingerprint(
      frozen("ord_1", { sheetDetails: { ...SHEET, externalOrderNumber: "PO-777" } }),
    );
    const changed = printedOrderFingerprint(
      frozen("ord_1", { sheetDetails: { ...SHEET, externalOrderNumber: "PO-778" } }),
    );

    expect(given).not.toBe(without);
    expect(changed).not.toBe(given);
  });

  it("sans consignes de l'adresse, l'empreinte reste celle d'avant elles ; avec, elle change", () => {
    const without = printedOrderFingerprint(frozen("ord_1", { sheetDetails: SHEET }));
    const noted = printedOrderFingerprint(
      frozen("ord_1", { sheetDetails: { ...SHEET, addressNote: "Porte du fond" } }),
    );
    const steps = printedOrderFingerprint(
      frozen("ord_1", { sheetDetails: { ...SHEET, procedure: [{ title: "Quai", body: "" }] } }),
    );

    expect(without).toBe(BEFORE_REFERENCE.withSheet);
    expect(noted).not.toBe(without);
    expect(steps).not.toBe(without);
  });

  it("ne dépend pas de ce que la fiche n'imprime pas : l'état de colisage", () => {
    const order = frozen("ord_1");
    const packed: ProductionOrderSnapshot = {
      ...order,
      packed: { at: new Date(0), by: "staff_1" },
    };
    expect(printedOrderFingerprint(packed)).toBe(printedOrderFingerprint(order));
  });
});

describe("nouvelles ou modifiées depuis un tirage", () => {
  const kept = frozen("ord_kept");
  const edited = frozen("ord_edited");
  const printed = printedFingerprintsOf([kept, edited, frozen("ord_gone")]);

  it("garde la commande nouvelle et la commande modifiée, jamais l'inchangée", () => {
    const now = [kept, frozen("ord_edited", { dueAt: "06:00" }), frozen("ord_new")];
    expect([...changedSince(now, printed)]).toEqual(["ord_edited", "ord_new"]);
  });

  it("ne rend rien quand rien n'a bougé — une commande partie n'a pas de fiche à refaire", () => {
    expect(changedSince([kept, edited], printed).size).toBe(0);
  });
});
