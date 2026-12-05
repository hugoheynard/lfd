import { Injectable } from "@nestjs/common";

import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import { CompanyLifecycleReader } from "../domain/ports/company-lifecycle.reader.js";
import type { CompanyStatus } from "../domain/value-objects/company-status.js";

@Injectable()
export class PrismaCompanyLifecycleReader extends CompanyLifecycleReader {
  constructor(private readonly companies: CompanySnapshots) {
    super();
  }

  async statusOf(companyId: string): Promise<CompanyStatus | null> {
    const row = await this.companies.of(companyId);
    return row?.status ?? null;
  }
}
