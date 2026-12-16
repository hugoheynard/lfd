import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { TEST_COLLECTION_MIN_BUSINESS_DAYS } from "../../src/lafoliecoffee/accounting/domain/services/collection-test-file.js";
import { businessDaysAfter } from "../../src/lafoliecoffee/accounting/domain/services/target2-calendar.js";
import {
  inHouseBuyer,
  inLastClosedMonth,
  internalOrder,
  runRecaps,
  seedNote,
} from "../in-house-recap-scene.js";
import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../../src/platform/database/client/client.js";
import { declareBins, depart, loadBin } from "../delivery-loading-scene.js";
import {
  addVehicle,
  assign,
  forgetCustomer,
  openRound,
  seedDelivery,
} from "../delivery-rounds-scene.js";
import { serviceDay } from "../e2e-harness.js";
import { attachTo, createCompany, createUser } from "../factories.js";
import { pickupSite, placeOrder } from "../order-factory.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";
import {
  ENTITIES,
  completeEntity,
  declaredEntity,
  entityDeclaration,
  invoicedWorld,
  mandatedCompany,
  png,
  today,
} from "./seeds.js";

const HTTP = "lafoliecoffee/accounting/http";
const HOUR_MS = 60 * 60 * 1000;

/** La comptabilité : entités, exports bancaires, lots, essais, virements, avis. */
export const ACCOUNTING_SCENARIOS: ScenarioSet = {
  [routeKey(`${HTTP}/admin-legal-entities.controller.ts`, "declare")]: () =>
    Promise.resolve({ sub: STAFF, path: ENTITIES, body: entityDeclaration() }),

  [routeKey("legal-entities/entity/http/admin-legal-entity-logo.controller.ts", "setLogo")]:
    async ({ ctx }) => {
      const id = await declaredEntity(ctx);
      return {
        sub: STAFF,
        path: `${ENTITIES}/${id}/logo`,
        files: [
          { field: "file", content: png(256, 256), filename: "logo.png", contentType: "image/png" },
        ],
      };
    },

  // Allumer l'émission automatique : rejouée, la bascule ne réécrit ni ne
  // journalise rien.
  [routeKey(`${HTTP}/admin-auto-invoicing.controller.ts`, "setAutoInvoicing")]: async ({ ctx }) => {
    const id = await declaredEntity(ctx);
    return { sub: STAFF, path: `${ENTITIES}/${id}/auto-invoicing`, body: { enabled: true } };
  },

  [routeKey(`${HTTP}/admin-account-bank-exports.controller.ts`, "export")]: async ({ ctx }) => {
    const entityId = await completeEntity(ctx);
    await mandatedCompany(ctx, entityId);
    return { sub: STAFF, path: `${ENTITIES}/${entityId}/account-exports` };
  },

  [routeKey(`${HTTP}/admin-mandate-bank-exports.controller.ts`, "export")]: async ({ ctx }) => {
    const entityId = await completeEntity(ctx);
    await mandatedCompany(ctx, entityId);
    return { sub: STAFF, path: `${ENTITIES}/${entityId}/mandate-exports`, body: {} };
  },

  [routeKey(`${HTTP}/admin-collection-tests.controller.ts`, "generate")]: async (world) => {
    const entityId = await completeEntity(world.ctx);
    const { companyId } = await mandatedCompany(world.ctx, entityId);
    await world.ctx
      .asSub(STAFF)
      .post("/admin/accounting/own-establishments")
      .send({ companyId })
      .expect(204);
    return {
      sub: STAFF,
      path: "/admin/accounting/collection-tests",
      body: {
        debtors: [{ companyId, amountCents: 100, sequence: "RCUR" }],
        remittance: null,
        requestedCollectionDay: businessDaysAfter(today(world), TEST_COLLECTION_MIN_BUSINESS_DAYS),
      },
    };
  },

  [routeKey(`${HTTP}/admin-collection-batches.controller.ts`, "constitute")]: async (world) => {
    const { entityId, closesAt } = await invoicedWorld(world);
    world.clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
    return {
      sub: STAFF,
      path: "/admin/accounting/collection/batches",
      body: { legalEntityId: entityId },
    };
  },

  // Le fichier préparé, pas encore envoyé : le rejeu rend le lot refait, sans
  // annuler celui-là pour en refaire un autre.
  [routeKey(`${HTTP}/admin-collection-closures.controller.ts`, "redo")]: async (world) => {
    const { entityId, closesAt } = await invoicedWorld(world);
    world.clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
    await world.ctx
      .asSub(STAFF)
      .post("/admin/accounting/collection/batches")
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(201);
    return {
      sub: STAFF,
      path: "/admin/accounting/collection/closures/redo",
      body: {
        legalEntityId: entityId,
        periodClosesAt: closesAt.toISOString(),
        notSentAttested: false,
      },
    };
  },

  // La clôture émise, émission automatique éteinte (le défaut) : ses e-mails
  // sont retenus. Le rejeu rend la même réponse sans redemander d'envoi.
  [routeKey(`${HTTP}/admin-collection-procedure.controller.ts`, "sendInvoiceNotices")]: async (
    world,
  ) => {
    const { entityId, closesAt } = await invoicedWorld(world);
    return {
      sub: STAFF,
      path: "/admin/accounting/collection-procedure/send-invoice-notices",
      body: { legalEntityId: entityId, periodClosesAt: closesAt.toISOString() },
    };
  },

  [routeKey(`${HTTP}/admin-issued-invoices.controller.ts`, "resendNotice")]: async (world) => {
    const { payerId } = await invoicedWorld(world);
    const invoice = await world.ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    return { sub: STAFF, path: `/admin/accounting/invoices/${invoice.id}/resend-notice` };
  },

  // Un devis de période rangé sur les bons du payeur, sous une empreinte qui
  // n'est plus la leur : le renvoi range une version 2 (QD5), et le rejeu
  // rend son identifiant sans en ranger une troisième.
  [routeKey(`${HTTP}/admin-period-quotes.controller.ts`, "resend")]: async (world) => {
    const { entityId, payerId, closesAt } = await invoicedWorld(world);
    const orders = await world.ctx.prisma.order.findMany({
      where: { companyId: payerId },
      select: { id: true },
    });
    const quoteId = "replay-period-quote";
    await world.ctx.prisma.periodQuote.create({
      data: {
        id: quoteId,
        number: "D-20261031-1",
        version: 1,
        legalEntityId: entityId,
        payerCompanyId: payerId,
        payerName: "Payeur du rejeu",
        periodStartsAt: new Date(closesAt.getTime() - 30 * 24 * HOUR_MS),
        periodClosesAt: closesAt,
        state: "awaiting",
        fingerprint: "0".repeat(64),
        totalTtcCents: 1,
        createdAt: closesAt,
        orders: { create: orders.map((order) => ({ orderId: order.id })) },
      },
    });
    return { sub: STAFF, path: `/admin/period-quotes/${quoteId}/resend` };
  },

  // Un payeur public, au virement, dont le numéro arrive sur le devis : la
  // clôture range un devis au lieu d'émettre ; « Engagement reçu » émet sa
  // facture, et le rejeu rend la même sans en émettre une seconde (QD6).
  [routeKey(`${HTTP}/admin-period-quotes.controller.ts`, "receiveCommitment")]: async (world) => {
    await invoicedWorld(world, async (entity, payer) => {
      const startsAt = new Date(world.clock.now().getTime() - 40 * 24 * HOUR_MS);
      await world.ctx.prisma.company.update({
        where: { id: payer },
        data: { formeJuridique: "public_state" },
      });
      await world.ctx.prisma.companyChorusRouting.create({
        data: {
          companyId: payer,
          commitmentRequired: true,
          serviceCodeRequired: false,
          defaultServiceCode: "",
          commitmentTiming: "on_period_quote",
          checkedOn: startsAt,
          checkedByStaffId: STAFF,
        },
      });
      await world.ctx.prisma.payerCollectionMeans.create({
        data: {
          id: `means_${payer}`,
          legalEntityId: entity,
          payerCompanyId: payer,
          effectiveFrom: startsAt,
          means: "bank_transfer",
          reason: "Organisme public : il règle par virement",
          createdAt: startsAt,
          createdByStaffId: STAFF,
        },
      });
    });
    const quote = await world.ctx.prisma.periodQuote.findFirstOrThrow({ select: { id: true } });
    return {
      sub: STAFF,
      path: `/admin/period-quotes/${quote.id}/commitment`,
      body: { number: "1300012345" },
    };
  },

  [routeKey(`${HTTP}/admin-bank-transfers.controller.ts`, "record")]: async (world) => {
    const { entityId, payerId } = await invoicedWorld(world, async (entity, payer) => {
      const startsAt = new Date(world.clock.now().getTime() - 40 * 24 * HOUR_MS);
      await world.ctx.prisma.payerCollectionMeans.create({
        data: {
          id: `means_${payer}`,
          legalEntityId: entity,
          payerCompanyId: payer,
          effectiveFrom: startsAt,
          means: "bank_transfer",
          reason: "Le client règle par virement, à sa demande écrite",
          createdAt: startsAt,
          createdByStaffId: STAFF,
        },
      });
    });
    const invoice = await world.ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    return {
      sub: STAFF,
      path: `${ENTITIES}/${entityId}/bank-transfers`,
      body: {
        amountCents: invoice.totalTtcCents,
        receivedOn: today(world),
        reference: invoice.number,
        invoiceIds: [invoice.id],
      },
    };
  },

  // Réémettre un récapitulatif maison : le rejeu rend le même rectificatif, sans rien réécrire.
  [routeKey("lafoliecoffee/in-house-recaps/http/admin-in-house-recaps.controller.ts", "reissue")]:
    async ({ ctx }) => {
      const resto = await inHouseBuyer(ctx, "auth0|resto-rejeu");
      const orderId = await internalOrder(ctx, resto);
      await seedNote(ctx, { orderId, rank: 1, handedOverAt: inLastClosedMonth(4), quantity: 2 });
      const issued = (await runRecaps(ctx)).outcomes.find((one) => one.kind === "issued");
      return {
        sub: STAFF,
        path: `/admin/in-house-recaps/${issued?.recapId ?? ""}/reissue`,
        body: {},
      };
    },

  // Enregistrer un retrait après coup : le rejeu ne regrave rien, ne retrace rien, ne resonne pas.
  [routeKey(
    "lafoliecoffee/accounting/adjustments/http/admin-accounting-adjustments.controller.ts",
    "recordHandover",
  )]: async ({ ctx }) => {
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { grantedTerms: [DeferredTerm.monthly] },
    });
    const buyer = await createUser(ctx.prisma, { auth0Sub: "auth0|rattrapage-rejeu" });
    await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
    const order = await placeOrder(ctx, {
      buyerUserId: buyer.id,
      companyId: company.id,
      settlement: "account",
      fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    });
    return {
      sub: STAFF,
      path: `/admin/accounting/adjustments/orders/${order.id}/handover`,
      body: { reasonCode: "scan_missed", reason: "lecteur en panne" },
    };
  },

  // Enregistrer le retrait de plusieurs commandes : le rejeu rend les mêmes
  // sorts, ne regrave rien, ne retrace rien, ne resonne pas.
  [routeKey(
    "lafoliecoffee/accounting/adjustments/http/admin-accounting-adjustments.controller.ts",
    "recordHandovers",
  )]: async ({ ctx }) => {
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { grantedTerms: [DeferredTerm.monthly] },
    });
    const buyer = await createUser(ctx.prisma, { auth0Sub: "auth0|rattrapage-lot-rejeu" });
    await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
    const pickupSiteId = await pickupSite(ctx.prisma);
    const orderIds: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const order = await placeOrder(ctx, {
        buyerUserId: buyer.id,
        companyId: company.id,
        settlement: "account",
        fulfillment: { method: "pickup", pickupSiteId },
      });
      orderIds.push(order.id);
    }
    return {
      sub: STAFF,
      path: "/admin/accounting/adjustments/handovers",
      body: { orderIds, reasonCode: "scan_missed", reason: "lecteur en panne" },
    };
  },

  // Constater un arrêt resté ouvert : le rejeu ne reclôt rien, ne republie pas
  // le retour au dépôt, ne retrace rien, ne resonne pas.
  [routeKey(
    "lafoliecoffee/accounting/adjustments/http/admin-accounting-adjustments.controller.ts",
    "resolveStop",
  )]: async ({ ctx }) => {
    forgetCustomer();
    const day = serviceDay();
    const order = await seedDelivery(ctx, day);
    const roundId = await openRound(ctx, day, await addVehicle(ctx, "Kangoo"));
    const stopId = await assign(ctx, day, roundId, order.id);
    const [binId] = await declareBins(ctx, order.id, 1);
    await loadBin(ctx, roundId, { binId: binId ?? "" }).expect(204);
    const departure = await depart(ctx, roundId);
    if (departure.status !== 204) {
      throw new RangeError(`La tournée du rejeu n'a pas pu partir (${String(departure.status)}).`);
    }
    return {
      sub: STAFF,
      path: `/admin/accounting/adjustments/stops/${stopId}`,
      body: { outcome: "brought_back", reasonCode: "driver_offline", reason: "" },
    };
  },

  // Renvoyer l'e-mail d'un récapitulatif maison : le rejeu ne redemande pas l'envoi.
  [routeKey("lafoliecoffee/in-house-recaps/http/admin-in-house-recaps.controller.ts", "resend")]:
    async ({ ctx }) => {
      const resto = await inHouseBuyer(ctx, "auth0|resto-rejeu-envoi");
      const orderId = await internalOrder(ctx, resto);
      await seedNote(ctx, { orderId, rank: 1, handedOverAt: inLastClosedMonth(4), quantity: 2 });
      const issued = (await runRecaps(ctx)).outcomes.find((one) => one.kind === "issued");
      return {
        sub: STAFF,
        path: `/admin/in-house-recaps/${issued?.recapId ?? ""}/resend`,
        body: {},
      };
    },
};
