import { useQuery } from '@tanstack/react-query';
import type { RelatedTable } from '@/lib/types/mapping-types';
import { fetchRelatedRows } from '@/lib/related-table-fetch';

/**
 * Fetch rows for a single related table on-demand (e.g. when expanding a collapsible section).
 * Cached in React Query with a 5-minute stale time.
 */
export function useLazyRelatedTable(
    table: RelatedTable,
    targetValue: string | undefined,
    enabled: boolean
) {
    return useQuery({
        queryKey: ['lazy-related-table', table.url || table.stacAsset, table.matchingField, targetValue],
        queryFn: async () => {
            if (!targetValue) return [];
            return fetchRelatedRows(table, [targetValue]);
        },
        enabled: Boolean(enabled && targetValue && (table.url || table.stacAsset)),
        staleTime: 5 * 60 * 1000,
    });
}
