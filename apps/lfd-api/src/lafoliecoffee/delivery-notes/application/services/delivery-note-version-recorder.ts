import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import {
  DeliveryNoteVersionKeeper,
  type KeptDeliveryNote,
  type KeptDeliveryNoteVersion,
} from "../../domain/ports/delivery-note-version.keeper.js";
import { DeliveryNoteVersionWriter } from "../../domain/ports/delivery-note-version.writer.js";
import type { DeliveryNoteVersionCause } from "../../domain/services/delivery-note-version.js";
import { DeliveryNoteNotFoundError } from "../../domain/errors/delivery-note-errors.js";
import type { RenderedClientNote } from "../../domain/services/rendered-client-note.js";
import { DeliveryNoteDocuments } from "./delivery-note-documents.js";

/**
 * **Le gardien des versions du bon** (`documentation/commandes/reliquat/reliquat.md`, § 7) : compose le
 * BL client par {@link DeliveryNoteDocuments.clientNote} — le composeur de la
 * route du PDF — et le range. Appelé par le dépôt dans sa transaction : les
 * lectures du composeur voient le bon tel qu'il vient d'être écrit.
 *
 * Un refus du composeur (commande introuvable, bon sans en-tête) remonte et
 * annule l'écriture du bon : un contenu qui ne se fige pas ne s'écrit pas.
 */
@Injectable()
export class DeliveryNoteVersionRecorder extends DeliveryNoteVersionKeeper {
  constructor(
    private readonly documents: DeliveryNoteDocuments,
    private readonly writer: DeliveryNoteVersionWriter,
    private readonly clock: Clock,
  ) {
    super();
  }

  async keep(
    note: KeptDeliveryNote,
    contentVersion: number,
    cause: DeliveryNoteVersionCause,
  ): Promise<void> {
    await this.keepMany([{ note, contentVersion, cause }]);
  }

  /** Compose le lot par {@link DeliveryNoteDocuments.clientNotes}, puis le range en une fois. */
  override async keepMany(versions: readonly KeptDeliveryNoteVersion[]): Promise<void> {
    if (versions.length === 0) {
      return;
    }
    const rendered = await this.documents.clientNotes(versions.map(({ note }) => note));
    const recordedAt = this.clock.now();
    await this.writer.recordMany(
      versions.map((version, index) => ({
        noteId: version.note.id,
        contentVersion: version.contentVersion,
        cause: version.cause,
        rendered: renderedAt(rendered, index, version.note),
        recordedAt,
      })),
    );
  }
}

/** Le bon composé de ce rang : le composeur rend le lot dans l'ordre demandé. */
function renderedAt(
  rendered: readonly RenderedClientNote[],
  index: number,
  note: KeptDeliveryNote,
): RenderedClientNote {
  const found = rendered[index];
  if (found === undefined) {
    throw new DeliveryNoteNotFoundError(note.orderId, note.number);
  }
  return found;
}
