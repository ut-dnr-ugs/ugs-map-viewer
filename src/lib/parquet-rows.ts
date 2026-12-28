/**
 * Related-table reads from STAC parquet with hyparquet: a few KB of reader instead of the
 * DuckDB-wasm engine. A `$in` filter on the join column lets hyparquet skip every row group
 * (and page) whose min/max cannot hold a key, so on a file sorted by that column one popup
 * reads one or two groups over HTTP range requests. DuckDB stays for the query features.
 */
import { asyncBufferFromUrl, cachedAsyncBuffer, parquetMetadataAsync, parquetReadObjects, parquetSchema, type Compressors, type FileMetaData } from 'hyparquet';
import { decompressZstd } from 'hyparquet-compressors';
import { normalizeRow } from '@/lib/normalize-row';
import type { PostgRESTRow } from '@/lib/types/postgrest-types';

type Key = string | number | bigint | Date;

// The warehouse writes ZSTD; hyparquet reads Snappy and uncompressed files by itself. One codec
// instead of all six keeps this chunk small.
const compressors: Compressors = { ZSTD: input => decompressZstd(input) };

// hyparquet's 512 KB default would read that much of every file just to find a footer of a few
// KB; a bigger footer costs one more request.
const FOOTER_FETCH = 64 * 1024;
const MAX_CACHED_FOOTERS = 64;

function parseUtcDate(value: string): Date | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    // Bare ISO date-times (e.g. DuckDB CAST(ts AS VARCHAR) "2024-01-01 00:00:00") parse as local
    // time in JS, whereas hyparquet decodes Parquet DATE/TIMESTAMP columns in UTC.
    const iso = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(trimmed)
        ? `${trimmed.replace(' ', 'T')}Z`
        : trimmed;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** Popup keys are strings; the filter compares strictly, so convert them to the column's type. */
export function keysForColumn(metadata: FileMetaData, field: string, values: string[]): Key[] {
    const element = parquetSchema(metadata).children.find(c => c.element.name === field)?.element;
    const type = element?.type;
    const logical = element?.logical_type?.type;
    const converted = element?.converted_type;
    // Matches hyparquet's convert.js checks so keys align with decoded row values under strict ===.
    const isDecimal = converted === 'DECIMAL';
    const isDateLike = converted === 'DATE'
        || converted === 'TIMESTAMP_MILLIS'
        || converted === 'TIMESTAMP_MICROS'
        || logical === 'TIMESTAMP'
        || (!converted && type === 'INT96');
    const decimalScale = element?.scale || 0;

    const out: Key[] = [];
    for (const v of values) {
        if (isDecimal) {
            const n = Number(v);
            if (v.trim() !== '' && Number.isFinite(n)) {
                out.push(decimalScale > 0 ? Math.round(n * 10 ** decimalScale) * 10 ** -decimalScale : n);
            }
        } else if (isDateLike) {
            const d = parseUtcDate(v);
            if (d) out.push(d);
        } else if (type === 'INT64') {
            if (/^-?\d+$/.test(v)) out.push(BigInt(v));
        } else if (type === 'FLOAT') {
            const n = Number(v);
            if (v.trim() !== '' && Number.isFinite(n)) out.push(Math.fround(n));
        } else if (type === 'INT32' || type === 'DOUBLE') {
            const n = Number(v);
            if (v.trim() !== '' && Number.isFinite(n)) out.push(n);
        } else {
            out.push(v);
        }
    }
    return out;
}

/** Nulls last; numbers and strings in their natural order. */
export function sortRows(rows: PostgRESTRow[], sortBy?: string | string[], sortDirection?: 'asc' | 'desc'): PostgRESTRow[] {
    const keys = sortBy == null ? [] : Array.isArray(sortBy) ? sortBy : [sortBy];
    if (!keys.length) return rows;
    const dir = sortDirection === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
        for (const k of keys) {
            const x = a[k], y = b[k];
            if (x === y) continue;
            if (x == null) return 1;
            if (y == null) return -1;
            return (x < y ? -1 : 1) * dir;
        }
        return 0;
    });
}

// Size and footer per URL so later popups skip HEAD and footer requests. Related assets are
// CACHE_MUTABLE (overwritten at the same URL on re-ingest), so read failures evict and retry once.
// Byte caches stay per read: keeping them would hold every row group ever fetched.
const footers = new Map<string, Promise<{ byteLength: number; metadata: FileMetaData }>>();

function footer(url: string) {
    const hit = footers.get(url);
    if (hit) return hit;
    if (footers.size >= MAX_CACHED_FOOTERS) {
        const oldest = footers.keys().next().value;
        if (oldest !== undefined) footers.delete(oldest);
    }
    const p = (async () => {
        // minSize: 0 prevents cachedAsyncBuffer from downloading whole <512 KB files just for the footer.
        const file = cachedAsyncBuffer(await asyncBufferFromUrl({ url }), { minSize: 0 });
        return { byteLength: file.byteLength, metadata: await parquetMetadataAsync(file, { initialFetchSize: FOOTER_FETCH }) };
    })();
    footers.set(url, p);
    p.catch(() => { if (footers.get(url) === p) footers.delete(url); });
    return p;
}

async function open(url: string) {
    const { byteLength, metadata } = await footer(url);
    return { file: cachedAsyncBuffer(await asyncBufferFromUrl({ url, byteLength }), { minSize: 0 }), metadata };
}

async function withFooterRetry<T>(url: string, read: (opened: Awaited<ReturnType<typeof open>>) => Promise<T>): Promise<T> {
    const hadCachedFooter = footers.has(url);
    const cachedPromise = footers.get(url);
    try {
        return await read(await open(url));
    } catch (err) {
        if (!hadCachedFooter) throw err;
        if (footers.get(url) === cachedPromise) footers.delete(url);
        return read(await open(url));
    }
}

export interface ParquetRowsOptions {
    url: string;
    sortBy?: string | string[];
    sortDirection?: 'asc' | 'desc';
}

/** Rows whose `matchingField` is in `values`. */
export async function parquetRowsByValues(
    { url, matchingField, values, sortBy, sortDirection }: ParquetRowsOptions & { matchingField: string; values: string[] },
): Promise<PostgRESTRow[]> {
    const unique = [...new Set(values)].filter(v => v !== '');
    if (!unique.length) return [];
    const rows = await withFooterRetry(url, async ({ file, metadata }) => {
        const keys = keysForColumn(metadata, matchingField, unique);
        if (!keys.length) return [];
        return parquetReadObjects({ file, metadata, compressors, filter: { [matchingField]: { $in: keys } } });
    });
    return sortRows(rows.map(normalizeRow), sortBy, sortDirection);
}

/** Every row, for the whole-layer related-table export. */
export async function parquetRowsAll({ url, sortBy, sortDirection }: ParquetRowsOptions): Promise<PostgRESTRow[]> {
    const rows = await withFooterRetry(url, ({ file, metadata }) =>
        parquetReadObjects({ file, metadata, compressors }),
    );
    return sortRows(rows.map(normalizeRow), sortBy, sortDirection);
}
