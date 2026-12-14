/**
 * E2E — **le multiple de commande, de la fiche au rayon**
 * (`documentation/catalogue/plan-multiple-de-commande.md`, X1, X2).
 *
 * Ce que seul ce niveau prouve : la route des options du commerce accepte
 * l'ancien payload ET le multiple, le référentiel refuse un minimum hors du
 * multiple, et le multiple traverse le fil v20 jusqu'à `catalog_items` puis au
 * rayon, résolu pour qui regarde.
 */
import type { ShopCatalogueView, ShopItemView } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { OutboxRelayTrigger } from "../src/platform/outbox/outbox-relay-trigger.js";
import {
  activateFiche,
  aDraftFiche,
  relayAll,
  SILENT_TRIGGER,
  type Fiche,
} from "./catalog-facts-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

const PRODUCTS = "/pim/catalogue/products";
const MULTIPLES = { pro: 12, public: 6 };

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: OutboxRelayTrigger, value: SILENT_TRIGGER },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = (): ReturnType<E2eContext["http"]> => ctx.asSub(E2E_STAFF_SUB);

interface VariantDetail {
  readonly id: string;
  readonly isDefault: boolean;
  readonly minQuantities: { readonly pro: number | null; readonly public: number | null };
  readonly orderMultiples: { readonly pro: number | null; readonly public: number | null };
}

async function variants(fiche: Fiche): Promise<readonly VariantDetail[]> {
  return jsonBody<{ variants: VariantDetail[] }>(
    await staff().get(`${PRODUCTS}/${fiche.id}`).expect(200),
  ).variants;
}

async function defaultVariantId(fiche: Fiche): Promise<string> {
  return (await variants(fiche)).find((variant) => variant.isDefault)?.id ?? "";
}

function setOptions(fiche: Fiche, variantId: string, payload: Record<string, unknown>) {
  return staff().put(`${PRODUCTS}/${fiche.id}/variants/${variantId}/min-quantities`).send(payload);
}

const NONE = { pro: null, public: null };

async function approve(fiches: readonly Fiche[]): Promise<void> {
  await staff()
    .post("/admin/catalog/review/approve")
    .send({ skus: fiches.map((fiche) => fiche.variantSku), audiences: ["pro", "public"] })
    .expect(204);
}

async function shopItem(fiche: Fiche, query = ""): Promise<ShopItemView | undefined> {
  const view = jsonBody<ShopCatalogueView>(
    await ctx.http().get(`/shop/catalogue${query}`).expect(200),
  );
  return view.items.find((item) => item.sku === fiche.variantSku);
}

describe("le multiple de commande au référentiel", () => {
  it("s'enregistre avec les minimums, se relit au détail et se journalise", async () => {
    const fiche = await aDraftFiche(staff, "Pain lobster");
    const variantId = await defaultVariantId(fiche);

    await setOptions(fiche, variantId, {
      minQuantities: { pro: 24, public: null },
      orderMultiples: MULTIPLES,
    }).expect(200);

    expect((await variants(fiche))[0]).toMatchObject({
      minQuantities: { pro: 24, public: null },
      orderMultiples: MULTIPLES,
    });
    await ctx.drain();
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: fiche.id, type: "product.min_quantities_changed" },
      select: { payload: true },
    });
    expect(facts[0]?.payload).toMatchObject({ orderMultiples: { from: NONE, to: MULTIPLES } });
  });

  it("l'ancien payload, sans multiples, passe et ne les efface pas", async () => {
    const fiche = await aDraftFiche(staff, "Pain burger");
    const variantId = await defaultVariantId(fiche);
    await setOptions(fiche, variantId, { minQuantities: NONE, orderMultiples: MULTIPLES }).expect(
      200,
    );

    await setOptions(fiche, variantId, { minQuantities: { pro: 36, public: 12 } }).expect(200);

    expect((await variants(fiche))[0]?.orderMultiples).toEqual(MULTIPLES);
  });

  it("refuse un minimum hors du multiple (400) et un multiple de 1 (400)", async () => {
    const fiche = await aDraftFiche(staff, "Pain bao");
    const variantId = await defaultVariantId(fiche);

    await setOptions(fiche, variantId, {
      minQuantities: { pro: 15, public: null },
      orderMultiples: MULTIPLES,
    }).expect(400);
    await setOptions(fiche, variantId, {
      minQuantities: NONE,
      orderMultiples: { pro: 1, public: null },
    }).expect(400);

    expect((await variants(fiche))[0]?.orderMultiples).toEqual(NONE);
  });
});

describe("le multiple de commande au commerce", () => {
  it("traverse le fil jusqu'au miroir, puis au rayon résolu pour qui regarde", async () => {
    const fiche = await aDraftFiche(staff, "Pain hot-dog");
    await setOptions(fiche, await defaultVariantId(fiche), {
      minQuantities: NONE,
      orderMultiples: MULTIPLES,
    }).expect(200);
    await activateFiche(staff, fiche, "both");

    await relayAll(ctx);
    await approve([fiche]);

    const mirrored = await ctx.prisma.catalogItem.findUnique({
      where: { sku: fiche.variantSku },
      select: { proOrderMultiple: true, publicOrderMultiple: true },
    });
    expect(mirrored).toEqual({ proOrderMultiple: 12, publicOrderMultiple: 6 });
    expect((await shopItem(fiche))?.orderMultiple).toBe(6);
    expect((await shopItem(fiche, "?audience=pro"))?.orderMultiple).toBe(12);
  });
});
