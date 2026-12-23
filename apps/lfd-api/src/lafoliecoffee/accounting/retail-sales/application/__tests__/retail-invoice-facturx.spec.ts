import {
  renderFacturXml,
  renderInvoicePdf,
} from "../../../../../invoicing/channels/documents/index.js";
import { TEST_FONTS } from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { drawnUnicodeText } from "../../../../../invoicing/channels/__tests__/pdf-objects.js";
import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import {
  compiledSchematron,
  schematronFailures,
  SCHEMATRON_COMPILE_TIMEOUT_MS,
} from "../../../domain/services/__tests__/en16931-schematron.js";
import {
  brFrFailures,
  compileFrenchSchematrons,
  facturXFailures,
  refusals,
  xsdErrors,
} from "../../../domain/services/__tests__/facturx-fr-validation.js";
import {
  BREAD,
  JUICE,
  PASTRY,
  soldScene,
  type SoldScene,
} from "../../domain/services/__tests__/retail-invoice.fixture.js";
import { credited, issuance, issued, refundedParts } from "./retail-invoice-world.js";

/**
 * **La facture d'une vente à un particulier devant les validateurs officiels** :
 * Schematron EN 16931, XSD et Schematron Factur-X, CIUS-FR. Sa TVA est reprise de
 * la vente et s'écarte de base × taux : c'est ici qu'on voit que la norme
 * l'admet, facture et avoirs.
 */

/** Les manques de donnée de toute pièce émise (`facturx-fr-conformance.spec.ts`). */
const KNOWN_GAPS = ["BR-FR-12_BT-49", "BR-FR-13_BT-34"];
const CREDIT_NOTE_GAP = "BR-FR-CO-05_BT-3";

const SCENES: readonly (readonly [string, SoldScene, readonly number[]])[] = [
  ["un taux", soldScene({ lines: [BREAD] }), [701, 1_399]],
  [
    "trois taux, remise, bon et port",
    soldScene({
      lines: [{ ...BREAD, quantity: 3 }, PASTRY, { ...JUICE, quantity: 2 }],
      pickupDiscount: { mode: "percent", bp: 700 },
      voucherCents: 500,
      deliveryFee: { adjustment: { mode: "amount", cents: 490 }, vatMode: "followsGoods" },
    }),
    [1_001, 333],
  ],
  ["deux bons", soldScene({ lines: [BREAD] }, { lines: [BREAD] }), [4_200]],
];

beforeAll(() => {
  compiledSchematron();
  compileFrenchSchematrons();
}, SCHEMATRON_COMPILE_TIMEOUT_MS * 3);

async function expectValid(piece: Invoice): Promise<void> {
  const xml = renderFacturXml(piece);
  expect(schematronFailures(xml)).toEqual([]);
  expect(await xsdErrors(xml)).toEqual([]);
  expect(refusals(facturXFailures(xml))).toEqual([]);
  expect(refusals(brFrFailures(xml))).toEqual(
    [...KNOWN_GAPS, ...(piece.isCreditNote ? [CREDIT_NOTE_GAP] : [])].sort(),
  );
}

describe("la facture d'un particulier et ses avoirs, aux validateurs officiels", () => {
  it.each(SCENES)("%s", async (_name, scene, refunds) => {
    const world = issuance();
    const invoice = await issued(world, scene);
    const { amounts } = scene.sale.toState();
    const notes = await credited(world, invoice, refundedParts(amounts, refunds));
    for (const piece of [invoice, ...notes]) {
      await expectValid(piece);
    }
  });

  it("acquittée : moyen 48, déjà payé = TTC, rien à payer, aucun arrondi", async () => {
    const xml = renderFacturXml(await issued(issuance(), soldScene({ lines: [BREAD] })));
    expect(xml).toContain("<ram:TypeCode>48</ram:TypeCode>");
    expect(xml).toContain("<ram:TotalPrepaidAmount>21.00</ram:TotalPrepaidAmount>");
    expect(xml).toContain("<ram:DuePayableAmount>0.00</ram:DuePayableAmount>");
    expect(xml).toContain("<ram:CalculatedAmount>1.10</ram:CalculatedAmount>");
    expect(xml).not.toContain("RoundingAmount");
  });
});

describe("le papier", () => {
  it("nomme la personne sans ligne SIREN, son pays en toutes lettres, et dit la facture acquittée", async () => {
    const invoice = await issued(issuance(), soldScene({ lines: [BREAD] }));
    const text = drawnUnicodeText(
      await renderInvoicePdf({
        invoice,
        xml: renderFacturXml(invoice),
        fonts: TEST_FONTS,
        logo: null,
      }),
    );
    const buyer = text.slice(text.indexOf("Camille Martin"), text.indexOf("Désignation"));
    expect(buyer).toContain("France");
    expect(buyer).not.toContain("SIREN");
    expect(text).toContain("Facture acquittée le");
  });
});

describe("la somme de la facture et de ses avoirs", () => {
  it("un remboursement total rend chaque taux à l'identique, en une ou plusieurs fois", async () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const scene = soldScene({
        lines: [
          { ...BREAD, unitMillicents: BREAD.unitMillicents + seed * 911 },
          { ...PASTRY, quantity: 1 + (seed % 4) },
          { ...JUICE, unitMillicents: JUICE.unitMillicents + seed * 577 },
        ],
        pickupDiscount: { mode: "percent", bp: 100 * (1 + (seed % 9)) },
      });
      const { amounts } = scene.sale.toState();
      const partials = [17 + seed, 203 + seed * 3, 91].slice(0, seed % 4);
      const rest = amounts.ttcCents - partials.reduce((sum, cents) => sum + cents, 0);
      const world = issuance();
      const invoice = await issued(world, scene);

      const notes = await credited(world, invoice, refundedParts(amounts, [...partials, rest]));

      for (const { rate, taxableBaseCents, vatCents } of invoice.toState().vat.categories) {
        const back = notes.flatMap((note) =>
          note.toState().vat.categories.filter((one) => one.rate === rate),
        );
        expect(back.reduce((sum, one) => sum + one.taxableBaseCents, 0)).toBe(taxableBaseCents);
        expect(back.reduce((sum, one) => sum + one.vatCents, 0)).toBe(vatCents);
      }
      expect(world.numbering.taken).toHaveLength(1 + notes.length);
    }
  });
});
