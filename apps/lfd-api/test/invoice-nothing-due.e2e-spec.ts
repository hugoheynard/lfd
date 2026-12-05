/**
 * E2E de la **facture rien à payer** (plan
 * `documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md`,
 * § 2.4, lot N1).
 *
 * Ce que seul le vrai SQL prouve : la colonne `nothing_due` s'écrit et se
 * relit par le canal de la facture, et le `CHECK invoice_nothing_due_shape`
 * refuse une pièce « rien à payer » qui porte un montant ou une échéance —
 * même écrite sans l'agrégat. Les dates d'émission ne sont comparées qu'entre
 * elles, jamais à l'horloge.
 */
import { issueHandBuilt } from "./hand-built-invoice.js";
import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import {
  issueInput,
  nothingDueOverrides,
  type IssueInputOverrides,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { InvoiceHeaders } from "../src/invoicing/channels/readings/invoice-headers.js";
import { InvoiceNumber } from "../src/invoicing/numbering/domain/value-objects/invoice-number.js";
import { toInvoiceCreate } from "../src/invoicing/invoice/infrastructure/invoice.mapper.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
const ISSUED_ON = "2026-09-30";
const DUE_ON = "2026-10-14";
const PREFIX = "LFD";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite rien à payer)", null));
  }
}

let ctx: E2eContext;
let seq = 0;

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

async function declareEntity(): Promise<string> {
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
    .send({ prefix: PREFIX })
    .expect(204);
  return entityId;
}

/** Une pièce de l'entité sous ce numéro, construite par le domaine. */
function invoiceOf(entityId: string, number: InvoiceNumber, over: IssueInputOverrides): Invoice {
  const base = issueInput();
  seq += 1;
  return Invoice.issue(
    issueInput({
      id: `inv_${String(seq)}`,
      number,
      issuedOn: ISSUED_ON,
      dueOn: DUE_ON,
      seller: { ...base.seller, legalEntityId: entityId },
      ...(base.sellerFacts === null
        ? {}
        : {
            sellerFacts: { ...base.sellerFacts, legalEntityId: entityId, invoicePrefix: PREFIX },
          }),
      orders: [{ reference: `ORD-${String(seq)}`, receivedOn: ISSUED_ON }],
      ...over,
    }),
  );
}

/** Écrit la ligne sans l'agrégat, au rang que le compteur atteint dans la même transaction. */
async function insertRaw(entityId: string, data: ReturnType<typeof toInvoiceCreate>) {
  await ctx.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "invoice_number_counter" SET "last_rank" = "last_rank" + 1 WHERE "legal_entity_id" = ${entityId}`;
    await tx.invoice.create({ data });
  });
}

describe("la facture rien à payer, en base", () => {
  it("s'écrit sans échéance ni moyen, et le canal de la facture relit le drapeau", async () => {
    const entityId = await declareEntity();
    const { orders: _orders, ...zero } = nothingDueOverrides();
    const issued = await issueHandBuilt(ctx.app, entityId, ISSUED_ON, (number) =>
      invoiceOf(entityId, number, zero),
    );

    const row = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: issued.id } });
    expect(row).toMatchObject({
      type: "380",
      nothingDue: true,
      dueOn: null,
      paymentMeans: null,
      totalTtcCents: 0,
    });
    const [header] = await ctx.app.get(InvoiceHeaders).byIds([issued.id]);
    expect(header).toMatchObject({ nothingDue: true, dueOn: null, paymentMeans: null });
  });

  it("une facture ordinaire naît `nothing_due = false`", async () => {
    const entityId = await declareEntity();
    const issued = await issueHandBuilt(ctx.app, entityId, ISSUED_ON, (number) =>
      invoiceOf(entityId, number, {}),
    );

    const [header] = await ctx.app.get(InvoiceHeaders).byIds([issued.id]);
    expect(header?.nothingDue).toBe(false);
  });

  it("refuse « rien à payer » sur une pièce qui porte un montant", async () => {
    const entityId = await declareEntity();
    await issueHandBuilt(ctx.app, entityId, ISSUED_ON, (number) => invoiceOf(entityId, number, {}));
    const positive = toInvoiceCreate(
      invoiceOf(entityId, InvoiceNumber.compose(PREFIX, 2026, 2), {}),
    );

    await expect(
      insertRaw(entityId, { ...positive, nothingDue: true, dueOn: null }),
    ).rejects.toThrow(/invoice_nothing_due_shape/u);
  });

  it("refuse « rien à payer » sur une pièce qui porte une échéance", async () => {
    const entityId = await declareEntity();
    await issueHandBuilt(ctx.app, entityId, ISSUED_ON, (number) => invoiceOf(entityId, number, {}));
    const { orders: _orders, ...zero } = nothingDueOverrides();
    const zeroRow = toInvoiceCreate(
      invoiceOf(entityId, InvoiceNumber.compose(PREFIX, 2026, 2), zero),
    );

    await expect(
      insertRaw(entityId, { ...zeroRow, dueOn: new Date(`${DUE_ON}T00:00:00.000Z`) }),
    ).rejects.toThrow(/invoice_nothing_due_shape/u);
  });
});
