import type { FooterContent, FooterLocaleContent } from "./platform-content.js";

/**
 * Les trois langues de la vitrine. L'ordre est celui du sélecteur.
 *
 * ⚠️ Elles vivent ICI et non dans `platform-content.ts` pour une raison de
 * POIDS, pas de rangement : ce module-ci n'importe que des types, donc il ne
 * tire pas zod. Les deux fronts ont besoin de la liste et du contenu de départ
 * comme de vraies valeurs ; les prendre au baril du paquet embarquait zod dans
 * le bundle — mesuré, +380 ko, et le budget du front client passait de vert à
 * rouge. Le schéma, lui, dérive de cette liste, pas l'inverse.
 */
export const contentLocales = ["fr", "en", "it"] as const;

/**
 * Les **canaux sociaux** connus, et le mot qui les nomme à l'écran.
 *
 * Une liste fermée, et non un libellé libre : un pied de page qui affiche
 * « Insta » sur une page et « Instagram » sur l'autre a déjà divergé, et un
 * canal nommé librement ne peut porter ni icône ni gabarit d'URL. Ce qui est
 * ouvert, c'est le NOMBRE de lignes — pas leur vocabulaire.
 *
 * ⚠️ Ils vivent ici pour la même raison que les langues : ce module n'importe
 * que des types, donc les deux fronts peuvent lire la liste sans embarquer zod.
 */
/**
 * Les **mentions légales** du bandeau de pied de page, dans l'ordre où elles se
 * lisent.
 *
 * 🔴 Une liste FERMÉE, et non des libellés libres — c'est le même geste que
 * pour les réseaux sociaux, et pour une raison plus forte : ce ne sont pas des
 * textes de vitrine, ce sont des **prérequis**. Une mention légale ne
 * s'INVENTE pas ; elle s'affiche ou non, comme le bandeau cookies. Les laisser
 * en chaînes libres invitait à en écrire une qui n'existe pas, à en
 * orthographier deux différemment d'une langue à l'autre, et ne permettait à
 * aucun rendu de savoir de quoi il parlait.
 *
 * Toutes sont masquables, CGV comprises : la maison décide ce qu'elle affiche.
 * Ce que la forme interdit, c'est d'en ajouter une qui n'est pas une mention.
 */
export const legalMentionOrder = [
  "legalNotice",
  "salesTerms",
  "privacy",
  "cookies",
  "accessibility",
  "termsOfUse",
] as const;

export type LegalMention = (typeof legalMentionOrder)[number];

/**
 * Les **documents légaux** que le staff rédige — les six mentions, plus les
 * CGV professionnelles (`documentation/legal/cgv-par-audience.md`, « Les textes »).
 *
 * 🔴 Deux listes, et pas une : `salesTermsPro` n'est PAS une mention du
 * bandeau. Le pied de page coche des obligations, et les CGV n'en font qu'une
 * — c'est leur lien qui mène au texte de l'audience. L'ajouter à
 * {@link legalMentionOrder} aurait fait naître une case « CGV pro » au pied de
 * page, et un sixième libellé de barre que personne n'a demandé.
 *
 * Les deux sont publics (Hugo, 2026-10-15) : une landing pro doit pouvoir
 * montrer les CGV pro sans connexion. Ce que le serveur décide seul, c'est
 * quelles CGV s'appliquent à une COMMANDE (C2″, C4′).
 */
export const legalDocumentKeys = [...legalMentionOrder, "salesTermsPro"] as const;

export type LegalDocumentKey = (typeof legalDocumentKeys)[number];

/**
 * Les deux textes de CGV — celui des particuliers et celui des professionnels.
 * C'est le vocabulaire de la version enregistrée sur une commande (C4).
 */
export const salesTermsDocuments = ["salesTerms", "salesTermsPro"] as const;

export type SalesTermsDocument = (typeof salesTermsDocuments)[number];

/**
 * Le mot de chaque mention, par langue.
 *
 * Il vit dans le CONTRAT et non en base : une mention légale porte un nom
 * consacré, pas un nom qu'on choisit. Le rédacteur décide de l'afficher, pas de
 * la renommer — et les trois langues ne peuvent plus diverger.
 *
 * ⚠️ Le libellé de la barre et le TITRE du document sont deux choses, et ils
 * l'ont été à retardement : tant que les CGV étaient la seule mention adossée à
 * un document, leur lien portait ce titre. À cinq documents, ça obligeait à les
 * charger tous les cinq pour nommer une barre que personne n'a encore ouverte —
 * et c'était faux sur le fond. **La barre nomme l'obligation ; le document se
 * nomme lui-même** (tranché le 2026-09-13). Le titre reste ce que le dialogue
 * affiche, et ce que l'écran d'édition modifie.
 */
export const legalMentionLabels: Readonly<
  Record<(typeof contentLocales)[number], Readonly<Record<LegalMention, string>>>
> = {
  fr: {
    legalNotice: "Mentions légales",
    salesTerms: "Conditions générales de vente",
    privacy: "Confidentialité",
    cookies: "Cookies",
    accessibility: "Accessibilité",
    termsOfUse: "Conditions générales d'utilisation",
  },
  en: {
    legalNotice: "Legal notice",
    salesTerms: "Terms and conditions of sale",
    privacy: "Privacy",
    cookies: "Cookies",
    accessibility: "Accessibility",
    termsOfUse: "Terms of use",
  },
  it: {
    legalNotice: "Note legali",
    salesTerms: "Condizioni generali di vendita",
    privacy: "Privacy",
    cookies: "Cookie",
    accessibility: "Accessibilità",
    termsOfUse: "Condizioni generali d'uso",
  },
};

/**
 * Les trois colonnes du pied de page qu'on range (Hugo, 2026-10-28) — la
 * marque reste en tête, toujours. Ici et non à côté du schéma : les fronts
 * lisent cette liste sans tirer zod.
 */
export const footerColumns = ["houses", "order", "help"] as const;
export type FooterColumn = (typeof footerColumns)[number];

/** Les mots des colonnes, pour l'écran qui les range. */
export const footerColumnLabels: Readonly<Record<FooterColumn, string>> = {
  houses: "Les maisons",
  order: "Commander",
  help: "Aide et contact",
};

/** Une ligne sans destination — le départ de toutes les lignes livrées. */
const text = (label: string) => ({ label, href: "" });

export const socialChannels = [
  "instagram",
  "facebook",
  "tiktok",
  "linkedin",
  "youtube",
  "x",
] as const;

/** Le mot affiché pour chaque canal — le pied de page en fait sa pastille. */
export const socialChannelLabels: Readonly<Record<(typeof socialChannels)[number], string>> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  x: "X",
};

/**
 * Le **contenu de départ** du pied de page — celui qui était compilé dans le
 * bundle du front client, repris mot pour mot.
 *
 * Il vit dans le contrat parce que **deux** consommateurs en ont besoin, et
 * qu'ils doivent partir du même texte : le serveur, qui le sert tant que
 * personne n'a rien enregistré, et le front, qui s'y replie quand le réseau ne
 * répond pas. Le dupliquer aurait garanti qu'ils divergent au premier mot
 * corrigé d'un seul côté.
 *
 * ⚠️ Ce n'est PAS la source de vérité : dès le premier enregistrement, c'est la
 * base qui fait foi. Ce fichier est un point de départ et un filet — pas un
 * endroit où corriger une coquille une fois la fonction en service.
 *
 * L'identité y porte ce que la vitrine PUBLIAIT DÉJÀ — raison sociale, capital,
 * téléphone, e-mail, réseaux. Les vider aurait été une régression : ces mentions
 * sont à l'écran aujourd'hui, et ce fichier ne fait que déplacer d'où elles
 * viennent.
 *
 * Les trois NUMÉROS D'IMMATRICULATION restent vides, et c'est délibéré : ils
 * n'ont jamais été publiés parce qu'on ne les invente pas, pas même comme valeur
 * de départ. Le rendu omet ce qui est vide, et le back-office est là pour les
 * saisir — sans déploiement.
 */

const FR: FooterLocaleContent = {
  brand: {
    tagline: "Boulangerie d’altitude",
    pitch:
      "Pain au levain, viennoiserie au beurre AOP et pâtisserie de station, cuits chaque nuit au Labo, route de la Balme. Livrés dans la station avant l’ouverture des remontées.",
  },
  houses: {
    head: "Les maisons",
    items: [
      {
        name: "Le Labo",
        street: "Route de la Balme",
        city: "73150 Val d’Isère",
        hours: "7 h – 19 h, tous les jours",
      },
      {
        name: "Le Village",
        street: "4 avenue Olympique",
        city: "73150 Val d’Isère",
        hours: "9 h – 20 h, tous les jours",
      },
    ],
  },
  order: {
    head: "Commander",
    links: [
      text("Retrait au Labo ou au Village"),
      text("Coursier dans la station"),
      text("Traiteur et événements"),
      text("Ouvrir un compte pro"),
      text("Nos rayons et nos méthodes"),
      text("Opérations Pâques et Noël"),
    ],
  },
  help: {
    head: "Aide et contact",
    phoneHours: "7 h – 19 h · ajouts jusqu’à 18 h",
    links: [
      text("Prendre rendez-vous"),
      text("Suivre ma commande"),
      text("Questions fréquentes"),
      text("Signaler un problème"),
    ],
  },
  legal: {
    pay: "Paiement sécurisé CB et Apple Pay, virement pour les comptes pro.",
    vat: "Prix TTC, TVA 5,5 % ou 10 % selon les produits.",
    // ⚠️ Plus de « CGV » ici : les conditions ont désormais un lien VIVANT,
    // posé par le pied de page lui-même et titré par le document. Garder le
    // libellé inerte à côté offrait deux fois le même mot, dont un seul
    // cliquable — et c'est le mort qui ressemblait le plus à un lien.
    links: ["Mentions légales", "Confidentialité", "Cookies", "Accessibilité"],
  },
};

const EN: FooterLocaleContent = {
  brand: {
    tagline: "Mountain bakery",
    pitch:
      "Sourdough bread, AOP-butter viennoiserie and resort pastry, baked every night at Le Labo, route de la Balme. Delivered around the resort before the lifts open.",
  },
  houses: {
    head: "The bakeries",
    items: [
      {
        name: "Le Labo",
        street: "Route de la Balme",
        city: "73150 Val d’Isère",
        hours: "7 am – 7 pm, every day",
      },
      {
        name: "Le Village",
        street: "4 avenue Olympique",
        city: "73150 Val d’Isère",
        hours: "9 am – 8 pm, every day",
      },
    ],
  },
  order: {
    head: "Order",
    links: [
      text("Pickup at Le Labo or Le Village"),
      text("Courier around the resort"),
      text("Catering and events"),
      text("Open a trade account"),
      text("Our counters and our methods"),
      text("Easter and Christmas operations"),
    ],
  },
  help: {
    head: "Help and contact",
    phoneHours: "7 am – 7 pm · additions until 6 pm",
    links: [
      text("Book an appointment"),
      text("Track my order"),
      text("Frequent questions"),
      text("Report a problem"),
    ],
  },
  legal: {
    pay: "Secure card and Apple Pay payment, bank transfer for trade accounts.",
    vat: "Prices include VAT, at 5.5% or 10% depending on the product.",
    links: ["Legal notice", "Privacy", "Cookies", "Accessibility"],
  },
};

const IT: FooterLocaleContent = {
  brand: {
    tagline: "Panificio d’alta quota",
    pitch:
      "Pane a lievitazione naturale, viennoiserie al burro AOP e pasticceria di stazione, cotti ogni notte al Labo, route de la Balme. Consegnati in stazione prima dell’apertura degli impianti.",
  },
  houses: {
    head: "Le case",
    items: [
      {
        name: "Le Labo",
        street: "Route de la Balme",
        city: "73150 Val d’Isère",
        hours: "7 – 19, tutti i giorni",
      },
      {
        name: "Le Village",
        street: "4 avenue Olympique",
        city: "73150 Val d’Isère",
        hours: "9 – 20, tutti i giorni",
      },
    ],
  },
  order: {
    head: "Ordinare",
    links: [
      text("Ritiro al Labo o al Village"),
      text("Corriere in stazione"),
      text("Catering ed eventi"),
      text("Aprire un account pro"),
      text("I nostri banchi e i nostri metodi"),
      text("Operazioni Pasqua e Natale"),
    ],
  },
  help: {
    head: "Aiuto e contatti",
    phoneHours: "7 – 19 · aggiunte fino alle 18",
    links: [
      text("Fissare un appuntamento"),
      text("Seguire il mio ordine"),
      text("Domande frequenti"),
      text("Segnalare un problema"),
    ],
  },
  legal: {
    pay: "Pagamento sicuro con carta e Apple Pay, bonifico per gli account pro.",
    vat: "Prezzi IVA inclusa, 5,5 % o 10 % secondo i prodotti.",
    links: ["Note legali", "Privacy", "Cookie", "Accessibilità"],
  },
};

export const DEFAULT_FOOTER_CONTENT: FooterContent = {
  columns: [...footerColumns],
  // Toutes affichées : ce sont des obligations, et le repli d'une obligation
  // est de paraître. Les décocher est un geste que quelqu'un pose sciemment.
  legalMentions: {
    legalNotice: true,
    salesTerms: true,
    privacy: true,
    cookies: true,
    accessibility: true,
    termsOfUse: true,
  },
  // Le contact de la carte « service commercial » de Mon compte — à part de
  // l'identité que le pied de page affiche. Pas de téléphone pour le moment
  // (Hugo, 2026-09-14). La même adresse que le défaut du schéma, recopiée
  // parce que ce module ne doit pas importer zod ; le spec du contrat les
  // compare.
  commercialContact: {
    email: "celine@lafoliedouce.com",
    phone: "",
    phoneHref: "",
  },
  identity: {
    brandName: "La Folie Coffee",
    company: "La Folie Coffee SAS",
    capital: "capital 40 000 €",
    // Les trois qui ne s'inventent pas. Ils se saisissent au back-office.
    siret: "",
    rcs: "",
    vat: "",
    // Pas de numéro inventé (Hugo, 2026-10-26 : « on ne peut plus afficher
    // une information fausse ») : vide tant qu'il n'est pas saisi.
    phone: "",
    phoneHref: "",
    email: "contact@lafoliecoffee.fr",
    socials: [
      { channel: "instagram", url: "https://www.instagram.com/" },
      { channel: "facebook", url: "https://www.facebook.com/" },
    ],
  },
  fr: FR,
  en: EN,
  it: IT,
};

/**
 * Les documents légaux de démonstration, repris ici pour que
 * `@lfd/contracts/content-values` reste **l'unique** entrée sans zod des deux
 * fronts.
 *
 * Un second sous-chemin aurait marché aussi, et aurait obligé chaque écran à
 * savoir lequel des deux porte la valeur qu'il cherche. Ce module n'importe que
 * des types, celui qu'il réexporte aussi : la garantie de poids tient.
 */
export {
  DEFAULT_LEGAL_DOCUMENT,
  LEGAL_DOCUMENT_TITLES,
  DEMO_LEGAL_DOCUMENTS,
  DEMO_LEGAL_SECTIONS,
} from "./legal-document.defaults.js";

/** Les bornes d'un document légal, par la même entrée sans zod que le reste des valeurs. */
export { MAX_LEGAL_DOCUMENT_BODY, MAX_LEGAL_DOCUMENT_PARAGRAPHS } from "./legal-document.bounds.js";

/** Les sections requises d'un document légal, par la même entrée sans zod. */
export {
  legalSectionKeys,
  legalSectionLabels,
  requiredSections,
  sectionAnchor,
} from "./legal-document.sections.js";
export type { LegalSectionKey } from "./legal-document.sections.js";
