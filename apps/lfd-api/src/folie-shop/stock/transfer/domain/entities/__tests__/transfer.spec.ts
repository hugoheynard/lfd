import { InvalidStockQuantityError } from "../../../../ledger/domain/errors/ledger-errors.js";
import {
  ArrivalDayMissingError,
  DuplicateTransferSkuError,
  EmptyTransferError,
  InvalidTransferCountError,
  InvalidTransferDayError,
  NothingArrivedError,
  NothingPickedError,
  PickMismatchError,
  TransferLineNotFoundError,
  TransferOverCountError,
  TransferScanNotSetAsideError,
  TransferScansSetAsideError,
  TransferStatusError,
} from "../../errors/transfer-errors.js";
import { assertRoute } from "../../services/transfer-route.js";
import { isLate } from "../transfer-state.js";
import { Transfer } from "../transfer.js";
import { ALL_PICKED, AT, draft, places, prepared, shipped } from "./transfer-fixtures.js";

const receive = (transfer: Transfer, everythingLost = false) =>
  transfer.receive({ binId: "s-gen", everythingLost, at: AT });

describe("Transfer — le brouillon", () => {
  it("pose, corrige et retire une ligne ; retirer oublie ce qui en était pris", () => {
    const transfer = prepared();
    transfer.setPicks(ALL_PICKED);
    transfer.reopen();
    expect(transfer.setLine("TEE", 4)).toBe(true);
    expect(transfer.setLine("TEE", 4)).toBe(false);
    expect(transfer.setLine("MUG", 1)).toBe(true);
    transfer.removeLine("CAP");
    expect(transfer.lines.map(({ sku, quantity }) => [sku, quantity])).toEqual([
      ["TEE", 4],
      ["MUG", 1],
    ]);
    expect(transfer.picks.map((pick) => pick.sku)).toEqual(["TEE", "TEE"]);
    expect(() => {
      transfer.removeLine("CAP");
    }).toThrow(TransferLineNotFoundError);
  });

  it("refuse une quantité qui n'en est pas une, un SKU deux fois, un jour impossible", () => {
    expect(() => draft().setLine("TEE", 0)).toThrow(InvalidStockQuantityError);
    expect(() => draft().setLine("TEE", 1.5)).toThrow(InvalidStockQuantityError);
    expect(() => draft("2000-02-31")).toThrow(InvalidTransferDayError);
    const { warehouse, shop } = places();
    const line = { sku: "TEE", quantity: 1 };
    expect(() =>
      Transfer.draft({
        id: "x",
        reference: "TR-2000-0002",
        origin: warehouse,
        destination: shop,
        expectedArrivalOn: null,
        lines: [line, line],
        draftedAt: AT,
      }),
    ).toThrow(DuplicateTransferSkuError);
  });

  it("vide, ne se prépare pas", () => {
    const transfer = draft();
    transfer.removeLine("TEE");
    transfer.removeLine("CAP");
    expect(() => {
      transfer.prepare(AT);
    }).toThrow(EmptyTransferError);
  });
});

describe("Transfer — le trajet", () => {
  it("accepte l'entrepôt, la boutique, l'en-ligne et la quarantaine", () => {
    const { warehouse, online, quarantine, shop } = places();
    expect(() => {
      assertRoute(warehouse, shop);
      assertRoute(shop, online);
      assertRoute(quarantine, warehouse);
      assertRoute(online, shop);
    }).not.toThrow();
  });

  it("refuse le transit, l'archivé, l'aller-retour, et nomme l'allocation", () => {
    const { warehouse, online, shop, transit } = places();
    expect(() => {
      assertRoute(warehouse, transit);
    }).toThrow(/est le transit/u);
    expect(() => {
      assertRoute(shop, shop);
    }).toThrow(/pour y revenir/u);
    expect(() => {
      assertRoute(warehouse, online);
    }).toThrow(/Allouez ces pièces/u);
    expect(() => {
      assertRoute(online, warehouse);
    }).toThrow(/Désallouez ces pièces/u);
    shop.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => {
      assertRoute(warehouse, shop);
    }).toThrow(/est archivé/u);
  });
});

describe("Transfer — le prélèvement et l'expédition", () => {
  it("compte au scan par adresse, met de côté un code inconnu, qui retient l'expédition", () => {
    const transfer = prepared();
    transfer.setPicks([
      { binId: "w-a1", sku: "TEE", quantity: 4 },
      { binId: "w-gen", sku: "CAP", quantity: 2 },
    ]);
    const reading = { phase: "picking", scanId: "a", code: "TEE", binId: "w-a1" } as const;
    transfer.record(reading, "TEE", AT);
    transfer.record({ ...reading, scanId: "b", code: "???" }, null, AT);
    expect(transfer.picks).toContainEqual({ binId: "w-a1", sku: "TEE", quantity: 5 });
    expect(() => {
      transfer.ship(AT);
    }).toThrow(TransferScansSetAsideError);
    expect(() => transfer.dismissScan("arrival", "b", AT)).toThrow(TransferStatusError);
    transfer.dismissScan("picking", "b", AT);
    expect(() => transfer.dismissScan("picking", "b", AT)).toThrow(TransferScanNotSetAsideError);
    transfer.ship(AT);
    expect(transfer.status).toBe("shipped");
  });

  it("refuse un prélèvement absent, court, long, ou d'un SKU non demandé, en le nommant", () => {
    const ship = (picks: typeof ALL_PICKED) => () => {
      const transfer = prepared();
      transfer.setPicks(picks);
      transfer.ship(AT);
    };
    expect(ship([])).toThrow(NothingPickedError);
    expect(ship(ALL_PICKED.slice(1))).toThrow(/demande 5 « TEE », et 2 sont prélevées/u);
    expect(ship([...ALL_PICKED, { binId: "w-a1", sku: "CAP", quantity: 1 }])).toThrow(
      PickMismatchError,
    );
    const stray = prepared();
    stray.setPicks(ALL_PICKED);
    stray.record({ phase: "picking", scanId: "x", code: "MUG", binId: "w-a1" }, "MUG", AT);
    expect(() => {
      stray.ship(AT);
    }).toThrow(/demande 0 « MUG », et 1 sont/u);
    stray.setPicks([{ binId: "w-a1", sku: "MUG", quantity: 0 }]);
    expect(() => {
      stray.ship(AT);
    }).not.toThrow();
  });

  it("une saisie à la main vise un SKU du transfert, en pièces entières", () => {
    expect(() => prepared().setPicks([{ binId: "w-a1", sku: "MUG", quantity: 1 }])).toThrow(
      TransferLineNotFoundError,
    );
    expect(() => prepared().setPicks([{ binId: "w-a1", sku: "TEE", quantity: -1 }])).toThrow(
      InvalidTransferCountError,
    );
  });

  it("demande un jour d'arrivée, au départ seulement", () => {
    const transfer = prepared(null);
    transfer.setPicks(ALL_PICKED);
    expect(() => {
      transfer.ship(AT);
    }).toThrow(ArrivalDayMissingError);
    expect(transfer.changeExpectedArrival("2000-01-10")).toBe(true);
    transfer.ship(AT);
    expect(transfer.changeExpectedArrival("2000-01-12")).toBe(true);
  });
});

describe("Transfer — l'arrivée", () => {
  it("ferme sur le compté ; le manquant garde son motif", () => {
    const transfer = shipped();
    transfer.setCount("TEE", 3);
    transfer.record({ phase: "arrival", scanId: "a", code: "TEE", binId: null }, "TEE", AT);
    transfer.setCount("CAP", 2);
    receive(transfer);
    expect(transfer.lines).toEqual([
      { sku: "TEE", quantity: 5, received: 4, lost: 1, lossReason: "lost_in_transit" },
      { sku: "CAP", quantity: 2, received: 2, lost: 0, lossReason: null },
    ]);
  });

  it("refuse un surplus, et un SKU que le transfert n'a pas expédié", () => {
    const over = shipped();
    over.setCount("CAP", 3);
    expect(() => {
      receive(over);
    }).toThrow(TransferOverCountError);
    const stray = shipped();
    stray.record({ phase: "arrival", scanId: "a", code: "MUG", binId: null }, "MUG", AT);
    expect(() => {
      receive(stray);
    }).toThrow(/a expédié 0 « MUG », et 1 sont comptées/u);
  });

  it("rien de compté demande « tout est perdu », et seulement alors", () => {
    expect(() => {
      receive(shipped());
    }).toThrow(NothingArrivedError);
    const some = shipped();
    some.setCount("CAP", 1);
    expect(() => {
      receive(some, true);
    }).toThrow(/tout n'est pas perdu/u);
    const none = shipped();
    receive(none, true);
    expect(none.lines.map((line) => line.lost)).toEqual([5, 2]);
  });
});

describe("Transfer — les étapes", () => {
  it("chaque geste refuse l'état où il n'a pas sa place", () => {
    const gestures: readonly (readonly [Transfer, (transfer: Transfer) => void])[] = [
      [draft(), (transfer) => transfer.reopen()],
      [draft(), (transfer) => transfer.ship(AT)],
      [draft(), (transfer) => transfer.setPicks(ALL_PICKED)],
      [prepared(), (transfer) => transfer.prepare(AT)],
      [prepared(), (transfer) => transfer.setLine("TEE", 1)],
      [prepared(), (transfer) => transfer.setCount("TEE", 1)],
      [prepared(), receive],
      [shipped(), (transfer) => transfer.ship(AT)],
      [shipped(), (transfer) => transfer.cancel(AT)],
      [shipped(), (transfer) => transfer.reopen()],
    ];
    for (const [transfer, gesture] of gestures) {
      expect(() => {
        gesture(transfer);
      }).toThrow(TransferStatusError);
    }
  });

  it("annuler dit s'il y a des réservations à relâcher", () => {
    expect(draft().cancel(AT)).toBe(false);
    expect(prepared().cancel(AT)).toBe(true);
  });

  it("le retard ne concerne qu'un transfert en route dont le jour est passé", () => {
    const state = shipped().toPersistence();
    expect(isLate(state, "2000-01-10")).toBe(false);
    expect(isLate(state, "2000-01-11")).toBe(true);
    expect(isLate({ ...state, status: "received" }, "2000-01-11")).toBe(false);
  });

  it("se relit tel qu'il s'est écrit", () => {
    const state = shipped().toPersistence();
    expect(Transfer.rehydrate(state).toPersistence()).toEqual(state);
  });
});
