/**
 * E2E de la **feuille de tournée en PDF** — Livraison → Tournées, « Imprimer ».
 *
 * Ce que seul l'e2e prouve : la route, sa surface (`delivery_rounds`), les
 * en-têtes servis, et les lectures réelles — arrêts vivants de la livraison,
 * feuilles du commerce par son canal — assemblées dans l'ordre de composition.
 */
import { Buffer } from "node:buffer";

import type { StaffRole } from "@lfd/backoffice-contracts";

import {
  DeliveryNote,
  type DeliveryNoteSource,
} from "../src/lafoliecoffee/delivery-notes/domain/entities/delivery-note.js";
import { DeliveryNoteRepository } from "../src/lafoliecoffee/delivery-notes/domain/ports/delivery-note.repository.js";
import { ORDER_TERMS } from "../src/lafoliecoffee/delivery-notes/domain/value-objects/__tests__/delivery-note-terms.fixture.js";
import { pdfPages } from "../src/platform/pdf/__tests__/pdf-text.js";
import {
  addVehicle,
  ADMIN_VERIFIER_OVERRIDE,
  admin,
  assign,
  forgetCustomer,
  openRound,
  ROUNDS,
  seedDelivery,
} from "./delivery-rounds-scene.js";
import { dayRoundsDossierFileName } from "../src/delivery/domain/services/day-rounds-dossier-pdf.js";
import { bootstrapE2e, serviceDay, type E2eContext } from "./e2e-harness.js";

const DAY = serviceDay();

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  forgetCustomer();
});

/** Un membre du staff d'un rôle donné — une vraie fiche, le jeton EST son `sub`. */
async function asRole(role: StaffRole): Promise<ReturnType<E2eContext["asSub"]>> {
  const sub = `staff-${role}`;
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: role,
      email: `${role}@lfc.test`,
      role,
      status: "active",
      auth0Id: sub,
    },
  });
  return ctx.asSub(sub);
}

/** Le BL-1 prévu d'une commande, comme à l'arrêt du plan — par le domaine. */
async function planNote(order: { readonly id: string; readonly reference: string }) {
  const source: DeliveryNoteSource = {
    orderId: order.id,
    orderNumber: order.reference,
    terms: ORDER_TERMS,
    lines: [
      {
        sku: "VIE-001-1",
        productName: "Croissant",
        unitPriceMillicents: 95_000,
        vatRate: 5.5,
        quantity: 5,
        saleUnit: "piece" as const,
        lineTotalCents: 4_750,
        unitPriceTtcCents: null,
        lineTotalTtcCents: null,
        pickupDiscountEligible: true,
      },
    ],
  };
  const note = DeliveryNote.planFromOrder(`dn_${order.id}`, source, new Date(0));
  await ctx.app.get(DeliveryNoteRepository).saveNew(note);
  return note.toState().number;
}

describe("GET /admin/delivery/rounds/:roundId/round.pdf", () => {
  it("sert le PDF de la tournée, arrêts dans l'ordre, « Arrêt i/N »", async () => {
    const round = await openRound(ctx, DAY, await addVehicle(ctx, "Kangoo blanc"));
    const first = await seedDelivery(ctx, DAY);
    const second = await seedDelivery(ctx, DAY);
    await assign(ctx, DAY, round, second.id);
    await assign(ctx, DAY, round, first.id);

    const response = await admin(ctx)
      .get(`${ROUNDS}/${round}/round.pdf`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          callback(null, Buffer.concat(chunks));
        });
      })
      .expect(200);

    expect(response.headers["content-type"]).toContain("application/pdf");
    expect(response.headers["content-disposition"]).toContain("attachment");
    const body: unknown = response.body;
    if (!(body instanceof Uint8Array)) {
      throw new TypeError("le corps servi n'est pas binaire");
    }
    const text = pdfPages(Buffer.from(body)).join("\n");
    expect(text).toContain("Kangoo blanc");
    // Depuis la refonte (6d2872044), le rang est une pastille : l'ordre se lit
    // à celui des références.
    expect(text).toContain("2 arrêts");
    const positions = [`Commande ${second.reference}`, `Commande ${first.reference}`].map((part) =>
      text.indexOf(part),
    );
    expect(positions.every((at) => at >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("répond 404 pour une tournée inconnue", async () => {
    await admin(ctx).get(`${ROUNDS}/inconnue/round.pdf`).expect(404);
  });

  it("refuse le support, qui n'a pas `delivery_rounds` (403)", async () => {
    const round = await openRound(ctx, DAY, await addVehicle(ctx, "Kangoo"));
    const support = await asRole("support");
    await support.get(`${ROUNDS}/${round}/round.pdf`).expect(403);
  });
});

describe("GET /admin/delivery/rounds/day/:day/dossier.pdf", () => {
  it("sert le dossier du jour : répartition, feuilles, livraison non placée", async () => {
    const round = await openRound(ctx, DAY, await addVehicle(ctx, "Kangoo blanc"));
    const placed = await seedDelivery(ctx, DAY);
    const loose = await seedDelivery(ctx, DAY);
    await assign(ctx, DAY, round, placed.id);
    // Le BL de la commande placée (2026-10-26) ; la non placée n'en a pas encore.
    const placedNote = await planNote(placed);

    const response = await admin(ctx)
      .get(`${ROUNDS}/day/${DAY}/dossier.pdf`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          callback(null, Buffer.concat(chunks));
        });
      })
      .expect(200);

    expect(response.headers["content-type"]).toContain("application/pdf");
    expect(response.headers["content-disposition"]).toContain(
      `filename="${dayRoundsDossierFileName(DAY)}"`,
    );
    expect(response.headers["content-disposition"]).toContain(
      `filename*=UTF-8''${dayRoundsDossierFileName(DAY)}`,
    );
    expect(dayRoundsDossierFileName(DAY)).toMatch(
      /^dossier-de-livraison-du-\d{1,2}-[a-z]+-\d{4}\.pdf$/u,
    );
    const body: unknown = response.body;
    if (!(body instanceof Uint8Array)) {
      throw new TypeError("le corps servi n'est pas binaire");
    }
    const pages = pdfPages(Buffer.from(body));
    expect(pages[0]).toContain("Répartition des tournées");
    expect(pages[0]).toContain(loose.reference);
    expect(pages.join("\n")).toContain("Kangoo blanc · passage 1");
    expect(pages.join("\n")).toContain(`Commande ${placed.reference} · ${placedNote}`);
    expect(pages.join("\n")).not.toContain(`BL-${loose.reference.slice("ORD-".length)}`);
  });

  it("refuse un jour mal formé (400)", async () => {
    await admin(ctx).get(`${ROUNDS}/day/demain/dossier.pdf`).expect(400);
  });

  it("refuse le support, qui n'a pas `delivery_rounds` (403)", async () => {
    const support = await asRole("support");
    await support.get(`${ROUNDS}/day/${DAY}/dossier.pdf`).expect(403);
  });
});
