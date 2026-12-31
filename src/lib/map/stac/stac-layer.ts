/**
 * STAC → runtime layer resolution.
 *
 * The warehouse (ugs-warehouse) publishes each serving layer as a STAC item:
 * data assets (pmtiles/parquet), projection, row count, and a `renders` block
 * (style_url + sprite + legend per symbology, attached from ugs-styles). That
 * STAC item is the single source of truth for a layer's DATA and STYLE.
 *
 * The app owns only UX that STAC doesn't model — popups, related tables, which
 * map/group a layer belongs to, default symbology, filter schema. So an app
 * layer config is a thin {@link StacLayerAppConfig} that names a STAC item id
 * and carries that UX; {@link resolveStacPMTilesLayer} merges the two into the
 * `PMTilesLayerProps` the generic renders engine already consumes.
 *
 * No style URLs, sprites, colors, or legends are hand-authored in the app.
 */
import type {
    COGLayerProps,
    DisplayField,
    ExtendedSublayerProperties,
    LayerProps,
    LegendEntry,
    PMTilesLayerProps,
    PMTilesRender,
    RasterColormap,
    RelatedTable,
} from '@/lib/types/mapping-types';
import { toTitleCase } from '@/lib/utils';
import { isCOGLayer, isGroupLayer, isPMTilesLayer } from '@/lib/map/layer-utils';

const STAC_SERVING_TOPICS_BASE =
    'https://maps-assets.geology.utah.gov/warehouse/stac/ugs-serving-topics';

// Item discovery. Entries are compact by design (ugs-warehouse `_index_entry`):
// assets keep href/type/roles/title only, so this styles a layer but can't resolve
// related tables — those need `ugs:foreign_keys`/`table:columns` off the full item.
export const STAC_SERVING_TOPICS_ITEMS_URL = `${STAC_SERVING_TOPICS_BASE}/items.json`;

/** Full item href: the warehouse nests items under `<schema>/<id>/<id>.json`. */
export function stacItemHref(entry: StacItem): string | undefined {
    const schema = entry.properties?.['ugs:dbt_schema'];
    if (typeof schema !== 'string' || !schema) return undefined;
    return `${STAC_SERVING_TOPICS_BASE}/${schema}/${entry.id}/${entry.id}.json`;
}

/** One entry of a STAC item's `renders` extension (warehouse-attached). */
export interface StacRenderEntry {
    title?: string;
    /** Asset keys this render targets (e.g. ['pmtiles'] or ['visual', 'cog']). */
    assets?: string[];
    /** Absolute URL to the MapLibre style fragment (`{ layers: [...] }`). */
    style_url?: string;
    /** Absolute sprite-sheet base URL (no extension) for icon renders. */
    sprite?: string;
    /** Legend swatches; icon and discrete-raster renders carry this explicitly. */
    legend?: LegendEntry[];
    /** Feature attribute this render symbolizes (vector renders). */
    field?: string;
    /** Named continuous ramp (raster renders, e.g. 'viridis'). */
    colormap_name?: string;
    /** Exact integer pixel value -> [r, g, b, a] colormap (discrete raster renders). */
    colormap?: RasterColormap;
    /** Stretch range [min, max] or per-band [[min, max]] (continuous raster renders). */
    rescale?: [number, number] | Array<[number, number]>;
    /** Explicit nodata pixel value (raster renders). */
    nodata?: number;
}

/** The slice of a STAC item we depend on. Extra fields are ignored. */
export interface StacItem {
    id: string;
    /** STAC collection id (for versioned raster editions under ugs-rasters/<layer>, this is <layer>). */
    collection?: string;
    bbox?: number[];
    /** From the index, so assets are trimmed. Distinguishes "not in this doc" from "not published". */
    partial?: boolean;
    properties: {
        'ugs:layer'?: string;
        'proj:code'?: string;
        'ugs:row_count'?: number;
        /** Who to credit/contact for the data — agency, or agency + named authors. Full items only; the index trims it. */
        'ugs:point_of_contact'?: string;
        /** Renders block. Warehouse emits it namespaced as `ugs:renders`; older items used `renders`. */
        'ugs:renders'?: Record<string, StacRenderEntry>;
        renders?: Record<string, StacRenderEntry>;
        [key: string]: unknown;
    };
    assets: Record<string, {
        href: string;
        type?: string;
        roles?: string[];
        title?: string;
        /** Join metadata for related-data assets (roles include 'related'). */
        'ugs:foreign_keys'?: Array<{ fields: string[]; reference: { resource: string; fields: string[] } }>;
        /** Column schema for related-data assets, used to default displayFields. */
        'table:columns'?: Array<{ name: string; type?: string }>;
    }>;
    /** STAC links; publication vector items declare their PMTiles internal layer name on the `pmtiles` link. */
    links?: Array<{
        rel?: string;
        href?: string;
        id?: string;
        title?: string;
        type?: string;
        'pmtiles:layers'?: string[];
    }>;
}

/**
 * App-owned layer UX that STAC does not model. Pairs with a STAC item id to
 * produce a runtime layer.
 */
export interface StacLayerAppConfig {
    /** STAC item id (e.g. 'enmin_ucrc_wells'). */
    stacItemId: string;
    /** Display title in the layer list / used as the map layer key. */
    title: string;
    /** Render id shown initially (defaults to the first render). */
    defaultRenderId?: string;
    visible?: boolean;
    opacity?: number;
    /** Popups + related tables (UX, not in STAC). */
    sublayers?: ExtendedSublayerProperties[];
}

/** PMTiles asset is required to render; fall back across a couple of common keys. */
export function pmtilesHref(item: StacItem): string | undefined {
    return item.assets?.pmtiles?.href
        ?? Object.values(item.assets ?? {}).find(a => a.type === 'application/vnd.pmtiles')?.href;
}

const isCogAssetType = (type?: string): boolean => {
    const t = (type ?? '').toLowerCase();
    return t.includes('cloud-optimized') || t.includes('geotiff') || t.startsWith('image/tiff');
};

/**
 * Preferred web-renderable COG asset on a STAC raster item:
 * 1. `visual` (Web Mercator EPSG:3857 derivative promoted by ugs-warehouse) when GeoTIFF/COG
 * 2. `cog` (canonical COG asset)
 * 3. Any asset whose media type is GeoTIFF/COG.
 */
export function cogHref(item: StacItem): string | undefined {
    const assets = item.assets ?? {};
    if (assets.visual?.href && isCogAssetType(assets.visual.type)) return assets.visual.href;
    if (assets.cog?.href && (!assets.cog.type || isCogAssetType(assets.cog.type))) return assets.cog.href;
    return Object.values(assets).find(a => a.href && isCogAssetType(a.type))?.href;
}

/** Pick the active raster render entry from a STAC item's `ugs:renders` block. */
export function pickStacRasterRender(
    renders: Record<string, StacRenderEntry> | undefined,
    preferredId?: string,
): StacRenderEntry | undefined {
    if (!renders) return undefined;
    const isRasterRender = (r: StacRenderEntry): boolean =>
        !r.style_url && Boolean(
            r.colormap || r.colormap_name || r.rescale || r.legend?.length
            || r.assets?.some(a => a === 'visual' || a === 'cog'),
        );
    if (preferredId && renders[preferredId] && isRasterRender(renders[preferredId])) {
        return renders[preferredId];
    }
    if (renders.default && isRasterRender(renders.default)) return renders.default;
    return Object.values(renders).find(isRasterRender);
}

function normalizeBbox2d(bbox: number[] | undefined): [number, number, number, number] | undefined {
    if (!Array.isArray(bbox)) return undefined;
    if (bbox.length === 4 && bbox.every(Number.isFinite)) {
        return [bbox[0], bbox[1], bbox[2], bbox[3]];
    }
    // 3D STAC bbox: [west, south, minZ, east, north, maxZ]
    if (bbox.length === 6 && bbox.every(Number.isFinite)) {
        return [bbox[0], bbox[1], bbox[3], bbox[4]];
    }
    return undefined;
}

function normalizeRescale(raw: StacRenderEntry['rescale']): [number, number] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const pair = Array.isArray(raw[0]) ? raw[0] : raw;
    if (pair.length >= 2 && typeof pair[0] === 'number' && typeof pair[1] === 'number'
        && Number.isFinite(pair[0]) && Number.isFinite(pair[1])) {
        return [pair[0], pair[1]];
    }
    return undefined;
}

/**
 * Resolve a STAC raster COG item into a runtime `COGLayerProps`.
 * Throws if the item carries no COG asset.
 */
export function resolveStacCogLayer(
    item: StacItem,
    app: Pick<StacLayerAppConfig, 'stacItemId' | 'title' | 'defaultRenderId' | 'visible' | 'opacity'>,
): COGLayerProps {
    const cogUrl = cogHref(item);
    if (!cogUrl) {
        throw new Error(`STAC item '${item.id}' has no COG asset; cannot render '${app.title}'.`);
    }
    const render = pickStacRasterRender(
        item.properties['ugs:renders'] ?? item.properties.renders,
        app.defaultRenderId,
    );

    return {
        type: 'cog',
        title: app.title,
        cogUrl,
        stacItemId: item.id,
        stacCollectionId: item.collection,
        visible: app.visible ?? false,
        opacity: app.opacity ?? 0.85,
        colormap: render?.colormap,
        colormapName: render?.colormap_name,
        rescale: normalizeRescale(render?.rescale),
        nodata: render?.nodata,
        legend: render?.legend,
        bbox: normalizeBbox2d(item.bbox),
        stacUrl: item.id ? stacItemHref(item) : undefined,
        subtitle: item.properties['ugs:point_of_contact'],
    };
}

/** GeoParquet data asset, used for client-side export. */
function parquetHref(item: StacItem): string | undefined {
    return item.assets?.data?.href
        ?? Object.values(item.assets ?? {}).find(a => a.type === 'application/vnd.apache.parquet')?.href;
}

/** PMTiles internal vector layer name: explicit `pmtiles:layers[0]` link if present, else STAC item id. */
function pmtilesSourceLayer(item: StacItem): string {
    const link = item.links?.find(
        l => l.rel === 'pmtiles' && Array.isArray(l['pmtiles:layers']) && l['pmtiles:layers'].length > 0,
    );
    return link?.['pmtiles:layers']?.[0] ?? item.id;
}

/** Default displayFields from a related asset's table:columns (drop join/pk columns). */
function defaultDisplayFields(
    columns: Array<{ name: string }> | undefined,
    matchingField: string,
): DisplayField[] | undefined {
    if (!columns?.length) return undefined;
    return columns
        .filter(c => c.name !== matchingField && c.name !== 'pk' && !c.name.endsWith('_pk'))
        .map(c => ({ field: c.name, label: toTitleCase(c.name.replace(/_/g, ' ')) }));
}

/**
 * Resolve one STAC-backed related table (an app entry tagged with `stacAsset`) against
 * the item's `roles:['related']` asset: fill url(=parquet href) + join (from ugs:foreign_keys)
 * + fetchMode 'parquet', then keep all app-authored presentation. Returns null (logged) if the
 * asset is missing or lacks join metadata, so a broken table is dropped rather than half-built.
 * Legacy entries (no `stacAsset`) are passed through untouched by the caller.
 */
function resolveStacRelatedTable(rt: RelatedTable, item: StacItem): RelatedTable | null {
    const asset = item.assets?.[rt.stacAsset!];
    if (!asset?.href || !asset.roles?.includes('related')) {
        console.error(`[stac] related asset '${rt.stacAsset}' not found (or not role 'related') on item '${item.id}'`);
        return null;
    }
    const fk = asset['ugs:foreign_keys']?.[0];
    const matchingField = rt.matchingField ?? fk?.fields?.[0];
    const targetField = rt.targetField ?? fk?.reference?.fields?.[0];
    if (!matchingField || !targetField) {
        console.error(item.partial
            // Reading the index, which trims join metadata — hydration failed, warehouse is fine.
            ? `[stac] related asset '${rt.stacAsset}' on '${item.id}' unresolved: item never hydrated, index entries carry no ugs:foreign_keys`
            : `[stac] related asset '${rt.stacAsset}' on '${item.id}' has no ugs:foreign_keys; cannot join`);
        return null;
    }
    return {
        ...rt,
        url: asset.href,
        fetchMode: 'parquet',
        matchingField,
        targetField,
        headers: rt.headers ?? {},
        fieldLabel: rt.fieldLabel ?? asset.title ?? rt.stacAsset!,
        // Gallery tables render via gallery* fields, not displayFields — defaulting them would
        // make the popup also render a junk label/value list of every column. Only default for
        // list/table displays where displayFields are actually used.
        displayFields: rt.displayFields
            ?? (rt.displayAs === 'gallery' ? undefined : defaultDisplayFields(asset['table:columns'], matchingField)),
    };
}

/**
 * For each sublayer, resolve any STAC-backed related tables against the item; legacy
 * (url-based) entries pass through. Shared by both resolver paths so they can't drift.
 */
function resolveSublayerRelatedTables(
    sublayers: ExtendedSublayerProperties[] | undefined,
    item: StacItem,
): ExtendedSublayerProperties[] | undefined {
    if (!sublayers) return sublayers;
    return sublayers.map(sub => {
        if (!sub.relatedTables?.length) return sub;
        const relatedTables = sub.relatedTables
            .map(rt => (rt.stacAsset ? resolveStacRelatedTable(rt, item) : rt))
            .filter((rt): rt is RelatedTable => rt != null);
        return { ...sub, relatedTables };
    });
}

/**
 * Map a STAC item's `renders` block to the engine's {@link PMTilesRender} list.
 * Only renders that target the pmtiles asset and carry a style_url are kept.
 * Order follows the object's key order (the warehouse emits a stable order).
 */
export function stacRendersToPMTiles(renders: Record<string, StacRenderEntry> | undefined): PMTilesRender[] {
    if (!renders) return [];
    const out: PMTilesRender[] = [];
    for (const [id, r] of Object.entries(renders)) {
        if (!r.style_url) continue;
        if (r.assets && !r.assets.includes('pmtiles')) continue;
        out.push({ id, title: r.title, styleUrl: r.style_url, sprite: r.sprite, legend: r.legend, field: r.field });
    }
    return out;
}

/**
 * Merge a resolved STAC item with the app's UX config into the runtime
 * `PMTilesLayerProps` consumed by the generic renders engine. Throws if the
 * item lacks a PMTiles asset (can't render).
 */
export function resolveStacPMTilesLayer(item: StacItem, app: StacLayerAppConfig): PMTilesLayerProps {
    const pmtilesUrl = pmtilesHref(item);
    if (!pmtilesUrl) {
        throw new Error(`STAC item '${item.id}' has no PMTiles asset; cannot render '${app.title}'.`);
    }
    const renders = stacRendersToPMTiles(item.properties['ugs:renders'] ?? item.properties.renders);

    return {
        type: 'pmtiles',
        title: app.title,
        pmtilesUrl,
        // Carry the item id through: consumers key off it (e.g. per-layer panel plug-ins), and the
        // resolved-from item is authoritative over whatever the app config guessed.
        stacItemId: item.id,
        // PMTiles vector source-layer is named after the STAC item id (warehouse
        // convention), NOT `ugs:layer` (which is the DB view, e.g. `*_current`).
        sourceLayer: item.id,
        renders,
        defaultRenderId: app.defaultRenderId ?? renders[0]?.id,
        visible: app.visible ?? false,
        opacity: app.opacity ?? 0.85,
        downloadParquetUrl: parquetHref(item),
        downloadSourceCrs: item.properties['proj:code'],
        sublayers: resolveSublayerRelatedTables(app.sublayers, item),
    };
}

/**
 * Symbology-selector options for a layer, derived from its STAC renders. The
 * `id` is what gets written to `vector_symbology[title]`; `label` is shown in
 * the "Symbolize by" control. Replaces hand-coded Purpose/Box-Type option lists.
 */
export function renderSelectOptions(layer: PMTilesLayerProps): Array<{ id: string; label: string }> {
    return (layer.renders ?? []).map(r => ({ id: r.id, label: r.title ?? r.id }));
}

// ─── Catalog fetch + tree resolution ───────────────────────────────────────

interface StacItemsIndexDoc {
    items?: StacItem[];
}

/** Fetch the serving-topics rollup, indexed by item id. Entries are partial — see the URL comment. */
export async function fetchStacItemIndex(): Promise<Record<string, StacItem>> {
    const res = await fetch(STAC_SERVING_TOPICS_ITEMS_URL);
    if (!res.ok) throw new Error(`STAC items index fetch failed: ${res.status}`);
    const doc: StacItemsIndexDoc = await res.json();
    const index: Record<string, StacItem> = {};
    for (const item of doc.items ?? []) {
        if (item.id) index[item.id] = { ...item, partial: true };
    }
    return index;
}

/**
 * Hydrate an index entry into the full item. On failure returns the entry still flagged
 * `partial`, so the layer renders from the index's pmtiles + renders instead of vanishing.
 */
export async function fetchStacItem(entry: StacItem): Promise<StacItem> {
    const href = stacItemHref(entry);
    if (!href) {
        console.error(`[stac] item '${entry.id}' has no 'ugs:dbt_schema' in the index; cannot hydrate`);
        return entry;
    }
    try {
        const res = await fetch(href);
        if (!res.ok) throw new Error(`${res.status}`);
        const item: StacItem = await res.json();
        return { ...item, partial: false };
    } catch (err) {
        console.error(`[stac] failed to hydrate item '${entry.id}' from ${href}:`, err);
        return entry;
    }
}

/**
 * Resolve a single asset's href on a STAC item (e.g. a related geoparquet). Used by
 * components that need a specific asset URL outside the layer-resolution flow, e.g. the
 * box-photos cell reading the photos parquet by box_pk. Cache via react-query at the call site.
 */
export async function fetchStacAssetHref(stacItemId: string, assetKey: string): Promise<string | undefined> {
    const index = await fetchStacItemIndex();
    return index[stacItemId]?.assets?.[assetKey]?.href;
}

/** Fetch a full STAC item directly by URL (for items outside `ugs-serving-topics`, e.g. `ugs-publications`). */
async function fetchStacItemByUrl(url: string): Promise<StacItem | null> {
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status}`);
        const item: StacItem = await res.json();
        return { ...item, partial: false };
    } catch (err) {
        console.error(`[stac] failed to fetch item from ${url}:`, err);
        return null;
    }
}

/** Collect every `stacItemId` and `stacItemUrl` referenced in a (possibly nested) layer tree. */
function collectStacRefs(layers: LayerProps[], ids: Set<string>, urls: Set<string>): void {
    for (const layer of layers) {
        if (isPMTilesLayer(layer) || isCOGLayer(layer)) {
            if (layer.stacItemUrl) urls.add(layer.stacItemUrl);
            else if (layer.stacItemId) ids.add(layer.stacItemId);
        }
        if ('layers' in layer && Array.isArray(layer.layers)) {
            collectStacRefs(layer.layers, ids, urls);
        }
        if ('companionLayers' in layer && Array.isArray(layer.companionLayers)) {
            collectStacRefs(layer.companionLayers, ids, urls);
        }
    }
}

/** Merge a resolved STAC raster item into an app-authored `COGLayerProps`. */
function mergeStacIntoCogLayer(layer: COGLayerProps, item: StacItem): COGLayerProps {
    const resolved = resolveStacCogLayer(item, {
        stacItemId: item.id,
        title: layer.title,
        visible: layer.visible,
        opacity: layer.opacity,
    });
    return {
        ...resolved,
        ...layer,
        cogUrl: resolved.cogUrl,
        stacItemId: item.id,
        stacCollectionId: item.collection ?? layer.stacCollectionId,
        opacity: layer.opacity ?? resolved.opacity,
        colormap: layer.colormap ?? resolved.colormap,
        colormapName: layer.colormapName ?? resolved.colormapName,
        rescale: layer.rescale ?? resolved.rescale,
        nodata: layer.nodata ?? resolved.nodata,
        legend: layer.legend ?? resolved.legend,
        bbox: layer.bbox ?? resolved.bbox,
        subtitle: layer.subtitle ?? (layer.sourceAgency ? undefined : resolved.subtitle),
    };
}

/**
 * Fill a STAC-backed PMTiles config's data/style fields from its resolved STAC
 * item, keeping all app-authored UX (title, sublayers, visibility, opacity…).
 */
function mergeStacIntoLayer(layer: PMTilesLayerProps, item: StacItem): PMTilesLayerProps {
    const pmtilesUrl = pmtilesHref(item);
    if (!pmtilesUrl) throw new Error(`STAC item '${item.id}' has no PMTiles asset`);
    const stacRenders = stacRendersToPMTiles(item.properties['ugs:renders'] ?? item.properties.renders)
        .map(r => {
            if (r.legend?.length) return r;
            const appLegend = layer.renders?.find(lr => lr.id === r.id)?.legend;
            return appLegend?.length ? { ...r, legend: appLegend } : r;
        });
    const stacIds = new Set(stacRenders.map(r => r.id));
    const missingAppRenders = (layer.renders ?? []).filter(r => !stacIds.has(r.id));
    const renders = stacRenders.length > 0 ? [...stacRenders, ...missingAppRenders] : layer.renders;
    return {
        ...layer,
        pmtilesUrl,
        stacItemId: item.id,
        sourceLayer: pmtilesSourceLayer(item),
        renders,
        defaultRenderId: layer.defaultRenderId ?? renders?.[0]?.id,
        downloadParquetUrl: layer.downloadParquetUrl ?? parquetHref(item),
        downloadSourceCrs: layer.downloadSourceCrs ?? item.properties['proj:code'],
        // Credit line under the layer title. An explicit `subtitle` or `sourceAgency`
        // authored on the layer config takes precedence over STAC `ugs:point_of_contact`.
        subtitle: layer.subtitle ?? (layer.sourceAgency ? undefined : item.properties['ugs:point_of_contact']),
        sublayers: resolveSublayerRelatedTables(layer.sublayers, item),
    };
}

/**
 * Resolve every STAC-backed layer in a config tree against the warehouse
 * catalog, in place of the app hand-authoring pmtiles URLs / styles. Layers
 * without `stacItemId` or `stacItemUrl` pass through untouched, so maps that
 * reference no STAC items make zero network calls. A layer whose item fails to
 * resolve is dropped (logged) rather than failing the whole config load.
 */
export async function resolveStacLayerTree(layers: LayerProps[]): Promise<LayerProps[]> {
    const ids = new Set<string>();
    const urls = new Set<string>();
    collectStacRefs(layers, ids, urls);
    if (ids.size === 0 && urls.size === 0) return layers;

    const items = new Map<string, StacItem>();
    const urlItems = new Map<string, StacItem>();

    const idPromise = ids.size > 0
        ? (async () => {
            const index = await fetchStacItemIndex();
            const found: StacItem[] = [];
            for (const id of ids) {
                const entry = index[id];
                if (!entry) {
                    console.error(`[resolveStacLayerTree] failed to resolve STAC item '${id}': not in serving-topics index`);
                    continue;
                }
                found.push(entry);
            }
            // Related tables need join metadata the index trims off, so read the full items.
            // Key on the requested id, not the fetched doc's, so lookups can't miss.
            const hydrated = await Promise.all(found.map(fetchStacItem));
            found.forEach((entry, i) => items.set(entry.id, hydrated[i]));
        })()
        : Promise.resolve();

    const urlList = [...urls];
    const urlPromise = urlList.length > 0
        ? Promise.all(urlList.map(fetchStacItemByUrl)).then(fetched => {
            urlList.forEach((url, i) => {
                const item = fetched[i];
                if (item) urlItems.set(url, item);
            });
        })
        : Promise.resolve();

    await Promise.all([idPromise, urlPromise]);

    const mapTree = (list: LayerProps[]): LayerProps[] => {
        const out: LayerProps[] = [];
        for (const layer of list) {
            if (isGroupLayer(layer)) {
                const next = {
                    ...layer,
                    ...(Array.isArray(layer.layers) ? { layers: mapTree(layer.layers) } : {}),
                    ...(Array.isArray(layer.companionLayers)
                        ? { companionLayers: mapTree(layer.companionLayers) }
                        : {}),
                } as LayerProps;
                out.push(next);
                continue;
            }
            if ((!isPMTilesLayer(layer) && !isCOGLayer(layer)) || (!layer.stacItemUrl && !layer.stacItemId)) {
                out.push(layer);
                continue;
            }
            const item = layer.stacItemUrl ? urlItems.get(layer.stacItemUrl) : items.get(layer.stacItemId ?? '');
            if (!item) { console.warn(`[resolveStacLayerTree] dropping unresolved STAC layer '${layer.title}'`); continue; }
            try {
                out.push(isCOGLayer(layer) ? mergeStacIntoCogLayer(layer, item) : mergeStacIntoLayer(layer, item));
            } catch (err) {
                console.error(`[resolveStacLayerTree] merge failed for '${layer.title}':`, err);
            }
        }
        return out;
    };
    return mapTree(layers);
}
