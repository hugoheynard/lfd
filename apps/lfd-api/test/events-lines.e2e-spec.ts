/**
 * E2E **les lignes d'une commande d'événement**.
 *
 * Ce que seuls le vrai SQL et le vrai câblage prouvent :
 * - le verrou de l'événement : de deux enregistrements partis de la même
 *   révision, un seul passe ;
 * - l'unité de vente lue au vrai catalogue, et un produit retiré depuis ;
 * - une ligne retirée reste en base ; modifier la commande n'y touche pas ;
 * - les `CHECK` de forme, et le mur `events:write`.
 *
 * Doublée : la signature du jeton staff.
 */
import type {
  EventArticleView,
  EventLinePayload,
  EventLineView,
  EventDetailView,
  EventOrderCreated,
  EventOrderPayload,
  EventOrderView,
} from "@lfd/backoffice-contracts";

import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { createEvent, createSupplier } from "./events-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const ROUTE = "/admin/events";
const READER_ROLE = {
  key: "lecteur-lignes-evenement",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;
const BUFFET: EventOrderPayload = {
  name: "Buffet",
  day: serviceDay(10),
  time: "17:30",
  fulfillment: {
    method: "delivery",
    address: {
      label: "",
      ligne1: "12 rue des Pistes",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
    },
  },
};

let ctx: E2eContext;
let eventId: string;
let orderId: string;
let workshop: string;
let article: EventArticleView;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  eventId = await createEvent(ctx);
  await admin()
    .put(`${ROUTE}/${eventId}/contact`)
    .send({ name: "Mme Roy", phone: null, email: null })
    .expect(204);
  orderId = await addOrder();
  workshop = await createSupplier(ctx, { name: "LFC", kind: "workshop", account: null });
  article = await pieceArticle();
});

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

async function addOrder(): Promise<string> {
  const response = await admin()
    .post(`${ROUTE}/${eventId}/orders`)
    .set(INTENT_KEY, freshIntent())
    .send(BUFFET)
    .expect(201);
  return jsonBody<EventOrderCreated>(response).id;
}

async function pieceArticle(): Promise<EventArticleView> {
  const articles = jsonBody<EventArticleView[]>(
    await admin().get("/admin/event-articles").expect(200),
  );
  const found = articles.find(({ saleUnit }) => saleUnit === "piece");
  if (found === undefined) {
    throw new Error("le catalogue de test ne vend rien à la pièce");
  }
  return found;
}

function line(over: Partial<EventLinePayload> = {}): EventLinePayload {
  return {
    id: null,
    section: null,
    label: "Plateau",
    sku: null,
    quantity: 2,
    unit: null,
    note: null,
    incomplete: false,
    supplierId: null,
    ...over,
  };
}

const articleLine = (over: Partial<EventLinePayload> = {}) =>
  line({ label: article.name, sku: article.sku, supplierId: workshop, ...over });

/** La ligne relue, telle que l'écran la renvoie. */
function resent(view: EventLineView, over: Partial<EventLinePayload> = {}): EventLinePayload {
  const { saleUnit: _saleUnit, supplierName: _supplierName, ...payload } = view;
  return { ...payload, ...over };
}

function put(
  lines: readonly EventLinePayload[],
  expectedRevision: number,
  options: {
    readonly order?: string;
    readonly key?: string;
    readonly agent?: ReturnType<typeof admin>;
  } = {},
) {
  const { order = orderId, key = freshIntent(), agent = admin() } = options;
  return agent
    .put(`${ROUTE}/${eventId}/orders/${order}/lines`)
    .set(INTENT_KEY, key)
    .send({ expectedRevision, lines });
}

async function reread(id = orderId): Promise<EventOrderView> {
  const event = jsonBody<EventDetailView>(await admin().get(`${ROUTE}/${eventId}`).expect(200));
  const order = event.orders.find((candidate) => candidate.id === id);
  if (order === undefined) {
    throw new Error(`commande ${id} absente du détail`);
  }
  return order;
}

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

describe("enregistrer les lignes", () => {
  it("se relisent dans l'ordre, avec l'unité du catalogue et le nom d'aujourd'hui", async () => {
    expect(await reread()).toMatchObject({ lines: [], linesRevision: 0 });
    await put(
      [articleLine({ section: "Pains", unit: "ignorée" }), line({ note: " froid " })],
      0,
    ).expect(204);
    await admin()
      .put(`/admin/event-suppliers/${workshop}`)
      .send({ name: "Atelier LFC", account: null })
      .expect(204);

    const { lines, linesRevision } = await reread();
    expect(linesRevision).toBe(1);
    expect(lines).toEqual([
      {
        ...articleLine({ section: "Pains" }),
        id: expect.any(String) as string,
        saleUnit: "piece",
        supplierName: "Atelier LFC",
      },
      {
        ...line({ note: "froid", unit: "pièce" }),
        id: expect.any(String) as string,
        saleUnit: null,
        supplierName: null,
      },
    ]);
  });

  it("retire sans effacer, réordonne, et n'écrit que ce qui change", async () => {
    await put([line({ label: "A" }), line({ label: "B" }), line({ label: "C" })], 0).expect(204);
    const [a, b, c] = (await reread()).lines;
    if (a === undefined || b === undefined || c === undefined) {
      throw new Error("trois lignes attendues");
    }
    await put([resent(c), resent(a), line({ label: "D" })], 1).expect(204);
    expect((await reread()).lines.map(({ label }) => label)).toEqual(["C", "A", "D"]);
    const retired = await ctx.prisma.eventLine.findUniqueOrThrow({ where: { id: b.id } });
    expect(retired).toMatchObject({ label: "B", updatedBy: E2E_STAFF_ID });
    expect(retired.archivedAt).not.toBeNull();
    expect(codeOf(await put([resent(b)], 2).expect(404))).toBe("events.line.not_found");
  });

  it("🔴 deux enregistrements de la même révision : un seul passe", async () => {
    const answers = await Promise.all([
      put([line({ label: "La mienne" })], 0),
      put([line({ label: "La sienne" })], 0),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
    const refused = answers.find(({ status }) => status === 409);
    expect(refused && codeOf(refused)).toBe("events.line.outdated");
    expect(await reread()).toMatchObject({ linesRevision: 1, lines: [{}] });
    expect(await ctx.prisma.eventLine.count()).toBe(1);
  });

  it("rejouée avec sa clé, rend son succès sans rien réécrire", async () => {
    const key = freshIntent();
    await put([line()], 0, { key }).expect(204);
    await put([line()], 0, { key }).expect(204);
    expect(await ctx.prisma.eventLine.count()).toBe(1);
    await admin()
      .put(`${ROUTE}/${eventId}/orders/${orderId}/lines`)
      .send({ expectedRevision: 1, lines: [] })
      .expect(400);
  });

  it("modifier la commande garde ses lignes et leur révision", async () => {
    await put([line()], 0).expect(204);
    await admin()
      .put(`${ROUTE}/${eventId}/orders/${orderId}`)
      .send({ ...BUFFET, name: "Dîner" })
      .expect(204);
    expect(await reread()).toMatchObject({
      name: "Dîner",
      linesRevision: 1,
      lines: [{ label: "Plateau" }],
    });
  });

  it("🔴 un produit retiré du catalogue ne bloque pas les autres lignes", async () => {
    await put([articleLine(), line()], 0).expect(204);
    const [bread, tray] = (await reread()).lines;
    if (bread === undefined || tray === undefined) {
      throw new Error("deux lignes attendues");
    }
    await ctx.prisma.catalogItem.updateMany({ data: { withdrawnAt: new Date() } });
    await put([resent(bread, { quantity: 80 }), resent(tray)], 1).expect(204);
    expect((await reread()).lines[0]).toMatchObject({ quantity: 80, saleUnit: "piece" });
    const added = await put([resent(bread), resent(tray), articleLine()], 2).expect(404);
    expect(codeOf(added)).toBe("events.line.article_not_found");
  });

  it("un fournisseur archivé reste sur sa ligne et ne se choisit plus", async () => {
    const kitchen = await createSupplier(ctx, { name: "Cuisine", kind: "external", account: null });
    await put([line({ supplierId: kitchen })], 0).expect(204);
    await admin().delete(`/admin/event-suppliers/${kitchen}`).expect(204);
    const [cooked] = (await reread()).lines;
    if (cooked === undefined) {
      throw new Error("une ligne attendue");
    }
    await put([resent(cooked, { quantity: 9 })], 1).expect(204);
    expect((await reread()).lines[0]).toMatchObject({ quantity: 9, supplierName: "Cuisine" });
    const added = await put([line({ supplierId: kitchen })], 2).expect(409);
    expect(codeOf(added)).toBe("events.line.supplier_archived");
  });
});

describe("les refus", () => {
  it("🔴 la ligne d'une autre commande, sans rien écrire", async () => {
    const other = await addOrder();
    await put([line()], 0, { order: other }).expect(204);
    const [theirs] = (await reread(other)).lines;
    if (theirs === undefined) {
      throw new Error("une ligne attendue");
    }
    expect(codeOf(await put([resent(theirs)], 0).expect(404))).toBe("events.line.not_found");
    expect((await reread(other)).lines).toHaveLength(1);
    expect((await reread()).linesRevision).toBe(0);
  });

  it("un produit hors de l'atelier, un libellé vide, une commande retirée", async () => {
    const kitchen = await createSupplier(ctx, { name: "Cuisine", kind: "external", account: null });
    for (const supplierId of [null, kitchen]) {
      const refused = await put([articleLine({ supplierId })], 0).expect(409);
      expect(codeOf(refused)).toBe("events.line.article_supplier");
    }
    await put([line({ label: " " })], 0).expect(400);
    await put([line({ quantity: 0 })], 0).expect(400);
    await admin().delete(`${ROUTE}/${eventId}/orders/${orderId}`).expect(204);
    await put([line()], 0).expect(404);
    expect(await ctx.prisma.eventLine.count()).toBe(0);
  });

  it("un lecteur des événements lit les produits, et n'enregistre pas (403)", async () => {
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const { agent } = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await agent.get("/admin/event-articles").expect(200);
    await put([line()], 0, { agent }).expect(403);
  });

  it("🔴 la base refuse une ligne incohérente, même écrite en direct", async () => {
    await put([articleLine(), line()], 0).expect(204);
    const [bread, tray] = (await reread()).lines;
    if (bread === undefined || tray === undefined) {
      throw new Error("deux lignes attendues");
    }
    for (const [id, data, constraint] of [
      [bread.id, { supplierId: null }, /event_line_article_shape/u],
      [bread.id, { sku: " " }, /event_line_article_shape/u],
      [bread.id, { unit: "pièce" }, /event_line_article_shape/u],
      [bread.id, { saleUnit: null }, /event_line_article_shape/u],
      [tray.id, { unit: null }, /event_line_article_shape/u],
      [tray.id, { quantity: 0 }, /event_line_quantity_positive/u],
      [tray.id, { label: " " }, /event_line_label_present/u],
    ] as const) {
      await expect(ctx.prisma.eventLine.update({ where: { id }, data })).rejects.toThrow(
        constraint,
      );
    }
  });
});
