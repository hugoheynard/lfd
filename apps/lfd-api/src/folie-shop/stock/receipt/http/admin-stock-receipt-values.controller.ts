import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { type ArticleLabel } from "../../../catalogue/channels/index.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GetReceiptValueQuery, type ReceiptValueView } from "../application/get-receipt-value.js";
import { SetReceiptRateCommand } from "../application/set-receipt-rate.js";
import { rateText } from "../domain/value-objects/exchange-rate.js";
import type { ReceiptStatus } from "../domain/entities/receipt-state.js";
import { receiptRateSchema, type ReceiptRateBody } from "./stock-receipt-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** La valeur d'une réception telle que la route la rend : les millicentimes en texte, exacts. */
export interface ReceiptValueBody {
  readonly id: string;
  readonly shipmentReference: string;
  readonly status: ReceiptStatus;
  readonly currencies: readonly {
    readonly code: string;
    readonly rate: {
      readonly perEuro: string;
      readonly ratedOn: string;
      readonly source: string;
    } | null;
  }[];
  readonly entered: {
    readonly lines: readonly {
      readonly lineId: string;
      readonly orderReference: string;
      readonly sku: string;
      readonly article: ArticleLabel | null;
      readonly pieces: number;
      readonly unitPriceMinor: number;
      readonly currencyCode: string;
      readonly goodsMillicents: string;
      readonly landedMillicents: string;
    }[];
    readonly offOrder: readonly {
      readonly sku: string;
      readonly article: ArticleLabel | null;
      readonly pieces: number;
      readonly valueMillicents: string;
    }[];
    readonly unallocatedMillicents: string;
    readonly totalMillicents: string;
  } | null;
}

/**
 * **Le change et la valeur d'une réception** (`plan-stock.md`, § 4.6, § 9.1).
 *
 * À part des réceptions parce que le coût est une information de direction
 * (§ 2) : le droit est `folie_shop_stock_value`. Monté sous `/folie-shop` :
 * `/folie-shop/admin/stock-value/receipts`.
 */
@Controller("admin/stock-value/receipts")
@AdminSurface("folie_shop_stock_value")
export class AdminStockReceiptValuesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id")
  @AgentRead("Le taux de change et la valeur d'une réception de la Folie Shop")
  async one(@Param("id") id: string): Promise<ReceiptValueBody> {
    const view = await this.queries.execute<GetReceiptValueQuery, ReceiptValueView>(
      new GetReceiptValueQuery(id),
    );
    return bodyOf(view);
  }

  /** Le taux d'une devise pour cette réception, jusqu'à sa validation. */
  @Put(":id/rates/:currencyCode")
  @HttpCode(204)
  @Idempotent("pose une valeur : le même taux ne change rien")
  async setRate(
    @Param("id") id: string,
    @Param("currencyCode") currencyCode: string,
    @Body(new ZodBody(receiptRateSchema)) body: ReceiptRateBody,
  ): Promise<void> {
    await this.commands.execute<SetReceiptRateCommand, void>(
      new SetReceiptRateCommand(id, currencyCode, body.perEuro, body.ratedOn, body.source),
    );
  }
}

function bodyOf({ currencies, entered, ...view }: ReceiptValueView): ReceiptValueBody {
  return {
    ...view,
    currencies: currencies.map(({ code, rate }) => ({
      code,
      rate:
        rate === null
          ? null
          : { perEuro: rateText(rate.perEuroMicros), ratedOn: rate.ratedOn, source: rate.source },
    })),
    entered:
      entered === null
        ? null
        : {
            lines: entered.lines.map((line) => ({
              ...line,
              goodsMillicents: String(line.goodsMillicents),
              landedMillicents: String(line.landedMillicents),
            })),
            offOrder: entered.offOrder.map((item) => ({
              ...item,
              valueMillicents: String(item.valueMillicents),
            })),
            unallocatedMillicents: String(entered.unallocatedMillicents),
            totalMillicents: String(entered.totalMillicents),
          },
  };
}
