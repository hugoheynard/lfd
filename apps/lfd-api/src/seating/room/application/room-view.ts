import type { SeatingRoomView } from "@lfd/backoffice-contracts";

import type { SetupSnapshot } from "../../setup/domain/entities/seating-setup.js";
import type { RoomSnapshot } from "../domain/entities/seating-room.js";

/** @param inService des mises en place en service, déjà par nom ; seules les siennes sont gardées. */
export function roomView(
  { archivedAt, ...room }: RoomSnapshot,
  inService: readonly SetupSnapshot[],
): SeatingRoomView {
  return {
    ...room,
    setups: inService
      .filter(({ roomId }) => roomId === room.id)
      .map(({ id, name, tables }) => ({ id, name, tables })),
    archived: archivedAt !== null,
  };
}
