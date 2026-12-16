import type { ArgumentMetadata, PipeTransform } from "@nestjs/common";
import { z, type ZodType } from "zod";

import { DomainError } from "../errors/app-error.js";

export class InvalidPayloadError extends DomainError {
  constructor(readonly details: readonly string[]) {
    super("http.payload.invalid", `Requête invalide : ${details.join(" · ")}`);
  }
}

/**
 * Validation de la charge utile à la **frontière** (mirroir du PIM).
 *
 * Elle ne remplace pas les invariants du domaine — les value objects se protègent
 * eux-mêmes, quel que soit le chemin d'entrée (HTTP, seed, cron). Elle rend juste
 * l'erreur lisible avant qu'une requête manifestement mal formée n'atteigne un
 * handler.
 */
export class ZodBody<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    return parseOrThrow(this.schema, value, "corps");
  }
}

/**
 * Même validation, appliquée à la **chaîne de requête**, et elle refuse en plus
 * un filtre que la route ne connaît pas, même si le schéma l'ignorerait.
 *
 * Un filtre mal orthographié qu'on ignore rend la liste ENTIÈRE, et l'appelant
 * — un agent surtout — la prend pour le résultat filtré. Le refus cite les
 * filtres admis.
 *
 * Les valeurs arrivant toujours en chaîne, les schémas de requête doivent
 * coercer eux-mêmes (`z.coerce.number()`).
 */
export class ZodQuery<T> implements PipeTransform<unknown, T> {
  private readonly admitted: readonly string[] | null;

  constructor(private readonly schema: ZodType<T>) {
    this.admitted = keysOf(schema);
  }

  /** `metadata.data` est le nom donné à `@Query("nom")` : le refus le cite. */
  transform(value: unknown, metadata?: Pick<ArgumentMetadata, "data">): T {
    this.refuseUnknown(value);
    return parseOrThrow(this.schema, value, metadata?.data ?? "paramètre");
  }

  /**
   * Le schéma JSON de ce que l'appelant ENVOIE — celui même qui valide, pas une
   * copie. Ce qui ne s'exprime pas en JSON Schema (une condition entre deux
   * filtres) se tait, et le refus le dira.
   */
  describe(): Readonly<Record<string, unknown>> {
    const { $schema: _dialect, ...description } = z.toJSONSchema(this.schema, {
      io: "input",
      unrepresentable: "any",
    });
    return description;
  }

  private refuseUnknown(value: unknown): void {
    const admitted = this.admitted;
    if (admitted === null || typeof value !== "object" || value === null) {
      return;
    }
    const unknown = Object.keys(value).filter((key) => !admitted.includes(key));
    if (unknown.length > 0) {
      throw new InvalidPayloadError([
        `filtre inconnu : ${unknown.join(", ")} (admis : ${admitted.join(", ")})`,
      ]);
    }
  }
}

/**
 * Les filtres d'une route **publique**, appelée par des adresses enregistrées
 * ailleurs (un site, un tableur) : un paramètre en trop y est ignoré, jamais
 * refusé, pour ne pas couper un usage en place. Les valeurs, elles, se valident.
 */
export class ZodPublicQuery<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    return parseOrThrow(this.schema, value, "paramètre");
  }
}

/**
 * Même validation, appliquée à un **paramètre de chemin** nommé.
 *
 * Existe parce qu'un `schema.parse(param)` écrit dans le corps d'une route lève
 * un `ZodError` nu, que le filtre ne catégorise pas : un identifiant de fournée
 * mal formé sortait en 500 `internal.unexpected` (corrigé le 2026-10-22). Le
 * pipe le rend en 400 et nomme le paramètre fautif.
 */
export class ZodParam<T> implements PipeTransform<unknown, T> {
  constructor(
    private readonly schema: ZodType<T>,
    private readonly name: string,
  ) {}

  transform(value: unknown): T {
    return parseOrThrow(this.schema, value, this.name);
  }
}

/** Les clés d'un schéma d'objet, à travers un `.transform()` ; `null` pour une valeur seule. */
function keysOf(schema: z.core.$ZodType): readonly string[] | null {
  if (schema instanceof z.ZodObject) {
    return Object.keys(schema.shape);
  }
  return schema instanceof z.ZodPipe ? keysOf(schema.in) : null;
}

/** Valide, ou lève une erreur qui dit OÙ chercher. */
function parseOrThrow<T>(schema: ZodType<T>, value: unknown, where: string): T {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new InvalidPayloadError(
      result.error.issues.map((issue) => `${issue.path.join(".") || where} : ${issue.message}`),
    );
  }

  return result.data;
}
