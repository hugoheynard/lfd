import { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { StockBinNotFoundError } from "../../../location/domain/errors/location-errors.js";
import { announced, carton, usdRate } from "../../domain/entities/__tests__/receipt-fixtures.js";
import {
  CurrencyNotInReceiptError,
  ExchangeRateMissingError,
  InvalidRateDayError,
  NothingReceivedError,
  QuarantineNotSingleError,
  ReceiptAlreadyOpenError,
  ReceiptNotFoundError,
  ReceiptValidatedError,
  ScansSetAsideError,
  ShipmentNotReceivableError,
  ShipmentToReceiveNotFoundError,
  UnexpectedItemsPendingError,
  UnknownReceivedSkuError,
} from "../../domain/errors/receipt-errors.js";
import {
  AttachUnexpectedItemCommand,
  AttachUnexpectedItemHandler,
} from "../attach-unexpected-item.js";
import {
  CorrectReceiptCountCommand,
  CorrectReceiptCountHandler,
} from "../correct-receipt-count.js";
import {
  DeclareOffOrderItemCommand,
  DeclareOffOrderItemHandler,
} from "../declare-off-order-item.js";
import { RECEIPT_FACTS } from "../../domain/receipt-facts.js";
import { ChangeReceivingBinCommand, ChangeReceivingBinHandler } from "../change-receiving-bin.js";
import { SetReceiptRateCommand, SetReceiptRateHandler } from "../set-receipt-rate.js";
import { DismissReceiptScanCommand, DismissReceiptScanHandler } from "../dismiss-receipt-scan.js";
import { GetReceiptHandler, GetReceiptQuery } from "../get-receipt.js";
import { ListAwaitedShipmentsHandler } from "../list-awaited-shipments.js";
import { OpenReceiptCommand, OpenReceiptHandler } from "../open-receipt.js";
import { RecordReceiptScansCommand, RecordReceiptScansHandler } from "../record-receipt-scans.js";
import { ValidateReceiptCommand, ValidateReceiptHandler } from "../validate-receipt.js";
import { receiptWorld, type ReceiptWorld } from "./receipt-doubles.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";

let world: ReceiptWorld;
let receiptId: string;

beforeEach(async () => {
  world = receiptWorld();
  const warehouse = await world.locations.load("w");
  if (warehouse !== null) {
    world.locations.seed(
      StockLocation.openQuarantine({ id: "q", name: "Quarantaine", host: warehouse, binId: "q-1" }),
    );
  }
  receiptId = await open();
});

const open = (shipmentId = "sh-1", binId: string | null = null, intentKey = "first") =>
  new OpenReceiptHandler(
    world.receipts,
    world.shipments,
    world.locations,
    world.journal,
    world.uow,
    world.ids,
    world.clock,
    world.intents,
  ).execute(new OpenReceiptCommand(shipmentId, binId, "st-1", intentKey));

const scan = (...readings: readonly (readonly [string, string])[]) =>
  new RecordReceiptScansHandler(
    world.reader,
    world.receipts,
    world.scanLog,
    world.barcodes,
    world.packages,
    world.uow,
    world.clock,
    new InMemoryVirtualKits(),
  ).execute(
    new RecordReceiptScansCommand(
      receiptId,
      readings.map(([scanId, code]) => ({ scanId, code, condition: "good" })),
    ),
  );

const correct = (sku: string, good: number, damaged = 0) =>
  new CorrectReceiptCountHandler(
    world.receipts,
    world.barcodes,
    world.journal,
    world.uow,
    new InMemoryVirtualKits(),
  ).execute(new CorrectReceiptCountCommand(receiptId, sku, { good, damaged }));

const validate = () =>
  new ValidateReceiptHandler(
    world.receipts,
    world.desk,
    world.quarantines,
    world.locations,
    world.postings,
    world.allocation,
    world.journal,
    world.uow,
    world.clock,
  ).execute(new ValidateReceiptCommand(receiptId));

const view = () =>
  new GetReceiptHandler(world.reader, new KnownArticles()).execute(new GetReceiptQuery(receiptId));

async function rate(): Promise<void> {
  const receipt = await world.receipts.load(receiptId);
  receipt?.setRate(usdRate("1.25"));
  if (receipt !== null) await world.receipts.save(receipt);
}

const factTypes = () => world.journal.facts.map((fact) => fact.type);

describe("ouvrir la réception d'un conteneur", () => {
  it("range par défaut à l'adresse de naissance de l'entrepôt", async () => {
    expect(await view()).toMatchObject({ binId: "w-gen", status: "counting" });
    expect(factTypes()).toEqual(["folie_shop_stock_receipt.opened"]);
  });

  it("une seule fois par conteneur", async () => {
    expect(await open()).toBe(receiptId);
    await expect(open("sh-1", null, "second")).rejects.toThrow(ReceiptAlreadyOpenError);
  });

  it("refuse un conteneur inconnu, ou une adresse d'un autre emplacement", async () => {
    await expect(open("sh-?", null, "second")).rejects.toThrow(ShipmentToReceiveNotFoundError);
    await expect(open("sh-1", "q-1", "third")).rejects.toThrow(StockBinNotFoundError);
  });

  it("ne propose plus un conteneur dont la réception est ouverte", async () => {
    const list = () => new ListAwaitedShipmentsHandler(world.shipments, world.reader).execute();
    expect(await list()).toEqual([]);
    world.receipts.rows.clear();
    expect(await list()).toMatchObject([{ id: "sh-1" }]);
  });
});

describe("compter un lot de lectures", () => {
  it("une lecture renvoyée, seule ou dans un lot recomposé, ne compte qu'une fois", async () => {
    await scan(["s1", "MUG"], ["s2", "MUG"]);
    await scan(["s1", "MUG"], ["s2", "MUG"]);
    await scan(["s2", "MUG"], ["s3", "MUG"], ["s3", "MUG"]);
    expect((await view()).lines[0]).toMatchObject({ good: 3, gap: -7 });
  });

  it("un code-barres, un carton de la liste et un code inconnu", async () => {
    world.barcodes.skus.set("3560070000012", "CAP");
    world.packages.byCode.set("CTN-7", [{ ...carton("c-7", "it-2", "MUG", 5), kind: "carton" }]);
    await scan(["s1", " 3560070000012 "], ["s2", "CTN-7"], ["s3", "???"]);
    const { lines, setAside } = await view();
    expect(lines.map((line) => line.good)).toEqual([0, 5, 1]);
    expect(setAside).toEqual([
      { scanId: "s3", code: "???", outcome: "unknown_code", condition: "good" },
    ]);
    await new DismissReceiptScanHandler(
      world.receipts,
      world.journal,
      world.uow,
      world.clock,
    ).execute(new DismissReceiptScanCommand(receiptId, "s3"));
    expect((await view()).setAside).toEqual([]);
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({ scannedCode: "???" });
  });

  it("un lot déjà reçu passe après la validation ; une lecture neuve, non", async () => {
    await scan(["s1", "MUG"]);
    await rate();
    await validate();
    const { saves } = world.receipts;
    await scan(["s1", "MUG"]);
    expect(world.receipts.saves).toBe(saves);
    await expect(scan(["s1", "MUG"], ["s2", "MUG"])).rejects.toThrow(ReceiptValidatedError);
  });

  it("dit 404 pour une réception inconnue", async () => {
    receiptId = "rc-?";
    await expect(scan(["s1", "MUG"])).rejects.toThrow(ReceiptNotFoundError);
  });
});

describe("corriger à la main", () => {
  it("pose le compté, et rien si c'est déjà lui", async () => {
    await correct("MUG", 12, 1);
    await correct("MUG", 12, 1);
    expect(factTypes().filter((type) => type.endsWith("count_corrected"))).toHaveLength(1);
  });

  it("refuse un SKU qui n'existe pas", async () => {
    await expect(correct("NOPE", 1)).rejects.toThrow(UnknownReceivedSkuError);
  });
});

describe("valider", () => {
  it("verrouille les achats, entre au stock, sert les promesses, puis rend le reçu", async () => {
    await correct("MUG", 11, 1);
    await rate();
    world.calls.length = 0;
    await validate();
    expect(world.calls).toEqual([
      "desk.hold",
      "values.lockMany",
      "items.loadMany",
      "items.add",
      "ledger.record",
      "values.save",
      "allocation",
      "desk.receive",
    ]);
    expect(world.desk.received).toEqual([
      [
        { orderItemId: "it-1", pieces: 10, attached: false },
        { orderItemId: "it-2", pieces: 2, attached: false },
      ],
    ]);
    expect(world.allocation.entered).toEqual([[{ sku: "MUG", pieces: 11 }]]);
    expect(world.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_stock.received",
      payload: { goodPieces: 11, damagedPieces: 1, offOrderPieces: 0 },
    });
  });

  it("la valeur entrée est exactement celle du registre, frais compris", async () => {
    world.desk.purchase = {
      ...world.desk.purchase,
      costs: [
        { amountCents: 100_001, allocation: "value" },
        { amountCents: 33, allocation: "pieces" },
      ],
    };
    await correct("MUG", 9, 4);
    await correct("CAP", 7);
    await rate();
    await validate();
    // 10 × 5 $ + 3 × 10 $ + 7 × 9 $ = 143 $, à 1,25 $ l'euro : 114,40 €, plus 1 000,34 € de frais.
    const held = [...world.values.rows.values()].reduce(
      (sum, row) => sum + row.valueMillicents,
      0n,
    );
    const written = world.ledger.movements.reduce((sum, row) => sum + row.valueMillicents, 0n);
    expect(written).toBe(11_440_000n + 100_034_000n);
    expect(held).toBe(written);
    expect(world.ledger.levels.get("q|q-1|MUG")).toBe(4);
  });

  it("le hors commande entre au dernier coût moyen connu, ou à zéro", async () => {
    world.values.rows.set("CAP", {
      itemRef: "CAP",
      quantity: 0,
      valueMillicents: 0n,
      lastAverageMillicents: 321_000n,
    });
    world.shipments.rows.length = 0;
    const declare = (sku: string) =>
      new DeclareOffOrderItemHandler(
        world.receipts,
        world.journal,
        world.uow,
        new InMemoryVirtualKits(),
      ).execute(new DeclareOffOrderItemCommand(receiptId, sku));
    const state = world.receipts.rows.get(receiptId);
    if (state !== undefined) {
      const lines = state.lines.filter((line) => line.sku === "MUG");
      world.receipts.rows.set(receiptId, { ...state, lines });
    }
    await correct("MUG", 1);
    await correct("CAP", 2);
    await correct("TEE", 3);
    await declare("CAP");
    await declare("TEE");
    await rate();
    await validate();
    const valueOf = (sku: string) =>
      world.ledger.movements
        .filter((row) => row.itemRef === sku)
        .reduce((sum, row) => sum + row.valueMillicents, 0n);
    expect(valueOf("CAP")).toBe(642_000n);
    expect(valueOf("TEE")).toBe(0n);
    expect(world.desk.received[0]).toHaveLength(1);
  });

  it("une pièce rattachée prend le prix de sa commande", async () => {
    world.attachables.items.push({
      orderItemId: "it-9",
      orderReference: "PO-9",
      supplierName: "Atelier Ningbo",
      currencyCode: "USD",
      sku: "TEE",
      remaining: 4,
    });
    world.desk.purchase = {
      ...world.desk.purchase,
      prices: new Map([
        ["it-9", { unitPriceMinor: 250, currencyCode: "USD", currencyExponent: 2 }],
      ]),
    };
    await correct("TEE", 2);
    await new AttachUnexpectedItemHandler(
      world.receipts,
      world.attachables,
      world.journal,
      world.uow,
      world.ids,
    ).execute(new AttachUnexpectedItemCommand(receiptId, "TEE", "it-9"));
    await rate();
    await validate();
    expect(world.values.rows.get("TEE")).toMatchObject({ quantity: 2, valueMillicents: 400_000n });
    expect(world.desk.received).toEqual([[{ orderItemId: "it-9", pieces: 2, attached: true }]]);
  });

  it("l'abîmé demande une quarantaine en service, et une seule", async () => {
    const [only] = world.quarantines.active;
    await correct("MUG", 1, 1);
    await rate();
    world.quarantines.active = [];
    await expect(validate()).rejects.toThrow(/pas de quarantaine/);
    world.quarantines.active = only === undefined ? [] : [only, { ...only, name: "Retours" }];
    await expect(validate()).rejects.toThrow(QuarantineNotSingleError);
    expect(world.ledger.movements).toEqual([]);
    await correct("MUG", 2, 0);
    await expect(validate()).resolves.toBeUndefined();
  });

  it("une seconde validation est refusée, sans rien écrire", async () => {
    await correct("MUG", 1);
    await rate();
    await validate();
    const written = world.ledger.movements.length;
    await expect(validate()).rejects.toThrow(ReceiptValidatedError);
    expect(world.ledger.movements).toHaveLength(written);
    expect(world.desk.received).toHaveLength(1);
  });
});

describe("valider une réception incomplète : un refus ne touche à rien", () => {
  /** Ni les achats verrouillés, ni le registre, ni les promesses, ni le journal : rien. */
  async function expectRefused(error: new (...args: never[]) => Error): Promise<void> {
    const facts = world.journal.facts.length;
    const saves = world.receipts.saves;
    world.calls.length = 0;
    await expect(validate()).rejects.toBeInstanceOf(error);
    expect(world.calls).toEqual([]);
    expect(world.ledger.movements).toEqual([]);
    expect(world.allocation.entered).toEqual([]);
    expect(world.desk.received).toEqual([]);
    expect(world.journal.facts).toHaveLength(facts);
    expect(world.receipts.saves).toBe(saves);
    expect(world.receipts.rows.get(receiptId)).toMatchObject({
      status: "counting",
      validatedAt: null,
    });
  }

  it("sans taux pour une devise reçue", async () => {
    await correct("MUG", 1);
    await expectRefused(ExchangeRateMissingError);
  });

  it("sans rien de compté", async () => {
    await rate();
    await expectRefused(NothingReceivedError);
  });

  it("avec une lecture mise de côté", async () => {
    await correct("MUG", 1);
    await rate();
    await scan(["s1", "???"]);
    await expectRefused(ScansSetAsideError);
  });

  it("avec une pièce que le conteneur n'annonçait pas, ni rattachée ni déclarée", async () => {
    await correct("MUG", 1);
    await correct("TEE", 2);
    await rate();
    await expectRefused(UnexpectedItemsPendingError);
  });

  it("un code que le catalogue et un carton portent tous deux est mis de côté, pas tranché", async () => {
    world.packages.byCode.set("MUG", [{ ...carton("c-7", "it-2", "MUG", 5), kind: "carton" }]);
    await correct("MUG", 1);
    await rate();
    await scan(["s1", "MUG"]);
    expect((await view()).setAside).toMatchObject([{ scanId: "s1", outcome: "ambiguous_code" }]);
    expect((await view()).lines.map((line) => line.good)).toEqual([1, 0, 0]);
    await expectRefused(ScansSetAsideError);
  });
});

describe("tout hors commande : rien ne se répartit", () => {
  it("les frais restent à la réception, le hors commande entre au coût moyen sans frais", async () => {
    world.desk.purchase = {
      ...world.desk.purchase,
      costs: [
        { amountCents: 100_001, allocation: "value" },
        { amountCents: 33, allocation: "pieces" },
      ],
    };
    world.values.rows.set("TEE", {
      itemRef: "TEE",
      quantity: 0,
      valueMillicents: 0n,
      lastAverageMillicents: 250_000n,
    });
    await correct("TEE", 3, 1);
    await new DeclareOffOrderItemHandler(
      world.receipts,
      world.journal,
      world.uow,
      new InMemoryVirtualKits(),
    ).execute(new DeclareOffOrderItemCommand(receiptId, "TEE"));
    await validate();
    // 4 pièces au dernier coût moyen (2,50 €) : 10 € de marchandise, pas un centime de frais.
    const held = [...world.values.rows.values()].reduce(
      (sum, row) => sum + row.valueMillicents,
      0n,
    );
    expect(held).toBe(1_000_000n);
    const valueOf = (reason: string) =>
      world.ledger.movements.find((row) => row.reason === reason)?.valueMillicents;
    expect(valueOf("receipt")).toBe(750_000n);
    expect(valueOf("receipt_damaged")).toBe(250_000n);
    expect(world.desk.received).toEqual([[]]);
    expect(world.allocation.entered).toEqual([[{ sku: "TEE", pieces: 3 }]]);
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({
      goodPieces: 3,
      damagedPieces: 1,
      offOrderPieces: 4,
    });
  });
});

describe("fixer le taux", () => {
  const setRate = (currencyCode: string, perEuro: string, ratedOn: string, source = "BNP") =>
    new SetReceiptRateHandler(world.receipts, world.journal, world.uow, world.clock).execute(
      new SetReceiptRateCommand(receiptId, currencyCode, perEuro, ratedOn, source),
    );

  it("ne dit au journal que la devise, et rien du tout s'il est reposé à l'identique", async () => {
    world.clock.set(new Date("2000-03-01T12:00:00.000Z"));
    await setRate("USD", "1.0832", "2000-03-01");
    await setRate("USD", "1,083200", "2000-03-01");
    const facts = world.journal.facts.filter((fact) => fact.type === RECEIPT_FACTS.rateSet);
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toEqual({ subjectLabel: "MSKU-1", currencyCode: "USD" });
    await setRate("USD", "1.0832", "2000-03-01", "BCE");
    expect(world.journal.facts.filter((fact) => fact.type === RECEIPT_FACTS.rateSet)).toHaveLength(
      2,
    );
  });

  /**
   * Le jour du cours se juge à Paris : à 23 h 30 UTC, il est déjà le
   * lendemain à Paris, et c'est celui-là qui est « aujourd'hui ».
   */
  it("juge « aujourd'hui » à l'heure de Paris, pas en UTC", async () => {
    world.clock.set(new Date("2000-03-01T23:30:00.000Z"));
    await expect(setRate("USD", "1.1", "2000-03-02")).resolves.toBeUndefined();
    world.clock.set(new Date("2000-03-01T22:30:00.000Z"));
    await expect(setRate("USD", "1.2", "2000-03-02")).rejects.toBeInstanceOf(InvalidRateDayError);
    await expect(setRate("USD", "1.2", "2000-03-01")).resolves.toBeUndefined();
  });

  it("refuse l'euro, une devise absente, ou un cours faux, sans rien écrire", async () => {
    world.clock.set(new Date("2000-03-01T12:00:00.000Z"));
    const saves = world.receipts.saves;
    const facts = world.journal.facts.length;
    await expect(setRate("EUR", "1", "2000-03-01")).rejects.toBeInstanceOf(
      CurrencyNotInReceiptError,
    );
    await expect(setRate("CNY", "7.1", "2000-03-01")).rejects.toBeInstanceOf(
      CurrencyNotInReceiptError,
    );
    await expect(setRate("USD", "0", "2000-03-01")).rejects.toThrow(/taux|cours/i);
    await expect(setRate("USD", "1.1", "2000-03-01", "  ")).rejects.toThrow(/d'où il vient/);
    expect(world.receipts.saves).toBe(saves);
    expect(world.journal.facts).toHaveLength(facts);
  });

  it("ne se corrige plus une fois la réception validée", async () => {
    world.clock.set(new Date("2000-03-01T12:00:00.000Z"));
    await correct("MUG", 1);
    await rate();
    await validate();
    await expect(setRate("USD", "9", "2000-03-01")).rejects.toBeInstanceOf(ReceiptValidatedError);
  });
});

describe("reposer un geste à l'identique ne trace rien", () => {
  const typesOf = (type: string) => world.journal.facts.filter((fact) => fact.type === type);
  const changeBin = (binId: string) =>
    new ChangeReceivingBinHandler(
      world.receipts,
      world.locations,
      world.journal,
      world.uow,
    ).execute(new ChangeReceivingBinCommand(receiptId, binId));
  const declare = (sku: string) =>
    new DeclareOffOrderItemHandler(
      world.receipts,
      world.journal,
      world.uow,
      new InMemoryVirtualKits(),
    ).execute(new DeclareOffOrderItemCommand(receiptId, sku));

  it("la même adresse, le même hors commande", async () => {
    await changeBin("w-gen");
    expect(typesOf(RECEIPT_FACTS.binChanged)).toHaveLength(0);
    await changeBin("w-a1");
    await changeBin("w-a1");
    expect(typesOf(RECEIPT_FACTS.binChanged)).toHaveLength(1);
    await correct("TEE", 1);
    await declare("TEE");
    await declare("TEE");
    expect(typesOf(RECEIPT_FACTS.itemOffOrder)).toHaveLength(1);
  });

  it("la même pièce rattachée à la même commande", async () => {
    world.attachables.items.push({
      orderItemId: "it-9",
      orderReference: "PO-9",
      supplierName: "Atelier Ningbo",
      currencyCode: "USD",
      sku: "TEE",
      remaining: 4,
    });
    await correct("TEE", 1);
    const attach = () =>
      new AttachUnexpectedItemHandler(
        world.receipts,
        world.attachables,
        world.journal,
        world.uow,
        world.ids,
      ).execute(new AttachUnexpectedItemCommand(receiptId, "TEE", "it-9"));
    await attach();
    await attach();
    expect(typesOf(RECEIPT_FACTS.itemAttached)).toHaveLength(1);
    expect(world.receipts.rows.get(receiptId)?.lines.filter((line) => line.attached)).toHaveLength(
      1,
    );
  });

  it("une adresse d'un autre emplacement, ou archivée, est refusée sans rien écrire", async () => {
    const warehouse = await world.locations.load("w");
    if (warehouse === null) throw new Error("l'entrepôt de la scène manque");
    warehouse.archiveBin("w-a1", false);
    world.locations.seed(warehouse);
    const saves = world.receipts.saves;
    const facts = world.journal.facts.length;
    await expect(changeBin("q-1")).rejects.toBeInstanceOf(StockBinNotFoundError);
    await expect(changeBin("w-a1")).rejects.toBeInstanceOf(StockBinNotFoundError);
    expect(world.receipts.saves).toBe(saves);
    expect(world.journal.facts).toHaveLength(facts);
    expect(world.receipts.rows.get(receiptId)?.binId).toBe("w-gen");
  });
});

describe("ouvrir : un conteneur non arrivé", () => {
  it("est refusé en disant son état, sans réception ni fait", async () => {
    world.shipments.rows.push(
      announced({ id: "sh-2", awaitsReceipt: false, stateLabel: "en route" }),
    );
    const facts = world.journal.facts.length;
    await expect(open("sh-2", null, "second")).rejects.toBeInstanceOf(ShipmentNotReceivableError);
    expect(world.receipts.rows.size).toBe(1);
    expect(world.journal.facts).toHaveLength(facts);
  });

  it("une adresse archivée ne reçoit pas la marchandise", async () => {
    const warehouse = await world.locations.load("w");
    if (warehouse === null) throw new Error("l'entrepôt de la scène manque");
    warehouse.archiveBin("w-a1", false);
    world.locations.seed(warehouse);
    world.shipments.rows.push(announced({ id: "sh-3", reference: "MSKU-3" }));
    await expect(open("sh-3", "w-a1", "third")).rejects.toBeInstanceOf(StockBinNotFoundError);
    expect(world.receipts.rows.size).toBe(1);
  });
});
