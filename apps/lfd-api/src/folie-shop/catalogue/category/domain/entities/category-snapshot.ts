import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ReferenceStatus } from "../../../shared/domain/reference-status.js";
import type { CategoryTemplateInput } from "../value-objects/category-template.js";

/** La catégorie à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface CategorySnapshot {
  readonly id: string;
  readonly name: LocalizedText;
  readonly parentId: string | null;
  readonly slug: string;
  /** Les adresses qu'elle a portées, sauf la courante ; elles redirigent vers elle. */
  readonly formerSlugs: readonly string[];
  readonly rank: number;
  readonly template: CategoryTemplateInput;
  readonly seoTitle: LocalizedText | null;
  readonly seoDescription: LocalizedText | null;
  readonly status: ReferenceStatus;
}
