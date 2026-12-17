import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { instantToLocal } from "@lfd/contracts";

import { Clock } from "../../../../platform/time/clock.js";
import { CustomerBillingReadinessReader } from "../../../accounting/domain/ports/customer-billing-readiness.reader.js";
import { DeliveryAvailabilityReader } from "../../../delivery-availability/domain/ports/delivery-availability.reader.js";
import { CompanyOrderActivityReader } from "../../../orders/domain/ports/company-order-activity.reader.js";
import { DeliveryTimingsReader } from "../../domain/ports/delivery-timings.reader.js";
import { customersCsv } from "../../domain/services/customers-csv.js";
import { AdminCompanyReader } from "../../domain/ports/admin-company.reader.js";
import { ExportCustomersCsvQuery } from "./export-customers-csv.query.js";

/**
 * L'export CSV du portefeuille client.
 *
 * Des lectures ici, tout le format dans une fonction **pure** : c'est là qu'est
 * ce qui se trompe — un SIRET qu'un tableur lit en notation scientifique, un
 * point-virgule dans une raison sociale qui décale la ligne entière. Aucune de
 * ces pannes ne se voit à l'écran ; elles se voient dans le fichier, et un
 * fichier s'éprouve caractère par caractère.
 */
@QueryHandler(ExportCustomersCsvQuery)
export class ExportCustomersCsvHandler implements IQueryHandler<ExportCustomersCsvQuery, string> {
  constructor(
    private readonly companies: AdminCompanyReader,
    private readonly activity: CompanyOrderActivityReader,
    private readonly billing: CustomerBillingReadinessReader,
    private readonly timings: DeliveryTimingsReader,
    private readonly availability: DeliveryAvailabilityReader,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<string> {
    const [companies, activity, billing, timings, availability] = await Promise.all([
      this.companies.listAll("listed"),
      this.activity.all(),
      this.billing.all(),
      this.timings.all(),
      this.availability.current(),
    ]);
    return customersCsv({
      companies,
      activity,
      billing,
      timings,
      generalWindowMode: availability.windowMode,
      today: instantToLocal(this.clock.now()).day,
    });
  }
}
