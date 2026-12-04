/**
 * **La scène de la comparaison des factures** (`test/invoicing-compare.e2e-spec.ts`,
 * plan `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 9.1).
 *
 * La spec émet un jeu de pièces par le vrai chemin, puis l'outil
 * `pnpm tool invoicing:compare <ref>` la lance sur deux commits et compare
 * les PDF à l'octet. Tout ce qu'un PDF imprime doit donc être le même d'un
 * lancement à l'autre, le même jour : l'horloge est FIXE, posée relativement
 * au mois précédent le jour du test (jamais une date du calendrier), et les
 * noms, numéros et références viennent de compteurs rejoués dans le même
 * ordre sur une base recréée.
 *
 * ⚠️ Mandats, segments de moyen et fiche Chorus écrits par Prisma : même dette
 * que `monthly-invoices.e2e-spec.ts`, faute de route qui les pose dans le passé.
 */
import { Buffer } from "node:buffer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { invoicingMomentOf } from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { OutboxRelay } from "../src/platform/outbox/outbox-relay.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { cardProvidersOverride } from "./card-payments.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser, handOver } from "./factories.js";
import type { OrderLineSeed } from "./order-factory.js";
import { placeServedOrder, type ServedOrder, type ServedOrderSeed } from "./served-order.js";
import { INVOICING_COMPARE_OUT } from "./setup-env.js";

export const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const MONTHLY = "/admin/accounting/monthly-invoices";
const RIB = {
  iban: "FR7630004000031234567890143",
  bic: "BNPAFRPP",
  holder: "Client e2e",
  line1: "1 rue du Test",
  line2: "",
  postalCode: "73000",
  city: "Chambéry",
  countryCode: "FR",
};
/** Le relais des faits durables : quelques passes couvrent paiement → facture → PDF. */
const RELAY_ROUNDS = 4;

const noMailer = {
  enabled: true,
  send: (): Promise<{ providerId: null }> => Promise.resolve({ providerId: null }),
};

export const clock = new FixedClock(new Date());
export let ctx: E2eContext;
export let month: StatementMonth;
export let closesAt: Date;

export function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub(E2E_STAFF_SUB);
}

/**
 * Boot, remise à zéro, fermeture. Chaque cas commence au lendemain du
 * premier jour du mois précédent, à midi : les réglages et les promotions se
 * posent avant les passations qui les lisent.
 */
export function useInvoicingCompareScene(): void {
  beforeAll(async () => {
    ctx = await bootstrapE2e({
      overrides: [
        ADMIN_VERIFIER_OVERRIDE,
        { token: MAILER, value: noMailer },
        { token: Clock, value: clock },
        cardProvidersOverride("pi_compare"),
      ],
    });
  });
  afterAll(async () => {
    await ctx.close();
  });
  beforeEach(async () => {
    await ctx.reset();
    month = StatementMonth.containing(new Date(daysAgo(0))).previous();
    closesAt = month.cycle().closesAt;
    const startsAt = month.cycle().startsAt;
    clock.set(monthStart());
    await ctx.prisma.collectionFloor.create({ data: { id: true, floorAt: startsAt } });
    await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt: startsAt } });
  });
}

/** Le lendemain du début du mois facturé, midi : avant toute passation du jeu. */
export function monthStart(): Date {
  return new Date(month.cycle().startsAt.getTime() + DAY_MS + 12 * 60 * MINUTE_MS);
}

/** `days` jours avant l'instant de la clôture. */
export function beforeClosure(days: number): Date {
  return new Date(closesAt.getTime() - days * DAY_MS);
}

/** L'entité émettrice complète, préfixe `LFD`. */
export function entity(): Promise<string> {
  return setUpEntity(staff);
}

let seq = 0;

/** Un client au compte, TVA et adresse de facturation posées ; son détenteur. */
export async function accountCustomer(name: string): Promise<{
  readonly companyId: string;
  readonly ownerId: string;
  readonly ownerSub: string;
}> {
  seq += 1;
  const company = await createCompany(ctx.prisma, { raisonSociale: name });
  await addBillingAddress(ctx.prisma, company.id);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045", grantedTerms: ["monthly"] },
  });
  const ownerSub = `compare-owner-${String(seq)}`;
  const owner = await createUser(ctx.prisma, {
    auth0Sub: ownerSub,
    email: `patron${String(seq)}@compare.test`,
  });
  await attachTo(ctx.prisma, owner.id, company.id, CustomerRole.owner);
  return { companyId: company.id, ownerId: owner.id, ownerSub };
}

/** Le RIB du client et un mandat B2B actif chez l'entité. */
export async function activeMandate(entityId: string, companyId: string): Promise<void> {
  seq += 1;
  await staff().put(`/admin/companies/${companyId}/bank-account`).send(RIB).expect(204);
  await ctx.prisma.paymentMandate.create({
    data: {
      companyId,
      creditorId: entityId,
      reference: `RUM-CMP-${String(seq)}`,
      status: "active",
      acceptedAt: new Date(closesAt.getTime() - 60 * DAY_MS),
      scheme: "B2B",
      paymentType: "recurrent",
    },
  });
}

/** Le payeur règle au virement depuis le début du mois facturé. */
export async function transferSinceMonthStart(entityId: string, payerId: string): Promise<void> {
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.payerCollectionMeans.create({
    data: {
      id: `means_${payerId}`,
      legalEntityId: entityId,
      payerCompanyId: payerId,
      effectiveFrom: startsAt,
      means: "bank_transfer",
      reason: "Le client règle par virement, à sa demande écrite",
      createdAt: startsAt,
      createdByStaffId: "staff-e2e",
    },
  });
}

/** Un bon au compte servi `daysBefore` jours avant la clôture, puis retiré ce jour-là. */
export async function servedBon(
  customer: { readonly companyId: string; readonly ownerId: string },
  daysBefore: number,
  lines: readonly OrderLineSeed[],
  extra: Omit<ServedOrderSeed, "buyerUserId" | "companyId" | "servedAt" | "lines"> = {},
): Promise<ServedOrder> {
  const servedAt = beforeClosure(daysBefore);
  const order = await placeServedOrder(ctx, {
    buyerUserId: customer.ownerId,
    companyId: customer.companyId,
    servedAt,
    lines,
    ...extra,
  });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
  return order;
}

/** Fait tourner le relais des faits durables, et attend leurs abonnés. */
export async function settle(): Promise<void> {
  const relay = ctx.app.get(OutboxRelay);
  for (let round = 0; round < RELAY_ROUNDS; round += 1) {
    await relay.sweep();
    await ctx.drain();
  }
}

/** Le dernier jour du mois, 23 h 57 : la facture du mois est due ; le bouton l'émet. */
export async function issueMonthly(entityId: string): Promise<void> {
  clock.set(new Date(invoicingMomentOf(closesAt).getTime() + 2 * MINUTE_MS));
  await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  await settle();
}

/** La facture du mois du payeur — une seule. */
export async function monthlyInvoiceOf(payerCompanyId: string) {
  const [invoice, ...others] = await ctx.prisma.invoice.findMany({
    where: { payerCompanyId, type: "380" },
  });
  expect(others).toEqual([]);
  if (invoice === undefined) {
    throw new TypeError("La facture du mois attendue n'a pas été émise.");
  }
  return invoice;
}

/**
 * Le PDF de la pièce, par la route du staff, écrit dans le dossier de la
 * comparaison quand il est posé (`INVOICING_COMPARE_OUT`) ; rend ses octets.
 */
export async function keepPdf(name: string, invoiceId: string): Promise<Buffer> {
  const served = await staff()
    .get(`/admin/accounting/invoices/${invoiceId}/pdf`)
    .buffer()
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    })
    .expect(200);
  const bytes = Buffer.from(jsonBody<Uint8Array>(served));
  expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  if (INVOICING_COMPARE_OUT !== undefined) {
    await mkdir(INVOICING_COMPARE_OUT, { recursive: true });
    await writeFile(join(INVOICING_COMPARE_OUT, `${name}.pdf`), bytes);
  }
  return bytes;
}
