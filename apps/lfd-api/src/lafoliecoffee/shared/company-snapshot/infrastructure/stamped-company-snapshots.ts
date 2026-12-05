import { Injectable } from "@nestjs/common";

import type { StampedCache } from "../../../../platform/cache/stamped-cache.js";
import { StampedCaches } from "../../../../platform/cache/stamped-caches.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CompanySnapshots, type CompanySnapshot } from "../domain/company-snapshot.js";

/**
 * Combien de sociétés en mémoire. Le compte de sociétés se chiffre en
 * centaines ; une société pèse moins d'un kilo-octet.
 */
export const COMPANY_SNAPSHOT_CAPACITY = 2_000;

const SNAPSHOT_SELECT = {
  id: true,
  status: true,
  archivedAt: true,
  parentCompanyId: true,
  grantedTerms: true,
  directDebitBlockedAt: true,
  formeJuridique: true,
  raisonSociale: true,
  enseigne: true,
  siren: true,
  reference: true,
  preferredPickupAddressId: true,
} as const;

/**
 * **La société en mémoire**, par la brique `StampedCache` : l'estampille du
 * sujet `companies` est tenue par les déclencheurs de
 * `20261205110000_la_societe_sous_estampille`, sur les colonnes de
 * {@link SNAPSHOT_SELECT} exactement.
 *
 * La société rendue est gelée : elle est partagée entre toutes les requêtes.
 */
@Injectable()
export class StampedCompanySnapshots extends CompanySnapshots {
  private readonly cache: StampedCache<string, CompanySnapshot | null>;

  constructor(prisma: PrismaService, caches: StampedCaches) {
    super();
    this.cache = caches.create({
      subject: "companies",
      // Le staff, ou la société elle-même : la société rendue ne dépend pas
      // de qui la demande, et l'appelant a déjà passé le mur avec cet
      // identifiant.
      audience: "staff-and-owner",
      capacity: COMPANY_SNAPSHOT_CAPACITY,
      load: (companyId) => loadSnapshot(prisma, companyId),
    });
  }

  of(companyId: string): Promise<CompanySnapshot | null> {
    return this.cache.get(companyId);
  }
}

async function loadSnapshot(
  prisma: PrismaService,
  companyId: string,
): Promise<CompanySnapshot | null> {
  const row = await prisma.company.findUnique({
    where: { id: companyId },
    select: SNAPSHOT_SELECT,
  });
  if (row === null) {
    return null;
  }
  return Object.freeze({
    id: row.id,
    status: row.status,
    archived: row.archivedAt !== null,
    parentCompanyId: row.parentCompanyId,
    grantedTerms: Object.freeze([...row.grantedTerms]),
    directDebitBlocked: row.directDebitBlockedAt !== null,
    formeJuridique: row.formeJuridique,
    raisonSociale: row.raisonSociale,
    enseigne: row.enseigne,
    siren: row.siren,
    reference: row.reference,
    preferredPickupAddressId: row.preferredPickupAddressId,
  });
}
