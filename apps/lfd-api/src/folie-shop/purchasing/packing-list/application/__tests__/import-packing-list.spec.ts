import { shippable } from "../../../shipment/domain/entities/__tests__/shipment-fixtures.js";
import {
  ShipmentExceedsOrderError,
  ShipmentNotFoundError,
  ShipmentStatusError,
} from "../../../shipment/domain/errors/shipment-errors.js";
import { SupplierNotFoundError } from "../../../supplier/domain/errors/supplier-errors.js";
import {
  InvalidPackingListLayoutError,
  PackingListEmptyError,
  PackingListLayoutMissingError,
  PackingListUnresolvedError,
  UnknownPackingListRowError,
  UnreadablePackingListError,
} from "../../domain/errors/packing-list-errors.js";
import { ImportPackingListCommand } from "../import-packing-list.js";
import { COLUMNS, packingListWorld, submission } from "./packing-list-doubles.js";

const CSV = "CTN;SKU;QTY\nC1;MUG;70\nC2;TEE-S;20\n";

const command = (...args: Parameters<typeof submission>) =>
  new ImportPackingListCommand(submission(...args), "staff-1", "k-1");

const contents = (w: ReturnType<typeof packingListWorld>) =>
  Object.fromEntries(
    (w.shipments.rows.get("sh-1")?.lines ?? []).map((line) => [line.orderItemId, line.pieces]),
  );

describe("ImportPackingListHandler", () => {
  it("remplit le conteneur, garde fichier, cartons et colonnes, et journalise", async () => {
    const w = packingListWorld();
    const id = await w.handler.execute(command(CSV));
    expect(contents(w)).toEqual({ "mug-old": 60, "mug-new": 10, "tee-s": 20 });
    expect(w.lists.lists.map((list) => list.id)).toEqual([id]);
    expect([...w.bucket.objects.keys()]).toEqual([`folie-shop/packing-lists/${id}.csv`]);
    expect(w.layouts.kept.get("sup-1")?.columns.carton).toBe("CTN");
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_shipment.packing_list_imported",
        payload: {
          supplierId: "sup-1",
          supplier: "Atelier Ningbo",
          fileName: "ningbo.csv",
          cartons: 2,
          pieces: 90,
        },
      },
    ]);
  });

  it("le même envoi rejoué ne range rien de plus", async () => {
    const w = packingListWorld();
    const id = await w.handler.execute(command(CSV));
    expect(await w.handler.execute(command(CSV))).toBe(id);
    expect(w.lists.lists).toHaveLength(1);
  });

  it("remplace les lignes de ce fournisseur, pas celles d'un autre", async () => {
    const w = packingListWorld();
    const porto = shippable({ orderItemId: "porto-1", supplierId: "sup-2", sku: "SAC" });
    w.items.items.set("porto-1", porto);
    const shipment = await w.shipments.load("sh-1");
    shipment?.setLine(porto, 7);
    shipment?.setLine(shippable({ orderItemId: "tee-m", sku: "TEE-M", ordered: 20 }), 3);
    if (shipment !== null) w.shipments.seed(shipment);
    await w.handler.execute(command(CSV));
    expect(contents(w)).toEqual({ "porto-1": 7, "mug-old": 60, "mug-new": 10, "tee-s": 20 });
  });

  it("lit les colonnes retenues quand on n'en désigne pas, et les demande la première fois", async () => {
    const w = packingListWorld();
    await expect(w.handler.execute(command(CSV, { columns: null }))).rejects.toBeInstanceOf(
      PackingListLayoutMissingError,
    );
    await w.handler.execute(command(CSV));
    await w.handler.execute(
      new ImportPackingListCommand(submission(CSV, { columns: null }), "staff-1", "k-2"),
    );
    expect(w.lists.lists).toHaveLength(2);
  });

  it("une ligne non rattachée arrête tout, avant qu'un octet soit rangé", async () => {
    const w = packingListWorld();
    await expect(w.handler.execute(command(`${CSV}C3;VASE;1\n`))).rejects.toBeInstanceOf(
      PackingListUnresolvedError,
    );
    expect(w.bucket.objects.size).toBe(0);
    expect(contents(w)).toEqual({});
  });

  it("retire le fichier rangé quand l'écriture échoue, ou quand le reste a fondu entre-temps", async () => {
    const w = packingListWorld();
    w.lists.failure = new Error("base en panne");
    await expect(w.handler.execute(command(CSV))).rejects.toThrow("base en panne");
    expect(w.bucket.objects.size).toBe(0);

    const raced = packingListWorld();
    raced.items.hold = () =>
      Promise.resolve(
        new Map(
          [...raced.items.items].map(([id, item]) => [id, { ...item, shippedElsewhere: 99 }]),
        ),
      );
    await expect(raced.handler.execute(command(CSV))).rejects.toBeInstanceOf(
      ShipmentExceedsOrderError,
    );
    expect(raced.bucket.objects.size).toBe(0);
  });

  it("refuse un conteneur dont le contenu est figé", async () => {
    const w = packingListWorld();
    const shipment = await w.shipments.load("sh-1");
    shipment?.cancel();
    if (shipment !== null) w.shipments.seed(shipment);
    await expect(w.handler.execute(command(CSV))).rejects.toBeInstanceOf(ShipmentStatusError);
  });

  it.each([
    ["vide", Buffer.alloc(0)],
    ["un classeur Excel", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])],
    ["un guillemet jamais refermé", Buffer.from('CTN;SKU;QTY\n"C1;MUG;1')],
    ["trop lourd", Buffer.alloc(1_048_577, "a")],
  ])("refuse un fichier : %s", async (_case, bytes) => {
    const w = packingListWorld();
    await expect(w.handler.execute(command("", { bytes }))).rejects.toBeInstanceOf(
      UnreadablePackingListError,
    );
  });
});

describe("ImportPackingListHandler : ce que lit un vrai tableur", () => {
  // Un export Excel français : BOM, point-virgule, fins de ligne Windows, une
  // ligne vide au milieu, des guillemets partout, un SKU en minuscules.
  it("lit un fichier BOM, CRLF, guillemets et lignes vides, SKU sans égard à la casse", async () => {
    const w = packingListWorld();
    const text = '\uFEFF"CTN";"SKU";"QTY"\r\n\r\n"C1";"mug";"70"\r\n;;\r\n"C2";"tee-s";"20"\r\n';
    await w.handler.execute(command("", { bytes: Buffer.from(text, "utf8") }));
    expect(contents(w)).toEqual({ "mug-old": 60, "mug-new": 10, "tee-s": 20 });
  });

  it("lit un fichier Windows-1252 : l'accent d'un en-tête ne le rend pas illisible", async () => {
    const w = packingListWorld();
    const bytes = Buffer.from("N° carton;SKU;Qté\nC1;MUG;5\n", "latin1");
    await w.handler.execute(
      command("", {
        bytes,
        columns: { ...COLUMNS, carton: "N° carton", pieces: "Qté" },
      }),
    );
    expect(contents(w)).toEqual({ "mug-old": 5 });
  });

  // Le numéro de ligne que le refus donne est celui que la personne voit dans
  // son tableur, lignes vides comprises.
  it("nomme la ligne du fichier, pas son rang parmi les lignes pleines", async () => {
    const w = packingListWorld();
    const error = await w.handler
      .execute(command("CTN;SKU;QTY\n\n\nC1;VASE;1\n"))
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PackingListUnresolvedError);
    expect(error).toHaveProperty("message", expect.stringContaining("ligne 4"));
  });

  it.each([
    ["des pièces décimales", "C1;MUG;12,5"],
    ["des pièces négatives", "C1;MUG;-3"],
    ["zéro pièce", "C1;MUG;0"],
    ["un carton vide", ";MUG;3"],
    ["un code inconnu", "C1;VASE;3"],
    ["plus que le reste (100)", "C1;MUG;101"],
  ])(
    "refuse %s : rien rangé, rien tracé, rien écrit, colonnes non retenues",
    async (_case, line) => {
      const w = packingListWorld();
      const before = w.shipments.rows.get("sh-1");
      await expect(w.handler.execute(command(`CTN;SKU;QTY\n${line}\n`))).rejects.toBeInstanceOf(
        PackingListUnresolvedError,
      );
      expect(w.shipments.rows.get("sh-1")).toEqual(before);
      expect(w.bucket.objects.size).toBe(0);
      expect(w.lists.lists).toEqual([]);
      expect(w.layouts.kept.size).toBe(0);
      expect(w.journal.types()).toEqual([]);
    },
  );

  it("deux fois le même SKU dans le fichier ne dépasse jamais ce qui reste, une fois sommé", async () => {
    const w = packingListWorld();
    await expect(
      w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;60\nC2;MUG;41\n")),
    ).rejects.toBeInstanceOf(PackingListUnresolvedError);
    await w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;60\nC2;MUG;40\n"));
    expect(contents(w)).toEqual({ "mug-old": 60, "mug-new": 40 });
  });

  it("toutes les lignes écartées : rien à charger, et rien n'est rangé", async () => {
    const w = packingListWorld();
    const corrections = [{ line: 2, discarded: true, sku: null, pieces: null, carton: null }];
    await expect(
      w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;5\n", { corrections })),
    ).rejects.toBeInstanceOf(PackingListEmptyError);
    expect(w.bucket.objects.size).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("une ligne écartée à la correction laisse passer le reste, sans compter ses pièces", async () => {
    const w = packingListWorld();
    const corrections = [{ line: 3, discarded: true, sku: null, pieces: null, carton: null }];
    await w.handler.execute(command("CTN;SKU;QTY\nC1;MUG;5\nTOTAL;VASE;999\n", { corrections }));
    expect(contents(w)).toEqual({ "mug-old": 5 });
    expect(w.journal.facts[0]?.payload).toMatchObject({ pieces: 5, cartons: 1 });
  });

  it("refuse une correction qui vise une ligne absente du fichier", async () => {
    const w = packingListWorld();
    const corrections = [{ line: 9, discarded: false, sku: null, pieces: 1, carton: null }];
    await expect(w.handler.execute(command(CSV, { corrections }))).rejects.toBeInstanceOf(
      UnknownPackingListRowError,
    );
    expect(w.bucket.objects.size).toBe(0);
  });

  it("refuse une colonne désignée que le fichier n'a pas, avant de ranger quoi que ce soit", async () => {
    const w = packingListWorld();
    await expect(
      w.handler.execute(command(CSV, { columns: { ...COLUMNS, pieces: "Quantité" } })),
    ).rejects.toBeInstanceOf(InvalidPackingListLayoutError);
    expect(w.bucket.objects.size).toBe(0);
    expect(w.layouts.kept.size).toBe(0);
  });

  it("rend 404 pour un conteneur ou un fournisseur inconnu", async () => {
    const w = packingListWorld();
    await expect(w.handler.execute(command(CSV, { shipmentId: "sh-9" }))).rejects.toBeInstanceOf(
      ShipmentNotFoundError,
    );
    await expect(w.handler.execute(command(CSV, { supplierId: "sup-9" }))).rejects.toBeInstanceOf(
      SupplierNotFoundError,
    );
    expect(w.bucket.objects.size).toBe(0);
  });

  // Un second import, sous une autre intention, REMPLACE : il ne s'ajoute pas
  // au premier. Sinon le reste à expédier serait pris deux fois.
  it("un second import d'un autre envoi remplace le premier au lieu de s'y ajouter", async () => {
    const w = packingListWorld();
    await w.handler.execute(command(CSV));
    await w.handler.execute(new ImportPackingListCommand(submission(CSV), "staff-1", "k-2"));
    expect(contents(w)).toEqual({ "mug-old": 60, "mug-new": 10, "tee-s": 20 });
    expect(w.journal.types()).toEqual([
      "folie_shop_shipment.packing_list_imported",
      "folie_shop_shipment.packing_list_imported",
    ]);
  });

  it("un second import plus court retire ce que le premier annonçait en plus", async () => {
    const w = packingListWorld();
    await w.handler.execute(command(CSV));
    await w.handler.execute(
      new ImportPackingListCommand(submission("CTN;SKU;QTY\nC1;TEE-S;5\n"), "staff-1", "k-2"),
    );
    expect(contents(w)).toEqual({ "tee-s": 5 });
  });
});
