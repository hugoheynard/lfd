import { contentPolicy } from './content-policy';

describe('la politique de contenu', () => {
  it("n'autorise que les scripts en ligne de la page, par leur empreinte", async () => {
    const policy = await contentPolicy(
      '<script>alert(1)</script><script src="main.js"></script>' +
        '<script id="ng-state" type="application/json">{"a":1}</script>',
      '/evenements/soiree',
    );
    // SHA-256 de `alert(1)`, encodé en base 64.
    const scripts = policy.split('; ').find((rule) => rule.startsWith('script-src'));
    expect(scripts).toBe("script-src 'self' 'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='");
  });

  /** Régression : les affiches, servies par le domaine des images, étaient bloquées. */
  it('laisse passer les affiches du domaine des images', async () => {
    const images = (await contentPolicy('', '/'))
      .split('; ')
      .find((rule) => rule.startsWith('img-src'));
    expect(images).toContain('https://media.lafoliecoffee.info');
  });

  it("n'autorise aucun script en ligne quand la page n'en a pas", async () => {
    expect(await contentPolicy('<p>rien</p>', '/')).toContain("script-src 'self';");
  });

  it("n'admet le prestataire de carte que sur la page qui encaisse", async () => {
    expect(await contentPolicy('', '/achat')).toContain('frame-src https://js.stripe.com');
    for (const path of ['/billets', '/evenements/soiree', '/achat/autre']) {
      expect(await contentPolicy('', path)).not.toContain('stripe');
    }
  });
});
