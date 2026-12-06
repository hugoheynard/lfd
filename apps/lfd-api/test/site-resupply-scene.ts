import type { ResupplyTarget, SiteResuppliesView } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * L'heure d'arrivée qu'une visée porte à l'envoi (plan de l'heure du
 * réassort, H-D2) : une heure du jour pour « pour demain », aucune pour « au
 * plus tôt ». Une heure, pas une date : elle ne vieillit pas.
 */
export function arrivalFor(target: ResupplyTarget): string | null {
  return target === "tomorrow" ? "06:30" : null;
}

/**
 * Le geste du comptoir pour envoyer un réassort, par ses vraies routes (lot
 * R1c) : chaque ligne s'ajoute à la demande en cours de la visée, puis la
 * demande part sous la version relue. Le `POST` d'un seul tenant qu'on
 * employait avant est retiré au lot R1d (2026-10-21).
 */
export async function counterSends(
  agent: request.Agent,
  siteId: string,
  target: ResupplyTarget,
  lines: readonly { readonly sku: string; readonly quantity: number }[],
): Promise<{ readonly id: string; readonly sent: request.Response }> {
  let id = "";
  for (const line of lines) {
    const added = await agent
      .post(`/admin/site-resupplies/sites/${siteId}/drafts/${target}/lines`)
      .set(INTENT_KEY, freshIntent())
      .send(line)
      .expect(201);
    id = jsonBody<{ id: string }>(added).id;
  }
  const view = jsonBody<SiteResuppliesView>(
    await agent.get(`/admin/site-resupplies/sites/${siteId}`).expect(200),
  );
  const version = view.drafts.find((draft) => draft.id === id)?.version ?? 0;
  const sent = await agent
    .post(`/admin/site-resupplies/sites/${siteId}/${id}/send`)
    .send({ version, arrivalBy: arrivalFor(target) });
  return { id, sent };
}

/** Le même geste, attendu réussi ; rend l'identifiant du réassort envoyé. */
export async function counterSent(
  agent: request.Agent,
  siteId: string,
  target: ResupplyTarget,
  lines: readonly { readonly sku: string; readonly quantity: number }[],
): Promise<string> {
  const { id, sent } = await counterSends(agent, siteId, target, lines);
  expect(sent.status).toBe(204);
  return id;
}

/**
 * Le Labo, servi sur place (ni transfert ni tournée) — écrit par Prisma faute
 * de route de création de point dans le harnais du fournil.
 */
export async function seedLabo(ctx: E2eContext): Promise<string> {
  const labo = await ctx.prisma.site.create({
    data: {
      label: "Le Labo",
      ligne1: "1 place",
      codePostal: "73150",
      ville: "Val",
      pays: "France",
      supply: "on_site",
    },
    select: { id: true },
  });
  return labo.id;
}
