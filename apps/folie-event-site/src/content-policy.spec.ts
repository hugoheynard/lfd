import { contentPolicy } from './content-policy';

describe('la politique de contenu', () => {
  it("n'autorise que les scripts en ligne de la page, par leur empreinte", async () => {
    const policy = await contentPolicy(
      '<script>alert(1)</script><script src="main.js"></script>' +
        '<script id="ng-state" type="application/json">{"a":1}</script>',
    );
    // SHA-256 de `alert(1)`, encodé en base 64.
    const scripts = policy.split('; ').find((rule) => rule.startsWith('script-src'));
    expect(scripts).toBe("script-src 'self' 'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='");
  });

  it("n'autorise aucun script en ligne quand la page n'en a pas", async () => {
    expect(await contentPolicy('<p>rien</p>')).toContain("script-src 'self';");
  });
});
