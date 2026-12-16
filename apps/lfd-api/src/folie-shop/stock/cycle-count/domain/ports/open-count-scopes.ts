import type { CountScope } from "../../../count/domain/entities/count-state.js";

/** Ce que comptent les inventaires ouverts d'un emplacement. */
export abstract class OpenCountScopes {
  abstract at(locationId: string): Promise<readonly CountScope[]>;
}
