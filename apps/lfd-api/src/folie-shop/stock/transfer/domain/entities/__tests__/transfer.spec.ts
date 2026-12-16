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
import { StockLocation } from "../../../../location/domain/entities/stock-location.js";
import { assertRoute } from "../../services/transfer-route.js";
import { isLate } from "../transfer-state.js";
import { Transfer } from "../transfer.js";
import { ALL_PICKED, AT, draft, places, prepared, shipped } from "./transfer-fixtures.js";

const PICK = { phase: "picking", scanId: "p", code: "TEE", binId: "w-a1" } as const;
const ARRIVAL = { phase: "arrival", scanId: "a", code: "TEE", binId: null } as const;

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

describe("Transfer — remise en brouillon et nouvelle préparation", () => {
  // Ce qui est déjà pris reste noté : la sortie d'une pièce introuvable, c'est
  // de baisser la ligne, pas de tout reprendre (`plan-stock.md`, § 5.7).
  it("garde ce qui est pris, et date la préparation de nouveau", () => {
    const transfer = prepared();
    transfer.setPicks(ALL_PICKED);
    transfer.reopen();
    expect(transfer.status).toBe("draft");
    expect(transfer.toPersistence().preparedAt).toBeNull();
    expect(transfer.picks).toHaveLength(3);
    const later = new Date(5);
    transfer.prepare(later);
    expect(transfer.toPersistence().preparedAt).toBe(later);
    expect(transfer.picks).toHaveLength(3);
  });

  it("une ligne baissée refuse l'expédition tant que le prélevé ne suit pas", () => {
    const transfer = prepared();
    transfer.setPicks(ALL_PICKED);
    transfer.reopen();
    transfer.setLine("TEE", 4);
    transfer.prepare(AT);
    expect(() => {
      transfer.ship(AT);
    }).toThrow(/demande 4 « TEE », et 5 sont prélevées/u);
    transfer.setPicks([{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
    transfer.ship(AT);
    expect(transfer.status).toBe("shipped");
  });

  it("une ligne relevée refuse aussi : le prélevé n'est jamais complété en silence", () => {
    const transfer = prepared();
    transfer.setPicks(ALL_PICKED);
    transfer.reopen();
    transfer.setLine("CAP", 3);
    transfer.prepare(AT);
    expect(() => {
      transfer.ship(AT);
    }).toThrow(PickMismatchError);
  });

  it("une ligne corrigée garde sa place dans le carton", () => {
    const transfer = draft();
    transfer.setLine("TEE", 9);
    expect(transfer.lines.map((line) => line.sku)).toEqual(["TEE", "CAP"]);
  });

  it("rouvert, il s'annule sans réservation à relâcher", () => {
    const transfer = prepared();
    transfer.reopen();
    expect(transfer.cancel(AT)).toBe(false);
    expect(() => transfer.cancel(AT)).toThrow(TransferStatusError);
  });

  it("une lecture et une rectification refusent l'état où elles n'ont pas leur place, sans rien écrire", () => {
    const gestures: (readonly [Transfer, (transfer: Transfer) => void])[] = [
      [prepared(), (transfer) => transfer.removeLine("TEE")],
      [shipped(), (transfer) => transfer.removeLine("TEE")],
      [draft(), (transfer) => transfer.record(PICK, "TEE", AT)],
      [shipped(), (transfer) => transfer.record(PICK, "TEE", AT)],
      [prepared(), (transfer) => transfer.record(ARRIVAL, "TEE", AT)],
    ];
    const received = shipped();
    received.setCount("CAP", 1);
    receive(received);
    const cancelled = draft();
    cancelled.cancel(AT);
    for (const closed of [received, cancelled]) {
      gestures.push(
        [closed, (transfer) => transfer.reopen()],
        [closed, (transfer) => transfer.cancel(AT)],
        [closed, (transfer) => transfer.prepare(AT)],
        [closed, (transfer) => transfer.changeExpectedArrival("2000-01-12")],
        [closed, (transfer) => transfer.setCount("CAP", 1)],
      );
    }
    for (const [transfer, gesture] of gestures) {
      expect(() => {
        gesture(transfer);
      }).toThrow(TransferStatusError);
      expect(transfer.newScans).toEqual([]);
    }
  });
});

describe("Transfer — le jour prévu", () => {
  it("se corrige jusqu'à la réception, et un jour impossible ne change rien", () => {
    for (const transfer of [draft(), prepared(), shipped()]) {
      expect(transfer.changeExpectedArrival("2000-01-12")).toBe(true);
      expect(() => transfer.changeExpectedArrival("2000-02-30")).toThrow(InvalidTransferDayError);
      expect(transfer.expectedArrivalOn).toBe("2000-01-12");
    }
  });

  it("se relit sans ses blancs : le même jour avec des espaces n'est pas un changement", () => {
    const transfer = draft();
    expect(transfer.changeExpectedArrival(" 2000-01-10 ")).toBe(false);
    expect(transfer.changeExpectedArrival("2000-01-12\n")).toBe(true);
    expect(transfer.expectedArrivalOn).toBe("2000-01-12");
  });

  // Un 29 février n'existe que les années bissextiles : 2000 l'est, 1900 et 2001 non.
  it("refuse les jours que le calendrier n'a pas, accepte le 29 février bissextile", () => {
    expect(draft("2000-02-29").expectedArrivalOn).toBe("2000-02-29");
    for (const day of ["1900-02-29", "2001-02-29", "2000-13-01", "2000-00-10", "2000-1-10", ""]) {
      expect(() => draft(day)).toThrow(InvalidTransferDayError);
    }
  });
});

describe("Transfer — le retard se déduit", () => {
  const state = shipped().toPersistence();

  it("ne vaut que pour un expédié ; les autres états n'en ont pas, quel que soit le jour", () => {
    for (const status of ["draft", "prepared", "received", "cancelled"] as const) {
      expect(isLate({ ...state, status }, "2999-12-31")).toBe(false);
    }
  });

  it("ne vaut pas sans jour prévu", () => {
    expect(isLate({ ...state, expectedArrivalOn: null }, "2999-12-31")).toBe(false);
  });

  // Le jour prévu lui-même n'est pas en retard : on peut encore recevoir ce jour-là.
  it("la veille, le jour même et le lendemain du jour prévu, y compris à cheval sur un mois", () => {
    const monthEnd = { ...state, expectedArrivalOn: "2000-01-31" };
    expect(isLate(monthEnd, "2000-01-30")).toBe(false);
    expect(isLate(monthEnd, "2000-01-31")).toBe(false);
    expect(isLate(monthEnd, "2000-02-01")).toBe(true);
  });
});

describe("Transfer — la conservation des pièces", () => {
  // Parti = reçu + perdu, ligne par ligne, quel que soit ce qu'on a compté.
  it.each([
    [{ TEE: 5, CAP: 2 }],
    [{ TEE: 0, CAP: 2 }],
    [{ TEE: 4, CAP: 0 }],
    [{ TEE: 1, CAP: 1 }],
    [{ TEE: 5 }],
  ])("compté %j : chaque ligne rend exactement ce qui est parti", (counts) => {
    const transfer = shipped();
    for (const [sku, counted] of Object.entries(counts)) {
      transfer.setCount(sku, counted);
    }
    receive(transfer);
    for (const line of transfer.lines) {
      expect((line.received ?? -1) + (line.lost ?? -1)).toBe(line.quantity);
      expect(line.lost === 0 ? null : "lost_in_transit").toBe(line.lossReason);
    }
  });

  it("une ligne sans aucun compté, parmi d'autres arrivées, est perdue en entier", () => {
    const transfer = shipped();
    transfer.setCount("CAP", 2);
    receive(transfer);
    expect(transfer.lines[0]).toEqual({
      sku: "TEE",
      quantity: 5,
      received: 0,
      lost: 5,
      lossReason: "lost_in_transit",
    });
  });

  it("le compté à zéro posé à la main vaut l'absence de compté", () => {
    const transfer = shipped();
    transfer.setCount("TEE", 3);
    expect(transfer.setCount("TEE", 0)).toBe(true);
    expect(transfer.setCount("TEE", 0)).toBe(false);
    expect(() => receive(transfer)).toThrow(NothingArrivedError);
  });
});

describe("Transfer — les lectures de l'arrivée", () => {
  it("un code inconnu retient la réception, jusqu'à ce qu'on l'écarte", () => {
    const transfer = shipped();
    transfer.setCount("TEE", 5);
    transfer.record({ ...ARRIVAL, scanId: "x", code: "???" }, null, AT);
    expect(() => receive(transfer)).toThrow(TransferScansSetAsideError);
    expect(transfer.dismissScan("arrival", "x", AT)).toMatchObject({ code: "???" });
    receive(transfer);
    expect(transfer.status).toBe("received");
    // La lecture écartée reste écrite, et l'écart est daté.
    expect(transfer.newScans.map((scan) => scan.scanId)).toEqual(["x"]);
    expect(transfer.dismissals).toEqual([{ phase: "arrival", scanId: "x", at: AT }]);
  });

  it("écarter une lecture n'en compte aucune, et ne la retrouve pas dans l'autre comptage", () => {
    const transfer = shipped();
    transfer.record({ ...ARRIVAL, scanId: "x", code: "???" }, null, AT);
    expect(() => transfer.dismissScan("picking", "x", AT)).toThrow(TransferStatusError);
    transfer.dismissScan("arrival", "x", AT);
    expect(transfer.toPersistence().counts).toEqual([]);
    expect(transfer.toPersistence().setAside).toEqual([]);
  });

  it("recompter au-dessus de l'expédié refuse, et un recomptage à l'expédié ferme", () => {
    const transfer = shipped();
    transfer.setCount("TEE", 5);
    transfer.record(ARRIVAL, "TEE", AT);
    expect(() => receive(transfer)).toThrow(TransferOverCountError);
    expect(transfer.status).toBe("shipped");
    transfer.setCount("TEE", 5);
    receive(transfer);
    expect(transfer.lines[0]).toMatchObject({ received: 5, lost: 0 });
  });
});

describe("Transfer — le trajet, au bord", () => {
  const warehouse = (id: string) => StockLocation.openWarehouse({ id, name: id, binId: `${id}-g` });

  it("un autre entrepôt peut alimenter l'en-ligne d'un entrepôt : ce n'est pas une allocation", () => {
    const host = warehouse("w1");
    const online = StockLocation.openOnline({ id: "o", name: "En ligne", host });
    expect(() => {
      assertRoute(warehouse("w2"), online);
    }).not.toThrow();
  });

  it("refuse le transit en origine comme en destination, et un entrepôt archivé", () => {
    const { warehouse: origin, shop, transit } = places();
    expect(() => {
      assertRoute(transit, shop);
    }).toThrow(/est le transit/u);
    origin.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    expect(() => {
      assertRoute(origin, shop);
    }).toThrow(/est archivé/u);
  });
});
