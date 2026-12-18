import type {
  FolieEventDoorCounterView,
  FolieEventDoorFlaggedPageView,
  FolieEventDoorFlaggedPassageView,
  FolieEventDoorFlaggedTicketView,
} from "@lfd/backoffice-contracts";

import type {
  DoorPageRequest,
  DoorTicketTally,
  FlaggedPassage,
  FlaggedPassagePage,
} from "../domain/door-flags.js";
import type { DoorPresence } from "../domain/door-presence.js";

/** Ce que l'équipe lit du compteur de la porte vit dans les contrats du back-office, qui le lit. */
export type {
  FolieEventDoorCounterView,
  FolieEventDoorFlaggedPageView,
  FolieEventDoorFlaggedPassageView,
  FolieEventDoorFlaggedTicketView,
};

/** Le compteur, les billets et la page des signalés, en une réponse. */
export function doorCounterView(
  tally: DoorTicketTally,
  presence: DoorPresence,
  maxAttendance: number | null,
  flagged: FlaggedPassagePage,
  page: DoorPageRequest,
): FolieEventDoorCounterView {
  const { ticketEntries, walkIns, exits, present, overMaximum, negative } = presence;
  return {
    entered: tally.entered,
    expected: tally.expected,
    ticketEntries,
    walkIns,
    exits,
    present,
    maxAttendance,
    overMaximum,
    negative,
    flagged: { items: flagged.items.map(flaggedPassageView), total: flagged.total, ...page },
  };
}

function flaggedPassageView(passage: FlaggedPassage): FolieEventDoorFlaggedPassageView {
  return {
    ...passage,
    deviceAt: passage.deviceAt.toISOString(),
    receivedAt: passage.receivedAt.toISOString(),
  };
}
