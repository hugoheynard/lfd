import type { FolieEventBusinessLedgerAccountView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import type { JournalPiece } from "../domain/journal-piece.js";
import { BusinessLedgerCodes } from "../domain/ports/business-ledger-accounts.ports.js";
import { JournalBacklog } from "./journal-backlog.js";
import { walledEntity } from "./ledger-support.js";

export class ListBusinessLedgerAccountsQuery {
  constructor(
    readonly legalEntityId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les sociétés facturées par une société émettrice**, une par SIREN, et
 * leur compte individuel s'il y en a un — de quoi décider à qui en ouvrir un.
 *
 * @throws {LedgerEntityNotFoundError}
 */
@QueryHandler(ListBusinessLedgerAccountsQuery)
export class ListBusinessLedgerAccountsHandler implements IQueryHandler<
  ListBusinessLedgerAccountsQuery,
  readonly FolieEventBusinessLedgerAccountView[]
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly backlog: JournalBacklog,
    private readonly codes: BusinessLedgerCodes,
  ) {}

  async execute(
    query: ListBusinessLedgerAccountsQuery,
  ): Promise<readonly FolieEventBusinessLedgerAccountView[]> {
    const entity = await walledEntity(
      await this.walls.of(query.staffUserId),
      this.names,
      query.legalEntityId,
    );
    const [pieces, codes] = await Promise.all([
      this.backlog.allPieces(entity.id),
      this.codes.of(entity.id),
    ]);
    return [...bySiren(pieces)].map(([siren, { name, pieceCount }]) => ({
      siren,
      name,
      pieceCount,
      code: codes.get(siren) ?? null,
    }));
  }
}

/** Dans l'ordre des rangs : la dernière pièce donne le nom. */
function bySiren(
  pieces: readonly JournalPiece[],
): ReadonlyMap<string, { readonly name: string; readonly pieceCount: number }> {
  const found = new Map<string, { name: string; pieceCount: number }>();
  for (const piece of pieces) {
    if (piece.buyerSiren === null) continue;
    const seen = found.get(piece.buyerSiren);
    found.set(piece.buyerSiren, { name: piece.buyerName, pieceCount: (seen?.pieceCount ?? 0) + 1 });
  }
  return found;
}
