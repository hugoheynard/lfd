/**
 * E2E de **la facture payée par son lien** (plan
 * `documentation/comptabilite/facturation/plan-facture-payee-par-lien.md`,
 * lot I1) : une facture à payer par carte (moyen 48, sans déjà payé), un lien
 * ouvert vers le sujet `invoice`, le paiement par la page `/payer/…` et le
 * webhook des cartes.
 *
 * Ce que seul le vrai SQL prouve :
 * - l'encaissement range le règlement dans `invoice_card_settlement` et son
 *   fait dans la boîte d'envoi, dans la transaction du webhook ;
 * - un webhook rejoué ne règle pas deux fois ;
 * - un avoir total rend la page indisponible (`cancelled`) ;
 * - la base tient l'échéance d'une facture carte sans déjà payé (CHECK
 *   validé), et refuse un règlement qui change d'encaissé ou s'efface.
 *
 * Aucune route n'émet encore une facture à payer par carte (lot I2) : la
 * pièce passe par la porte des demandes du bloc (`Invoices.issueStandalone`),
 * le même chemin que la facture libre. Le jour d'émission est celui de
 * l'horloge, jamais une date écrite en dur.
 *
 * Frontières doublées : la signature du jeton staff, le prestataire de carte,
 * la racine publique de l'origine, les polices du rendu.
 */
import { addDays, instantToLocal } from "@lfd/contracts";
import type { PayLinkIntent } from "@lfd/shop-contracts";

import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { Invoices } from "../src/invoicing/channels/requests/invoices.js";
import { StandaloneCreditNotes } from "../src/invoicing/channels/requests/standalone-credit-notes.js";
import type { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import { BUYER } from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { standaloneInput } from "../src/invoicing/invoice/domain/entities/__tests__/invoice-standalone-fixtures.js";
import { PayLinks, SYSTEM_PAY_LINK_AUTHOR } from "../src/payment/channels/requests/index.js";
import { FixedOrigins } from "../src/payment/link/application/__tests__/pay-link-doubles.js";
import { PayLinkOrigins } from "../src/payment/link/domain/ports/pay-link-origins.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { Clock } from "../src/platform/time/clock.js";
import { cardPaid, cardProvidersDouble } from "./card-payments.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";

const ROOT = "https://app.lfc.test";
const VIEW = "/pay-links/view";
const INTENT = "/pay-links/intent";
const DUE_IN_DAYS = 14;

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite carte par lien)", null));
  }
}

const cards = cardProvidersDouble("pi_invoice");

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cards },
      { token: InvoiceFontSource, value: new NoFonts() },
      {
        token: PayLinkOrigins,
        value: new FixedOrigins([
          {
            name: "lafoliecoffee",
            label: "La Folie Coffee",
            providerApp: "la-folie-coffee",
            publicRoot: ROOT,
          },
        ]),
      },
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
  return ctx.asSub(E2E_STAFF_SUB);
}

/** Une facture à payer par carte, émise aujourd'hui par la porte des demandes du bloc. */
async function issueToPay(): Promise<Invoice> {
  const entityId = await setUpEntity(staff);
  const { id: payerId } = await createCompany(ctx.prisma, {});
  const today = instantToLocal(ctx.app.get(Clock).now()).day;
  const {
    number: _number,
    sellerFacts: _facts,
    seller: _seller,
    ...input
  } = standaloneInput({
    id: "inv_card_link",
    issuedOn: today,
    dueOn: addDays(today, DUE_IN_DAYS),
    buyer: { ...BUYER, companyId: payerId },
    paymentMeans: { code: "48" },
    prepayment: null,
    deliveryPeriod: { start: addDays(today, -3), end: addDays(today, -1) },
  });
  return ctx.app.get(Invoices).issueStandalone({ ...input, legalEntityId: entityId });
}

/** Ouvre le lien de la facture, comme l'émission le fera (lot I2) ; rend son jeton. */
async function openLink(invoice: Invoice): Promise<string> {
  const opened = await ctx.app.get(UnitOfWork).run(() =>
    ctx.app.get(PayLinks).open(
      { type: "invoice", id: invoice.id },
      {
        origin: "lafoliecoffee",
        payerLabel: "Café du Port",
        by: SYSTEM_PAY_LINK_AUTHOR,
        byLabel: null,
      },
    ),
  );
  return opened.url.slice(`${ROOT}/payer/`.length);
}

async function view(token: string): Promise<unknown> {
  return (await ctx.http().post(VIEW).send({ token }).expect(200)).body;
}

/** Ouvre la page et crée l'intention ; rend la référence chez le prestataire. */
async function startPaying(token: string, amountCents: number): Promise<string> {
  const before = cards.provider.issued.length;
  const intent = jsonBody<PayLinkIntent>(await ctx.http().post(INTENT).send({ token }).expect(200));
  expect(intent.amountCents).toBe(amountCents);
  return cards.provider.issued[before] ?? "";
}

describe("la facture à payer par carte, par son lien", () => {
  it("la page montre le reste dû ; le paiement règle la facture, et publie le fait", async () => {
    const invoice = await issueToPay();
    const token = await openLink(invoice);

    expect(await view(token)).toMatchObject({
      payable: true,
      amountCents: invoice.totalTtcCents,
      reference: invoice.number,
      dueOn: invoice.toState().dueOn,
    });
    const providerRef = await startPaying(token, invoice.totalTtcCents);
    await cardPaid(ctx, providerRef);

    const payment = await ctx.prisma.cardPayment.findFirstOrThrow({
      where: { subjectType: "invoice", subjectId: invoice.id },
    });
    expect(payment).toMatchObject({ state: "paid", amountCents: invoice.totalTtcCents });
    expect(
      await ctx.prisma.invoiceCardSettlement.findUniqueOrThrow({
        where: { invoiceId: invoice.id },
      }),
    ).toMatchObject({
      cardPaymentId: payment.id,
      amountCents: invoice.totalTtcCents,
      refundedCents: 0,
    });
    expect(
      await ctx.prisma.outboxMessage.count({
        where: { key: `invoice.settled_by_card:${invoice.id}` },
      }),
    ).toBe(1);
    expect(await view(token)).toEqual({ payable: false, reason: "settled" });
  });

  it("un second webhook ne règle pas deux fois", async () => {
    const invoice = await issueToPay();
    const providerRef = await startPaying(await openLink(invoice), invoice.totalTtcCents);

    await cardPaid(ctx, providerRef);
    await cardPaid(ctx, providerRef);

    expect(await ctx.prisma.invoiceCardSettlement.count({ where: { invoiceId: invoice.id } })).toBe(
      1,
    );
    expect(
      await ctx.prisma.outboxMessage.count({
        where: { key: `invoice.settled_by_card:${invoice.id}` },
      }),
    ).toBe(1);
    expect(
      await ctx.prisma.staffNotification.count({
        where: { kind: { startsWith: "invoice.card_" } },
      }),
    ).toBe(0);
  });

  it("un avoir total rend la page indisponible", async () => {
    const invoice = await issueToPay();
    const token = await openLink(invoice);

    await ctx.app.get(StandaloneCreditNotes).credit({
      id: "cn_card_link",
      issuedOn: invoice.toState().issuedOn,
      correctedInvoiceId: invoice.id,
      amount: { kind: "total" },
      reason: "Commande annulée",
    });

    expect(await view(token)).toEqual({ payable: false, reason: "cancelled" });
  });
});

describe("ce que la base refuse", () => {
  it("une facture carte sans déjà payé ni échéance : le CHECK est posé et validé", async () => {
    const rows = await ctx.prisma.$queryRaw<readonly { readonly convalidated: boolean }[]>`
      SELECT "convalidated" FROM "pg_constraint"
       WHERE "conname" = 'invoice_card_to_pay_has_due_on'`;

    expect(rows).toEqual([{ convalidated: true }]);
  });

  it("un règlement qui change d'encaissé ou s'efface", async () => {
    const invoice = await issueToPay();
    const providerRef = await startPaying(await openLink(invoice), invoice.totalTtcCents);
    await cardPaid(ctx, providerRef);

    await expect(
      ctx.prisma.$executeRaw`
        UPDATE "public"."invoice_card_settlement" SET "amount_cents" = 1
         WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_card_settlement_guard/u);
    await expect(
      ctx.prisma.$executeRaw`
        DELETE FROM "public"."invoice_card_settlement" WHERE "invoice_id" = ${invoice.id}`,
    ).rejects.toThrow(/invoice_card_settlement_guard/u);
  });
});
