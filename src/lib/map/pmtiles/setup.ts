import * as maplibregl from 'maplibre-gl';
import { PMTiles, Protocol, type Source } from 'pmtiles';

const protocol = new Protocol();
let protocolAdded = false;

/**
 * Initialize PMTiles protocol for MapLibre
 * Only needs to be called once per app lifecycle
 */
export function setupPMTilesProtocol(): void {
    if (protocolAdded) {
        return;
    }

    maplibregl.addProtocol('pmtiles', protocol.tile);
    protocolAdded = true;
}

/** Serve `pmtiles://<source key>` from a custom source. The first source for a key wins. */
export function registerPMTilesSource(source: Source): void {
    if (!protocol.get(source.getKey())) protocol.add(new PMTiles(source));
}

/** The registered archive for a URL, or a plain fetch-backed one. */
export const pmtilesFor = (url: string): PMTiles => protocol.get(url) ?? new PMTiles(url);
