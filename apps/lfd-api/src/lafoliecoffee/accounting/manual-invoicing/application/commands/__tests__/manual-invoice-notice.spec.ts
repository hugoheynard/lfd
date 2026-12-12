import type { IssueManualInvoicePayload, OneOffBuyerPayload } from "@lfd/backoffice-contracts";

import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { INVOICE_NOTICE_SEND_REQUESTED } from "../../../../domain/events/invoice-notice-send-requested.fact.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import { ManualInvoiceNotFoundError } from "../../../domain/errors/manual-invoice-issuance-errors.js";
import {
  ManualInvoiceNoticeNoRecipientError,
  ManualInvoiceNoticeNotHeldError,
} from "../../../domain/errors/manual-invoice-notice-errors.js";
import { IssueManualInvoiceCommand } from "../issue-manual-invoice.command.js";
import { SendManualInvoiceNoticeCommand } from "../send-manual-invoice-notice.command.js";
import { ENTITY, NOW, TODAY } from "./manual-invoice-doubles.js";
import { manualNoticeWorld } from "./manual-invoice-notice-doubles.js";

const PERSON_WITHOUT_EMAIL: OneOffBuyerPayload = {
  kind: "person",
  name: "Jeanne Martin",
  addressLines: ["3 rue des Lilas", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "common",
};

const PERSON: OneOffBuyerPayload = {
  kind: "person",
  name: "Jeanne Martin",
  addressLines: ["3 rue des Lilas", "73000 Chambéry"],
  countryCode: "FR",
  ledgerChoice: "common",
  email: "jeanne@martin.test",
};

function payload(buyer: IssueManualInvoicePayload["buyer"]): IssueManualInvoicePayload {
  return {
    legalEntityId: ENTITY,
    activityId: BTOB_SALES_ACTIVITY_ID,
    buyer,
    deliveredOn: TODAY,
    payment: { choice: "transfer" },
    entries: [
      {
        kind: "line",
        line: {
          label: "Coffret",
          quantityThousandths: 1_000,
          unitPriceMillicents: 2_000_000,
          vatRate: 5.5,
        },
      },
    ],
  };
}

let intent = 0;
function nextIntent(): string {
  intent += 1;
  return `intent_notice_${String(intent)}`;
}

type World = ReturnType<typeof manualNoticeWorld>;

function issue(w: World, buyer: IssueManualInvoicePayload["buyer"]): Promise<string> {
  return w.handler.execute(new IssueManualInvoiceCommand(payload(buyer), "staff_1", nextIntent()));
}

function sendNotice(w: World, invoiceId: string): Promise<void> {
  return w.send.execute(new SendManualInvoiceNoticeCommand(invoiceId, "staff_2", nextIntent()));
}

describe("l'e-mail d'une facture libre — la retenue à l'émission", () => {
  it("en envoi manuel (le défaut), la facture est retenue sans clôture, dans la transaction de l'émission", async () => {
    const w = manualNoticeWorld();

    const id = await issue(w, { kind: "one_off", buyer: PERSON });

    expect(w.holds.rows.get(id)).toMatchObject({
      legalEntityId: ENTITY,
      periodClosesAt: null,
      heldAt: NOW,
      sentAt: null,
    });
  });

  it("en envoi automatique, rien n'est retenu : l'abonné de l'émission envoie", async () => {
    const w = manualNoticeWorld();
    w.settings.noticeSending = "automatic";

    await issue(w, { kind: "one_off", buyer: PERSON });

    expect(w.holds.rows.size).toBe(0);
  });
});

describe("l'e-mail d'une facture libre — à qui il part", () => {
  it("un ponctuel : à son adresse, sous son identifiant, sans lien « Mes factures » ni sujet société", async () => {
    const w = manualNoticeWorld();
    const id = await issue(w, { kind: "one_off", buyer: PERSON });
    const oneOffId = w.oneOffs.created[0]?.id ?? "";

    const recipients = await w.sender.send(id, null);

    expect(recipients?.map((recipient) => recipient.email)).toEqual(["jeanne@martin.test"]);
    expect(w.mails.queued).toEqual([
      expect.objectContaining({
        to: "jeanne@martin.test",
        idempotencyKey: `invoice.notice:${id}:one_off_buyer:${oneOffId}`,
        subjects: [{ type: "invoice", id }],
      }),
    ]);
    expect(w.mails.queued[0]?.data).toMatchObject({ invoicesUrl: "", buyerName: "Jeanne Martin" });
  });

  it("un ponctuel sans adresse : rien ne part et rien n'est journalisé — ce n'est pas un échec", async () => {
    const w = manualNoticeWorld();
    const id = await issue(w, {
      kind: "one_off",
      buyer: { ...PERSON, email: "" },
    });

    await expect(w.sender.send(id, null)).resolves.toEqual([]);

    expect(w.mails.queued).toEqual([]);
    expect(w.journal.factTypes()).toEqual([]);
  });

  it("un client : ses destinataires de facturation habituels", async () => {
    const w = manualNoticeWorld(
      new Map([
        [
          BUYER.companyId,
          { billingContacts: [{ id: "contact:1", email: "compta@port.test" }], owner: null },
        ],
      ]),
    );
    const id = await issue(w, { kind: "company", companyId: BUYER.companyId });

    await w.sender.send(id, null);

    expect(w.mails.queued.map((mail) => [mail.to, mail.subjects])).toEqual([
      [
        "compta@port.test",
        [
          { type: "invoice", id },
          { type: "company", id: BUYER.companyId },
        ],
      ],
    ]);
  });
});

describe("« Envoyer la facture »", () => {
  it("pose la demande sur la retenue et publie le fait que l'abonné de la retenue écoute", async () => {
    const w = manualNoticeWorld();
    const id = await issue(w, { kind: "one_off", buyer: PERSON });

    await sendNotice(w, id);

    expect(w.holds.rows.get(id)).toMatchObject({
      sendRequestedBy: "staff_2",
      sendRequestedAt: NOW,
    });
    expect(w.durable.facts).toEqual([
      expect.objectContaining({
        type: INVOICE_NOTICE_SEND_REQUESTED,
        payload: { invoiceId: id },
      }),
    ]);
  });

  it("une facture déjà partie n'attend plus : 409 nommé, aucun fait", async () => {
    const w = manualNoticeWorld();
    const id = await issue(w, { kind: "one_off", buyer: PERSON });
    await w.holds.markSent(id, NOW);

    await expect(sendNotice(w, id)).rejects.toBeInstanceOf(ManualInvoiceNoticeNotHeldError);
    expect(w.durable.facts).toEqual([]);
  });

  it("une facture émise en envoi automatique n'a pas de retenue : 409 nommé", async () => {
    const w = manualNoticeWorld();
    w.settings.noticeSending = "automatic";
    const id = await issue(w, { kind: "one_off", buyer: PERSON });

    await expect(sendNotice(w, id)).rejects.toBeInstanceOf(ManualInvoiceNoticeNotHeldError);
  });

  it("un ponctuel sans adresse : refusé avant d'écrire, la retenue reste entière", async () => {
    const w = manualNoticeWorld();
    const id = await issue(w, { kind: "one_off", buyer: PERSON_WITHOUT_EMAIL });

    await expect(sendNotice(w, id)).rejects.toBeInstanceOf(ManualInvoiceNoticeNoRecipientError);
    expect(w.holds.rows.get(id)).toMatchObject({ sendRequestedAt: null, sentAt: null });
    expect(w.durable.facts).toEqual([]);
  });

  it("une pièce qui n'est pas une facture libre : le 404 d'une pièce inconnue", async () => {
    const w = manualNoticeWorld();

    await expect(sendNotice(w, "inv_inconnue")).rejects.toBeInstanceOf(ManualInvoiceNotFoundError);
  });
});
