import type { EventApplications } from "../value-objects/event-applications.js";
import type { EventContact } from "../value-objects/event-contact.js";
import type { EventName } from "../value-objects/event-name.js";
import type { EventOrderTerms } from "../value-objects/event-order-terms.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import type { EventPurpose } from "../value-objects/event-purpose.js";
import type { EventOrderRecord } from "./event-order.js";
import type { FunctionSheetState } from "./function-sheet.js";

/** Ce que la déclaration demande. */
export interface EventDeclaration {
  readonly id: string;
  readonly name: EventName;
  readonly period: EventPeriod;
  readonly applications: EventApplications;
  readonly createdBy: string;
  readonly at: Date;
}

/** Les termes convenus, et qui les a posés. */
export interface EventOrderTermsRecord {
  readonly terms: EventOrderTerms;
  readonly updatedBy: string;
  readonly updatedAt: Date;
}

/** Le client sans compte, et qui l'a noté. */
export interface EventContactRecord {
  readonly contact: EventContact;
  readonly updatedBy: string;
  readonly updatedAt: Date;
}

/** L'état d'un événement, tel que la base le garde. */
export interface EventState {
  readonly id: string;
  readonly name: EventName;
  readonly period: EventPeriod;
  readonly applications: EventApplications;
  readonly archivedAt: Date | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly sheets: readonly FunctionSheetState[];
  readonly orderTerms: EventOrderTermsRecord | null;
  readonly contact: EventContactRecord | null;
  readonly orders: readonly EventOrderRecord[];
  readonly purpose: EventPurpose;
  /** L'entité qui organise, dans la liste des fournisseurs. */
  readonly organizerId: string | null;
}
