import * as maplibregl from 'maplibre-gl';
import type { COGLayerProps, RasterColormap } from '@/lib/types/mapping-types';

type SignedCogUrlResolver = () => Promise<string | undefined>;

type ColorFn = (
    pixel: ArrayLike<number>,
    color: Uint8ClampedArray,
    metadata: { noData?: number },
) => void;

const signedCogResolvers = new Map<string, SignedCogUrlResolver>();
const cogColorFunctions = new Map<string, ColorFn>();
/** Last `(effectiveUrl, colorFn)` passed to `setColorFunction` per unsigned baseUrl, avoiding leaks and redundant binds. */
const lastBoundColor = new Map<string, { url: string; fn: ColorFn }>();

let protocolAdded = false;

/**
 * Register a re-signing resolver for a private COG (e.g. review bucket behind IAP).
 * MapLibre sources stay keyed on the stable `unsignedUrl` so catalog refreshes don't
 * tear down sources; every tile/TileJSON fetch resolves a fresh signed URL on demand.
 */
export function registerSignedCogSource(unsignedUrl: string, resolver: SignedCogUrlResolver): void {
    signedCogResolvers.set(unsignedUrl, resolver);
}

/** Build a fast pixel-value -> RGBA color function for discrete/categorical rasters. */
export function createDiscreteColorFunction(colormap: RasterColormap, nodata?: number): ColorFn {
    const lut = new Map<number, readonly [number, number, number, number]>();
    for (const [k, rgba] of Object.entries(colormap)) {
        if (!/^-?\d+$/.test(k)) continue;
        lut.set(Number(k), rgba);
    }
    return (pixel, color, metadata) => {
        const raw = pixel[0];
        const effectiveNoData = nodata ?? metadata.noData;
        if (raw === undefined || Number.isNaN(raw)) {
            color[0] = 0; color[1] = 0; color[2] = 0; color[3] = 0;
            return;
        }
        const rounded = Math.round(raw);
        const isIntLike = Math.abs(raw - rounded) < 1e-6;
        if (effectiveNoData !== undefined && (raw === effectiveNoData || (isIntLike && rounded === effectiveNoData))) {
            color[0] = 0; color[1] = 0; color[2] = 0; color[3] = 0;
            return;
        }
        const rgba = lut.get(raw) ?? (isIntLike ? lut.get(rounded) : undefined);
        if (!rgba) {
            color[0] = 0; color[1] = 0; color[2] = 0; color[3] = 0;
            return;
        }
        color[0] = rgba[0];
        color[1] = rgba[1];
        color[2] = rgba[2];
        color[3] = rgba[3];
    };
}

const colormapRefCounts = new Map<string, number>();

/** Register a discrete RGBA colormap for a COG (keyed by its unsigned `cogUrl`). */
export function registerCogColormap(cogUrl: string, colormap: RasterColormap, nodata?: number): void {
    cogColorFunctions.set(cogUrl, createDiscreteColorFunction(colormap, nodata));
    colormapRefCounts.set(cogUrl, (colormapRefCounts.get(cogUrl) ?? 0) + 1);
}

/** Clear a previously registered discrete RGBA colormap for a COG. */
export function clearCogColormap(cogUrl: string): void {
    const count = (colormapRefCounts.get(cogUrl) ?? 1) - 1;
    if (count <= 0) {
        cogColorFunctions.delete(cogUrl);
        colormapRefCounts.delete(cogUrl);
    } else {
        colormapRefCounts.set(cogUrl, count);
    }
}

/** Resolve a COG URL through its signed-URL resolver when registered; passes public URLs through unchanged. */
export async function resolveCogUrl(cogUrl: string): Promise<string> {
    const resolver = signedCogResolvers.get(cogUrl);
    if (!resolver) return cogUrl;
    const signed = await resolver();
    if (!signed) throw new Error(`COG signed URL unavailable for ${cogUrl}`);
    return signed;
}

/** Extract the base HTTP(S) COG URL from a `cog://...` TileJSON or tile URL. */
export function extractBaseCogUrl(protocolUrl: string): string {
    const stripped = protocolUrl.replace(/^cog:\/\//, '');
    const withoutTile = stripped.replace(/\/\d+\/\d+\/\d+$/, '');
    return withoutTile.split('#')[0];
}

/**
 * Register cog:// protocol once per app lifecycle. Supports:
 * - lazy loading `@geomatico/maplibre-cog-protocol` + `geotiff` on first COG tile
 * - discrete/categorical RGBA colormaps via `setColorFunction` (evicting rotated signed URLs)
 * - rotating signed URLs for private review COGs while keeping MapLibre's tile template unsigned
 */
export function setupCOGProtocol(): void {
    if (protocolAdded) return;
    maplibregl.addProtocol('cog', async (params) => {
        const { cogProtocol, setColorFunction } = await import('@geomatico/maplibre-cog-protocol');
        const baseUrl = extractBaseCogUrl(params.url);
        const effectiveUrl = await resolveCogUrl(baseUrl);
        const prefix = `cog://${baseUrl}`;
        const resolvedUrl = effectiveUrl === baseUrl
            ? params.url
            : `cog://${effectiveUrl}${params.url.startsWith(prefix) ? params.url.slice(prefix.length) : ''}`;

        const colorFn = cogColorFunctions.get(baseUrl);
        const prevBound = lastBoundColor.get(baseUrl);
        if (colorFn) {
            if (!prevBound || prevBound.url !== effectiveUrl || prevBound.fn !== colorFn) {
                if (prevBound && prevBound.url !== effectiveUrl) {
                    setColorFunction(prevBound.url, undefined);
                }
                setColorFunction(effectiveUrl, colorFn);
                lastBoundColor.set(baseUrl, { url: effectiveUrl, fn: colorFn });
            }
        } else if (prevBound) {
            setColorFunction(prevBound.url, undefined);
            lastBoundColor.delete(baseUrl);
        }

        const result = await cogProtocol({ ...params, url: resolvedUrl });
        // Keep the TileJSON's tile template on the unsigned key URL so every tile fetch
        // re-enters this handler and gets a fresh signed URL before expiry.
        if (params.type === 'json' && effectiveUrl !== baseUrl && result?.data && typeof result.data === 'object') {
            const data = result.data as { tiles?: string[] };
            if (Array.isArray(data.tiles)) {
                return { ...result, data: { ...data, tiles: [`${params.url}/{z}/{x}/{y}`] } };
            }
        }
        return result;
    });
    protocolAdded = true;
}

/** True when a COG layer needs a `[min, max]` stretch domain before rendering. */
export function cogNeedsRange(layer: COGLayerProps): boolean {
    if (layer.colormap) return false;
    return Boolean(layer.colorStops?.length || layer.colormapName);
}

/**
 * Pure URL builder for `cog://` sources across all render modes:
 * - Discrete/categorical colormap (`layer.colormap`): plain `cog://` URL (register via `registerCogColormap`).
 * - Custom hex stops (`layer.colorStops`): `#color:[hex,...],min,max,modifiers`.
 * - Named scheme (`layer.colormapName`): `#color:<scheme>,min,max,modifiers`.
 * - RGB / pre-styled photo COG: plain `cog://` URL.
 */
export function buildCogProtocolUrl(layer: COGLayerProps, range?: [number, number]): string {
    if (layer.colormap) {
        return `cog://${layer.cogUrl}`;
    }
    const continuous = layer.continuous === false ? '' : 'c';
    const reverse = layer.reverse ? '-' : '';
    const modifiers = `${continuous}${reverse}`;
    const tail = modifiers ? `,${modifiers}` : '';
    if (layer.colorStops?.length && range) {
        const colorsJson = JSON.stringify(layer.colorStops);
        return `cog://${layer.cogUrl}#color:${colorsJson},${range[0]},${range[1]}${tail}`;
    }
    if (layer.colormapName && range) {
        return `cog://${layer.cogUrl}#color:${layer.colormapName},${range[0]},${range[1]}${tail}`;
    }
    return `cog://${layer.cogUrl}`;
}

/** Highlight colors used to visually link map shapes (buffer / pixel) with popup item swatches. */
export const HIGHLIGHT_COLORS = {
    /** COG pixel cell highlight (amber) — emphasised because it marks the actual sampled data cell. */
    cog: '#fbbf24',
    /** Vector click buffer outline (neutral) — secondary, just shows the search radius. */
    vector: '#525252',
} as const;
