import type { PrismaService } from "../../platform/database/prisma.service.js";

/**
 * **L'accès du bloc à la base — et rien qu'à SES deux tables.** Une surface
 * énumérée, comme `PimPrismaService` et `MediaPrismaService` : le compilateur
 * refuse le reste. Les tables vivent encore dans le schéma `pim`
 * (`documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`, § 7).
 */
export abstract class AllergensPrismaService {
  abstract readonly allergenCategory: PrismaService["allergenCategory"];
  abstract readonly allergenEntry: PrismaService["allergenEntry"];
}
