import { Global, Injectable, Module } from "@nestjs/common";

import { GrowthModule } from "../../../lafoliecoffee/growth/growth.module.js";
import { ActivityRecorder } from "../../../lafoliecoffee/growth/domain/ports/activity-recorder.js";
import type { RecordActivityInput } from "../../../lafoliecoffee/growth/domain/activity-event.js";
import { Journal } from "../../../platform/journal/journal.js";
import type { JournalFact } from "../../../platform/journal/journal-fact.js";
import {
  PimJournal,
  type PimJournalEntry,
  type PimSubjectType,
} from "../../../pim/journal/pim-journal.js";
import { PimJournalReader, type PimJournalFact } from "../../../pim/journal/pim-journal-reader.js";
import {
  AllergensJournal,
  type AllergensJournalEntry,
} from "../../../allergens/journal/allergens-journal.js";
import { MediaJournal, type MediaJournalEntry } from "../../../media/journal/media-journal.js";
import {
  SeatingJournal,
  type SeatingJournalEntry,
} from "../../../seating/journal/seating-journal.js";
import { ProductHistoryJournal } from "../../../pim/journal/product-history-journal.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PrismaProductHistoryJournal } from "../pim/product-history.journal.js";

/**
 * Branche le journal **de la plateforme** sur le journal d'activité réel.
 *
 * Comme `ProductionFeedModule`, et pour la même raison : la matrice des frontières
 * interdit à `pim` (et à qui n'est pas `b2b`) de voir `growth`, et seule la
 * racine de composition a le droit de connaître les deux côtés. `@Global` parce
 * que les émetteurs sont dispersés — handlers du référentiel, handlers des
 * comptes clients — et qu'aucun ne doit dépendre du module qui fournit le
 * binding.
 */
@Injectable()
class ActivityJournal extends Journal {
  constructor(private readonly recorder: ActivityRecorder) {
    super();
  }

  /**
   * Sans clé métier de l'émetteur, aucune clé d'idempotence n'est fournie : le
   * recorder la dérive du `traceId` qu'il écrit lui-même. Elle se calculait ici, et c'était un doublon avec un
   * repli différent hors requête — une constante d'un côté, une trace neuve de
   * l'autre. Deux faits distincts d'un script partageaient alors une clé, et le
   * second disparaissait sans erreur.
   *
   * BLOQUANT (`recordOrFail`) : l'appelant a choisi `publishTraced` ou le
   * laissez-passer du référentiel, donc il a choisi que sa trace conditionne
   * l'écriture.
   */
  async append(fact: JournalFact): Promise<void> {
    await this.recorder.recordOrFail(inputOf(fact));
  }

  /** Le lot passe au recorder d'un bloc : il l'écrit en une insertion. */
  override async appendAll(facts: readonly JournalFact[]): Promise<void> {
    await this.recorder.recordAllOrFail(facts.map(inputOf));
  }
}

/** Le fait de la plateforme, dans la forme qu'attend le journal de `growth`. */
function inputOf(fact: JournalFact): RecordActivityInput {
  return {
    type: fact.type,
    subjectType: fact.subjectType,
    subjectId: fact.subjectId,
    payload: fact.payload,
    ...(fact.occurredAt === undefined ? {} : { occurredAt: fact.occurredAt }),
    ...(fact.idempotencyKey === undefined ? {} : { idempotencyKey: fact.idempotencyKey }),
  };
}

/**
 * Le journal du **référentiel**, par-dessus celui de la plateforme.
 *
 * Il ne reste ici que ce qui lui est propre : la portée (`blast`) rejoint le
 * payload sous une clé à elle, pour rester lisible d'un coup d'œil. Le reste —
 * acteur, trace, idempotence — est déjà tenu un cran plus bas, et l'y laisser
 * en double aurait fini par diverger.
 */
@Injectable()
class PimActivityJournal extends PimJournal {
  constructor(private readonly journal: Journal) {
    super();
  }

  async record(entry: PimJournalEntry): Promise<void> {
    await this.journal.append({
      type: entry.type,
      subjectType: entry.subjectType,
      subjectId: entry.subjectId,
      payload: entry.blast === undefined ? entry.payload : { ...entry.payload, blast: entry.blast },
    });
  }
}

/**
 * Le journal de la **médiathèque**, par-dessus celui de la plateforme.
 *
 * Il ne traduit rien : une entrée du fonds EST déjà un fait de la plateforme —
 * pas de portée à replier, pas de vocabulaire à convertir. Ce jumeau de
 * `PimActivityJournal` n'existe donc que pour donner au bloc son propre port,
 * ce qui est exactement le sujet : la médiathèque tenait sa garantie
 * d'écriture de `PimJournal` jusqu'au 2026-09-23, c'est-à-dire d'un bloc
 * voisin.
 *
 * ⚠️ Deux lignes qui se ressemblent valent mieux qu'un port partagé : le jour
 * où le fonds voudra figer quelque chose que le référentiel ignore, il n'aura
 * personne à convaincre.
 */
@Injectable()
class MediaActivityJournal extends MediaJournal {
  constructor(private readonly journal: Journal) {
    super();
  }

  async record(entry: MediaJournalEntry): Promise<void> {
    await this.journal.append({
      type: entry.type,
      subjectType: entry.subjectType,
      subjectId: entry.subjectId,
      payload: entry.payload,
    });
  }
}

/** Le journal de la liste des allergènes : ses entrées sont déjà des faits de la plateforme. */
@Injectable()
class AllergensActivityJournal extends AllergensJournal {
  constructor(private readonly journal: Journal) {
    super();
  }

  async record(entry: AllergensJournalEntry): Promise<void> {
    await this.journal.append({
      type: entry.type,
      subjectType: entry.subjectType,
      subjectId: entry.subjectId,
      payload: entry.payload,
    });
  }
}

/** Le journal du plan de table : ses entrées sont déjà des faits de la plateforme. */
@Injectable()
class SeatingActivityJournal extends SeatingJournal {
  constructor(private readonly journal: Journal) {
    super();
  }

  async record(entry: SeatingJournalEntry): Promise<void> {
    await this.journal.append(entry);
  }
}

/**
 * La lecture du journal, côté référentiel.
 *
 * Elle vit ICI, avec l'écriture, plutôt que dans le PIM : `activity_events`
 * appartient au schéma `growth`, et un adaptateur du référentiel qui irait la
 * lire directement franchirait une frontière que le port existe justement pour
 * garder. Le PIM dépend de l'abstraction ; la racine de composition sait, elle,
 * où la table se trouve.
 */
@Injectable()
class PimActivityJournalReader extends PimJournalReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async factsAbout(
    subjectType: PimSubjectType,
    subjectId: string,
    since: Date,
    until: Date,
  ): Promise<readonly PimJournalFact[]> {
    const rows = await this.prisma.activityEvent.findMany({
      // `since` EXCLUSIF : un fait daté de l'ancre de départ appartient à ce
      // qu'elle a figé, pas à ce qui s'est passé depuis.
      where: { subjectType, subjectId, occurredAt: { gt: since, lte: until } },
      // Du plus RÉCENT au plus ancien : « qui a fait ça » veut dire « qui l'a
      // fait en dernier », et c'est une précondition de l'attribution.
      orderBy: { occurredAt: "desc" },
      select: SELECTED,
    });
    return rows.map((row) => toFact(row));
  }

  async factsBetween(
    types: readonly string[],
    since: Date,
    until: Date,
  ): Promise<readonly PimJournalFact[]> {
    if (types.length === 0) {
      return [];
    }
    const rows = await this.prisma.activityEvent.findMany({
      where: { type: { in: [...types] }, occurredAt: { gt: since, lte: until } },
      orderBy: { occurredAt: "desc" },
      select: SELECTED,
    });
    return rows.map((row) => toFact(row));
  }
}

/** Ce qu'un fait rend — la même sélection des deux côtés, pour une seule forme. */
const SELECTED = {
  type: true,
  subjectType: true,
  subjectId: true,
  occurredAt: true,
  actorName: true,
  payload: true,
} as const;

function toFact(row: {
  type: string;
  subjectType: string;
  subjectId: string;
  occurredAt: Date;
  actorName: string | null;
  payload: unknown;
}): PimJournalFact {
  return {
    type: row.type,
    subjectType: row.subjectType,
    subjectId: row.subjectId,
    occurredAt: row.occurredAt,
    actorName: row.actorName,
    payload: row.payload,
  };
}

@Global()
@Module({
  imports: [GrowthModule],
  providers: [
    { provide: Journal, useClass: ActivityJournal },
    { provide: PimJournal, useClass: PimActivityJournal },
    { provide: MediaJournal, useClass: MediaActivityJournal },
    { provide: AllergensJournal, useClass: AllergensActivityJournal },
    { provide: SeatingJournal, useClass: SeatingActivityJournal },
    { provide: PimJournalReader, useClass: PimActivityJournalReader },
    // L'historique d'une fiche : un port à lui, dans son propre fichier.
    { provide: ProductHistoryJournal, useClass: PrismaProductHistoryJournal },
  ],
  exports: [
    Journal,
    PimJournal,
    MediaJournal,
    AllergensJournal,
    SeatingJournal,
    PimJournalReader,
    ProductHistoryJournal,
  ],
})
export class JournalModule {}
