// Reading screenshots without a dependency: decodes the PNGs Chromium writes and counts what differs between two of them.
// shortcut: visual, walk and looks.mjs still carry their own copy of decodePng; import this one when they are next changed.
import { inflateSync } from 'node:zlib';

/** 8 bits a channel, RGB or RGBA, not interlaced. */
export function decodePng(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), size = file[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * size, data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, to = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= size ? data[to + i - size] : 0, up = y > 0 ? data[to + i - stride] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = i >= size && y > 0 ? data[to + i - stride - size] : 0;
        const a = Math.abs(up - corner), b = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[to + i] = raw[from + i] + guess;
    }
  }
  return { width, height, size, data };
}

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const luminance = (data, i) => 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]];

/** Pixels that differ between two pictures of the same size: visibly at all, and by a contrast of 3:1 or more. */
export function changed(before, after) {
  const a = decodePng(before), b = decodePng(after);
  if (a.width !== b.width || a.height !== b.height) return null;
  let any = 0, strong = 0;
  for (let i = 0, j = 0; i < a.data.length; i += a.size, j += b.size) {
    if (Math.max(Math.abs(a.data[i] - b.data[j]), Math.abs(a.data[i + 1] - b.data[j + 1]), Math.abs(a.data[i + 2] - b.data[j + 2])) < 24) continue; // rendering noise
    any += 1;
    const [x, y] = [luminance(a.data, i), luminance(b.data, j)];
    if ((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= 3) strong += 1;
  }
  return { any, strong };
}
