import { inject, Injectable } from '@angular/core';
import type {
  ChangeFolieEventRecurringEventPayload,
  ChooseFolieEventDayThemePayload,
  DeclareFolieEventRecurringEventPayload,
  FolieEventCalendarDayView,
  FolieEventCreatedView,
  FolieEventRecurringCalendarView,
  FolieEventRecurringEventSummaryView,
  FolieEventRecurringEventView,
  FolieEventRecurringPreviewView,
  PreviewFolieEventRecurringChangePayload,
  SkipFolieEventDayPayload,
} from '@lfd/backoffice-contracts';

import { FolieEventApi } from './folie-event-api';

const RECURRING = 'recurring-events';

/** Un jour d'un créneau : deux créneaux peuvent tenir le même jour. */
export type Occurrence = Pick<FolieEventCalendarDayView, 'slotId' | 'day'>;

/** **Les rendez-vous** et leur calendrier. La version est celle du calendrier montré. */
@Injectable({ providedIn: 'root' })
export class RecurringEventsService {
  private readonly api = inject(FolieEventApi);

  list(): Promise<readonly FolieEventRecurringEventSummaryView[]> {
    return this.api.get([RECURRING]);
  }

  one(id: string): Promise<FolieEventRecurringEventView> {
    return this.api.get([RECURRING, id]);
  }

  calendar(id: string): Promise<FolieEventRecurringCalendarView> {
    return this.api.get([RECURRING, id, 'calendar']);
  }

  declare(
    payload: DeclareFolieEventRecurringEventPayload,
    intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return this.api.create([RECURRING], payload, intentKey);
  }

  /** Ce que le changement ferait, sans rien enregistrer. */
  preview(
    id: string,
    payload: PreviewFolieEventRecurringChangePayload,
  ): Promise<FolieEventRecurringPreviewView> {
    return this.api.post([RECURRING, id, 'preview'], payload);
  }

  change(id: string, payload: ChangeFolieEventRecurringEventPayload): Promise<void> {
    return this.api.put([RECURRING, id], payload);
  }

  prepare(id: string, version: number): Promise<void> {
    return this.api.post([RECURRING, id, 'prepare'], { version });
  }

  skipDay(id: string, at: Occurrence, payload: SkipFolieEventDayPayload): Promise<void> {
    return this.api.post([...dayPath(id, at), 'skip'], payload);
  }

  resumeDay(id: string, at: Occurrence, version: number): Promise<void> {
    return this.api.post([...dayPath(id, at), 'resume'], { version });
  }

  addDay(id: string, at: Occurrence, version: number): Promise<void> {
    return this.api.post([...dayPath(id, at), 'add'], { version });
  }

  chooseTheme(id: string, at: Occurrence, payload: ChooseFolieEventDayThemePayload): Promise<void> {
    return this.api.put([...dayPath(id, at), 'theme'], payload);
  }
}

function dayPath(id: string, { slotId, day }: Occurrence): readonly string[] {
  return [RECURRING, id, 'slots', slotId, 'days', day];
}
