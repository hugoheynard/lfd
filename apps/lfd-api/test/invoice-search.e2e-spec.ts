/**
 * E2E de la **recherche d'une facture** (`GET /admin/accounting/invoice-search`) :
 * par un morceau de numéro, ou par le total TTC exact. Les pièces sont émises
 * par le domaine et les vrais adaptateurs (`issueHandBuilt`).
 */
import type { InvoiceSearchHit } from "@lfd/backoffice-contracts";

import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import {
  breakdownOf,
  BUYER,
  issueInput,
  line,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { issueHandBuilt } from "./hand-built-invoice.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
const SEARCH = "/admin/accounting/invoice-search";
const PAIN = line("PAIN", 5.5, 1_000, 2);
const JUS = line("JUS", 20, 500);

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

let ctx: E2eContext;
let seq = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

async function declareEntity(name: string, siren: string, prefix: string): Promise<string> {
  const response = await staff()
    .post(ENTITIES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name,
      legalForm: "SAS",
      siren,
      rcs: `Chambéry B ${siren}`,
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
  const id = jsonBody<{ id: string }>(response).id;
  await staff().put(`${ENTITIES}/${id}/invoice-prefix`).send({ prefix }).expect(204);
  return id;
}

async function invoice(entityId: string, buyerName: string, issuedOn: string): Promise<Invoice> {
  return issueHandBuilt(ctx.app, entityId, issuedOn, (number) => {
    const base = issueInput();
    seq += 1;
    return Invoice.issue(
      issueInput({
        id: `inv_search_${String(seq)}`,
        number,
        issuedOn,
        dueOn: issuedOn,
        seller: { ...base.seller, legalEntityId: entityId },
        buyer: { ...BUYER, name: buyerName },
        ...(base.sellerFacts === null
          ? {}
          : {
              sellerFacts: {
                ...base.sellerFacts,
                legalEntityId: entityId,
                invoicePrefix: number.prefix,
              },
            }),
        orders: [{ reference: `ORD-S${String(seq)}`, receivedOn: issuedOn }],
        lines: [PAIN, JUS],
        vat: breakdownOf([PAIN, JUS]),
      }),
    );
  });
}

async function search(
  query: Record<string, string | number>,
): Promise<readonly InvoiceSearchHit[]> {
  return jsonBody<readonly InvoiceSearchHit[]>(await staff().get(SEARCH).query(query).expect(200));
}

describe("chercher une facture depuis l'en-tête", () => {
  it("par un morceau de numéro et par son total exact, la plus récente d'abord", async () => {
    const entity = await declareEntity("La Folie Coffee", "552100554", "FAS");
    const first = (await invoice(entity, "SARL Gîte", "2026-01-10")).toState();
    const second = (await invoice(entity, "SAS Chalet", "2026-01-20")).toState();

    const byNumber = await search({ q: first.number.toLowerCase().slice(-6) });
    expect(byNumber).toEqual([
      expect.objectContaining({ id: first.id, kind: "invoice", buyerName: "SARL Gîte" }),
    ]);

    const [hit] = byNumber;
    const totalCents = hit?.totalTtcCents ?? 0;
    expect((await search({ totalCents })).map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(await search({ totalCents: totalCents + 1 })).toEqual([]);
  });

  it("refuse une demande sans critère, ou avec les deux", async () => {
    await staff().get(SEARCH).expect(400);
    await staff().get(SEARCH).query({ q: "FA", totalCents: 1 }).expect(400);
  });
});
