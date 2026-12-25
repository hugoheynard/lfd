import type { PromotionAudienceTargetView, PromotionView } from '@lfd/backoffice-contracts';

import { businessDayStart } from '../shared/business-day';
import { decimalOf, draftOf, EFFECT_FACTOR, type PromotionDraft } from './promotion-draft';
import type { ScopeArticle } from './catalogue-choices';
import { effectPhrase, minBasketPhrase } from './promotion-format';
import { hoursPhrase } from './promotion-hours';
import { scopeLayout } from './scope-lines';

/** Une question, et sa réponse : « Sur quoi » → « 4 articles : … ». */
export interface PromotionBriefRow {
  readonly label: string;
  readonly text: string;
}

/** Ce qu'on lit d'une promotion d'un coup d'œil. */
export interface PromotionBrief {
  /** La remise, à montrer en grand : « −20 % ». */
  readonly value: string;
  readonly rows: readonly PromotionBriefRow[];
  /** « S'ajoute aux autres promotions » est cochée. */
  readonly cumulative: boolean;
}

/** Les noms connus de l'écran ; un identifiant absent d'une table n'y est pas nommé. */
export interface BriefNames {
  readonly targets: ReadonlyMap<string, string>;
  readonly pickups: ReadonlyMap<string, string>;
  readonly zones: ReadonlyMap<string, string>;
  readonly companies: ReadonlyMap<string, string>;
}

/**
 * **La promotion en bref** — la remise, puis une réponse par question : pour
 * qui, sur quoi, où, quand, à quelle condition. La liste et la fiche lisent
 * la même. Pure : elle lit le brouillon et les noms connus, et dit « à
 * préciser » plutôt que d'inventer ce qui n'est pas encore saisi.
 */
export function draftBrief(
  draft: PromotionDraft,
  names: BriefNames,
  articles: readonly ScopeArticle[] = [],
): PromotionBrief {
  const onDeliveryFee = draft.fulfillmentKind === 'delivery_fee';
  const rows: (PromotionBriefRow | null)[] = [
    { label: 'Pour qui', text: audiencePart(draft.audiences, names.companies) },
    onDeliveryFee ? null : { label: 'Sur quoi', text: scopePart(draft, names.targets, articles) },
    row('Où', fulfillmentPart(draft, names.pickups, names.zones)),
    { label: 'Quand', text: windowPart(draft) },
    row('Heures', draft.fulfillmentKind === 'displayed_price' ? null : hoursPhrase(draft.hours)),
    row('Condition', onDeliveryFee ? minBasketPart(draft) : minQuantityPart(draft)),
  ];
  return {
    value: effectPart(draft),
    rows: rows
      .filter((entry) => entry !== null)
      .map(({ label, text }) => ({ label, text: capitalized(text) })),
    cumulative: !onDeliveryFee && draft.cumulative,
  };
}

/** Une promotion relue : ses articles portent leur nom, le catalogue n'est pas nécessaire. */
export function viewBrief(view: PromotionView, names: Omit<BriefNames, 'targets'>): PromotionBrief {
  const targets = new Map(
    view.scope.rules.map((rule) => [rule.targetId, rule.name ?? rule.targetId]),
  );
  return draftBrief(draftOf(view), { ...names, targets });
}

/** Au-delà, un public de sociétés se compte au lieu de se nommer. */
const COMPANIES_NAMED_AT_MOST = 3;

/** Faut-il lire les noms des sociétés pour dire ce public ? */
export function namesCompanies(audiences: readonly PromotionAudienceTargetView[]): boolean {
  const count = audiences.filter((target) => target.companyId !== null).length;
  return count > 0 && count <= COMPANIES_NAMED_AT_MOST;
}

function row(label: string, text: string | null): PromotionBriefRow | null {
  return text === null ? null : { label, text };
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function minQuantityPart(draft: PromotionDraft): string | null {
  const quantity = draft.minQuantity.trim();
  return quantity === '' ? null : `dès ${quantity} par article`;
}

/** « dès 50,00 € HT », ou « quel que soit le panier » ; « à préciser » s'il ne se lit pas. */
function minBasketPart(draft: PromotionDraft): string {
  if (draft.minBasket.trim() === '') {
    return 'quel que soit le panier';
  }
  const value = decimalOf(draft.minBasket);
  return value === null
    ? 'dès un panier minimum à préciser'
    : minBasketPhrase(Math.round(value * EFFECT_FACTOR.basket_amount_off));
}

function effectPart(draft: PromotionDraft): string {
  const value = decimalOf(draft.effectValue);
  if (value === null) {
    return 'À préciser';
  }
  return effectPhrase({
    kind: draft.effectKind,
    value: Math.round(value * EFFECT_FACTOR[draft.effectKind]),
  });
}

type ClienteleKind = Exclude<PromotionAudienceTargetView['kind'], 'company' | 'company_and_sites'>;

const AUDIENCE_WORDS: Readonly<Record<ClienteleKind, string>> = {
  everyone: 'tout le monde',
  individuals: 'les particuliers',
  individuals_guest: 'les particuliers invités',
  individuals_registered: 'les particuliers inscrits',
  pros: 'les pros',
  pros_active: 'les pros actifs',
  pros_pending: "les pros en cours d'inscription",
  everyone_but_active_pros: 'tous sauf les pros actifs',
};

function audiencePart(
  audiences: readonly PromotionAudienceTargetView[],
  companyNames: ReadonlyMap<string, string>,
): string {
  if (audiences.length === 0) {
    return 'un public à choisir';
  }
  const clienteles: string[] = [];
  const companies: PromotionAudienceTargetView[] = [];
  for (const target of audiences) {
    if (target.kind === 'company' || target.kind === 'company_and_sites') {
      companies.push(target);
    } else {
      clienteles.push(AUDIENCE_WORDS[target.kind]);
    }
  }
  return listed([...clienteles, ...companiesPart(companies, companyNames)]);
}

/**
 * Les sociétés : nommées à trois au plus, comptées au-delà ou si un nom
 * manque. Jamais un identifiant : il ne dit rien à personne.
 */
function companiesPart(
  companies: readonly PromotionAudienceTargetView[],
  names: ReadonlyMap<string, string>,
): string[] {
  if (companies.length === 0) {
    return [];
  }
  const named = companies.map((target) => {
    const name = names.get(target.companyId ?? '');
    return target.kind === 'company_and_sites' && name !== undefined
      ? `${name} et ses sites`
      : name;
  });
  const known = named.filter((name) => name !== undefined);
  if (companies.length <= COMPANIES_NAMED_AT_MOST && known.length === companies.length) {
    return known;
  }
  const withSites = companies.filter((target) => target.kind === 'company_and_sites').length;
  if (companies.length === 1) {
    return [withSites === 1 ? '1 société et ses sites' : '1 société'];
  }
  const sites =
    withSites === 0 ? '' : `, dont ${withSites} avec ${withSites > 1 ? 'leurs' : 'ses'} sites`;
  return [`${companies.length} sociétés${sites}`];
}

/** Au-delà, la phrase cesse d'être lue : on compte le reste. */
const NAMED_AT_MOST = 3;

/**
 * Une famille réglée se nomme avec ses « Sauf » : « Chocolaterie (hors Noir
 * 70 %) ». Les règles à part et les familles à contre-sens suivent, rangées
 * par leur sens.
 */
function scopePart(
  draft: PromotionDraft,
  names: ReadonlyMap<string, string>,
  articles: readonly ScopeArticle[],
): string {
  const nameOf = (id: string) => names.get(id) ?? id;
  const layout = scopeLayout(draft, articles);
  const lineNames = layout.lines.map((line) =>
    line.exceptionIds.length === 0
      ? nameOf(line.familyId)
      : `${nameOf(line.familyId)} (hors ${listed(line.exceptionIds.map(nameOf))})`,
  );
  const others = (eligible: boolean) =>
    [...layout.counterFamilies, ...layout.apart]
      .filter((rule) => rule.eligible === eligible)
      .map((rule) => nameOf(rule.targetId));
  const only = draft.scopeMode === 'only';
  const excluded = [...(only ? [] : lineNames), ...others(false)];
  const except = excluded.length === 0 ? '' : ` sauf ${shortList(excluded)}`;
  if (!only) {
    // Remis dans la promotion sans que sa famille soit rangée ici.
    const kept = others(true);
    const also = kept.length === 0 ? '' : `, mais avec ${shortList(kept)}`;
    return excluded.length === 0 ? 'tout le catalogue' : `tout${except}${also}`;
  }
  const included = [...lineNames, ...others(true)];
  if (included.length === 0) {
    return 'une sélection encore vide';
  }
  return `${articleCount(draft, included.length)}${shortList(included)}${except}`;
}

/** « 4 articles : », quand la promotion ne nomme que des articles, et plus d'un. */
function articleCount(draft: PromotionDraft, count: number): string {
  const families = draft.rules.some((rule) => rule.target === 'category');
  return families || count < 2 ? '' : `${count} articles : `;
}

/**
 * L'ensemble, en mots : « au retrait à L'adroit et en livraison dans la zone
 * Centre ». Une sélection se nomme entière — un point oublié dans la phrase
 * serait un point qu'on croit hors de la promotion.
 */
function fulfillmentPart(
  draft: PromotionDraft,
  pickupNames: ReadonlyMap<string, string>,
  zoneNames: ReadonlyMap<string, string>,
): string | null {
  // Au prix affiché, l'acheminement ne change rien : rien à dire.
  if (draft.fulfillmentKind === 'displayed_price') {
    return null;
  }
  if (draft.fulfillmentKind === 'delivery_fee') {
    const zones = draft.delivery.ids.map((id) => zoneNames.get(id) ?? id);
    return draft.delivery.all
      ? 'dans toutes les zones de livraison'
      : zones.length === 0
        ? 'dans une zone à choisir'
        : `dans ${zones.length === 1 ? 'la zone' : 'les zones'} ${listed(zones)}`;
  }
  const parts: string[] = [];
  const { pickup, delivery } = draft;
  if (pickup.on) {
    const points = pickup.ids.map((id) => pickupNames.get(id) ?? id);
    parts.push(
      pickup.all
        ? 'au retrait'
        : points.length === 0
          ? 'au retrait à un point à choisir'
          : `au retrait à ${listed(points)}`,
    );
  }
  if (delivery.on) {
    const zones = delivery.ids.map((id) => zoneNames.get(id) ?? id);
    parts.push(
      delivery.all
        ? 'en livraison'
        : zones.length === 0
          ? 'en livraison dans une zone à choisir'
          : `en livraison dans ${zones.length === 1 ? 'la zone' : 'les zones'} ${listed(zones)}`,
    );
  }
  return parts.length === 0 ? 'à un acheminement à choisir' : parts.join(' et ');
}

const DAY = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});

/** La borne de fin est exclue : le dernier jour couvert est sa veille. */
const LAST_COVERED_MS = 1;

function windowPart(draft: PromotionDraft): string {
  const from = businessDayStart(draft.validFrom);
  if (from === null) {
    return 'à une date à choisir';
  }
  const to = draft.validTo === '' ? null : businessDayStart(draft.validTo);
  if (to === null) {
    return `dès le ${DAY.format(new Date(from))}, sans fin`;
  }
  const last = new Date(new Date(to).getTime() - LAST_COVERED_MS);
  return `du ${DAY.format(new Date(from))} au ${DAY.format(last)}`;
}

function shortList(items: readonly string[]): string {
  if (items.length <= NAMED_AT_MOST) {
    return listed(items);
  }
  const rest = items.length - NAMED_AT_MOST;
  return `${items.slice(0, NAMED_AT_MOST).join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`;
}

function listed(items: readonly string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}
