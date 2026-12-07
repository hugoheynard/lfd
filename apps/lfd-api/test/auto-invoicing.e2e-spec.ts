/**
 * E2E de **l'émission automatique des factures, un réglage par entité**
 * (`documentation/comptabilite/facturation/facture-emise.md`, « Le moment »).
 *
 * Ce que seul le vrai SQL prouve : une entité sans réglage est éteinte et le
 * passage de 23h55 ne lui tente rien ; allumée par la route, la clôture dont
 * l'émission tombe après l'allumage part, pas celles d'avant ; allumée après
 * 23h55, le passage horaire suivant ne rattrape pas la clôture ; la lecture de
 * l'écran ; les droits ; la collision de deux premières bascules.
 *
 * 🔴 Aucun courriel ne part : le mailer est un double qui enregistre.
 *
 * Aucune date absolue : le mois est le PRÉCÉDENT du jour du test, l'horloge
 * FIXE est posée relativement à lui. ⚠️ Mandats, retraits, plancher, droits :
 * écrits par Prisma, même dette que `collection-returns-scene.ts`.
 */
import type { AutoInvoicingView } from "@lfd/backoffice-contracts";

import { EntityInvoicingSettingsRepository } from "../src/lafoliecoffee/accounting/domain/ports/entity-invoicing-settings.repository.js";
import { AutoInvoicingChangedConcurrentlyError } from "../src/lafoliecoffee/accounting/domain/errors/entity-invoicing-settings-errors.js";
import { invoicingMomentOf } from "../src/lafoliecoffee/accounting/domain/services/invoicing-closures.js";
import { StatementMonth } from "../src/lafoliecoffee/accounting/domain/value-objects/statement-month.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import {
  invoicedPayer,
  readerStaff,
  servedBeforeClosure,
  setUpEntity,
  stubAdminVerifier,
} from "./collection-returns-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const MINUTE_MS = 60 * 1000;
const ENTITIES = "/admin/accounting/legal-entities";
const SCREEN = "/admin/accounting/auto-invoicing";
const OWNER = "auto-owner";

const recordingMailer = {
  enabled: true,
  send: (): Promise<{ providerId: null }> => Promise.resolve({ providerId: null }),
};

const clock = new FixedClock(new Date());
let ctx: E2eContext;
/** La clôture du mois PRÉCÉDENT le jour du test, et celle d'avant. */
let closesAt: Date;
let earlierClosesAt: Date;
/** 23h55 la veille de `closesAt`, heure de Paris. */
let issuableFrom: Date;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MAILER, value: recordingMailer },
      { token: Clock, value: clock },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const month = StatementMonth.containing(new Date(daysAgo(0))).previous();
  closesAt = month.cycle().closesAt;
  earlierClosesAt = month.cycle().startsAt;
  issuableFrom = invoicingMomentOf(closesAt);
  // Dix minutes avant l'émission de la clôture.
  clock.set(new Date(issuableFrom.getTime() - 10 * MINUTE_MS));
  // Le plancher remonte au mois d'avant : sans le réglage, la clôture
  // d'avant serait à rattraper.
  const floorAt = month.previous().cycle().startsAt;
  await ctx.prisma.collectionFloor.create({ data: { id: true, floorAt } });
  await ctx.prisma.invoicingFloor.create({ data: { id: true, floorAt } });
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

/** Une entité complète, un payeur avec un bon avant chacune des deux clôtures. */
async function scene(): Promise<{ readonly entityId: string; readonly payerId: string }> {
  const entityId = await setUpEntity(staff);
  const payerId = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub: OWNER });
  await servedBeforeClosure(ctx, OWNER, payerId, earlierClosesAt);
  return { entityId, payerId };
}

function toggle(entityId: string, enabled: boolean, sub = "staff-e2e") {
  return ctx
    .asSub(sub)
    .put(`${ENTITIES}/${entityId}/auto-invoicing`)
    .set(INTENT_KEY, freshIntent())
    .send({ enabled });
}

/** Le cron de 23h55 : la facture seule. */
async function invoicePass(): Promise<{ readonly runs: readonly unknown[] }> {
  const response = await ctx
    .http()
    .post("/admin/accounting/monthly-invoices/autopilot")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  await ctx.drain();
  return jsonBody<{ readonly runs: readonly unknown[] }>(response);
}

/** Le passage horaire du lot, qui appelle aussi l'émission. */
async function hourlyPass(): Promise<{ readonly invoiceRuns: readonly unknown[] }> {
  const response = await ctx
    .http()
    .post("/admin/accounting/collection/autopilot")
    .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
    .expect(200);
  await ctx.drain();
  return jsonBody<{ readonly invoiceRuns: readonly unknown[] }>(response);
}

describe("le passage de 23h55 lit le réglage de l'entité", () => {
  it("éteinte (aucune ligne) : rien n'est tenté, rien n'est émis ni rangé", async () => {
    await scene();
    clock.set(new Date(issuableFrom.getTime() + 2 * MINUTE_MS));

    expect((await invoicePass()).runs).toEqual([]);
    expect(await ctx.prisma.invoice.count()).toBe(0);
    expect(await ctx.prisma.invoiceAutopilotRun.count()).toBe(0);
    expect(await ctx.prisma.entityInvoicingSettings.count()).toBe(0);
  });

  it("allumée avant 23h55 : la clôture suivante part, pas la clôture d'avant restée au bouton", async () => {
    const { entityId, payerId } = await scene();
    await toggle(entityId, true).expect(204);
    clock.set(new Date(issuableFrom.getTime() + 2 * MINUTE_MS));

    const report = await invoicePass();

    expect(report.runs).toEqual([
      { legalEntityId: entityId, periodClosesAt: closesAt.toISOString(), outcome: "issued" },
    ]);
    const runs = await ctx.prisma.invoiceAutopilotRun.findMany({
      select: { periodClosesAt: true },
    });
    expect(runs.map((run) => run.periodClosesAt)).toEqual([closesAt]);
    expect(await ctx.prisma.invoice.count({ where: { payerCompanyId: payerId } })).toBe(1);
  });

  it("allumée après 23h55 : le passage horaire d'après minuit ne rattrape pas la clôture", async () => {
    const { entityId } = await scene();
    clock.set(new Date(issuableFrom.getTime() + MINUTE_MS));
    await toggle(entityId, true).expect(204);
    clock.set(new Date(closesAt.getTime() + 15 * MINUTE_MS));

    expect((await hourlyPass()).invoiceRuns).toEqual([]);
    expect(await ctx.prisma.invoice.count()).toBe(0);
    expect(await ctx.prisma.invoiceAutopilotRun.count()).toBe(0);
  });

  it("éteinte à 23h50 : l'émission de 23h55 n'a pas lieu", async () => {
    const { entityId } = await scene();
    await toggle(entityId, true).expect(204);
    clock.set(new Date(issuableFrom.getTime() - 5 * MINUTE_MS));
    await toggle(entityId, false).expect(204);
    clock.set(new Date(issuableFrom.getTime() + 2 * MINUTE_MS));

    expect((await invoicePass()).runs).toEqual([]);
    expect(await ctx.prisma.invoice.count()).toBe(0);
  });
});

describe("le réglage à l'écran", () => {
  it("se lit par entité, se bascule par la route, et chaque bascule est un fait", async () => {
    const { entityId } = await scene();

    const before = jsonBody<AutoInvoicingView>(await staff().get(SCREEN).expect(200));
    expect(before.entities).toEqual([
      {
        legalEntityId: entityId,
        name: "La Folie Douce",
        autoInvoicingSince: null,
        nextInvoicingAt: issuableFrom.toISOString(),
      },
    ]);

    await toggle(entityId, true).expect(204);
    const after = jsonBody<AutoInvoicingView>(await staff().get(SCREEN).expect(200));
    expect(after.entities[0]?.autoInvoicingSince).toBe(clock.now().toISOString());

    await toggle(entityId, false).expect(204);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: entityId, type: { startsWith: "legal_entity.auto_invoicing" } },
      orderBy: { occurredAt: "asc" },
      select: { type: true, payload: true, actorType: true },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "legal_entity.auto_invoicing_enabled",
      "legal_entity.auto_invoicing_disabled",
    ]);
    expect(facts[0]?.payload).toMatchObject({ since: clock.now().toISOString() });
  });

  it("rallumer un réglage allumé ne bouge pas l'instant d'allumage, et n'écrit aucun fait", async () => {
    const { entityId } = await scene();
    await toggle(entityId, true).expect(204);
    const first = clock.now();
    clock.set(new Date(first.getTime() + MINUTE_MS));

    await toggle(entityId, true).expect(204);

    const row = await ctx.prisma.entityInvoicingSettings.findUniqueOrThrow({
      where: { legalEntityId: entityId },
    });
    expect(row.autoInvoicingSince).toEqual(first);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "legal_entity.auto_invoicing_enabled" },
      }),
    ).toBe(1);
  });

  it("sans clé d'intention : 400 ; entité inconnue : 404", async () => {
    await staff().put(`${ENTITIES}/inconnue/auto-invoicing`).send({ enabled: true }).expect(400);
    await toggle("inconnue", true).expect(404);
  });

  it("la lecture de la comptabilité ne bascule pas (403) ; sans droit, rien ne se lit (403)", async () => {
    const { entityId } = await scene();
    await readerStaff(ctx, "compta-lecture", "read");
    await readerStaff(ctx, "sans-droit", null);

    await ctx.asSub("compta-lecture").get(SCREEN).expect(200);
    await toggle(entityId, true, "compta-lecture").expect(403);
    await ctx.asSub("sans-droit").get(SCREEN).expect(403);
    expect(await ctx.prisma.entityInvoicingSettings.count()).toBe(0);
  });
});

describe("deux bascules qui se croisent", () => {
  it("deux premières bascules sur une entité sans ligne : la seconde est refusée en 409 nommé", async () => {
    const { entityId } = await scene();
    const repository = ctx.app.get(EntityInvoicingSettingsRepository);
    const first = await repository.load(entityId);
    const second = await repository.load(entityId);
    first.enableAutoInvoicing(clock.now());
    second.enableAutoInvoicing(clock.now());

    await repository.save(first);

    await expect(repository.save(second)).rejects.toThrow(AutoInvoicingChangedConcurrentlyError);
    await expect(repository.save(second)).rejects.toThrow(
      "Le réglage de la facturation automatique vient d'être changé par quelqu'un d'autre.",
    );
  });

  it("une bascule sur une version dépassée est refusée, l'état de l'autre reste", async () => {
    const { entityId } = await scene();
    await toggle(entityId, true).expect(204);
    const repository = ctx.app.get(EntityInvoicingSettingsRepository);
    const stale = await repository.load(entityId);
    await toggle(entityId, false).expect(204);
    stale.disableAutoInvoicing();

    await expect(repository.save(stale)).rejects.toThrow(AutoInvoicingChangedConcurrentlyError);
    const row = await ctx.prisma.entityInvoicingSettings.findUniqueOrThrow({
      where: { legalEntityId: entityId },
    });
    expect(row).toMatchObject({ autoInvoicingSince: null, version: 2 });
  });
});
