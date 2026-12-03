/**
 * E2E des **pièces citées d'une facture** (`invoice_reference`, plan
 * `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 5.1,
 * § 10, lot B3).
 *
 * Ce que seul le vrai SQL prouve : l'émission écrit une pièce citée par bon
 * dans sa propre transaction ; le déclencheur de transition, différé, écrit
 * celle d'une ligne d'`invoice_order` qui arrive sans elle — ce que fait
 * l'image d'avant B3 pendant la fenêtre de déploiement — à la validation, et
 * pas avant ; une pièce citée ne se retouche pas. Les dates d'émission ne
 * sont jamais comparées à l'horloge.
 */
import { InvoiceIssuer } from "../src/lafoliecoffee/accounting/application/services/invoice-issuer.js";
import { Invoice } from "../src/lafoliecoffee/accounting/domain/entities/invoice.js";
import { issueInput } from "../src/lafoliecoffee/accounting/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceFontsUnavailableError } from "../src/lafoliecoffee/accounting/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/lafoliecoffee/accounting/domain/ports/invoice-font-source.js";
import type { InvoiceNumber } from "../src/lafoliecoffee/accounting/domain/value-objects/invoice-number.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
const ISSUED_ON = "2026-09-30";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite références)", null));
  }
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: InvoiceFontSource, value: new NoFonts() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function entityWithPrefix(): Promise<string> {
  const response = await ctx
    .asSub("staff-e2e")
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "La Folie Douce",
      legalForm: "SAS",
      siren: "552100554",
      rcs: "Chambéry B 552100554",
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
  const entityId = jsonBody<{ id: string }>(response).id;
  await ctx
    .asSub("staff-e2e")
    .put(`${ENTITIES}/${entityId}/invoice-prefix`)
    .send({ prefix: "LFD" })
    .expect(204);
  return entityId;
}

/** Une facture de deux bons, construite par le domaine et émise par le vrai émetteur. */
async function issueTwoOrders(entityId: string): Promise<Invoice> {
  const draft = (number: InvoiceNumber): Invoice => {
    const base = issueInput();
    return Invoice.issue(
      issueInput({
        id: "inv_ref",
        number,
        issuedOn: ISSUED_ON,
        seller: { ...base.seller, legalEntityId: entityId },
        ...(base.sellerFacts === null
          ? {}
          : {
              sellerFacts: { ...base.sellerFacts, legalEntityId: entityId, invoicePrefix: "LFD" },
            }),
        orders: [
          {
            orderId: "o_1",
            reference: "ORD-1",
            receivedOn: ISSUED_ON,
            deliveryNoteNumbers: ["BL-1"],
            externalOrderNumber: "PO-1",
          },
          { orderId: "o_2", reference: "ORD-2", receivedOn: ISSUED_ON },
        ],
      }),
    );
  };
  return ctx.app.get(InvoiceIssuer).issue({ legalEntityId: entityId, issuedOn: ISSUED_ON, draft });
}

function referencesOf(invoiceId: string) {
  return ctx.prisma.invoiceReference.findMany({
    where: { invoiceId },
    orderBy: { position: "asc" },
  });
}

describe("l'émission écrit ses pièces citées", () => {
  it("une par bon, au rang du bon, BL et référence de l'acheteur compris", async () => {
    const invoice = await issueTwoOrders(await entityWithPrefix());

    const references = await referencesOf(invoice.id);

    expect(
      references.map((cited) => [
        cited.position,
        cited.reference,
        cited.buyerReference,
        cited.despatchAdviceNumbers,
      ]),
    ).toEqual([
      [0, "ORD-1", "PO-1", ["BL-1"]],
      [1, "ORD-2", null, []],
    ]);
  });
});

describe("le déclencheur de transition", () => {
  /**
   * Ce qu'écrit l'image d'avant B3 : un bon sans sa pièce citée. Le seul
   * INSERT brut de la suite, et c'est son sujet — le domaine d'aujourd'hui
   * écrit toujours les deux.
   */
  it("écrit à la validation la pièce citée d'un bon qui arrive sans elle, et pas avant", async () => {
    const invoice = await issueTwoOrders(await entityWithPrefix());

    const beforeCommit = await ctx.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "public"."invoice_order"
          ("invoice_id", "invoice_type", "order_id", "order_number", "received_on",
           "delivery_note_numbers", "free_delivery", "external_order_number", "pretax_cents", "position")
        VALUES (${invoice.id}, '380', 'o_legacy', 'ORD-LEGACY', DATE '2026-09-29',
                ARRAY['BL-9', 'BL-10'], '{"waivedCents": 500, "waivedTtcCents": 600}'::jsonb,
                'PO-LEGACY', 1234, 2)`;
      return tx.invoiceReference.count({ where: { invoiceId: invoice.id, position: 2 } });
    });

    expect(beforeCommit).toBe(0);
    const written = (await referencesOf(invoice.id)).find((cited) => cited.position === 2);
    expect(written).toMatchObject({
      reference: "ORD-LEGACY",
      buyerReference: "PO-LEGACY",
      pretaxCents: 1234,
      despatchAdviceNumbers: ["BL-9", "BL-10"],
      freeDelivery: { waivedCents: 500, waivedTtcCents: 600 },
    });
    expect(written?.receivedOn?.toISOString().slice(0, 10)).toBe("2026-09-29");
  });

  it("ne double pas la pièce citée que l'émission a déjà écrite", async () => {
    const invoice = await issueTwoOrders(await entityWithPrefix());

    expect(await ctx.prisma.invoiceReference.count({ where: { invoiceId: invoice.id } })).toBe(2);
  });

  it("une pièce citée ne se retouche ni ne s'efface", async () => {
    const invoice = await issueTwoOrders(await entityWithPrefix());

    await expect(
      ctx.prisma
        .$executeRaw`UPDATE "public"."invoice_reference" SET "reference" = 'X' WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_reference_immutable/u);
    await expect(
      ctx.prisma
        .$executeRaw`DELETE FROM "public"."invoice_reference" WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_reference_immutable/u);
  });
});
