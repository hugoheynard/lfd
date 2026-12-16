import type { StaffPermission } from "@lfd/backoffice-contracts";

/** Les lectures de l'annuaire permises à un appelant dont on connaît les droits. */
export class GetAgentReadsQuery {
  constructor(readonly permissions: readonly StaffPermission[]) {}
}
