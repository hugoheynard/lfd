import { programmeName } from "../../../shared/domain/programme-name.js";
import { assertSeenVersion, type ProgrammeStatus } from "../../../shared/domain/seen-version.js";
import { ArchivedVenueError, InvalidMaxAttendanceError } from "../errors/venue-errors.js";
import { VenueAddress, type VenueAddressParts } from "../value-objects/venue-address.js";

export interface VenueDetails {
  readonly name: string;
  readonly address: VenueAddressParts;
  /** Combien de personnes peuvent s'y trouver en même temps. Se tient à la porte. */
  readonly maxAttendance: number;
}

export interface VenueSnapshot extends VenueDetails {
  readonly id: string;
  readonly legalEntityId: string;
  readonly status: ProgrammeStatus;
  readonly version: number;
}

type Change<T> = { readonly from: T; readonly to: T };
export interface VenueChanges {
  readonly name?: Change<string>;
  readonly address?: Change<string>;
  readonly maxAttendance?: Change<number>;
}

interface CheckedDetails {
  readonly name: string;
  readonly address: VenueAddress;
  readonly maxAttendance: number;
}

function checked(details: VenueDetails): CheckedDetails {
  if (!Number.isSafeInteger(details.maxAttendance) || details.maxAttendance < 1) {
    throw new InvalidMaxAttendanceError();
  }
  return {
    name: programmeName(details.name),
    address: VenueAddress.of(details.address),
    maxAttendance: details.maxAttendance,
  };
}

/**
 * **Un lieu**, d'une seule société et pour toujours : aucun geste ne l'en
 * change. Ses événements le lisent en direct, donc le corriger les corrige.
 */
export class Venue {
  private constructor(
    readonly id: string,
    readonly legalEntityId: string,
    private details: CheckedDetails,
    private currentStatus: ProgrammeStatus,
    private currentVersion: number,
  ) {}

  static declare(
    identity: { readonly id: string; readonly legalEntityId: string },
    details: VenueDetails,
  ): Venue {
    return new Venue(identity.id, identity.legalEntityId, checked(details), "active", 1);
  }

  static rehydrate(row: VenueSnapshot): Venue {
    return new Venue(row.id, row.legalEntityId, checked(row), row.status, row.version);
  }

  get name(): string {
    return this.details.name;
  }

  /** Corrige la fiche. `null` : elle disait déjà cela. */
  correct(details: VenueDetails, seenVersion: number): VenueChanges | null {
    const next = checked(details);
    const changes = changesBetween(this.details, next);
    if (Object.keys(changes).length === 0) {
      return null;
    }
    assertSeenVersion(this.currentVersion, seenVersion, this.name);
    if (this.currentStatus === "archived") {
      throw new ArchivedVenueError(this.name);
    }
    this.details = next;
    this.currentVersion += 1;
    return changes;
  }

  /** `false` : déjà archivé. */
  archive(seenVersion: number): boolean {
    return this.moveTo("archived", seenVersion);
  }

  /** `false` : déjà en service. */
  restoreToService(seenVersion: number): boolean {
    return this.moveTo("active", seenVersion);
  }

  toPersistence(): VenueSnapshot {
    return {
      id: this.id,
      legalEntityId: this.legalEntityId,
      name: this.details.name,
      address: this.details.address.parts,
      maxAttendance: this.details.maxAttendance,
      status: this.currentStatus,
      version: this.currentVersion,
    };
  }

  private moveTo(status: ProgrammeStatus, seenVersion: number): boolean {
    if (this.currentStatus === status) {
      return false;
    }
    assertSeenVersion(this.currentVersion, seenVersion, this.name);
    this.currentStatus = status;
    this.currentVersion += 1;
    return true;
  }
}

function changesBetween(from: CheckedDetails, to: CheckedDetails): VenueChanges {
  return {
    ...(from.name === to.name ? {} : { name: { from: from.name, to: to.name } }),
    ...(from.address.equals(to.address)
      ? {}
      : { address: { from: from.address.toString(), to: to.address.toString() } }),
    ...(from.maxAttendance === to.maxAttendance
      ? {}
      : { maxAttendance: { from: from.maxAttendance, to: to.maxAttendance } }),
  };
}
