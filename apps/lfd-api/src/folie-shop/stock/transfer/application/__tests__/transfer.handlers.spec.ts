import { StockUnavailableError } from "../../../reservation/domain/errors/reservation-errors.js";
import {
  StockBinNotFoundError,
  StockLocationNotActiveError,
} from "../../../location/domain/errors/location-errors.js";
import {
  ALL_PICKED,
  AT,
  draft,
  places,
  prepared,
  shipped,
} from "../../domain/entities/__tests__/transfer-fixtures.js";
import { Transfer } from "../../domain/entities/transfer.js";
import {
  EmptyTransferError,
  HostedRouteError,
  InvalidTransferDayError,
  PickMismatchError,
  TransferNotFoundError,
  TransferOverCountError,
  TransferScansSetAsideError,
  TransferStatusError,
  TransitNotOpenError,
} from "../../domain/errors/transfer-errors.js";
import { CorrectTransferCountHandler } from "../correct-transfer-count.js";
import { DismissTransferScanHandler } from "../dismiss-transfer-scan.js";
import { GetPickingListHandler, GetPickingListQuery } from "../get-picking-list.js";
import { GetTransferHandler, GetTransferQuery } from "../get-transfer.js";
import { ListTransfersHandler, ListTransfersQuery } from "../list-transfers.js";
import { SetTransferLineHandler } from "../set-transfer-line.js";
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
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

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
    new InMemoryVirtualKits(),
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
const receive = (w: World, binId: string | null = null, everythingLost = false) =>
  new ReceiveTransferHandler(
    w.transfers,
    w.locations,
    w.transit,
    w.postings,
    w.journal,
    w.uow,
    w.clock,
  ).execute({ ...ID, binId, everythingLost });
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
      new InMemoryVirtualKits(),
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

describe("DraftTransferHandler — ce qu'il refuse", () => {
  const draftWith = (w: World, expectedArrivalOn: string | null, key: string) =>
    new DraftTransferHandler(
      w.transfers,
      w.locations,
      w.numbering,
      w.journal,
      w.uow,
      w.ids,
      w.clock,
      w.intents,
      new InMemoryVirtualKits(),
    ).execute(
      new DraftTransferCommand(
        {
          originLocationId: "w",
          destinationLocationId: "s",
          expectedArrivalOn,
          lines: [{ sku: "TEE", quantity: 1 }],
        },
        "staff",
        key,
      ),
    );

  // `null` est « pas encore de jour » ; une chaîne vide n'est pas un jour.
  it("accepte l'absence de jour, refuse un jour vide ou impossible, sans rien écrire", async () => {
    const w = transferWorld();
    await draftWith(w, null, "a");
    expect(w.transfers.rows.size).toBe(1);
    for (const day of ["", "2000-02-30"]) {
      await expect(draftWith(w, day, `k-${day}`)).rejects.toBeInstanceOf(InvalidTransferDayError);
    }
    expect(w.transfers.rows.size).toBe(1);
    expect(w.journal.types()).toEqual(["folie_shop_transfer.drafted"]);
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

const reopen = (w: World) =>
  new ReopenTransferHandler(w.transfers, w.reservations, w.journal, w.uow).execute(ID);
const scans = (w: World) =>
  new RecordTransferScansHandler(w.transfers, w.locations, w.scanLog, w.barcodes, w.uow, w.clock);
const setLine = (w: World, sku: string, quantity: number) =>
  new SetTransferLineHandler(w.transfers, w.journal, w.uow, new InMemoryVirtualKits()).execute({
    ...ID,
    sku,
    quantity,
  });
const status = (w: World) => w.transfers.rows.get("tr")?.status;
const quantityOf = (lines: readonly { itemRef: string; quantity: number }[], sku: string) =>
  lines.filter((line) => line.itemRef === sku).reduce((sum, line) => sum + line.quantity, 0);

describe("Rouvrir, rétrécir, re-préparer", () => {
  // Une pièce introuvable : on remet en brouillon, on baisse la ligne, on repart
  // avec ce qui est déjà pris. L'expédition sort exactement ce qui est réservé.
  it("réserve la quantité neuve, refuse l'expédition tant que le prélevé ne suit pas, puis part juste", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w);
    await reopen(w);
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    expect(w.transfers.rows.get("tr")?.picks).toHaveLength(3);
    await setLine(w, "TEE", 4);
    await prepare(w);
    expect(w.held.reservedAt("w", "TEE")).toBe(4);

    await expect(ship(w)).rejects.toBeInstanceOf(PickMismatchError);
    expect(status(w)).toBe("prepared");
    expect(w.held.reservedAt("w", "TEE")).toBe(4);
    expect(w.postings.posted).toEqual([]);

    await picks(w, [{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
    await ship(w);
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    expect(quantityOf(w.postings.posted[0]?.lines ?? [], "TEE")).toBe(4);
    expect(typesOf(w)).toEqual([
      "folie_shop_transfer.prepared",
      "folie_shop_transfer.picks_set",
      "folie_shop_transfer.reopened",
      "folie_shop_transfer.line_set",
      "folie_shop_transfer.prepared",
      "folie_shop_transfer.picks_set",
      "folie_shop_transfer.shipped",
    ]);
  });

  it("les pièces relâchées par un transfert rouvert servent le suivant", async () => {
    const w = await worldWith(draft());
    const other = Transfer.draft({
      ...{ id: "tr2", reference: "TR-2000-0002", expectedArrivalOn: null, draftedAt: AT },
      origin: places().warehouse,
      destination: places().shop,
      lines: [{ sku: "TEE", quantity: 1 }],
    });
    await w.transfers.save(other);
    await prepare(w);
    const prepareOther = () =>
      new PrepareTransferHandler(
        w.transfers,
        w.locations,
        w.reservations,
        w.journal,
        w.uow,
        w.clock,
        new InMemoryVirtualKits(),
      ).execute({ transferId: "tr2" });
    await expect(prepareOther()).rejects.toThrow(/« TEE ».*il n'en reste que 0/u);
    expect(w.transfers.rows.get("tr2")?.status).toBe("draft");
    await reopen(w);
    await prepareOther();
    expect(w.held.reservedAt("w", "TEE")).toBe(1);
  });

  it("refuse un trajet devenu impossible depuis le brouillon, sans rien réserver", async () => {
    const w = await worldWith(draft());
    const shop = await w.locations.load("s");
    shop?.archive({ holdsStock: false, activeHosted: [], incomingTransfers: [] });
    if (shop !== null) {
      await w.locations.save(shop);
    }
    await expect(prepare(w)).rejects.toBeInstanceOf(StockLocationNotActiveError);
    expect(w.held.reservedAt("w", "TEE")).toBe(0);
    expect(status(w)).toBe("draft");
    expect(w.journal.facts).toEqual([]);
  });

  it("un brouillon vide ne se prépare pas, et ne réserve rien", async () => {
    const empty = draft();
    empty.removeLine("TEE");
    empty.removeLine("CAP");
    const w = await worldWith(empty);
    await expect(prepare(w)).rejects.toBeInstanceOf(EmptyTransferError);
    expect(w.journal.types()).toEqual([]);
  });
});

describe("Expédier un prélevé qui ne colle pas", () => {
  it("un prélevé court refuse l'expédition avant tout mouvement, et garde les réservations", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w, [
      { binId: "w-gen", sku: "TEE", quantity: 3 },
      { binId: "w-gen", sku: "CAP", quantity: 2 },
    ]);
    await expect(ship(w)).rejects.toBeInstanceOf(PickMismatchError);
    expect(w.held.reservedAt("w", "TEE")).toBe(5);
    expect(w.held.reservedAt("w", "CAP")).toBe(2);
    expect(w.postings.posted).toEqual([]);
    expect(typesOf(w)).toEqual(["folie_shop_transfer.prepared", "folie_shop_transfer.picks_set"]);
  });

  it("un SKU lu que le transfert ne demande pas retient l'expédition, tant qu'on ne l'a pas retiré", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w);
    await scans(w).execute({
      ...ID,
      phase: "picking",
      readings: [{ scanId: "m", code: "MUG", binId: "w-a1" }],
    });
    await expect(ship(w)).rejects.toThrow(/demande 0 « MUG », et 1 sont/u);
    await picks(w, [{ binId: "w-a1", sku: "MUG", quantity: 0 }]);
    await ship(w);
    expect(status(w)).toBe("shipped");
  });

  it("des pièces prises à plusieurs adresses sortent chacune de la leur, pour exactement la ligne", async () => {
    const w = await worldWith(draft());
    await prepare(w);
    await picks(w, [
      { binId: "w-a1", sku: "TEE", quantity: 1 },
      { binId: "w-gen", sku: "TEE", quantity: 4 },
      { binId: "w-gen", sku: "CAP", quantity: 2 },
    ]);
    await ship(w);
    const lines = w.postings.posted[0]?.lines ?? [];
    expect(quantityOf(lines, "TEE")).toBe(5);
    expect(quantityOf(lines, "CAP")).toBe(2);
    expect(lines.filter((line) => line.itemRef === "TEE")).toHaveLength(2);
  });
});

describe("Les lectures renvoyées et recomposées", () => {
  const read = (scanId: string, code = "TEE", binId = "w-a1") => ({ scanId, code, binId });

  it("un lot recomposé, un identifiant répété et un code entouré de blancs comptent une fois chacun", async () => {
    const w = await worldWith(prepared());
    const handler = scans(w);
    const picking = { ...ID, phase: "picking" } as const;
    await handler.execute({ ...picking, readings: [read("a", " TEE ")] });
    await handler.execute({ ...picking, readings: [read("a"), read("b"), read("b", "CAP")] });
    expect(w.transfers.rows.get("tr")?.picks).toEqual([{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
  });

  it("une lecture refusée dans un lot n'en laisse aucune ; le lot corrigé compte chacune une fois", async () => {
    const w = await worldWith(prepared());
    const handler = scans(w);
    const picking = { ...ID, phase: "picking" } as const;
    await expect(
      handler.execute({ ...picking, readings: [read("a"), read("b", "TEE", "s-gen")] }),
    ).rejects.toBeInstanceOf(StockBinNotFoundError);
    expect(w.transfers.scans.size).toBe(0);
    expect(w.transfers.rows.get("tr")?.picks).toEqual([]);
    await handler.execute({ ...picking, readings: [read("a"), read("b")] });
    expect(w.transfers.rows.get("tr")?.picks).toEqual([{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
  });

  it("un même identifiant lu au prélèvement puis à l'arrivée compte dans chaque comptage", async () => {
    const w = await worldWith(prepared());
    const handler = scans(w);
    await handler.execute({ ...ID, phase: "picking", readings: [read("1")] });
    await w.transfers.save(shipped());
    await handler.execute({
      ...ID,
      phase: "arrival",
      readings: [{ scanId: "1", code: "TEE", binId: null }],
    });
    expect(w.transfers.rows.get("tr")?.counts).toEqual([{ sku: "TEE", counted: 1 }]);
  });

  it("un code inconnu retient la réception jusqu'à ce qu'on l'écarte, et la lecture reste écrite", async () => {
    const transfer = shipped();
    transfer.setCount("TEE", 5);
    transfer.setCount("CAP", 2);
    const w = await worldWith(transfer);
    await scans(w).execute({
      ...ID,
      phase: "arrival",
      readings: [{ scanId: "x", code: "???", binId: null }],
    });
    await expect(receive(w)).rejects.toBeInstanceOf(TransferScansSetAsideError);
    expect(status(w)).toBe("shipped");
    expect(w.postings.posted).toEqual([]);
    await new DismissTransferScanHandler(w.transfers, w.journal, w.uow, w.clock).execute({
      ...ID,
      phase: "arrival",
      scanId: "x",
    });
    await receive(w);
    expect(status(w)).toBe("received");
    expect(w.transfers.scans.has("tr|arrival|x")).toBe(true);
    expect(w.journal.facts.map((fact) => fact.payload)).toContainEqual({
      subjectLabel: "TR-2000-0001",
      scanId: "x",
      scannedCode: "???",
    });
  });
});

describe("Réceptionner, au bord", () => {
  const SHELF = { locationId: "s", binId: "s-gen" };

  async function arrived(counts: Readonly<Record<string, number>>): Promise<World> {
    const transfer = shipped();
    for (const [sku, counted] of Object.entries(counts)) {
      transfer.setCount(sku, counted);
    }
    return worldWith(transfer);
  }

  it("un arrivage partiel garde le parti = reçu + perdu, SKU par SKU, et n'écrit aucune ligne à zéro", async () => {
    const w = await arrived({ TEE: 3 });
    await receive(w);
    const lines = w.postings.posted[0]?.lines ?? [];
    expect(lines.every((line) => line.quantity > 0)).toBe(true);
    const by = (sku: string, reason: string) =>
      quantityOf(
        lines.filter((line) => line.reason === reason),
        sku,
      );
    expect([by("TEE", "transfer_in"), by("TEE", "write_off")]).toEqual([3, 2]);
    expect([by("CAP", "transfer_in"), by("CAP", "write_off")]).toEqual([0, 2]);
    expect(w.journal.facts[0]?.payload).toMatchObject({ receivedPieces: 3, lostPieces: 4 });
  });

  it("tout perdu, confirmé : rien n'entre, tout sort du transit", async () => {
    const w = await arrived({});
    await receive(w, null, true);
    const lines = w.postings.posted[0]?.lines ?? [];
    expect(lines.map((line) => line.reason)).toEqual(["write_off", "write_off"]);
    expect(w.journal.facts[0]?.payload).toMatchObject({ receivedPieces: 0, lostPieces: 7 });
  });

  it("un second clic ne ressort rien du transit ni ne trace de second fait", async () => {
    const w = await arrived({ TEE: 5, CAP: 2 });
    await receive(w);
    await expect(receive(w)).rejects.toBeInstanceOf(TransferStatusError);
    expect(w.postings.posted).toHaveLength(1);
    expect(typesOf(w)).toEqual(["folie_shop_transfer.received"]);
  });

  it("un surplus compté refuse la réception sans rien écrire, et se corrige par le comptage", async () => {
    const w = await arrived({ CAP: 2 });
    await scans(w).execute({
      ...ID,
      phase: "arrival",
      readings: Array.from({ length: 6 }, (_, index) => ({
        scanId: `s${String(index)}`,
        code: "TEE",
        binId: null,
      })),
    });
    await expect(receive(w)).rejects.toBeInstanceOf(TransferOverCountError);
    expect(status(w)).toBe("shipped");
    expect(w.postings.posted).toEqual([]);
    expect(w.journal.facts).toEqual([]);
    await new CorrectTransferCountHandler(w.transfers, w.journal, w.uow).execute({
      ...ID,
      sku: "TEE",
      counted: 5,
    });
    await receive(w);
    expect(status(w)).toBe("received");
  });

  it("sans transit ouvert, refuse sans rien écrire", async () => {
    const w = await arrived({ TEE: 5, CAP: 2 });
    w.transit.place = null;
    await expect(receive(w)).rejects.toBeInstanceOf(TransitNotOpenError);
    expect(status(w)).toBe("shipped");
    expect(w.postings.posted).toEqual([]);
  });

  it("à l'en-ligne, les pièces entrent à l'adresse de son entrepôt ; une adresse de boutique est refusée", async () => {
    const { shop, online } = places();
    const toWeb = Transfer.draft({
      id: "tr",
      reference: "TR-2000-0001",
      origin: shop,
      destination: online,
      expectedArrivalOn: "2000-01-10",
      lines: [{ sku: "TEE", quantity: 1 }],
      draftedAt: AT,
    });
    toWeb.prepare(AT);
    toWeb.setPicks([{ binId: "s-gen", sku: "TEE", quantity: 1 }]);
    toWeb.ship(AT);
    toWeb.setCount("TEE", 1);
    const w = await worldWith(toWeb);
    await expect(receive(w, "s-gen")).rejects.toBeInstanceOf(StockBinNotFoundError);
    await receive(w);
    expect(w.postings.posted[0]?.lines).toMatchObject([
      { reason: "transfer_in", to: { locationId: "o", binId: "w-gen" } },
    ]);
  });

  it("à la quarantaine, les pièces entrent à l'adresse de sa naissance", async () => {
    const { shop, quarantine } = places();
    const toQuarantine = Transfer.draft({
      id: "tr",
      reference: "TR-2000-0001",
      origin: shop,
      destination: quarantine,
      expectedArrivalOn: "2000-01-10",
      lines: [{ sku: "TEE", quantity: 1 }],
      draftedAt: AT,
    });
    toQuarantine.prepare(AT);
    toQuarantine.setPicks([{ binId: "s-gen", sku: "TEE", quantity: 1 }]);
    toQuarantine.ship(AT);
    toQuarantine.setCount("TEE", 1);
    const w = await worldWith(toQuarantine);
    w.locations.seed(quarantine);
    await receive(w);
    expect(w.postings.posted[0]?.lines).toMatchObject([
      { reason: "transfer_in", from: { locationId: "t" }, to: { locationId: "q", binId: "q-1" } },
    ]);
    expect(w.postings.posted[0]?.lines[0]).not.toMatchObject({ to: SHELF });
  });
});

describe("L'en-ligne et son entrepôt", () => {
  it("accepte les adresses de son entrepôt, refuse celles d'ailleurs, et laisse effacer", async () => {
    const { online, shop } = places();
    const fromWeb = Transfer.draft({
      id: "tr",
      reference: "TR-2000-0001",
      origin: online,
      destination: shop,
      expectedArrivalOn: null,
      lines: [{ sku: "TEE", quantity: 2 }],
      draftedAt: AT,
    });
    fromWeb.prepare(AT);
    const w = await worldWith(fromWeb);
    await picks(w, [{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
    await expect(picks(w, [{ binId: "s-gen", sku: "TEE", quantity: 1 }])).rejects.toBeInstanceOf(
      StockBinNotFoundError,
    );
    expect(w.transfers.rows.get("tr")?.picks).toEqual([{ binId: "w-a1", sku: "TEE", quantity: 2 }]);
    // Zéro efface sans demander à l'adresse si elle est encore bonne.
    await picks(w, [{ binId: "w-a1", sku: "TEE", quantity: 0 }]);
    expect(w.transfers.rows.get("tr")?.picks).toEqual([]);
  });

  it("refuse de tracer un transfert vers l'en-ligne de l'entrepôt d'origine : c'est une allocation", async () => {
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
      new InMemoryVirtualKits(),
    );
    await expect(
      handler.execute(
        new DraftTransferCommand(
          { originLocationId: "w", destinationLocationId: "o", expectedArrivalOn: null, lines: [] },
          "staff",
          "k",
        ),
      ),
    ).rejects.toBeInstanceOf(HostedRouteError);
    expect(w.transfers.rows.size).toBe(0);
    expect(w.journal.facts).toEqual([]);
  });
});

describe("Reposé à l'identique, rien n'est tracé", () => {
  it("lignes, prélevé et compté : le même geste deux fois ne laisse qu'un fait", async () => {
    const w = await worldWith(draft(), 6);
    await setLine(w, "TEE", 5);
    expect(w.journal.facts).toEqual([]);
    await setLine(w, "TEE", 6);
    await setLine(w, "TEE", 6);
    await prepare(w);
    await picks(w, [{ binId: "w-gen", sku: "CAP", quantity: 2 }]);
    await picks(w, [{ binId: "w-gen", sku: "CAP", quantity: 2 }]);
    expect(typesOf(w)).toEqual([
      "folie_shop_transfer.line_set",
      "folie_shop_transfer.prepared",
      "folie_shop_transfer.picks_set",
    ]);
    const counted = await worldWith(shipped());
    const correct = new CorrectTransferCountHandler(
      counted.transfers,
      counted.journal,
      counted.uow,
    );
    await correct.execute({ ...ID, sku: "TEE", counted: 0 });
    await correct.execute({ ...ID, sku: "TEE", counted: 2 });
    await correct.execute({ ...ID, sku: "TEE", counted: 2 });
    expect(counted.journal.types()).toEqual(["folie_shop_transfer.count_corrected"]);
  });
});

describe("Le jour de Paris", () => {
  const instant = (...parts: [number, number, number, number, number, number, number]) =>
    new Date(Date.UTC(...parts));

  it("numérote dans l'année de Paris : la Saint-Sylvestre à 23 h UTC est déjà l'année suivante", async () => {
    const referenceAt = async (at: Date) => {
      const w = transferWorld();
      w.clock.set(at);
      const id = await new DraftTransferHandler(
        w.transfers,
        w.locations,
        w.numbering,
        w.journal,
        w.uow,
        w.ids,
        w.clock,
        w.intents,
        new InMemoryVirtualKits(),
      ).execute(
        new DraftTransferCommand(
          { originLocationId: "w", destinationLocationId: "s", expectedArrivalOn: null, lines: [] },
          "staff",
          "k",
        ),
      );
      return w.transfers.rows.get(id)?.reference;
    };
    expect(await referenceAt(instant(2000, 11, 31, 22, 59, 59, 999))).toBe("TR-2000-0001");
    expect(await referenceAt(instant(2000, 11, 31, 23, 0, 0, 0))).toBe("TR-2001-0001");
  });

  // Le jour prévu lui-même n'est pas en retard ; la minute d'après minuit à Paris, si.
  it.each([
    [
      "l'hiver, UTC+1",
      "2000-01-10",
      instant(2000, 0, 10, 22, 59, 59, 999),
      instant(2000, 0, 10, 23, 0, 0, 0),
    ],
    [
      "l'été, UTC+2",
      "2000-07-10",
      instant(2000, 6, 10, 21, 59, 59, 999),
      instant(2000, 6, 10, 22, 0, 0, 0),
    ],
  ])("le retard bascule à minuit de Paris, %s", async (_season, day, before, after) => {
    const transfer = shipped();
    transfer.changeExpectedArrival(day);
    const w = await worldWith(transfer);
    const lateAt = async (at: Date) => {
      w.clock.set(at);
      const view = await new GetTransferHandler(w.reader, w.clock, new KnownArticles()).execute(
        new GetTransferQuery("tr"),
      );
      const [row] = await new ListTransfersHandler(w.reader, w.clock).execute(
        new ListTransfersQuery(["shipped"]),
      );
      expect(row?.late).toBe(view.late);
      return view.late;
    };
    expect(await lateAt(before)).toBe(false);
    expect(await lateAt(after)).toBe(true);
  });

  it("un transfert réceptionné n'est plus jamais en retard, même des mois après", async () => {
    const transfer = shipped();
    transfer.setCount("TEE", 5);
    transfer.setCount("CAP", 2);
    const w = await worldWith(transfer);
    await receive(w);
    w.clock.set(instant(2001, 5, 1, 12, 0, 0, 0));
    const view = await new GetTransferHandler(w.reader, w.clock, new KnownArticles()).execute(
      new GetTransferQuery("tr"),
    );
    expect(view.late).toBe(false);
    expect(view.lines.map((line) => [line.sku, line.received, line.lost])).toEqual([
      ["TEE", 5, 0],
      ["CAP", 2, 0],
    ]);
  });

  it("rend un transfert inconnu en 404, comme sa liste de préparation", async () => {
    const w = transferWorld();
    await expect(
      new GetTransferHandler(w.reader, w.clock, new KnownArticles()).execute(
        new GetTransferQuery("nope"),
      ),
    ).rejects.toBeInstanceOf(TransferNotFoundError);
    await expect(
      new GetPickingListHandler(w.reader, w.binStock, w.pendingPicks, new KnownArticles()).execute(
        new GetPickingListQuery("nope"),
      ),
    ).rejects.toBeInstanceOf(TransferNotFoundError);
  });

  it("dit ce qui est pris ou compté sans être demandé", async () => {
    const transfer = shipped();
    transfer.record({ phase: "arrival", scanId: "m", code: "MUG", binId: null }, "MUG", AT);
    const w = await worldWith(transfer);
    const view = await new GetTransferHandler(w.reader, w.clock, new KnownArticles()).execute(
      new GetTransferQuery("tr"),
    );
    expect(view.unexpected).toEqual([{ sku: "MUG", picked: 0, counted: 1, article: null }]);
  });
});

describe("La liste de préparation", () => {
  const level = (locationId: string, binCode: string, sku: string, quantity: number) => ({
    sku,
    locationId,
    binId: `b-${binCode}`,
    binCode,
    quantity,
  });
  const list = (w: World) =>
    new GetPickingListHandler(w.reader, w.binStock, w.pendingPicks, new KnownArticles()).execute(
      new GetPickingListQuery("tr"),
    );

  // L'en-ligne partage les étagères de l'entrepôt : une pièce promise au web ne
  // part pas dans un transfert, même posée sur la même étagère.
  it("ne lit que les pièces de l'origine, pas celles que l'en-ligne a sur les mêmes étagères", async () => {
    const w = await worldWith(prepared());
    w.binStock.levels.push(
      level("w", "A-1", "TEE", 2),
      level("o", "A-1", "TEE", 50),
      level("w", "B-1", "TEE", 9),
      level("s", "S-1", "TEE", 99),
      level("w", "A-1", "MUG", 7),
    );
    const view = await list(w);
    expect(w.binStock.asked).toEqual([{ locationIds: ["w"], skus: ["TEE", "CAP"] }]);
    expect(view.stops.map((stop) => [stop.binCode, stop.sku, stop.toPick])).toEqual([
      ["A-1", "TEE", 2],
      ["B-1", "TEE", 3],
    ]);
    expect(view.missing).toEqual([{ sku: "CAP", quantity: 2, article: null }]);
  });

  it("ne compte pas deux fois ce que ce transfert a pris, mais compte ce que les autres ont pris", async () => {
    const transfer = prepared();
    transfer.setPicks([{ binId: "b-A-1", sku: "TEE", quantity: 1 }]);
    const w = await worldWith(transfer);
    w.binStock.levels.push(level("w", "A-1", "TEE", 3), level("w", "B-1", "TEE", 9));
    w.pendingPicks.picks.push(
      { transferId: "other", locationId: "w", pick: { binId: "b-A-1", sku: "TEE", quantity: 1 } },
      { transferId: "tr", locationId: "w", pick: { binId: "b-A-1", sku: "TEE", quantity: 1 } },
      { transferId: "far", locationId: "s", pick: { binId: "b-A-1", sku: "TEE", quantity: 1 } },
    );
    const view = await list(w);
    // A-1 : 3 sur l'étagère, 1 prise ici, 1 prise par « other » : reste 1 ;
    // il manque 4 pièces à la ligne, dont 3 viennent de B-1.
    expect(view.stops.map((stop) => [stop.binCode, stop.picked, stop.toPick])).toEqual([
      ["A-1", 1, 1],
      ["B-1", 0, 3],
    ]);
    expect(view.missing).toEqual([{ sku: "CAP", quantity: 2, article: null }]);
  });

  it("un transfert entièrement couvert ne laisse rien de manquant", async () => {
    const w = await worldWith(prepared());
    w.binStock.levels.push(level("w", "A-1", "TEE", 5), level("w", "A-1", "CAP", 2));
    expect((await list(w)).missing).toEqual([]);
  });
});
