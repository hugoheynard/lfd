import type { OrderAccess } from "@lfd/backoffice-contracts";

/** Régler qui peut commander un article (`plan-qui-peut-commander.md`, A5). */
export class SetOrderAccessCommand {
  constructor(
    readonly sku: string,
    readonly access: OrderAccess,
  ) {}
}
