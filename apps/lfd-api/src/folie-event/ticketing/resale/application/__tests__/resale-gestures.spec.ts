import { TermsOfUseDesk } from "../../../terms/application/terms-of-use-desk.js";
import { CurrentTerms } from "../../../terms/application/__tests__/terms-doubles.js";
import type { ResaleSettings } from "../../../../programme/channels/index.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { HoldersFromTickets } from "../../../mails/application/__tests__/mail-doubles.js";
import { PurchaseLocks } from "../../../purchase/application/purchase-locks.js";
import { LOCKED_EVENT } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { PAID_SESSION } from "../../../purchase/application/__tests__/purchase-scene.js";
import { refundScene } from "../../../refunds/application/__tests__/refund-scene.js";
import { Wishes } from "../../../refunds/application/__tests__/wish-doubles.js";
import {
  Keys,
  openSession,
  Sessions,
  STARTS,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { TicketNotFoundError } from "../../../tickets/domain/ticket-errors.js";
import { TicketTransfer } from "../../../transfer/domain/ticket-transfer.js";
import { Transfers } from "../../../transfer/application/__tests__/transfer-doubles.js";
import {
  ResaleClosedError,
  TicketAlreadyListedError,
  TicketBeingBoughtError,
  TicketForSaleError,
  TicketOfferedToSomeoneError,
} from "../../domain/resale-errors.js";
import { CloseEndedListingsHandler } from "../close-ended-listings.js";
import { ListTicketCommand, ListTicketHandler } from "../list-ticket.js";
import { TicketResaleViews } from "../ticket-resale-views.js";
import { WithdrawListingCommand, WithdrawListingHandler } from "../withdraw-listing.js";
import { ListingsRead, liveListings, PAID_RESALE, Ranks, Resale } from "./resale-doubles.js";

const PAID = 1_500;

/** Une commande payée, et par-dessus les vrais gestes de la revente ; les ports doublés. */
async function scene(settings: ResaleSettings = PAID_RESALE, reached = 0) {
  const base = await refundScene(1);
  base.locks.event = { ...LOCKED_EVENT, resale: settings };
  const { listings } = base;
  const transfers = new Transfers();
  const purchases = new PurchaseLocks(base.purchaseRows, base.locks, base.purchases);
  const sessions = new Sessions(base.log, openSession(PAID_SESSION));
  const clock = new FixedClock(base.clock.now());
  const unitOfWork = new DirectUnitOfWork();
  const reader = new ListingsRead(listings);
  const rules = new Resale(settings);
  const lister = new ListTicketHandler(
    new Keys(),
    base.tickets,
    purchases,
    sessions,
    new Wishes(),
    transfers,
    listings,
    new TermsOfUseDesk(new CurrentTerms()),
    new FixedIdGenerator("rl"),
    unitOfWork,
    clock,
  );
  const withdrawer = new WithdrawListingHandler(
    new Keys(),
    base.tickets,
    purchases,
    liveListings(listings),
    listings,
    unitOfWork,
    clock,
  );
  const sweeper = new CloseEndedListingsHandler(
    reader,
    listings,
    base.locks,
    sessions,
    unitOfWork,
    clock,
  );
  const views = new TicketResaleViews(rules, reader, sessions, new Ranks(reached));
  const [ticketId = ""] = base.ticketIds;
  const token = `purchase:${base.purchaseId}.ok`;
  return {
    ...base,
    clock,
    listings,
    transfers,
    rules,
    ticketId,
    close: () => {
      const closed = { ...settings, price: null };
      base.locks.event = { ...LOCKED_EVENT, resale: closed };
      rules.settings = closed;
    },
    list: (askedCents: number | null = null, access: string | null = token) =>
      lister.execute(new ListTicketCommand(access, ticketId, askedCents, null)),
    withdraw: () => withdrawer.execute(new WithdrawListingCommand(token, ticketId)),
    sweep: () => sweeper.execute(),
    view: async () => {
      const found = await new HoldersFromTickets(base.tickets).of({
        kind: "purchase",
        id: base.purchaseId,
      });
      return found === null ? undefined : (await views.of(found, clock.now())).get(ticketId);
    },
  };
}

describe("La revente — mettre en vente et retirer", () => {
  it("la même annonce deux fois : une seule ; retirée, elle se remet", async () => {
    const on = await scene();
    await on.list();
    await on.list();
    expect(on.listings.states()).toEqual(["listed"]);
    await on.withdraw();
    await on.withdraw();
    await on.list();
    expect(on.listings.states()).toEqual(["withdrawn", "listed"]);
  });

  it("à un autre prix : refusée tant que la première est en vente", async () => {
    const on = await scene({ ...PAID_RESALE, price: "seller" });
    await on.list(1_000);
    await expect(on.list(1_100)).rejects.toThrow(TicketAlreadyListedError);
  });

  it("un jeton absent ou d'une autre commande : introuvable", async () => {
    const on = await scene();
    for (const access of [null, "purchase:autre.ok"]) {
      await expect(on.list(null, access)).rejects.toThrow(TicketNotFoundError);
    }
  });

  it("proposé à quelqu'un, le billet ne se vend pas", async () => {
    const on = await scene();
    const [ticket] = on.tickets.rows;
    if (ticket === undefined) {
      throw new RangeError("la scène veut un billet");
    }
    await on.transfers.add(
      TicketTransfer.offer({
        id: "tr1",
        ticket,
        recipient: { name: "Paul Roy", email: "paul@example.fr" },
        language: "fr",
        permissions: { transferAllowed: true, transferInvitations: false },
        startsAt: STARTS,
        at: on.clock.now(),
      }),
    );
    await expect(on.list()).rejects.toThrow(TicketOfferedToSomeoneError);
    expect(on.listings.rows.size).toBe(0);
  });

  it("l'équipe qui rembourse ferme l'annonce, et la jauge se verrouille avant le billet", async () => {
    const on = await scene();
    await on.list();
    on.log.length = 0;
    await on.refund([on.ticketId]);
    expect(on.listings.states()).toEqual(["closed"]);
    const order = ["annonce verrouillée", "jauge verrouillée", "places rendues"];
    expect(on.log.filter((step) => order.includes(step))).toEqual(order);
    expect(on.log.indexOf("jauge verrouillée")).toBeLessThan(
      on.log.findIndex((step) => step.startsWith("billet")),
    );
  });
});

describe("La revente — un acheteur tient l'annonce", () => {
  it("ni retrait, ni remboursement, ni balayage : elle ne finit pas sous lui", async () => {
    const on = await scene();
    await on.list();
    const [id = ""] = [...on.listings.rows.keys()];
    on.listings.held.set(id, STARTS);
    await expect(on.withdraw()).rejects.toThrow(TicketBeingBoughtError);
    await expect(on.refund([on.ticketId])).rejects.toThrow(/Réessayez après \d{2}:\d{2}/u);
    on.close();
    expect(await on.sweep()).toBe(0);
    expect(on.listings.states()).toEqual(["listed"]);
    on.listings.held.clear();
    expect(await on.sweep()).toBe(1);
  });
});

describe("La revente — la fermeture", () => {
  it("le balayage ne ferme rien avant l'heure, et tout quand l'équipe ferme la revente", async () => {
    const on = await scene();
    await on.list();
    expect(await on.sweep()).toBe(0);
    on.close();
    expect(await on.sweep()).toBe(1);
    expect(await on.sweep()).toBe(0);
    await expect(on.list()).rejects.toThrow(ResaleClosedError);
  });

  it("une annonce dont l'heure est passée ne retient plus le billet, même avant le balayage", async () => {
    const on = await scene();
    await on.list();
    const [ticket] = on.tickets.rows;
    if (ticket === undefined) {
      throw new RangeError("la scène veut un billet");
    }
    const live = liveListings(on.listings);
    await expect(live.refuseIfForSale(ticket, PAID_RESALE, on.clock.now())).rejects.toThrow(
      TicketForSaleError,
    );
    await live.refuseIfForSale(ticket, PAID_RESALE, STARTS);
    expect(on.listings.states()).toEqual(["closed"]);
  });
});

describe("La revente — ce que « mes billets » en dit", () => {
  it("fermée : rien ; au prix payé : ce que je recevrai, frais retirés", async () => {
    expect(await (await scene({ ...PAID_RESALE, price: null })).view()).toBeUndefined();
    const on = await scene({ ...PAID_RESALE, feeCents: 200 });
    expect(await on.view()).toMatchObject({
      state: "allowed",
      terms: { price: "paid", paidCents: PAID, feeCents: 200, receivesCents: 1_300 },
    });
  });

  it("au prix du moment : ce que donnerait la prochaine place, jamais plus que le prix payé", async () => {
    const on = await scene({ ...PAID_RESALE, price: "current" });
    expect(await on.view()).toMatchObject({ terms: { price: "current", receivesCents: PAID } });
  });

  it("au prix du vendeur : rien tant qu'il n'en a pas fixé, puis le sien", async () => {
    const on = await scene({ ...PAID_RESALE, price: "seller", feeCents: 100 });
    expect(await on.view()).toMatchObject({ state: "allowed", terms: { receivesCents: null } });
    await on.list(1_000);
    expect(await on.view()).toMatchObject({
      state: "listed",
      askedCents: 1_000,
      terms: { receivesCents: 900 },
    });
  });

  it("l'équipe change ses frais : l'annonce garde ceux qu'elle a promis", async () => {
    const on = await scene({ ...PAID_RESALE, feeCents: 100 });
    await on.list();
    on.rules.settings = { ...PAID_RESALE, feeCents: 500 };
    expect(await on.view()).toMatchObject({ terms: { feeCents: 100, receivesCents: 1_400 } });
  });
});
