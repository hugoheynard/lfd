import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CreditorSnapshot } from "../../domain/creditor-snapshot.js";
import type { CollectionBatch } from "../../domain/entities/collection-batch.js";
import type { CollectionNotice } from "../../domain/entities/collection-notice.js";
import type { LineCollection } from "../../domain/ports/line-collections.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { NothingToCollectError } from "../../domain/errors/collection-errors.js";
import { ClosureNotLatestError } from "../../domain/errors/collection-sending-errors.js";
import { BillingStatementIssuedEvent } from "../../domain/events/billing-statement.events.js";
import { CollectionNoticeQueuedFact } from "../../domain/events/collection-notice-queued.fact.js";
import { CollectionNoticeEvent } from "../../domain/events/collection-notice.events.js";
import {
  CollectionBatchConstitutedEvent,
  type BatchEntity,
} from "../../domain/events/collection.events.js";
import { CollectionLock } from "../../domain/ports/collection-lock.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { OrderRowsLock } from "../../domain/ports/order-rows-lock.js";
import { buildStatements, type IssuedStatement } from "../billing-statement-support.js";
import { buildBatches, manualInvoiceStates, orderStates } from "../collection-batch-building.js";
import {
  CollectionAssemblyReaders,
  ConstitutionNoticeReaders,
  ConstitutionWriters,
} from "../collection-constitution-ports.js";
import { readAssembly, type ReadAssembly } from "../collection-constitution-support.js";
import { noticesOf } from "../collection-notice-support.js";
import { CONSTITUTION_TRANSACTION } from "../constitution-transaction.js";
import { CREATED_IDS_REPLAY } from "../created-id-replay.js";
import { ConstituteCollectionBatchesCommand } from "./constitute-collection-batches.command.js";
import { unique } from "../unique-ids.js";

/**
 * **Constitue les lots** d'une entité pour le dernier cycle clos — à la
 * dernière clôture du calendrier de la facture depuis M3 (celle d'au moins un
 * payeur, `InvoicingCalendar`), du rythme de l'entité de R4 à M2 (plans
 * `lot-de-prelevement-fige.md` et `plan-rythme-de-facturation.md`, §10).
 *
 * Tout se passe sous `pg_advisory_xact_lock` par entité, dans UNE transaction :
 * deux clics simultanés se suivent, et le second ne trouve plus rien à
 * constituer pour les schémas que le premier a pris (l'index partiel
 * `collection_batch_one_live_per_cycle` le tient aussi en base).
 *
 * Les commandes écartées sont enregistrées même quand aucun lot ne naît :
 * c'est ce qui fait qu'une exclusion se LIT à l'écran, au lieu d'être un
 * silence. Le refus n'arrive que si la constitution n'a strictement rien fait.
 *
 * Chaque ligne de débit reçoit son **arrêté de facturation** dans la même
 * transaction (plan `le-prelevement-suit-la-facture.md`) : la
 * facture que `assembleCollection` a calculée pour la ligne, figée telle
 * quelle — son total EST le montant prélevé, jamais recalculé.
 *
 * Chaque ligne reçoit aussi son **avis de prélèvement** (plan
 * `prelevement-automatique.md`, PA2), écrit avec le lot et mis dans la
 * boîte d'envoi (`DurablePublisher`) dans CETTE transaction : un lot sans ses
 * avis, ou un avis sans son lot, ne peut pas exister. L'envoi part après la
 * validation (`SendCollectionNotice`). Une reconstitution rectifie, reconduit
 * ou annule ce qu'un lot annulé avait annoncé.
 *
 * Une préparation qui ne constitue AUCUN lot envoie quand même les
 * annulations des promesses d'un lot annulé (PA2, § 7 comblé le 2026-10-09) :
 * elle rend `[]`, et ne refuse que si elle n'a strictement rien fait.
 *
 * Ordre des verrous (doc `documentation/commandes/annulation/annulation-par-le-staff.md`, C5.3) :
 * l'entité (consultatif), puis les lignes `orders` des candidats, dans
 * l'ordre unique de `OrderRowsLock`, puis les factures libres — c'est `readAssembly` qui les prend,
 * entre la lecture des identifiants et leur relecture.
 *
 * ⚠️ L'entité est lue par `CreditorReader` AVANT la transaction : une entité qui
 * ne peut pas encaisser refuse (409) sans rien verrouiller.
 *
 * **Le bouton, une fois par intention** : sujet, l'entité. Un double clic
 * rend les lots du premier, scellés avec eux — sans le 409 « rien à
 * constituer » qu'il lisait jusque-là. L'automatisme n'a pas de clé.
 */
@CommandHandler(ConstituteCollectionBatchesCommand)
export class ConstituteCollectionBatchesHandler implements ICommandHandler<
  ConstituteCollectionBatchesCommand,
  readonly string[]
> {
  constructor(
    private readonly creditors: CreditorReader,
    private readonly readers: CollectionAssemblyReaders,
    private readonly noticeReaders: ConstitutionNoticeReaders,
    private readonly writers: ConstitutionWriters,
    private readonly lock: CollectionLock,
    private readonly rows: OrderRowsLock,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: ConstituteCollectionBatchesCommand): Promise<readonly string[]> {
    const { author, intentKey } = command;
    if (author.kind !== "staff" || intentKey === null) {
      return this.constitute(command, NO_SEAL);
    }
    return this.intents.runSealed(
      {
        actorId: author.staffId,
        key: intentKey,
        gesture: CONSTITUTE_GESTURE,
        subject: intentSubject(command.legalEntityId),
      },
      CREATED_IDS_REPLAY,
      (seal) => this.constitute(command, seal),
    );
  }

  private async constitute(
    command: ConstituteCollectionBatchesCommand,
    seal: (batchIds: readonly string[]) => Promise<void>,
  ): Promise<readonly string[]> {
    const { legalEntityId } = command;
    const creditor = await this.creditors.snapshot(legalEntityId);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    return this.uow.run(async () => {
      await this.lock.acquire(legalEntityId);
      const at = this.clock.now();
      const read = await readAssembly(this.readers, this.rows, legalEntityId, at);
      assertExpectedClosure(command.expectedClosesAt, read.cycle.closesAt);
      const made = await this.make(command, creditor, read, at);
      // Le refus n'arrive que si rien n'a bougé : une annulation à envoyer
      // est un effet, et un 409 la ferait disparaître avec la transaction.
      if (made.states.length === 0 && made.notices.length === 0) {
        throw new NothingToCollectError(0);
      }
      await this.persist(made);
      const entity = { id: legalEntityId, name: creditor.name };
      // Le journal compte des COMMANDES, ici comme quand un lot les rend.
      await this.publish(made.batches, made.issued, entity, at, read.assembly.exclusions.length);
      await this.queue(made.notices, entity, at);
      const batchIds = made.batches.map((batch) => batch.id);
      await seal(batchIds);
      return batchIds;
    }, CONSTITUTION_TRANSACTION);
  }

  /** Les agrégats de cette constitution — fabriqués, rien d'écrit encore. */
  private async make(
    command: ConstituteCollectionBatchesCommand,
    creditor: CreditorSnapshot,
    read: ReadAssembly,
    at: Date,
  ): Promise<Constitution> {
    const nextId = (): string => this.ids.next();
    const { legalEntityId, author } = command;
    const batches = buildBatches({ read, legalEntityId, creditor, at, author, nextId });
    const states = [...orderStates(read, batches, at), ...manualInvoiceStates(read, batches, at)];
    const issued = buildStatements({
      batches,
      debits: read.assembly.debits,
      creditor,
      buyers: await this.noticeReaders.buyers.buyersOf(payersOf(batches)),
      at,
      nextId,
    });
    const notices = await this.noticesFor(creditor, read.cycle.closesAt, batches, issued, at);
    return { batches, states, issued, notices };
  }

  /** Les lots d'abord : un arrêté cite sa ligne (clé étrangère). Les avis en dernier. */
  private async persist({ batches, issued, states, notices }: Constitution): Promise<void> {
    for (const batch of batches) {
      await this.writers.batches.save(batch);
    }
    for (const { statement } of issued) {
      await this.writers.statements.insert(statement);
    }
    await this.writers.collections.saveAll(states);
    await this.writers.notices.insertAll(notices);
  }

  /** Les avis de cette constitution, décidés par le domaine (PA2). */
  private noticesFor(
    creditor: CreditorSnapshot,
    cycleClosesAt: Date,
    batches: readonly CollectionBatch[],
    issued: readonly IssuedStatement[],
    at: Date,
  ): Promise<readonly CollectionNotice[]> {
    return noticesOf(this.noticeReaders, {
      legalEntityId: creditor.legalEntityId,
      creditor,
      cycleClosesAt,
      batches,
      issued,
      at,
      nextId: () => this.ids.next(),
    });
  }

  /**
   * Chaque avis à envoyer part dans la boîte d'envoi. Le journal retient les
   * avis en file et les non envoyables ; pas la reconduction, qui n'annonce
   * rien de neuf — l'avis parti qu'elle suit y est déjà.
   */
  private async queue(
    notices: readonly CollectionNotice[],
    entity: BatchEntity,
    at: Date,
  ): Promise<void> {
    for (const notice of notices) {
      if (notice.needsSending) {
        await this.writers.durable.publish(new CollectionNoticeQueuedFact(notice.id).durableFact());
      }
    }
    await this.events.publishTracedAll(
      notices
        .filter((notice) => notice.kind !== "unchanged")
        .map((notice) => new CollectionNoticeEvent(notice, entity, at)),
    );
  }

  private async publish(
    batches: readonly CollectionBatch[],
    issued: readonly IssuedStatement[],
    entity: BatchEntity,
    at: Date,
    excludedCount: number,
  ): Promise<void> {
    for (const batch of batches) {
      await this.events.publishTraced(
        new CollectionBatchConstitutedEvent(batch, entity, at, excludedCount),
      );
    }
    await this.events.publishTracedAll(
      issued.map(({ statement, batch, debtorName }) => {
        const payer = { id: statement.toPersistence().payerCompanyId, name: debtorName };
        return new BillingStatementIssuedEvent(statement, batch, entity, payer, at);
      }),
    );
  }
}

/** @throws {ClosureNotLatestError} l'écran montrait une autre clôture. */
function assertExpectedClosure(expected: Date | null, latest: Date): void {
  if (expected !== null && expected.getTime() !== latest.getTime()) {
    throw new ClosureNotLatestError(expected, latest);
  }
}

/** Ce qu'une constitution fabrique avant d'écrire quoi que ce soit. */
interface Constitution {
  readonly batches: readonly CollectionBatch[];
  readonly states: readonly LineCollection[];
  readonly issued: readonly IssuedStatement[];
  readonly notices: readonly CollectionNotice[];
}

/** Les sociétés débitées par les lignes de ces lots. */
function payersOf(batches: readonly CollectionBatch[]): readonly string[] {
  return unique(batches.flatMap((batch) => batch.lines.map((line) => line.debtorCompanyId)));
}

/** Le nom stable du geste, dans le registre des intentions. */
const CONSTITUTE_GESTURE = "accounting.constitute-collection-batches";

/** L'automatisme n'a pas d'intention à sceller. */
const NO_SEAL = (): Promise<void> => Promise.resolve();
