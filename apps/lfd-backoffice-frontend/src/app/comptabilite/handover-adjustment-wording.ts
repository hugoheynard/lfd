/**
 * Les mots des dialogues **« Enregistrer le retrait »** et **« Constater
 * l'arrêt »** des rattrapages (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : le jour de réception, dit en toutes
 * lettres, la facture qui le prendra, et ce que l'issue d'un arrêt fera.
 *
 * La phrase ne nomme pas de mois : un client facturé chaque semaine ou deux
 * fois par mois n'a pas de « facture de novembre ». Elle dit la règle de
 * l'assiette, vraie pour tous les rythmes : la facture qui couvre ce jour, ou
 * la suivante si elle est déjà émise.
 *
 * Le jour est un jour CIVIL de Paris (`AAAA-MM-JJ`) : il se lit en UTC, comme
 * il est construit, pour qu'aucun fuseau du poste ne le décale d'un jour.
 */

import {
  instantToLocal,
  type DeliveryStopOrderState,
  type StopAdjustmentOutcome,
} from '@lfd/contracts';

const CIVIL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAY_PARTS = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

interface CivilDayParts {
  readonly day: string;
  readonly month: string;
  readonly year: string;
}

function partsOf(day: string): CivilDayParts | null {
  const match = CIVIL_DAY.exec(day);
  if (match === null) {
    return null;
  }
  const [, year, month, date] = match.map(Number);
  const parts = DAY_PARTS.formatToParts(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, date ?? 1)));
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  const dayOfMonth = part('day');
  return {
    day: dayOfMonth === '1' ? '1er' : dayOfMonth,
    month: part('month'),
    year: part('year'),
  };
}

/** « 28 novembre 2026 », « 1er décembre 2026 » — un jour civil en toutes lettres. */
export function civilDayLabel(day: string): string {
  const parts = partsOf(day);
  return parts === null ? day : `${parts.day} ${parts.month} ${parts.year}`;
}

/** Qui a commandé : des pros, des particuliers, ou les deux dans un même lot. */
export type ReceptionBuyers = 'pro' | 'public' | 'mixed';

const RECEPTION_EFFECTS: Readonly<Record<ReceptionBuyers, string>> = {
  pro:
    'elle entrera dans la facture du client qui couvre ce jour, ou dans la suivante si celle-ci ' +
    'est déjà émise.',
  public: 'commande de particulier : sa vente portera ce jour.',
  mixed:
    'pour un pro, elle entrera dans la facture qui couvre ce jour, ou dans la suivante si ' +
    'celle-ci est déjà émise ; pour un particulier, sa vente portera ce jour.',
};

/** Une commande sans société est celle d'un particulier. */
export function receptionBuyersOf(
  orders: readonly { readonly companyId: string | null }[],
): ReceptionBuyers {
  const publicCount = orders.filter((order) => order.companyId === null).length;
  if (publicCount === 0) {
    return 'pro';
  }
  return publicCount === orders.length ? 'public' : 'mixed';
}

/**
 * La phrase que le dialogue affiche avant d'enregistrer : le jour de
 * réception, la facture qui le prendra, et l'irréversibilité du geste.
 */
export function receptionSentence(day: string, buyers: ReceptionBuyers = 'pro'): string {
  return `Reçue le ${civilDayLabel(day)} — ${RECEPTION_EFFECTS[buyers]} Ce jour ne pourra plus changer.`;
}

/** « 07:05 » → « 7 h 05 » : une heure de Paris comme l'équipe la dit. */
export function clockLabel(time: string): string {
  const [hours = '', minutes = ''] = time.split(':');
  return `${String(Number(hours))} h ${minutes}`;
}

/** « 28 novembre 2026 à 7 h 12 » — un instant, lu à Paris. */
export function parisMomentLabel(iso: string): string {
  const local = instantToLocal(new Date(iso));
  return `${civilDayLabel(local.day)} à ${clockLabel(local.time)}`;
}

/** Les issues d'un arrêt resté ouvert, comme l'écran les nomme. */
export const STOP_OUTCOME_LABELS: Readonly<Record<StopAdjustmentOutcome, string>> = {
  handed_over: 'Remise au client',
  already_handed_over: 'Déjà retirée au comptoir',
  brought_back: 'Rapportée au dépôt',
  order_cancelled: 'Commande annulée',
};

/**
 * Les issues qui disent vrai de la commande, telle que la vue la lit au
 * commerce : le serveur refuse les autres (`DeliveryRound.resolveAfterTheFact`
 * — « déjà remise » exige une commande retirée, « commande annulée » une
 * annulée, « remise » et « rapportée » une commande encore à remettre ;
 * vérifié le 2026-11-29). L'écran ne propose donc que celles-là.
 */
export function offeredStopOutcomes(
  orderState: DeliveryStopOrderState,
): readonly StopAdjustmentOutcome[] {
  switch (orderState) {
    case 'handed_over':
      return ['already_handed_over'];
    case 'cancelled':
      return ['order_cancelled'];
    case 'open':
      return ['handed_over', 'brought_back'];
  }
}

/**
 * La phrase d'une remise dont l'heure n'est pas connue : datée du départ de
 * la tournée (§ 18, B2), reçue le jour de Paris de ce départ.
 */
export function undatedHandoverSentence(departedAt: string): string {
  const day = instantToLocal(new Date(departedAt)).day;
  return (
    `Remise datée du départ de la tournée (le ${parisMomentLabel(departedAt)}), heure non ` +
    `connue. Elle sera reçue le ${civilDayLabel(day)} — elle entrera dans la facture du client ` +
    'qui couvre ce jour, ou dans la suivante si celle-ci est déjà émise. Ce jour ne pourra plus ' +
    'changer.'
  );
}

/** Ce que l'issue fera, dit avant d'enregistrer — hors la remise, qui dit son jour. */
export function stopOutcomeSentence(
  outcome: Exclude<StopAdjustmentOutcome, 'handed_over'>,
): string {
  return outcome === 'brought_back'
    ? 'La commande reviendra dans « à replacer » pour une prochaine tournée.'
    : 'L’arrêt sera fermé.';
}
