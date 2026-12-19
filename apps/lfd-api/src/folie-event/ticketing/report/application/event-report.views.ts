import type { EventReport } from "../domain/event-report.js";

/**
 * Ce que `GET …/admin/events/:id/report` rend à l'équipe (`plan-e5.md`,
 * § 6.5) : le bilan tel que le domaine l'assemble, sans date ni identifiant —
 * des comptes et des centimes.
 */
export type FolieEventReportView = EventReport;
