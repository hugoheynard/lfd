import { MemoryKeptStore } from "../../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import { InMemoryGestureIntentLedger } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import { RecordingDurable } from "../../../../application/commands/__tests__/notice-doubles.js";
import { PayerNoticeContactsReader } from "../../../../domain/ports/payer-notice-contacts.reader.js";
import type { PayerNoticeContacts } from "../../../../domain/services/collection-notice-recipient.js";
import { ManualQuote, type ManualQuoteState } from "../../../domain/entities/manual-quote.js";
import {
  ManualQuoteNumbering,
  ManualQuoteRepository,
  ManualQuotesReader,
  type ManualQuoteListQuery,
} from "../../../domain/ports/manual-quote.repository.js";
import { ManualQuoteNumber } from "../../../domain/value-objects/manual-quote-number.js";
import { ManualQuoteAddressees } from "../../manual-quote-addressees.js";
import { ManualQuoteDrafting } from "../../manual-quote-drafting.js";
import { ManualQuoteOpening } from "../../manual-quote-opening.js";
import { AttachSignedManualQuoteHandler } from "../attach-signed-manual-quote.handler.js";
import { CreateManualQuoteHandler } from "../create-manual-quote.handler.js";
import { DeclineManualQuoteHandler } from "../decline-manual-quote.handler.js";
import { DuplicateManualQuoteHandler } from "../duplicate-manual-quote.handler.js";
import { InvoiceManualQuoteHandler } from "../invoice-manual-quote.handler.js";
import { ReviseManualQuoteHandler } from "../revise-manual-quote.handler.js";
import { SendManualQuoteNoticeHandler } from "../send-manual-quote-notice.handler.js";
import { SendManualQuoteHandler } from "../send-manual-quote.handler.js";
import { CreatedOneOffs, manualWorld } from "./manual-invoice-doubles.js";

/**
 * Les doubles du devis libre, câblés sur ceux de la facture libre
 * (`manualWorld`) : la même émission réelle du bloc, les mêmes mémoires.
 */

/** Les devis en mémoire : écriture et lecture sur la même liste. */
export class MemoryQuotes extends ManualQuoteRepository {
  readonly rows = new Map<string, ManualQuoteState>();
  create(quote: ManualQuote): Promise<void> {
    this.rows.set(quote.id, quote.toState());
    return Promise.resolve();
  }
  loadForUpdate(quoteId: string): Promise<ManualQuote | null> {
    const state = this.rows.get(quoteId);
    return Promise.resolve(state === undefined ? null : ManualQuote.restore(state));
  }
  save(quote: ManualQuote): Promise<void> {
    this.rows.set(quote.id, quote.toState());
    return Promise.resolve();
  }
}

export class QuotesReader extends ManualQuotesReader {
  constructor(private readonly memory: MemoryQuotes) {
    super();
  }
  byId(quoteId: string): Promise<ManualQuoteState | null> {
    return Promise.resolve(this.memory.rows.get(quoteId) ?? null);
  }
  list(_query: ManualQuoteListQuery): Promise<readonly ManualQuoteState[]> {
    return Promise.resolve([...this.memory.rows.values()]);
  }
}

/** Le préfixe `LFD`, un rang par appel. */
export class CountingQuoteNumbering extends ManualQuoteNumbering {
  private rank = 0;
  next(_legalEntityId: string, _entityName: string, year: number): Promise<ManualQuoteNumber> {
    this.rank += 1;
    return Promise.resolve(ManualQuoteNumber.compose("LFD", year, this.rank));
  }
}

/** Les contacts de facturation : un par client connu, réglable. */
export class PayerContacts extends PayerNoticeContactsReader {
  contacts = new Map<string, PayerNoticeContacts>();
  contactsOf(ids: readonly string[]): Promise<ReadonlyMap<string, PayerNoticeContacts>> {
    return Promise.resolve(new Map([...this.contacts].filter(([id]) => ids.includes(id))));
  }
}

/** Tout le devis câblé sur le monde de la facture libre. */
export function quoteWorld() {
  const w = manualWorld();
  const quotes = new MemoryQuotes();
  const reader = new QuotesReader(quotes);
  const durable = new RecordingDurable();
  const contacts = new PayerContacts();
  const kept = new MemoryKeptStore();
  const intents = (): OncePerIntent =>
    new OncePerIntent(new InMemoryGestureIntentLedger(), w.clock);
  const drafting = new ManualQuoteDrafting(w.preparation, w.buyers, w.settings);
  const opening = new ManualQuoteOpening(
    drafting,
    new CountingQuoteNumbering(),
    quotes,
    w.events,
    w.ids,
  );
  const addressees = new ManualQuoteAddressees(contacts, new CreatedOneOffs(w.oneOffs));
  return {
    ...w,
    quotes,
    reader,
    durable,
    contacts,
    kept,
    attachSigned: new AttachSignedManualQuoteHandler(
      quotes,
      reader,
      kept,
      w.events,
      w.uow,
      intents(),
      w.clock,
      w.ids,
    ),
    create: new CreateManualQuoteHandler(opening, w.uow, intents(), w.clock),
    revise: new ReviseManualQuoteHandler(quotes, drafting, w.events, w.uow, intents(), w.clock),
    send: new SendManualQuoteHandler(
      quotes,
      w.settings,
      w.events,
      durable,
      w.uow,
      intents(),
      w.clock,
    ),
    sendNotice: new SendManualQuoteNoticeHandler(
      quotes,
      addressees,
      w.events,
      durable,
      w.uow,
      intents(),
      w.clock,
    ),
    decline: new DeclineManualQuoteHandler(quotes, w.events, w.uow, intents(), w.clock),
    invoice: new InvoiceManualQuoteHandler(
      quotes,
      w.preparation,
      w.emission,
      w.settings,
      w.events,
      w.uow,
      intents(),
      w.clock,
      w.ids,
    ),
    duplicate: new DuplicateManualQuoteHandler(reader, opening, w.uow, intents(), w.clock),
  };
}
