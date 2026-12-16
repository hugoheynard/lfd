import type {
  FolieShopStockCount as CountRow,
  FolieShopStockCountEntry as EntryRow,
  FolieShopStockCountLine as LineRow,
  FolieShopStockCountParticipant as ParticipantRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import type { CountLine, CountScope, CountSnapshot } from "../domain/entities/count-state.js";

export type CountWithParts = CountRow & {
  readonly lines: readonly LineRow[];
  readonly participants: readonly ParticipantRow[];
  readonly entries: readonly EntryRow[];
};

/** Ce qu'un inventaire charge. Des saisies, seulement les codes inconnus pas encore écartés. */
export const COUNT_PARTS = {
  lines: { orderBy: [{ binCode: "asc" }, { itemRef: "asc" }] },
  participants: { orderBy: [{ role: "asc" }, { staffUserId: "asc" }] },
  entries: {
    where: { kind: "scan", itemRef: null, dismissedAt: null },
    orderBy: [{ enteredAt: "asc" }, { entryId: "asc" }],
  },
} satisfies Prisma.FolieShopStockCountInclude;

export function toSnapshot(row: CountWithParts): CountSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    locationId: row.locationId,
    scope: scopeOf(row),
    status: row.status,
    openedAt: row.openedAt,
    finishedAt: row.finishedAt,
    validatedAt: row.validatedAt,
    cancelledAt: row.cancelledAt,
    approvedBy: row.approvedBy,
    sendBackReason: row.sendBackReason,
    releasedHolders: row.releasedHolders,
    lines: row.lines.map(({ itemRef, countId: _countId, ...line }) => ({ ...line, sku: itemRef })),
    participants: row.participants.map(({ staffUserId, role }) => ({ staffUserId, role })),
    setAside: row.entries.map(({ entryId, binId, code }) => ({ entryId, binId, code: code ?? "" })),
  };
}

export function scopeOf({ scope, scopeRefs }: Pick<CountRow, "scope" | "scopeRefs">): CountScope {
  switch (scope) {
    case "all":
      return { kind: "all" };
    case "items":
      return { kind: "items", skus: scopeRefs };
    case "bins":
      return { kind: "bins", binIds: scopeRefs };
  }
}

export function scopeRefsOf(scope: CountScope): string[] {
  if (scope.kind === "all") {
    return [];
  }
  return [...(scope.kind === "items" ? scope.skus : scope.binIds)];
}

/** La ligne telle qu'elle s'écrit, sans sa clé. */
export function lineColumns({
  sku: _sku,
  binId: _binId,
  ...line
}: CountLine): Omit<LineRow, "countId" | "binId" | "itemRef"> {
  return line;
}
