import {
  MailImageNotAnImageError,
  MailImageOriginNotAdmittedError,
  MailImageTooLargeError,
} from "../../domain/errors/mail-image.errors.js";
import {
  type DownloadLimits,
  MailImageDownloader,
} from "../../domain/ports/mail-image.downloader.js";
import type { ImageFraming, ImageShaping } from "@lfd/mail-blocks";
import { MEDIA_LIMITS } from "@lfd/pim-contracts";

import { MailImageReframer } from "../../domain/ports/mail-image.reframer.js";
import { type MailImageCopy, MailImageStore } from "../../domain/ports/mail-image.store.js";
import { MAIL_IMAGE_MAX_BYTES } from "../../domain/value-objects/mail-image-source.js";
import { MailImageCopier } from "../mail-image-copier.service.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const SOURCE = "https://media.lafoliecoffee.info/products/logo.png";
/** Sans cadrage, à la largeur du corps. */
const PLAIN: ImageShaping = { framing: null, maxWidthPx: 988 };

/** Un téléchargeur qui rend des octets fixés, ou refuse comme le vrai au-delà de la borne. */
class StubDownloader extends MailImageDownloader {
  readonly calls: { url: string; limits: DownloadLimits }[] = [];

  constructor(private readonly bytes: Buffer) {
    super();
  }

  download(url: URL, limits: DownloadLimits): Promise<Buffer> {
    this.calls.push({ url: url.href, limits });
    if (this.bytes.byteLength > limits.maxBytes) {
      return Promise.reject(new MailImageTooLargeError(limits.maxBytes));
    }
    return Promise.resolve(this.bytes);
  }
}

/** Un stockage adressé par contenu, en mémoire : mêmes octets, même adresse. */
class MemoryStore extends MailImageStore {
  readonly objects = new Map<string, string>();

  put(bytes: Buffer, contentType: string): Promise<MailImageCopy> {
    const url = `https://media.lafoliecoffee.info/mail/templates/${bytes.toString("hex")}`;
    this.objects.set(url, contentType);
    return Promise.resolve({ url });
  }
}

/**
 * Un metteur en forme qui marque les octets de son cadrage et de sa largeur :
 * deux cadrages, ou deux largeurs, deux sorties.
 */
class TaggingReframer extends MailImageReframer {
  readonly calls: { contentType: string; shaping: ImageShaping }[] = [];

  reframe(bytes: Buffer, contentType: string, shaping: ImageShaping): Promise<Buffer> {
    this.calls.push({ contentType, shaping });
    const framing = shaping.framing;
    const framed =
      framing === null ? "" : `${framing.format}@${framing.focal.x},${framing.focal.y}`;
    return Promise.resolve(Buffer.concat([bytes, Buffer.from(`${framed}~${shaping.maxWidthPx}`)]));
  }
}

function copier(bytes: Buffer, store = new MemoryStore(), reframer = new TaggingReframer()) {
  const downloader = new StubDownloader(bytes);
  const service = new MailImageCopier(
    {
      origins: ["https://media.lafoliecoffee.info"],
      copiesBaseUrl: "https://media.lafoliecoffee.info/mail",
    },
    downloader,
    store,
    reframer,
  );
  return { service, downloader, store, reframer };
}

describe("MailImageCopier — la copie d'une image de modèle", () => {
  it("télécharge, vérifie par les octets, range, et rend l'adresse de la copie", async () => {
    const { service, downloader, store } = copier(PNG);

    const copy = await service.copy(SOURCE, PLAIN);

    expect(downloader.calls).toHaveLength(1);
    expect(downloader.calls[0]?.limits.maxBytes).toBe(MAIL_IMAGE_MAX_BYTES);
    expect(store.objects.get(copy.url)).toBe("image/png");
  });

  it("refuse une origine non admise SANS rien télécharger", async () => {
    const { service, downloader } = copier(PNG);

    await expect(service.copy("https://ailleurs.example/logo.png", PLAIN)).rejects.toBeInstanceOf(
      MailImageOriginNotAdmittedError,
    );
    expect(downloader.calls).toHaveLength(0);
  });

  it("refuse `http://` sans rien télécharger", async () => {
    const { service, downloader } = copier(PNG);

    await expect(
      service.copy("http://media.lafoliecoffee.info/products/logo.png", PLAIN),
    ).rejects.toBeInstanceOf(MailImageOriginNotAdmittedError);
    expect(downloader.calls).toHaveLength(0);
  });

  /** Régression : une photo de 7 Mo, admise à la médiathèque, bloquait la publication. */
  it("accepte la photo la plus lourde que la médiathèque admet", async () => {
    const heaviest = Buffer.concat([PNG, Buffer.alloc(MEDIA_LIMITS.maxBytes - PNG.byteLength)]);
    const downloader = new StubDownloader(heaviest);
    const bytes = await downloader.download(new URL(SOURCE), {
      maxBytes: MAIL_IMAGE_MAX_BYTES,
      timeoutMs: 1,
    });
    expect(bytes.byteLength).toBe(MEDIA_LIMITS.maxBytes);
  });

  it("refuse une image trop lourde, et ne range rien", async () => {
    const { service, store } = copier(Buffer.alloc(MAIL_IMAGE_MAX_BYTES + 1, 0x89));

    await expect(service.copy(SOURCE, PLAIN)).rejects.toBeInstanceOf(MailImageTooLargeError);
    expect(store.objects.size).toBe(0);
  });

  it("refuse des octets qui ne sont pas une image, quelle que soit l'extension", async () => {
    const { service, store } = copier(Buffer.from("<html>pas une image</html>"));

    await expect(service.copy(SOURCE, PLAIN)).rejects.toBeInstanceOf(MailImageNotAnImageError);
    expect(store.objects.size).toBe(0);
  });

  it("refuse un PDF : reconnu par ses octets, mais pas une image d'e-mail", async () => {
    const { service } = copier(Buffer.from("%PDF-1.7\n…"));

    await expect(service.copy(SOURCE, PLAIN)).rejects.toBeInstanceOf(MailImageNotAnImageError);
  });

  it("la même image copiée deux fois rend la même adresse", async () => {
    const store = new MemoryStore();
    const first = await copier(PNG, store).service.copy(SOURCE, PLAIN);
    const second = await copier(PNG, store).service.copy(`${SOURCE}?v=2`, PLAIN);

    expect(second.url).toBe(first.url);
    expect(store.objects.size).toBe(1);
  });

  it("une adresse déjà sous `mail/` des médias est une copie : rendue telle quelle, sans réseau", async () => {
    const { service, downloader, store } = copier(PNG);
    const own = "https://media.lafoliecoffee.info/mail/templates/abc.png";

    await expect(service.copy(own, PLAIN)).resolves.toEqual({ url: own });
    expect(downloader.calls).toHaveLength(0);
    expect(store.objects.size).toBe(0);
  });

  it("une origine qui ne fait que commencer comme l'adresse publique n'en est pas une", async () => {
    const { service } = copier(PNG);

    await expect(
      service.copy("https://media.lafoliecoffee.info.evil/mail/a.png", PLAIN),
    ).rejects.toBeInstanceOf(MailImageOriginNotAdmittedError);
  });

  /**
   * Régression évitée (2026-11-08) : copies et sources partagent le bucket des
   * médias ; « déjà chez nous » ne vaut que pour `mail/`, sinon une image de la
   * médiathèque passerait pour une copie et son cadrage serait sauté.
   */
  it("une image de la médiathèque, hors de `mail/`, se copie bien", async () => {
    const { service, downloader, store } = copier(PNG);

    await service.copy("https://media.lafoliecoffee.info/mailbox/a.png", PLAIN);

    expect(downloader.calls).toHaveLength(1);
    expect(store.objects.size).toBe(1);
  });
});

describe("MailImageCopier — le cadrage (§ 19, « Format et point focal »)", () => {
  const SQUARE_FRAMING: ImageFraming = { format: "1:1", focal: { x: 0.5, y: 0.5 } };
  const SQUARE: ImageShaping = { framing: SQUARE_FRAMING, maxWidthPx: 988 };

  it("avec un cadrage, range la version recadrée, dans le type lu sur les octets", async () => {
    const { service, reframer, store } = copier(PNG);
    const copy = await service.copy(SOURCE, SQUARE);
    expect(reframer.calls).toEqual([{ contentType: "image/png", shaping: SQUARE }]);
    expect(copy.url).not.toBe(
      `https://media.lafoliecoffee.info/mail/templates/${PNG.toString("hex")}`,
    );
    expect(store.objects.get(copy.url)).toBe("image/png");
  });

  it("deux formats, ou deux points focaux, font deux copies", async () => {
    const { service } = copier(PNG);
    const urls = new Set([
      (await service.copy(SOURCE, PLAIN)).url,
      (await service.copy(SOURCE, SQUARE)).url,
      (await service.copy(SOURCE, { ...SQUARE, framing: { ...SQUARE_FRAMING, format: "3:2" } }))
        .url,
      (
        await service.copy(SOURCE, {
          ...SQUARE,
          framing: { ...SQUARE_FRAMING, focal: { x: 0, y: 0 } },
        })
      ).url,
    ]);
    expect(urls.size).toBe(4);
  });

  it("deux largeurs de la même image font deux copies, et l'original est mis en forme aussi", async () => {
    const { service, reframer } = copier(PNG);
    const content = await service.copy(SOURCE, { framing: null, maxWidthPx: 988 });
    const full = await service.copy(SOURCE, { framing: null, maxWidthPx: 1116 });
    expect(content.url).not.toBe(full.url);
    expect(reframer.calls.map((call) => call.shaping.maxWidthPx)).toEqual([988, 1116]);
  });

  it("ne recadre pas ce qui n'est pas une image", async () => {
    const { service, reframer } = copier(Buffer.from("<html>"));
    await expect(service.copy(SOURCE, SQUARE)).rejects.toBeInstanceOf(MailImageNotAnImageError);
    expect(reframer.calls).toEqual([]);
  });
});
