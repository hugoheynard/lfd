import { describe, expect, it } from 'vitest';

import { clientMenu, clientPageOf, type ClientPlace } from './client-tabs';

function menu(current: string, place: ClientPlace = 'alone', refused: readonly string[] = []) {
  const { tabs, pages } = clientMenu({
    current,
    place,
    can: (permission) => !refused.includes(permission),
  });
  return { tabs: tabs.map((tab) => tab.key), pages: pages.map((page) => page.key), items: tabs };
}

describe('Le menu de la fiche client', () => {
  it('un compte seul a six sujets, sans « Sous-comptes »', () => {
    expect(menu('dashboard').tabs).toEqual([
      'dashboard',
      'informations',
      'commandes',
      'tarifs',
      'facturation',
      'notes',
    ]);
  });

  it('« Sous-comptes » paraît avec des sites, sur un site, en cas de panne, et quand on y est', () => {
    expect(menu('dashboard', 'principal').tabs).toContain('sous-comptes');
    expect(menu('dashboard', 'site').tabs).toContain('sous-comptes');
    expect(menu('dashboard', 'unknown').tabs).toContain('sous-comptes');
    expect(menu('sous-comptes', 'alone').tabs).toContain('sous-comptes');
  });

  it('la carte va au site, la carte commune au principal', () => {
    expect(menu('sous-comptes', 'site').pages).toEqual(['sous-comptes', 'carte']);
    expect(menu('sous-comptes', 'principal').pages).toEqual(['sous-comptes', 'carte-des-sites']);
    expect(menu('sous-comptes', 'alone').pages).toEqual([]);
  });

  it('le sujet ouvert pointe la page où l’on est, les autres leur première', () => {
    const items = menu('stats').items;
    expect(items.find((tab) => tab.key === 'dashboard')?.link).toBe('stats');
    expect(items.find((tab) => tab.key === 'commandes')?.link).toBe('commandes');
  });

  it('sans un droit, le sujet s’ouvre sur la page qui reste, ou disparaît', () => {
    const refused = ['b2b_orders:read', 'b2b_client_notes:read'];
    const { items, tabs } = menu('dashboard', 'alone', refused);
    expect(items.find((tab) => tab.key === 'commandes')?.link).toBe('paniers-recurrents');
    expect(tabs).not.toContain('notes');
  });

  it('lit la page dans l’adresse, détail d’une commande et paramètres compris', () => {
    expect(clientPageOf('/comptes-clients/c1/commandes/o1')).toBe('commandes');
    expect(clientPageOf('/comptes-clients/c1/informations?onglet=users')).toBe('informations');
    expect(clientPageOf('/comptes-clients/c1')).toBe('');
  });
});
