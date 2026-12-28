import { NO_TERMS_OF_USE } from "../../../terms/domain/accepted-terms.js";
import {
  OpenableUnitOfWork,
  RecordingMail,
} from "../../../../../mail/channels/requests/__tests__/recording-mail.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  folieEventMails,
  HoldersFromTickets,
} from "../../../mails/application/__tests__/mail-doubles.js";
import { Ticket } from "../../../tickets/domain/ticket.js";
import { DueRemindersReader } from "../../domain/ports/registration.repository.js";
import { Registrant } from "../../domain/registrant.js";
import { Registration } from "../../domain/registration.js";
import {
  REMINDER_WINDOW_MS,
  SendRemindersCommand,
  SendRemindersHandler,
} from "../send-reminders.js";
import { Keys, NOW, Registrations, Signer, STARTS, Tickets } from "./registration-doubles.js";

/** Le balayage lit ce que la base dirait : ici, la liste qu'on lui donne. */
class Due extends DueRemindersReader {
  asked: { at: Date; withinMs: number } | null = null;
  constructor(private readonly ids: readonly string[]) {
    super();
  }
  due(at: Date, withinMs: number): Promise<readonly string[]> {
    this.asked = { at, withinMs };
    return Promise.resolve(this.ids);
  }
}

function registration(id: string): Registration {
  return Registration.register({
    id,
    requestId: `req-${id}`,
    requestFingerprint: "fp",
    registrant: Registrant.of({ email: "ana@example.fr", name: "Ana", language: "en" }),
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    at: NOW,
    terms: NO_TERMS_OF_USE,
  });
}

function ticketOf(id: string, registrationId: string): Ticket {
  return Ticket.issueForRegistration({
    id,
    code: `ABCDEFG${String.fromCharCode(66 + Number(id.slice(-1)))}`,
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    registrationId,
    holderName: "Ana",
    holderEmail: "ana@example.fr",
    print: {
      legalEntityName: "Les Arcs SAS",
      eventTitle: { fr: "Années 80", en: "The 80s" },
      startsAt: STARTS,
      venueName: "La Terrasse",
      ticketTypeName: { fr: "Entrée libre" },
      priceCents: 0,
      mention: "free",
    },
    issuedAt: NOW,
  });
}

function sweep(ids: readonly string[] = ["r1", "r2"]) {
  const log: string[] = [];
  const registrations = new Registrations(log);
  registrations.rows.push(registration("r1"), registration("r2"));
  const tickets = new Tickets(log);
  tickets.rows.push(ticketOf("tk1", "r1"), ticketOf("tk2", "r2"));
  const holders = new HoldersFromTickets(tickets);
  holders.languages.set("r1", "en");
  const unitOfWork = new OpenableUnitOfWork();
  const { mails, mail } = folieEventMails(new Keys(), new Signer(), new RecordingMail(unitOfWork));
  const due = new Due(ids);
  const handler = new SendRemindersHandler(
    due,
    registrations,
    holders,
    mails,
    unitOfWork,
    new FixedClock(NOW),
  );
  return { handler, mail, registrations, due, tickets };
}

describe("SendRemindersHandler — le rappel de la veille (plan-e2, § 6)", () => {
  it("demande un rappel par inscription due, dans la transaction qui pose `reminded_at`", async () => {
    const { handler, mail, registrations, due } = sweep();
    await expect(handler.execute(new SendRemindersCommand())).resolves.toEqual({ reminded: 2 });
    expect(due.asked).toEqual({ at: NOW, withinMs: REMINDER_WINDOW_MS });
    expect(mail.queued.map(({ template, idempotencyKey }) => [template, idempotencyKey])).toEqual([
      ["folie-event.reminder", "fe.reminder:r1"],
      ["folie-event.reminder", "fe.reminder:r2"],
    ]);
    expect(mail.queued[0]?.data).toMatchObject({ eventTitle: "The 80s", locale: "en" });
    expect(registrations.rows.map((row) => row.snapshot().remindedAt)).toEqual([NOW, NOW]);
  });

  it("rejoué, ne rappelle personne deux fois", async () => {
    const { handler, mail } = sweep();
    await handler.execute(new SendRemindersCommand());
    await expect(handler.execute(new SendRemindersCommand())).resolves.toEqual({ reminded: 0 });
    expect(mail.queued).toHaveLength(2);
  });

  it("une inscription disparue, ou sans billet valide, ne demande rien", async () => {
    const { handler, mail, tickets } = sweep(["r9", "r2"]);
    tickets.rows[1]?.returnByHolder(NOW, STARTS);
    await expect(handler.execute(new SendRemindersCommand())).resolves.toEqual({ reminded: 1 });
    expect(mail.queued).toEqual([]);
  });
});
