import type { FolieEventEventMessage as MessageRow } from "../../../../platform/database/client/client.js";
import type { EventMessageSnapshot } from "../domain/event-message.js";

export function messageSnapshotOf(row: MessageRow): EventMessageSnapshot {
  const { id, legalEntityId, eventId, sessionId, sentBy, sentAt, finishedAt } = row;
  return {
    id,
    legalEntityId,
    eventId,
    sessionId,
    fr: { subject: row.subjectFr, body: row.bodyFr },
    en:
      row.subjectEn === null || row.bodyEn === null
        ? null
        : { subject: row.subjectEn, body: row.bodyEn },
    sentBy,
    sentAt,
    finishedAt,
  };
}

export function messageColumns({ fr, en, ...message }: EventMessageSnapshot): MessageRow {
  return {
    ...message,
    subjectFr: fr.subject,
    bodyFr: fr.body,
    subjectEn: en?.subject ?? null,
    bodyEn: en?.body ?? null,
  };
}
