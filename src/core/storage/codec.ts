/**
 * Shared path/byte encoding and FNV-1a helpers for app-wide storage formats.
 * Percent encoding keeps arbitrary bytes line-safe and reversible.
 */

const SAFE_BYTES = new Set<number>([
  0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x41, 0x42,
  0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f, 0x50, 0x51, 0x52,
  0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x5f, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67,
  0x68, 0x69, 0x6a, 0x6b, 0x6c, 0x6d, 0x6e, 0x6f, 0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77,
  0x78, 0x79, 0x7a, 0x7e
]);

/** Encode arbitrary bytes using `%XX` escapes outside the filename-safe subset. */
export function encodeBytes(bytes: Uint8Array): string {
  let output = '';
  for (const byte of bytes) {
    output += SAFE_BYTES.has(byte)
      ? String.fromCharCode(byte)
      : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return output;
}

/** Encode a UTF-8 path string into line-safe percent-encoded text. */
export function encodePath(path: string): string {
  return encodeBytes(new TextEncoder().encode(path));
}

/** Parse one ASCII hex digit, returning null for invalid input. */
function hexValue(byte: number): number | null {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x41 + 10;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x61 + 10;
  return null;
}

/** Reverse percent encoding; rejects truncated or non-hex escapes. */
export function decodeBytes(value: string): Uint8Array | null {
  const encoded = new TextEncoder().encode(value);
  const decoded: number[] = [];
  let index = 0;
  while (index < encoded.length) {
    const byte = encoded[index]!;
    if (byte !== 0x25) {
      decoded.push(byte);
      index += 1;
      continue;
    }
    const high = encoded[index + 1];
    const low = encoded[index + 2];
    if (high === undefined || low === undefined) return null;
    const hi = hexValue(high);
    const lo = hexValue(low);
    if (hi === null || lo === null) return null;
    decoded.push((hi << 4) | lo);
    index += 3;
  }
  return Uint8Array.from(decoded);
}

/** Decode percent-encoded path text into a UTF-8 string. */
export function decodePath(value: string): string | null {
  const bytes = decodeBytes(value);
  if (!bytes) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** FNV-1a 64-bit offset basis value. */
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK64 = 0xffffffffffffffffn;

/** Compute one 64-bit FNV-1a digest with a 64-bit seed over bytes. */
export function fnv1a64(bytes: Uint8Array, seed: bigint): bigint {
  let hash = seed & MASK64;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK64;
  }
  return hash;
}

/** Compute the stable 32-hex snapshot key for a notebook root and relative page path. */
export function snapshotKey(notebookRoot: string, relativePath: string): string {
  const root = new TextEncoder().encode(notebookRoot);
  const relative = new TextEncoder().encode(relativePath);
  const bytes = new Uint8Array(root.length + 1 + relative.length);
  bytes.set(root, 0);
  bytes[root.length] = 0;
  bytes.set(relative, root.length + 1);
  const first = fnv1a64(bytes, FNV_OFFSET);
  const second = fnv1a64(bytes, 0x842225cbf29ce4n);
  return `${first.toString(16).padStart(16, '0')}${second.toString(16).padStart(16, '0')}`;
}

export { FNV_OFFSET };
