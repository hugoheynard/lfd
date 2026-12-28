import { instantToLocal, localToInstant } from "@lfd/contracts";
import type {
  ExpectedOrderView,
  OrderAfterContactView,
  OrderReminderRowView,
  ReminderSubAccountsView,
} from "@lfd/backoffice-contracts";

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
 *
 * Un compte principal se lit avec ses sous-comptes : c'est lui qu'on appelle, et
 * ce sont souvent eux qui commandent.
 */
export function orderReminderRows(
  companies: readonly RemindableCompany[],
  facts: ReminderFacts,
): readonly OrderReminderRowView[] {
  const groups = subAccountsByPrincipal(companies);
  const expected = expectedOrders(facts.expected);
  return companies.map((company) => {
    const contact = facts.contacts.get(company.companyId);
    const subAccounts = groups.get(company.companyId) ?? [];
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
              isFirst: last.isFirst,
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
      subAccounts: subAccountsView(subAccounts, facts),
      orderAfterContact:
        contact === undefined ? null : orderAfter(contact.at, company, subAccounts, facts),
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

/** Les sous-comptes de chaque compte principal de la liste. */
function subAccountsByPrincipal(
  companies: readonly RemindableCompany[],
): ReadonlyMap<string, readonly RemindableCompany[]> {
  const groups = new Map<string, RemindableCompany[]>();
  for (const company of companies) {
    if (company.parent !== null) {
      const group = groups.get(company.parent.id) ?? [];
      group.push(company);
      groups.set(company.parent.id, group);
    }
  }
  return groups;
}

/**
 * Depuis quand chercher les commandes de chaque compte : son dernier contact,
 * ou celui de son principal s'il est plus ancien.
 */
export function ordersWantedSince(
  companies: readonly RemindableCompany[],
  contacts: ReadonlyMap<string, DatedReminder>,
): ReadonlyMap<string, Date> {
  const since = new Map<string, Date>();
  for (const { companyId, parent } of companies) {
    const own = contacts.get(companyId)?.at;
    const principal = parent === null ? undefined : contacts.get(parent.id)?.at;
    const from =
      own === undefined || (principal !== undefined && principal < own) ? principal : own;
    if (from !== undefined) {
      since.set(companyId, from);
    }
  }
  return since;
}

function subAccountsView(
  subAccounts: readonly RemindableCompany[],
  facts: ReminderFacts,
): ReminderSubAccountsView | null {
  if (subAccounts.length === 0) {
    return null;
  }
  const last = subAccounts
    .flatMap(({ companyId }) => facts.lastOrders.ordered.get(companyId)?.placedAt ?? [])
    .reduce<Date | null>((latest, at) => (latest === null || at > latest ? at : latest), null);
  return {
    count: subAccounts.length,
    orderedForDay: subAccounts.filter(({ companyId }) => facts.dayOrders.byCompany.has(companyId))
      .length,
    lastOrderAt: last?.toISOString() ?? null,
  };
}

/** La première commande passée après le contact, par le client ou un de ses sous-comptes. */
function orderAfter(
  at: Date,
  company: RemindableCompany,
  subAccounts: readonly RemindableCompany[],
  facts: ReminderFacts,
): OrderAfterContactView | null {
  const names = new Map(subAccounts.map(({ companyId, name }) => [companyId, name]));
  const since = facts.ordersSince.filter(
    ({ companyId, placedAt }) =>
      placedAt > at && (companyId === company.companyId || names.has(companyId)),
  );
  const [head, ...rest] = since;
  if (head === undefined) {
    return null;
  }
  const first = rest.reduce(
    (earliest, order) => (order.placedAt < earliest.placedAt ? order : earliest),
    head,
  );
  return {
    orderId: first.orderId,
    orderNumber: first.orderNumber,
    placedAt: first.placedAt.toISOString(),
    serviceDay: first.serviceDay,
    origin: first.origin,
    subAccountName: names.get(first.companyId) ?? null,
    subAccountsSince: new Set(
      since.map(({ companyId }) => companyId).filter((companyId) => names.has(companyId)),
    ).size,
  };
}
