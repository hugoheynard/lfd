import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SupplierReturnDesk } from "../../../stock/channels/index.js";
import { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import { CreditNumberTakenError } from "../domain/errors/supplier-return-errors.js";
import { CreditNumberHolders } from "../domain/ports/credit-number-holders.js";
import { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_FACTS } from "../domain/supplier-return-facts.js";
import {
  SupplierCredit,
  type SupplierCreditInput,
} from "../domain/value-objects/supplier-credit.js";
import { citedReturn, mutateReturn } from "./supplier-return-support.js";

export class CreditSupplierReturnCommand {
  constructor(
    readonly returnId: string,
    readonly credit: SupplierCreditInput,
  ) {}
}

/**
 * **Solde un retour par l'avoir du fournisseur** (`plan-stock.md`, § 4.8). Ce
 * que l'avoir rend de moins, ou de plus, que la valeur sortie devient un écart
 * de coût, dans la même transaction. Le journal cite l'avoir par son numéro,
 * jamais par son montant.
 */
@CommandHandler(CreditSupplierReturnCommand)
export class CreditSupplierReturnHandler implements ICommandHandler<
  CreditSupplierReturnCommand,
  void
> {
  constructor(
    private readonly returns: SupplierReturnRepository,
    private readonly numbers: CreditNumberHolders,
    private readonly stock: SupplierReturnDesk,
    private readonly suppliers: SupplierReader,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: CreditSupplierReturnCommand): Promise<void> {
    const now = this.clock.now();
    const credit = SupplierCredit.of(command.credit, instantToLocal(now).day);
    await mutateReturn(
      { returns: this.returns, journal: this.journal, uow: this.uow },
      command.returnId,
      SUPPLIER_RETURN_FACTS.credited,
      async (supplierReturn) => {
        supplierReturn.assertShipped();
        if (await this.numbers.isTaken(supplierReturn.supplierId, credit.number)) {
          throw new CreditNumberTakenError(credit.number);
        }
        const settlement = await this.stock.settleWithCredit(supplierReturn.id, credit.toConvert);
        supplierReturn.creditWith(credit, settlement, now);
        return {
          ...(await citedReturn(this.suppliers, supplierReturn)),
          creditNumber: credit.number,
        };
      },
    );
  }
}
