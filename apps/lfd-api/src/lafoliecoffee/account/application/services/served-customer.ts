import type { Company } from "../../domain/entities/company.js";
import type { CompanyFollowsReader } from "../../domain/ports/company-follows.reader.js";
import type { CompanyRepository } from "../../domain/ports/company.repository.js";
import type {
  CounterCustomerDetailCard,
  CounterCustomerReader,
} from "../../domain/ports/counter-customer.reader.js";
import type { InHousePayerReader } from "../../domain/ports/in-house-payer.reader.js";

/** Un client que l'équipe peut servir : sa carte et son agrégat, d'accord entre eux. */
export interface ServedCustomer {
  readonly card: CounterCustomerDetailCard;
  readonly company: Company;
}

/** Ce que le **payeur** d'un client permet. */
export interface CustomerPayerStanding {
  readonly settlesOnAccount: boolean;
  readonly payerIsPublic: boolean;
  readonly payerIsInHouse: boolean;
}

/**
 * **Le client que le Comptoir sert**, ou `null` : inconnu et non actif se
 * confondent. Les événements servent les mêmes, et les comptes en attente en
 * plus (`AccountEventCustomers`).
 */
export async function servedCustomer(
  ports: { readonly customers: CounterCustomerReader; readonly companies: CompanyRepository },
  companyId: string,
): Promise<ServedCustomer | null> {
  const [card, company] = await Promise.all([
    ports.customers.activeCard(companyId),
    ports.companies.load(companyId),
  ]);
  // Les deux lectures doivent dire « servie » : une société passée entre-temps
  // en suspension ne s'ouvre pas sur la foi de la première.
  return card === null || company === null || !servedAtCounter(company.status)
    ? null
    : { card, company };
}

/**
 * Ce que permet la société que la commande facturerait à cet instant : le
 * principal suivi en `billing`, sinon elle-même.
 *
 * 🔴 `settlesOnAccount` est rendu par l'**agrégat** (`Company.settlesOnAccount`),
 * pas réécrit ici : la règle — un crédit accordé, un prélèvement non bloqué —
 * a une seule maison.
 */
export async function payerStandingOf(
  ports: {
    readonly companies: CompanyRepository;
    readonly follows: CompanyFollowsReader;
    readonly inHouse: InHousePayerReader;
  },
  company: Company,
  companyId: string,
  at: Date,
): Promise<CustomerPayerStanding> {
  const billing = await ports.follows.followsAt(companyId, "billing", at);
  // `null` : principal introuvable.
  const payer = billing === null ? company : await ports.companies.load(billing.parentId);
  const payerId = payer?.id ?? null;
  return {
    settlesOnAccount: payer !== null && servedAtCounter(payer.status) && payer.settlesOnAccount(),
    payerIsPublic: payer?.isPublic ?? false,
    payerIsInHouse: payerId !== null && (await ports.inHouse.isInHousePayer(payerId)),
  };
}

/**
 * Le comptoir sert un compte actif, et un compte ouvert au comptoir — que sa
 * passation au compte admet pour qui en a le droit (`plan-comptes-du-comptoir.md`, § 3.2).
 */
function servedAtCounter(status: Company["status"]): boolean {
  return status === "active" || status === "counter_opened";
}
