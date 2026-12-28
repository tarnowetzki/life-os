import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url';
import type { Look } from './camera';

// Without this it would load its other half from someone else's website.
void prepareZXingModule({ overrides: { locateFile: () => wasm } });

/** Reads the kinds of barcode that are on food. */
export const bars: Look = async (picture) => (await readBarcodes(picture, { formats: ['EAN13', 'EAN8', 'UPCA'], maxNumberOfSymbols: 1 }))[0]?.text ?? null;
