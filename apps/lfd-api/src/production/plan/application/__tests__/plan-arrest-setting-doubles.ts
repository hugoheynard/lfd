import type {
  PlanArrestChoice,
  PlanArrestFallback,
} from "../../domain/entities/plan-arrest-setting.js";
import { PlanArrestSetting } from "../../domain/entities/plan-arrest-setting.js";
import { PlanArrestSettingReader } from "../../domain/ports/plan-arrest-setting.reader.js";
import {
  type PlanArrestSettingAuthor,
  PlanArrestSettingRepository,
} from "../../domain/ports/plan-arrest-setting.repository.js";

/** Qui arrête le plan, tel que le test le pose ; par défaut jamais réglé, donc automatique. */
export class ArrestSetting extends PlanArrestSettingReader {
  reads = 0;

  constructor(public posed: PlanArrestSetting | null = null) {
    super();
  }

  /** Le mode manuel, avec ce secours. */
  static manual(fallback: PlanArrestFallback): ArrestSetting {
    return new ArrestSetting(PlanArrestSetting.of({ mode: "manual", fallback }));
  }

  /** Le même, posé à cet instant. */
  static manualSince({ daysBefore, time }: PlanArrestFallback, since: Date): ArrestSetting {
    return new ArrestSetting(
      PlanArrestSetting.restore(
        { mode: "manual", fallbackDaysBefore: daysBefore, fallbackTime: time },
        since,
      ),
    );
  }

  current(): Promise<PlanArrestSetting | null> {
    this.reads += 1;
    return Promise.resolve(this.posed);
  }
}

/** Une écriture du réglage, telle que le test la relit. */
export interface ArrestWrite {
  readonly choice: PlanArrestChoice;
  readonly at: Date;
  readonly author: PlanArrestSettingAuthor;
}

/** L'écriture en mémoire, sur la lecture doublée. */
export class RecordingArrestSettings extends PlanArrestSettingRepository {
  readonly writes: ArrestWrite[] = [];

  constructor(private readonly setting: ArrestSetting) {
    super();
  }

  save(posed: PlanArrestSetting, at: Date, author: PlanArrestSettingAuthor): Promise<void> {
    this.setting.posed = posed;
    this.writes.push({ choice: posed.choice, at, author });
    return Promise.resolve();
  }
}
