// App icon drawn in code (original work, MIT): a pale headland and a sun on a dark green sea.
import { deflateSync, crc32 } from "node:zlib";

const SEA = [14, 79, 71], LAND = [244, 239, 226], SUN = [240, 180, 41];

function colour(x, y) {
  if ((x - 0.64) ** 2 + (y - 0.34) ** 2 < 0.11 ** 2) return SUN;
  const ridge = 0.72 - 0.3 * Math.exp(-(((x - 0.38) / 0.2) ** 2));
  return y > ridge && y < 0.76 && x > 0.14 && x < 0.86 ? LAND : SEA;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function iconPng(size) {
  const raw = Buffer.alloc(size * (size * 3 + 1)); // each row starts with filter byte 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) raw.set(colour((x + 0.5) / size, (y + 0.5) / size), y * (size * 3 + 1) + 1 + x * 3);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
