import { StockShortageError } from "../../../ledger/domain/errors/ledger-errors.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { WriteOff, type WriteOffSnapshot } from "../../domain/entities/write-off.js";
import {
  EmptyWriteOffError,
  OwnWriteOffApprovalError,
  WriteOffDecidedError,
  WriteOffNotFoundError,
} from "../../domain/errors/write-off-errors.js";
import { WriteOffRepository } from "../../domain/ports/write-off.repository.js";
import { ApproveWriteOffHandler } from "../approve-write-off.js";
import { DeclareWriteOffHandler } from "../declare-write-off.js";
import { RejectWriteOffHandler } from "../reject-write-off.js";
import { FreeStock } from "../write-off-support.js";

class InMemoryWriteOffs extends WriteOffRepository {
  readonly rows = new Map<string, WriteOffSnapshot>();

  load(id: string): Promise<WriteOff | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : WriteOff.rehydrate(row));
  }

  save(writeOff: WriteOff): Promise<void> {
    this.rows.set(writeOff.id, writeOff.toPersistence());
    return Promise.resolve();
  }
}

function world() {
  const stock = statementWorld();
  stock.reservations.stock("w", "TEE", 10);
  stock.shelves.put("w-gen", "TEE", [{ locationId: "w", onHand: 6, picked: 2 }]);
  stock.shelves.put("w-a1", "TEE", [{ locationId: "w", onHand: 4, picked: 0 }]);
  stock.value("TEE", 10, 1_000_000n);
  const writeOffs = new InMemoryWriteOffs();
  const { reserved, reservations, values, shelves, postings, clock, locations, thresholds } = stock;
  const { numbering, journal, uow, ids, intents } = stock;
  const free = new FreeStock(reserved, reservations, values, shelves, postings, clock);
  const declareHandler = new DeclareWriteOffHandler(
    ...([writeOffs, locations, thresholds, free, numbering] as const),
    ...([journal, uow, ids, clock, intents] as const),
  );
  const declare = (lines: Readonly<Record<string, number>>, intentKey = "k", locationId = "w") =>
    declareHandler.execute({
      payload: {
        ...{ locationId, reason: "damaged", note: null },
        lines: Object.entries(lines).map(([binId, quantity]) => ({ binId, sku: "TEE", quantity })),
      },
      staffUserId: "ana",
      intentKey,
    });
  return {
    ...{ ...stock, writeOffs, declare },
    approve: new ApproveWriteOffHandler(writeOffs, locations, free, journal, uow, clock),
    reject: new RejectWriteOffHandler(writeOffs, journal, uow, clock),
  };
}

describe("déclarer une perte", () => {
  it("au seuil exactement, sort aussitôt ; un de plus attend", async () => {
    const { declare, thresholds, writeOffs, postings } = world();
    thresholds.set(200);
    const small = await declare({ "w-gen": 1, "w-a1": 1 });
    expect(await declare({ "w-gen": 1, "w-a1": 1 })).toBe(small);
    expect(writeOffs.rows.get(small)?.status).toBe("posted");
    expect(postings.posted).toHaveLength(1);
    expect(postings.posted[0]).toMatchObject({
      source: { type: "write_off", id: small },
      lines: [{ reason: "write_off" }, { reason: "write_off" }],
    });

    const big = await declare({ "w-gen": 3 }, "k2");
    expect(writeOffs.rows.get(big)?.status).toBe("pending_approval");
    expect(writeOffs.rows.get(big)?.reference).toMatch(/^PER-\d{4}-0002$/);
    expect(postings.posted).toHaveLength(1);
  });

  /** Régression : des pièces entrées sans coût pesaient zéro, et leur perte passait sous tout seuil. */
  it("des pièces sans coût connu attendent, même sous le seuil", async () => {
    const { declare, thresholds, value, writeOffs, postings } = world();
    thresholds.set(1_000_000);
    value("TEE", 10, 0n);
    const id = await declare({ "w-gen": 1 });
    expect(writeOffs.rows.get(id)?.status).toBe("pending_approval");
    expect(postings.posted).toEqual([]);
  });

  it("refuse une pièce promise, ou déjà dans un carton, avec le disponible", async () => {
    const { declare, promise, writeOffs } = world();
    await expect(declare({ "w-gen": 5 })).rejects.toThrow(/que 4 .* adresse « GENERAL »/);
    promise({ type: "cart", id: "p" }, "w", "TEE", 8);
    await expect(declare({ "w-a1": 3 })).rejects.toThrow(/que 2 /);
    expect(writeOffs.rows.size).toBe(0);
  });

  it("une promesse échue ne retient pas la perte", async () => {
    const { declare, promise, clock } = world();
    promise({ type: "cart", id: "p" }, "w", "TEE", 10, clock.now());
    await expect(declare({ "w-a1": 3 })).resolves.toBeDefined();
  });

  it("refuse une déclaration mal formée avant de rien verrouiller", async () => {
    const { declare, log } = world();
    await expect(declare({})).rejects.toThrow(EmptyWriteOffError);
    expect(log.calls).toEqual([]);
  });
});

describe("décider d'une perte", () => {
  it("approuvée, sort si les pièces sont encore libres", async () => {
    const { declare, approve, promise, postings, journal } = world();
    const writeOffId = await declare({ "w-a1": 4 });
    promise({ type: "cart", id: "p" }, "w", "TEE", 7);
    await expect(approve.execute({ writeOffId, staffUserId: "ben" })).rejects.toThrow(
      StockShortageError,
    );
    expect(postings.posted).toEqual([]);
    expect(journal.types()).toEqual(["folie_shop_write_off.declared"]);
  });

  it("refusée, garde le motif et n'écrit rien au stock", async () => {
    const { declare, reject, writeOffs, postings, journal } = world();
    const writeOffId = await declare({ "w-a1": 1 });
    await reject.execute({ writeOffId, reason: "Retrouvées", staffUserId: "ben" });
    expect(writeOffs.rows.get(writeOffId)?.status).toBe("rejected");
    expect(postings.posted).toEqual([]);
    expect(journal.types().at(-1)).toBe("folie_shop_write_off.rejected");
  });

  it("404 sur une perte inconnue", async () => {
    const { approve, reject } = world();
    const unknown = { writeOffId: "absente", staffUserId: "ben" };
    await expect(approve.execute(unknown)).rejects.toThrow(WriteOffNotFoundError);
    await expect(reject.execute({ ...unknown, reason: "x" })).rejects.toThrow(
      WriteOffNotFoundError,
    );
  });
});

describe("la perte attend une autre personne", () => {
  it("sans seuil réglé, même une pièce attend, et rien n'est réservé en attendant", async () => {
    const { declare, writeOffs, postings, reservations } = world();
    const id = await declare({ "w-a1": 1 });
    expect(writeOffs.rows.get(id)?.status).toBe("pending_approval");
    expect(postings.posted).toEqual([]);
    expect(reservations.rows.size).toBe(0);
    expect(reservations.reservedAt("w", "TEE")).toBe(0);
  });

  it("une autre personne l'approuve : les pièces sortent, une seule fois", async () => {
    const { declare, approve, reject, writeOffs, postings, journal } = world();
    const writeOffId = await declare({ "w-a1": 4 });
    await approve.execute({ writeOffId, staffUserId: "ben" });
    expect(writeOffs.rows.get(writeOffId)).toMatchObject({ status: "posted", approvedBy: "ben" });
    expect(postings.posted).toMatchObject([
      {
        source: { type: "write_off", id: writeOffId },
        lines: [{ kind: "exit", itemRef: "TEE", quantity: 4, place: { binId: "w-a1" } }],
      },
    ]);
    expect(journal.types()).toEqual([
      "folie_shop_write_off.declared",
      "folie_shop_write_off.approved",
    ]);

    await expect(approve.execute({ writeOffId, staffUserId: "cléo" })).rejects.toBeInstanceOf(
      WriteOffDecidedError,
    );
    await expect(
      reject.execute({ writeOffId, reason: "Trop tard", staffUserId: "cléo" }),
    ).rejects.toBeInstanceOf(WriteOffDecidedError);
    expect(postings.posted).toHaveLength(1);
  });

  it("celle qui l'a déclarée ne l'approuve pas : refus, rien écrit, rien tracé", async () => {
    const { declare, approve, writeOffs, postings, journal } = world();
    const writeOffId = await declare({ "w-a1": 4 });
    const before = writeOffs.rows.get(writeOffId);
    await expect(approve.execute({ writeOffId, staffUserId: "ana" })).rejects.toBeInstanceOf(
      OwnWriteOffApprovalError,
    );
    expect(writeOffs.rows.get(writeOffId)).toEqual(before);
    expect(postings.posted).toEqual([]);
    expect(journal.types()).toEqual(["folie_shop_write_off.declared"]);
  });
});

describe("une perte refusée faute de pièces libres", () => {
  it("ne laisse ni perte, ni mouvement, ni trace", async () => {
    const { declare, writeOffs, postings, journal } = world();
    await expect(declare({ "w-gen": 5 })).rejects.toBeInstanceOf(StockShortageError);
    expect(writeOffs.rows.size).toBe(0);
    expect(postings.posted).toEqual([]);
    expect(journal.types()).toEqual([]);
  });
});

describe("une perte de l'en-ligne", () => {
  it("sort des adresses de l'entrepôt qui l'héberge, et seulement des pièces de l'en-ligne", async () => {
    const { declare, thresholds, shelves, reservations, postings } = world();
    thresholds.set(1_000_000);
    reservations.stock("o", "TEE", 3);
    shelves.put("w-gen", "TEE", [
      { locationId: "w", onHand: 6, picked: 0 },
      { locationId: "o", onHand: 3, picked: 0 },
    ]);
    // L'entrepôt en a six sur l'étagère, mais ce ne sont pas celles de l'en-ligne.
    await expect(declare({ "w-gen": 4 }, "k", "o")).rejects.toBeInstanceOf(StockShortageError);
    await declare({ "w-gen": 3 }, "k2", "o");
    expect(postings.posted[0]?.lines).toMatchObject([
      { kind: "exit", quantity: 3, place: { locationId: "o", binId: "w-gen" } },
    ]);
  });
});
