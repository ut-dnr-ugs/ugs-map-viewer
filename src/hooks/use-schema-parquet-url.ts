/** Schema's geoparquet URL from its STAC item; undefined keeps the schema on PostgREST. */
import { useQuery } from '@tanstack/react-query';
import { fetchStacAssetHref } from '@/lib/map/stac/stac-layer';
import type { FilterSchema } from '@/lib/filter/types';

export const useSchemaParquetUrl = (schema: FilterSchema, assetKey: string = 'data') => {
    const stacItemId = schema.stacItemId;
    const resolver = schema.resolveParquetUrl;
    const { data } = useQuery({
        // The resolver marker keeps a public-STAC href and a review signed URL for the same item apart.
        queryKey: ['schema-parquet-url', stacItemId, assetKey, resolver ? 'resolver' : 'stac'],
        queryFn: async () => {
            if (!stacItemId) return null;
            const href = resolver ? await resolver(assetKey) : await fetchStacAssetHref(stacItemId, assetKey);
            return href ?? null;
        },
        enabled: !!stacItemId,
        // A resolver hands out short-lived signed URLs: never keep one past unmount, and re-ask while
        // mounted so a long-open panel picks up the renewed URL.
        staleTime: resolver ? 0 : 1000 * 60 * 30,
        gcTime: resolver ? 0 : undefined,
        refetchInterval: resolver ? 60_000 : false,
    });
    return { parquetUrl: data ?? undefined, isResolving: !!stacItemId && data === undefined };
};
