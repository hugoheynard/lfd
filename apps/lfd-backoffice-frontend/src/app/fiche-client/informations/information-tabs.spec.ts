import { describe, expect, it } from 'vitest';

import {
  informationTabFromQuery,
  informationTabParams,
  informationTabs,
  queryForInformationTab,
  tabOfStep,
} from './information-tabs';

describe('les onglets de la fiche Informations', () => {
  it('relit dans l’adresse chaque onglet qu’il y écrit', () => {
    for (const { key } of informationTabs([], true)) {
      expect(informationTabFromQuery(queryForInformationTab(key))).toBe(key);
    }
  });

  it('retombe sur Identité pour une adresse muette ou inconnue', () => {
    expect(informationTabFromQuery(null)).toBe('identity');
    expect(informationTabFromQuery('inconnu')).toBe('identity');
    expect(informationTabParams('identity')).toEqual({});
  });

  it('pose un point sur les seuls onglets où il manque quelque chose', () => {
    const tabs = informationTabs([{ key: 'mandate' }, { key: 'delivery' }], true);
    expect(tabs.filter((tab) => tab.dot !== undefined).map((tab) => tab.key)).toEqual([
      'billing',
      'delivery',
    ]);
  });

  it('ne range nulle part une étape inconnue', () => {
    expect(tabOfStep('toString')).toBeNull();
    expect(tabOfStep('telephone')).toBe('users');
  });
});
