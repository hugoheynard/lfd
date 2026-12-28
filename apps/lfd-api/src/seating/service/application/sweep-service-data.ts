import { Logger } from "@nestjs/common";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import {
  SeatingApplications,
  type SeatingApplication,
  type SeatingRef,
} from "../../channels/subjects/index.js";
import {
  IncompleteServiceSweepError,
  UnservedSubjectTypeError,
} from "../domain/errors/service-errors.js";
import { ServiceDataEraser, type ErasedCounts } from "../domain/ports/service-data.eraser.js";
import { isPastRetention } from "../domain/retention.js";
import {
  obsoleteData,
  sizeOf,
  withoutAwaited,
  type HeldData,
} from "../domain/services/obsolete-data.js";

/** Combien de sujets une requête ramène ; le passage enchaîne les tranches. */
export const SWEEP_SUBJECTS = 50;

export interface SeatingServiceSweepReport extends ErasedCounts {
  /** Les sujets vérifiés. */
  readonly subjects: number;
}

export class SweepServiceDataCommand {}

const NOTHING: ErasedCounts = { allergies: 0, celebrations: 0 };

/**
 * **L'effacement** (`plan-de-table.md`, § 11). À l'échéance, ou pour un sujet
 * que son application ne connaît plus, tout part. Avant, seulement ce qui ne
 * vaut plus : un convive mort ou remplacé, une réservation morte. Ce qu'un report
 * a laissé derrière lui attend la reprise du plan, jusqu'à l'échéance de la
 * nouvelle date.
 *
 * 🔴 Ne pas savoir n'efface jamais : une lecture en panne ou un type sans
 * application laisse les données du sujet, les autres passent, et le passage
 * finit en erreur pour que l'alerte parte. Idempotent.
 *
 * @sans-journal un nettoyage déclenché par la machine, l'acte de personne ; le
 * compte rendu est un nombre, sans convive ni réponse.
 */
@CommandHandler(SweepServiceDataCommand)
export class SweepServiceDataHandler implements ICommandHandler<
  SweepServiceDataCommand,
  SeatingServiceSweepReport
> {
  private readonly logger = new Logger(SweepServiceDataHandler.name);

  constructor(
    private readonly applications: SeatingApplications,
    private readonly eraser: ServiceDataEraser,
    private readonly clock: Clock,
  ) {}

  /** @throws {IncompleteServiceSweepError} des sujets n'ont pas pu être vérifiés. */
  async execute(): Promise<SeatingServiceSweepReport> {
    const failures: unknown[] = [];
    let report: SeatingServiceSweepReport = { subjects: 0, ...NOTHING };
    let after: SeatingRef | null = null;
    for (;;) {
      const page: readonly SeatingRef[] = await this.eraser.subjectsAfter(after, SWEEP_SUBJECTS);
      for (const [type, refs] of byType(page)) {
        const erased = await this.sweepType(type, refs, failures);
        report = {
          subjects: report.subjects + refs.length,
          allergies: report.allergies + erased.allergies,
          celebrations: report.celebrations + erased.celebrations,
        };
      }
      after = page.at(-1) ?? null;
      if (page.length < SWEEP_SUBJECTS) {
        break;
      }
    }
    if (failures.length > 0) {
      throw new IncompleteServiceSweepError(failures.length, failures[0]);
    }
    return report;
  }

  /** Les sujets d'une application. Sa panne ne prive pas les autres de leur passage. */
  private async sweepType(
    type: string,
    refs: readonly SeatingRef[],
    failures: unknown[],
  ): Promise<ErasedCounts> {
    let total = NOTHING;
    const attempt = async (refsAtStake: readonly SeatingRef[], work: () => Promise<void>) => {
      try {
        await work();
      } catch (error: unknown) {
        failures.push(...refsAtStake.map(() => error));
        this.logger.error(
          `Effacement impossible pour ${String(refsAtStake.length)} sujet(s) « ${type} » : ${nameOf(error)}`,
        );
      }
    };
    await attempt(refs, async () => {
      const application = this.applications.forSubject(type);
      if (application === null) {
        throw new UnservedSubjectTypeError(type);
      }
      const ends = await application.endsOf(refs.map(({ id }) => id));
      for (const ref of refs) {
        await attempt([ref], async () => {
          total = sum(total, await this.sweepSubject(ref, ends.get(ref.id), application));
        });
      }
    });
    return total;
  }

  private async sweepSubject(
    ref: SeatingRef,
    endsAt: Date | undefined,
    application: SeatingApplication,
  ): Promise<ErasedCounts> {
    if (endsAt === undefined) {
      return this.eraser.eraseAll(ref);
    }
    const past = isPastRetention(endsAt, this.clock.now());
    // Ce qu'on garde se lit AVANT les vivants : une réponse arrivée entre les
    // deux lectures n'est pas jugée sur des convives déjà lus.
    const held = await this.eraser.heldBy(ref);
    const obsolete = obsoleteData(held, past ? [] : await application.liveBookings(ref.id));
    if (sizeOf(obsolete) === 0) {
      return NOTHING;
    }
    const erasable = await this.erasableOf(ref, obsolete, application);
    if (past && sizeOf(erasable) === sizeOf(held)) {
      return this.eraser.eraseAll(ref);
    }
    return sizeOf(erasable) === 0 ? NOTHING : this.eraser.erase(ref, erasable);
  }

  /** Un report attend que son plan se reprenne, au plus tard à l'échéance du sujet qui remplace. */
  private async erasableOf(
    { id }: SeatingRef,
    obsolete: HeldData,
    application: SeatingApplication,
  ): Promise<HeldData> {
    const guests = await application.replacedGuests(
      id,
      obsolete.answers.map(({ guestRef }) => guestRef),
    );
    const bookings = await application.replacedBookings(id, obsolete.bookingRefs);
    return withoutAwaited(obsolete, this.awaited(guests), this.awaited(bookings));
  }

  private awaited(ends: ReadonlyMap<string, Date>): ReadonlySet<string> {
    const now = this.clock.now();
    return new Set([...ends].flatMap(([ref, endsAt]) => (isPastRetention(endsAt, now) ? [] : ref)));
  }
}

function byType(refs: readonly SeatingRef[]): ReadonlyMap<string, readonly SeatingRef[]> {
  const groups = new Map<string, SeatingRef[]>();
  for (const ref of refs) {
    groups.set(ref.type, [...(groups.get(ref.type) ?? []), ref]);
  }
  return groups;
}

function sum(a: ErasedCounts, b: ErasedCounts): ErasedCounts {
  return { allergies: a.allergies + b.allergies, celebrations: a.celebrations + b.celebrations };
}

/** Le nom seulement : un message d'erreur de base peut citer une ligne. */
function nameOf(error: unknown): string {
  return error instanceof Error ? error.name : "erreur inconnue";
}
