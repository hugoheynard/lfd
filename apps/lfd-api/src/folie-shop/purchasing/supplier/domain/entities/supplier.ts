import { CurrencyCode } from "../../../shared/domain/currency-code.js";
import {
  InvalidLeadDaysError,
  InvalidSupplierContactError,
  InvalidSupplierNameError,
  SupplierArchivedError,
  SupplierHasOpenInvoicesError,
  SupplierHasOpenOrdersError,
  SupplierHasOpenReturnsError,
} from "../errors/supplier-errors.js";
import { supplierCountry } from "../value-objects/supplier-country.js";

export type PurchasingStatus = "active" | "archived";

const NAME_MAX_LENGTH = 120;
const CONTACT_MAX_LENGTH = 300;
const LEAD_DAYS_MAX = 365;

/** Ce qu'on dit d'un fournisseur, à sa déclaration comme à sa correction. */
export interface SupplierDetails {
  readonly name: string;
  readonly countryCode: string;
  /** `null` ou vide : aucun contact. */
  readonly contact: string | null;
  readonly currencyCode: string;
  readonly manufacturingLeadDays: number;
  readonly transitLeadDays: number;
}

/** Le fournisseur à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface SupplierSnapshot extends SupplierDetails {
  readonly id: string;
  readonly status: PurchasingStatus;
}

/**
 * **Un fournisseur** (`plan-stock.md`, § 4.1) : à qui on achète, dans quelle
 * devise, et en combien de jours ça se fabrique et voyage — les prévisions
 * et la date estimée d'une commande s'en servent.
 *
 * Ce qu'il ne voit pas d'ici — les commandes ouvertes, l'unicité du nom —
 * lui est dit par le geste, et la base tient le dernier mot sur le nom.
 */
export class Supplier {
  private constructor(
    readonly id: string,
    private details: SupplierDetails,
    private currentStatus: PurchasingStatus,
  ) {}

  /** @throws {DomainError} un nom, un pays, une devise, un contact ou un délai invalide. */
  static declare(input: SupplierDetails & { readonly id: string }): Supplier {
    return new Supplier(input.id, validDetails(input), "active");
  }

  /** Relit un fournisseur rangé ; ses valeurs revalident. */
  static rehydrate(snapshot: SupplierSnapshot): Supplier {
    return new Supplier(snapshot.id, validDetails(snapshot), snapshot.status);
  }

  get name(): string {
    return this.details.name;
  }

  get currency(): CurrencyCode {
    return CurrencyCode.of(this.details.currencyCode);
  }

  get status(): PurchasingStatus {
    return this.currentStatus;
  }

  /** Les jours de fabrication puis de transport : ce qui sépare une commande de son arrivée. */
  get leadDays(): number {
    return this.details.manufacturingLeadDays + this.details.transitLeadDays;
  }

  /**
   * Corrige ce qu'on dit du fournisseur. Les commandes déjà écrites gardent
   * la devise qu'elles ont copiée.
   *
   * @returns `false` si rien ne change.
   */
  changeDetails(input: SupplierDetails): boolean {
    const next = validDetails(input);
    if (sameDetails(next, this.details)) {
      return false;
    }
    this.details = next;
    return true;
  }

  /**
   * @param openOrderReferences les commandes en brouillon ou passées du fournisseur.
   * @param openInvoiceNumbers ses factures en brouillon.
   * @param openReturnReferences ses retours en brouillon, ou expédiés et pas soldés.
   * @returns `false` s'il est déjà archivé.
   * @throws {SupplierHasOpenOrdersError} une commande est encore ouverte.
   * @throws {SupplierHasOpenInvoicesError} une facture n'est pas validée.
   * @throws {SupplierHasOpenReturnsError} un retour attend de partir, ou d'être soldé.
   */
  archive(
    openOrderReferences: readonly string[],
    openInvoiceNumbers: readonly string[],
    openReturnReferences: readonly string[],
  ): boolean {
    if (this.currentStatus === "archived") {
      return false;
    }
    if (openOrderReferences.length > 0) {
      throw new SupplierHasOpenOrdersError(this.name, openOrderReferences);
    }
    if (openInvoiceNumbers.length > 0) {
      throw new SupplierHasOpenInvoicesError(this.name, openInvoiceNumbers);
    }
    if (openReturnReferences.length > 0) {
      throw new SupplierHasOpenReturnsError(this.name, openReturnReferences);
    }
    this.currentStatus = "archived";
    return true;
  }

  /** @returns `false` s'il est déjà en service. */
  restore(): boolean {
    if (this.currentStatus === "active") {
      return false;
    }
    this.currentStatus = "active";
    return true;
  }

  /** @throws {SupplierArchivedError} on ne déclare, ne commande, ne facture ni ne renvoie rien à un fournisseur archivé. */
  assertActive(): void {
    if (this.currentStatus !== "active") {
      throw new SupplierArchivedError(this.name);
    }
  }

  toPersistence(): SupplierSnapshot {
    return { id: this.id, ...this.details, status: this.currentStatus };
  }
}

function validDetails(input: SupplierDetails): SupplierDetails {
  return {
    name: supplierName(input.name),
    countryCode: supplierCountry(input.countryCode),
    contact: supplierContact(input.contact),
    currencyCode: CurrencyCode.of(input.currencyCode).code,
    manufacturingLeadDays: leadDays("manufacturing", input.manufacturingLeadDays),
    transitLeadDays: leadDays("transit", input.transitLeadDays),
  };
}

function supplierName(value: string): string {
  const name = value.trim();
  if (name.length === 0 || name.length > NAME_MAX_LENGTH) {
    throw new InvalidSupplierNameError();
  }
  return name;
}

function supplierContact(value: string | null): string | null {
  const contact = value?.trim() ?? "";
  if (contact.length > CONTACT_MAX_LENGTH) {
    throw new InvalidSupplierContactError();
  }
  return contact.length === 0 ? null : contact;
}

function leadDays(which: "manufacturing" | "transit", value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > LEAD_DAYS_MAX) {
    throw new InvalidLeadDaysError(which, value);
  }
  return value;
}

function sameDetails(a: SupplierDetails, b: SupplierDetails): boolean {
  return (
    a.name === b.name &&
    a.countryCode === b.countryCode &&
    a.contact === b.contact &&
    a.currencyCode === b.currencyCode &&
    a.manufacturingLeadDays === b.manufacturingLeadDays &&
    a.transitLeadDays === b.transitLeadDays
  );
}
