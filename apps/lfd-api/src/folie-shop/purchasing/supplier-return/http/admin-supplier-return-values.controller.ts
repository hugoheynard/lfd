import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CreditSupplierReturnCommand } from "../application/credit-supplier-return.js";
import {
  GetSupplierReturnValueQuery,
  type SupplierReturnValueView,
} from "../application/get-supplier-return-value.js";
import { supplierCreditSchema, type SupplierCreditBody } from "./supplier-return-payloads.js";

type CreditView = NonNullable<SupplierReturnValueView["credit"]>;

/** Les millicentimes et les taux en texte, exacts au-delà de 2⁵³. */
export interface SupplierReturnValueBody extends Omit<
  SupplierReturnValueView,
  "lines" | "shippedMillicents" | "credit" | "varianceMillicents"
> {
  readonly lines: readonly (Omit<SupplierReturnValueView["lines"][number], "valueMillicents"> & {
    readonly valueMillicents: string | null;
  })[];
  readonly shippedMillicents: string;
  readonly credit:
    | (Omit<CreditView, "perEuroMicros" | "valueMillicents"> & {
        readonly perEuroMicros: string;
        readonly valueMillicents: string;
      })
    | null;
  readonly varianceMillicents: string | null;
}

/**
 * **Ce que vaut un retour au fournisseur, et son avoir** (`plan-stock.md`,
 * § 4.8). À part des retours parce que le coût est une information de
 * direction (§ 2) : le droit est `folie_shop_stock_value`. Monté sous
 * `/folie-shop` : `/folie-shop/admin/purchasing/supplier-return-values/:id`.
 */
@Controller("admin/purchasing/supplier-return-values/:id")
@AdminSurface("folie_shop_stock_value")
export class AdminSupplierReturnValuesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("La valeur d'un retour au fournisseur de la Folie Shop et l'avoir reçu")
  async one(@Param("id") id: string): Promise<SupplierReturnValueBody> {
    const view = await this.queries.execute<GetSupplierReturnValueQuery, SupplierReturnValueView>(
      new GetSupplierReturnValueQuery(id),
    );
    const { credit } = view;
    return {
      ...view,
      lines: view.lines.map((line) => ({ ...line, valueMillicents: text(line.valueMillicents) })),
      shippedMillicents: String(view.shippedMillicents),
      credit:
        credit === null
          ? null
          : {
              ...credit,
              perEuroMicros: String(credit.perEuroMicros),
              valueMillicents: String(credit.valueMillicents),
            },
      varianceMillicents: text(view.varianceMillicents),
    };
  }

  /** L'avoir du fournisseur : il solde le retour. */
  @Post("credit")
  @HttpCode(204)
  @Idempotent("un retour ne se solde pas deux fois : le rejeu est refusé (409)")
  async credit(
    @Param("id") id: string,
    @Body(new ZodBody(supplierCreditSchema)) body: SupplierCreditBody,
  ): Promise<void> {
    await this.commands.execute<CreditSupplierReturnCommand, void>(
      new CreditSupplierReturnCommand(id, body),
    );
  }
}

function text(value: bigint | null): string | null {
  return value === null ? null : String(value);
}
