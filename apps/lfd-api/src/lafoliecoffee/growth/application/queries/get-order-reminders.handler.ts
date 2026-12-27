import type { OrderRemindersView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ExpectedOrders } from "../../../../recurring/channels/commerce/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  lastReminders,
  orderReminderRows,
  REMINDER_CONTACT_WINDOW_DAYS,
} from "../../domain/order-reminders.js";
import { OrderRemindersReader } from "../../domain/ports/order-reminders.reader.js";
import { parisDayOf } from "../../domain/sales-today.js";
import { GetOrderRemindersQuery } from "./get-order-reminders.query.js";

const DAY_MS = 86_400_000;

/**
 * Sept requêtes au plus, quel que soit le nombre de clients : les comptes et leurs contacts,
 * leurs dernières commandes, celles du jour visé, celles que les
 * récurrences attendent (deux requêtes), les contacts récents, puis
 * les commandes passées depuis ces contacts.
 */
@QueryHandler(GetOrderRemindersQuery)
export class GetOrderRemindersHandler implements IQueryHandler<
  GetOrderRemindersQuery,
  OrderRemindersView
> {
  constructor(
    private readonly reader: OrderRemindersReader,
    private readonly expectedOrders: ExpectedOrders,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetOrderRemindersQuery): Promise<OrderRemindersView> {
    const now = this.clock.now();
    const since = new Date(now.getTime() - REMINDER_CONTACT_WINDOW_DAYS * DAY_MS);
    const [companies, lastOrders, dayOrders, expected, noted] = await Promise.all([
      this.reader.companies(),
      this.reader.lastOrders(),
      this.reader.ordersFor(query.day),
      this.expectedOrders.forDay(query.day),
      this.reader.contactsSince(since),
    ]);
    const contacts = lastReminders(noted);
    const ordersSince =
      contacts.size === 0
        ? []
        : await this.reader.ordersAfter(
            new Map([...contacts].map(([companyId, contact]) => [companyId, contact.at])),
          );
    return {
      date: query.day,
      today: parisDayOf(now).day,
      contactWindowDays: REMINDER_CONTACT_WINDOW_DAYS,
      ordersForDay: dayOrders.total,
      offeredOrdersForDay: dayOrders.offered,
      rows: orderReminderRows(companies, {
        lastOrders,
        dayOrders,
        expected,
        contacts,
        ordersSince,
      }),
    };
  }
}
