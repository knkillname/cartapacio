import { mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { asRelPath } from '../../src/core/model/index.js';
import {
  ZipFormatError,
  crc32,
  encodeZipEntry,
  extractZipEntry,
  readZipArchive,
  writeZipArchive
} from '../../src/electron/main/adapters/zip-codec.js';
import { ZipStorageAdapter } from '../../src/electron/main/adapters/zip-storage.js';
import { AsyncZipArchiveExecutor } from '../../src/electron/main/adapters/zip-archive-executor.js';
import { runStorageContract } from '../contract/storage-contract.js';

const temps: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cartapacio-zip-'));
  temps.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('ZIP codec', () => {
  it('reads a fixture produced by an independent standard ZIP tool', () => {
    const fixture = join(process.cwd(), 'tests', 'fixtures', 'archive', 'standard-tool.zip');
    const parsed = readZipArchive(readFileSync(fixture));
    expect(parsed.map((entry) => entry.name)).toEqual(['Home.md', 'Café/図.txt', 'Empty']);
    expect(extractZipEntry(parsed[0]!).toString()).toBe('# Standard\n');
    expect(extractZipEntry(parsed[1]!).toString()).toBe('unicode');
    expect(parsed[2]?.isDirectory).toBe(true);
  });

  it('round-trips store/deflate entries, UTF-8 names, CRC, and metadata', () => {
    const entries = [
      encodeZipEntry('Home.md', Buffer.from('# Home\n'), { mtimeMs: 1700000000000 }),
      encodeZipEntry('Café/図.txt', Buffer.from('unicode path'), { method: 0 }),
      encodeZipEntry('Empty', Buffer.alloc(0), { isDirectory: true })
    ];
    const bytes = writeZipArchive(entries);
    const parsed = readZipArchive(bytes);
    expect(parsed.map((entry) => [entry.name, entry.isDirectory, entry.method])).toEqual([
      ['Home.md', false, 8],
      ['Café/図.txt', false, 0],
      ['Empty', true, 0]
    ]);
    expect(extractZipEntry(parsed[0]!).toString()).toBe('# Home\n');
    expect(extractZipEntry(parsed[1]!).toString()).toBe('unicode path');
    expect(crc32(Buffer.from('hello'))).toBe(0x3610a686);

    const extended = Buffer.alloc(9);
    extended.writeUInt16LE(0x5455, 0);
    extended.writeUInt16LE(5, 2);
    extended[4] = 1;
    extended.writeUInt32LE(1704164645, 5);
    const stamped = {
      ...encodeZipEntry('Stamp.md', Buffer.from('stamp')),
      mtimeMs: 1704164645000,
      extra: extended
    };
    const stampParsed = readZipArchive(writeZipArchive([stamped]));
    expect(stampParsed[0]?.mtimeMs).toBe(1704164645000);
    expect(stampParsed[0]?.extra.equals(extended)).toBe(true);
  });

  it('supports Zip64 extended records and standard archives above 65,535 entries', () => {
    const forced = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Zip64\n'))], {
      forceZip64: true
    });
    const parsed = readZipArchive(forced);
    expect(parsed[0]?.name).toBe('Home.md');
    expect(extractZipEntry(parsed[0]!).toString()).toBe('# Zip64\n');
    const many = Array.from({ length: 65536 }, (_, index) =>
      encodeZipEntry(`dir-${index}`, Buffer.alloc(0), { isDirectory: true })
    );
    const bytes = writeZipArchive(many);
    expect(bytes.length).toBeGreaterThan(0);
    const entries = readZipArchive(bytes);
    expect(entries).toHaveLength(65536);
    expect(entries[65535]?.name).toBe('dir-65535');
  });

  it('reads data-descriptor entries and synthetic Zip64 offset fields', () => {
    const name = Buffer.from('Home.md');
    const data = Buffer.from('# DD\n');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0008, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(name.length, 26);
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    descriptor.writeUInt32LE(data.length, 8);
    descriptor.writeUInt32LE(data.length, 12);
    const localPart = Buffer.concat([local, name, data, descriptor]);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE((3 << 8) | 20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0008, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    const centralRecord = Buffer.concat([central, name]);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(centralRecord.length, 12);
    eocd.writeUInt32LE(localPart.length, 16);
    const ddArchive = Buffer.concat([localPart, centralRecord, eocd]);
    const parsed = readZipArchive(ddArchive);
    expect(parsed[0]?.name).toBe('Home.md');
    expect(extractZipEntry(parsed[0]!).toString()).toBe('# DD\n');
    expect(() => readZipArchive(ddArchive, { maxEntryBytes: 1 })).toThrow(/size limit/iu);

    const original = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Zip64\n'))]);
    const cdOffset = original.readUInt32LE(original.length - 6);
    const centralSize = original.readUInt32LE(original.length - 10);
    const localLength = cdOffset;
    const origCentral = original.subarray(cdOffset, cdOffset + centralSize);
    const zip64Central = Buffer.alloc(origCentral.length + 12);
    origCentral.copy(zip64Central);
    zip64Central.writeUInt32LE(0xffffffff, 42);
    zip64Central.writeUInt16LE(12, 30);
    const nameLength = origCentral.readUInt16LE(28);
    const nameEnd = 46 + nameLength;
    const nameBytes = origCentral.subarray(46, nameEnd);
    nameBytes.copy(zip64Central, 46);
    zip64Central.writeUInt16LE(0x0001, nameEnd);
    zip64Central.writeUInt16LE(8, nameEnd + 2);
    zip64Central.writeBigUInt64LE(BigInt(localLength > 0 ? localLength : 0), nameEnd + 4);
    // The original local offset is the start of the central directory.
    zip64Central.writeBigUInt64LE(0n, nameEnd + 4);
    const syntheticEocd = Buffer.alloc(22);
    syntheticEocd.writeUInt32LE(0x06054b50, 0);
    syntheticEocd.writeUInt16LE(1, 8);
    syntheticEocd.writeUInt16LE(1, 10);
    syntheticEocd.writeUInt32LE(zip64Central.length, 12);
    syntheticEocd.writeUInt32LE(localLength, 16);
    const forced = Buffer.concat([original.subarray(0, localLength), zip64Central, syntheticEocd]);
    const synthetic = readZipArchive(forced);
    expect(extractZipEntry(synthetic[0]!).toString()).toBe('# Zip64\n');
  });

  it('rejects unsafe names, duplicates, case collisions, symlinks, encryption, and bad checksums', () => {
    const badNames = ['../escape.txt', '/abs.txt', 'a\\b.txt', 'a\0b.txt', 'a//b.txt', './x.txt'];
    for (const name of badNames) {
      expect(
        () => writeZipArchive([{ ...encodeZipEntry('x', Buffer.from('x')), name }]),
        name
      ).toThrow(ZipFormatError);
    }
    expect(() =>
      writeZipArchive([
        encodeZipEntry('Home.md', Buffer.from('a')),
        encodeZipEntry('home.md', Buffer.from('b'))
      ])
    ).toThrow(/Duplicate|case/iu);
    const symlink = {
      ...encodeZipEntry('link', Buffer.from('target')),
      versionMadeBy: (3 << 8) | 20,
      externalAttrs: (0o120777 << 16) >>> 0
    };
    // Writer accepts metadata; reader rejects symlink mode.
    expect(() => readZipArchive(writeZipArchive([symlink]))).toThrow(/special/iu);
    const special = {
      ...encodeZipEntry('pipe', Buffer.from('target')),
      versionMadeBy: (3 << 8) | 20,
      externalAttrs: (0o010644 << 16) >>> 0
    };
    expect(() => readZipArchive(writeZipArchive([special]))).toThrow(/special/iu);
    const invalidUtf8 = writeZipArchive([encodeZipEntry('ab', Buffer.from('x'))]);
    const central = invalidUtf8.readUInt32LE(invalidUtf8.length - 6);
    invalidUtf8[central + 46] = 0xff;
    expect(() => readZipArchive(invalidUtf8)).toThrow(/UTF-8/iu);
    const encrypted = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('a'))]);
    const centralOffset = encrypted.readUInt32LE(encrypted.length - 6);
    encrypted.writeUInt16LE(0x0001, centralOffset + 8);
    expect(() => readZipArchive(encrypted)).toThrow(/Encrypted/iu);
    const crcBad = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('data'))]);
    const parsed = readZipArchive(crcBad);
    const badRecord = { ...parsed[0]!, crc32: parsed[0]!.crc32 ^ 1 };
    expect(() => extractZipEntry(badRecord)).toThrow(/CRC/iu);

    const bomb = writeZipArchive([encodeZipEntry('bomb.bin', Buffer.from('small'))]);
    const bombCentral = bomb.readUInt32LE(bomb.length - 6);
    bomb.writeUInt32LE(100 * 1024 * 1024, bombCentral + 24);
    bomb.writeUInt32LE(4, bombCentral + 20);
    expect(() => readZipArchive(bomb)).toThrow(/Suspicious|size limit|total/iu);

    const lyingSize = writeZipArchive([encodeZipEntry('lie.txt', Buffer.from('x'.repeat(1024)))]);
    const lyingCentral = lyingSize.readUInt32LE(lyingSize.length - 6);
    lyingSize.writeUInt32LE(16, lyingCentral + 24);
    const lyingParsed = readZipArchive(lyingSize);
    expect(() => extractZipEntry(lyingParsed[0]!, { maxBytes: 16 })).toThrow(/limit|failed/iu);

    const unsupported = writeZipArchive([encodeZipEntry('Home.md', Buffer.from('data'))]);
    const unsupportedCentralOffset = unsupported.readUInt32LE(unsupported.length - 6);
    unsupported.writeUInt16LE(99, unsupportedCentralOffset + 10);
    expect(() => readZipArchive(unsupported)).toThrow(/Unsupported ZIP compression/iu);
    expect(() => readZipArchive(crcBad, { maxTotalBytes: 2 })).toThrow(/total uncompressed/iu);
  });
});

describe('ZipStorageAdapter live editing', () => {
  function createArchive(): { file: string; adapter: ZipStorageAdapter } {
    const dir = tempDir();
    const file = join(dir, 'Notebook.zip');
    writeFileSync(
      file,
      writeZipArchive([
        encodeZipEntry('Home.md', Buffer.from('# Home\n')),
        encodeZipEntry('image.bin', Buffer.from('binary-data'))
      ])
    );
    return { file, adapter: ZipStorageAdapter.open(file, { lock: true }) };
  }

  it('reads, stages, and commits raw-copied unchanged entries atomically with one transaction', async () => {
    const { file, adapter } = createArchive();
    const internal = adapter as unknown as {
      entries: Map<string, { compressedData: Buffer }>;
    };
    expect(adapter.capabilities).toEqual({
      atomicRename: true,
      fsyncFile: true,
      fsyncDir: process.platform !== 'win32',
      preserveMode: true,
      symlinks: false,
      exclusiveCreate: true,
      moveDirectory: true,
      contentHash: 'sha256'
    });
    const imageBefore = internal.entries.get('image.bin')!.compressedData;
    const commits = (adapter as unknown as { commitCount: number }).commitCount;
    await adapter.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('# Changed\n'), {
      expected: await adapter.baseline(asRelPath('Home.md'))
    });
    expect((adapter as unknown as { commitCount: number }).commitCount).toBe(commits + 1);
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    expect(await reopened.readText(asRelPath('Home.md'))).toBe('# Changed\n');
    expect(
      (reopened as unknown as { entries: Map<string, { compressedData: Buffer }> }).entries
        .get('image.bin')
        ?.compressedData.equals(imageBefore)
    ).toBe(true);
    const beforeBatch = (reopened as unknown as { commitCount: number }).commitCount;
    await reopened.runTransaction(async () => {
      await reopened.writeAtomic(asRelPath('A.md'), new TextEncoder().encode('A'));
      await reopened.writeAtomic(asRelPath('B.md'), new TextEncoder().encode('B'));
    });
    expect((reopened as unknown as { commitCount: number }).commitCount).toBe(beforeBatch + 1);
    await reopened.close();
    const final = ZipStorageAdapter.open(file, { lock: true });
    expect(await final.listDir(null)).toEqual(
      expect.arrayContaining([
        { name: 'A.md', kind: 'file' },
        { name: 'B.md', kind: 'file' }
      ])
    );
    await expect(
      final.runTransaction(async () => {
        await final.writeAtomic(asRelPath('C.md'), new TextEncoder().encode('C'));
        throw new Error('abort');
      })
    ).rejects.toThrow('abort');
    await expect(final.readText(asRelPath('C.md'))).rejects.toThrow();
    expect(readdirSync(dirname(file)).filter((name) => name.includes('.tmp-'))).toEqual([]);
    await final.close();
  });

  it('detects sidecar locks, stale locks, and external fingerprint changes', async () => {
    const { file, adapter } = createArchive();
    await expect(
      Promise.resolve().then(() => ZipStorageAdapter.open(file, { lock: true }))
    ).rejects.toThrow(/locked/iu);
    await adapter.close();
    writeFileSync(join(tempDir(), 'unused'), 'x');
    const lockPath = join(
      (await import('node:path')).dirname(file),
      `.${(await import('node:path')).basename(file)}.cartapacio-lock`
    );
    writeFileSync(lockPath, JSON.stringify({ token: 'dead', pid: 999999, startedAt: 0 }));
    const recovered = ZipStorageAdapter.open(file, { lock: true });
    expect(recovered).toBeTruthy();
    const original = readFileSync(file);
    writeFileSync(
      file,
      writeZipArchive([
        encodeZipEntry('Home.md', Buffer.from('# External\n')),
        encodeZipEntry('image.bin', Buffer.from('binary-data'))
      ])
    );
    await expect(
      recovered.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('local'))
    ).rejects.toThrow(/ECONFLICT/iu);
    expect(readFileSync(file).length).toBeGreaterThan(0);
    expect(original.length).toBeGreaterThan(0);
    await recovered.close();
  });

  it('rewrites a large-asset archive by raw-copying unchanged payloads within a bounded time', async () => {
    const dir = tempDir();
    const file = join(dir, 'Large.zip');
    const asset = Buffer.alloc(2 * 1024 * 1024);
    for (let index = 0; index < asset.length; index += 1) asset[index] = (index * 31) % 251;
    writeFileSync(
      file,
      writeZipArchive([
        encodeZipEntry('Home.md', Buffer.from('# Home\n')),
        encodeZipEntry('large.bin', asset, { method: 0 })
      ])
    );
    const adapter = ZipStorageAdapter.open(file, { lock: true });
    const internal = adapter as unknown as {
      entries: Map<string, { compressedData: Buffer }>;
    };
    const before = internal.entries.get('large.bin')!.compressedData;
    const started = Date.now();
    await adapter.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('# Changed\n'), {
      expected: await adapter.baseline(asRelPath('Home.md'))
    });
    expect(Date.now() - started).toBeLessThan(5000);
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    expect(await reopened.readBytes(asRelPath('large.bin'))).toEqual(new Uint8Array(asset));
    expect(
      (reopened as unknown as { entries: Map<string, { compressedData: Buffer }> }).entries
        .get('large.bin')
        ?.compressedData.equals(before)
    ).toBe(true);
    await reopened.close();
  });

  it('reuses raw compressed bytes when renaming an unchanged large entry', async () => {
    const dir = tempDir();
    const file = join(dir, 'Rename.zip');
    const payload = Buffer.from(`${'texto comprimible '.repeat(40_000)}`);
    writeFileSync(
      file,
      writeZipArchive([
        encodeZipEntry('Home.md', Buffer.from('# Home\n')),
        encodeZipEntry('large.bin', payload)
      ])
    );
    const adapter = ZipStorageAdapter.open(file, { lock: true });
    const internal = adapter as unknown as {
      entries: Map<string, { compressedData: Buffer; method: number }>;
    };
    const before = internal.entries.get('large.bin')!.compressedData;
    const method = internal.entries.get('large.bin')!.method;
    await adapter.rename(asRelPath('large.bin'), asRelPath('large-renamed.bin'));
    const after = internal.entries.get('large-renamed.bin');
    expect(after?.compressedData.equals(before)).toBe(true);
    expect(after?.method).toBe(method);
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    expect(await reopened.readBytes(asRelPath('large-renamed.bin'))).toEqual(
      new Uint8Array(payload)
    );
    await reopened.close();
  });

  it('cleans temporary archives and keeps staged/original state on executor failure', async () => {
    const { file, adapter: original } = createArchive();
    await original.close();
    const originalBytes = readFileSync(file);
    class FailingExecutor extends AsyncZipArchiveExecutor {
      override async writeTempArchive(
        path: string,
        chunks: readonly Buffer[],
        mode: number
      ): Promise<void> {
        await super.writeTempArchive(path, chunks, mode);
        throw new Error('simulated archive fsync failure');
      }
    }
    const adapter = ZipStorageAdapter.open(file, {
      lock: true,
      executor: new FailingExecutor()
    });
    await expect(
      adapter.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('# Changed\n'), {
        expected: await adapter.baseline(asRelPath('Home.md'))
      })
    ).rejects.toThrow(/simulated archive fsync failure/);
    expect(readFileSync(file).equals(originalBytes)).toBe(true);
    expect(readdirSync(dirname(file)).filter((name) => name.includes('.tmp-'))).toEqual([]);
    expect(await adapter.readText(asRelPath('Home.md'))).toBe('# Home\n');
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    expect(await reopened.readText(asRelPath('Home.md'))).toBe('# Home\n');
    await reopened.close();
  });

  it('preserves unknown entry metadata, method, and compressed bytes across commits', async () => {
    const dir = tempDir();
    const file = join(dir, 'Unknown.zip');
    const extra = Buffer.from([0xbe, 0xef, 0x02, 0x00, 0x11, 0x22]);
    const unknown = {
      ...encodeZipEntry('extra.bin', Buffer.from('unknown-payload'), { method: 0 }),
      extra,
      comment: Buffer.from('metadata-comment')
    };
    writeFileSync(
      file,
      writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Home\n')), unknown])
    );
    const adapter = ZipStorageAdapter.open(file, { lock: true });
    const internal = adapter as unknown as {
      entries: Map<
        string,
        { compressedData: Buffer; method: number; extra: Buffer; comment: Buffer }
      >;
    };
    const before = internal.entries.get('extra.bin')!;
    await adapter.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('# Changed\n'), {
      expected: await adapter.baseline(asRelPath('Home.md'))
    });
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    const after = (
      reopened as unknown as {
        entries: Map<
          string,
          { compressedData: Buffer; method: number; extra: Buffer; comment: Buffer }
        >;
      }
    ).entries.get('extra.bin')!;
    expect(after.method).toBe(before.method);
    expect(after.compressedData.equals(before.compressedData)).toBe(true);
    expect(after.extra.equals(before.extra)).toBe(true);
    expect(after.comment.equals(before.comment)).toBe(true);
    await reopened.close();
  });

  it('recovers expired live leases and cleans temporary files when the writer lock is lost', async () => {
    const dir = tempDir();
    const file = join(dir, 'Lease.zip');
    writeFileSync(file, writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Home\n'))]));
    const lockPath = join(dir, '.Lease.zip.cartapacio-lock');
    writeFileSync(lockPath, JSON.stringify({ token: 'old', pid: process.pid, startedAt: 0 }));
    const old = new Date(Date.now() - 120_000);
    utimesSync(lockPath, old, old);
    const adapter = ZipStorageAdapter.open(file, { lock: true });
    expect(await adapter.readText(asRelPath('Home.md'))).toBe('# Home\n');

    const originalBytes = readFileSync(file);
    rmSync(lockPath);
    await expect(
      adapter.writeAtomic(asRelPath('Home.md'), new TextEncoder().encode('# Lost\n'), {
        expected: await adapter.baseline(asRelPath('Home.md'))
      })
    ).rejects.toThrow(/ECONFLICT/iu);
    expect(readFileSync(file).equals(originalBytes)).toBe(true);
    expect(readdirSync(dirname(file)).filter((name) => name.includes('.tmp-'))).toEqual([]);
    expect(await adapter.readText(asRelPath('Home.md'))).toBe('# Home\n');
    await adapter.close();
  });

  it('keeps reserved Trash entries hidden from user paths and persists them with the archive', async () => {
    const dir = tempDir();
    const file = join(dir, 'Notebook.zip');
    writeFileSync(file, writeZipArchive([encodeZipEntry('Home.md', Buffer.from('# Home\n'))]));
    const adapter = ZipStorageAdapter.open(file, { lock: true });
    await adapter.trashArea.writeAtomic(
      '.cartapacio/trash/entries/e1/meta.conf',
      new TextEncoder().encode('meta'),
      {
        createParents: true
      }
    );
    expect(() => asRelPath('.cartapacio/trash/entries/e1/meta.conf')).toThrow();
    await expect(
      adapter.trashArea.writeAtomic('../escape', new TextEncoder().encode('x'))
    ).rejects.toThrow();
    await adapter.close();
    const reopened = ZipStorageAdapter.open(file, { lock: true });
    expect(
      new TextDecoder().decode(
        await reopened.trashArea.readBytes('.cartapacio/trash/entries/e1/meta.conf')
      )
    ).toBe('meta');
    await reopened.close();
  });
});

runStorageContract('ZipStorageAdapter', () => {
  const dir = tempDir();
  const file = join(dir, 'contract.zip');
  writeFileSync(file, writeZipArchive([]));
  return ZipStorageAdapter.open(file, { lock: false });
});
