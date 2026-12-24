/**
 * Une vidéo que Chromium prend pour la caméra : elle montre un QR après
 * l'autre, avec du vide entre deux. Au format Y4M, écrit à la main.
 */
import { closeSync, openSync, writeSync } from 'node:fs';

import qrcode from 'qrcode-generator';

const WIDTH = 640;
const HEIGHT = 480;
const FPS = 10;
const MODULE = 7;
const WHITE = 235;
const BLACK = 16;

function frameOf(text) {
  const luma = Buffer.alloc(WIDTH * HEIGHT, 170);
  if (text !== null) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    const quiet = 4;
    const side = (count + 2 * quiet) * MODULE;
    const left = Math.floor((WIDTH - side) / 2);
    const top = Math.floor((HEIGHT - side) / 2);
    for (let y = 0; y < side; y += 1) {
      for (let x = 0; x < side; x += 1) {
        const row = Math.floor(y / MODULE) - quiet;
        const column = Math.floor(x / MODULE) - quiet;
        const inside = row >= 0 && column >= 0 && row < count && column < count;
        luma[(top + y) * WIDTH + left + x] = inside && qr.isDark(row, column) ? BLACK : WHITE;
      }
    }
  }
  return Buffer.concat([luma, Buffer.alloc((WIDTH * HEIGHT) / 2, 128)]);
}

/** @param scenes `{ text, seconds }` ; `text` à `null` : rien devant l'objectif. */
export function writeCamera(path, scenes) {
  const file = openSync(path, 'w');
  writeSync(file, `YUV4MPEG2 W${WIDTH} H${HEIGHT} F${FPS}:1 Ip A1:1 C420\n`);
  for (const { text, seconds } of scenes) {
    const frame = frameOf(text);
    for (let n = 0; n < seconds * FPS; n += 1) {
      writeSync(file, 'FRAME\n');
      writeSync(file, frame);
    }
  }
  closeSync(file);
}

/** Les cases d'un QR, ligne par ligne : `true` pour une case noire. */
export function modulesOf(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const ranks = [...Array(qr.getModuleCount()).keys()];
  return ranks.map((row) => ranks.map((column) => qr.isDark(row, column)));
}
