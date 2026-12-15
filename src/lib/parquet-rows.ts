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

type Key = string | number | bigint;

// The warehouse writes ZSTD; hyparquet reads Snappy and uncompressed files by itself. One codec
// instead of all six keeps this chunk small.
const compressors: Compressors = { ZSTD: input => decompressZstd(input) };

// hyparquet's 512 KB default would read that much of every file just to find a footer of a few
// KB; a bigger footer costs one more request.
const FOOTER_FETCH = 64 * 1024;

/** Popup keys are strings; the filter compares strictly, so convert them to the column's type. */
export function keysForColumn(metadata: FileMetaData, field: string, values: string[]): Key[] {
    const type = parquetSchema(metadata).children.find(c => c.element.name === field)?.element.type;
    const out: Key[] = [];
    for (const v of values) {
        if (type === 'INT64') {
            if (/^-?\d+$/.test(v)) out.push(BigInt(v));
        } else if (type === 'INT32' || type === 'FLOAT' || type === 'DOUBLE') {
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

// Size and footer per URL (assets are immutable), so later popups skip the HEAD and footer
// requests. Byte caches stay per read: keeping them would hold every row group ever fetched.
const footers = new Map<string, Promise<{ byteLength: number; metadata: FileMetaData }>>();

function footer(url: string) {
    const hit = footers.get(url);
    if (hit) return hit;
    const p = (async () => {
        const file = cachedAsyncBuffer(await asyncBufferFromUrl({ url }));
        return { byteLength: file.byteLength, metadata: await parquetMetadataAsync(file, { initialFetchSize: FOOTER_FETCH }) };
    })();
    footers.set(url, p);
    p.catch(() => { if (footers.get(url) === p) footers.delete(url); });
    return p;
}

async function open(url: string) {
    const { byteLength, metadata } = await footer(url);
    return { file: cachedAsyncBuffer(await asyncBufferFromUrl({ url, byteLength })), metadata };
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
    const { file, metadata } = await open(url);
    const keys = keysForColumn(metadata, matchingField, unique);
    if (!keys.length) return [];
    const rows = await parquetReadObjects({ file, metadata, compressors, filter: { [matchingField]: { $in: keys } } });
    return sortRows(rows.map(normalizeRow), sortBy, sortDirection);
}

/** Every row, for the whole-layer related-table export. */
export async function parquetRowsAll({ url, sortBy, sortDirection }: ParquetRowsOptions): Promise<PostgRESTRow[]> {
    const { file, metadata } = await open(url);
    const rows = await parquetReadObjects({ file, metadata, compressors });
    return sortRows(rows.map(normalizeRow), sortBy, sortDirection);
}
