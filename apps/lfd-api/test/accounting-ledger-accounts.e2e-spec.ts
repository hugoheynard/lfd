/**
 * E2E des **codes comptables des clients** — `/admin/accounting/ledger-accounts`.
 *
 * Ce que seul le vrai SQL prouve : un payeur se nomme par sa plus ancienne
 * pièce, deux validations simultanées ne posent qu'un code, et un code figé ne
 * se modifie ni ne s'efface. Les dates d'émission ne sont comparées
 * qu'entre elles, jamais à l'horloge.
 */
import { issueHandBuilt } from "./hand-built-invoice.js";
import type { LedgerAccountsView } from "@lfd/backoffice-contracts";

import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import {
  breakdownOf,
  BUYER,
  issueInput,
  line,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
const ACCOUNTS = "/admin/accounting/ledger-accounts";

const PAIN = line("PAIN", 5.5, 1_000, 2);
const JUS = line("JUS", 20, 500);

/** Le jeton porteur EST le `sub` : une suite peut présenter un autre membre du staff. */
const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite ledger-accounts)", null));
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

/** Une facture de l'entité, pain à 5,5 % et jus à 20 %, au jour dit. */
async function invoice(
  entityId: string,
  payer: { companyId: string; name: string },
  issuedOn: string,
): Promise<Invoice> {
  return issueHandBuilt(ctx.app, entityId, issuedOn, (number) => {
    const base = issueInput();
    seq += 1;
    return Invoice.issue(
      issueInput({
        id: `inv_accounts_${String(seq)}`,
        number,
        issuedOn,
        dueOn: issuedOn,
        seller: { ...base.seller, legalEntityId: entityId },
        buyer: { ...BUYER, ...payer },
        ...(base.sellerFacts === null
          ? {}
          : {
              sellerFacts: {
                ...base.sellerFacts,
                legalEntityId: entityId,
                invoicePrefix: number.prefix,
              },
            }),
        orders: [{ reference: `ORD-A${String(seq)}`, receivedOn: issuedOn }],
        lines: [PAIN, JUS],
        vat: breakdownOf([PAIN, JUS]),
      }),
    );
  });
}

async function accounts(): Promise<LedgerAccountsView> {
  return jsonBody<LedgerAccountsView>(await staff().get(ACCOUNTS).expect(200));
}

function assign(
  payerCompanyId: string,
  code: string,
  key = freshIntent(),
): ReturnType<ReturnType<typeof staff>["post"]> {
  return staff()
    .post(ACCOUNTS)
    .set(INTENT_KEY, key)
    .send({ accounts: [{ payerCompanyId, code }] });
}

const CHALET = { companyId: "co_chalet", name: "Le Chalet SAS" };
const TWIN = { companyId: "co_twin", name: "SARL Le Chalet" };

describe("/admin/accounting/ledger-accounts — les codes comptables des clients", () => {
  it("propose depuis la plus ancienne pièce, fige, puis ignore la raison sociale corrigée", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await invoice(entityId, CHALET, "2026-09-10");
    await invoice(entityId, TWIN, "2026-09-12");
    await invoice(entityId, { ...CHALET, name: "Le Grand Chalet SAS" }, "2026-10-02");

    const before = await accounts();
    expect(before.pending.map((row) => [row.legalName, row.proposedCode])).toEqual([
      ["Le Chalet SAS", "C-LECHALET"],
      ["SARL Le Chalet", "C-LECHALET-2"],
    ]);

    await assign(CHALET.companyId, "C-LECHALET").expect(204);

    const after = await accounts();
    expect(after.assigned.map((row) => row.code)).toEqual(["C-LECHALET"]);
    expect(after.pending.map((row) => row.proposedCode)).toEqual(["C-LECHALET-2"]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { subjectId: CHALET.companyId, type: "payer.ledger_code_assigned" },
      }),
    ).toBe(1);

    const file = await staff().get(`${ACCOUNTS}/export`).expect(200);
    expect(file.headers["content-type"]).toContain("text/csv");
    expect(file.text).toContain('"C-LECHALET";"Le Chalet SAS"');
  });

  it("refuse un code pris, un second code et un client jamais facturé, sans rien figer", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await invoice(entityId, CHALET, "2026-09-10");
    await invoice(entityId, TWIN, "2026-09-12");
    await assign(CHALET.companyId, "C-LECHALET").expect(204);

    await assign(TWIN.companyId, "C-LECHALET").expect(409);
    await assign(CHALET.companyId, "C-AUTRE").expect(409);
    await assign("co_inconnu", "C-INCONNU").expect(409);
    await assign(TWIN.companyId, "C-LE CHALET").expect(400);

    expect((await accounts()).assigned).toHaveLength(1);
  });

  it("deux validations simultanées du même client : une seule passe", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await invoice(entityId, CHALET, "2026-09-10");

    const responses = await Promise.all([
      assign(CHALET.companyId, "C-UN"),
      assign(CHALET.companyId, "C-DEUX"),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
    expect((await accounts()).assigned).toHaveLength(1);
  });

  it("un code figé ne se modifie ni ne s'efface, même en base", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await invoice(entityId, CHALET, "2026-09-10");
    await assign(CHALET.companyId, "C-LECHALET").expect(204);

    const where = { payerCompanyId: CHALET.companyId };
    await expect(
      ctx.prisma.payerLedgerAccount.update({ where, data: { code: "C-AUTRE" } }),
    ).rejects.toThrow("payer_ledger_account_immutable");
    await expect(ctx.prisma.payerLedgerAccount.delete({ where })).rejects.toThrow(
      "payer_ledger_account_immutable",
    );
  });

  it("refuse un membre du staff sans company_finance (403)", async () => {
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: "communication",
        email: "communication@lfc.test",
        role: "communication",
        status: "active",
        auth0Id: "staff-communication",
      },
    });

    await ctx.asSub("staff-communication").get(ACCOUNTS).expect(403);
  });
});
