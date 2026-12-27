import type { OrderCutoffView } from '@lfd/contracts';

/**
 * La règle en une phrase : « La veille à 18:00 », « L'avant-veille à 18:00 »,
 * « Le jour même à 06:30 ».
 *
 * Une phrase plutôt que « J−1 · 18:00 » parce que c'est ce qu'on dira au
 * téléphone, et parce qu'un `daysBefore` nu se lit à l'envers une fois sur deux.
 */
export function cutoffSentence(rule: OrderCutoffView): string {
  return `${dayPhrase(rule.daysBefore)} à ${rule.time}`;
}

function dayPhrase(daysBefore: number): string {
  switch (daysBefore) {
    case -1:
      return 'Le lendemain';
    case 0:
      return 'Le jour même';
    case 1:
      return 'La veille';
    case 2:
      return "L'avant-veille";
    default:
      return `${daysBefore} jours avant`;
  }
}

/**
 * Les rattrapages proposés. Des paliers plutôt qu'un champ libre : ce réglage se
 * discute en quarts d'heure, et une saisie libre inviterait le « 37 min » que
 * personne ne saura justifier six mois plus tard.
 */
export const GRACE_CHOICES: readonly { readonly value: number; readonly label: string }[] = [
  { value: 0, label: 'Aucun — la limite est ferme' },
  { value: 15, label: "15 minutes après l'heure" },
  { value: 30, label: '30 minutes' },
  { value: 45, label: '45 minutes' },
  { value: 60, label: '1 heure' },
  { value: 120, label: '2 heures' },
];

/**
 * Le rattrapage en clair, ou `null` quand il n'y en a pas.
 *
 * `null` plutôt qu'une phrase vide : l'absence de rattrapage n'est pas une
 * information à afficher sur chaque ligne, c'est le cas normal. Ne rien montrer
 * fait ressortir les règles qui, elles, en ont un.
 */
export function graceSentence(rule: OrderCutoffView): string | null {
  if (rule.graceMinutes === 0) {
    return null;
  }
  if (rule.graceMinutes % 60 === 0) {
    const hours = rule.graceMinutes / 60;
    return `+ ${hours} h de rattrapage`;
  }
  return `+ ${rule.graceMinutes} min de rattrapage`;
}

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const EVE = 1;

function minutesOf(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * MINUTES_PER_HOUR + Number(minutes);
}

/** Un instant compté en minutes depuis le début du jour servi : « La veille à 23:00 ». */
function momentPhrase(minutes: number): string {
  const day = Math.floor(minutes / MINUTES_PER_DAY);
  const inDay = minutes - day * MINUTES_PER_DAY;
  const pad = (value: number): string => String(value).padStart(2, '0');
  const time = `${pad(Math.floor(inDay / MINUTES_PER_HOUR))}:${pad(inDay % MINUTES_PER_HOUR)}`;
  return `${dayPhrase(day === 0 ? 0 : -day)} à ${time}`;
}

type Deadline = Pick<OrderCutoffView, 'daysBefore' | 'time' | 'graceMinutes'>;

function graceEndMinutes(rule: Deadline): number {
  return minutesOf(rule.time) - rule.daysBefore * MINUTES_PER_DAY + rule.graceMinutes;
}

/** La fin du rattrapage, jour compris : il peut passer minuit. */
export function graceEndSentence(rule: Deadline): string {
  return momentPhrase(graceEndMinutes(rule));
}

/**
 * Quand le plan du fournil se fige : à la plus tardive de l'heure générale,
 * rattrapage compris, et de l'heure du réassort, la veille
 * (`documentation/fournil/arret-du-plan.md`, § 5).
 */
export function planStopSentence(rule: Deadline, resupplyTime: string): string {
  const resupply = minutesOf(resupplyTime) - EVE * MINUTES_PER_DAY;
  return momentPhrase(Math.max(graceEndMinutes(rule), resupply));
}

/** La durée du rattrapage telle que la carte l'affiche. */
export function graceLabel(graceMinutes: number): string {
  if (graceMinutes === 0) {
    return 'Aucun — la limite est ferme';
  }
  if (graceMinutes % MINUTES_PER_HOUR === 0) {
    const hours = graceMinutes / MINUTES_PER_HOUR;
    return hours === 1 ? '1 heure' : `${hours} heures`;
  }
  return `${graceMinutes} minutes`;
}
