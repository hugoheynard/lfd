import { FixedDossierCopySettings } from "../../__tests__/dossier-copy-settings-doubles.js";
import { DossierFunctionSheetsReading } from "../../services/dossier-function-sheets-reading.service.js";
import { FixedEventFunctionSheets } from "../../../../channels/events/__tests__/event-function-sheets-doubles.js";
import type { Buffer } from "node:buffer";

import { InMemoryDisplaySettings } from "../../../../shared/print/application/__tests__/production-display-settings-doubles.js";
import { instantToLocal } from "@lfd/contracts";
import type { MailReceipt } from "@lfd/mailer";

import { AmbientAfterCommit } from "../../../../../platform/database/after-commit.js";
import {
  CommitQueue,
  currentTransaction,
  runInTransaction,
} from "../../../../../platform/database/transaction.store.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import type { MailDemand } from "../../../../../mail/channels/requests/mail.js";
import type { B2bMails } from "../../../../../mail/channels/templates/b2b-mails.js";
import type { DurableSubscriber } from "../../../../../platform/outbox/durable-handler.js";
import type { ProductionDocumentStore } from "../../../../../platform/storage/production-document-store.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { ProducibleOrder } from "../../../../channels/commerce/day-orders.reader.js";
import { ProductionDayClosedEvent } from "../../../../channels/commerce/production-day-closed.event.js";
import { ProductionDayRetakenEvent, ShipmentRef } from "../../../../channels/delivery/index.js";
import { ProductionDay } from "../../../../day/domain/entities/production-day.js";
import {
  DossierRecipientsReader,
  type StoredDossierRecipient,
} from "../../../domain/ports/dossier-recipients.reader.js";
import { ProductionDayRepository } from "../../../../day/index.js";
import { ServiceDay } from "../../../../day/index.js";
import { Directory, RecipientsRows, staffCard } from "../../__tests__/dossier-recipient-doubles.js";
import {
  Bell,
  DispatchTable,
  NoAdminOrigin,
  OneDay,
  RecordingDossierMails,
  DOSSIER_ARTICLES,
} from "../../__tests__/dossier-dispatch-doubles.js";
import { InMemoryProductionStore } from "../../../../shared/print/application/__tests__/production-store-doubles.js";
import { DossierDispatch } from "../../services/dossier-dispatch.service.js";
import { PlanArrestBell } from "../../services/plan-arrest-bell.js";
import {
  OrderSheetPaper,
  ProductionDisplaySettings,
  ProductionPaperArchive,
} from "../../../../shared/print/index.js";
import { ProductionPaperRenderer } from "../../services/production-paper.service.js";
import {
  FixedOrderPrintColors,
  FixedResupplyPrintColors,
} from "../../../../channels/commerce/__tests__/order-print-colors-doubles.js";
import { FixedTrancheReading } from "../../__tests__/tranche-reading-doubles.js";
import { FixedPaperLogo } from "../../../../shared/print/application/__tests__/paper-logo-doubles.js";
import {
  FixedDeliveryNotesBorn,
  FixedPlannedDeliveryNotes,
} from "../../../../channels/commerce/__tests__/planned-delivery-notes-doubles.js";
import { SendDossierOnDayClosed } from "../send-dossier-on-day-closed.handler.js";
import { SendDossierOnDayRetaken } from "../send-dossier-on-day-retaken.handler.js";
import { GroupingSourceReading } from "../../../../workstations/index.js";
import { placementPorts } from "../../../../workstations/application/__tests__/placement-doubles.js";

/**
 * **La scène des deux abonnés du dossier du jour** (plan
 * `dossier-prod-du-jour.md`, E3), partagée par `send-dossier.handlers.spec.ts`
 * (ce qui part, et à qui) et `send-dossier-after-commit.spec.ts` (quand : après
 * la validation du reçu, audit B1).
 *
 * Le jour est dérivé de maintenant ; les instants de clôture et de retirage ne
 * sont que recopiés, jamais comparés à l'horloge.
 */
export const NOW = new Date();
export const DAY = instantToLocal(NOW).day;
export const CLOSED = new Date(NOW.getTime() - 2 * 60 * 60 * 1000);
export const RETAKEN = new Date(NOW.getTime() - 60 * 60 * 1000);

export const PAUL: StoredDossierRecipient = { id: "r-paul", kind: "staff", staffUserId: "s-paul" };
export const JEANNE: StoredDossierRecipient = {
  id: "r-jeanne",
  kind: "external",
  email: "jeanne@imprimerie.fr",
  firstName: "Jeanne",
  lastName: "Roux",
  jobTitle: null,
};

export function order(orderId: string, quantity: number): ProducibleOrder {
  return {
    orderId,
    reference: `ORD-${orderId}`,
    customerLabel: "Trois Ponts",
    fulfillmentMethod: "pickup",
    destination: "Le Labo",
    dueAt: null,
    clientele: null,
    siteId: null,
    offPlan: false,
    sheetDetails: null,
    lines: [
      { sku: "VIE-001", productName: "Croissant", quantity, saleUnit: "piece", madeToOrder: null },
    ],
  };
}

export function closedDay(
  orders: readonly ProducibleOrder[] = [order("ord_1", 12)],
): ProductionDay {
  const day = ProductionDay.open(ServiceDay.of(DAY));
  day.close(orders, new Set<string>(), CLOSED, null);
  return day;
}

/** Une journée arrêtée, puis reprise à `RETAKEN` avec une commande de plus. */
export function retakenDay(): ProductionDay {
  const day = closedDay();
  day.retake([order("ord_1", 12), order("ord_2", 4)], new Set<string>(), RETAKEN, "staff-1", null);
  return day;
}

export function closure(reannouncedAt: Date | null = null) {
  const fact = new ProductionDayClosedEvent(DAY, CLOSED, ["ord_1"], reannouncedAt).durableFact();
  return { eventId: "evt-1", type: fact.type, payload: fact.payload };
}

export function retake(at: Date = RETAKEN) {
  const fact = new ProductionDayRetakenEvent(DAY, at, 1, [ShipmentRef.firstOf("o1")]).durableFact();
  return { eventId: "evt-2", type: fact.type, payload: fact.payload };
}

/** Le client de la transaction de la garde : jamais lu, seulement ambiant. */
export const GUARD_TX = {};

/** Laisse partir ce qui aurait été lancé sans être attendu. */
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Note, à chaque envoi, s'il part sous une transaction ambiante. */
export class TransactionWitnessMailer extends RecordingDossierMails {
  readonly underTransaction: boolean[] = [];

  override sendAndAwaitReceipt<K extends keyof B2bMails>(
    demand: MailDemand<K>,
  ): Promise<MailReceipt> {
    this.underTransaction.push(currentTransaction() !== undefined);
    return super.sendAndAwaitReceipt(demand);
  }
}

/** La journée qu'on ne relit pas : une panne de base, ou une ligne hors contrat. */
export class UnreadableDay extends ProductionDayRepository {
  load(): Promise<ProductionDay> {
    return Promise.reject(new RangeError("journée illisible"));
  }

  save(): Promise<void> {
    return Promise.reject(new TypeError("l'envoi du dossier n'écrit pas la journée"));
  }
}

/** La liste des destinataires qu'on ne relit pas. */
export class UnreadableRecipients extends DossierRecipientsReader {
  list(): Promise<readonly StoredDossierRecipient[]> {
    return Promise.reject(new RangeError("liste des destinataires illisible"));
  }
}

/**
 * Le stockage des papiers dont la lecture lève une erreur que l'adaptateur
 * n'a pas classée « indisponible » : le papier ne se fabrique pas.
 */
export class UnreadableArchive extends InMemoryProductionStore {
  override readIfPresent(): Promise<Buffer | null> {
    return Promise.reject(new RangeError("archive illisible"));
  }
}

/**
 * L'abonné tel que la garde le fait tourner : `handle` dans une transaction,
 * puis la validation — la file d'après validation se vide —, puis le travail
 * de fond qu'elle a lancé. Les cas métier se lisent ainsi sur le vrai chemin.
 */
export function guarded(handler: DurableSubscriber, work: BackgroundWork): DurableSubscriber {
  return {
    handle: async (delivery) => {
      const commits = new CommitQueue();
      await runInTransaction(GUARD_TX, () => handler.handle(delivery), commits);
      commits.flush();
      await work.whenIdle();
    },
  };
}

/** Les ports qu'un test remplace par une panne. */
export interface SceneOptions {
  readonly days?: ProductionDayRepository;
  readonly recipients?: DossierRecipientsReader;
  readonly store?: ProductionDocumentStore;
  /** Les BL nés ou non, vus par la garde de l'envoi ; par défaut, tous nés. */
  readonly born?: FixedDeliveryNotesBorn;
  /** Le rangement du fournil ; par défaut, personne ne l'a posé. */
  readonly display?: ProductionDisplaySettings;
}

export function setup(
  rows: readonly StoredDossierRecipient[],
  day: ProductionDay = closedDay(),
  options: SceneOptions = {},
) {
  const mailer = new TransactionWitnessMailer();
  const log = new DispatchTable();
  const bell = new Bell();
  const events = new RecordingPublisher();
  const renderer = new ProductionPaperRenderer(
    new GroupingSourceReading(...placementPorts(DOSSIER_ARTICLES)),
    new OrderSheetPaper(new NoAdminOrigin(), new FixedOrderPrintColors(), new FixedPaperLogo()),
    new FixedResupplyPrintColors(),
    new FixedPaperLogo(),
    FixedPlannedDeliveryNotes.forEveryOrder(),
    new InMemoryDisplaySettings(options.display ?? null).reader(),
    new FixedTrancheReading(),
    new DossierFunctionSheetsReading(new FixedEventFunctionSheets()),
    new FixedDossierCopySettings(),
  );
  const dispatch = new DossierDispatch(
    options.recipients ?? new RecipientsRows(rows),
    new Directory().put(staffCard()),
    renderer,
    new ProductionPaperArchive(options.store ?? new InMemoryProductionStore()),
    log,
    mailer,
    new PlanArrestBell(bell),
    events,
    new FixedClock(NOW),
  );
  const days = options.days ?? new OneDay(day);
  const born = options.born ?? new FixedDeliveryNotesBorn();
  const work = new BackgroundWork();
  const afterCommit = new AmbientAfterCommit();
  const handlers = {
    closed: new SendDossierOnDayClosed(days, dispatch, born, afterCommit, work, renderer),
    retaken: new SendDossierOnDayRetaken(days, dispatch, afterCommit, work),
  };
  return {
    mailer,
    log,
    bell,
    events,
    day,
    work,
    handlers,
    closed: guarded(handlers.closed, work),
    retaken: guarded(handlers.retaken, work),
  };
}
