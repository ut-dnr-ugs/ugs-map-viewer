import type { PostgRESTRow } from '@/lib/types/postgrest-types';

/**
 * A parquet or Arrow row as the plain shape the popup pipeline expects. int64 arrives as bigint,
 * which JSON.stringify rejects: Number when lossless, else String. Timestamps become ISO strings,
 * so date transforms see a date and not epoch milliseconds.
 */
export const normalizeRow = (row: Record<string, unknown>): PostgRESTRow => {
    const out: PostgRESTRow = {};
    for (const [k, v] of Object.entries(row)) {
        if (typeof v === 'bigint') {
            out[k] = v <= BigInt(Number.MAX_SAFE_INTEGER) && v >= BigInt(Number.MIN_SAFE_INTEGER)
                ? Number(v)
                : String(v);
        } else if (v === null || v === undefined) {
            out[k] = null;
        } else if (v instanceof Date) {
            out[k] = Number.isNaN(v.getTime()) ? null : v.toISOString();
        } else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
            out[k] = v;
        } else {
            out[k] = String(v);
        }
    }
    return out;
};
