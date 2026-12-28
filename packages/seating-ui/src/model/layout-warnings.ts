import type {
  SeatingDoor,
  SeatingRoomSetupView,
  SeatingTableLayout,
} from "@lfd/backoffice-contracts";

import { blockWarnings } from "./blocks";
import { doorWarnings } from "./doors";
import { partitionWarnings, type WalledRoom } from "./partitions";
import { type LayoutWarning, outsideWarning } from "./room-draft";

/** Un sol et son décor, dans son repère. */
export interface DecoratedRoom extends WalledRoom {
  readonly doors: readonly SeatingDoor[];
}

/** Ce que des tables et le décor de leur espace se gênent. */
export function decorWarnings(
  { doors, ...room }: DecoratedRoom,
  tables: readonly SeatingTableLayout[],
): readonly LayoutWarning[] {
  return [
    outsideWarning(tables, room),
    ...blockWarnings(room.blocks ?? [], tables, room),
    ...partitionWarnings(tables, room),
    ...doorWarnings(doors, tables, room),
  ].filter((warning) => warning !== null);
}

/** Ce que ce décor change à chaque mise en place, sous le nom de celle-ci. */
export function setupWarnings(
  room: DecoratedRoom,
  setups: readonly SeatingRoomSetupView[],
): readonly LayoutWarning[] {
  // Le décor seul se dit une fois, sans nommer personne.
  const own = new Set(decorWarnings(room, []).map(({ message }) => message));
  return setups.flatMap(({ name, tables }) =>
    decorWarnings(room, tables)
      .filter(({ message }) => !own.has(message))
      // Ces tables ne sont pas celles qu'on dessine : leur numéro ne signale rien sur le plan.
      .map((warning) => ({
        ...warning,
        numbers: new Set<number>(),
        message: `${name} : ${warning.message}`,
      })),
  );
}
