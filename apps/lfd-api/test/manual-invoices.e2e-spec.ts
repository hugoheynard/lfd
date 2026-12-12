/**
 * E2E de **la facture libre** — `POST /admin/accounting/manual-invoices`
 * (`plan-facture-libre.md`, L4), et son passage au journal VE3.
 *
 * Ce que seul le vrai SQL prouve : l'acheteur ponctuel, son code figé et la
 * facture partent dans UNE transaction (un refus de l'émission ne laisse ni
 * acheteur ni code) ; l'activité de la pièce s'écrit dans `manual_invoice` ;
 * l'export lit l'activité par lot et le code « clients divers » de la
 * société. Le jour d'émission est celui de l'horloge : les assertions le
 * relisent sur la pièce, jamais une date écrite en dur.
 */
import { instantToLocal } from "@lfd/contracts";

import { AccountingActivity } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/entities/accounting-activity.js";
import { AccountingActivityRepository } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/accounting-activity.repository.js";
import { ManualInvoiceSettingsRepository } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import {
  defaultManualInvoiceSettings,
  manualInvoiceSettingsOf,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/value-objects/manual-invoice-settings.js";
import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, createCompany } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ROUTE = "/admin/accounting/manual-invoices";
const EXPORT = "/admin/accounting/ledger-export";
const ACCOUNTS = "/admin/accounting/ledger-accounts";
const EVENTS_ACTIVITY = "e2e-events";
const SUNDRY = "CDIVERSE2E";

const LINE = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 2_000_000,
  vatRate: 20,
};

const PERSON = {
  kind: "person",
  name: "Jeanne Martin",
  addressLines: ["3 rue des Lilas", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "common",
} as const;

const PRO = {
  kind: "business",
  name: "Traiteur Martin",
  legalForm: "SAS",
  siren: "732829320",
  vatNumber: "FR40732829320",
  addressLines: ["4 place du Marché", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "own",
} as const;

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite facture libre)", null));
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
  await ctx.reset();
  await removeEventsActivity();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

/**
 * L'activité de la suite, retirée à la fin : la table est préservée par le
 * harnais, et ses comptes sont figés par un déclencheur — seul un rôle de
 * réplication le contourne, pour ce nettoyage de test.
 */
async function removeEventsActivity(): Promise<void> {
  await ctx.prisma.$transaction([
    ctx.prisma.$executeRaw`SET LOCAL session_replication_role = replica`,
    ctx.prisma
      .$executeRaw`DELETE FROM "public"."accounting_activity_accounts" WHERE "activity_id" = ${EVENTS_ACTIVITY}`,
    ctx.prisma
      .$executeRaw`DELETE FROM "public"."accounting_activity" WHERE "id" = ${EVENTS_ACTIVITY}`,
  ]);
}

/** Une activité d'événements, son compte à 20 % en vigueur depuis un mois — par le domaine. */
async function eventsActivity(): Promise<void> {
  const existing = await ctx.app.get(AccountingActivityRepository).load(EVENTS_ACTIVITY);
  if (existing !== null) {
    return;
  }
  const activity = AccountingActivity.open(EVENTS_ACTIVITY, "Événements e2e");
  activity.addAccount({
    ratePercent: 20,
    effectiveFrom: instantToLocal(new Date(daysAgo(30))).day,
    account: "706100",
  });
  await ctx.app.get(AccountingActivityRepository).save(activity, { staffId: "staff-e2e" });
}

async function sundryCode(entityId: string): Promise<void> {
  await ctx.app.get(ManualInvoiceSettingsRepository).save(
    manualInvoiceSettingsOf({
      ...defaultManualInvoiceSettings(entityId),
      sundryCustomersLedgerCode: SUNDRY,
    }),
    { staffId: "staff-e2e", at: new Date() },
  );
}

async function client(): Promise<string> {
  const company = await createCompany(ctx.prisma, { raisonSociale: "Boulangerie du Port" });
  await addBillingAddress(ctx.prisma, company.id);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045" },
  });
  return company.id;
}

function body(entityId: string, overrides: object = {}): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: { kind: "one_off", buyer: PERSON },
    deliveredOn: instantToLocal(new Date()).day,
    payment: { choice: "transfer" },
    entries: [{ kind: "line", line: LINE }],
    ...overrides,
  };
}

async function issue(
  payload: object,
  status = 201,
): Promise<{ readonly id?: string; readonly code?: string }> {
  const response = await staff()
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send(payload)
    .expect(status);
  return jsonBody<{ id?: string; code?: string }>(response);
}

async function issued(id: string | undefined) {
  return ctx.prisma.invoice.findUniqueOrThrow({ where: { id: id ?? "" } });
}

describe("POST /admin/accounting/manual-invoices — la facture libre", () => {
  it("émet pour un client, au virement, et range l'activité de la pièce", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await client();

    const { id } = await issue(body(entityId, { buyer: { kind: "company", companyId } }));

    const invoice = await issued(id);
    expect(invoice).toMatchObject({ payerCompanyId: companyId, buyerKind: "company", type: "380" });
    expect(invoice.dueOn).not.toBeNull();
    await expect(
      ctx.prisma.manualInvoice.findUnique({ where: { invoiceId: id ?? "" } }),
    ).resolves.toMatchObject({
      activityId: "btob-sales-pf",
    });
  });

  it("crée un pro ponctuel et fige son code à lui, avec son SIREN", async () => {
    const entityId = await setUpEntity(staff);

    const { id } = await issue(body(entityId, { buyer: { kind: "one_off", buyer: PRO } }));

    const invoice = await issued(id);
    expect(invoice.buyerKind).toBe("one_off_business");
    const buyer = await ctx.prisma.oneOffBuyer.findUniqueOrThrow({
      where: { id: invoice.payerCompanyId },
    });
    expect(buyer).toMatchObject({ kind: "business", siren: "732829320", ledgerChoice: "own" });
    await expect(
      ctx.prisma.payerLedgerAccount.findUnique({ where: { payerCompanyId: buyer.id } }),
    ).resolves.toMatchObject({ code: "CTRAITEURMARTIN", payerKind: "one_off", siren: "732829320" });
  });

  it("reprend un pro ponctuel déjà saisi : deux pièces au même payeur, un seul code, un compte au VE3", async () => {
    const entityId = await setUpEntity(staff);
    const first = await issue(body(entityId, { buyer: { kind: "one_off", buyer: PRO } }));
    const buyerId = (await issued(first.id)).payerCompanyId;

    const second = await issue(
      body(entityId, { buyer: { kind: "one_off_existing", oneOffBuyerId: buyerId } }),
    );

    expect((await issued(second.id)).payerCompanyId).toBe(buyerId);
    await expect(ctx.prisma.oneOffBuyer.count()).resolves.toBe(1);
    await expect(ctx.prisma.payerLedgerAccount.count()).resolves.toBe(1);
    const month = (await issued(second.id)).issuedOn.toISOString().slice(0, 7);
    const response = await staff().get(EXPORT).query({ entity: entityId, month }).expect(200);
    const codes = new Set(response.text.match(/"CTRAITEURMARTIN[^"]*"/gu));
    expect([...codes]).toEqual(['"CTRAITEURMARTIN"']);
  });

  it("refuse de reprendre un ponctuel inconnu (404)", async () => {
    const entityId = await setUpEntity(staff);

    const refusal = await issue(
      body(entityId, { buyer: { kind: "one_off_existing", oneOffBuyerId: "inconnu" } }),
      404,
    );

    expect(refusal.code).toBe("accounting.manual_invoice.one_off_buyer_not_found");
  });

  it("émet à un particulier « clients divers », sans SIREN ni code à lui", async () => {
    const entityId = await setUpEntity(staff);
    await sundryCode(entityId);

    const { id } = await issue(body(entityId));

    const invoice = await issued(id);
    expect(invoice.buyerKind).toBe("one_off_person");
    await expect(ctx.prisma.payerLedgerAccount.count()).resolves.toBe(0);
  });

  it("émet une facture offerte, rien à payer", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await client();

    const { id } = await issue(
      body(entityId, { buyer: { kind: "company", companyId }, payment: { choice: "offered" } }),
    );

    await expect(issued(id)).resolves.toMatchObject({
      nothingDue: true,
      dueOn: null,
      totalTtcCents: 0,
    });
  });

  it("refuse « clients divers » sans code réglé, en nommant le geste, et ne garde pas l'acheteur", async () => {
    const entityId = await setUpEntity(staff);

    const refusal = await issue(body(entityId), 409);

    expect(refusal.code).toBe("accounting.manual_invoice.sundry_customers_code_missing");
    await expect(ctx.prisma.oneOffBuyer.count()).resolves.toBe(0);
  });

  it("défait l'acheteur et son code quand l'émission refuse (une SAS ponctuelle sans TVA)", async () => {
    const entityId = await setUpEntity(staff);

    await issue(
      body(entityId, { buyer: { kind: "one_off", buyer: { ...PRO, vatNumber: "" } } }),
      409,
    );

    await expect(ctx.prisma.oneOffBuyer.count()).resolves.toBe(0);
    await expect(ctx.prisma.payerLedgerAccount.count()).resolves.toBe(0);
    await expect(ctx.prisma.invoice.count()).resolves.toBe(0);
  });

  it("refuse « au compte » pour un payeur au prélèvement", async () => {
    const entityId = await setUpEntity(staff);
    const companyId = await client();

    const refusal = await issue(
      body(entityId, { buyer: { kind: "company", companyId }, payment: { choice: "on_account" } }),
      409,
    );

    expect(refusal.code).toBe("accounting.manual_invoice.on_account_direct_debit");
  });
});

describe("l'export VE3 d'un mois qui porte des factures libres", () => {
  it("passe une pièce d'une autre activité à ses comptes, et un particulier au compte commun", async () => {
    await eventsActivity();
    const entityId = await setUpEntity(staff);
    await sundryCode(entityId);
    const companyId = await client();
    const forClient = await issue(
      body(entityId, { activityId: EVENTS_ACTIVITY, buyer: { kind: "company", companyId } }),
    );
    await issue(body(entityId));
    await staff()
      .post(ACCOUNTS)
      .set(INTENT_KEY, freshIntent())
      .send({ accounts: [{ payerCompanyId: companyId, code: "CPORTE2E" }] })
      .expect(204);
    const month = (await issued(forClient.id)).issuedOn.toISOString().slice(0, 7);

    const response = await staff().get(EXPORT).query({ entity: entityId, month }).expect(200);

    expect(response.text).toMatch(/"CPORTE2E";"Boulangerie du Port"/u);
    expect(response.text).toMatch(/"706100";"Boulangerie du Port"/u);
    expect(response.text).toMatch(new RegExp(`"${SUNDRY}";"Jeanne Martin"`, "u"));
    expect(response.text).toMatch(/"701400";"Jeanne Martin"/u);
  });

  it("refuse le mois d'un particulier « clients divers » quand le code n'est plus réglé", async () => {
    const entityId = await setUpEntity(staff);
    await sundryCode(entityId);
    const { id } = await issue(body(entityId));
    await ctx.app
      .get(ManualInvoiceSettingsRepository)
      .save(defaultManualInvoiceSettings(entityId), {
        staffId: "staff-e2e",
        at: new Date(),
      });
    const month = (await issued(id)).issuedOn.toISOString().slice(0, 7);

    const response = await staff().get(EXPORT).query({ entity: entityId, month }).expect(409);

    expect(jsonBody<{ code: string }>(response).code).toBe(
      "accounting.ledger_export.sundry_customers_code_missing",
    );
  });
});
