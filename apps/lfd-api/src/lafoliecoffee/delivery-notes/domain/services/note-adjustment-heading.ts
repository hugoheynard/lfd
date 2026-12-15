import { instantToLocal } from "@lfd/contracts";

import type {
  OrderSupplementLinkRecord,
  SupplementGesture,
} from "../../../orders/supplement/domain/ports/order-supplement-links.reader.js";
import type { OrderCorrectionRecord } from "../ports/order-corrections.reader.js";

/** Ce que le bon d'origine dit des articles de chaque sorte de complément. */
const ARTICLES_OF: Readonly<Record<SupplementGesture, string>> = {
  supplement: "Les articles ajoutés",
  substitution: "Les articles livrés en remplacement",
  gesture: "Les articles d'un geste commercial",
};

/**
 * **Ce que le bon dit d'un rattrapage, en tête** (`le-pointage-et-les-rattrapages.md`)
 * — pur. Le bon d'un complément dit de quelle commande il complète la
 * livraison ; le bon remis d'une origine rectifiée dit qu'il remplace la
 * version précédente, et où sont les articles livrés en complément. Le motif
 * du rattrapage est un mot de l'équipe : le papier du client ne le porte
 * jamais. Figé dans la version du bon comme les autres mentions.
 */
export interface NoteAdjustmentHeading {
  /** Ce bon est celui d'un complément : sa commande d'origine. */
  readonly supplementOf?: {
    readonly orderNumber: string;
    /** `AAAA-MM-JJ` : le jour de réception de l'origine. */
    readonly receivedOn: string | null;
    /**
     * Ce complément est celui d'un geste commercial : la tête le dit
     * (`plan-geste-commercial.md`, § 5). Absent pour toute autre sorte, et
     * sur toute version figée avant : elle se relit au bit près.
     */
    readonly gesture?: "gesture";
  };
  /** `AAAA-MM-JJ` (Paris) : ce bon remis a été rectifié ce jour. */
  readonly rectifiedOn?: string;
  /** Les compléments de la commande, que le bon rectifié renvoie. */
  readonly supplements?: readonly {
    readonly orderNumber: string;
    readonly gesture: SupplementGesture;
  }[];
}

/** Le bon dont on compose la tête : sa commande, son rang, son état. */
interface HeadedNote {
  readonly orderId: string;
  readonly rank: number;
  readonly status: string;
}

/** Le seul bon qu'une correction du livré réécrit : le premier, remis (le juge l'exige). */
const CORRECTED_RANK = 1;
const HANDED_OVER = "handed_over";
const GESTURE = "gesture";

/** La tête de ce bon ; `null` sans rattrapage à dire. */
export function noteAdjustmentHeadingOf(
  note: HeadedNote,
  links: readonly OrderSupplementLinkRecord[],
  corrections: readonly OrderCorrectionRecord[],
): NoteAdjustmentHeading | null {
  const own = links.find((link) => link.supplementOrderId === note.orderId);
  if (own !== undefined) {
    return {
      supplementOf: {
        orderNumber: own.originOrderNumber,
        receivedOn: own.originReceivedOn,
        ...(own.gesture === GESTURE ? { gesture: GESTURE } : {}),
      },
    };
  }
  const live = corrections.find(
    (correction) => correction.orderId === note.orderId && correction.current,
  );
  if (live === undefined || note.rank !== CORRECTED_RANK || note.status !== HANDED_OVER) {
    return null;
  }
  const supplements = links
    .filter((link) => link.originOrderId === note.orderId)
    .map((link) => ({ orderNumber: link.supplementOrderNumber, gesture: link.gesture }));
  return {
    rectifiedOn: instantToLocal(live.recordedAt).day,
    ...(supplements.length === 0 ? {} : { supplements }),
  };
}

const DAY_IN_WORDS = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** « 28 novembre » : un jour civil, lu à minuit UTC pour ne pas glisser d'un jour. */
function dayInWords(day: string): string {
  return DAY_IN_WORDS.format(new Date(`${day}T00:00:00.000Z`));
}

/**
 * Les phrases de la tête, dans l'ordre du papier :
 * « Complément de la commande ORD-48 du 28 novembre, livré avec elle, ajouté
 * après coup. » (ou « Geste commercial sur la commande ORD-48 du 28 novembre. ») ; « Bon rectifié le 30 novembre : il remplace la version
 * précédente. » suivi, pour chaque complément, de « Les articles livrés en
 * remplacement figurent sur le bon de la commande ORD-101. » (ou « ajoutés »).
 */
export function noteAdjustmentSentences(heading: NoteAdjustmentHeading | undefined): string[] {
  if (heading === undefined) {
    return [];
  }
  const sentences: string[] = [];
  const { supplementOf, rectifiedOn, supplements = [] } = heading;
  if (supplementOf !== undefined) {
    const day =
      supplementOf.receivedOn === null ? "" : ` du ${dayInWords(supplementOf.receivedOn)}`;
    sentences.push(
      supplementOf.gesture === GESTURE
        ? `Geste commercial sur la commande ${supplementOf.orderNumber}${day}.`
        : `Complément de la commande ${supplementOf.orderNumber}${day}, livré avec elle, ajouté après coup.`,
    );
  }
  if (rectifiedOn !== undefined) {
    sentences.push(
      `Bon rectifié le ${dayInWords(rectifiedOn)} : il remplace la version précédente.`,
    );
  }
  for (const supplement of supplements) {
    const articles = ARTICLES_OF[supplement.gesture];
    sentences.push(`${articles} figurent sur le bon de la commande ${supplement.orderNumber}.`);
  }
  return sentences;
}
