import { instantToLocal, localToInstant } from "@lfd/contracts";
import type { ExpectedOrderView, OrderReminderRowView } from "@lfd/backoffice-contracts";

import type { ExpectedOrder } from "../../../recurring/channels/commerce/index.js";
import type {
  DayOrders,
  LastOrders,
  NotedReminder,
  OrderSinceContact,
  RemindableCompany,
} from "./ports/order-reminders.reader.js";

/**
 * Sur combien de jours un contact est relu. Au-delà, une commande ne se lit
 * plus comme la suite d'un appel ; la fenêtre borne aussi la lecture du journal.
 */
export const REMINDER_CONTACT_WINDOW_DAYS = 14;

const MIDNIGHT = "00:00";

/** Un contact, et l'instant à partir duquel une commande vient après lui. */
export interface DatedReminder extends NotedReminder {
  readonly at: Date;
}

/**
 * L'instant du contact. Noté le jour même, c'est celui de la note. Noté après
 * coup, l'heure de l'échange n'est écrite nulle part : on prend le début du
 * jour dit, pour ne pas manquer une commande passée dans la foulée.
 */
export function reminderInstant(contact: NotedReminder): Date {
  if (instantToLocal(contact.notedAt).day === contact.day) {
    return contact.notedAt;
  }
  return localToInstant(contact.day, MIDNIGHT) ?? contact.notedAt;
}

/** Le dernier contact de chaque compte. */
export function lastReminders(
  contacts: readonly NotedReminder[],
): ReadonlyMap<string, DatedReminder> {
  const last = new Map<string, DatedReminder>();
  for (const contact of contacts) {
    const at = reminderInstant(contact);
    const known = last.get(contact.companyId);
    if (known === undefined || at > known.at) {
      last.set(contact.companyId, { ...contact, at });
    }
  }
  return last;
}

/** Ce que la liste sait des commandes et des contacts, tous comptes réunis. */
export interface ReminderFacts {
  readonly lastOrders: LastOrders;
  readonly dayOrders: DayOrders;
  readonly expected: readonly ExpectedOrder[];
  readonly contacts: ReadonlyMap<string, DatedReminder>;
  readonly ordersSince: readonly OrderSinceContact[];
}

/**
 * Une ligne par compte. La suite d'un contact est la PREMIÈRE commande passée
 * après lui : c'est elle qui répond à l'appel, les suivantes sont le rythme du
 * client.
 */
export function orderReminderRows(
  companies: readonly RemindableCompany[],
  facts: ReminderFacts,
): readonly OrderReminderRowView[] {
  const first = firstOrders(facts);
  const expected = expectedOrders(facts.expected);
  return companies.map((company) => {
    const contact = facts.contacts.get(company.companyId);
    const order = first.get(company.companyId);
    const last = facts.lastOrders.ordered.get(company.companyId);
    const ordersForDay = facts.dayOrders.byCompany.get(company.companyId) ?? 0;
    return {
      ...company,
      lastOrderAt: last?.placedAt.toISOString() ?? null,
      lastOfferedAt: facts.lastOrders.offered.get(company.companyId)?.toISOString() ?? null,
      lastOrder:
        last === undefined
          ? null
          : {
              orderId: last.orderId,
              orderNumber: last.orderNumber,
              pretaxCents: last.pretaxCents,
            },
      orderedForDay: ordersForDay > 0,
      ordersForDay,
      expectedOrder: ordersForDay > 0 ? null : (expected.get(company.companyId) ?? null),
      lastContact:
        contact === undefined
          ? null
          : {
              contactId: contact.contactId,
              at: contact.at.toISOString(),
              day: contact.day,
              mode: contact.mode,
              by: contact.by,
              note: contact.note,
            },
      orderAfterContact:
        order === undefined
          ? null
          : {
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              placedAt: order.placedAt.toISOString(),
              serviceDay: order.serviceDay,
              origin: order.origin,
            },
    };
  });
}

/** Ce qui demande un geste passe devant ce qui se fera tout seul. */
const EXPECTED_URGENCY: Readonly<Record<ExpectedOrder["state"], number>> = {
  missed: 0,
  refused: 1,
  incomplete: 2,
  expected: 3,
};

/** Une réponse par compte : la plus pressante, quand il en attend plusieurs. */
function expectedOrders(orders: readonly ExpectedOrder[]): ReadonlyMap<string, ExpectedOrderView> {
  const kept = new Map<string, ExpectedOrderView>();
  for (const { companyId, source, state, reason } of orders) {
    const known = kept.get(companyId);
    if (known === undefined || EXPECTED_URGENCY[state] < EXPECTED_URGENCY[known.state]) {
      kept.set(companyId, { source, state, reason });
    }
  }
  return kept;
}

function firstOrders(facts: ReminderFacts): ReadonlyMap<string, OrderSinceContact> {
  const first = new Map<string, OrderSinceContact>();
  for (const order of facts.ordersSince) {
    const contact = facts.contacts.get(order.companyId);
    if (contact === undefined || order.placedAt <= contact.at) {
      continue;
    }
    const known = first.get(order.companyId);
    if (known === undefined || order.placedAt < known.placedAt) {
      first.set(order.companyId, order);
    }
  }
  return first;
}
