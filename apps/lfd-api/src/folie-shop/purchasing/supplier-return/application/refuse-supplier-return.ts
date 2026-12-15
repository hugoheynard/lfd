import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierReturnDesk } from "../../../stock/channels/index.js";
import { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { citedReturn, mutateReturn } from "./supplier-return-support.js";

export class RefuseSupplierReturnCommand {
  constructor(
    readonly returnId: string,
    readonly reason: string,
  ) {}
}

/**
 * **Constate que le fournisseur ne rend rien** (`plan-stock.md`, § 4.8) : le
 * retour se solde, et toute la valeur sortie devient un écart de coût. Le
 * journal dit le geste, pas le motif : il peut citer un montant.
 */
@CommandHandler(RefuseSupplierReturnCommand)
export class RefuseSupplierReturnHandler implements ICommandHandler<
  RefuseSupplierReturnCommand,
  void
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly stock: SupplierReturnDesk,
    private readonly suppliers: SupplierReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ returnId, reason }: RefuseSupplierReturnCommand): Promise<void> {
    return mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      returnId,
      SUPPLIER_RETURN_FACTS.refused,
      async (supplierReturn) => {
        supplierReturn.refuse(reason, this.clock.now());
        await this.stock.settleWithoutCredit(supplierReturn.id);
        return citedReturn(this.suppliers, supplierReturn);
      },
    );
  }
}
