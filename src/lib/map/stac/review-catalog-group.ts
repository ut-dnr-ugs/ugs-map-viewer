/**
 * Auto-discovery of the review STAC catalog into map layers.
 *
 * The review app (served behind IAP at /review/app) fetches the review STAC catalog same-origin from
 * `/api/review-catalog` (review-serving crawls the `review/stac` prefix and returns the items). Every
 * mappable item becomes a PMTiles vector layer or a COG raster layer via the app's STAC resolvers,
 * grouped under one "Review" group, so whatever ingest promotes into the review catalog shows up
 * automatically — with zero GeoServer dependency.
 *
 * Companion overlays:
 * Any item can declare companion overlays via standard STAC links (`{ rel: 'companion', href: '...' }`).
 * Companions are resolved as layers on their parent layer's `companionLayers` (and excluded from
 * duplicate top-level listings), rendering cleanly in that layer's controls.
 */
import { queryOptions } from '@tanstack/react-query';
import type { GroupLayerProps, LayerProps } from '@/lib/types/mapping-types';
import {
  cogHref,
  pmtilesHref,
  resolveStacCogLayer,
  resolveStacPMTilesLayer,
  type StacItem,
} from '@/lib/map/stac/stac-layer';
import { registerPMTilesSource } from '@/lib/map/pmtiles/setup';
import { SignedUrlSource } from '@/lib/map/pmtiles/signed-url-source';
import { registerSignedCogSource } from '@/lib/map/cog/setup';
import { filterSchemaForItem } from '@/lib/map/stac/stac-filter-schema';

const REVIEW_CATALOG_URL = '/api/review-catalog';

/** Fraction of the server-reported TTL we hold a response for, leaving headroom before expiry. */
const TTL_SAFETY_FACTOR = 0.8;
/** Used when the server omits `ttl_seconds`. */
const FALLBACK_LIFETIME_MS = 5 * 60_000;

/** Matches `/hazards-review` (`hazards_displacement_insar_review`). */
export const DISPLACEMENT_ITEM_ID = 'hazards_displacement_insar';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

// Shape check only: the resolver tolerates missing optional fields, but needs id/properties/assets.
function isStacItem(v: unknown): v is StacItem {
  return isRecord(v) && typeof v.id === 'string' && isRecord(v.properties) && isRecord(v.assets);
}

export interface ReviewCatalog {
  items: StacItem[];
  /** How long the response (and its signed asset hrefs) stays usable. */
  lifetimeMs: number;
}

async function loadCatalog(): Promise<ReviewCatalog> {
  const res = await fetch(REVIEW_CATALOG_URL);
  if (!res.ok) throw new Error(`review-catalog ${res.status}`);
  const data: unknown = await res.json();
  const rawItems = isRecord(data) && Array.isArray(data.items) ? data.items : [];
  const ttlSeconds = isRecord(data) ? Number(data.ttl_seconds) : NaN;
  return {
    items: rawItems.filter(isStacItem),
    lifetimeMs: Number.isFinite(ttlSeconds) && ttlSeconds > 0 ? ttlSeconds * 1000 * TTL_SAFETY_FACTOR : FALLBACK_LIFETIME_MS,
  };
}

/** Asset hrefs are short-lived signed URLs, so the catalog goes stale just before the server's TTL. */
export const reviewCatalogQueryOptions = () => queryOptions({
  queryKey: ['review-catalog'],
  queryFn: loadCatalog,
  staleTime: (query) => query.state.data?.lifetimeMs ?? 0,
  retry: false,
});

export function itemTitle(item: StacItem): string {
  const title = item.properties?.title;
  return typeof title === 'string' ? title : item.id;
}

/** An item's summary parquet or canonical geoparquet asset (signed, same-origin). */
export function itemParquetHref(item: StacItem | undefined): string | undefined {
  const assets = item?.assets ?? {};
  return assets.summary?.href ?? assets.data?.href ?? Object.values(assets).find((a) => a.href.includes('.parquet'))?.href;
}

/** A signed URL without its signature: the same object on every catalog refresh. */
const unsignedUrl = (href: string): string => {
  const base = typeof window !== 'undefined' ? window.location.origin : 'https://localhost';
  const url = new URL(href, base);
  url.search = '';
  return url.href;
};

function targetIdFromCompanionLink(link: { id?: string; href?: string }): string | undefined {
  if (link.id) return link.id;
  if (!link.href) return undefined;
  const match = link.href.match(/([^/]+)\.json$/);
  return match ? match[1] : undefined;
}

function resolveReviewItem(
  item: StacItem,
  freshItem: (itemId: string) => Promise<StacItem | undefined>,
): LayerProps | null {
  const title = itemTitle(item);
  if (pmtilesHref(item)) {
    try {
      const base = resolveStacPMTilesLayer(item, { stacItemId: item.id, title, visible: false });
      const key = unsignedUrl(base.pmtilesUrl);
      registerPMTilesSource(new SignedUrlSource(key, async () => {
        const fresh = await freshItem(item.id);
        return fresh && pmtilesHref(fresh);
      }));
      base.pmtilesUrl = key;
      base.unclassifiedFallback = true;
      base.filterSchema = filterSchemaForItem(item, title, async (assetKey) => {
        const fresh = await freshItem(item.id);
        return assetKey === 'data' ? itemParquetHref(fresh) : fresh?.assets[assetKey]?.href;
      });
      return base;
    } catch {
      // fall through to COG check
    }
  }

  if (cogHref(item)) {
    try {
      const defaultOpacity = typeof item.properties['ugs:default_opacity'] === 'number'
        ? item.properties['ugs:default_opacity']
        : 0.85;
      const base = resolveStacCogLayer(item, {
        stacItemId: item.id,
        title,
        visible: false,
        opacity: defaultOpacity,
      });
      const key = unsignedUrl(base.cogUrl);
      registerSignedCogSource(key, async () => {
        const fresh = await freshItem(item.id);
        return fresh && cogHref(fresh);
      });
      base.cogUrl = key;
      if (item.properties['ugs:info_popover']) {
        base.infoPopover = item.properties['ugs:info_popover'] as LayerProps['infoPopover'];
      } else if (item.properties.description) {
        base.infoPopover = {
          title,
          body: String(item.properties.description),
        };
      }
      return base;
    } catch {
      return null;
    }
  }
  return null;
}

/** Build the "Review" group. Resolves PMTiles vector items and COG raster items; unmappable items
 *  are skipped. Asset hrefs expire while the layer config stays cached, so `freshItem` returns the
 *  item with current signed URLs. */
export function reviewCatalogGroup(
  items: StacItem[],
  freshItem: (itemId: string) => Promise<StacItem | undefined>,
): GroupLayerProps | null {
  const itemMap = new Map<string, StacItem>();
  for (const it of items) itemMap.set(it.id, it);

  // Discover items declared as companions of another item via STAC link `{ rel: 'related', ... }`
  const companionTargetIds = new Set<string>();
  for (const it of items) {
    for (const link of it.links ?? []) {
      if (link.rel === 'related' || link.rel === 'companion') {
        const targetId = targetIdFromCompanionLink(link);
        if (targetId) companionTargetIds.add(targetId);
      }
    }
  }

  const layers: LayerProps[] = [];
  for (const item of items) {
    // If an item is declared as a companion of another layer, skip top-level listing.
    if (companionTargetIds.has(item.id)) continue;

    const layer = resolveReviewItem(item, freshItem);
    if (!layer) continue;

    // Attach any declared companion layers generically:
    const companions: LayerProps[] = [];
    for (const link of item.links ?? []) {
      if (link.rel === 'related' || link.rel === 'companion') {
        const targetId = targetIdFromCompanionLink(link);
        const targetItem = targetId ? itemMap.get(targetId) : undefined;
        if (targetItem) {
          const companionLayer = resolveReviewItem(targetItem, freshItem);
          if (companionLayer) companions.push(companionLayer);
        }
      }
    }
    if (companions.length > 0) {
      layer.companionLayers = companions;
    }

    layers.push(layer);
  }

  if (!layers.length) return null;
  return { type: 'group', title: 'Review', visible: false, layers };
}

/** renderId -> GL style URL for the displacement item, so chart bins come from the review GL styles. */
export function displacementStyleUrls(items: StacItem[]): Record<string, string> {
  const item = items.find((i) => i.id === DISPLACEMENT_ITEM_ID);
  if (!item) return {};
  try {
    const base = resolveStacPMTilesLayer(item, { stacItemId: item.id, title: itemTitle(item) });
    const out: Record<string, string> = {};
    for (const r of base.renders ?? []) if (r.styleUrl) out[r.id] = r.styleUrl;
    return out;
  } catch {
    return {};
  }
}
