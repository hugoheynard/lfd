import type { AcquisitionMetricsView } from "@lfd/backoffice-contracts";

/** Port de lecture **acquisition & churn dans le temps** (grain jour). */
export abstract class AcquisitionMetricsReader {
  abstract load(): Promise<AcquisitionMetricsView>;
}
