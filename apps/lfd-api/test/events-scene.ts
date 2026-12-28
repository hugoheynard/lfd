import type {
  CreateEventSupplierPayload,
  EventCreated,
  EventSupplierCreated,
} from "@lfd/backoffice-contracts";

import { CompanyStatus, DeferredTerm } from "../src/platform/database/client/client.js";
import { E2E_STAFF_SUB, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

/** Un événement créé par la route, d'un jour ou de plusieurs. */
export async function createEvent(
  ctx: E2eContext,
  date = serviceDay(10),
  endDate = date,
): Promise<string> {
  const response = await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/events")
    .set(INTENT_KEY, freshIntent())
    .send({ name: "Salon", date, endDate })
    .expect(201);
  return jsonBody<EventCreated>(response).id;
}

/** Dit par la route quelle entité organise l'événement. */
export async function setOrganizer(
  ctx: E2eContext,
  eventId: string,
  organizerId: string | null,
): Promise<void> {
  await ctx
    .asSub(E2E_STAFF_SUB)
    .patch(`/admin/events/${eventId}`)
    .send({ organizerId })
    .expect(204);
}

/** Un client actif et son acheteur ; `onAccount` : un crédit accordé. */
export async function seedCustomer(
  ctx: E2eContext,
  options: { readonly onAccount?: boolean; readonly formeJuridique?: string } = {},
): Promise<{ readonly companyId: string; readonly buyerUserId: string }> {
  const company = await createCompany(ctx.prisma, {
    status: CompanyStatus.active,
    raisonSociale: "OTVI SAS",
    enseigne: "Office du tourisme",
  });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: {
      grantedTerms: options.onAccount === true ? [DeferredTerm.monthly] : [],
      ...(options.formeJuridique === undefined ? {} : { formeJuridique: options.formeJuridique }),
    },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|${company.id}` });
  await attachTo(ctx.prisma, buyer.id, company.id);
  return { companyId: company.id, buyerUserId: buyer.id };
}

/** Un compte que son payeur dit « maison », actif, et son acheteur. */
export async function seedHouse(
  ctx: E2eContext,
): Promise<{ readonly companyId: string; readonly buyerUserId: string }> {
  const who = await seedCustomer(ctx);
  await ctx
    .asSub(E2E_STAFF_SUB)
    .put(`/admin/companies/${who.companyId}/in-house`)
    .set(INTENT_KEY, freshIntent())
    .send({ inHouse: true })
    .expect(204);
  return who;
}

/** Un fournisseur créé par la route ; rend son identifiant. */
export async function createSupplier(
  ctx: E2eContext,
  payload: CreateEventSupplierPayload,
): Promise<string> {
  const response = await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/event-suppliers")
    .set(INTENT_KEY, freshIntent())
    .send(payload)
    .expect(201);
  return jsonBody<EventSupplierCreated>(response).id;
}
