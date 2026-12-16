import { describe, expect, it } from 'vitest';

import {
  AT_ONLINE,
  AT_WAREHOUSE,
  LOCATIONS,
  ONLINE,
  QUARANTINE,
  WAREHOUSE,
} from '../__tests__/stock-fixture';
import { activeBins, binsLabel, shelfContent, shelfSharers } from './stock-places';

describe('les adresses d’un emplacement', () => {
  it('l’en-ligne range sur celles de son entrepôt, sans les archivées', () => {
    expect(activeBins(ONLINE, LOCATIONS).map((bin) => bin.code)).toEqual(['A-03-2', 'GENERAL']);
    expect(activeBins(QUARANTINE, LOCATIONS).map((bin) => bin.code)).toEqual(['QUARANTAINE']);
  });

  it('un en-ligne sans hôte connu n’invente aucune adresse', () => {
    expect(activeBins(ONLINE, [ONLINE])).toEqual([]);
  });

  it('entrepôt et en-ligne partagent leurs étagères, jamais la quarantaine', () => {
    const ids = ['loc_w', 'loc_o'];
    expect(shelfSharers(WAREHOUSE, LOCATIONS).map((l) => l.id)).toEqual(ids);
    expect(shelfSharers(ONLINE, LOCATIONS).map((l) => l.id)).toEqual(ids);
    expect(shelfSharers(QUARANTINE, LOCATIONS).map((l) => l.id)).toEqual(['loc_q']);
  });
});

describe('ce qu’une adresse porte', () => {
  it('dit à qui est chaque pièce, sans les additionner', () => {
    expect(
      shelfContent([AT_ONLINE, AT_WAREHOUSE], 'bin_a').map((r) => [r.locationName, r.quantity]),
    ).toEqual([
      ['Entrepôt de Lyon', 12],
      ['Site web', 7],
    ]);
  });

  it('écrit les adresses avec leurs pièces', () => {
    expect(binsLabel(AT_WAREHOUSE.bins)).toBe('A-03-2 (12), GENERAL (3)');
    expect(binsLabel([])).toBe('—');
  });
});
