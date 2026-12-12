/**
 * E2E des **lectures de la facture libre** (`plan-facture-libre.md`, § 2.7) :
 * l'aperçu (le calcul de l'émission, sans rien écrire), la liste des
 * factures libres et de leurs avoirs, le détail d'une facture, la
 * recherche des acheteurs ponctuels — et le mur des droits.
 *
 * Ce que seul le vrai SQL prouve : la liste lit ses pièces dans
 * `manual_invoice` puis leurs têtes au bloc, filtrées en base ; une facture
 * de bons n'y paraît pas ; l'aperçu et la facture émise tombent au centime.
 */
import { instantToLocal } from "@lfd/contracts";

import { InvoiceFontsUnavailableError } from "../src/invoicing/documents/domain/errors/invoice-document-errors.js";
import {
  InvoiceFontSource,
  type InvoicePdfFonts,
} from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ROUTE = "/admin/accounting/manual-invoices";
const BUYERS = "/admin/accounting/one-off-buyers";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

/** Le rendu PDF suit l'émission en tâche de fond ; il n'est pas le sujet ici. */
class NoFonts extends InvoiceFontSource {
  load(): Promise<InvoicePdfFonts> {
    return Promise.reject(new InvoiceFontsUnavailableError("fonts (suite lectures)", null));
  }
}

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

const CALCULATION = {
  activityId: "btob-sales-pf",
  entries: [
    {
      kind: "line",
      line: {
        label: "Coffret",
        quantityThousandths: 2_000,
        unitPriceMillicents: 2_000_000,
        vatRate: 20,
      },
    },
  ],
  documentDiscount: { kind: "percent", basisPoints: 1_000 },
};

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
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

async function issue(entityId: string): Promise<string> {
  const response = await staff()
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...CALCULATION,
      legalEntityId: entityId,
      buyer: { kind: "one_off", buyer: PRO },
      deliveredOn: instantToLocal(new Date()).day,
      payment: { choice: "transfer" },
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

describe("l'aperçu", () => {
  it("rend les totaux que l'émission fige, sans rien écrire", async () => {
    const entityId = await setUpEntity(staff);
    const invoicesBefore = await ctx.prisma.invoice.count();

    const preview = jsonBody<{ totalCents: number; taxableBaseCents: number }>(
      await staff().post(`${ROUTE}/preview`).send(CALCULATION).expect(200),
    );

    expect(preview).toMatchObject({ taxableBaseCents: 3_600, totalCents: 4_320 });
    await expect(ctx.prisma.invoice.count()).resolves.toBe(invoicesBefore);
    const id = await issue(entityId);
    await expect(ctx.prisma.invoice.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
      totalTtcCents: preview.totalCents,
    });
  });

  it("oppose le refus nommé du calcul (400)", async () => {
    const response = await staff()
      .post(`${ROUTE}/preview`)
      .send({ ...CALCULATION, documentDiscount: { kind: "percent", basisPoints: 0 } })
      .expect(400);
    expect(jsonBody<{ code: string }>(response).code).toMatch(/^accounting\.manual_invoice/u);
  });
});

describe("la liste, le détail, la recherche d'acheteur", () => {
  it("liste la facture et son avoir, rend son détail, et retrouve l'acheteur ponctuel", async () => {
    const entityId = await setUpEntity(staff);
    const id = await issue(entityId);
    await staff()
      .post(`${ROUTE}/${id}/credit-notes`)
      .set(INTENT_KEY, freshIntent())
      .send({ amountCents: 1_000, reason: "Geste commercial" })
      .expect(201);

    const list = jsonBody<{ invoices: { id: string; buyerId: string }[] }>(
      await staff().get(ROUTE).query({ legalEntityId: entityId }).expect(200),
    );
    expect(list.invoices).toEqual([
      expect.objectContaining({
        id,
        buyerName: "Traiteur Martin",
        buyerKind: "one_off_business",
        activity: { id: "btob-sales-pf", name: "BTOB - ventes PF" },
        totalTtcCents: 4_320,
        creditNotes: [expect.objectContaining({ totalTtcCents: 1_000 })],
        remainingCreditableCents: 3_320,
      }),
    ]);
    const buyerId = list.invoices[0]?.buyerId ?? "";
    const byBuyer = jsonBody<{ invoices: unknown[] }>(
      await staff().get(ROUTE).query({ buyerId: "autre" }).expect(200),
    );
    expect(byBuyer.invoices).toEqual([]);

    const detail = jsonBody<{ calculation: { totalCents: number }; deliveryPeriod: unknown }>(
      await staff().get(`${ROUTE}/${id}`).expect(200),
    );
    expect(detail.calculation.totalCents).toBe(4_320);
    expect(detail.deliveryPeriod).not.toBeNull();

    const found = jsonBody<{ buyers: { id: string }[] }>(
      await staff().get(BUYERS).query({ q: "traiteur" }).expect(200),
    );
    expect(found.buyers.map((buyer) => buyer.id)).toEqual([buyerId]);
  });

  it("répond 404 pour une pièce qui n'est pas une facture libre", async () => {
    await staff().get(`${ROUTE}/inconnue`).expect(404);
  });
});

describe("le mur des droits", () => {
  it("refuse la liste, l'aperçu et la recherche sans manual_invoices (403)", async () => {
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
    const outsider = ctx.asSub("staff-communication");

    await outsider.get(ROUTE).expect(403);
    await outsider.post(`${ROUTE}/preview`).send(CALCULATION).expect(403);
    await outsider.get(BUYERS).query({ q: "x" }).expect(403);
  });
});
