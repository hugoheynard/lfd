/**
 * E2E de **l'export comptable du mois** (journal VE3) —
 * `GET /admin/accounting/ledger-export?entity=<id>&month=AAAA-MM`.
 *
 * Ce que seul le vrai SQL prouve : le mois se lit sur `issued_on` d'UNE
 * société, la ventilation par taux se relit telle que l'émission l'a écrite,
 * un avoir tombe dans le mois de son émission, pas dans celui de sa facture.
 * Les pièces sont construites par le domaine et écrites par les vrais
 * adaptateurs (`issueHandBuilt`). Les dates d'émission ne sont comparées
 * qu'entre elles et au mois demandé, jamais à l'horloge.
 */
import { issueHandBuilt } from "./hand-built-invoice.js";
import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import {
  breakdownOf,
  BUYER,
  documentLineOf,
  issueInput,
  line,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import type { InvoiceLineInput } from "../src/invoicing/invoice/domain/entities/invoice.types.js";
import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ENTITIES = "/admin/accounting/legal-entities";
const EXPORT = "/admin/accounting/ledger-export";
const HEADER = `"Journal";"Date";"N° pièce";"Compte";"Libellé écriture";"Débit";"Crédit"`;
const BOM = "﻿";
const SEPTEMBER = "2026-09";
const OCTOBER = "2026-10";
const NOVEMBER = "2026-11";

const CUSTOMER = "C-LECLIENT";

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
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite ledger)", null));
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
async function invoice(entityId: string, buyerName: string, issuedOn: string): Promise<Invoice> {
  return issueHandBuilt(ctx.app, entityId, issuedOn, (number) => {
    const base = issueInput();
    seq += 1;
    return Invoice.issue(
      issueInput({
        id: `inv_ledger_${String(seq)}`,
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
        orders: [{ reference: `ORD-L${String(seq)}`, receivedOn: issuedOn }],
        lines: [PAIN, JUS],
        vat: breakdownOf([PAIN, JUS]),
      }),
    );
  });
}

/** Un avoir sur une ligne de la facture, au jour dit. */
async function creditNote(
  corrected: Invoice,
  prior: readonly Invoice[],
  credited: InvoiceLineInput,
  issuedOn: string,
): Promise<Invoice> {
  return issueHandBuilt(ctx.app, corrected.toState().legalEntityId, issuedOn, (number) => {
    seq += 1;
    return Invoice.creditNote({
      id: `cn_ledger_${String(seq)}`,
      number,
      issuedOn,
      corrected,
      priorCreditNotes: prior,
      orders: [],
      lines: [documentLineOf(credited)],
      vat: breakdownOf([credited]),
    });
  });
}

/** Fige le code du seul payeur des pièces de la suite. */
async function freezeCode(): Promise<void> {
  await staff()
    .post("/admin/accounting/ledger-accounts")
    .set(INTENT_KEY, freshIntent())
    .send({ accounts: [{ payerCompanyId: BUYER.companyId, code: CUSTOMER }] })
    .expect(204);
}

async function exportOf(entity: string, month: string): Promise<string> {
  const response = await staff().get(EXPORT).query({ entity, month }).expect(200);
  expect(response.headers["content-type"]).toContain("text/csv");
  expect(response.headers["content-disposition"]).toContain(`VE3-${month}.csv`);
  return response.text;
}

/** Les lignes d'écriture, sans le BOM, l'en-tête ni la fin de fichier. */
function entriesOf(csv: string): readonly string[] {
  expect(csv.startsWith(`${BOM}${HEADER}\r\n`)).toBe(true);
  return csv.split("\r\n").slice(1, -1);
}

function frenchDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

describe("GET /admin/accounting/ledger-export — le journal VE3 du mois", () => {
  it("refuse un membre du staff sans company_finance (403)", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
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

    await ctx
      .asSub("staff-communication")
      .get(EXPORT)
      .query({ entity: entityId, month: SEPTEMBER })
      .expect(403);
  });

  it("refuse une société inconnue par un 404 nommé", async () => {
    const response = await staff()
      .get(EXPORT)
      .query({ entity: "le_inconnue", month: SEPTEMBER })
      .expect(404);
    // Un refus reste du JSON : le type `text/csv` ne se pose qu'au fichier rendu.
    expect(response.headers["content-type"]).toContain("application/json");
    expect(jsonBody<{ code: string }>(response).code).toBe("accounting.legal_entity.not_found");
  });

  it("refuse un mois mal formé (400)", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await staff().get(EXPORT).query({ entity: entityId, month: "2026-13" }).expect(400);
  });

  it("rend l'en-tête seul pour une société sans pièce dans le mois", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    await invoice(entityId, "CLIENT DE SEPTEMBRE", `${SEPTEMBER}-10`);

    expect(await exportOf(entityId, NOVEMBER)).toBe(`${BOM}${HEADER}\r\n`);
  });

  it("ne mêle pas deux sociétés, et range chaque avoir au mois de son émission", async () => {
    const first = await declareEntity("La Folie Douce", "552100554", "LFD");
    const second = await declareEntity("Le Fournil Bis", "732829320", "LFB");
    const sold = await invoice(first, "JACQUES CHIRAC SAS", `${SEPTEMBER}-10`);
    const other = await invoice(second, "AUTRE CLIENT", `${SEPTEMBER}-12`);
    const sameMonth = await creditNote(sold, [], JUS, `${SEPTEMBER}-20`);
    const nextMonth = await creditNote(sold, [sameMonth], PAIN, `${OCTOBER}-05`);
    await staff().get(EXPORT).query({ entity: first, month: SEPTEMBER }).expect(409);
    await freezeCode();
    const row = (piece: Invoice, account: string, debit: string, credit: string): string => {
      const { number, issuedOn, buyer } = piece.toState();
      return `"VE3";"${frenchDay(issuedOn)}";"${number}";"${account}";"${buyer.name}";${debit};${credit}`;
    };

    const september = entriesOf(await exportOf(first, SEPTEMBER));
    expect([...september].sort()).toEqual(
      [
        row(sold, CUSTOMER, "16,55", ""),
        row(sold, "701402", "", "10,00"),
        row(sold, "701400", "", "5,00"),
        row(sold, "445702", "", "0,55"),
        row(sold, "445700", "", "1,00"),
        row(sameMonth, CUSTOMER, "", "6,00"),
        row(sameMonth, "701400", "5,00", ""),
        row(sameMonth, "445700", "1,00", ""),
      ].sort(),
    );
    expect(september.join("\n")).not.toContain(other.toState().number);
    expect(september.join("\n")).not.toContain(nextMonth.toState().number);

    expect(entriesOf(await exportOf(first, OCTOBER))).toEqual([
      row(nextMonth, CUSTOMER, "", "10,55"),
      row(nextMonth, "701402", "10,00", ""),
      row(nextMonth, "445702", "0,55", ""),
    ]);

    expect(entriesOf(await exportOf(second, SEPTEMBER))).toHaveLength(5);
  });
});
