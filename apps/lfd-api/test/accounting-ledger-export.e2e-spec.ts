/**
 * E2E de **l'export comptable** (journal VE3) — `admin/accounting/ledger-exports`.
 *
 * Ce que seul le vrai SQL prouve : une pièce ne part qu'une fois, même sous
 * deux gestes simultanés ; un fichier se relit à l'octet près ; la ventilation
 * par taux se relit telle que l'émission l'a écrite. Les pièces sont
 * construites par le domaine et écrites par les vrais adaptateurs
 * (`issueHandBuilt`). Les dates d'émission ne sont comparées qu'entre elles.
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
import { exportedCsv, fileCsv, ledgerExports } from "./ledger-export-gesture.js";

const ENTITIES = "/admin/accounting/legal-entities";
const EXPORTS = "/admin/accounting/ledger-exports";
const HEADER = `"Journal";"Date";"N° pièce";"Compte";"Libellé écriture";"Débit";"Crédit";"Canal"`;
const BOM = "﻿";

const CUSTOMER = "CLECLIENT";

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

/** Les lignes d'écriture, sans le BOM, l'en-tête ni la fin de fichier. */
function entriesOf(csv: string): readonly string[] {
  expect(csv.startsWith(`${BOM}${HEADER}\r\n`)).toBe(true);
  return csv.split("\r\n").slice(1, -1);
}

function frenchDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

/** Une autre requête que celle de la suite : la base refuse, verrou ou pas. */
const raceFor = (entityId: string, upTo: string): Promise<{ readonly status: number }> =>
  staff()
    .post(EXPORTS)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: entityId, upTo })
    .then(({ status }) => ({ status }));

describe("l'export comptable : une pièce ne part qu'une fois", () => {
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
    const other = ctx.asSub("staff-communication");

    await other.get(EXPORTS).expect(403);
    await other
      .post(EXPORTS)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: "le_x" })
      .expect(403);
  });

  it("refuse l'export par mois, retiré, en disant de recharger", async () => {
    const response = await staff()
      .get("/admin/accounting/ledger-export")
      .query({ entity: "le_x", month: "2026-09" })
      .expect(409);
    expect(jsonBody<{ code: string }>(response).code).toBe(
      "accounting.ledger_export.monthly_retired",
    );
  });

  it("exporte jusqu'à la pièce choisie, puis la suite, et garde chaque fichier", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    const sold = await invoice(entityId, "JACQUES CHIRAC SAS", "2026-09-10");
    const credited = await creditNote(sold, [], JUS, "2026-09-20");
    const later = await invoice(entityId, "JACQUES CHIRAC SAS", "2026-10-05");
    await freezeCode();
    const row = (piece: Invoice, account: string, debit: string, credit: string): string => {
      const { number, issuedOn, buyer } = piece.toState();
      return `"VE3";"${frenchDay(issuedOn)}";"${number}";"${account}";"${buyer.name}";${debit};${credit};""`;
    };

    const first = await exportedCsv(staff(), entityId, credited.toState().number);
    expect([...entriesOf(first)].sort()).toEqual(
      [
        row(sold, CUSTOMER, "16,55", ""),
        row(sold, "701402", "", "10,00"),
        row(sold, "701400", "", "5,00"),
        row(sold, "445702", "", "0,55"),
        row(sold, "445700", "", "1,00"),
        row(credited, CUSTOMER, "", "6,00"),
        row(credited, "701400", "5,00", ""),
        row(credited, "445700", "1,00", ""),
      ].sort(),
    );

    const second = await exportedCsv(staff(), entityId);
    expect(entriesOf(second)).toHaveLength(5);
    expect(second).toContain(later.toState().number);
    expect(second).not.toContain(sold.toState().number);

    const { entities, files } = await ledgerExports(staff());
    expect(entities).toEqual([
      expect.objectContaining({ readyCount: 0, blocked: [], startChoices: null }),
    ]);
    expect(files.map(({ firstNumber, lastNumber }) => [firstNumber, lastNumber])).toEqual([
      [later.toState().number, later.toState().number],
      [sold.toState().number, credited.toState().number],
    ]);
    const kept = files.at(-1);
    expect(kept?.fileName).toBe(
      `${kept?.reference ?? ""}_${sold.toState().number}_${credited.toState().number}.csv`,
    );
    // À l'octet près, autant de fois qu'on veut.
    expect(await fileCsv(staff(), kept?.id ?? "")).toBe(first);

    const nothing = await staff()
      .post(EXPORTS)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(409);
    expect(jsonBody<{ code: string }>(nothing).code).toBe(
      "accounting.ledger_export.nothing_to_export",
    );
  });

  it("ne fait qu'un fichier de deux gestes simultanés, et d'un rejeu", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    const sold = await invoice(entityId, "CLIENT", "2026-09-10");
    await freezeCode();
    const { number } = sold.toState();

    const answers = await Promise.all([raceFor(entityId, number), raceFor(entityId, number)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);

    await invoice(entityId, "CLIENT", "2026-09-11");
    const key = freshIntent();
    const replay = async (): Promise<string> =>
      jsonBody<{ id: string }>(
        await staff()
          .post(EXPORTS)
          .set(INTENT_KEY, key)
          .send({ legalEntityId: entityId })
          .expect(201),
      ).id;
    expect(await replay()).toBe(await replay());
    await expect(ctx.prisma.ledgerExport.count()).resolves.toBe(2);
    await expect(ctx.prisma.ledgerExportPiece.count()).resolves.toBe(2);
  });

  it("ne mêle pas deux sociétés", async () => {
    const first = await declareEntity("La Folie Douce", "552100554", "LFD");
    const second = await declareEntity("Le Fournil Bis", "732829320", "LFB");
    await invoice(first, "CLIENT", "2026-09-10");
    const other = await invoice(second, "CLIENT", "2026-09-12");
    await freezeCode();

    const csv = await exportedCsv(staff(), first);

    expect(csv).not.toContain(other.toState().number);
    expect(
      (await ledgerExports(staff())).entities.find((one) => one.legalEntityId === second),
    ).toMatchObject({ readyCount: 1, startChoices: [other.toState().number] });
  });

  it("nomme la pièce d'un client sans code, et la laisse à exporter", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    const sold = await invoice(entityId, "SANS CODE", "2026-09-10");

    expect((await ledgerExports(staff())).entities).toEqual([
      expect.objectContaining({
        readyCount: 0,
        blocked: [
          expect.objectContaining({
            number: sold.toState().number,
            code: "accounting.ledger_export.missing_codes",
          }),
        ],
      }),
    ]);
  });

  it("ne laisse ni modifier ni effacer ce qui est parti, jusque dans la base", async () => {
    const entityId = await declareEntity("La Folie Douce", "552100554", "LFD");
    const sold = await invoice(entityId, "CLIENT", "2026-09-10");
    await freezeCode();
    await exportedCsv(staff(), entityId);

    await expect(ctx.prisma.ledgerExport.updateMany({ data: { csv: "" } })).rejects.toThrow(
      /ledger_export_immutable/u,
    );
    await expect(
      ctx.prisma.ledgerExportPiece.deleteMany({ where: { invoiceId: sold.toState().id } }),
    ).rejects.toThrow(/ledger_export_immutable/u);
  });

  it("rend un 404 nommé, en JSON, pour un fichier inconnu", async () => {
    const response = await staff().get(`${EXPORTS}/inconnu/file`).expect(404);
    expect(response.headers["content-type"]).toContain("application/json");
  });
});
