import type { PostgRESTRow } from '@/lib/types/postgrest-types';

/**
 * A parquet or Arrow row as the plain shape the popup pipeline expects. int64 arrives as bigint,
 * which JSON.stringify rejects: Number when lossless, else String. Timestamps become ISO strings,
 * so date transforms see a date and not epoch milliseconds.
 */
function stringifyObject(value: object): string | null {
    if (value instanceof Uint8Array) return String(value);
    try {
        return JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? item.toString() : item)) ?? null;
    } catch {
        return String(value);
    }
}

export const normalizeRow = (row: Record<string, unknown>): PostgRESTRow => {
    const out: PostgRESTRow = {};
    for (const k of Object.keys(row)) {
        const v = row[k];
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
        } else if (typeof v === 'object') {
            out[k] = stringifyObject(v);
        } else {
            out[k] = String(v);
        }
    }
    return out;
};
