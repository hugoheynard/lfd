import type { FoldSelectOption } from 'fold-ng';

/** Le pays proposé quand rien ne le dit. */
export const DEFAULT_COUNTRY = 'FR';

/**
 * Les 249 codes ISO 3166-1 alpha-2 attribués : la même liste fermée que celle de
 * l'API (`folie-shop/…/iso-countries.ts`, vérifié le 2026-12-22), qu'un front ne
 * peut pas importer. Les noms viennent du navigateur, en français.
 */
const COUNTRY_CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW';

/** Les pays à choisir, par leur nom français, France en tête. */
export function countryOptions(): readonly FoldSelectOption<string>[] {
  const names = new Intl.DisplayNames(['fr'], { type: 'region' });
  const options = COUNTRY_CODES.split(' ').map((code) => ({
    value: code,
    label: names.of(code) ?? code,
  }));
  return options.sort(
    (a, b) =>
      Number(b.value === DEFAULT_COUNTRY) - Number(a.value === DEFAULT_COUNTRY) ||
      a.label.localeCompare(b.label, 'fr'),
  );
}
