import type { ClientNoteLine } from "@lfd/backoffice-contracts";
import type { OrderLinePricingTrace, PriceStepView } from "@lfd/contracts";

import { pdfText } from "../../../../orders/domain/services/__tests__/pdf-text.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { renderClientNotePdf } from "../delivery-note-pdf.js";
import { clientNoteOf } from "../delivery-note-sheet.js";
import { noteLineMentionOf } from "../note-option-mention.js";
import {
  gestureMentionsOf,
  linePriceMentionsOf,
  withGestureMentions,
  withPriceMentions,
  type PricedOrderLine,
} from "../note-price-mentions.js";
import { handedOverNote, HEAD, PRO_BILLING } from "./delivery-note-sheet.fixture.js";

/** Le BL dit le geste commercial sous la ligne (`plan-geste-commercial.md`, § 5). */

const PROMOTION: PriceStepView = {
  stage: "promotion",
  ruleId: "p1",
  label: "Printemps",
  scope: null,
  resultMillicents: 81_840,
  supersedes: [],
};

function trace(overrides: Partial<OrderLinePricingTrace> = {}): OrderLinePricingTrace {
  return {
    basePriceMillicents: 93_000,
    steps: [PROMOTION],
    floored: false,
    clampedToZero: false,
    floorDecision: null,
    commitment: null,
    rejected: [],
    ...overrides,
  };
}

const HALF = {
  mode: "percent" as const,
  value: 5_000,
  chainUnitMillicents: 81_840,
  reasonCode: "damaged_goods",
};

function orderLine(
  unitPriceMillicents: number,
  pricing: OrderLinePricingTrace | null,
): PricedOrderLine {
  return { sku: "CROI", unitPriceMillicents, pricing };
}

function noteLine(unitPriceMillicents: number): ClientNoteLine {
  return {
    sku: "CROI",
    productName: "Croissant",
    quantity: 6,
    unitPriceMillicents,
    vatRate: 5.5,
    lineTotalCents: 246,
    unitPriceTtcCents: null,
    lineTotalTtcCents: null,
  };
}

describe("linePriceMentionsOf", () => {
  it("🔴 une ligne à geste : la promotion avec sa part, puis le geste, sans le motif", () => {
    const [found] = linePriceMentionsOf([orderLine(40_920, trace({ gesture: HALF }))]);

    expect(found?.mentions).toEqual(["Printemps -12 %", "Geste commercial -50 %"]);
    expect(found?.mentions.join(" ")).not.toContain("damaged");
  });

  it("un geste sans promotion se dit seul", () => {
    const offered = {
      mode: "offered" as const,
      chainUnitMillicents: 93_000,
      reasonCode: "goodwill",
    };
    const [found] = linePriceMentionsOf([orderLine(0, trace({ steps: [], gesture: offered }))]);

    expect(found?.mentions).toEqual(["Geste commercial offert"]);
  });

  it("🔴 une ligne sans geste ne reçoit rien, même promue : le BL se rend comme avant", () => {
    expect(linePriceMentionsOf([orderLine(81_840, trace()), orderLine(81_840, null)])).toEqual([]);
  });
});

describe("withPriceMentions", () => {
  const mentions = linePriceMentionsOf([orderLine(40_920, trace({ gesture: HALF }))]);

  it("🔴 pose les mentions sur la ligne de BL au même article et au même prix, et le PDF les imprime", async () => {
    const note = clientNoteOf(handedOverNote(), HEAD, PRO_BILLING);
    const croissant = note.lines.find((line) => line.sku === "VIEN-002");
    const onCroissant = linePriceMentionsOf([
      {
        sku: "VIEN-002",
        unitPriceMillicents: croissant?.unitPriceMillicents ?? 0,
        pricing: trace({ gesture: { ...HALF, chainUnitMillicents: 81_840 } }),
      },
    ]);
    const mentioned = withPriceMentions(note, onCroissant);

    expect(mentioned.lines.find((line) => line.sku === "VIEN-002")?.priceMentions).toBeDefined();
    expect(mentioned.lines.find((line) => line.sku === "PAIN-001")).not.toHaveProperty(
      "priceMentions",
    );
    const text = pdfText(await renderClientNotePdf(mentioned, { logo: ART.logo }));
    expect(text).toContain("Geste commercial -50 %");
    expect(text).not.toContain("damaged");
  });

  it("sans geste, le BL est inchangé", () => {
    const note = clientNoteOf(handedOverNote(), HEAD, PRO_BILLING);

    expect(withPriceMentions(note, [])).toBe(note);
    expect(withPriceMentions(note, mentions)).toEqual(note);
  });

  it("le papier les imprime après les options, sous le nom", () => {
    const line = { ...noteLine(40_920), priceMentions: ["Geste commercial -50 %"] };

    expect(noteLineMentionOf(line)).toBe("Geste commercial -50 %");
    expect(
      noteLineMentionOf({
        ...line,
        options: [{ groupName: "Tranchage", choiceLabel: "tranché", quantity: 6 }],
      }),
    ).toBe("Tranchage : tranché · Geste commercial -50 %");
  });
});

/** Les gestes que le bon porte lui-même (`plan-geste-sur-le-bon.md`, § 3). */
describe("gestureMentionsOf — une mention par part de la ligne", () => {
  const OFFERED = {
    mode: "offered" as const,
    chainUnitMillicents: 81_840,
    reasonCode: "late_delivery",
  };
  const segments = [
    { sku: "CROI", unitPriceMillicents: 81_840 },
    { sku: "CROI", unitPriceMillicents: 0, gesture: OFFERED },
    { sku: "CROI", unitPriceMillicents: 40_920, gesture: HALF },
  ];

  it("la promotion se lit au prix d'avant le geste, figé par la ligne ; le motif se tait", () => {
    expect(gestureMentionsOf(segments, [orderLine(81_840, trace())])).toEqual([
      [],
      ["Printemps -12 %", "Geste commercial offert"],
      ["Printemps -12 %", "Geste commercial -50 %"],
    ]);
    expect(gestureMentionsOf(segments, [orderLine(81_840, null)])[2]).toEqual([
      "Geste commercial -50 %",
    ]);
  });

  it("chaque mention va à sa part, même à prix égal", () => {
    const note = clientNoteOf(handedOverNote(), HEAD, PRO_BILLING);
    const lines = [noteLine(81_840), noteLine(0), noteLine(40_920)];

    const said = withGestureMentions({ ...note, lines }, [[], ["offert"], ["-50 %"]]);

    expect(said.lines.map((line) => line.priceMentions ?? null)).toEqual([
      null,
      ["offert"],
      ["-50 %"],
    ]);
    expect(
      withGestureMentions(
        note,
        note.lines.map(() => []),
      ),
    ).toBe(note);
  });
});
