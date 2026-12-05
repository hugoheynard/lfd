import { Injectable } from "@nestjs/common";

import type { StampedCache } from "../../../platform/cache/stamped-cache.js";
import { StampedCaches } from "../../../platform/cache/stamped-caches.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HELD_ROLE_SELECT } from "../../permissions/infrastructure/held-role.js";

/** Combien de profils gardés au plus : le staff se compte en dizaines. */
const KEPT_PROFILES = 500;

/**
 * Ce que `/admin/me` lit d'une fiche, hors préférences d'affichage : toutes
 * ces colonnes sont suivies par l'estampille `staff`
 * (`20261205130000_le_staff_sous_estampille`). `nav_prefs` ne l'est pas,
 * volontairement — elle change au fil des clics — et se relit donc à part.
 */
const PROFILE_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  ...HELD_ROLE_SELECT,
  overrides: { select: { resource: true, action: true, effect: true } },
} as const;

async function readProfile(prisma: PrismaService, id: string) {
  const row = await prisma.staffUser.findUnique({ where: { id }, select: PROFILE_SELECT });
  return row === null ? null : deepFrozen(row);
}

/** Le profil d'une personne : identité, rôle, dérogations. */
export type StaffProfile = NonNullable<Awaited<ReturnType<typeof readProfile>>>;

/**
 * **Le profil d'une personne, gardé sous l'estampille `staff`.**
 *
 * `/admin/me` relisait la fiche, son rôle et ses dérogations à chaque
 * ouverture du back-office, alors qu'ils ne changent presque jamais. Gardé ici,
 * il ne se relit que quand une fiche, un rôle ou une dérogation change ; un
 * identifiant introuvable n'est pas gardé. Le profil rendu est gelé : il est
 * partagé entre les requêtes.
 */
@Injectable()
export class StaffProfiles {
  private readonly profiles: StampedCache<string, StaffProfile | null>;

  constructor(prisma: PrismaService, caches: StampedCaches) {
    this.profiles = caches.create({
      subject: "staff",
      audience: "staff",
      capacity: KEPT_PROFILES,
      load: (id: string) => readProfile(prisma, id),
      keep: (profile) => profile !== null,
    });
  }

  /** Le profil, ou `null` si aucune fiche ne porte cet identifiant. */
  of(id: string): Promise<StaffProfile | null> {
    return this.profiles.get(id);
  }
}

/** Gèle `value` et tout ce qu'elle contient. */
function deepFrozen<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) {
      deepFrozen(inner);
    }
    Object.freeze(value);
  }
  return value;
}
