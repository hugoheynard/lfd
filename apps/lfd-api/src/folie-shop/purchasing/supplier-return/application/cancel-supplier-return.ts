import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { mutateReturn } from "./supplier-return-support.js";

export class CancelSupplierReturnCommand {
  constructor(readonly returnId: string) {}
}

/** Abandonne un retour en brouillon : il reste écrit. Abandonner deux fois ne fait rien. */
@CommandHandler(CancelSupplierReturnCommand)
export class CancelSupplierReturnHandler implements ICommandHandler<
  CancelSupplierReturnCommand,
  void
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ returnId }: CancelSupplierReturnCommand): Promise<void> {
    return mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      returnId,
      SUPPLIER_RETURN_FACTS.cancelled,
      (supplierReturn) => Promise.resolve(supplierReturn.cancel(this.clock.now()) ? {} : null),
    );
  }
}
