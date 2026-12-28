import {
  EventLineNotFoundError,
  EventLinesOutdatedError,
  InvalidEventLineError,
} from "../errors/event-line-errors.js";
import {
  type EventLineRequest,
  type EventLineSources,
  judgedLine,
} from "../services/event-line-content.js";
import { EventLine, type EventLineState } from "./event-line.js";

/** Les lignes demandées d'une commande, et la révision sur laquelle elles ont été saisies. */
export interface EventLinesEdit {
  readonly expectedRevision: number;
  /** Dans l'ordre voulu ; une ligne en vigueur qui n'y est pas se retire. */
  readonly lines: readonly EventLineRequest[];
  readonly sources: EventLineSources;
}

/**
 * **Les lignes en vigueur d'une commande**, enregistrées d'un bloc. La révision
 * avance à chaque enregistrement : deux saisies parties de la même lecture ne
 * s'effacent pas, la seconde est refusée. Seules les lignes changées s'écrivent.
 */
export class EventLineBook {
  private readonly touched = new Set<EventLine>();
  private replaced = false;

  private constructor(
    private currentRevision: number,
    private lines: readonly EventLine[],
  ) {}

  static of(revision: number, states: readonly EventLineState[]): EventLineBook {
    return new EventLineBook(
      revision,
      states.map((state) => EventLine.rehydrate(state)),
    );
  }

  get revision(): number {
    return this.currentRevision;
  }

  get active(): readonly EventLine[] {
    return this.lines;
  }

  /** Les lignes neuves, modifiées ou retirées depuis le chargement. */
  get changed(): readonly EventLine[] {
    return [...this.touched];
  }

  /** Un enregistrement a eu lieu depuis le chargement : la révision s'écrit. */
  get isReplaced(): boolean {
    return this.replaced;
  }

  /**
   * Tout est jugé avant que rien ne change. Les autres refus sont ceux de
   * {@link judgedLine}.
   *
   * @throws {EventLinesOutdatedError} une autre personne a enregistré entre-temps.
   * @throws {EventLineNotFoundError} une ligne n'est pas de cette commande.
   * @throws {InvalidEventLineError} une ligne est envoyée deux fois.
   */
  replace(edit: EventLinesEdit, orderName: string, by: string, at: Date): void {
    if (edit.expectedRevision !== this.currentRevision) {
      throw new EventLinesOutdatedError(orderName);
    }
    assertDistinct(edit.lines);
    const judged = edit.lines.map((request, position) => {
      const line = request.isNew ? null : this.find(request.id);
      const content = judgedLine(request, position + 1, line?.snapshot ?? null, edit.sources);
      return { id: request.id, line, content, position };
    });
    const kept = new Set(judged.map(({ line }) => line));
    for (const line of this.lines.filter((candidate) => !kept.has(candidate))) {
      line.archive(by, at);
      this.touched.add(line);
    }
    this.lines = judged.map(({ id, line, content, position }) => {
      const next =
        line ??
        EventLine.rehydrate({
          ...content,
          id,
          position,
          updatedBy: by,
          updatedAt: at,
          archivedAt: null,
        });
      if (line === null || line.revise(content, position, by, at)) {
        this.touched.add(next);
      }
      return next;
    });
    this.currentRevision += 1;
    this.replaced = true;
  }

  private find(id: string): EventLine {
    const line = this.lines.find((candidate) => candidate.id === id);
    if (line === undefined) {
      throw new EventLineNotFoundError(id);
    }
    return line;
  }
}

function assertDistinct(lines: readonly EventLineRequest[]): void {
  const seen = new Set<string>();
  lines.forEach(({ id }, index) => {
    if (seen.has(id)) {
      throw new InvalidEventLineError(
        `la ligne ${String(index + 1)}`,
        "elle est envoyée deux fois — rechargez la page",
      );
    }
    seen.add(id);
  });
}
