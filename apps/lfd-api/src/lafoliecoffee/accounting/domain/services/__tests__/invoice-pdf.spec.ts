import { Buffer } from "node:buffer";
import { crc32, deflateSync } from "node:zlib";

import {
  breakdownOf,
  issueInput,
  issuedInvoice,
  line,
  SELLER_FACTS,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { Invoice } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { InvoicePaymentTerms } from "../../../../../invoicing/channels/issuer/index.js";
import { SEPA_CREDIT_TRANSFER } from "../../../../../invoicing/channels/body/index.js";
import { InvoiceNumber } from "../../../../../invoicing/channels/body/index.js";
import { facturXArithmeticViolations } from "../../../../../invoicing/channels/documents/index.js";
import { renderFacturXml } from "../../../../../invoicing/channels/documents/index.js";
import { renderInvoicePdf } from "../../../../../invoicing/channels/documents/index.js";
import {
  invoiceDocumentKey,
  printedIban,
} from "../../../../../invoicing/channels/documents/index.js";
import { facturXSamples } from "./facturx-samples.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import {
  drawnUnicodeText,
  pdfObjects,
  streamsWith,
} from "../../../../../invoicing/channels/__tests__/pdf-objects.js";

/**
 * Le PDF/A-3b Factur-X d'une pièce (plan `facture-emise.md`). veraPDF tourne hors Jest
 * (`verify:facturx-pdf`, Docker), le Schematron dans `facturx-schematron.spec.ts` : on vérifie ici ce qu'un lecteur
 * Factur-X cherche d'abord — l'en-tête, le niveau PDF/A déclaré, le XML joint
 * au bit près et sa relation, les polices embarquées — puis le texte imprimé.
 * Les dates ne sont comparées qu'entre elles, jamais à l'horloge.
 */

const FONTS = TEST_FONTS;

/** Un PNG gris réel de 8 × 8 : signature, IHDR, IDAT, IEND. */
function tinyPng(): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(8, 0);
  header.writeUInt32BE(8, 4);
  header[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.alloc(9 * 8))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function render(invoice: Invoice, logo: Buffer | null = null): Promise<Buffer> {
  return renderInvoicePdf({ invoice, xml: renderFacturXml(invoice), fonts: FONTS, logo });
}

describe("renderInvoicePdf — le contenant PDF/A-3b", () => {
  const invoice = issuedInvoice();
  let pdf: Buffer;
  let text: string;
  beforeAll(async () => {
    pdf = await render(invoice);
    text = pdf.toString("latin1");
  });

  it("est un PDF 1.7 qui se déclare PDF/A-3, niveau B, dans son XMP", () => {
    expect(pdf.subarray(0, 8).toString("latin1")).toBe("%PDF-1.7");
    expect(text).toContain("<pdfaid:part>3</pdfaid:part>");
    expect(text).toContain("<pdfaid:conformance>B</pdfaid:conformance>");
    expect(text).toContain("/OutputIntents");
    expect(text).toContain("/S /GTS_PDFA1");
  });

  it("porte l'extension XMP Factur-X EN 16931 et son schéma déclaré", () => {
    expect(text).toContain("<fx:DocumentType>INVOICE</fx:DocumentType>");
    expect(text).toContain("<fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>");
    expect(text).toContain("<fx:Version>1.0</fx:Version>");
    expect(text).toContain("<fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>");
    expect(text).toContain(
      "<pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>",
    );
  });

  it("joint factur-x.xml, octet pour octet le XML de la pièce, en relation Alternative", () => {
    const [attached] = streamsWith(pdf, "/Type /EmbeddedFile");
    const xml = renderFacturXml(invoice);

    expect(attached?.equals(Buffer.from(xml, "utf8"))).toBe(true);
    expect(facturXArithmeticViolations(attached?.toString("utf8") ?? "")).toEqual([]);
    expect(text).toContain("/AFRelationship /Alternative");
    expect(text).toContain("/F (factur-x.xml)");
    expect(text).toContain("/Subtype /text#2Fxml");
    expect(text).toMatch(/\/AF \[\d+ 0 R\]/u);
  });

  it("embarque ses deux polices, et aucune police standard", () => {
    const fonts = [...pdfObjects(pdf).values()].filter((object) =>
      object.dictionary.includes("/Type /Font"),
    );

    expect(fonts.filter((font) => font.dictionary.includes("/Subtype /Type0"))).toHaveLength(2);
    expect(text.match(/\/FontFile2 \d+ 0 R/gu)).toHaveLength(2);
    expect(text).not.toMatch(/\/BaseFont \/(Helvetica|Times|Courier|Symbol|ZapfDingbats)/u);
  });

  it("est déterministe : deux rendus de la même pièce sont les mêmes octets", async () => {
    expect((await render(invoice)).equals(pdf)).toBe(true);
  });
});

describe("renderInvoicePdf — ce que la facture imprime", () => {
  it("le vendeur, l'acheteur, le numéro, les dates, les lignes, la TVA, les totaux, les mentions", async () => {
    const invoice = issuedInvoice();
    const state = invoice.toState();
    // La police dessine l'insécable avec le glyphe de l'espace : son
    // `ToUnicode` le relit en espace simple.
    const printed = drawnUnicodeText(await render(invoice));

    for (const expected of [
      "FACTURE",
      `N° ${state.number}`,
      "Date d'émission : 30/09/2026",
      "Date d'échéance : 14/10/2026",
      state.seller.name,
      `SIREN ${state.seller.siren}`,
      "Boulangerie du Port",
      "SIREN 552100554",
      "TVA intracommunautaire FR89552100554",
      "Produit PAIN",
      "Réf. PAIN",
      "2 pièce(s)",
      `5,00 €`,
      `5,50 %`,
      `20,00 %`,
      `10,00 €`,
      `Total TTC`,
      `${String(state.vat.totalCents / 100).replace(".", ",")} €`,
      "Pénalités de retard : 14,15 % l'an.",
      "Indemnité forfaitaire pour frais de recouvrement : 40,00 €.",
      "Pas d'escompte pour paiement anticipé.",
      "livraison de biens",
      "ORD-001 · reçue le 12/09/2026",
      "ORD-002 · reçue le 13/09/2026",
      `${state.number} — ${state.seller.name}`,
      "page 1 / 3",
    ]) {
      expect(printed).toContain(expected);
    }
    expect(printed).not.toContain("�");
    expect(printed).not.toContain("Règlement");
  });

  it("les conditions de paiement, une par ligne ; un escompte « néant » dit de quoi il parle", async () => {
    const { latePenaltyRateBasisPoints, recoveryIndemnityCents } = SELLER_FACTS.paymentTerms;
    const terms = InvoicePaymentTerms.create({
      latePenaltyRateBasisPoints,
      recoveryIndemnityCents,
      earlyPaymentDiscount: "néant",
    });
    const invoice = Invoice.issue(
      issueInput({ sellerFacts: { ...SELLER_FACTS, paymentTerms: terms } }),
    );

    expect(drawnUnicodeText(await render(invoice))).toContain(
      [
        "Conditions de paiement",
        "Pénalités de retard : 14,15 % l'an.",
        "Indemnité forfaitaire pour frais de recouvrement : 40,00 €.",
        "Escompte pour paiement anticipé : néant",
        "Catégorie d'opération : livraison de biens.",
      ].join("\n"),
    );
  });

  it("chaque commande a son rang, et ses bons dessous, un par ligne", async () => {
    const orders = [
      { reference: "ORD-001", receivedOn: "2026-09-12", deliveryNoteNumbers: ["BL-1-1", "BL-1-2"] },
      { reference: "ORD-002", receivedOn: null, deliveryNoteNumbers: ["BL-2-1"] },
    ];
    const invoice = Invoice.issue(issueInput({ orders }));

    expect(drawnUnicodeText(await render(invoice))).toContain(
      [
        "Commandes facturées",
        "ORD-001 · reçue le 12/09/2026",
        "15,00 € HT",
        "BL-1-1",
        "BL-1-2",
        "ORD-002 · réception non constatée",
        "0,00 € HT",
        "BL-2-1",
        "Total des commandes",
        "15,00 € HT",
      ].join("\n"),
    );
  });

  it("les commandes ouvrent une page neuve, même quand elles tiendraient sur la première", async () => {
    const invoice = issuedInvoice();
    const [first = "", second = ""] = drawnUnicodeText(await render(invoice)).split("(suite)");

    expect(first).toContain("Conditions de paiement");
    expect(first).not.toContain("ORD-001");
    expect(second).toContain("Commandes facturées");
    expect(second).toContain("ORD-002");
  });

  it("le siège français s'imprime « France », le XML garde le code", async () => {
    const base = issueInput();
    const seller = { ...base.seller, addressLines: ["1 rue du Col", "73150 Val d'Isère", "FR"] };
    const invoice = Invoice.issue({ ...base, seller });

    expect(drawnUnicodeText(await render(invoice))).toContain("73150 Val d'Isère\nFrance\n");
    expect(renderFacturXml(invoice)).toContain("<ram:CountryID>FR</ram:CountryID>");
  });

  it("le prélèvement figé (BG-16) : la RUM et l'ICS du vendeur", async () => {
    const invoice = Invoice.issue(
      issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-PORT-1" } }),
    );
    const printed = drawnUnicodeText(await render(invoice));

    expect(printed).toContain("Mandat (RUM) : RUM-PORT-1");
    expect(printed).toContain(`Créancier (ICS) : ${invoice.toState().seller.ics}`);
  });

  it("le virement figé (V5) : le compte du vendeur figé, la référence, l'échéance — jamais de RUM", async () => {
    const invoice = Invoice.issue(issueInput({ paymentMeans: { code: SEPA_CREDIT_TRANSFER } }));
    const { seller, number } = invoice.toState();
    const printed = drawnUnicodeText(await render(invoice));

    for (const expected of [
      "Règlement par virement",
      "À régler par virement avant le 14/10/2026.",
      `Bénéficiaire : ${seller.name}.`,
      `IBAN : ${printedIban(seller.creditorIban)}`,
      `Référence à reporter sur le virement : ${number}.`,
      "Indemnité forfaitaire pour frais de recouvrement : 40,00 €.",
    ]) {
      expect(printed).toContain(expected);
    }
    if (seller.creditorBic !== null) {
      expect(printed).toContain(`BIC : ${seller.creditorBic}`);
    }
    expect(printed).not.toContain("RUM");
    expect(printed).not.toMatch(/[Pp]rélev/u);
  });

  it("le prélèvement et la facture sans moyen n'impriment aucun bloc de virement", async () => {
    const sepa = Invoice.issue(
      issueInput({ paymentMeans: { code: "59", mandateReference: "RUM-PORT-1" } }),
    );
    for (const invoice of [sepa, issuedInvoice()]) {
      // Avant l'annexe, qui donne le RIB sur toute facture.
      const [body = ""] = drawnUnicodeText(await render(invoice)).split(
        "Annexe — Coordonnées bancaires",
      );
      expect(body).not.toContain("virement");
      expect(body).not.toContain("IBAN");
    }
  });

  it("un avoir dit AVOIR et la facture qu'il corrige, sans échéance", async () => {
    const corrected = issuedInvoice();
    const lines = [line("PAIN", 5.5, 500)];
    const note = Invoice.creditNote({
      id: "inv_2",
      number: InvoiceNumber.compose("LFD", 2026, 2),
      issuedOn: "2026-10-02",
      corrected,
      priorCreditNotes: [],
      orders: [],
      lines,
      vat: breakdownOf(lines),
    });
    const printed = drawnUnicodeText(await render(note));

    expect(printed).toContain("AVOIR");
    expect(printed).toContain("Avoir sur la facture FA-LFD-2026-000001");
    expect(printed).toContain("Total TTC de l'avoir");
    expect(printed).not.toContain("Date d'échéance");
  });

  it("une longue facture passe sur plusieurs pages, l'en-tête des colonnes rappelé", async () => {
    const many = Array.from({ length: 70 }, (_, index) => line(`SKU${String(index)}`, 5.5, 100));
    const invoice = Invoice.issue(issueInput({ lines: many, vat: breakdownOf(many) }));
    const printed = drawnUnicodeText(await render(invoice));

    expect(printed).toContain("page 2 / ");
    expect(printed).toContain("(suite)");
    expect(printed.split("Désignation").length - 1).toBeGreaterThan(1);
    expect(printed).toContain("Réf. SKU69");
  });

  /** La planche des documents (2026-10-20) : une facture d'exemple ne doit pas passer pour vraie. */
  it("le filigrane demandé traverse CHAQUE page ; une vraie pièce n'en a aucun", async () => {
    const many = Array.from({ length: 70 }, (_, index) => line(`SKU${String(index)}`, 5.5, 100));
    const invoice = Invoice.issue(issueInput({ lines: many, vat: breakdownOf(many) }));
    const marked = drawnUnicodeText(
      await renderInvoicePdf({
        invoice,
        xml: renderFacturXml(invoice),
        fonts: FONTS,
        logo: null,
        watermark: "EXEMPLE",
      }),
    );
    const pages = (marked.match(/page \d+ \/ /gu) ?? []).length;
    expect(pages).toBeGreaterThan(1);
    expect(marked.split("EXEMPLE").length - 1).toBe(pages);
    expect(drawnUnicodeText(await render(invoice))).not.toContain("EXEMPLE");
  });

  it("le logo de l'entité, quand il existe, entre comme image", async () => {
    const pdf = await render(issuedInvoice(), tinyPng());

    expect(pdf.toString("latin1")).toContain("/Subtype /Image");
  });
});

describe("invoiceDocumentKey", () => {
  it("dérive la clé de l'entité et du numéro, et de rien d'autre", () => {
    expect(invoiceDocumentKey({ legalEntityId: "le_1", number: "FA-LFD-2026-000001" })).toBe(
      "invoices/le_1/FA-LFD-2026-000001.pdf",
    );
  });
});

describe("renderInvoicePdf — une ligne au poids (plan vente au poids, P7)", () => {
  it("imprime « 1,250 kg » et « 2,000 kg », trois décimales toujours, et le prix au kilo", async () => {
    const lines = [
      {
        ...line("GRAV", 5.5, 1_543),
        unitCode: "KGM" as const,
        quantityThousandths: 1_250,
        unitPriceMillicents: 1_234_567,
      },
      {
        ...line("FARINE", 5.5, 248),
        unitCode: "KGM" as const,
        quantityThousandths: 2_000,
        unitPriceMillicents: 124_000,
      },
      line("PAIN", 5.5, 1_000, 2),
    ];
    const invoice = Invoice.issue(issueInput({ lines, vat: breakdownOf(lines) }));

    const printed = drawnUnicodeText(await render(invoice));

    for (const expected of ["1,250 kg", "2,000 kg", "2 pièce(s)", "12,34567 €"]) {
      expect(printed).toContain(expected);
    }
    expect(printed).not.toContain("kilogramme");
  });
});

describe("renderInvoicePdf — une facture d'organisme public (P3, T1″)", () => {
  it("dit la condition de Chorus Pro au lieu d'une date d'échéance, en tête et au règlement", async () => {
    const invoice = facturXSamples().find(
      (sample) => sample.name === "organisme-public-engagement",
    );
    const printed = drawnUnicodeText(await render(invoice?.invoice ?? fail("témoin absent")));

    // En tête, puis au règlement — où la colonne coupe la phrase en lignes.
    const condition = "Paiement à 30 jours à compter de la réception de la facture sur Chorus Pro.";
    expect(printed.replace(/\s+/gu, " ").split(condition)).toHaveLength(3);
    expect(printed).not.toContain("Date d'échéance");
    expect(printed).not.toContain("À régler par virement avant le");
  });
});
