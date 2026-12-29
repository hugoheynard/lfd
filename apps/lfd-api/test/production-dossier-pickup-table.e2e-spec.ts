/**
 * E2E du **tableau des retraits particuliers** (décidé par Hugo le
 * 2026-12-19, `documentation/fournil/dossier-prod-du-jour.md`) : au format
 * `table`, une commande de particulier en retrait sort du dossier en une
 * ligne de tableau, sans fiche ni BL — et ni le tirage ni l'e-mail
 * n'attendent son BL. Seul le mailer est doublé.
 */
import { Buffer } from "node:buffer";

import { MAILER } from "../src/mail/templates/mailer.tokens.js";
import { ON_PRODUCTION_DAY_CLOSED } from "../src/lafoliecoffee/orders/application/handlers/on-production-day-closed.handler.js";
import { pdfPages } from "../src/platform/pdf/__tests__/pdf-text.js";
import {
  ProductionDisplaySettings,
  ProductionDisplaySettingsRepository,
} from "../src/production/shared/print/index.js";
import type { E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import {
  CROISSANT,
  MEMBER,
  SERVICE_DAY,
  STAFF,
  bootstrapProductionDay,
  closePlan,
  place,
  relayGate,
  releaseRelay,
} from "./production-day-fixture.js";

const ROUTE = `/admin/production/batch/${SERVICE_DAY}/dossier.pdf`;

const sent: { readonly template: string }[] = [];
const recordingMailer = {
  enabled: true,
  send: (args: { readonly template: string }): Promise<{ providerId: null }> => {
    sent.push(args);
    return Promise.resolve({ providerId: null });
  },
};

let ctx: E2eContext;
let issued: string[];

beforeAll(async () => {
  ({ ctx, issued } = await bootstrapProductionDay([{ token: MAILER, value: recordingMailer }]));
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  relayGate.open = true;
  await ctx.reset();
  await createUser(ctx.prisma, { auth0Sub: MEMBER });
  sent.splice(0);
});

/** La maison range les retraits particuliers en tableau. */
async function houseLayout(layout: "sheets" | "table" | "table_and_notes"): Promise<void> {
  await ctx.app.get(ProductionDisplaySettingsRepository).save(
    ProductionDisplaySettings.of({
      showSubcategories: false,
      grouping: "shelf",
      dossierPublicPickupLayout: layout,
    }),
    new Date(),
    { staffUserId: "staff-e2e-settings", name: null },
  );
}

/** Tire le dossier (ou un extrait) ; rend le nom du fichier et le texte des pages. */
async function dossier(
  query = "",
): Promise<{ readonly fileName: string; readonly pages: readonly string[] }> {
  const response = await ctx
    .asSub(STAFF)
    .get(`${ROUTE}${query}`)
    .buffer()
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const body = Buffer.isBuffer(response.body) ? response.body : Buffer.alloc(0);
  return {
    fileName: String(response.headers["content-disposition"] ?? ""),
    pages: pdfPages(body).map((page) => page.replace(/\s+/gu, " ")),
  };
}

/**
 * L'arrêt, sans que le commerce ne fasse jamais naître les BL. Le relais est
 * retenu le temps d'écarter sa livraison, et vidé avant : un passage déjà en
 * vol la prendrait aussi.
 *
 * Régression : le relais partait seul après l'arrêt et créait parfois le BL
 * avant qu'on l'écarte (CI du 2026-12-21).
 */
async function closeWithoutDeliveryNotes(): Promise<void> {
  await ctx.drain();
  relayGate.open = false;
  await closePlan(ctx);
  await ctx.prisma.outboxDelivery.updateMany({
    where: { subscriber: ON_PRODUCTION_DAY_CLOSED, deliveredAt: null },
    data: { deliveredAt: new Date() },
  });
  await releaseRelay(ctx);
}

describe("le dossier arrêté au format tableau", () => {
  it("range le particulier en retrait au tableau, sans fiche ni BL, sans attendre son BL", async () => {
    await houseLayout("table");
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closeWithoutDeliveryNotes();

    const { pages, fileName } = await dossier();

    const table = pages.find((page) => page.includes("retraits particuliers")) ?? "";
    expect(table).toContain("Camille Durand");
    expect(table).toContain("Payé en ligne");
    expect(table).toContain("Croissant ×12");
    expect(pages.some((page) => page.includes("Fiche de commande"))).toBe(false);
    expect(fileName).not.toContain("-extrait");
    expect(await ctx.prisma.deliveryNote.count()).toBe(0);
  });

  it("au format « tableau et BL », attend le BL, puis l'imprime derrière le tableau", async () => {
    await houseLayout("table_and_notes");
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closePlan(ctx);
    await ctx.drain();

    const { pages, fileName } = await dossier();

    const table = pages.findIndex((page) => page.includes("retraits particuliers"));
    const notes = pages.flatMap((page, index) => (/BL-\d+-1/u.test(page) ? [index] : []));
    expect(table).toBeGreaterThanOrEqual(0);
    expect(notes).toHaveLength(2);
    expect(notes.every((index) => index > table)).toBe(true);
    expect(pages.some((page) => page.includes("Fiche de commande"))).toBe(false);
    expect(fileName).not.toContain("-extrait");
  });

  it("au format « tableau et BL », le dit quand le BL n'est pas encore né (409)", async () => {
    await houseLayout("table_and_notes");
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closeWithoutDeliveryNotes();

    await ctx.asSub(STAFF).get(ROUTE).expect(409);
  });

  it("au format fiches, le même dossier attend le BL et le dit (409)", async () => {
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closeWithoutDeliveryNotes();

    await ctx.asSub(STAFF).get(ROUTE).expect(409);
  });

  it("un tirage qui force les fiches est un extrait, jamais rangé", async () => {
    await houseLayout("table");
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closePlan(ctx);
    await ctx.drain();

    const forced = await dossier("?layout=sheets");
    expect(forced.fileName).toContain("-extrait");
    expect(forced.pages.some((page) => page.includes("Fiche de commande"))).toBe(true);
    expect(forced.pages.some((page) => page.includes("retraits particuliers"))).toBe(false);

    const whole = await dossier();
    expect(whole.pages.some((page) => page.includes("retraits particuliers"))).toBe(true);
    expect(whole.pages.some((page) => page.includes("Fiche de commande"))).toBe(false);
  });

  it("refuse (400) un format inconnu", async () => {
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closePlan(ctx);
    await ctx.drain();

    await ctx.asSub(STAFF).get(`${ROUTE}?layout=grid`).expect(400);
  });

  it("l'e-mail part sans attendre le BL d'une commande du tableau", async () => {
    await ctx
      .asSub(STAFF)
      .post("/admin/production/settings/dossier-recipients")
      .send({ kind: "external", email: "paul@fournil.test", firstName: "Paul" })
      .expect(201);
    await houseLayout("table");
    await place(ctx, issued, [{ sku: CROISSANT, quantity: 12 }]);
    await closeWithoutDeliveryNotes();

    expect(sent.filter((mail) => mail.template === "staff.production-dossier")).toHaveLength(1);
    expect(await ctx.prisma.deliveryNote.count()).toBe(0);
  });
});
