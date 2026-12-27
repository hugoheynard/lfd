import type { CompanyMemberRecord } from "../../domain/ports/company-member.repository.js";
import type { SiteHeirRecord } from "../../domain/ports/site-heirs.reader.js";

/**
 * Les personnes du site, puis celles de son principal — sans doublon : qui est
 * aussi rattaché en direct n'apparaît qu'une fois, comme membre du site.
 */
export function withSiteHeirs(
  members: readonly CompanyMemberRecord[],
  heirs: readonly SiteHeirRecord[],
): readonly (CompanyMemberRecord | SiteHeirRecord)[] {
  const own = new Set(members.map((member) => member.userId));
  return [...members, ...heirs.filter((heir) => !own.has(heir.userId))];
}
