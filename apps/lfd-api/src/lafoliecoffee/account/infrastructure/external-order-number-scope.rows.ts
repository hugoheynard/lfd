import { companyDisplayName } from "@lfd/contracts";

import type { PrismaService } from "../../../platform/database/prisma.service.js";

/** Ce qu'on lit du réglage d'une société, pour l'écran, le geste et la passation. */
export const SETTING_SELECT = {
  enabled: true,
  sitesInherit: true,
  recordedAt: true,
  recordedByName: true,
  recordedByRole: true,
} as const;

/** Une ligne de `company_external_order_number`, telle que {@link SETTING_SELECT} la lit. */
export interface SettingRow {
  readonly enabled: boolean | null;
  readonly sitesInherit: boolean;
  readonly recordedAt: Date;
  readonly recordedByName: string;
  readonly recordedByRole: string;
}

/** La société réglée, son principal (et son « concerne aussi ses sites »), ses sites. */
const SCOPED_COMPANY_SELECT = {
  id: true,
  raisonSociale: true,
  enseigne: true,
  parentCompanyId: true,
  externalOrderNumber: { select: SETTING_SELECT },
  parentCompany: { select: { externalOrderNumber: { select: { sitesInherit: true } } } },
} as const;

const SITE_SELECT = {
  id: true,
  raisonSociale: true,
  enseigne: true,
  externalOrderNumber: { select: SETTING_SELECT },
} as const;

/** Une société citée, nommée comme elle se reconnaît, et son réglage rangé. */
export interface ScopedCompanyRow {
  readonly id: string;
  readonly name: string;
  readonly setting: SettingRow | null;
}

/** La société réglée et ses sites d'aujourd'hui. */
export interface ScopeRows {
  readonly company: ScopedCompanyRow & {
    readonly parentCompanyId: string | null;
    /** « Concerne aussi ses sites » de son principal ; `null` sans principal ou sans ligne. */
    readonly parentSitesInherit: boolean | null;
  };
  readonly sites: readonly ScopedCompanyRow[];
}

/**
 * Relit la société, son principal et ses sites (`parent_company_id` = elle,
 * hors comptes supprimés), dans l'ordre de leur ouverture, avec leur réglage.
 * Dans une unité de travail, la lecture passe par sa transaction. `null` :
 * société inconnue.
 */
export async function readScopeRows(
  prisma: PrismaService,
  companyId: string,
): Promise<ScopeRows | null> {
  const [company, sites] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: SCOPED_COMPANY_SELECT }),
    prisma.company.findMany({
      where: { parentCompanyId: companyId, archivedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: SITE_SELECT,
    }),
  ]);
  if (company === null) {
    return null;
  }
  return {
    company: {
      ...scopedOf(company),
      parentCompanyId: company.parentCompanyId,
      parentSitesInherit: company.parentCompany?.externalOrderNumber?.sitesInherit ?? null,
    },
    sites: sites.map(scopedOf),
  };
}

function scopedOf(row: {
  readonly id: string;
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly externalOrderNumber: SettingRow | null;
}): ScopedCompanyRow {
  return { id: row.id, name: companyDisplayName(row), setting: row.externalOrderNumber };
}
