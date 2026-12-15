import { StockUnavailableError } from "../../../reservation/domain/errors/reservation-errors.js";
import { StockBinNotFoundError } from "../../../location/domain/errors/location-errors.js";
import {
  ALL_PICKED,
  draft,
  prepared,
  shipped,
} from "../../domain/entities/__tests__/transfer-fixtures.js";
import type { Transfer } from "../../domain/entities/transfer.js";
import { TransferNotFoundError, TransitNotOpenError } from "../../domain/errors/transfer-errors.js";
import { CancelTransferHandler } from "../cancel-transfer.js";
import { ChangeTransferArrivalHandler } from "../change-transfer-arrival.js";
import { DraftTransferCommand, DraftTransferHandler } from "../draft-transfer.js";
import { PrepareTransferHandler } from "../prepare-transfer.js";
import { ReceiveTransferHandler } from "../receive-transfer.js";
import { RecordTransferScansHandler } from "../record-transfer-scans.js";
import { ReopenTransferHandler } from "../reopen-transfer.js";
import { SetTransferPicksHandler } from "../set-transfer-picks.js";
import { ShipTransferHandler } from "../ship-transfer.js";
import { transferWorld } from "./transfer-doubles.js";

type World = ReturnType<typeof transferWorld>;

const ID = { transferId: "tr" };

async function worldWith(transfer: Transfer, tees = 5): Promise<World> {
  const world = transferWorld();
  world.held.stock("w", "TEE", tees);
  world.held.stock("w", "CAP", 2);
  await world.transfers.save(transfer);
  return world;
}

const prepare = (w: World) =>
  new PrepareTransferHandler(
    w.transfers,
    w.locations,
    w.reservations,
    w.journal,
    w.uow,
    w.clock,
  ).execute(ID);
const ship = (w: World) =>
  new ShipTransferHandler(
    w.transfers,
    w.reservations,
    w.transit,
    w.journal,
    w.uow,
    w.clock,
  ).execute(ID);
const picks = (w: World, lines = ALL_PICKED) =>
  new SetTransferPicksHandler(w.transfers, w.locations, w.journal, w.uow).execute({
    ...ID,
    picks: lines,
  });
const receive = (w: World, binId: string | null = null) =>
  new ReceiveTransferHandler(
    w.transfers,
    w.locations,
    w.transit,
    w.postings,
    w.journal,
    w.uow,
    w.clock,
  ).execute({ ...ID, binId, everythingLost: false });
const typesOf = (w: World) => w.journal.facts.map((fact) => fact.type);

describe("DraftTransferHandler", () => {
  it("numérote, enregistre, et la même intention rend le même transfert", async () => {
    const w = transferWorld();
    const handler = new DraftTransferHandler(
      w.transfers,
      w.locations,
      w.numbering,
      w.journal,
      w.uow,
      w.ids,
      w.clock,
      w.intents,
    );
    const command = new DraftTransferCommand(
      {
        originLocationId: "w",
        destinationLocationId: "s",
        expectedArrivalOn: null,
        lines: [{ sku: "TEE", quantity: 1 }],
      },
      "staff",
      "key",
    );
    const id = await handler.execute(command);
    expect(await handler.execute(command)).toBe(id);
    expect(w.transfers.rows.size).toBe(1);
    expect(w.transfers.rows.get(id)?.reference).toBe("TR-1970-0001");
    expect(typesOf(w)).toEqual(["folie_shop_transfer.drafted"]);
  });
});

describe("Préparer, rouvrir, annuler", () => {
  it("réserve chaque ligne à l'origine, puis relâche en rouvrant", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    expect(w.held.reservedAt("w", "TEE")).toBe(5);
    expect(w.held.reservedAt("w", "CAP")).toBe(2);
    await new ReopenTransferHandler(w.transfers, w.reservations, w.journal, w.uow).execute(ID);
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    expect(w.transfers.rows.get("tr")?.status).toBe("draft");
    await prepare(w);
    await new CancelTransferHandler(w.transfers, w.reservations, w.journal, w.uow, w.clock).execute(
      ID,
    );
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    expect(typesOf(w)).toEqual([
      "folie_shop_transfer.prepared",
      "folie_shop_transfer.reopened",
      "folie_shop_transfer.prepared",
      "folie_shop_transfer.cancelled",
    ]);
  });

  it("refuse au-delà du disponible, avec le SKU et ce qui reste ; rien n'est écrit", async () => {
    const w = await worldWith(draft(), 3);
    await expect(prepare(w)).rejects.toThrow(/« TEE ».*il n'en reste que 3/u);
    await expect(prepare(w)).rejects.toThrow(StockUnavailableError);
    expect(w.transfers.rows.get("tr")?.status).toBe("draft");
    expect(w.journal.facts).toEqual([]);
  });
});

describe("Prélever et expédier", () => {
  it("consomme les réservations et passe chaque adresse au transit", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w);
    await ship(w);
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    const [posted] = w.postings.posted;
    expect(posted?.source).toEqual({ type: "transfer", id: "tr" });
    expect(posted?.lines).toHaveLength(3);
    expect(posted?.lines).toContainEqual({
      kind: "move",
      reason: "transfer_out",
      itemRef: "TEE",
      quantity: 3,
      from: { locationId: "w", binId: "w-a1" },
      to: { locationId: "t", binId: "t-1" },
    });
  });

  it("sans transit ouvert, refuse et dit de l'ouvrir", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w);
    w.transit.place = null;
    await expect(ship(w)).rejects.toThrow(TransitNotOpenError);
    expect(w.transfers.rows.get("tr")?.status).toBe("prepared");
    expect(w.postings.posted).toEqual([]);
  });

  it("refuse une adresse qui n'est pas de l'origine", async () => {
    const w = await worldWith(prepared());
    await expect(picks(w, [{ binId: "s-gen", sku: "TEE", quantity: 1 }])).rejects.toThrow(
      StockBinNotFoundError,
    );
  });

  it("une lecture renvoyée ne compte qu'une fois ; un lot déjà reçu passe après l'expédition", async () => {
    const w = await worldWith(prepared());
    const handler = new RecordTransferScansHandler(
      w.transfers,
      w.locations,
      w.scanLog,
      w.barcodes,
      w.uow,
      w.clock,
    );
    const scan = (scanId: string, code = "TEE") => ({ scanId, code, binId: "w-a1" });
    const batch = { ...ID, phase: "picking", readings: [scan("a"), scan("b", "??")] } as const;
    await handler.execute(batch);
    await handler.execute({ ...batch, readings: [...batch.readings, scan("c")] });
    expect(w.transfers.rows.get("tr")).toMatchObject({
      picks: [{ sku: "TEE", quantity: 2 }],
      setAside: [{ scanId: "b", code: "??" }],
    });
    await w.transfers.save(shipped());
    const { saves } = w.transfers;
    await handler.execute(batch);
    expect(w.transfers.saves).toBe(saves);
    await expect(handler.execute({ ...batch, readings: [scan("z")] })).rejects.toThrow(
      /est expédié/u,
    );
  });
});

describe("Réceptionner", () => {
  it("entre le compté à l'adresse de naissance, et sort le manquant du transit", async () => {
    const transfer = shipped();
    transfer.setCount("TEE", 4);
    transfer.setCount("CAP", 2);
    const w = await worldWith(transfer);
    await receive(w);
    const transit = { locationId: "t", binId: "t-1" };
    const shelf = { locationId: "s", binId: "s-gen" };
    expect(w.postings.posted[0]?.lines).toEqual([
      {
        kind: "move",
        reason: "transfer_in",
        itemRef: "TEE",
        quantity: 4,
        from: transit,
        to: shelf,
      },
      { kind: "exit", reason: "write_off", itemRef: "TEE", quantity: 1, place: transit },
      {
        kind: "move",
        reason: "transfer_in",
        itemRef: "CAP",
        quantity: 2,
        from: transit,
        to: shelf,
      },
    ]);
    expect(w.journal.facts[0]?.payload).toEqual({
      subjectLabel: "TR-2000-0001",
      receivedPieces: 6,
      lostPieces: 1,
    });
    expect(w.transfers.rows.get("tr")).toMatchObject({
      status: "received",
      receivingBinId: "s-gen",
    });
  });

  it("refuse une adresse d'un autre emplacement", async () => {
    const transfer = shipped();
    transfer.setCount("CAP", 1);
    const w = await worldWith(transfer);
    await expect(receive(w, "w-gen")).rejects.toThrow(StockBinNotFoundError);
  });
});

describe("Les gestes simples", () => {
  it("ne journalisent rien quand rien ne change, et rendent 404 sur un inconnu", async () => {
    const w = await worldWith(draft());
    const handler = new ChangeTransferArrivalHandler(w.transfers, w.journal, w.uow);
    await handler.execute({ ...ID, expectedArrivalOn: "2000-01-10" });
    expect(w.journal.facts).toEqual([]);
    await handler.execute({ ...ID, expectedArrivalOn: "2000-01-12" });
    expect(w.journal.facts[0]?.payload).toMatchObject({ from: "2000-01-10", to: "2000-01-12" });
    await expect(
      handler.execute({ transferId: "nope", expectedArrivalOn: "2000-01-12" }),
    ).rejects.toThrow(TransferNotFoundError);
  });
});
