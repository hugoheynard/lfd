import type { UserProfileRecord } from "./user-profile.repository.js";

/**
 * **Lecture seule** de l'adresse d'un compte, par son id — ce qu'un avis
 * envoyé à une personne connue par son compte a besoin de savoir.
 *
 * Distinct d'`UserProfileRepository` (ISP) : qui prévient quelqu'un n'a
 * aucune raison de pouvoir réécrire son profil. L'adaptateur est celui du
 * profil, relié par `useExisting`.
 */
export abstract class UserMailboxReader {
  /** `null` si le compte n'existe plus. */
  abstract findById(userId: string): Promise<UserProfileRecord | null>;
}
