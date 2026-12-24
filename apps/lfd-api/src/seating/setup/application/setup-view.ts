import type { SeatingSetupView } from "@lfd/backoffice-contracts";

import type { SetupSnapshot } from "../domain/entities/seating-setup.js";

export function setupView({ archivedAt, ...setup }: SetupSnapshot): SeatingSetupView {
  return { ...setup, archived: archivedAt !== null };
}
