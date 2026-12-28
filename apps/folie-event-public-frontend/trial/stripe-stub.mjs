/**
 * Le script de Stripe, joué par l'essai à sa vraie adresse : la politique de
 * sécurité de la page est donc éprouvée, le prestataire non. L'encaissement se
 * range dans le navigateur, pour qu'une page rechargée le retrouve.
 */
const SCRIPT = `
  window.Stripe = Object.assign(() => ({
    registerAppInfo() {},
    _registerWrapper() {},
    elements: () => ({
      create: () => ({ mount: (host) => { host.textContent = 'Formulaire de carte (essai)'; } }),
    }),
    confirmPayment: async () => { localStorage.setItem('essai-paye', '1'); return {}; },
    retrievePaymentIntent: async () => ({
      paymentIntent: {
        status: localStorage.getItem('essai-paye') ? 'succeeded' : 'requires_payment_method',
      },
    }),
  }), { version: 'essai' });
`;

export const stubStripe = (page) =>
  page.route(/^https:\/\/js\.stripe\.com\//u, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: SCRIPT }),
  );

/** Choisir deux places payantes, donner son adresse, payer. Rend les étapes, à juger. */
export async function buy(page, { label, email = 'ana@example.fr' }) {
  await page.getByLabel(label, { exact: true }).fill('2');
  await page.locator('input[autocomplete="name"]').fill('Ana Essai');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('[data-keep]').click();
  await page.waitForURL(/\/achat#/u, { timeout: 10_000 });
  const total = await page.locator('[data-total]').innerText();
  await page.locator('input[autocomplete="address-line1"]').fill('3 rue des Arcs');
  await page.locator('input[autocomplete="postal-code"]').fill('73700');
  await page.locator('input[autocomplete="address-level2"]').fill('Bourg-Saint-Maurice');
  return { total };
}
