import { Injectable } from "@nestjs/common";

import { AppConfig } from "../../../platform/config/app-config.js";
import { InvoiceAutopilotSwitch } from "../domain/ports/invoice-autopilot-switch.js";

/** L'interrupteur lu dans `INVOICE_AUTOPILOT` (`off` par défaut). */
@Injectable()
export class ConfigInvoiceAutopilotSwitch extends InvoiceAutopilotSwitch {
  constructor(private readonly config: AppConfig) {
    super();
  }

  enabled(): boolean {
    return this.config.invoiceAutopilotEnabled();
  }
}
