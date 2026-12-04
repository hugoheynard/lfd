/**
 * E2E — **la conversion des factures v1, depuis le back-office** (plan
 * `documentation/comptabilite/facturation/plan-conversion-au-back-office.md`,
 * § 4, lot K1).
 *
 * Les deux pièces v1 de la scène (l'une archivée, l'autre sans document)
 * passent par les routes : le droit, l'interrupteur, le calendrier (horloge
 * fixée la veille d'une clôture), l'essai propre, la preuve refaite, la
 * course entre deux conversions et le rejeu d'une clé. Le commerce
 * injoignable a sa suite (`invoicing-v1-conversion-calendar.e2e-spec.ts`).
 * Aucune date absolue : tout part de la clôture du mois de la scène.
 */
import { CustomerDocumentStore } from "../src/platform/storage/customer-document-store.js";
import {
  DAY_MS,
  clock,
  closesAt,
  ctx,
  staff,
  useInvoicingCompareScene,
} from "./invoicing-compare-scene.js";
import { twoLegacyPieces, WITH_DOCUMENT, WITHOUT_DOCUMENT } from "./invoicing-convert-v1-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { staffWith } from "./operations-at-commerce-scene.js";

useInvoicingCompareScene();

const BASE = "/admin/accounting/v1-conversion";
const HOUR_MS = 60 * 60 * 1000;

/** Le lendemain de la clôture, 6 h UTC : hors de toute fenêtre d'émission. */
function permitted(): Date {
  return new Date(closesAt.getTime() + DAY_MS + 6 * HOUR_MS);
}

interface Refusal {
  readonly code: string;
}

async function open(): Promise<void> {
  await staff().post(`${BASE}/window`).set(INTENT_KEY, freshIntent()).expect(204);
}

async function dryRun(): Promise<void> {
  await staff().post(`${BASE}/dry-runs`).expect(204);
}

function convert(key = freshIntent()) {
  return staff().post(`${BASE}/conversions`).set(INTENT_KEY, key);
}

async function bodyVersions(): Promise<number[]> {
  const rows = await ctx.prisma.invoice.findMany({
    where: { id: { in: [WITH_DOCUMENT, WITHOUT_DOCUMENT] } },
    orderBy: { id: "asc" },
    select: { bodyVersion: true },
  });
  return rows.map((row) => row.bodyVersion);
}

async function convertedFacts(): Promise<number> {
  return ctx.prisma.activityEvent.count({ where: { type: "invoice.body_converted" } });
}

/** Les pièces semées, l'horloge hors fenêtre, la conversion ouverte et essayée. */
async function readyToConvert(): Promise<void> {
  await twoLegacyPieces();
  clock.set(permitted());
  await open();
  await dryRun();
}

describe("la conversion des factures v1 — le droit et les refus", () => {
  it("refuse sans le droit de conversion (403), même avec la comptabilité", async () => {
    const sub = await staffWith(ctx, "comptable", [
      { resource: "b2b_accounting", action: "write" },
    ]);

    await ctx.asSub(sub).get(BASE).expect(403);
    await ctx.asSub(sub).post(`${BASE}/window`).set(INTENT_KEY, freshIntent()).expect(403);
    await ctx.asSub(sub).post(`${BASE}/dry-runs`).expect(403);
    await ctx.asSub(sub).post(`${BASE}/conversions`).set(INTENT_KEY, freshIntent()).expect(403);
  });

  it("fermée : 409 nommé, rien n'est converti", async () => {
    await twoLegacyPieces();
    clock.set(permitted());

    const refused = await convert().expect(409);

    expect(jsonBody<Refusal>(refused).code).toBe("accounting.invoice.v1_conversion_closed");
    expect(await bodyVersions()).toEqual([1, 1]);
  });

  it("la veille d'une clôture à 22 h : 409 avec l'heure de réouverture", async () => {
    await twoLegacyPieces();
    // La clôture de la scène est à minuit, heure de Paris : deux heures avant,
    // 22 h la veille, est dans la fenêtre d'émission.
    clock.set(new Date(closesAt.getTime() - 2 * HOUR_MS));
    await open();
    await dryRun();

    const refused = await convert().expect(409);

    expect(jsonBody<Refusal>(refused).code).toBe(
      "accounting.invoice.v1_conversion_forbidden_window",
    );
    expect(await bodyVersions()).toEqual([1, 1]);
  });

  it("sans essai depuis l'ouverture : 409", async () => {
    await twoLegacyPieces();
    clock.set(permitted());
    await dryRun();
    await open();

    const refused = await convert().expect(409);

    expect(jsonBody<Refusal>(refused).code).toBe(
      "accounting.invoice.v1_conversion_no_clean_dry_run",
    );
  });
});

describe("la conversion des factures v1 — l'essai et la conversion", () => {
  it("l'essai prouve les pièces semées, garde son rapport, et ne touche aucune facture", async () => {
    await twoLegacyPieces();
    clock.set(permitted());
    const before = await ctx.prisma.invoice.findMany({ orderBy: { id: "asc" } });

    await dryRun();

    const state = jsonBody<{
      remainingPieces: number;
      lastDryRun: { clean: boolean; pieces: number; report: { level: string }[] };
    }>(await staff().get(BASE).expect(200));
    expect(state.remainingPieces).toBe(2);
    expect(state.lastDryRun.clean).toBe(true);
    expect(state.lastDryRun.pieces).toBe(2);
    expect(state.lastDryRun.report.map((row) => row.level).sort()).toEqual([
      "sans_document",
      "sha",
    ]);
    expect(await ctx.prisma.invoice.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    expect(await ctx.prisma.invoiceBodyConversion.count()).toBe(0);
  });

  it("convertit les deux pièces, document intact, un fait par pièce, et le journal se lit", async () => {
    await readyToConvert();
    const archived = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: WITH_DOCUMENT } });

    await convert().expect(204);

    expect(await bodyVersions()).toEqual([2, 2]);
    const after = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: WITH_DOCUMENT } });
    expect([after.documentKey, after.documentSha256]).toEqual([
      archived.documentKey,
      archived.documentSha256,
    ]);
    expect(await convertedFacts()).toBe(2);
    const journal = jsonBody<{
      total: number;
      entries: { invoiceId: string; proofLevel: string }[];
    }>(await staff().get(`${BASE}/journal`).expect(200));
    expect(journal.total).toBe(2);
    expect(journal.entries.map((entry) => [entry.invoiceId, entry.proofLevel]).sort()).toEqual([
      [WITH_DOCUMENT, "sha"],
      [WITHOUT_DOCUMENT, "sans_document"],
    ]);
    await expect(
      ctx.prisma.invoiceBodyConversion.deleteMany({ where: { invoiceId: WITH_DOCUMENT } }),
    ).rejects.toThrow(/invoice_body_conversion_append_only/u);
  });

  it("une pièce devenue non prouvée : rien n'est converti, et l'essai est effacé", async () => {
    await readyToConvert();
    const { documentKey } = await ctx.prisma.invoice.findUniqueOrThrow({
      where: { id: WITH_DOCUMENT },
    });
    await ctx.app.get(CustomerDocumentStore, { strict: false }).save(documentKey ?? "", {
      bytes: Buffer.from("%PDF-altéré"),
      contentType: "application/pdf",
    });

    const refused = await convert().expect(409);

    expect(jsonBody<Refusal>(refused).code).toBe("accounting.invoice.v1_conversion_unproven");
    expect(await bodyVersions()).toEqual([1, 1]);
    const state = jsonBody<{ lastDryRun: { clean: boolean } }>(await staff().get(BASE).expect(200));
    expect(state.lastDryRun.clean).toBe(false);
  });

  it("deux conversions en même temps : une seule convertit, l'autre est refusée", async () => {
    await readyToConvert();

    const statuses = (await Promise.all([convert(), convert()])).map((res) => res.status).sort();

    expect(statuses).toEqual([204, 409]);
    expect(await bodyVersions()).toEqual([2, 2]);
    expect(await convertedFacts()).toBe(2);
    expect(await ctx.prisma.invoiceBodyConversion.count()).toBe(2);
  });

  it("rejouée avec la même clé : la même réponse, une seule conversion", async () => {
    await readyToConvert();
    const key = freshIntent();

    await convert(key).expect(204);
    await convert(key).expect(204);

    expect(await convertedFacts()).toBe(2);
  });

  it("l'ouverture inscrit son fait, et son auteur", async () => {
    await twoLegacyPieces();
    clock.set(permitted());

    await open();

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "invoice.v1_conversion_opened" },
      select: { actorId: true },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.actorId).not.toBeNull();
  });
});
