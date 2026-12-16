/**
 * **La scène du complément constaté après coup** (`le-pointage-et-les-rattrapages.md` révisé par le § 36) — sur la scène du livré corrigé : une commande au
 * compte passée par le vrai chemin, remise par la commande du commerce (le
 * BL naît remis, le solde se pose), puis complétée par la vraie validation à
 * deux : une personne propose, une autre valide.
 */
import {
  type CreatedIdResponse,
  type DeliveredSupplementPreviewView,
  type DeliveredSupplementSeenView,
} from "@lfd/contracts";

import { Buffer } from "node:buffer";

import { pdfPages } from "../src/platform/pdf/__tests__/pdf-text.js";
import { BASE } from "./delivered-correction-scene.js";
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

type Agent = ReturnType<E2eContext["asSub"]>;

/** Une ligne du complément : des pièces, sauf mention. */
export interface SupplementLineSeed {
  readonly sku: string;
  readonly quantity: number;
}

/** L'aperçu du complément, tel que l'écran l'appelle. */
export async function supplementPreviewOf(
  agent: Agent,
  orderId: string,
  lines: readonly SupplementLineSeed[],
): Promise<DeliveredSupplementPreviewView> {
  return jsonBody<DeliveredSupplementPreviewView>(
    await agent.post(`${BASE}/orders/${orderId}/supplement/preview`).send({ lines }).expect(200),
  );
}

/** L'aperçu, puis la proposition avec le `seen` qu'il a montré. */
export async function proposeSupplement(
  agent: Agent,
  orderId: string,
  lines: readonly SupplementLineSeed[],
): Promise<{ readonly proposalId: string; readonly seen: DeliveredSupplementSeenView }> {
  const preview = await supplementPreviewOf(agent, orderId, lines);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/supplement/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({
      lines,
      reasonCode: "surplus_not_declared",
      reason: "deux de plus dans le sac",
      seen: preview.seen,
    })
    .expect(201);
  return { proposalId: jsonBody<CreatedIdResponse>(response).id, seen: preview.seen };
}

/** Ce que l'e2e lit d'une commande : sa marque, sa remise, son solde, son port. */
export function supplementStateOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      supply: true,
      status: true,
      handedOverAt: true,
      receivedOn: true,
      settledOn: true,
      billableTotalCents: true,
      billedCompanyId: true,
      companyId: true,
      placedByStaffId: true,
      deliveryOffered: true,
      deliveryFeeCents: true,
      discountCents: true,
      subtotalCents: true,
      totalCents: true,
      paymentStatus: true,
      requestedDeliveryDate: true,
      lines: { select: { sku: true, quantity: true, unitPriceMillicents: true } },
      deliveryNotes: { select: { rank: true, status: true, number: true } },
    },
  });
}

/**
 * Le texte du BL chiffré d'une commande, par la route de l'équipe : le bon
 * courant, ou la version figée `edition`.
 */
export async function clientNotePdfText(
  ctx: E2eContext,
  orderId: string,
  number: string,
  edition?: number,
): Promise<string> {
  const path =
    `/admin/orders/${orderId}/delivery-notes/${number}` +
    (edition === undefined ? "" : `/editions/${String(edition)}`) +
    "/client.pdf";
  const staff = ctx.asSub(E2E_STAFF_SUB);
  // Une version figée se lit ; le bon en vigueur s'imprime, et laisse sa trace.
  const response = await (edition === undefined ? staff.post(path) : staff.get(path))
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        callback(null, Buffer.concat(chunks));
      });
    })
    .expect(200);
  const body: unknown = response.body;
  return pdfPages(Buffer.isBuffer(body) ? body : Buffer.alloc(0)).join("\n");
}
