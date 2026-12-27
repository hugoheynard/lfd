import type {
  FolieEventTicketingKeyRingView,
  FolieEventTicketingKeysView,
  FolieEventTicketingKeyView,
} from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  StaffAuthorDirectory,
  type StaffAuthors,
} from "../../../../staff/directory/domain/staff-author-directory.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TicketingKeyRingsReader } from "../domain/ports/ticketing-key-rings.reader.js";
import type { TicketingKeyRing } from "../domain/ticketing-key-ring.js";
import type { TicketingKey } from "../domain/ticketing-key.js";

export class ListTicketingKeysQuery {}

/**
 * **Les clés, pour l'équipe** (`plan-cles-des-billets.md`, § 5) : leurs dates,
 * leurs auteurs, leur état. Lues en base et non dans le trousseau : après un
 * geste enregistré mais pas appliqué, l'écran montre ce qui est enregistré.
 */
@QueryHandler(ListTicketingKeysQuery)
export class ListTicketingKeysHandler implements IQueryHandler<
  ListTicketingKeysQuery,
  FolieEventTicketingKeysView
> {
  constructor(
    private readonly rings: TicketingKeyRingsReader,
    private readonly authors: StaffAuthorDirectory,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<FolieEventTicketingKeysView> {
    const rings = await this.rings.all();
    const authors = await this.authors.identify(
      rings.flatMap((ring) =>
        ring.snapshot().flatMap(({ createdBy, withdrawal }) => [createdBy, withdrawal?.by ?? null]),
      ),
    );
    const at = this.clock.now();
    return { rings: rings.map((ring) => ringView(ring, authors, at)) };
  }
}

function ringView(
  ring: TicketingKeyRing,
  authors: StaffAuthors,
  at: Date,
): FolieEventTicketingKeyRingView {
  return {
    purpose: ring.purpose,
    canSign: ring.signingKey(at) !== null,
    keys: [...ring.snapshot()]
      .sort(newestFirst)
      .map((key) => keyView(key, ring.stateOf(key, at), authors)),
  };
}

/** Champ par champ : rien de la clé n'arrive à l'écran sans être nommé ici. */
function keyView(
  { id, signsFrom, createdAt, createdBy, withdrawal }: TicketingKey,
  state: FolieEventTicketingKeyView["state"],
  authors: StaffAuthors,
): FolieEventTicketingKeyView {
  return {
    id,
    state,
    signsFrom: signsFrom.toISOString(),
    createdAt: createdAt.toISOString(),
    createdBy:
      createdBy === null ? { by: "server" } : { by: "staff", name: authors.nameOf(createdBy) },
    withdrawn:
      withdrawal === null
        ? null
        : { at: withdrawal.at.toISOString(), name: authors.nameOf(withdrawal.by) },
  };
}

function newestFirst(a: TicketingKey, b: TicketingKey): number {
  return b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1);
}
