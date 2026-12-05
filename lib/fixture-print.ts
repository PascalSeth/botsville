export const FIXTURE_A4 = { width: 2480, height: 3508, dpi: 300, widthMm: 210, heightMm: 297 } as const;

/** Add PNG physical resolution without changing the image data (W3C pHYs chunk). */
export function pngWithDpi(source: Uint8Array, dpi: number = FIXTURE_A4.dpi): Uint8Array<ArrayBuffer> {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((value, i) => source[i] === value)) throw new Error('Invalid PNG image.');
  const pixelsPerMetre = Math.round(dpi / .0254);
  const chunk = new Uint8Array(21);
  const data = new DataView(chunk.buffer);
  data.setUint32(0, 9); chunk.set([112, 72, 89, 115], 4);
  data.setUint32(8, pixelsPerMetre); data.setUint32(12, pixelsPerMetre); chunk[16] = 1;
  let crc = 0xffffffff;
  for (let i = 4; i < 17; i++) {
    crc ^= chunk[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  data.setUint32(17, (crc ^ 0xffffffff) >>> 0);
  const parts: Uint8Array[] = [source.subarray(0, 8)];
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
  let inserted = false;
  for (let offset = 8; offset < source.length;) {
    if (offset + 12 > source.length) throw new Error('Incomplete PNG image.');
    const end = offset + view.getUint32(offset) + 12;
    if (end > source.length) throw new Error('Incomplete PNG chunk.');
    const type = String.fromCharCode(...source.subarray(offset + 4, offset + 8));
    if (type !== 'pHYs') parts.push(source.subarray(offset, end));
    if (type === 'IHDR') { parts.push(chunk); inserted = true; }
    offset = end;
  }
  if (!inserted) throw new Error('PNG header is missing.');
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

/** Fixed paper size: carry overflow rows forward instead of dropping or shrinking them. */
export function paginateFixtureRows<T extends { height: number }>(rows: T[], firstCapacity: number, nextCapacity: number): T[][] {
  const pages: T[][] = [[]];
  let used = 0;
  for (const row of rows) {
    if (row.height > nextCapacity) throw new Error('A fixture row is too tall for the page.');
    if (used + row.height > (pages.length === 1 ? firstCapacity : nextCapacity)) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(row); used += row.height;
  }
  return pages;
}
