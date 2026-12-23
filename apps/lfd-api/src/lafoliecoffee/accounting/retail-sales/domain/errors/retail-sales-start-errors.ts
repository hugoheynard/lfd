import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/** La date de départ ne remonte pas le temps : le cabinet a pu compter ces ventes. */
export class RetailSalesStartInThePastError extends BusinessError {
  constructor(startsOn: string, today: string) {
    super(
      "accounting.retail_sales_start.in_the_past",
      `Le ${french(startsOn)} est passé : le cabinet a pu compter les ventes de ce jour. Choisir aujourd'hui (${french(today)}) ou un jour à venir.`,
    );
  }
}

/** Une vente existe : la date qui l'a admise ne bouge plus. */
export class RetailSalesStartLockedError extends BusinessError {
  constructor(entityName: string) {
    super(
      "accounting.retail_sales_start.locked",
      `${entityName} a déjà des ventes enregistrées : sa date de départ ne change plus. Pour arrêter ou reprendre autrement, voir l'équipe technique.`,
    );
  }
}

/** Sans premier fichier, rien ne dit où le cabinet en est. */
export class RetailSalesStartNeedsLedgerExportError extends BusinessError {
  constructor(entityName: string) {
    super(
      "accounting.retail_sales_start.no_ledger_export",
      `${entityName} n'a pas encore son premier fichier d'export comptable. Le générer dans Finance › Export comptable, puis poser la date de départ.`,
    );
  }
}

/** `AAAA-MM-JJ` → `JJ/MM/AAAA`, comme l'équipe l'écrit. */
function french(day: string): string {
  return day.split("-").reverse().join("/");
}
