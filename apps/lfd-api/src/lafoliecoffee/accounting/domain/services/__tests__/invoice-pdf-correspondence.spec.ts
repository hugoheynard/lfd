import type { Buffer } from "node:buffer";

import {
  breakdownOf,
  issueInput,
  issuedInvoice,
  line,
  LINES,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type { InvoiceOrderReference } from "../../../../../invoicing/channels/body/index.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import { renderInvoicePdf } from "../../../../../invoicing/channels/documents/index.js";
import { euros } from "../../../../../invoicing/channels/documents/index.js";
import { referenceSamples } from "./facturx-reference-samples.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  drawnUnicodeText,
  pdfObjects,
} from "../../../../../invoicing/channels/__tests__/pdf-objects.js";

/**
 * **La page de correspondance des bons** (plan
 * `reference-de-commande-du-client.md`, § 5) : sa page, avant l'annexe bancaire,
 * seulement quand un bon porte une référence du client ; regroupée par
 * référence, sous-totaux et total HT de la facture ; débordante sans rien
 * perdre ; déterministe. Les jours ne sont comparés à aucune horloge.
 */

function render(invoice: Invoice): Promise<Buffer> {
  return renderInvoicePdf({
    invoice,
    xml: renderFacturXml(invoice),
    fonts: TEST_FONTS,
    logo: null,
  });
}

/** Un montant tel que le texte extrait le rend : l'espace insécable s'y lit en espace. */
function printed(cents: number): string {
  return euros(cents).replace(/\u00a0/gu, " ");
}

function pagesOf(text: string): number {
  return (text.match(/page \d+ \/ \d+/gu) ?? []).length;
}

function referenced(): Invoice {
  const sample = referenceSamples().find((piece) => piece.name === "references-du-client");
  if (sample === undefined) {
    throw new Error("pièce témoin « references-du-client » introuvable");
  }
  return sample.invoice;
}

describe("la page de correspondance — absente sans référence", () => {
  it("une facture dont aucun bon ne porte de référence n'a que la page des commandes et l'annexe bancaire", async () => {
    const text = drawnUnicodeText(await render(issuedInvoice()));

    expect(text).not.toContain("Correspondance des bons");
    expect(pagesOf(text)).toBe(3);
  });
});

describe("la page de correspondance — une facture du mois à deux références et un bon sans", () => {
  const invoice = referenced();
  const state = invoice.toState();
  let pdf: Buffer;
  let text: string;
  beforeAll(async () => {
    pdf = await render(invoice);
    text = drawnUnicodeText(pdf).replace(/\u00a0/gu, " ");
  });

  it("suit les totaux et les mentions, avant l'annexe bancaire", () => {
    expect(pagesOf(text)).toBe(4);
    expect(text).toContain(`Correspondance des bons — facture ${state.number}`);
    expect(text.indexOf("Commandes facturées")).toBeLessThan(
      text.indexOf("Correspondance des bons"),
    );
    expect(text.indexOf("Correspondance des bons")).toBeLessThan(
      text.indexOf("Annexe — Coordonnées bancaires"),
    );
  });

  it("regroupe par référence dans l'ordre de la première commande, « Sans référence » en dernier", () => {
    const positions = [
      "Votre référence PO-2026-0778",
      "ORD-1042",
      "ORD-1050",
      "Votre référence PO-2026-0791",
      "ORD-1063",
      "Sans référence",
      "ORD-1045",
      "Total HT de la facture",
    ].map((needle) => text.lastIndexOf(needle));

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(positions);
  });

  it("une ligne par bon (réception, commande, BL, HT), un sous-total par référence, le HT de la facture en pied", () => {
    const pretaxOf = (reference: string): number =>
      state.orders.find((order) => order.reference === reference)?.pretaxCents ?? Number.NaN;

    expect(text).toContain("BL-1042-1");
    expect(text).toContain("10/09/2026");
    expect(text).toContain(printed(pretaxOf("ORD-1042")));
    expect(text).toContain(printed(pretaxOf("ORD-1042") + pretaxOf("ORD-1050")));
    expect(text.split("Sous-total").length - 1).toBe(3);
    expect(text).toContain(printed(state.vat.taxableBaseCents));
  });

  it("garde le contenant PDF/A-3 : mêmes deux polices embarquées, le XML joint", () => {
    const fonts = [...pdfObjects(pdf).values()].filter((object) =>
      object.dictionary.includes("/Type /Font"),
    );

    expect(fonts.filter((font) => font.dictionary.includes("/Subtype /Type0"))).toHaveLength(2);
    expect(pdf.toString("latin1")).toContain("<pdfaid:part>3</pdfaid:part>");
    expect(pdf.toString("latin1")).toContain("/AFRelationship /Alternative");
  });

  it("est déterministe : deux rendus, les mêmes octets", async () => {
    expect((await render(invoice)).equals(pdf)).toBe(true);
  });
});

describe("la page de correspondance — elle déborde sans rien perdre", () => {
  const COUNT = 90;
  const vat = breakdownOf(LINES);
  const orders: InvoiceOrderReference[] = Array.from({ length: COUNT }, (_, index) => ({
    orderId: `o_${String(index)}`,
    reference: `ORD-${String(5_000 + index)}`,
    receivedOn: "2026-09-12",
    deliveryNoteNumbers: [`BL-${String(5_000 + index)}-1`, `BL-${String(5_000 + index)}-2`],
    externalOrderNumber: `PO-${String(index % 7)}`,
    pretaxCents: index === 0 ? vat.taxableBaseCents : 0,
  }));

  it("passe sur plusieurs pages, le titre rappelé, chaque bon et le total imprimés une fois", async () => {
    const text = drawnUnicodeText(await render(Invoice.issue(issueInput({ orders }))));

    expect(pagesOf(text)).toBeGreaterThan(2);
    expect(text).toContain("Correspondance des bons — facture FA-LFD-2026-000001 (suite)");
    expect(text.split("Total HT de la facture").length - 1).toBe(1);
    expect(text.split("Sous-total").length - 1).toBe(7);
    for (const order of orders) {
      expect(text).toContain(`${order.reference}-`.replace("ORD-", "BL-"));
    }
  });
});

describe("la page de correspondance d'un avoir — les références, sans montant (§ 5)", () => {
  it("dit l'avoir, regroupe ses bons, et n'imprime ni HT, ni sous-total, ni total", async () => {
    const corrected = referenced();
    const lines = [line("PAIN", 5.5, 400)];
    const note = Invoice.creditNote({
      id: "cn_1",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: "2026-10-03",
      corrected,
      priorCreditNotes: [],
      orders: corrected.toState().orders,
      lines,
      vat: breakdownOf(lines),
    });
    const text = drawnUnicodeText(await render(note));
    const page = text.slice(text.indexOf("Correspondance des bons"));

    expect(page).toContain(`Correspondance des bons — avoir ${note.number}`);
    expect(page).toContain("Votre référence PO-2026-0778");
    expect(page).toContain("Sans référence");
    expect(page).not.toContain("Sous-total");
    expect(page).not.toContain("Total HT de la facture");
    expect(page).not.toContain("€");
  });
});
