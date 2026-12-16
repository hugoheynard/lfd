import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import type { ReturnLineKey } from "../domain/entities/supplier-return-state.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { citedLine, mutateReturn } from "./supplier-return-support.js";

export class RemoveSupplierReturnLineCommand {
  constructor(
    readonly returnId: string,
    readonly line: ReturnLineKey,
  ) {}
}

/** Retire une ligne d'un retour en brouillon. */
@CommandHandler(RemoveSupplierReturnLineCommand)
export class RemoveSupplierReturnLineHandler implements ICommandHandler<
  RemoveSupplierReturnLineCommand,
  void
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute({ returnId, line }: RemoveSupplierReturnLineCommand): Promise<void> {
    return mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      returnId,
      SUPPLIER_RETURN_FACTS.lineRemoved,
      (supplierReturn) => Promise.resolve(citedLine(supplierReturn.removeLine(line))),
    );
  }
}
