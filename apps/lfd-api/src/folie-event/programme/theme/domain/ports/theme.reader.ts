import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { ProgrammeStatus } from "../../../shared/domain/seen-version.js";
import type { ThemeSnapshot } from "../entities/theme.js";

export interface ThemeFilters {
  readonly status: ProgrammeStatus;
  readonly legalEntityId?: string | undefined;
}

/** La lecture, bornée aux sociétés de la personne. */
export abstract class ThemeReader {
  abstract list(filters: ThemeFilters, scope: CompanyScope): Promise<readonly ThemeSnapshot[]>;
  /** Ceux de ces identifiants qui existent dans le périmètre, archivés compris. */
  abstract among(ids: readonly string[], scope: CompanyScope): Promise<readonly ThemeSnapshot[]>;
  abstract one(id: string, scope: CompanyScope): Promise<ThemeSnapshot | null>;
}
