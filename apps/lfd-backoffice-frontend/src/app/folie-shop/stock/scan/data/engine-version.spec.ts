import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { ZXING_WASM_SHA256 } from 'barcode-detector/ponyfill';
import { expect, it } from 'vitest';

it('le moteur servi est celui que `barcode-detector` attend : les deux se montent ensemble', () => {
  const engine = readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm');
  expect(createHash('sha256').update(engine).digest('hex')).toBe(ZXING_WASM_SHA256);
});
