import type { EventCreated } from "@lfd/backoffice-contracts";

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
