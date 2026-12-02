import { LegalEntity } from "../../domain/entities/legal-entity.js";
import { LegalEntityRepository } from "../../domain/ports/legal-entity.repository.js";
import { LegalAddress } from "../../domain/value-objects/legal-address.js";
import { Siren } from "../../domain/value-objects/siren.js";

/** SIREN dont la clé de Luhn est bonne — un SIREN inventé se fait refuser. */
export const SIREN = "552100554";

/** Dépôt en mémoire : il rend l'agrégat, il n'écrit pas de colonnes. */
export class InMemoryEntities extends LegalEntityRepository {
  readonly rows = new Map<string, LegalEntity>();

  load(id: string): Promise<LegalEntity | null> {
    return Promise.resolve(this.rows.get(id) ?? null);
  }

  save(entity: LegalEntity): Promise<void> {
    this.rows.set(entity.id, entity);
    return Promise.resolve();
  }

  /**
   * Le doublé calcule la réponse au lieu de la simuler : un doublé qui rendrait
   * `true` en dur laisserait la règle « on n'archive pas la dernière » verte
   * quoi qu'il arrive.
   */
  hasAnotherActive(exceptId: string): Promise<boolean> {
    const other = [...this.rows.values()].some((e) => e.id !== exceptId && !e.archived);
    return Promise.resolve(other);
  }
}

/** Une entité déclarée par le domaine, sans ICS ni compte. */
export function sampleEntity(id = "le1"): LegalEntity {
  return LegalEntity.declare({
    id,
    name: "La Folie Douce",
    legalForm: "SAS",
    siren: Siren.create(SIREN),
    address: LegalAddress.create({
      line1: "12 rue du Fournil",
      line2: "",
      postalCode: "73000",
      city: "Chambéry",
      countryCode: "FR",
    }),
    rcs: "Chambéry B 552 100 554",
    shareCapitalCents: 1_000_000,
    vatNumber: "FR89552100554",
  });
}
