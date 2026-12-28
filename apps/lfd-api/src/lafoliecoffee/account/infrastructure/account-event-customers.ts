import { Injectable } from "@nestjs/common";

import {
  EventCustomers,
  type EventCustomer,
  type EventCustomerBuyer,
} from "../../../events/channels/commerce/index.js";
import { Clock } from "../../../platform/time/clock.js";
import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { payerStandingOf, servedCustomer } from "../application/services/served-customer.js";
import type { Company } from "../domain/entities/company.js";
import { CompanyFollowsReader } from "../domain/ports/company-follows.reader.js";
import { CompanyMemberReader } from "../domain/ports/company-member.repository.js";
import { CompanyRepository } from "../domain/ports/company.repository.js";
import { CounterCustomerReader } from "../domain/ports/counter-customer.reader.js";
import { InHousePayerReader } from "../domain/ports/in-house-payer.reader.js";

/** Ce qu'on lit d'une personne pour la nommer. */
interface NamedPerson {
  readonly userId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string;
}

/** La société choisie, et l'acheteur d'ouverture d'un compte du comptoir. */
interface ChosenCompany {
  readonly company: Company;
  readonly openingBuyer: NamedPerson | null;
}

/**
 * **Le client d'un événement** — le port que les événements déclarent,
 * implémenté par les comptes : les clients que sert le Comptoir, avec la même
 * règle de payeur, et les comptes **en attente** en plus. Un nouveau client
 * s'ouvre depuis l'événement ; le Comptoir, lui, continue de le refuser.
 */
@Injectable()
export class AccountEventCustomers extends EventCustomers {
  constructor(
    private readonly customers: CounterCustomerReader,
    private readonly companies: CompanyRepository,
    private readonly snapshots: CompanySnapshots,
    private readonly members: CompanyMemberReader,
    private readonly follows: CompanyFollowsReader,
    private readonly inHouse: InHousePayerReader,
    private readonly clock: Clock,
  ) {
    super();
  }

  async find(companyId: string): Promise<EventCustomer | null> {
    const chosen = (await this.served(companyId)) ?? (await this.pending(companyId));
    if (chosen === null) {
      return null;
    }
    const { company } = chosen;
    const [buyers, payer] = await Promise.all([
      this.buyersOf(companyId, chosen.openingBuyer),
      payerStandingOf(
        { companies: this.companies, follows: this.follows, inHouse: this.inHouse },
        company,
        companyId,
        this.clock.now(),
      ),
    ]);
    return {
      name: company.displayName(),
      isPending: company.status === "pending",
      buyers,
      ...payer,
      // En attente, jamais au compte — même rattaché à un principal qui l'est.
      settlesOnAccount: company.status !== "pending" && payer.settlesOnAccount,
    };
  }

  private async served(companyId: string): Promise<ChosenCompany | null> {
    const served = await servedCustomer(
      { customers: this.customers, companies: this.companies },
      companyId,
    );
    return served === null
      ? null
      : { company: served.company, openingBuyer: served.card.openingBuyer ?? null };
  }

  /** Un compte en attente, sauf supprimé : l'agrégat ne porte pas cette marque. */
  private async pending(companyId: string): Promise<ChosenCompany | null> {
    const [snapshot, company] = await Promise.all([
      this.snapshots.of(companyId),
      this.companies.load(companyId),
    ]);
    return snapshot === null || snapshot.archived || company?.status !== "pending"
      ? null
      : { company, openingBuyer: null };
  }

  /** Invités compris : un détenteur ouvert sans e-mail n'est pas encore « actif ». */
  private async buyersOf(
    companyId: string,
    openingBuyer: NamedPerson | null,
  ): Promise<readonly EventCustomerBuyer[]> {
    const members = await this.members.listOf(companyId);
    const people: readonly NamedPerson[] = [
      ...members.filter((member) => member.status !== "disabled"),
      ...(openingBuyer === null ? [] : [openingBuyer]),
    ];
    return people.map((person) => ({ userId: person.userId, name: usualName(person) }));
  }
}

/** Le nom d'usage, ou l'e-mail quand la personne n'en a pas encore. */
function usualName(person: NamedPerson): string {
  const name = `${person.firstName} ${person.lastName}`.trim();
  return name === "" ? person.email : name;
}
