/**
 * Lesquelles de ces images sont déposées à la médiathèque. Folie Event le
 * DÉCLARE, `appBootstrap/` le relie.
 */
export abstract class PosterLibrary {
  abstract known(urls: readonly string[]): Promise<ReadonlySet<string>>;
}
