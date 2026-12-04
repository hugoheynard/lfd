import { HandedOverNoteVersionReader } from "../../../../delivery-notes/domain/ports/handed-over-note-version.reader.js";
import { OrderEngagementReader } from "../../../../orders/supplement/domain/ports/order-engagement.reader.js";
import {
  AdjustmentDraft,
  type AdjustmentDraftGesture,
  type AdjustmentDraftState,
} from "../../domain/entities/adjustment-draft.js";
import { DraftChangedConcurrentlyError } from "../../domain/errors/draft-errors.js";
import { AdjustmentDraftRepository } from "../../domain/ports/adjustment-draft.repository.js";
import { OpenDraftsReader } from "../../domain/ports/open-drafts.reader.js";

/**
 * **Les brouillons en mémoire**, avec ce que la base tient : un seul ouvert
 * par commande et par geste, et chaque écriture conditionnée sur l'état et
 * la révision lus. Joue les deux ports, lecture et écriture.
 */
export class MemoryDrafts extends AdjustmentDraftRepository {
  readonly rows = new Map<string, AdjustmentDraftState>();
  writes = 0;

  /** Le lecteur des brouillons ouverts, sur les mêmes lignes. */
  readonly reader = new MemoryOpenDrafts(this.rows);

  lockOpen(orderId: string, gesture: AdjustmentDraftGesture): Promise<AdjustmentDraft | null> {
    const row = [...this.rows.values()].find(
      (state) => state.orderId === orderId && state.gesture === gesture && state.status === "open",
    );
    return Promise.resolve(row === undefined ? null : AdjustmentDraft.rehydrate(row));
  }

  lockAndLoad(draftId: string): Promise<AdjustmentDraft | null> {
    const row = this.rows.get(draftId);
    return Promise.resolve(row === undefined ? null : AdjustmentDraft.rehydrate(row));
  }

  lockProposedFor(proposalId: string): Promise<AdjustmentDraft | null> {
    const row = [...this.rows.values()].find(
      (state) => state.proposalId === proposalId && state.status === "proposed",
    );
    return Promise.resolve(row === undefined ? null : AdjustmentDraft.rehydrate(row));
  }

  async hasOpen(orderId: string, gesture: AdjustmentDraftGesture): Promise<boolean> {
    return (await this.lockOpen(orderId, gesture)) !== null;
  }

  save(draft: AdjustmentDraft): Promise<void> {
    if (!draft.changed) {
      return Promise.resolve();
    }
    const state = draft.toSnapshot();
    const stored = this.rows.get(state.id);
    const origin = draft.origin;
    const conflict =
      origin === null
        ? stored !== undefined || this.otherOpen(state)
        : stored?.status !== origin.status ||
          stored.revision !== origin.revision ||
          this.otherOpen(state);
    if (conflict) {
      return Promise.reject(new DraftChangedConcurrentlyError());
    }
    this.rows.set(state.id, state);
    this.writes += 1;
    return Promise.resolve();
  }

  /** Un brouillon tel qu'il est rangé, pour poser une scène. */
  put(state: AdjustmentDraftState): void {
    this.rows.set(state.id, state);
  }

  private otherOpen(state: AdjustmentDraftState): boolean {
    return (
      state.status === "open" &&
      [...this.rows.values()].some(
        (row) =>
          row.id !== state.id &&
          row.orderId === state.orderId &&
          row.gesture === state.gesture &&
          row.status === "open",
      )
    );
  }
}

/** Le lecteur des brouillons ouverts ; chaque lecture garde les gestes demandés. */
export class MemoryOpenDrafts extends OpenDraftsReader {
  constructor(private readonly rows: ReadonlyMap<string, AdjustmentDraftState>) {
    super();
  }

  readonly reads: (readonly AdjustmentDraftGesture[])[] = [];

  openAmong(
    orderIds: readonly string[],
    gestures: readonly AdjustmentDraftGesture[],
  ): Promise<readonly AdjustmentDraftState[]> {
    this.reads.push(gestures);
    return Promise.resolve(
      [...this.rows.values()].filter(
        (row) =>
          orderIds.includes(row.orderId) && gestures.includes(row.gesture) && row.status === "open",
      ),
    );
  }
}

/** Les commandes engagées, nommées ; les autres ne le sont pas. Chaque lecture est comptée. */
export class ListedEngagements extends OrderEngagementReader {
  readonly engaged = new Set<string>();
  readonly asked: string[] = [];

  isEngaged(orderId: string): Promise<boolean> {
    this.asked.push(orderId);
    return Promise.resolve(this.engaged.has(orderId));
  }
}

/** La version du bon remis de chaque commande ; absente : pas de bon remis. */
export class ListedNoteVersions extends HandedOverNoteVersionReader {
  readonly versions = new Map<string, number>();

  versionOf(orderId: string): Promise<number | null> {
    return Promise.resolve(this.versions.get(orderId) ?? null);
  }
}

/** L'instant de la dernière écriture d'un brouillon semé ; comparé à lui-même seulement. */
const DRAFT_WRITTEN_AT = new Date(1_900_000_000_000);

/** Un brouillon ouvert de `orderId`, du geste `gesture`, à la révision `revision`. */
export function openDraftState(
  gesture: AdjustmentDraftGesture,
  revision = 2,
  orderId = "ord_1",
): AdjustmentDraftState {
  return {
    id: "draft_1",
    orderId,
    gesture,
    payload: {},
    noteContentVersion: 1,
    revision,
    updatedByStaffId: "fiche-auteur",
    updatedAt: DRAFT_WRITTEN_AT,
    status: "open",
    proposalId: null,
  };
}
