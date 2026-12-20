import type { Buffer } from "node:buffer";

import type { DeliveryNoteDrawing } from "../../../../channels/commerce/planned-delivery-notes.reader.js";
import type { ProductionOrderSnapshot } from "../../../../day/index.js";
import { type DayDossier, dayDossierFrom, dayDossierOf } from "../day-dossier.js";
import { recapNameOf } from "../day-dossier-recap-pdf.js";
import { type DossierStamp, dayDossierPdfKey, renderDayDossierPdf } from "../day-dossier-pdf.js";
import { dossierCalendarOf } from "../day-dossier-calendar.js";
import { type DossierPart, WHOLE_DOSSIER } from "../day-dossier-selection.js";
import { PAPER_LOGO } from "../../../../shared/print/domain/services/__tests__/paper-logo.fixture.js";
import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";

/**
 * **Le dossier du jour, en PDF** : ce que le papier dit, page par page.
 *
 * Les instants ne sont que recopiés dans le pied et les métadonnées — rien ne
 * les compare à l'horloge (exception étroite du §5).
 */
const DAY = "2026-10-08";
const CLOSED = new Date("2026-10-07T18:00:00.000Z");
const RETAKEN = new Date("2026-10-07T21:30:00.000Z");

function order(reference: string, quantity: number): ProductionOrderSnapshot {
  return {
    packed: null,
    orderId: `id-${reference}`,
    rank: 1,
    reference,
    customerLabel: `Client ${reference}`,
    fulfillmentMethod: "delivery",
    destination: "3 rue du Four",
    dueAt: "07:30",
    clientele: null,
    siteId: null,
    offPlan: false,
    sheetDetails: null,
    lines: [{ sku: "VIE-001", productName: "Croissant", quantity, saleUnit: "piece" }],
  };
}

/**
 * Le rendu, avec le vrai logo et sans BL sauf demande : les specs d'avant
 * l'en-tête (2026-10-25) passaient ces trois-là en position.
 */
function rendered(
  dossier: DayDossier,
  stamp: DossierStamp,
  colisageUrlOf: (reference: string) => string,
  colors: ReadonlyMap<string, string>,
  resupplyColors: ReadonlyMap<string, string>,
  deliveryNotes: ReadonlyMap<string, DeliveryNoteDrawing> = new Map(),
): Promise<Buffer> {
  return renderDayDossierPdf(dossier, stamp, {
    logo: PAPER_LOGO,
    colisageUrlOf,
    colors,
    resupplyColors,
    deliveryNotes,
  });
}

const DOSSIER = dayDossierOf([order("ORD-0002", 4), order("ORD-0001", 6)], new Map());

/** Aucune commande colorée : aucune pastille. */
const NO_COLORS: ReadonlyMap<string, string> = new Map();

const STAMP = {
  serviceDay: DAY,
  closedAt: CLOSED,
  retakenAt: null,
  closedBy: null,
  retakenByName: null,
  printRun: 1,
};

describe("renderDayDossierPdf — le bon figé à l'arrêt (E1b)", () => {
  it("imprime l'enseigne, la raison sociale, l'adresse, la fenêtre, le contact, la signature, l'origine et la note", async () => {
    const frozen: ProductionOrderSnapshot = {
      ...order("ORD-0001", 6),
      sheetDetails: {
        tradeName: "Hôtel des Trois Ponts",
        legalName: "SAS Trois Ponts",
        pickupLabel: null,
        address: { line1: "3 rue du Four", line2: "", postalCode: "73150", city: "Val d'Isère" },
        window: { start: "07:00", end: "08:30" },
        contact: { source: "order", name: "Léa Martin", phone: "0600000000" },
        signatureRequired: true,
        note: "Sonner deux fois",
        recurring: true,
        externalOrderNumber: null,
        crate: null,
        customerPhone: "",
        settlement: null,
        addressNote: "",
        procedure: [],
      },
    };
    const pages = pdfPages(
      await rendered(dayDossierOf([frozen], new Map()), STAMP, () => "", NO_COLORS, NO_COLORS),
    );
    const sheet = pages[2] ?? "";
    for (const text of [
      "Hôtel des Trois Ponts",
      "SAS Trois Ponts",
      "3 rue du Four",
      "73150 Val d'Isère",
      // Le tiret de la fenêtre n'est pas relu par `pdf-text` (hors ASCII, comme
      // celui du pied) : les deux bornes suffisent.
      "7 h 00",
      "8 h 30",
      "Léa Martin · 0600000000",
      "Signature exigée à la remise",
      "Panier récurrent",
      "NOTE DU CLIENT",
      "Sonner deux fois",
    ]) {
      expect(sheet).toContain(text);
    }
  });

  it("une journée arrêtée avant le lot garde le rendu d'avant, sans « undefined » ni « null »", async () => {
    const pages = pdfPages(await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages[2]).toContain("Client ORD-0001");
    expect(pages[2]).toContain("3 rue du Four");
    expect(pages[2]).not.toContain("NOTE DU CLIENT");
    expect(pages.join("")).not.toMatch(/undefined|null/);
  });

  /**
   * Régression : le pied formatait la clôture en UTC — un arrêt à 0 h 30 heure
   * de Paris imprimait « Arrêté le » de la veille (2026-10-06).
   */
  it("date le pied à l'heure de Paris, pas en UTC", async () => {
    const lateNight = new Date("2026-10-07T22:30:00.000Z");
    const pages = pdfPages(
      await rendered(DOSSIER, { ...STAMP, closedAt: lateNight }, () => "", NO_COLORS, NO_COLORS),
    );
    expect(pages[0]).toContain("Arrêté le jeudi 8 octobre 2026 à 00:30");
  });
});

describe("renderDayDossierPdf — la référence de commande du client (§ 4)", () => {
  const LONGEST = "PO-2026-GROUPE-DES-CHALETS-TIGNES-VAL-0000000778-A";

  function withReference(externalOrderNumber: string | null): ProductionOrderSnapshot {
    return {
      ...order("ORD-0001", 6),
      sheetDetails: {
        tradeName: "Hôtel des Trois Ponts",
        legalName: "SAS Trois Ponts",
        pickupLabel: null,
        address: null,
        window: null,
        contact: null,
        signatureRequired: false,
        note: "",
        recurring: false,
        externalOrderNumber,
        crate: null,
        customerPhone: "",
        settlement: null,
        addressNote: "",
        procedure: [],
      },
    };
  }

  async function sheetPage(externalOrderNumber: string | null): Promise<string> {
    const dossier = dayDossierOf([withReference(externalOrderNumber)], new Map());
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    return pages[2] ?? "";
  }

  it("le bon la porte sous notre numéro, dans les mots de l'équipe", async () => {
    const page = await sheetPage("PO-2026-0778");

    expect(page).toContain("Réf. de commande donnée par le client : PO-2026-0778");
    expect(page.indexOf("Réf. de commande")).toBeGreaterThan(page.indexOf("ORD-0001"));
  });

  it("une référence de 50 caractères s'imprime entière, sur une ligne", async () => {
    expect(await sheetPage(LONGEST)).toContain(
      `Réf. de commande donnée par le client : ${LONGEST}`,
    );
  });

  it("sans référence, rien ne s'imprime", async () => {
    expect(await sheetPage(null)).not.toContain("Réf. de commande");
  });
});

describe("renderDayDossierPdf", () => {
  it("sort le récapitulatif d'abord, puis un bon par commande, numérotés dans l'ordre", async () => {
    const pages = pdfPages(
      await rendered(
        DOSSIER,
        {
          serviceDay: DAY,
          closedAt: CLOSED,
          retakenAt: null,
          closedBy: null,
          retakenByName: null,
          printRun: 1,
        },
        () => "",
        NO_COLORS,
        NO_COLORS,
      ),
    );
    expect(pages).toHaveLength(4);
    expect(pages[0]).toContain("Dossier de production du jeudi 8 octobre 2026");
    expect(pages[0]).toContain("2 commandes (2 en livraison) · 10 pièces");
    expect(pages[1]).toContain("2 cdes");
    expect(pages[2]).toContain("BON 1/2");
    expect(pages[2]).toContain("ORD-0001");
    expect(pages[2]).toContain("Pour 07:30");
    expect(pages[3]).toContain("BON 2/2");
    expect(pages[3]).toContain("ORD-0002");
    expect(pages.every((page) => page.includes("Arrêté le mercredi 7 octobre 2026"))).toBe(true);
  });

  it("dit le complément après un retirage", async () => {
    const pages = pdfPages(
      await rendered(
        DOSSIER,
        {
          serviceDay: DAY,
          closedAt: CLOSED,
          retakenAt: RETAKEN,
          closedBy: null,
          retakenByName: null,
          printRun: 1,
        },
        () => "",
        NO_COLORS,
        NO_COLORS,
      ),
    );
    expect(pages[0]).toContain("complété le mercredi 7 octobre 2026");
  });

  it("rend les mêmes octets pour les mêmes entrées — le tirage est reproductible", async () => {
    const stamp = {
      serviceDay: DAY,
      closedAt: CLOSED,
      retakenAt: null,
      closedBy: null,
      retakenByName: null,
      printRun: 1,
    };
    const first = await rendered(
      DOSSIER,
      stamp,
      () => "https://admin/colisage/x",
      NO_COLORS,
      NO_COLORS,
    );
    const second = await rendered(
      DOSSIER,
      stamp,
      () => "https://admin/colisage/x",
      NO_COLORS,
      NO_COLORS,
    );
    expect(first.equals(second)).toBe(true);
  });

  it("tourne la page d'un récapitulatif trop long plutôt que d'écrire sur le pied", async () => {
    const many = Array.from({ length: 80 }, (_, index) => ({
      sku: `SKU-${String(index).padStart(3, "0")}`,
      productName: `Produit ${String(index)}`,
      quantity: 1,
      saleUnit: "piece" as const,
    }));
    const dossier = dayDossierOf([{ ...order("ORD-0001", 1), lines: many }], new Map());
    const pages = pdfPages(
      await rendered(
        dossier,
        {
          serviceDay: DAY,
          closedAt: CLOSED,
          retakenAt: null,
          closedBy: null,
          retakenByName: null,
          printRun: 1,
        },
        () => "",
        NO_COLORS,
        NO_COLORS,
      ),
    );
    expect(pages.length).toBeGreaterThan(2);
    expect(pages[1]).toContain("total à produire (1/");
    // La page de suite entre dans le compte : le pied de la dernière dit N/N.
    const total = String(pages.length);
    expect(pages[2]).toContain(`3/${total}`);
    expect(pages[pages.length - 1]).toContain(`${total}/${total}`);
  });

  it("dit le jour où la marchandise est attendue, en toutes lettres", async () => {
    const pages = pdfPages(await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages[0]).toContain("Dossier de production du jeudi 8 octobre 2026");
    expect(pages[2]).toContain("LOT POUR LE JEU. 8 OCT. · BON 1/2");
  });

  it("dit qui a arrêté le plan, et qui l'a complété", async () => {
    const byMarie = pdfPages(
      await rendered(
        DOSSIER,
        {
          ...STAMP,
          closedBy: { kind: "staff", staffUserId: "s-1", name: "Marie Dupont" },
          retakenAt: RETAKEN,
          retakenByName: "Paul Martin",
          printRun: 1,
        },
        () => "",
        NO_COLORS,
        NO_COLORS,
      ),
    );
    expect(byMarie[0]).toContain("Arrêté par Marie Dupont le mercredi 7 octobre 2026");
    expect(byMarie[0]).toContain("complété par Paul Martin le mercredi 7 octobre 2026");
    const automatic = pdfPages(
      await rendered(
        DOSSIER,
        { ...STAMP, closedBy: { kind: "automatic" } },
        () => "",
        NO_COLORS,
        NO_COLORS,
      ),
    );
    expect(automatic[0]).toContain("Arrêté automatiquement le mercredi 7 octobre 2026");
  });

  it("sépare retrait et livraison dans le compte du lot", async () => {
    const mixed = dayDossierOf(
      [order("ORD-0001", 4), { ...order("ORD-0002", 6), fulfillmentMethod: "pickup" }],
      new Map(),
    );
    const pages = pdfPages(await rendered(mixed, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages[0]).toContain("2 commandes (1 en retrait, 1 en livraison) · 10 pièces");
  });

  it("numérote chaque page « x/N » dans le pied", async () => {
    const pages = pdfPages(await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages).toHaveLength(4);
    expect(pages[0]).toContain("1/4");
    expect(pages[1]).toContain("2/4");
    expect(pages[2]).toContain("3/4");
  });
});

describe("dayDossierPdfKey — la version de mise en page", () => {
  it("n'est plus la clé d'avant E1b : un dossier archivé à l'ancien papier n'est jamais resservi", () => {
    expect(dayDossierPdfKey(DAY, CLOSED, null)).not.toBe(`${DAY}/dossier-du-jour.pdf`);
    expect(dayDossierPdfKey(DAY, CLOSED, RETAKEN)).toContain("-v19-arret-");
  });
});

describe("dayDossierPdfKey", () => {
  it("une clé pour la clôture, une autre par retirage : le complément n'écrase pas l'original", () => {
    const original = dayDossierPdfKey(DAY, CLOSED, null);
    const completed = dayDossierPdfKey(DAY, CLOSED, RETAKEN);
    expect(original).toBe(`${DAY}/dossier-du-jour-v19-arret-2026-10-07T18-00-00-000Z.pdf`);
    expect(completed).not.toBe(original);
    expect(completed.startsWith(`${DAY}/`)).toBe(true);
  });

  it("un nouvel arrêt après réouverture a sa propre clé : l'ancien dossier reste rangé", () => {
    expect(dayDossierPdfKey(DAY, RETAKEN, null)).not.toBe(dayDossierPdfKey(DAY, CLOSED, null));
  });

  it("compte le réassort sur la fiche de poste, total d'abord, et imprime son bon après les bons de commande", async () => {
    const dossier = dayDossierOf([order("ORD-0001", 6)], new Map(), [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [{ sku: "VIE-001", productName: "Croissant", quantity: 18, saleUnit: "piece" }],
      },
    ]);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages).toHaveLength(4);
    expect(pages[0]).toContain(
      "1 commande (1 en livraison) · 1 réassort · 24 pièces dont 18 de réassort",
    );
    // Le total du rayon, puis sa part de réassort.
    expect(pages[1]).toMatch(/24 pièces\s+dont 18 réassort/);
    expect(pages[0]).not.toContain("RÉASSORT VILLAGE");
    expect(pages[2]).toContain("BON 1/1");
    expect(pages[3]).toContain("RÉASSORT 1/1");
    expect(pages[3]).toContain("Réassort Village");
    expect(pages[3]).toContain("Croissant");
    expect(pages[3]).toContain("18 pièces");
    expect(pages[3]).not.toContain("€");
  });

  it("le bon d'un réassort au poids dit « 1,25 kg », et son total ne compte la ligne que pour une (L2b-2)", async () => {
    const dossier = dayDossierOf([], new Map(), [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-002", productName: "Pain au chocolat", quantity: 18, saleUnit: "piece" },
          { sku: "TRA-SAU", productName: "Saumon gravlax", quantity: 1250, saleUnit: "weight" },
        ],
      },
    ]);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    const sheet = pages[pages.length - 1] ?? "";
    expect(sheet).toContain("RÉASSORT 1/1");
    expect(sheet).toContain("1,25 kg");
    expect(sheet).toContain("19 pièces");
    expect(sheet).not.toContain("1268");
    expect(sheet).not.toContain("1250");
  });

  /**
   * Régression : la fiche de poste et la couverture disaient « dont 1268 de
   * réassort » pour 18 pièces et 1,25 kg — des grammes ajoutés à des pièces
   * (bâti des restes du circuit du jour J, 2026-11-02).
   */
  it("la part de réassort compte la ligne au poids pour une, et la ligne dit « dont 1,25 kg réassort »", async () => {
    const dossier = dayDossierOf([], new Map(), [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-002", productName: "Pain au chocolat", quantity: 18, saleUnit: "piece" },
          { sku: "TRA-SAU", productName: "Saumon gravlax", quantity: 1250, saleUnit: "weight" },
        ],
      },
    ]);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    const all = pages.join("\n");
    expect(pages[0]).toContain("19 pièces dont 19 de réassort");
    expect(pages[1]).toMatch(/19 pièces\s+dont 19 réassort/);
    expect(pages[1]).toContain("dont 1,25 kg réassort");
    expect(all).not.toContain("1268");
  });

  it("une journée à réassorts seuls : le récapitulatif, puis le bon de réassort", async () => {
    const dossier = dayDossierOf([], new Map(), [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: null,
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-002", productName: "Pain au chocolat", quantity: 18, saleUnit: "piece" },
        ],
      },
    ]);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages).toHaveLength(3);
    expect(pages[0]).toContain("1 réassort · 18 pièces dont 18 de réassort");
    expect(pages[2]).toContain("Réassort Village");
  });

  it("le bon d'un réassort nommé (R1g) se titre « <nom> — <point> »", async () => {
    const dossier = dayDossierOf([], new Map(), [
      {
        resupplyId: "r-1",
        siteId: "site-v",
        siteLabel: "Village",
        name: "Vitrine du matin",
        servedByTransfer: true,
        arrivalBy: null,
        lines: [
          { sku: "VIE-002", productName: "Pain au chocolat", quantity: 18, saleUnit: "piece" },
        ],
      },
    ]);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    // Le tiret long n'est pas relu par `pdf-text` : le nom, puis le point.
    expect(pages[2]).toMatch(/Vitrine du matin .{0,2}Village/);
    expect(pages[2]).not.toContain("Réassort Village");
  });
});

describe("renderDayDossierPdf — la pastille par commande (§0 bis, 2026-10-22)", () => {
  it("pose une pastille sur le bon d'une commande colorée : le papier change, pas son texte", async () => {
    const plain = await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS);
    const colored = await rendered(
      DOSSIER,
      STAMP,
      () => "",
      new Map([["id-ORD-0001", "#e4572e"]]),
      NO_COLORS,
    );
    expect(colored.equals(plain)).toBe(false);
    expect(pdfPages(colored)).toEqual(pdfPages(plain));
  });

  it("dit l'acheminement en mots derrière la pastille : « Retrait <site> · pro » (Hugo, 2026-10-25)", async () => {
    const dossier = dayDossierOf(
      [
        {
          ...order("ORD-0001", 4),
          fulfillmentMethod: "pickup",
          destination: "Village",
          clientele: "pro",
        },
        { ...order("ORD-0002", 2), clientele: "public" },
      ],
      new Map(),
    );
    const pages = pdfPages(
      await rendered(dossier, STAMP, () => "", new Map([["id-ORD-0001", "#e4572e"]]), NO_COLORS),
    );
    expect(pages[2]).toContain("Retrait Village · pro");
    expect(pages[3]).toContain("Livraison · particulier");
  });

  it("une couleur d'une commande hors du dossier ne pose rien", async () => {
    const plain = await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS);
    const stranger = await rendered(
      DOSSIER,
      STAMP,
      () => "",
      new Map([["id-ailleurs", "#e4572e"]]),
      NO_COLORS,
    );
    expect(stranger.equals(plain)).toBe(true);
  });
});

describe("renderDayDossierPdf — la pastille du bon de réassort (Hugo, 2026-10-22)", () => {
  const withResupply = dayDossierOf([], new Map(), [
    {
      resupplyId: "r-1",
      siteId: "site-v",
      siteLabel: "Village",
      name: null,
      servedByTransfer: true,
      arrivalBy: null,
      lines: [{ sku: "VIE-002", productName: "Pain au chocolat", quantity: 18, saleUnit: "piece" }],
    },
  ]);

  it("pose la teinte du site devant le titre : le papier change, pas un mot", async () => {
    const plain = await rendered(withResupply, STAMP, () => "", NO_COLORS, NO_COLORS);
    const tinted = await rendered(
      withResupply,
      STAMP,
      () => "",
      NO_COLORS,
      new Map([["site-v", "#26a69a"]]),
    );
    expect(tinted.equals(plain)).toBe(false);
    expect(pdfPages(tinted)).toEqual(pdfPages(plain));
  });

  it("un site sans teinte ne pose rien", async () => {
    const plain = await rendered(withResupply, STAMP, () => "", NO_COLORS, NO_COLORS);
    const stranger = await rendered(
      withResupply,
      STAMP,
      () => "",
      NO_COLORS,
      new Map([["site-ailleurs", "#26a69a"]]),
    );
    expect(stranger.equals(plain)).toBe(true);
  });
});

describe("renderDayDossierPdf — la mise en page du 2026-10-25 (Hugo)", () => {
  const VIENNOISERIES = { id: "fam-vien", name: "Viennoiseries", position: 0 };
  const PAINS = { id: "fam-pain", name: "Pains", position: 1 };
  const SHELVES = new Map([
    ["VIE-001", VIENNOISERIES],
    ["PAI-001", PAINS],
  ]);
  const two = dayDossierOf(
    [
      {
        ...order("ORD-0001", 6),
        fulfillmentMethod: "pickup",
        destination: "Village",
        clientele: "pro",
        lines: [
          { sku: "VIE-001", productName: "Croissant", quantity: 6, saleUnit: "piece" },
          { sku: "PAI-001", productName: "Baguette", quantity: 10, saleUnit: "piece" },
        ],
      },
      { ...order("ORD-0002", 4), clientele: "public" },
    ],
    SHELVES,
  );

  it("ouvre sur une couverture qui récapitule le lot, les acheminements et les rayons", async () => {
    const [cover] = pdfPages(await rendered(two, STAMP, () => "", NO_COLORS, NO_COLORS));
    for (const text of [
      "Dossier de production du jeudi 8 octobre 2026",
      "2 commandes (1 en retrait, 1 en livraison) · 20 pièces",
      "COMMANDES PAR ACHEMINEMENT",
      "Retrait Village · pro",
      "Livraison · particulier",
      "16 pièces",
      "Viennoiseries",
      "10 pièces",
      "Pains",
    ]) {
      expect(cover).toContain(text);
    }
  });

  it("démarre chaque rayon sur une page, titrée « <rayon> — total à produire »", async () => {
    const pages = pdfPages(await rendered(two, STAMP, () => "", NO_COLORS, NO_COLORS));
    // Le tiret long n'est pas relu par `pdf-text` : le rayon, puis le titre.
    expect(pages[1]).toMatch(/Viennoiseries .{0,2}total à produire/);
    expect(pages[1]).not.toContain("Baguette");
    expect(pages[2]).toMatch(/Pains .{0,2}total à produire/);
    expect(pages[2]).toContain("Baguette");
  });

  it("pose l'en-tête sur chaque page, et ne nomme plus « La Folie Coffee — Fournil »", async () => {
    const pages = pdfPages(await rendered(two, STAMP, () => "", NO_COLORS, NO_COLORS));
    expect(pages.every((page) => page.includes("pour le jeu. 8 oct. · v1"))).toBe(true);
    expect(pages.join("")).not.toContain("La Folie Coffee");
  });

  it("une commande qui déborde porte « (1/2) », « (2/2) » dans son titre", async () => {
    const many = Array.from({ length: 30 }, (_, index) => ({
      sku: "VIE-001",
      productName: `Produit ${String(index)}`,
      quantity: 1,
      saleUnit: "piece" as const,
    }));
    const dossier = dayDossierOf([{ ...order("ORD-0001", 1), lines: many }], SHELVES);
    const pages = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS));
    const sheets = pages.filter((page) => page.includes("Fiche de commande"));
    expect(sheets).toHaveLength(2);
    expect(sheets[0]).toMatch(/ORD-0001 .{0,2}Fiche de commande \(1\/2\)/);
    expect(sheets[1]).toMatch(/ORD-0001 .{0,2}Fiche de commande \(2\/2\)/);
  });

  it("imprime le BL de transport en deux exemplaires derrière le bon de sa commande, sans l'en-tête du dossier", async () => {
    const bl = (number: string) => (doc: Parameters<DeliveryNoteDrawing>[0]) => {
      doc.font("Helvetica").fontSize(12).text(`BON DE LIVRAISON ${number}`, 40, 60);
    };
    const pages = pdfPages(
      await rendered(
        two,
        STAMP,
        () => "",
        NO_COLORS,
        NO_COLORS,
        new Map([["id-ORD-0001", bl("BL-0001-1")]]),
      ),
    );
    // couverture, deux rayons, bon 1, son BL deux fois, bon 2
    expect(pages).toHaveLength(7);
    expect(pages[3]).toContain("BON 1/2");
    for (const copy of [pages[4], pages[5]]) {
      expect(copy).toContain("BON DE LIVRAISON BL-0001-1");
      expect(copy).not.toContain("Fiche de commande");
    }
    expect(pages[4]).toContain("5/7");
    expect(pages[5]).toContain("6/7");
    expect(pages[6]).toContain("BON 2/2");
  });

  it("pose le calendrier d'un rayon juste après sa page de total, tourné sur une feuille portrait", async () => {
    const calendar = dossierCalendarOf(
      DOSSIER.recap,
      new Map([
        [
          DOSSIER.recap[0]?.lines[0]?.sku ?? "",
          [{ kind: "deadline" as const, before: "05:00", quantity: 4, cumulative: 4 }],
        ],
      ]),
    );
    const pdf = await renderDayDossierPdf(
      DOSSIER,
      STAMP,
      {
        logo: PAPER_LOGO,
        colisageUrlOf: () => "",
        colors: NO_COLORS,
        resupplyColors: NO_COLORS,
        deliveryNotes: new Map(),
      },
      calendar,
    );
    const pages = pdfPages(pdf);

    expect(pages).toHaveLength(5);
    expect(pages[1]).toContain("2 cdes");
    expect(pages[2]).toContain("par tranche horaire");
    expect(pages[2]).toContain("avant 05:00");
    expect(pages[2]).toContain("Sans heure");
    expect(pages[2]).toContain("TOTAL PIÈCES");
    // Toutes les feuilles restent des A4 portrait : le calendrier est TOURNÉ
    // dedans (Hugo, 2026-11-02 — une page paysage fait poser la question du
    // sens à l'impression, et un pilote qui la tranche mal recadre).
    const boxes = [
      ...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/gu),
    ].map((match) => Number(match[1]) > Number(match[2]));
    expect(boxes).toEqual([false, false, false, false, false]);
  });
});

describe("renderDayDossierPdf — les options au récapitulatif et par heure", () => {
  it("additionne « dont N tranché » sur les commandes, au total du rayon et dans la case de l'heure", async () => {
    const sliced = (quantity: number) => ({
      groupName: "Tranchage",
      choiceLabel: "tranché",
      quantity,
    });
    const withOptions = (reference: string, quantity: number, cut: number) => {
      const base = order(reference, quantity);
      return { ...base, lines: base.lines.map((line) => ({ ...line, options: [sliced(cut)] })) };
    };
    const dossier = dayDossierOf(
      [withOptions("ORD-0001", 6, 2), withOptions("ORD-0002", 4, 3)],
      new Map(),
    );
    const calendar = dossierCalendarOf(
      dossier.recap,
      new Map([
        [
          "VIE-001",
          [
            {
              kind: "deadline" as const,
              before: "05:00",
              quantity: 6,
              cumulative: 6,
              options: [sliced(2)],
            },
          ],
        ],
      ]),
    );
    const pages = pdfPages(
      await renderDayDossierPdf(
        dossier,
        STAMP,
        {
          logo: PAPER_LOGO,
          colisageUrlOf: () => "",
          colors: NO_COLORS,
          resupplyColors: NO_COLORS,
          deliveryNotes: new Map(),
        },
        calendar,
      ),
    );

    expect(pages[1]).toContain("10 pièces");
    expect(pages[1]).toContain("dont 5 tranché");
    for (const mention of ["dont 2 tranché", "dont 3 tranché", "dont 5 tranché"]) {
      expect(pages[2]).toContain(mention);
    }
  });
});

describe("renderDayDossierPdf — un produit sur plusieurs postes", () => {
  it("écrit « étape » ou « finit » sous chaque poste, comme l'écran", async () => {
    const dossier = dayDossierFrom([order("ORD-0001", 6)], {
      mode: "workstation",
      placement: {
        workstations: [
          { id: "ws_bakery", name: "Boulangerie" },
          { id: "ws_oven", name: "Four" },
        ],
        articles: new Map([
          [
            "VIE-001",
            { productSku: "VIE", family: { id: "fam-vie", name: "Viennoiseries", position: 0 } },
          ],
        ]),
        byProduct: new Map([
          [
            "VIE",
            [
              { workstationId: "ws_oven", finishes: true, position: null },
              { workstationId: "ws_bakery", finishes: false, position: null },
            ],
          ],
        ]),
      },
    });

    const text = pdfPages(await rendered(dossier, STAMP, () => "", NO_COLORS, NO_COLORS)).join(
      "\n",
    );

    expect(text).toContain("Croissant · étape");
    expect(text).toContain("Croissant · finit");
  });

  it("un produit sur un seul poste ne dit rien : son poste le finit", () => {
    expect(recapNameOf("Croissant", undefined)).toBe("Croissant");
    expect(recapNameOf("Croissant", "step")).toBe("Croissant · étape");
  });
});

describe("renderDayDossierPdf — le tampon d'une impression provisoire", () => {
  // Régression : une impression provisoire a été prise pour le dossier arrêté
  // et on y a cherché des BL, qui ne naissent qu'à l'arrêt (2026-11-28).
  it("tamponne « PROVISOIRE » et l'heure du tirage sur chaque page", async () => {
    const printedAt = new Date("2026-01-15T10:15:00.000Z");
    const pdf = await rendered(
      DOSSIER,
      { ...STAMP, provisional: { run: 2, printedAt } },
      () => "",
      NO_COLORS,
      NO_COLORS,
    );

    const pages = pdfPages(pdf);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page).toContain("PROVISOIRE");
      expect(page).toContain(`${DAY.slice(8, 10)}/${DAY.slice(5, 7)} · tiré à 11:15 · #2`);
    }
  });

  it("ne tamponne pas le dossier arrêté", async () => {
    const pdf = await rendered(DOSSIER, STAMP, () => "", NO_COLORS, NO_COLORS);

    for (const page of pdfPages(pdf)) {
      expect(page).not.toContain("PROVISOIRE");
    }
  });
});

describe("renderDayDossierPdf — des parties retirées", () => {
  const PRINT = {
    logo: PAPER_LOGO,
    colisageUrlOf: () => "",
    colors: NO_COLORS,
    resupplyColors: NO_COLORS,
    deliveryNotes: new Map<string, DeliveryNoteDrawing>(),
  };
  const only = (part: DossierPart) => ({
    selection: { ...WHOLE_DOSSIER, parts: new Set([part]) },
    notice: null,
  });

  it("des calendriers en tête ne laissent pas de page blanche devant eux", async () => {
    const calendar = dossierCalendarOf(DOSSIER.recap, new Map());
    const pages = pdfPages(
      await renderDayDossierPdf(DOSSIER, STAMP, PRINT, calendar, only("calendar")),
    );
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("par tranche horaire");
    expect(pages[0]).toContain("1/1");
  });

  it("sans rien à dire ce jour-là, il reste la couverture", async () => {
    const pages = pdfPages(await renderDayDossierPdf(DOSSIER, STAMP, PRINT, [], only("crates")));
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain("Dossier de production");
  });
});
