import { Listings, StockLocks } from "../../../resale/application/__tests__/resale-doubles.js";
import { ResaleSoldFacts } from "../../../resale/application/resale-sold-fact.js";
import { ResoldTickets } from "../../../resale/application/resold-tickets.js";
import { newSecret } from "../../../selection/application/__tests__/selection-doubles.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import type { OpenSession } from "../../../../programme/channels/index.js";
import { VatRate } from "../../../../programme/channels/index.js";
import {
  folieEventMails,
  HoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import {
  Codes,
  Keys,
  Names,
  openSession,
  Sessions,
  Signer,
  TICKET_TYPE,
  Tickets,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { HoldSeatsCommand } from "../../../selection/application/hold-seats.js";
import { OpenSelectionCommand } from "../../../selection/application/open-selection.js";
import { selectionScene } from "../../../selection/application/__tests__/selection-scene.js";
import { OrderRefundOutcomes } from "../../../refunds/application/order-refund-outcomes.js";
import {
  RecordedRefunds,
  WholeRefunds,
} from "../../../refunds/application/__tests__/refund-doubles.js";
import { FolieEventOrderSettlement } from "../folie-event-order-settlement.js";
import { LatePayment } from "../late-payment.js";
import { PaySelectionHandler } from "../pay-selection.js";
import { PurchaseBell } from "../purchase-bell.js";
import { PurchaseFulfilment } from "../purchase-fulfilment.js";
import { PurchaseFunnel } from "../purchase-funnel.js";
import { PurchaseIssuer } from "../purchase-issuer.js";
import { PurchaseLocks } from "../purchase-locks.js";
import { PurchasePaymentStart } from "../purchase-payment-start.js";
import { PurchaseRefusal } from "../purchase-refusal.js";
import { PurchasePaidFacts } from "../purchase-paid-fact.js";
import {
  AcceptTermsCommand,
  AcceptTermsHandler,
} from "../../../selection/application/accept-terms.js";
import { SalesTermsDesk } from "../../../terms/application/sales-terms-desk.js";
import { CurrentTerms, EntryNotice } from "../../../terms/application/__tests__/terms-doubles.js";
import {
  GiveBillingCommand,
  GiveBillingHandler,
} from "../../../selection/application/give-billing.js";
import { ANA_ADDRESS } from "../../../selection/domain/__tests__/billing-fixtures.js";
import {
  JudgedBuyers,
  Notifier,
  Paid,
  ReadyAccounts,
  RecordingDurableFacts,
} from "./purchase-doubles.js";

/** Un tarif payant à 15 €, au taux de l'événement. */
export const PAID_SESSION: Partial<OpenSession> = {
  ticketTypes: [{ ...TICKET_TYPE, priceCents: 1500 }],
  payment: {
    vatRate: VatRate.of(5.5, "l'événement"),
    holdMinutes: 10,
    latePaymentPolicy: "refund",
  },
};

/**
 * Une scène d'achat : la scène de la sélection, et par-dessus les vrais
 * gestionnaires de la commande, les ports doublés à la main. Une seule jauge
 * (`stock.taken`) : la prise, le retour et la reprise comptent au même endroit.
 */
export function purchaseScene(
  open: Partial<OpenSession> = PAID_SESSION,
  { signerReady = true }: { readonly signerReady?: boolean } = {},
) {
  const scene = selectionScene(open);
  const { log, clock, stock, selections, purchases, purchaseRows, locks, cards, unitOfWork } =
    scene;
  const funnel = new PurchaseFunnel(purchaseRows, scene.reader, scene.tally, clock);
  const tickets = new Tickets(log);
  const names = new Names();
  const sessions = new Sessions(log, openSession(open));
  const paid = new Paid(log, stock);
  const notifier = new Notifier();
  const journal = new RecordingJournal();
  const bell = new PurchaseBell(notifier, journal, names, clock);
  const { mails, mail } = folieEventMails(new Keys(), new Signer());
  const issuer = new PurchaseIssuer(
    sessions,
    names,
    paid,
    tickets,
    new Codes(),
    new FixedIdGenerator("tk"),
    new HoldersFromTickets(tickets),
    mails,
    scene.keys,
  );
  const refusal = new PurchaseRefusal(stock, selections, purchases, bell);
  const late = new LatePayment(paid, issuer, refusal, purchases, selections, bell);
  const purchaseLocks = new PurchaseLocks(purchaseRows, locks, purchases);
  const durableFacts = new RecordingDurableFacts();
  const resales = new Listings(log);
  const fulfilment = new PurchaseFulfilment(
    purchaseLocks,
    selections,
    issuer,
    new ResoldTickets(
      resales,
      tickets,
      stock,
      new StockLocks(log),
      new ResaleSoldFacts(durableFacts),
    ),
    late,
    refusal,
    purchases,
    funnel,
    new PurchasePaidFacts(durableFacts),
    clock,
  );
  const refunds = new RecordedRefunds();
  const wholeRefunds = new WholeRefunds();
  const settlement = new FolieEventOrderSettlement(
    purchaseLocks,
    fulfilment,
    purchaseRows,
    funnel,
    new OrderRefundOutcomes(refunds, clock),
    wholeRefunds,
    purchases,
  );
  const accounts = new ReadyAccounts();
  const buyers = new JudgedBuyers();
  const billing = new GiveBillingHandler(
    scene.reader,
    scene.secrets,
    locks,
    selections,
    unitOfWork,
    clock,
  );
  const terms = new CurrentTerms();
  const notices = new EntryNotice();
  const salesTerms = new SalesTermsDesk(terms, notices);
  const accepting = new AcceptTermsHandler(
    scene.reader,
    scene.secrets,
    locks,
    selections,
    salesTerms,
    unitOfWork,
    clock,
  );
  const start = new PurchasePaymentStart(
    locks,
    selections,
    purchaseRows,
    purchases,
    cards,
    accounts,
    scene.tally,
    buyers,
    salesTerms,
    new FixedIdGenerator("p"),
    unitOfWork,
  );
  const payer = new PaySelectionHandler(
    scene.reader,
    scene.secrets,
    purchaseRows,
    start,
    cards,
    new Keys(),
    new Signer(signerReady),
    clock,
  );

  /** La case cochée, sur ce que l'écran montre maintenant. */
  async function tick(selection: { readonly id: string; readonly secret: string }) {
    const shown = await salesTerms.toAccept("arcs", "e1");
    if (shown === null) {
      throw new Error("aucune CGV à accepter");
    }
    await accepting.execute(new AcceptTermsCommand(selection.id, selection.secret, shown));
  }

  /** Une sélection qui garde `count` places payantes. */
  async function holding(count = 2, email = "ana@example.fr") {
    const opened = await scene.opener.execute(
      new OpenSelectionCommand(
        "annees-80",
        { email, name: "Ana", language: "fr" },
        "ip",
        newSecret(),
      ),
    );
    await scene.holder.execute(
      new HoldSeatsCommand(opened.id, opened.secret, "s1", [{ ticketTypeId: "t1", count }]),
    );
    await billing.execute(new GiveBillingCommand(opened.id, opened.secret, ANA_ADDRESS));
    await tick(opened);
    return opened;
  }

  /** La commande née de cette sélection. */
  function purchaseOf(selectionId: string) {
    const found = [...purchases.rows.values()].find((row) => row.selectionId === selectionId);
    if (found === undefined) {
      throw new Error(`aucune commande pour ${selectionId}`);
    }
    return found;
  }

  return {
    ...scene,
    tickets,
    mail,
    mails,
    paid,
    notifier,
    journal,
    settlement,
    refunds,
    wholeRefunds,
    payer,
    accounts,
    buyers,
    billing,
    terms,
    notices,
    tick,
    durableFacts,
    purchaseLocks,
    holding,
    purchaseOf,
  };
}
