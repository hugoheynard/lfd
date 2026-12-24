/**
 * **Le plan de table, côté écran** (`documentation/folie-event/plan-de-table.md`,
 * § 9). Ce paquet montre et propose ; l'application qui l'embarque appelle le
 * serveur et rend l'état relu. Il ne connaît aucun mot de billetterie, ni aucune adresse.
 */
export { SeatingFloor } from "./seating-floor/seating-floor";
export {
  FloorDesigner,
  type SpaceLayout,
  type SpaceMove,
  type TableChange,
} from "./floor-designer/floor-designer";
export { spaceName, tablesIn } from "./model/spaces";
export { TableForm } from "./table-form/table-form";
export { TableModelForm, type TableModelDescription } from "./table-model-form/table-model-form";
export { spacePerGuestCm } from "./model/table-sections";
export { RoomEditor } from "./room-editor/room-editor";
export { SetupEditor } from "./setup-editor/setup-editor";
export { type PartyDetachment, type PartyLock, SeatingBoard } from "./seating-board/seating-board";
export { PartyRequests, type RequestDecision } from "./party-requests/party-requests";
export { type SeatingDrag, UnitCard } from "./unit-card/unit-card";
export { TableSeats } from "./table-seats/table-seats";
export { PlacePanel, type PlacePanelData } from "./place-panel/place-panel";
export {
  GuestMovePanel,
  type GuestMovePanelData,
  type GuestSpot,
} from "./guest-move-panel/guest-move-panel";
export { GatherPanel, type GatherPanelData } from "./gather-panel/gather-panel";
export type { FloorTable } from "./model/geometry";
export {
  centimetresOf,
  metresOf,
  openSeatCount,
  type RoomDrawing,
  type SetupDrawing,
} from "./model/room-draft";
export { guestCountLabel, seatCountLabel, tableCountLabel, unitsOf } from "./model/placement";
export { ServiceSheet } from "./service-sheet/service-sheet";
export { ServiceGuestLine } from "./service-guest-line/service-guest-line";
export { CelebrationLine } from "./celebration-line/celebration-line";
export { AllergiesForm } from "./allergies-form/allergies-form";
export { CelebrationForm } from "./celebration-form/celebration-form";
export {
  celebratingBookingsOf,
  type CelebratingBooking,
  clockLabel,
  serviceGuestName,
} from "./model/service-sheet";
