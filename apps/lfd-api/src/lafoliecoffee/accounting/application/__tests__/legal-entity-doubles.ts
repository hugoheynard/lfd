import type { EntityRecord } from "../../../../legal-entities/channels/readings/entity-records.js";
import {
  PrintableIdentity,
  type PrintableIdentityView,
} from "../../../../legal-entities/channels/readings/printable-identity.js";

/**
 * La société telle que l'application la lit au canal `legal-entities` : sa
 * fiche d'écran ET son identité imprimable, en un objet — les deux formes ne
 * se recouvrent que par l'identité, et un doublé peut tenir les deux.
 */
export type DeclaredEntity = EntityRecord & PrintableIdentityView;

const ICS_MISSING = "l'identifiant créancier (ICS)";
const ACCOUNT_MISSING = "le compte bancaire de l'entité";

/**
 * Une entité fraîchement déclarée, `le1` — sans ICS ni compte, comme le bloc
 * la rend après `LegalEntities.declare`.
 */
export function declaredEntity(overrides: Partial<DeclaredEntity> = {}): DeclaredEntity {
  return {
    id: "le1",
    name: "La Folie Douce",
    legalForm: "SAS",
    siren: "552100554",
    vatNumber: "",
    rcs: "",
    shareCapitalCents: 1_000_000,
    addressLine1: "12 rue du Fournil",
    addressLine2: "",
    postalCode: "73000",
    city: "Chambéry",
    countryCode: "FR",
    addressLines: ["12 rue du Fournil", "73000 Chambéry", "FR"],
    ics: "",
    creditorAccountLast4: "",
    creditorBic: "",
    creditorAccountHolder: "",
    creditorAccountLine1: "",
    creditorAccountLine2: "",
    creditorAccountPostalCode: "",
    creditorAccountCity: "",
    creditorAccountCountryCode: "",
    creditorIdentityFrozen: false,
    pendingCreditorAccount: null,
    archivedAt: null,
    archived: false,
    canCollect: false,
    missingToCollect: [ICS_MISSING, ACCOUNT_MISSING],
    hasLogo: false,
    isLastActive: true,
    ...overrides,
  };
}

/** La même entité, son ICS attribué : il ne lui manque plus que le compte. */
export function withIcs(entity: DeclaredEntity, ics: string): DeclaredEntity {
  return {
    ...entity,
    ics,
    missingToCollect: entity.missingToCollect.filter((missing) => missing !== ICS_MISSING),
  };
}

/** Le canal de l'identité, sur une mémoire : `null` pour un identifiant inconnu. */
export class FixedIdentities extends PrintableIdentity {
  readonly rows = new Map<string, PrintableIdentityView>();

  constructor(...entities: readonly PrintableIdentityView[]) {
    super();
    for (const entity of entities) {
      this.rows.set(entity.id, entity);
    }
  }

  of(legalEntityId: string): Promise<PrintableIdentityView | null> {
    return Promise.resolve(this.rows.get(legalEntityId) ?? null);
  }
}
