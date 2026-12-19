/**
 * Just enough of the zip format for backups: entries are stored uncompressed (photos are already
 * compressed), one entry is in memory at a time, and no entry name is ever used as a file path.
 */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_ENTRIES = 10_000;

export type Writer = { append(bytes: Uint8Array): void };
export type Reader = { size: number; read(offset: number, length: number): Uint8Array };
export type ZipEntry = { name: string; size: number; read(): Uint8Array };

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian record from [byteWidth, value] pairs. */
function record(fields: [2 | 4, number][]): Uint8Array {
  const out = new Uint8Array(fields.reduce((n, [w]) => n + w, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [width, value] of fields) {
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += width;
  }
  return out;
}

export function zipWriter(out: Writer) {
  const central: Uint8Array[] = [];
  let offset = 0;
  const put = (b: Uint8Array) => {
    out.append(b);
    offset += b.length;
  };
  return {
    add(name: string, bytes: Uint8Array) {
      const encoded = new TextEncoder().encode(name);
      const crc = crc32(bytes);
      const start = offset;
      // Shared by both headers: version, flags, method (stored), time, date (1980-01-01), crc, sizes, name length.
      const common: [2 | 4, number][] = [
        [2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21],
        [4, crc], [4, bytes.length], [4, bytes.length], [2, encoded.length],
      ];
      put(record([[4, 0x04034b50], ...common, [2, 0]]));
      put(encoded);
      put(bytes);
      central.push(
        record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, start]]),
        encoded,
      );
    },
    finish() {
      const start = offset;
      for (const part of central) put(part);
      const count = central.length / 2;
      put(record([[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, offset - start], [4, start], [2, 0]]));
    },
  };
}

const damaged = () => new Error('This is not a Charrette backup, or the file is damaged.');

export function readZip(reader: Reader): Map<string, ZipEntry> {
  const viewAt = (offset: number, length: number) => {
    if (offset < 0 || offset + length > reader.size) throw damaged();
    const bytes = reader.read(offset, length);
    if (bytes.length !== length) throw damaged();
    return { bytes, view: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  };

  // Our files end with a 22-byte record and no comment.
  const end = viewAt(reader.size - 22, 22).view;
  if (end.getUint32(0, true) !== 0x06054b50) throw damaged();
  const count = end.getUint16(10, true);
  if (count > MAX_ENTRIES) throw damaged();
  const directory = viewAt(end.getUint32(16, true), end.getUint32(12, true));

  const entries = new Map<string, ZipEntry>();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > directory.bytes.length) throw damaged();
    const v = directory.view;
    if (v.getUint32(at, true) !== 0x02014b50) throw damaged();
    const method = v.getUint16(at + 10, true);
    const crc = v.getUint32(at + 16, true);
    const stored = v.getUint32(at + 20, true);
    const size = v.getUint32(at + 24, true);
    const nameLength = v.getUint16(at + 28, true);
    const skip = v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    const headerAt = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(directory.bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + skip;
    if (method !== 0 || stored !== size || size > MAX_FILE_BYTES || entries.has(name)) throw damaged();
    entries.set(name, {
      name,
      size,
      read() {
        const header = viewAt(headerAt, 30).view;
        if (header.getUint32(0, true) !== 0x04034b50) throw damaged();
        const dataAt = headerAt + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const { bytes } = viewAt(dataAt, size);
        if (crc32(bytes) !== crc) throw damaged();
        return bytes;
      },
    });
  }
  return entries;
}
