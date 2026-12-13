import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ColourNotFoundError } from "../domain/errors/colour-errors.js";
import { ColourReader, type ColourView } from "../domain/ports/colour.reader.js";

export class GetColourQuery {
  constructor(readonly id: string) {}
}

/** Une couleur, ou 404 si elle n'existe pas ou a été supprimée. */
@QueryHandler(GetColourQuery)
export class GetColourHandler implements IQueryHandler<GetColourQuery, ColourView> {
  constructor(private readonly reader: ColourReader) {}

  async execute(query: GetColourQuery): Promise<ColourView> {
    const colour = await this.reader.one(query.id);
    if (colour === null) {
      throw new ColourNotFoundError(query.id);
    }
    return colour;
  }
}
