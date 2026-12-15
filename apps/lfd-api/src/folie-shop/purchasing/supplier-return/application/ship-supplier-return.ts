import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierReturnDesk } from "../../../stock/channels/index.js";
import { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import { citedReturn, mutateReturn } from "./supplier-return-support.js";

export class ShipSupplierReturnCommand {
  constructor(readonly returnId: string) {}
}

/**
 * **Expédie un retour** (`plan-stock.md`, § 4.8) : ses pièces sortent du stock
 * et la valeur sortie se fige sur lui, dans la même transaction. Le retour se
 * verrouille d'abord, puis la valeur des articles, que l'écriture au stock
 * prend : lancé deux fois, un seul part.
 *
 * @throws {StockShortageError} des pièces promises, ou absentes de l'adresse.
 */
@CommandHandler(ShipSupplierReturnCommand)
export class ShipSupplierReturnHandler implements ICommandHandler<ShipSupplierReturnCommand, void> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly stock: SupplierReturnDesk,
    private readonly suppliers: SupplierReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute({ returnId }: ShipSupplierReturnCommand): Promise<void> {
    return mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      returnId,
      SUPPLIER_RETURN_FACTS.shipped,
      async (supplierReturn) => {
        const lines = supplierReturn.linesToShip();
        supplierReturn.ship(await this.stock.ship(supplierReturn.id, lines), this.clock.now());
        return citedReturn(this.suppliers, supplierReturn);
      },
    );
  }
}
