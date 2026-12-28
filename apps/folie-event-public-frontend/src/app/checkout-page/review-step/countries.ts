/** Les pays proposés, la France d'abord ; l'API accepte tout code ISO à deux lettres. */
const CODES = [
  'BE',
  'CH',
  'LU',
  'MC',
  'DE',
  'AT',
  'IT',
  'ES',
  'PT',
  'NL',
  'GB',
  'IE',
  'DK',
  'SE',
  'NO',
  'FI',
  'PL',
  'CZ',
  'SK',
  'HU',
  'RO',
  'BG',
  'GR',
  'HR',
  'SI',
  'EE',
  'LV',
  'LT',
  'US',
  'CA',
  'BR',
  'AU',
  'JP',
  'MA',
  'TN',
  'SN',
  'IL',
  'AE',
] as const;

const NAMES = new Intl.DisplayNames(['fr'], { type: 'region' });
const option = (code: string) => ({ code, name: NAMES.of(code) ?? code });

export const COUNTRIES = [
  option('FR'),
  ...CODES.map(option).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
];
