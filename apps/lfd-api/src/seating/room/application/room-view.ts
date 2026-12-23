import type { SeatingRoomView } from "@lfd/backoffice-contracts";

import type { RoomSnapshot } from "../domain/entities/seating-room.js";

export function roomView(room: RoomSnapshot): SeatingRoomView {
  const { archivedAt, ...rest } = room;
  return { ...rest, archived: archivedAt !== null };
}
