import { pdfPages } from "../../../../platform/pdf/__tests__/pdf-text.js";
import { PlannedTiming } from "../../value-objects/planned-timing.js";
import {
  kmPaperLabel,
  orderWithNoteLabel,
  plannedPaperLabel,
  type RoundPaper,
  type RoundPaperSheetStop,
  windowPaperLabel,
} from "../round-paper.js";
import { renderRoundPaperPdf, roundPaperFileName } from "../round-paper-pdf.js";

/**
 * **La feuille de tournée en PDF** : ce que le papier dit, page par page.
 *
 * Le jour et l'instant ne sont que recopiés dans l'en-tête, le pied et les
 * métadonnées — rien ne les compare à l'horloge (exception étroite du §5).
 */
const DAY = "2026-10-07";
const PRINTED = new Date("2026-10-07T04:15:00.000Z");

function stop(
  reference: string,
  overrides: Partial<RoundPaperSheetStop> = {},
): RoundPaperSheetStop {
  return {
    kind: "sheet",
    reference,
    deliveryNoteNumber: null,
    customerLabel: `Hôtel ${reference}`,
    addressLines: ["3 rue du Four", "73150 Val d'Isère"],
    window: { start: "07:00", end: "08:30", source: "override" },
    contact: { prenom: "Léa", nom: "Martin", telephone: "06 00 00 00 00" },
    signatureRequired: false,
    binCodes: [],
    steps: [],
    orderNote: "",
    addressNote: null,
    cancelled: false,
    color: null,
    ...overrides,
  };
}

function paper(overrides: Partial<RoundPaper> = {}): RoundPaper {
  return {
    vehicleName: "Kangoo blanc",
    passage: 1,
    serviceDay: DAY,
    driverName: "Paul Durand",
    planned: null,
    stops: [stop("ORD-0001"), stop("ORD-0002")],
    printedAt: PRINTED,
    ...overrides,
  };
}

// Le 7 octobre est à l'heure d'été : UTC+2. Recopiés, jamais comparés à l'horloge.
const PLANNED = PlannedTiming.of({
  departureAt: new Date("2026-10-07T04:30:00.000Z"),
  returnAt: new Date("2026-10-07T07:45:00.000Z"),
  meters: 41_600,
});

describe("l'horaire prévu sur le papier", () => {
  it("dit départ et retour à l'heure de Paris, et les kilomètres à l'entier", () => {
    expect(plannedPaperLabel(PLANNED)).toBe("Départ 6 h 30 · retour 9 h 45 · 42 km");
  });

  it("ne dit rien sans horaire prévu", () => {
    expect(plannedPaperLabel(null)).toBeNull();
  });

  it("arrondit comme le back-office : « < 1 km » sous le kilomètre", () => {
    expect(kmPaperLabel(999)).toBe("< 1 km");
    expect(kmPaperLabel(1_000)).toBe("1 km");
    expect(kmPaperLabel(41_499)).toBe("41 km");
  });

  it("l'imprime dans l'en-tête quand la tournée en a un", async () => {
    const [first = ""] = pdfPages(await renderRoundPaperPdf(paper({ planned: PLANNED })));
    expect(first).toContain("Départ 6 h 30 · retour 9 h 45 · 42 km");
  });

  it("n'imprime aucune ligne d'horaire sans horaire prévu", async () => {
    const [first = ""] = pdfPages(await renderRoundPaperPdf(paper()));
    expect(first).not.toContain("Départ");
    expect(first).not.toContain(" km");
  });
});

describe("renderRoundPaperPdf — la feuille de tournée", () => {
  it("imprime l'en-tête : tournée, jour long, nombre d'arrêts, livreur", async () => {
    const [first = ""] = pdfPages(await renderRoundPaperPdf(paper({ passage: 2 })));
    expect(first).toContain("FEUILLE DE TOURNÉE");
    expect(first).toContain("Kangoo blanc · passage 2");
    expect(first).toContain("mercredi 7 octobre 2026");
    expect(first).toContain("2 arrêts");
    expect(first).toContain("Livreur : Paul Durand");
  });

  it("dit qu'aucun livreur n'est affecté plutôt que de taire la ligne", async () => {
    const [first = ""] = pdfPages(await renderRoundPaperPdf(paper({ driverName: null })));
    expect(first).toContain("Aucun livreur affecté");
  });

  it("récapitule les bacs, les signatures et les annulées — sans compter les bacs d'une annulée", async () => {
    const [first = ""] = pdfPages(
      await renderRoundPaperPdf(
        paper({
          stops: [
            stop("A", { binCodes: ["K1", "K2"], signatureRequired: true }),
            stop("B", { binCodes: ["K3"] }),
            stop("C", { binCodes: ["K4"], signatureRequired: true, cancelled: true }),
          ],
        }),
      ),
    );
    expect(first).toContain("3 bacs à charger");
    expect(first).toContain("1 signature exigée");
    expect(first).toContain("1 annulée");
  });

  it("numérote les arrêts dans l'ordre reçu, le rang en pastille", async () => {
    const text = pdfPages(
      await renderRoundPaperPdf(paper({ stops: [stop("B-2"), stop("A-1"), stop("C-3")] })),
    ).join("\n");
    const order = ["\n1\n", "Hôtel B-2", "\n2\n", "Hôtel A-1", "\n3\n", "Hôtel C-3"].map((part) =>
      text.indexOf(part),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("imprime adresse, fenêtre, contact, signature, bacs, notes et étapes", async () => {
    const full = stop("ORD-0001", {
      signatureRequired: true,
      binCodes: ["K7Q2", "M3X9"],
      orderNote: "Sonner deux fois",
      addressNote: "Quai de la cour",
      steps: [{ title: "Entrer par la cour", body: "Code 1234" }],
    });
    const [first = ""] = pdfPages(await renderRoundPaperPdf(paper({ stops: [full] })));
    for (const expected of [
      "Hôtel ORD-0001",
      "Commande ORD-0001",
      "3 rue du Four",
      "73150 Val d'Isère",
      // Le tiret demi-cadratin est l'octet WinAnsi 0x96, que le lecteur latin1
      // du test ne rend pas : les deux bornes suffisent ici, le libellé a son test.
      "7 h 00",
      "8 h 30",
      "Léa Martin · ",
      "06 00 00 00 00",
      "SIGNATURE EXIGÉE",
      "K7Q2",
      "M3X9",
      "NOTE DE COMMANDE",
      "Sonner deux fois",
      "NOTE DE L'ADRESSE",
      "Quai de la cour",
      "Livré",
      "1. Entrer par la cour",
      "Code 1234",
    ]) {
      expect(first).toContain(expected);
    }
  });

  it("imprime le BL de l'envoi à côté de la commande (Hugo, 2026-10-26)", async () => {
    const stops = [stop("ORD-1042", { deliveryNoteNumber: "BL-1042-2" }), stop("ORD-1043")];
    const text = pdfPages(await renderRoundPaperPdf(paper({ stops }))).join("\n");
    expect(text).toContain("Commande ORD-1042 · BL-1042-2");
    // Sans BL (commande hors plan), la commande seule : aucun numéro deviné.
    expect(text).toContain("Commande ORD-1043");
    expect(text).not.toContain("BL-1043");
  });

  it("n'invente rien pour un arrêt absent de la feuille de route", async () => {
    const text = pdfPages(
      await renderRoundPaperPdf(paper({ stops: [{ kind: "absent", orderId: "ord_9" }] })),
    ).join("\n");
    expect(text).toContain("Commande ord_9");
    expect(text).toContain("Absente de la feuille de route du jour");
    expect(text).not.toContain("Léa");
    expect(text).not.toContain("Livré");
  });

  it("dit l'absence de contact, d'adresse et de bac plutôt que de taire la ligne", async () => {
    const [first = ""] = pdfPages(
      await renderRoundPaperPdf(
        paper({ stops: [stop("N-1", { contact: null, addressLines: [], binCodes: [] })] }),
      ),
    );
    expect(first).toContain("Aucun contact sur la commande");
    expect(first).toContain("Aucune adresse sur la commande");
    expect(first).toContain("Aucun bac déclaré");
  });

  it("signale une commande annulée", async () => {
    const [first = ""] = pdfPages(
      await renderRoundPaperPdf(paper({ stops: [stop("X-1", { cancelled: true })] })),
    );
    expect(first).toContain("ANNULÉE — NE PAS LIVRER".replace("—", "\u0097"));
    // Une annulée ne se coche pas : pas de case « Livré ».
    expect(first).not.toContain("Livré");
  });

  it("ne coupe pas un arrêt entre deux pages : il part entier sur la suivante", async () => {
    const step = { title: "Étape", body: "Une consigne assez longue pour prendre de la place." };
    const tall = (reference: string): RoundPaperSheetStop =>
      stop(reference, { steps: Array.from({ length: 6 }, () => step) });
    const many = Array.from({ length: 12 }, (_, index) => tall(`R-${String(index)}`));
    const pages = pdfPages(await renderRoundPaperPdf(paper({ stops: many })));
    expect(pages.length).toBeGreaterThan(1);
    for (const reference of many.map((entry) => entry.reference)) {
      const holding = pages.filter((page) => page.includes(`Hôtel ${reference}\n`));
      expect(holding).toHaveLength(1);
      // Le dernier élément du bloc est sur la même page que son nom.
      const page = holding[0] ?? "";
      const after = page.slice(page.indexOf(`Commande ${reference}`));
      expect(after.split("6. Étape").length).toBeGreaterThan(1);
    }
    expect(pages.some((page) => page.includes("(suite)"))).toBe(false);
  });

  it("coupe proprement, sous « (suite) », un arrêt plus haut qu'une page", async () => {
    const step = { title: "Étape", body: "Une consigne assez longue pour prendre de la place." };
    const giant = stop("G-1", { steps: Array.from({ length: 40 }, () => step) });
    const pages = pdfPages(await renderRoundPaperPdf(paper({ stops: [giant] })));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[1]).toContain("1 · Hôtel G-1 (suite)");
    expect(pages.join("\n")).toContain("40. Étape");
  });

  it("pose « Tiré le … à HH:MM » à l'heure de Paris et « x/N » sur chaque page", async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      stop(`ORD-${String(index).padStart(4, "0")}`, {
        steps: [{ title: "Étape", body: "Une consigne assez longue pour prendre de la place." }],
      }),
    );
    const pages = pdfPages(await renderRoundPaperPdf(paper({ stops: many })));
    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((page, index) => {
      expect(page).toContain(
        `Tiré le mercredi 7 octobre 2026 à 06:15 · ${String(index + 1)}/${String(pages.length)}`,
      );
    });
    expect(pages.join("\n")).toContain("Hôtel ORD-0029");
  });

  it("pose une case « Déposé à » par arrêt vivant, aucune sur une annulée ni un absent (Hugo, 2026-10-26)", async () => {
    const stops = [
      stop("D-1"),
      stop("D-2"),
      stop("D-3", { cancelled: true }),
      { kind: "absent" as const, orderId: "ord_9" },
    ];
    const text = pdfPages(await renderRoundPaperPdf(paper({ stops }))).join("\n");
    expect(text.split("Déposé à").length - 1).toBe(2);
  });

  it("tient la pagination avec beaucoup d'arrêts : chaque case sur la page de son arrêt", async () => {
    const many = Array.from({ length: 40 }, (_, index) => stop(`P-${String(index)}`));
    const pages = pdfPages(await renderRoundPaperPdf(paper({ stops: many })));
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.join("\n").split("Déposé à").length - 1).toBe(40);
    for (const page of pages) {
      // Autant de cases que d'arrêts commencés sur la page : aucune ne glisse à la suivante.
      expect(page.split("Déposé à").length).toBe(page.split("Commande P-").length);
    }
    expect(pages.some((page) => page.includes("(suite)"))).toBe(false);
  });

  it("rend les mêmes octets pour le même papier", async () => {
    const [a, b] = await Promise.all([renderRoundPaperPdf(paper()), renderRoundPaperPdf(paper())]);
    expect(a.equals(b)).toBe(true);
  });

  it("n'imprime aucun montant : ni euro, ni prix", async () => {
    const text = pdfPages(await renderRoundPaperPdf(paper())).join("\n");
    expect(text).not.toMatch(/€|prix|total/iu);
  });
});

describe("libellés du papier", () => {
  it("dit la commande et son BL, ou la commande seule sans BL", () => {
    expect(orderWithNoteLabel("ORD-1042", "BL-1042-1")).toBe("ORD-1042 · BL-1042-1");
    expect(orderWithNoteLabel("ORD-1042", null)).toBe("ORD-1042");
  });

  it("écrit une échéance sans début « avant », sans préciser un horaire par défaut", () => {
    expect(windowPaperLabel({ start: null, end: "10:00", source: "default" })).toBe(
      "avant 10 h 00",
    );
    expect(windowPaperLabel({ start: "07:00", end: "07:00", source: "default" })).toBe(
      "à 7 h 00 précises",
    );
    expect(windowPaperLabel(null)).toBe("Sans créneau");
  });

  it("nomme le fichier par jour, véhicule et passage", () => {
    expect(roundPaperFileName(paper({ passage: 2 }))).toBe(
      "tournee-2026-10-07-Kangoo blanc-passage-2.pdf",
    );
  });
});
