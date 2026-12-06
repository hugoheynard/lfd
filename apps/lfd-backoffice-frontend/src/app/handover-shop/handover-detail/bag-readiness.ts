import type { HandoverQueueEntryView } from '@lfd/contracts';
import type { CounterPackingSheetView } from '@lfd/backoffice-contracts';
import type { FoldCalloutVariant, FoldIconName } from 'fold-ng';

import { clockLabel } from '../../supervision/supervision-labels';
import type { ShelfPreparation } from './shelf-preparation';
import { heldAtTheCounter } from '../handover-queue';

/** Une barre du rail : où en est une étape, et ce qu'on en dit à voix haute. */
export interface ReadinessStep {
  readonly done: number;
  readonly total: number;
  readonly complete: boolean;
  readonly label: string;
}

/**
 * **Où en est le sac** — le fournil, puis le colisage (Hugo, 2026-09-28).
 *
 * « Déclarée prête par le fournil » disait une seule chose, et un sac a deux
 * étapes : les produits sont-ils sortis du four, et ont-ils été posés dans le
 * bac ? Les deux se lisent sur la fiche de colis de la commande, que le
 * colisage tient déjà : `awaitingProduction` ligne par ligne pour le four,
 * `packedLines` et `packedAt` pour le bac.
 */
export interface BagReadiness {
  readonly oven: ReadinessStep;
  readonly packing: ReadinessStep;
  /** Les deux étapes finies : les gestes du comptoir reprennent leur poids. */
  readonly ready: boolean;
}

/** `null` = aucune fiche : la journée n'est pas arrêtée, ou la commande est hors plan. */
export function bagReadiness(sheet: CounterPackingSheetView | null): BagReadiness | null {
  if (sheet === null) {
    return null;
  }
  const total = sheet.lineCount;
  const baked = sheet.lines.filter((line) => !line.awaitingProduction).length;
  const ovenDone = baked >= total;
  const packedDone = sheet.packedAt !== null;
  const packedAt = sheet.packedAt === null ? null : clockLabel(sheet.packedAt);
  return {
    oven: {
      done: baked,
      total,
      complete: ovenDone,
      label: ovenDone
        ? 'Fournil · tout est sorti'
        : `Fournil · ${String(baked)} / ${String(total)} produits sortis`,
    },
    packing: {
      done: sheet.packedLines,
      total,
      complete: packedDone,
      label: packedDone
        ? `Colisage · sac fermé${packedAt === null ? '' : ` à ${packedAt}`}`
        : `Colisage · ${String(sheet.packedLines)} / ${String(total)} posés dans le bac`,
    },
    ready: ovenDone && packedDone,
  };
}

/** Le verdict affiché en tête du rail. */
export interface ReadyVerdict {
  readonly text: string;
  readonly tone: FoldCalloutVariant;
  readonly icon: FoldIconName;
}

/**
 * Le verdict du fournil, **et rien de plus que ce qu'il a dit**.
 *
 * 🔴 Pas de « et complète » : il n'existe ni rupture ni avoir dans le modèle,
 * donc personne n'a vérifié qu'elle l'était. Une phrase rassurante fausse est
 * pire qu'une absence sur un écran qu'on lit avec quelqu'un en face.
 *
 * Sorti du composant le 2026-09-28, avec les barres du sac : les deux disent
 * où en est la commande. Sans fiche de colis — plan pas arrêté, commande hors
 * plan —, c'est le statut de la commande qui parle, faute de mieux.
 */
export function readyVerdict(
  entry: HandoverQueueEntryView | null,
  bag: BagReadiness | null,
  shelf: ShelfPreparation | null = null,
): ReadyVerdict {
  if (entry === null) {
    return { text: '', tone: 'neutral', icon: 'check' };
  }
  if (entry.state === 'handed_over') {
    return { text: 'Déjà retirée. Le sac est parti.', tone: 'success', icon: 'check' };
  }
  // 🔴 La retenue passe devant le sac (lot QC5) : un bac fermé ne dit PAS
  // « prête à remettre » tant que le contrôle qualité la retient. Le motif n'est
  // pas ici — la phrase se lit devant le client ; il est sur la Supervision.
  if (heldAtTheCounter(entry)) {
    return {
      text: 'Commande en cours de vérification — ne pas remettre avant la levée du contrôle.',
      tone: 'alert',
      icon: 'shield',
    };
  }
  // 🔴 **La fiche de colis fait foi quand elle existe** (constaté le 2026-09-28) :
  // le statut « prête » de la commande et le bac pouvaient se contredire — une
  // commande déclarée prête sans que rien ne soit posé dans le bac affichait
  // « Déclarée prête » au-dessus de deux barres vides. L'écran ne dit qu'une
  // chose : ce que le bac montre.
  // Prise en vitrine : ni four ni bac, c'est la boutique qui la prépare.
  if (shelf !== null) {
    return shelf.complete
      ? { text: 'Prise sur la vitrine : prête à remettre.', tone: 'success', icon: 'check' }
      : { text: 'Prise sur la vitrine : à préparer.', tone: 'warning', icon: 'clock' };
  }
  if (bag !== null) {
    return bag.ready
      ? { text: 'Sac fermé : prête à remettre.', tone: 'success', icon: 'check' }
      : { text: 'Pas encore prête : le sac n’est pas fini.', tone: 'warning', icon: 'clock' };
  }
  return entry.readyAt === null
    ? { text: 'Pas encore déclarée prête par le fournil.', tone: 'warning', icon: 'clock' }
    : { text: 'Déclarée prête par le fournil.', tone: 'success', icon: 'check' };
}

/**
 * **Les gestes du comptoir passent-ils en retrait ?** Deux raisons, une seule
 * règle : **atténués, jamais désactivés**. Le serveur refuse de toute façon une
 * commande retenue, et c'est lui qui fait foi.
 */
export function gesturesMuted(
  entry: HandoverQueueEntryView | null,
  bag: BagReadiness | null,
  shelf: ShelfPreparation | null = null,
): boolean {
  const ready = shelf === null ? bag?.ready === true : shelf.complete;
  return gestureCaution(entry) !== null || !ready;
}

/**
 * **La phrase sous les gestes** — seulement pour la retenue qualité, qui ne
 * se voit pas dans le sac.
 *
 * Le sac pas fini n'a plus de phrase (Hugo, 2026-11-03) : les coches et les
 * chiffres de chaque ligne le disent déjà, en couleur ; les gestes restent
 * atténués sans qu'on le répète.
 */
export function gestureCaution(entry: HandoverQueueEntryView | null): string | null {
  return entry !== null && heldAtTheCounter(entry)
    ? 'Le contrôle qualité retient cette commande\u00a0: attendez sa levée.'
    : null;
}

/** Le ton d'une coche : fait, en partie, pas fait. */
export type LineMarkTone = 'success' | 'warning' | 'alert';

/** Les deux coches d'une ligne du sac, et ce qu'elles disent. */
export interface LineMarks {
  /**
   * La quantité au bac, ou `null` quand la ligne est faite (le total seul,
   * en succès) — le même principe que le compte de pièces du sac.
   */
  readonly allocated: number | null;
  /** Le ton du chiffre : fait (sorti ET au bac), en partie au bac, rien. */
  readonly count: LineMarkTone;
  readonly oven: LineMarkTone;
  readonly ovenLabel: string;
  readonly packing: LineMarkTone;
  readonly packingLabel: string;
}

/**
 * **Les deux coches de chaque ligne** du sac — le fournil, puis le colisage
 * (Hugo, 2026-11-03), par SKU.
 *
 * Le fournil n'a que deux tons : la fiche de colis dit d'une ligne qu'elle
 * attend le four ou non (`awaitingProduction`), pas combien en est sorti. Un
 * « en partie » au fournil inventerait une mesure que personne n'a prise. Le
 * colisage en a trois : posée au bac, répartie en partie (`allocated`), rien.
 *
 * Sans fiche de colis, aucune coche : rien n'est suivi, et la phrase sous les
 * barres le dit déjà.
 */
export function lineMarks(sheet: CounterPackingSheetView | null): ReadonlyMap<string, LineMarks> {
  const marks = new Map<string, LineMarks>();
  for (const line of sheet?.lines ?? []) {
    const started = line.allocated > 0;
    const packing: LineMarkTone = line.packed ? 'success' : started ? 'warning' : 'alert';
    const done = line.packed && !line.awaitingProduction;
    marks.set(line.sku, {
      allocated: done ? null : Math.min(line.allocated, line.quantity),
      count: done ? 'success' : started ? 'warning' : 'alert',
      oven: line.awaitingProduction ? 'alert' : 'success',
      ovenLabel: line.awaitingProduction ? 'Fournil : pas encore sorti' : 'Fournil : sorti',
      packing,
      packingLabel:
        packing === 'success'
          ? 'Colisage : au bac'
          : packing === 'warning'
            ? 'Colisage : en partie au bac'
            : 'Colisage : pas encore au bac',
    });
  }
  return marks;
}

/** Le compte de pièces de l'en-tête du sac. */
export interface PieceCount {
  /** Les pièces au bac, ou `null` quand on n'affiche que le total. */
  readonly packed: number | null;
  readonly total: number;
  /** Tout est sorti ET au bac : le total seul, en succès. */
  readonly complete: boolean;
}

/**
 * **« au bac / total »**, puis le total seul quand tout est fait (Hugo,
 * 2026-11-03). Le total est celui de la commande, comme avant ; « au bac » est
 * lu sur la fiche de colis. Sans fiche, rien n'est suivi : le total seul,
 * sans ton.
 */
export function pieceCount(
  sheet: CounterPackingSheetView | null,
  bag: BagReadiness | null,
  total: number,
): PieceCount {
  if (sheet === null || bag === null) {
    return { packed: null, total, complete: false };
  }
  if (bag.ready) {
    return { packed: null, total, complete: true };
  }
  return { packed: Math.min(sheet.packedPieces, total), total, complete: false };
}
