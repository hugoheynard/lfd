import { TermsOfUseDesk } from "../../../terms/application/terms-of-use-desk.js";
import { CurrentTerms } from "../../../terms/application/__tests__/terms-doubles.js";
import { liveListings } from "../../../resale/application/__tests__/resale-doubles.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import {
  folieEventMails,
  HoldersFromTickets,
  Site,
} from "../../../mails/application/__tests__/mail-doubles.js";
import { PurchaseLocks } from "../../../purchase/application/purchase-locks.js";
import { LOCKED_EVENT } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { refundScene } from "../../../refunds/application/__tests__/refund-scene.js";
import { Wishes } from "../../../refunds/application/__tests__/wish-doubles.js";
import {
  Codes,
  Keys,
  openSession,
  Sessions,
  Signer,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { PAID_SESSION } from "../../../purchase/application/__tests__/purchase-scene.js";
import { TicketNotFoundError } from "../../../tickets/domain/ticket-errors.js";
import {
  TicketAlreadyOfferedError,
  TooManyTransferOffersError,
  TransferOfferClosedError,
  TransferOfferNotFoundError,
  TransferSiteMissingError,
} from "../../domain/transfer-errors.js";
import { AcceptTransferCommand, AcceptTransferHandler } from "../accept-transfer.js";
import {
  MAX_OFFERS_PER_TICKET,
  OfferTransferCommand,
  OfferTransferHandler,
} from "../offer-transfer.js";
import { WithdrawTransferCommand, WithdrawTransferHandler } from "../withdraw-transfer.js";
import { Transfers, TransfersRead } from "./transfer-doubles.js";

const PAUL = { name: "Paul Roy", email: "paul@example.fr" };

/** Une commande payée, et par-dessus les vrais gestes de la cession ; les ports doublés. */
async function scene(origin: string | null = "https://fe.test") {
  const base = await refundScene(1);
  base.locks.event = { ...LOCKED_EVENT, transferAllowed: true, transferInvitations: false };
  const transfers = new Transfers();
  const unitOfWork = new OpenableUnitOfWork();
  const keys = new Keys();
  const { mails, mail } = folieEventMails(keys, new Signer(), new RecordingMail(unitOfWork));
  const holders = new HoldersFromTickets(base.tickets);
  const purchases = new PurchaseLocks(base.purchaseRows, base.locks, base.purchases);
  const sessions = new Sessions(base.log, openSession(PAID_SESSION));
  const clock = new FixedClock(base.clock.now());
  const offering = new OfferTransferHandler(
    keys,
    base.tickets,
    base.locks,
    purchases,
    sessions,
    new Wishes(),
    transfers,
    liveListings(base.listings),
    holders,
    mails,
    new Site(origin),
    new FixedIdGenerator("tr"),
    unitOfWork,
    clock,
  );
  const accepting = new AcceptTransferHandler(
    keys,
    new TransfersRead(transfers),
    base.tickets,
    base.locks,
    purchases,
    sessions,
    transfers,
    new Codes(),
    holders,
    mails,
    new TermsOfUseDesk(new CurrentTerms()),
    new FixedIdGenerator("neuf"),
    unitOfWork,
    clock,
  );
  const withdrawing = new WithdrawTransferHandler(keys, base.tickets, transfers, unitOfWork, clock);
  const [ticketId = ""] = base.ticketIds;
  const token = `purchase:${base.purchaseId}.ok`;
  const templates = () => mail.queued.map(({ template }) => template);
  return {
    ...base,
    transfers,
    templates,
    ticketId,
    give: (to = PAUL, access: string | null = token) =>
      offering.execute(new OfferTransferCommand(access, ticketId, to)),
    takeBack: () => withdrawing.execute(new WithdrawTransferCommand(token, ticketId)),
    accept: () => {
      const [id = "aucune"] = [...transfers.rows.keys()].slice(-1);
      return accepting.execute(new AcceptTransferCommand(`transfer:${id}.ok`, null));
    },
    acceptWith: (access: string | null) =>
      accepting.execute(new AcceptTransferCommand(access, null)),
  };
}

describe("La cession — proposer, reprendre, accepter", () => {
  it("proposée deux fois à la même personne : une offre, un e-mail, et le billet reste valable", async () => {
    const on = await scene();
    await on.give();
    await on.give();
    expect(on.transfers.rows.size).toBe(1);
    expect(on.templates()).toEqual(["folie-event.transfer-offered"]);
    expect(on.tickets.rows.map((ticket) => ticket.isValid)).toEqual([true]);
    await expect(on.give({ name: "Léa", email: "lea@example.fr" })).rejects.toThrow(
      TicketAlreadyOfferedError,
    );
  });

  it("acceptée : un billet neuf dans la même commande, et chacun son e-mail ; refaite, rien de plus", async () => {
    const on = await scene();
    await on.give();
    await on.accept();
    await on.accept();
    expect(on.tickets.rows.map((ticket) => ticket.snapshot())).toEqual([
      expect.objectContaining({ id: on.ticketId, cancellationReason: "transferred" }),
      expect.objectContaining({
        reissuedFrom: on.ticketId,
        purchaseId: on.purchaseId,
        holderEmail: PAUL.email,
      }),
    ]);
    expect(on.templates()).toEqual([
      "folie-event.transfer-offered",
      "folie-event.tickets",
      "folie-event.transfer-accepted",
    ]);
  });

  it("reprise : elle ne s'accepte plus", async () => {
    const on = await scene();
    await on.give();
    await on.takeBack();
    await expect(on.accept()).rejects.toThrow(TransferOfferClosedError);
    expect(on.tickets.rows).toHaveLength(1);
  });

  it("dix offres au plus par billet : chacune envoie un e-mail à une adresse choisie", async () => {
    const on = await scene();
    for (let count = 0; count < MAX_OFFERS_PER_TICKET; count += 1) {
      await on.give();
      await on.takeBack();
    }
    await expect(on.give()).rejects.toThrow(TooManyTransferOffersError);
    expect(on.templates()).toHaveLength(MAX_OFFERS_PER_TICKET);
  });

  it("sans adresse de site, rien ne part : le lien pour accepter n'existerait pas", async () => {
    const on = await scene(null);
    await expect(on.give()).rejects.toThrow(TransferSiteMissingError);
    expect(on.templates()).toEqual([]);
  });

  it("un jeton absent ou d'un autre genre : introuvable", async () => {
    const on = await scene();
    await expect(on.give(PAUL, null)).rejects.toThrow(TicketNotFoundError);
    await on.give();
    await expect(on.acceptWith(null)).rejects.toThrow(TransferOfferNotFoundError);
    await expect(on.acceptWith(`purchase:${on.purchaseId}.ok`)).rejects.toThrow(
      TransferOfferNotFoundError,
    );
  });
});
