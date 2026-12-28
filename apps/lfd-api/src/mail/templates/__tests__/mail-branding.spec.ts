import { AppConfig } from "../../../platform/config/app-config.js";
import { mailBrandingOf, shopFontsOf } from "../mail-branding.js";
import { b2bMailTemplates } from "../mail-templates.js";

/**
 * **Un courriel se présente sous la marque que son destinataire connaît.**
 *
 * `La Folie Coffee` est l'enseigne du CLIENT — le nom de la boutique, du
 * domaine, de ce qu'il a commandé. `La Folie Douce` est la maison, celle que
 * l'ÉQUIPE voit dans son back-office. Se présenter sous l'autre nom se lit
 * comme une tentative d'hameçonnage : le destinataire ne reconnaît pas
 * l'expéditeur, et le bon réflexe — ne pas cliquer — est alors le mauvais pour
 * nous.
 *
 * 🔴 **Ce cas existe parce qu'une seule coquille servait les deux publics** et
 * posait « La Folie Douce » partout (relevé par Hugo le 2026-09-22). La
 * correction a été de nommer les coquilles d'après leur public ; ce test tient
 * ce que le nom ne peut pas tenir tout seul — que personne n'appelle la
 * mauvaise.
 *
 * Il parcourt **tout le registre** : un gabarit ajouté demain y entre sans
 * qu'on y pense, et c'est tout l'intérêt de partir des clés plutôt que d'une
 * liste écrite à la main.
 */
const REGISTRY = b2bMailTemplates({
  supportEmail: "admin@lfc.test",
  backOfficeUrl: "https://bo.lfc.test",
});

/**
 * Cinq publics : `customer.` (le client), `staff.` (l'équipe), `ops.`
 * (l'exploitation — un courrier de contrôle que le déploiement s'envoie à
 * lui-même), `agency.` (un tiers qui travaille pour la maison — l'agence de la
 * vitrine) et `folie-event.` (le public d'un événement de Folie Event). Le
 * client voit l'enseigne de la boutique, le public de Folie Event la sienne ;
 * les autres relèvent de la maison.
 */
const AUDIENCES = ["customer.", "staff.", "ops.", "agency.", "folie-event."] as const;

const BRANDS = ["La Folie Coffee", "La Folie Douce", "Folie Events"] as const;

/** L'enseigne attendue, déduite du seul préfixe de la clé. */
function expectedBrand(key: string): (typeof BRANDS)[number] {
  if (key.startsWith("folie-event.")) {
    return "Folie Events";
  }
  return key.startsWith("customer.") ? "La Folie Coffee" : "La Folie Douce";
}

/** Les autres marques — celles qui ne doivent apparaître nulle part dans ce message. */
function forbiddenBrands(key: string): readonly string[] {
  const expected = expectedBrand(key);
  return BRANDS.filter((brand) => brand !== expected);
}

/** La coquille du public de la clé, et celles des autres. */
const SHELLS: Readonly<Record<(typeof BRANDS)[number], string>> = {
  "La Folie Coffee": "customerMail",
  "La Folie Douce": "staffMail",
  "Folie Events": "folieEventMail",
} as const;

describe("Les courriels se présentent sous la marque de leur destinataire", () => {
  const keys = Object.keys(REGISTRY);

  /**
   * La règle tient **parce que** la clé dit le public. Un gabarit nommé
   * autrement échapperait à tout ce fichier sans rien faire échouer : c'est
   * donc la première chose à tenir.
   */
  it("le registre porte des clés, et toutes disent leur public", () => {
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(AUDIENCES.some((prefix) => key.startsWith(prefix))).toBe(true);
    }
  });

  /**
   * On ne rend pas chaque gabarit — leurs charges sont hétérogènes, et les
   * fabriquer toutes ferait de ce fichier un second jeu de fixtures à tenir à
   * jour. On lit la SOURCE : chaque cas du registre doit passer par la coquille
   * de son public, et aucune ne doit nommer l'autre marque en dur.
   */
  it("chaque clé nomme une marque, et une seule", () => {
    for (const key of keys) {
      const source = REGISTRY[key as keyof typeof REGISTRY].toString();
      for (const brand of forbiddenBrands(key)) {
        expect(source).not.toContain(brand);
      }
    }
  });

  it("les coquilles sont nommées d'après leur public", () => {
    for (const key of keys) {
      const source = REGISTRY[key as keyof typeof REGISTRY].toString();
      const expected = expectedBrand(key);
      const helper = SHELLS[expected];
      // Tous les gabarits ne passent pas par une coquille « personne » : deux
      // courriels d'équipe rendent la mise en page directement. On n'exige donc
      // pas la présence de la bonne — on interdit les mauvaises.
      for (const [brand, other] of Object.entries(SHELLS)) {
        if (brand !== expected) {
          expect(source).not.toContain(other);
        }
      }
      if (source.includes("Mail(")) {
        expect(source).toContain(helper);
      }
    }
  });

  it("le lien de mot de passe du client se présente sous l’enseigne de la boutique", () => {
    const mail = REGISTRY["customer.password-reset"]({
      passwordSetupUrl: "https://tenant.eu.auth0.com/lo/reset?ticket=xyz",
    });

    expect(mail.html).toContain(expectedBrand("customer.password-reset"));
    for (const brand of forbiddenBrands("customer.password-reset")) {
      expect(mail.html).not.toContain(brand);
    }
    expect(mail.subject).toBe("Votre lien pour changer de mot de passe");
  });
});

/** Une config qui ne lit pas l'environnement : seules les racines comptent. */
class ShopConfig extends AppConfig {
  constructor(private readonly shop: string | null) {
    super();
  }

  override clientBaseUrl(): string | null {
    return this.shop;
  }

  override bootstrapAdminEmail(): string {
    return "admin@lfc.test";
  }
}

describe("la face de l'enseigne", () => {
  it("pointe vers la copie NON hachée que sert la boutique", () => {
    expect(mailBrandingOf(new ShopConfig("https://shop.test/pro/")).brandFontUrl).toBe(
      "https://shop.test/pro/brand/fonts/chunk-400.woff2",
    );
  });

  it("sans racine de boutique, pas d'URL inventée : le repli système", () => {
    expect(mailBrandingOf(new ShopConfig(null))).not.toHaveProperty("brandFontUrl");
  });
});

describe("les polices de la boutique proposées à la charte", () => {
  it("pointent vers les copies NON hachées, avec un secours que la charte admet", () => {
    expect(shopFontsOf(new ShopConfig("https://shop.test/"))).toEqual({
      heading: {
        family: "Chunk",
        url: "https://shop.test/brand/fonts/chunk-400.woff2",
        fallback: "'Arial Black', Impact, sans-serif",
        weights: {
          "600": "https://shop.test/brand/fonts/chunk-400.woff2",
          "700": "https://shop.test/brand/fonts/chunk-400.woff2",
        },
      },
      text: {
        family: "Pogonia",
        url: "https://shop.test/brand/fonts/pogonia-400.woff2",
        fallback: "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
        weights: {
          "600": "https://shop.test/brand/fonts/pogonia-600.woff2",
          "700": "https://shop.test/brand/fonts/pogonia-700.woff2",
        },
      },
    });
  });

  it("sans racine de boutique, aucune proposition", () => {
    expect(shopFontsOf(new ShopConfig(null))).toBeNull();
  });
});
