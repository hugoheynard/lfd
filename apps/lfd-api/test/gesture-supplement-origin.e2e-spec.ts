/**
 * E2E des **gestes commerciaux déjà écrits sur un complément**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`, § 4) :
 * ORD-788 sur ORD-548, tant qu'ils ne sont pas ramenés sur le bon
 * (`gesture-supplement-move.e2e-spec.ts`) ; ce spec tient ce qu'ils ne doivent plus
 * faire croire.
 *
 * - le livré d'articles que le complément porte ne se remonte pas, ni par
 *   « Corriger le livré », ni par la revue ; une autre ligne se corrige ;
 * - les volumes comptent ces articles UNE fois, sous-comptes compris ; un
 *   complément d'articles en plus compte ;
 * - la facture ne bouge pas ;
 * - le bon, la fiche et la liste disent où ils sont, jamais « non livré ».
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import type { AdminOrdersPage, AdminOrderView } from "@lfd/contracts";

import { CustomerVolumeReader } from "../src/lafoliecoffee/pricing/domain/ports/customer-volume.reader.js";
import { SkuVolumeReader } from "../src/lafoliecoffee/pricing/domain/ports/sku-volume.reader.js";
import { CompanyFollowAspect } from "../src/platform/database/client/client.js";
import {
  approve,
  CROISSANT,
  previewOf,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import {
  invoiceOf,
  proposeReview,
  reviewPreviewOf,
  supplementNoteText,
} from "./delivered-review-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createCompany } from "./factories.js";
import { legacyGestureOrder } from "./legacy-gesture-order-scene.js";
import { BAGUETTE_ARTISANE, PAIN_AU_CHOCOLAT } from "./substitution-scene.js";

const ON_SUPPLEMENT = "delivery_notes.correction.on_gesture_supplement";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/** 10 croissants et 4 pains au chocolat, dont 6 croissants partis en geste sur un complément. */
async function gesturedOrder(extras: readonly object[] = []) {
  const members = await team(ctx);
  const origin = await remittedAccountOrder(ctx, 10, [{ sku: PAIN_AU_CHOCOLAT, quantity: 4 }]);
  const supplement = await legacyGestureOrder(ctx, origin.id, members, { quantity: 6 });
  if (extras.length > 0) {
    const proposalId = await proposeReview(members.author.agent, origin.id, { extras });
    await approve(ctx, members.approver.agent, proposalId);
  }
  return { ...members, origin, supplement };
}

describe("le livré d'articles déjà sur un complément de geste", () => {
  it("🔴 ne se remonte pas par la revue, qui nomme la quantité, l'article et la commande", async () => {
    const { author, origin, supplement } = await gesturedOrder();

    const review = await reviewPreviewOf(author.agent, origin.id, {
      corrections: [{ sku: CROISSANT, delivered: 10 }],
    });

    expect(review).toMatchObject({ kind: "refused", code: ON_SUPPLEMENT });
    expect(review.kind === "refused" ? review.message : "").toContain(
      `6 × Croissant sont déjà sur ${supplement.number}, en geste commercial`,
    );
  });

  it("une autre ligne se corrige", async () => {
    const { author, approver, origin } = await gesturedOrder();

    const proposalId = await proposeReview(author.agent, origin.id, {
      corrections: [{ sku: PAIN_AU_CHOCOLAT, delivered: 3 }],
    });
    await approve(ctx, approver.agent, proposalId);

    const lines = await ctx.prisma.deliveryNoteLine.findMany({
      where: { note: { orderId: origin.id } },
      orderBy: { id: "asc" },
    });
    expect(lines.map((line) => [line.sku, line.quantity])).toEqual([
      [CROISSANT, 4],
      [PAIN_AU_CHOCOLAT, 3],
    ]);
  });

  it("🔴 la facture de la commande et de son complément reste celle du geste", async () => {
    const { origin, supplement } = await gesturedOrder();
    const { categories } = await invoiceOf(ctx, origin.id, [origin.id, supplement.id]);
    const { lines } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
      include: { lines: true },
    });
    const ordered = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);

    // 6 croissants à 2,00 € repassent à 1,00 € : 6,00 € HT de moins, rien d'autre.
    expect(categories.reduce((sum, one) => sum + one.taxableBaseCents, 0)).toBe(ordered - 600);
  });
});

describe("les volumes", () => {
  const window = () => ({ from: new Date(daysAgo(30)), to: new Date(daysAgo(-1)) });

  /** Régression : le complément d'ORD-548 comptait ses 50 pains une seconde fois. */
  it("🔴 un geste commercial ne compte pas ses articles deux fois ; un article en plus compte", async () => {
    const { origin } = await gesturedOrder([{ sku: BAGUETTE_ARTISANE, quantity: 2 }]);
    const { companyId } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });
    const skus = [CROISSANT, PAIN_AU_CHOCOLAT, BAGUETTE_ARTISANE];
    const expected = new Map([
      [CROISSANT, 10],
      [PAIN_AU_CHOCOLAT, 4],
      [BAGUETTE_ARTISANE, 2],
    ]);

    const customers = ctx.app.get(CustomerVolumeReader);
    expect(await customers.volumesFor(companyId ?? "", skus, window())).toEqual(expected);
    expect(await ctx.app.get(SkuVolumeReader).volumesFor(skus, window())).toEqual(expected);
  });

  it("🔴 ni dans le volume engagé d'un principal que ce compte suit", async () => {
    const { origin } = await gesturedOrder();
    const { companyId } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });
    const principal = await createCompany(ctx.prisma);
    await ctx.prisma.company.update({
      where: { id: companyId ?? "" },
      data: { parentCompanyId: principal.id },
    });
    await ctx.prisma.companyFollow.create({
      data: {
        companyId: companyId ?? "",
        parentId: principal.id,
        aspect: CompanyFollowAspect.pricing,
        validFrom: new Date(daysAgo(60)),
      },
    });

    const committed = await ctx.app
      .get(CustomerVolumeReader)
      .committedVolumesFor(principal.id, [CROISSANT], window());

    expect(committed.get(CROISSANT)).toBe(10);
  });
});

describe("les mots", () => {
  it("🔴 le bon, la fiche et la liste disent le geste et sa commande, jamais « non livré »", async () => {
    const { origin, supplement } = await gesturedOrder();
    const staff = ctx.asSub(E2E_STAFF_SUB);

    const paper = await supplementNoteText(ctx, origin.id);
    expect(paper).toMatch(
      new RegExp(`En geste commercial : 6 × .*, voir ${supplement.number}`, "u"),
    );
    expect(paper).not.toContain("Non livré");

    const sheet = jsonBody<AdminOrderView>(
      await staff.get(`/admin/orders/${origin.id}`).expect(200),
    );
    expect(sheet.adjustments).toMatchObject({
      role: "origin",
      corrections: [
        {
          articles: [
            {
              sku: CROISSANT,
              ordered: 10,
              delivered: 4,
              gestures: [{ orderId: supplement.id, orderNumber: supplement.number, quantity: 6 }],
            },
          ],
        },
      ],
    });

    const page = jsonBody<AdminOrdersPage>(await staff.get("/admin/orders").expect(200));
    expect(page.rows.map((row) => [row.id, row.gestureOnOrderNumber ?? null])).toEqual(
      expect.arrayContaining([
        [supplement.id, origin.orderNumber],
        [origin.id, null],
      ]),
    );
  });
});

describe("« Corriger le livré »", () => {
  it("🔴 refuse aussi de reprendre les articles du complément", async () => {
    const members = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 10);
    await legacyGestureOrder(ctx, origin.id, members, { quantity: 6 });

    expect(await previewOf(members.author.agent, origin.id, 10)).toMatchObject({
      kind: "refused",
      code: ON_SUPPLEMENT,
    });
  });
});
