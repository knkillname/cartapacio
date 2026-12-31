/**
 * Host-only ZIP container codec with Zip64, store/deflate, strict entry
 * validation, raw compressed-record preservation, and CRC verification.
 */

import { deflateRaw, deflateRawSync, inflateRawSync } from 'node:zlib';

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const MAX32 = 0xffffffff;
const MAX16 = 0xffff;
const UTF8_FLAG = 0x0800;
const DEFAULT_MAX_ENTRY_BYTES = 16 * 1024 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 64 * 1024 * 1024 * 1024;

const CRC_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  CRC_TABLE[index] = value >>> 0;
}

/** Compute the standard ZIP CRC32 of a byte sequence. */
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Error raised for malformed, unsafe, or unsupported ZIP archives. */
export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipFormatError';
  }
}

/** Parsed or generated ZIP entry metadata and compressed payload. */
export interface ZipEntryRecord {
  /** Normalized entry path without a trailing slash (directories are flagged separately). */
  name: string;
  /** Whether the entry represents a directory. */
  isDirectory: boolean;
  /** Compression method: 0 store or 8 deflate. */
  method: number;
  /** CRC32 of the uncompressed data. */
  crc32: number;
  /** Compressed payload size in bytes. */
  compressedSize: number;
  /** Uncompressed payload size in bytes. */
  uncompressedSize: number;
  /** Last modification time in epoch milliseconds. */
  mtimeMs: number;
  /** ZIP version-made-by field. */
  versionMadeBy: number;
  /** ZIP external attributes. */
  externalAttrs: number;
  /** Raw central-directory comment bytes. */
  comment: Buffer;
  /** Extra field bytes preserved for unchanged entries. */
  extra: Buffer;
  /** Raw compressed bytes. */
  compressedData: Buffer;
}

function decodeName(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new ZipFormatError('ZIP entry has an invalid UTF-8 name');
  }
}

/** Validate and normalize one archive entry name, rejecting unsafe names. */
export function validateZipEntryName(rawName: string): { name: string; isDirectory: boolean } {
  if (rawName === '') throw new ZipFormatError('ZIP entry name is empty');
  if (rawName.includes('\0')) throw new ZipFormatError('ZIP entry name contains NUL');
  if (rawName.startsWith('/') || rawName.startsWith('\\')) {
    throw new ZipFormatError(`ZIP entry is absolute: ${rawName}`);
  }
  if (rawName.includes('\\'))
    throw new ZipFormatError(`ZIP entry contains a backslash: ${rawName}`);
  const isDirectory = rawName.endsWith('/');
  const name = isDirectory ? rawName.slice(0, -1) : rawName;
  if (name === '') throw new ZipFormatError('ZIP entry name is empty');
  const segments = name.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new ZipFormatError(`Unsafe ZIP entry path: ${rawName}`);
    }
  }
  return { name, isDirectory };
}

function dosDateTime(mtimeMs: number): { time: number; date: number } {
  const date = new Date(Number.isFinite(mtimeMs) ? mtimeMs : 0);
  const year = Math.max(1980, date.getUTCFullYear());
  return {
    time:
      ((date.getUTCHours() & 0x1f) << 11) |
      ((date.getUTCMinutes() & 0x3f) << 5) |
      ((date.getUTCSeconds() >> 1) & 0x1f),
    date:
      (((year - 1980) & 0x7f) << 9) |
      (((date.getUTCMonth() + 1) & 0xf) << 5) |
      (date.getUTCDate() & 0x1f)
  };
}

function fromDosDateTime(time: number, date: number): number {
  const year = ((date >> 9) & 0x7f) + 1980;
  const month = ((date >> 5) & 0xf) - 1;
  const day = date & 0x1f;
  const hours = (time >> 11) & 0x1f;
  const minutes = (time >> 5) & 0x3f;
  const seconds = (time & 0x1f) * 2;
  return Date.UTC(year, month, day, hours, minutes, seconds);
}

function parseExtra(extra: Buffer): Map<number, Buffer> {
  const fields = new Map<number, Buffer>();
  let offset = 0;
  while (offset + 4 <= extra.length) {
    const id = extra.readUInt16LE(offset);
    const size = extra.readUInt16LE(offset + 2);
    offset += 4;
    if (offset + size > extra.length) throw new ZipFormatError('Malformed ZIP extra field');
    fields.set(id, extra.subarray(offset, offset + size));
    offset += size;
  }
  if (offset !== extra.length) throw new ZipFormatError('Malformed ZIP extra field');
  return fields;
}

function timestampFromExtra(extra: Buffer): number | null {
  const fields = parseExtra(extra);
  const extended = fields.get(0x5455);
  if (extended && extended.length >= 5 && (extended[0]! & 1) === 1) {
    return extended.readUInt32LE(1) * 1000;
  }
  return null;
}

function unixMode(versionMadeBy: number, externalAttrs: number): number {
  if (versionMadeBy >> 8 !== 3) return 0;
  return (externalAttrs >>> 16) & 0o170000;
}

function isSymlink(versionMadeBy: number, attrs: number): boolean {
  return unixMode(versionMadeBy, attrs) === 0o120000;
}

function isSpecial(versionMadeBy: number, attrs: number): boolean {
  const mode = unixMode(versionMadeBy, attrs);
  return mode !== 0 && mode !== 0o100000 && mode !== 0o040000;
}

function findEocd(data: Buffer): number {
  const min = Math.max(0, data.length - (MAX16 + 22));
  for (let index = data.length - 22; index >= min; index -= 1) {
    if (data.readUInt32LE(index) === EOCD_SIG) return index;
  }
  throw new ZipFormatError('Not a ZIP archive (missing end record)');
}

/** Parse a ZIP archive from bytes, rejecting encrypted, unsupported, or unsafe entries. */
export function readZipArchive(
  data: Buffer,
  opts: { maxEntryBytes?: number; maxTotalBytes?: number } = {}
): ZipEntryRecord[] {
  if (data.length < 22) throw new ZipFormatError('Not a ZIP archive');
  const maxEntryBytes = opts.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES;
  const maxTotalBytes = opts.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const eocd = findEocd(data);
  let totalEntries = data.readUInt16LE(eocd + 10);
  let centralSize = data.readUInt32LE(eocd + 12);
  let centralOffset = data.readUInt32LE(eocd + 16);
  const disk = data.readUInt16LE(eocd + 4);
  const cdDisk = data.readUInt16LE(eocd + 6);
  if (disk !== 0 || cdDisk !== 0)
    throw new ZipFormatError('Multi-disk ZIP archives are unsupported');
  if (totalEntries === MAX16 || centralSize === MAX32 || centralOffset === MAX32) {
    const locator = eocd - 20;
    if (locator < 0 || data.readUInt32LE(locator) !== ZIP64_LOCATOR_SIG) {
      throw new ZipFormatError('Missing Zip64 locator');
    }
    const zip64Offset = Number(data.readBigUInt64LE(locator + 8));
    if (
      !Number.isSafeInteger(zip64Offset) ||
      zip64Offset + 56 > data.length ||
      data.readUInt32LE(zip64Offset) !== ZIP64_EOCD_SIG
    ) {
      throw new ZipFormatError('Invalid Zip64 end record');
    }
    const total64 = data.readBigUInt64LE(zip64Offset + 32);
    const size64 = data.readBigUInt64LE(zip64Offset + 40);
    const offset64 = data.readBigUInt64LE(zip64Offset + 48);
    if (
      total64 > BigInt(Number.MAX_SAFE_INTEGER) ||
      size64 > BigInt(Number.MAX_SAFE_INTEGER) ||
      offset64 > BigInt(Number.MAX_SAFE_INTEGER)
    ) {
      throw new ZipFormatError('Zip64 values exceed host limits');
    }
    totalEntries = Number(total64);
    centralSize = Number(size64);
    centralOffset = Number(offset64);
  }
  if (centralOffset + centralSize > data.length)
    throw new ZipFormatError('ZIP central directory is truncated');
  const entries: ZipEntryRecord[] = [];
  const seen = new Set<string>();
  let totalUncompressed = 0;
  let offset = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (offset + 46 > data.length || data.readUInt32LE(offset) !== CENTRAL_SIG) {
      throw new ZipFormatError('Malformed ZIP central directory');
    }
    const versionMadeBy = data.readUInt16LE(offset + 4);
    const flags = data.readUInt16LE(offset + 8);
    const method = data.readUInt16LE(offset + 10);
    const time = data.readUInt16LE(offset + 12);
    const date = data.readUInt16LE(offset + 14);
    const crc = data.readUInt32LE(offset + 16);
    let compressedSize = data.readUInt32LE(offset + 20);
    let uncompressedSize = data.readUInt32LE(offset + 24);
    const nameLength = data.readUInt16LE(offset + 28);
    const extraLength = data.readUInt16LE(offset + 30);
    const commentLength = data.readUInt16LE(offset + 32);
    const diskStart = data.readUInt16LE(offset + 34);
    const externalAttrs = data.readUInt32LE(offset + 38);
    let localOffset = data.readUInt32LE(offset + 42);
    const recordEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > data.length) throw new ZipFormatError('Truncated ZIP central directory entry');
    const nameBytes = data.subarray(offset + 46, offset + 46 + nameLength);
    const extra = Buffer.from(
      data.subarray(offset + 46 + nameLength, offset + 46 + nameLength + extraLength)
    );
    const comment = Buffer.from(data.subarray(offset + 46 + nameLength + extraLength, recordEnd));
    const rawName = decodeName(nameBytes);
    const { name, isDirectory } = validateZipEntryName(rawName);
    const lower = name.toLowerCase();
    if (seen.has(lower)) throw new ZipFormatError(`Duplicate or case-colliding ZIP entry: ${name}`);
    seen.add(lower);
    const fields = parseExtra(extra);
    const zip64 = fields.get(0x0001);
    if (zip64) {
      let z = 0;
      const read64 = (): bigint => {
        if (z + 8 > zip64.length) throw new ZipFormatError('Malformed Zip64 extra field');
        const value = zip64.readBigUInt64LE(z);
        z += 8;
        return value;
      };
      if (uncompressedSize === MAX32) uncompressedSize = Number(read64());
      if (compressedSize === MAX32) compressedSize = Number(read64());
      if (localOffset === MAX32) localOffset = Number(read64());
    }
    if (flags & 0x1 || flags & 0x40 || fields.has(0x9901)) {
      throw new ZipFormatError(`Encrypted ZIP entries are unsupported: ${name}`);
    }
    if (method !== 0 && method !== 8)
      throw new ZipFormatError(`Unsupported ZIP compression method ${method}: ${name}`);
    if (diskStart !== 0 && diskStart !== MAX16)
      throw new ZipFormatError('Multi-disk entry unsupported');
    if (isSymlink(versionMadeBy, externalAttrs) || isSpecial(versionMadeBy, externalAttrs)) {
      throw new ZipFormatError(`Unsupported special ZIP entry: ${name}`);
    }
    if (
      uncompressedSize > 64 * 1024 * 1024 &&
      compressedSize > 0 &&
      uncompressedSize / compressedSize > 1000
    ) {
      throw new ZipFormatError(`Suspicious compressed ZIP entry: ${name}`);
    }
    if (
      !Number.isSafeInteger(uncompressedSize) ||
      !Number.isSafeInteger(compressedSize) ||
      !Number.isSafeInteger(localOffset)
    ) {
      throw new ZipFormatError('ZIP sizes exceed host limits');
    }
    if (uncompressedSize > maxEntryBytes) {
      throw new ZipFormatError(`ZIP entry exceeds per-entry size limit: ${name}`);
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxTotalBytes) {
      throw new ZipFormatError('ZIP archive exceeds total uncompressed size limit');
    }
    if (localOffset + 30 > data.length || data.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw new ZipFormatError(`Invalid local header for ${name}`);
    }
    const localFlags = data.readUInt16LE(localOffset + 6);
    const localMethod = data.readUInt16LE(localOffset + 8);
    const localNameLength = data.readUInt16LE(localOffset + 26);
    const localExtraLength = data.readUInt16LE(localOffset + 28);
    if ((localFlags & 0x1) !== 0 || (localFlags & 0x40) !== 0) {
      throw new ZipFormatError(`Encrypted ZIP entries are unsupported: ${name}`);
    }
    if (localMethod !== method) throw new ZipFormatError(`ZIP method mismatch for ${name}`);
    const localName = data.subarray(localOffset + 30, localOffset + 30 + localNameLength);
    if (decodeName(localName) !== rawName)
      throw new ZipFormatError(`ZIP local name mismatch for ${name}`);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > data.length)
      throw new ZipFormatError(`Truncated ZIP entry data: ${name}`);
    const compressedData = Buffer.from(data.subarray(dataStart, dataStart + compressedSize));
    if (isDirectory && uncompressedSize !== 0)
      throw new ZipFormatError(`Directory entry has data: ${name}`);
    entries.push({
      name,
      isDirectory,
      method,
      crc32: crc,
      compressedSize,
      uncompressedSize,
      mtimeMs: timestampFromExtra(extra) ?? fromDosDateTime(time, date),
      versionMadeBy,
      externalAttrs,
      comment,
      extra,
      compressedData
    });
    offset = recordEnd;
  }
  if (offset > centralOffset + centralSize)
    throw new ZipFormatError('ZIP central directory overflow');
  return entries;
}

/** Extract and verify one parsed ZIP entry, optionally enforcing maxBytes. */
export function extractZipEntry(record: ZipEntryRecord, opts: { maxBytes?: number } = {}): Buffer {
  if (record.isDirectory) return Buffer.alloc(0);
  if (opts.maxBytes !== undefined && record.uncompressedSize > opts.maxBytes) {
    throw new ZipFormatError(`ZIP entry exceeds size limit: ${record.name}`);
  }
  let out: Buffer;
  if (record.method === 0) {
    out = Buffer.from(record.compressedData);
  } else {
    const limit =
      opts.maxBytes !== undefined
        ? Math.min(opts.maxBytes, record.uncompressedSize)
        : record.uncompressedSize;
    try {
      out = inflateRawSync(record.compressedData, { maxOutputLength: Math.max(limit, 1) });
    } catch {
      throw new ZipFormatError(`ZIP decompression failed or exceeded limits: ${record.name}`);
    }
  }
  if (out.length !== record.uncompressedSize)
    throw new ZipFormatError(`ZIP size mismatch: ${record.name}`);
  if (crc32(out) !== record.crc32) throw new ZipFormatError(`ZIP CRC mismatch: ${record.name}`);
  return out;
}

interface ZipEncodeOptions {
  mtimeMs?: number;
  externalAttrs?: number;
  isDirectory?: boolean;
  method?: number;
}

const ASYNC_COMPRESS_THRESHOLD = 256 * 1024;

function buildZipEntryRecord(
  name: string,
  bytes: Buffer,
  compressedData: Buffer,
  options: ZipEncodeOptions,
  isDirectory: boolean,
  method: number
): ZipEntryRecord {
  return {
    name,
    isDirectory,
    method,
    crc32: crc32(bytes),
    compressedSize: compressedData.length,
    uncompressedSize: bytes.length,
    mtimeMs: options.mtimeMs ?? Date.now(),
    versionMadeBy: (3 << 8) | 20,
    externalAttrs:
      options.externalAttrs ??
      (isDirectory ? ((0o040755 << 16) | 0x10) >>> 0 : ((0o100644 << 16) | 0) >>> 0),
    comment: Buffer.alloc(0),
    extra: Buffer.alloc(0),
    compressedData
  };
}

function deflateRawAsync(bytes: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    deflateRaw(bytes, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

/** Prepare a new or changed entry by deflating its data and computing metadata. */
export function encodeZipEntry(
  name: string,
  data: Uint8Array,
  options: ZipEncodeOptions = {}
): ZipEntryRecord {
  const isDirectory = options.isDirectory === true;
  const method = isDirectory ? 0 : (options.method ?? 8);
  const bytes = Buffer.from(data);
  const compressedData = method === 8 ? deflateRawSync(bytes) : bytes;
  return buildZipEntryRecord(name, bytes, compressedData, options, isDirectory, method);
}

/** Async entry encoding that deflates large payloads on the libuv thread pool. */
export async function encodeZipEntryAsync(
  name: string,
  data: Uint8Array,
  options: ZipEncodeOptions = {}
): Promise<ZipEntryRecord> {
  const isDirectory = options.isDirectory === true;
  const method = isDirectory ? 0 : (options.method ?? 8);
  const bytes = Buffer.from(data);
  if (isDirectory || method !== 8 || bytes.length <= ASYNC_COMPRESS_THRESHOLD) {
    return encodeZipEntry(name, data, options);
  }
  const compressedData = await deflateRawAsync(bytes);
  return buildZipEntryRecord(name, bytes, compressedData, options, isDirectory, method);
}

function stripExtraField(extra: Buffer, fieldId: number): Buffer {
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset + 4 <= extra.length) {
    const id = extra.readUInt16LE(offset);
    const size = extra.readUInt16LE(offset + 2);
    const end = offset + 4 + size;
    if (end > extra.length) throw new ZipFormatError('Malformed ZIP extra field');
    if (id !== fieldId) parts.push(extra.subarray(offset, end));
    offset = end;
  }
  if (offset !== extra.length) throw new ZipFormatError('Malformed ZIP extra field');
  return Buffer.concat(parts);
}

function zip64Extra(values: number[]): Buffer {
  const extra = Buffer.alloc(4 + values.length * 8);
  extra.writeUInt16LE(0x0001, 0);
  extra.writeUInt16LE(values.length * 8, 2);
  values.forEach((value, index) => extra.writeBigUInt64LE(BigInt(value), 4 + index * 8));
  return extra;
}

/** Build ordered ZIP archive chunks (local headers/data, central directory, end records). */
export function zipArchiveChunks(
  entries: readonly ZipEntryRecord[],
  options: { forceZip64?: boolean } = {}
): Buffer[] {
  const chunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;
  let centralLength = 0;
  const seen = new Set<string>();
  for (const record of entries) {
    const { name, isDirectory } = validateZipEntryName(
      record.isDirectory ? `${record.name}/` : record.name
    );
    const lower = name.toLowerCase();
    if (seen.has(lower)) throw new ZipFormatError(`Duplicate or case-colliding ZIP entry: ${name}`);
    seen.add(lower);
    const encodedName = Buffer.from(isDirectory ? `${name}/` : name, 'utf8');
    const force64 = options.forceZip64 === true;
    const size64 = force64 || record.uncompressedSize >= MAX32 || record.compressedSize >= MAX32;
    const offset64 = force64 || offset >= MAX32;
    const versionNeeded = size64 || offset64 ? 45 : 20;
    const baseExtra = stripExtraField(record.extra, 0x0001);
    const localExtra = size64
      ? Buffer.concat([baseExtra, zip64Extra([record.uncompressedSize, record.compressedSize])])
      : baseExtra;
    const timeDate = dosDateTime(record.mtimeMs);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(versionNeeded, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(record.method, 8);
    local.writeUInt16LE(timeDate.time, 10);
    local.writeUInt16LE(timeDate.date, 12);
    local.writeUInt32LE(record.crc32 >>> 0, 14);
    local.writeUInt32LE(size64 ? MAX32 : record.compressedSize, 18);
    local.writeUInt32LE(size64 ? MAX32 : record.uncompressedSize, 22);
    local.writeUInt16LE(encodedName.length, 26);
    local.writeUInt16LE(localExtra.length, 28);
    chunks.push(local, encodedName);
    if (localExtra.length > 0) chunks.push(localExtra);
    if (record.compressedData.length > 0) chunks.push(record.compressedData);
    offset += 30 + encodedName.length + localExtra.length + record.compressedData.length;

    const centralValues: number[] = [];
    if (size64) centralValues.push(record.uncompressedSize, record.compressedSize);
    if (offset64)
      centralValues.push(
        offset - (30 + encodedName.length + localExtra.length + record.compressedData.length)
      );
    const centralExtra =
      centralValues.length > 0 ? Buffer.concat([baseExtra, zip64Extra(centralValues)]) : baseExtra;
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(record.versionMadeBy || (3 << 8) | 20, 4);
    central.writeUInt16LE(versionNeeded, 6);
    central.writeUInt16LE(UTF8_FLAG, 8);
    central.writeUInt16LE(record.method, 10);
    central.writeUInt16LE(timeDate.time, 12);
    central.writeUInt16LE(timeDate.date, 14);
    central.writeUInt32LE(record.crc32 >>> 0, 16);
    central.writeUInt32LE(size64 ? MAX32 : record.compressedSize, 20);
    central.writeUInt32LE(size64 ? MAX32 : record.uncompressedSize, 24);
    central.writeUInt16LE(encodedName.length, 28);
    central.writeUInt16LE(centralExtra.length, 30);
    central.writeUInt16LE(record.comment.length, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(record.externalAttrs >>> 0, 38);
    central.writeUInt32LE(
      offset64
        ? MAX32
        : offset - (30 + encodedName.length + localExtra.length + record.compressedData.length),
      42
    );
    centralChunks.push(central, encodedName);
    if (centralExtra.length > 0) centralChunks.push(centralExtra);
    if (record.comment.length > 0) centralChunks.push(record.comment);
    centralLength += 46 + encodedName.length + centralExtra.length + record.comment.length;
  }
  const centralOffset = offset;
  for (const chunk of centralChunks) chunks.push(chunk);
  const count = entries.length;
  const needZip64Eocd =
    options.forceZip64 === true ||
    count >= MAX16 ||
    centralOffset >= MAX32 ||
    centralLength >= MAX32;
  if (!needZip64Eocd) {
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(EOCD_SIG, 0);
    eocd.writeUInt16LE(count, 8);
    eocd.writeUInt16LE(count, 10);
    eocd.writeUInt32LE(centralLength, 12);
    eocd.writeUInt32LE(centralOffset, 16);
    chunks.push(eocd);
    return chunks;
  }
  const zip64Eocd = Buffer.alloc(56);
  zip64Eocd.writeUInt32LE(ZIP64_EOCD_SIG, 0);
  zip64Eocd.writeBigUInt64LE(44n, 4);
  zip64Eocd.writeUInt16LE((3 << 8) | 45, 12);
  zip64Eocd.writeUInt16LE(45, 14);
  zip64Eocd.writeBigUInt64LE(BigInt(count), 24);
  zip64Eocd.writeBigUInt64LE(BigInt(count), 32);
  zip64Eocd.writeBigUInt64LE(BigInt(centralLength), 40);
  zip64Eocd.writeBigUInt64LE(BigInt(centralOffset), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(ZIP64_LOCATOR_SIG, 0);
  locator.writeBigUInt64LE(BigInt(centralOffset + centralLength), 8);
  locator.writeUInt32LE(1, 16);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(MAX16, 8);
  eocd.writeUInt16LE(MAX16, 10);
  eocd.writeUInt32LE(MAX32, 12);
  eocd.writeUInt32LE(MAX32, 16);
  chunks.push(zip64Eocd, locator, eocd);
  return chunks;
}

/** Write matching local and central records and return the complete ZIP bytes. */
export function writeZipArchive(
  entries: readonly ZipEntryRecord[],
  options: { forceZip64?: boolean } = {}
): Buffer {
  return Buffer.concat(zipArchiveChunks(entries, options));
}
