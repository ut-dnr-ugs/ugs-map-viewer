import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileMetaData } from 'hyparquet';
import { keysForColumn, parquetRowsAll, parquetRowsByValues, sortRows } from '@/lib/parquet-rows';
import { normalizeRow } from '@/lib/normalize-row';

// 20 sites × 1024 days, sorted by site, ZSTD, ten row groups of two sites each; bigger than
// the 64 KB footer read, so the data reads show.
const bytes = readFileSync(fileURLToPath(new URL('./fixtures/related-sorted.parquet', import.meta.url)));
const reads = vi.hoisted(() => ({
    ranges: [] as [number, number][],
    cacheOptions: [] as (Record<string, unknown> | undefined)[],
    failNextSlice: false,
}));

// hyparquet reads a file under 512 KB in one request; skip that cache so each range shows.
vi.mock('hyparquet', async (real) => ({
    ...await real<typeof import('hyparquet')>(),
    cachedAsyncBuffer: <T,>(buffer: T, opts?: Record<string, unknown>) => {
        reads.cacheOptions.push(opts);
        return buffer;
    },
    asyncBufferFromUrl: async () => ({
        byteLength: bytes.byteLength,
        slice: (start: number, end?: number) => {
            if (reads.failNextSlice) {
                reads.failNextSlice = false;
                throw new Error('stale byte range after re-ingest');
            }
            reads.ranges.push([start, end ?? bytes.byteLength]);
            return bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + (end ?? bytes.byteLength));
        },
    }),
}));

const URL_ = 'https://cdn.example/related.parquet';
// Footers are cached per URL, so after the first call on a URL every read is row data.
const bytesRead = () => reads.ranges.reduce((n, [a, b]) => n + b - a, 0);
const footerRead = ([a, b]: [number, number]) => b === bytes.byteLength && a === bytes.byteLength - 64 * 1024;

beforeEach(() => {
    reads.ranges = [];
    reads.cacheOptions = [];
    reads.failNextSlice = false;
});

describe('parquetRowsByValues', () => {
    it('returns only the rows of the keys asked for', async () => {
        const rows = await parquetRowsByValues({ url: URL_, matchingField: 'site', values: ['003', '018'] });
        expect(rows).toHaveLength(2048);
        expect(new Set(rows.map(r => r.site))).toEqual(new Set(['003', '018']));
    });

    it('reads only the row groups that can hold a key', async () => {
        await parquetRowsByValues({ url: URL_, matchingField: 'site', values: ['001'] });
        reads.ranges = [];
        await parquetRowsByValues({ url: URL_, matchingField: 'site', values: ['003'] });
        const one = bytesRead();
        reads.ranges = [];
        await parquetRowsAll({ url: URL_ });
        expect(one).toBeGreaterThan(0);
        expect(one).toBeLessThan(bytesRead() / 3);
    });

    it('reads the footer once per URL', async () => {
        const url = 'https://cdn.example/footer-once.parquet';
        await parquetRowsByValues({ url, matchingField: 'site', values: ['004'] });
        expect(reads.ranges.filter(footerRead)).toHaveLength(1);
        await parquetRowsByValues({ url, matchingField: 'site', values: ['005'] });
        expect(reads.ranges.filter(footerRead)).toHaveLength(1);
    });

    it('matches string keys against an int64 column', async () => {
        const rows = await parquetRowsByValues({ url: URL_, matchingField: 'site_id', values: ['30', 'x', ''] });
        expect(rows).toHaveLength(1024);
        expect(rows[0].site_id).toBe(30);
    });

    it('gives timestamps as ISO strings and nulls as null', async () => {
        const [row] = await parquetRowsByValues({ url: URL_, matchingField: 'site', values: ['001'], sortBy: 'readingdate' });
        expect(row.readingdate).toBe('2024-01-01T00:00:00.000Z');
        expect(row.note).toBeNull();
    });

    it('sorts by the configured key and direction', async () => {
        const rows = await parquetRowsByValues({ url: URL_, matchingField: 'site', values: ['002'], sortBy: 'readingdate', sortDirection: 'desc' });
        expect(rows[0].readingdate).toBe('2026-10-20T00:00:00.000Z');
        expect(rows.at(-1)?.readingdate).toBe('2024-01-01T00:00:00.000Z');
    });

    it('returns nothing for no keys without reading the file', async () => {
        expect(await parquetRowsByValues({ url: URL_, matchingField: 'site', values: [''] })).toEqual([]);
        expect(reads.ranges).toEqual([]);
    });

    it('passes minSize: 0 when reading the footer so small files are not fetched twice', async () => {
        const url = 'https://cdn.example/small-footer.parquet';
        await parquetRowsByValues({ url, matchingField: 'site', values: ['001'] });
        expect(reads.cacheOptions[0]).toEqual({ minSize: 0 });
    });

    it('evicts the cached footer and retries once when a read fails', async () => {
        const url = 'https://cdn.example/mutable-reingest.parquet';
        await parquetRowsByValues({ url, matchingField: 'site', values: ['001'] });
        reads.ranges = [];
        reads.failNextSlice = true;

        const rows = await parquetRowsByValues({ url, matchingField: 'site', values: ['002'] });
        expect(rows).toHaveLength(1024);
        expect(rows[0].site).toBe('002');
        expect(reads.ranges.filter(footerRead)).toHaveLength(1);
    });
});

describe('keysForColumn', () => {
    const schemaOf = (element: FileMetaData['schema'][number]): FileMetaData => ({
        version: 2,
        schema: [{ name: 'root', num_children: 1 }, element],
        num_rows: 0n,
        row_groups: [],
        metadata_length: 0,
    });

    it('coerces DECIMAL columns to numbers even when physical type is INT64 or FIXED_LEN_BYTE_ARRAY', () => {
        const int64Dec = schemaOf({ name: 'id', type: 'INT64', converted_type: 'DECIMAL', scale: 2 });
        const fixedDec = schemaOf({ name: 'id', type: 'FIXED_LEN_BYTE_ARRAY', converted_type: 'DECIMAL' });
        expect(keysForColumn(int64Dec, 'id', ['12.5', 'bad', ''])).toEqual([12.5]);
        expect(keysForColumn(fixedDec, 'id', ['42', '   '])).toEqual([42]);
    });

    it('coerces DATE and TIMESTAMP columns to Date instances', () => {
        const dateMeta = schemaOf({ name: 'd', type: 'INT32', converted_type: 'DATE' });
        const tsMeta = schemaOf({ name: 't', type: 'INT64', converted_type: 'TIMESTAMP_MILLIS' });
        expect(keysForColumn(dateMeta, 'd', ['2024-01-01', 'not-a-date'])).toEqual([new Date('2024-01-01')]);
        expect(keysForColumn(tsMeta, 't', ['2024-01-01T00:00:00.000Z', ''])).toEqual([new Date('2024-01-01T00:00:00.000Z')]);
    });
});

describe('normalizeRow', () => {
    it('serializes JSON objects and arrays instead of turning them into [object Object]', () => {
        const row = normalizeRow({
            meta: { a: 1 },
            tags: ['x', 'y'],
            big: 9007199254740993n,
            small: 42n,
            when: new Date('2024-01-01T00:00:00.000Z'),
            badDate: new Date('invalid'),
            empty: undefined,
        });
        expect(row).toEqual({
            meta: '{"a":1}',
            tags: '["x","y"]',
            big: '9007199254740993',
            small: 42,
            when: '2024-01-01T00:00:00.000Z',
            badDate: null,
            empty: null,
        });
    });
});

describe('sortRows', () => {
    it('puts nulls last in both directions', () => {
        const rows = [{ v: 2 }, { v: null }, { v: 1 }];
        expect(sortRows(rows, 'v').map(r => r.v)).toEqual([1, 2, null]);
        expect(sortRows(rows, 'v', 'desc').map(r => r.v)).toEqual([2, 1, null]);
        expect(rows.map(r => r.v)).toEqual([2, null, 1]);
    });
});
