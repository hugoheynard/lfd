import { randomBytes } from "node:crypto";

import type { FolieEventLegalTextsView } from "@lfd/backoffice-contracts";
import type { FolieEventSelectionView } from "@lfd/folie-event-contracts";
import type request from "supertest";

import type { FixedClock } from "../src/platform/time/fixed-clock.js";
import { E2E_CARD_ACCOUNT, cardPaid, e2eCardProviders } from "./card-payments.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { nextEmail, nextIp } from "./folie-event-registration-scene.js";
import {
  READY,
  move,
  put,
  read,
  readyEvent,
  type ReadyEvent,
  resent,
} from "./folie-event-seats-scene.js";
import { EVENT_ROOT } from "./folie-event-scene.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

/** Le secret que l'écran d'un acheteur tire : 32 octets, en base 64 pour adresses. */
export const newSecret = (): string => randomBytes(32).toString("base64url");

export const SELECTIONS = "/folie-event/public/selections";
export const SECRET_HEADER = "X-Folie-Event-Selection-Token";
export const SWEEP = "/folie-event/admin/selections/sweep";
const MINUTE_MS = 60_000;
/** La durée de garde des événements de ces suites, et la grâce du paiement (§ 13, point 1). */
export const HOLD_MINUTES = 10;
export const PAYING_GRACE_MINUTES = 15;
/** Le prix du tarif payant de ces suites, en centimes. */
export const PRICE_CENTS = 1500;

export interface Opened {
  readonly id: string;
  readonly secret: string;
}

export interface Paying extends Opened {
  readonly purchaseId: string;
  readonly providerRef: string;
}

export interface SellingOptions {
  readonly capacity: number;
  readonly policy?: "refund" | "overbook";
  /** Une marche de volume : à partir de ce rang, ce prix. */
  readonly step?: { readonly fromRank: number; readonly priceCents: number };
}

/**
 * **Un événement payant publié**, par les gestes de l'équipe seulement : un
 * brouillon prêt, son paiement réglé pour la carte, son tarif à
 * {@link PRICE_CENTS} (et sa marche), puis la publication — que la société
 * ait un compte prêt (`linkAccount`) est vérifié à ce moment-là.
 */
export async function sellingEvent(
  ctx: E2eContext,
  legalEntityId: string,
  image: string,
  { capacity, policy = "refund", step }: SellingOptions,
): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, { capacity });
  await put(ctx, event.id, "payment", {
    version: READY,
    vatRatePercent: 5.5,
    holdMinutes: HOLD_MINUTES,
    latePaymentPolicy: policy,
    paymentMethods: ["card"],
    cardAccount: E2E_CARD_ACCOUNT,
  }).expect(204);
  await priced(ctx, event, step);
  await move(ctx, event.id, "publish", (await read(ctx, event.id)).version).expect(204);
  return event;
}

/** Le tarif passe à {@link PRICE_CENTS}, tel que l'écran le renvoie ; puis sa marche, s'il en a une. */
async function priced(ctx: E2eContext, event: ReadyEvent, step: SellingOptions["step"]) {
  const { version, ticketTypes } = await read(ctx, event.id);
  await put(ctx, event.id, "ticket-types", {
    version,
    ticketTypes: ticketTypes.map((type) => ({ ...resent(type), priceCents: PRICE_CENTS })),
  }).expect(204);
  if (step !== undefined) {
    await put(ctx, event.id, `ticket-types/${event.ticketTypeId}/price-steps`, {
      version: version + 1,
      steps: [{ fromRank: step.fromRank, fromAt: null, priceCents: step.priceCents }],
      manualPriceCents: null,
    }).expect(204);
  }
}

/** De quoi vendre : le compte de carte des e2e, rattaché à la société, et ses CGV publiées. */
export async function linkAccount(ctx: E2eContext, legalEntityId: string): Promise<void> {
  await ctx
    .asSub("staff-e2e")
    .put(`/payment/admin/card-accounts/${E2E_CARD_ACCOUNT}/entities/${legalEntityId}`)
    .expect(204);
  await publishSalesTerms(ctx, legalEntityId);
}

/** Les CGV de la société, écrites et publiées ; déjà publiées, rien ne bouge. */
export async function publishSalesTerms(ctx: E2eContext, legalEntityId: string): Promise<void> {
  const admin = ctx.asSub("staff-e2e");
  const { texts } = jsonBody<FolieEventLegalTextsView>(
    await admin.get(`${EVENT_ROOT}/legal`).expect(200),
  );
  const held = texts.find(({ company }) => company?.id === legalEntityId);
  if (held?.published != null) {
    return;
  }
  const path = `${EVENT_ROOT}/legal/sales-terms/${legalEntityId}`;
  const version = held?.version ?? 0;
  await admin
    .put(path)
    .send({
      version,
      title: { fr: "Conditions générales de vente" },
      articles: [{ heading: { fr: "Objet" }, body: { fr: "Les présentes régissent la vente." } }],
    })
    .expect(204);
  await admin
    .post(`${path}/publish`)
    .send({ version: version + 1 })
    .expect(204);
}

/** La case cochée, sur ce que la sélection montre maintenant. */
export async function ticked(ctx: E2eContext, { id, secret }: Opened): Promise<void> {
  const { terms } = jsonBody<FolieEventSelectionView>(
    await ctx
      .http()
      .get(`${SELECTIONS}/${id}`)
      .set("x-lfc-client-ip", nextIp())
      .set(SECRET_HEADER, secret)
      .expect(200),
  );
  await ctx
    .http()
    .put(`${SELECTIONS}/${id}/terms`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, secret)
    .send({ versionId: terms?.versionId, entryPrint: terms?.entryPrint })
    .expect(204);
}

/** L'adresse de facturation d'Ana, une particulière : chaque achat payant a sa facture. */
export const ANA_BILLING = {
  line1: "3 rue des Arcs",
  postalCode: "73700",
  city: "Bourg-Saint-Maurice",
  countryCode: "FR",
} as const;

/** Ouvre une sélection, y donne l'adresse de facturation d'Ana, et coche la case. */
export async function opened(ctx: E2eContext, event: ReadyEvent): Promise<Opened> {
  const response = await ctx
    .http()
    .post(SELECTIONS)
    .set("x-lfc-client-ip", nextIp())
    .send({
      eventSlug: event.slug,
      email: nextEmail("acheteur"),
      name: "Ana Lopez",
      language: "fr",
      secret: newSecret(),
    })
    .expect(201);
  const selection = jsonBody<Opened>(response);
  await billed(ctx, selection).expect(204);
  await ticked(ctx, selection);
  return selection;
}

export function billed(
  ctx: E2eContext,
  selection: Opened,
  billing: Readonly<Record<string, string | null>> = ANA_BILLING,
): request.Test {
  return ctx
    .http()
    .put(`${SELECTIONS}/${selection.id}/billing`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, selection.secret)
    .send(billing);
}

export function hold(
  ctx: E2eContext,
  event: ReadyEvent,
  selection: Opened,
  count: number,
): request.Test {
  return ctx
    .http()
    .post(`${SELECTIONS}/${selection.id}/lines`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, selection.secret)
    .send({ sessionId: event.sessionId, lines: [{ ticketTypeId: event.ticketTypeId, count }] });
}

export function pay(ctx: E2eContext, selection: Opened, secret = selection.secret): request.Test {
  return ctx
    .http()
    .post(`${SELECTIONS}/${selection.id}/pay`)
    .set("x-lfc-client-ip", nextIp())
    .set(SECRET_HEADER, secret);
}

/** Ouvre, garde, paie : la commande et l'intention qui l'encaissera. */
export async function paying(ctx: E2eContext, event: ReadyEvent, count: number): Promise<Paying> {
  const selection = await opened(ctx, event);
  await hold(ctx, event, selection, count).expect(202);
  const { purchaseId, collection } = jsonBody<{
    purchaseId: string;
    collection: { token: string };
  }>(await pay(ctx, selection).expect(200));
  return { ...selection, purchaseId, providerRef: collection.token.replace(/_secret$/u, "") };
}

export async function settled(ctx: E2eContext, buyer: Paying): Promise<void> {
  await cardPaid(ctx, buyer.providerRef);
}

export function sweep(ctx: E2eContext) {
  return ctx.http().post(SWEEP).set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN);
}

/** Au-delà de l'échéance du paiement : le balayage annulera l'intention. */
export function pastPaying(clock: FixedClock): void {
  clock.set(new Date(clock.now().getTime() + (HOLD_MINUTES + PAYING_GRACE_MINUTES) * MINUTE_MS));
}

/** Les places que la jauge DOIT compter : billets valides ou entrés, gardes `held` ou `paying`. */
export async function owed(ctx: E2eContext, sessionId: string): Promise<number> {
  const tickets = await ctx.prisma.folieEventTicket.count({
    where: { sessionId, state: { in: ["valid", "used"] } },
  });
  const holds = await ctx.prisma.folieEventSeatHold.aggregate({
    where: { sessionId, state: { in: ["held", "paying"] } },
    _sum: { count: true },
  });
  return tickets + (holds._sum.count ?? 0);
}

export function provider(ctx: E2eContext) {
  return e2eCardProviders(ctx).provider;
}
