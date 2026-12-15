import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parquetRowsAll, parquetRowsByValues, sortRows } from '@/lib/parquet-rows';

// 20 sites × 1024 days, sorted by site, ZSTD, ten row groups of two sites each; bigger than
// the 64 KB footer read, so the data reads show.
const bytes = readFileSync(fileURLToPath(new URL('./fixtures/related-sorted.parquet', import.meta.url)));
const reads = vi.hoisted(() => ({ ranges: [] as [number, number][] }));

// hyparquet reads a file under 512 KB in one request; skip that cache so each range shows.
vi.mock('hyparquet', async (real) => ({
    ...await real<typeof import('hyparquet')>(),
    cachedAsyncBuffer: <T,>(buffer: T) => buffer,
    asyncBufferFromUrl: async () => ({
        byteLength: bytes.byteLength,
        slice: (start: number, end?: number) => {
            reads.ranges.push([start, end ?? bytes.byteLength]);
            return bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + (end ?? bytes.byteLength));
        },
    }),
}));

const URL_ = 'https://cdn.example/related.parquet';
// Footers are cached per URL, so after the first call on a URL every read is row data.
const bytesRead = () => reads.ranges.reduce((n, [a, b]) => n + b - a, 0);
const footerRead = ([a, b]: [number, number]) => b === bytes.byteLength && a === bytes.byteLength - 64 * 1024;

beforeEach(() => { reads.ranges = []; });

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
});

describe('sortRows', () => {
    it('puts nulls last in both directions', () => {
        const rows = [{ v: 2 }, { v: null }, { v: 1 }];
        expect(sortRows(rows, 'v').map(r => r.v)).toEqual([1, 2, null]);
        expect(sortRows(rows, 'v', 'desc').map(r => r.v)).toEqual([2, 1, null]);
        expect(rows.map(r => r.v)).toEqual([2, null, 1]);
    });
});
