/**
 * Shared deterministic ZIP creation and metadata helpers for Windows release
 * staging and finalization.
 */

import { createHash } from 'node:crypto';
import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

/** Repository root resolved from this script module. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/** Collected file entry used when building the deterministic ZIP. */
interface ZipSourceFile {
  full: string;
  rel: string;
}

/** Read package.json version for default output naming. */
export function readPackageVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  if (pkg && typeof pkg === 'object' && 'version' in pkg && typeof pkg.version === 'string') {
    return pkg.version;
  }
  return String(pkg && typeof pkg === 'object' && 'version' in pkg ? pkg.version : '');
}

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  CRC_TABLE[index] = value >>> 0;
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFiles(root: string, dir = root, files: ZipSourceFile[] = []): ZipSourceFile[] {
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  );
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(root, full, files);
    } else if (entry.isFile() && lstatSync(full).isFile()) {
      files.push({ full, rel: relative(root, full).split(sep).join('/') });
    }
  }
  return files;
}

/**
 * Create a deterministic ZIP archive (sorted paths, fixed DOS timestamp,
 * UTF-8 names, deflate compression) from one directory tree.
 */
export function createDeterministicZip(sourceDir: string, rootName: string, zipPath: string): void {
  const source = resolve(sourceDir);
  const files = collectFiles(source);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  const fixedDate = 0x0021; // 1980-01-01
  const flags = 0x0800; // UTF-8 filenames
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(`${rootName}/${file.rel}`, 'utf8');
    const raw = readFileSync(file.full);
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(fixedDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(fixedDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  writeFileSync(zipPath, Buffer.concat([...localParts, ...centralParts, end]));
}

/** Write a sibling `<file>.sha256` checksum using the standard two-space format. */
export function writeSha256Checksum(filePath: string): string {
  const digest = createHash('sha256').update(readFileSync(filePath)).digest('hex');
  writeFileSync(`${filePath}.sha256`, `${digest}  ${basename(filePath)}\n`);
  return digest;
}
