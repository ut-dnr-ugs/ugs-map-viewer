import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Feature, GeoJsonProperties } from 'geojson';
import { Map as MapLibreMap } from 'maplibre-gl';
import { highlightFeatureCollection } from '@/lib/map/highlight-utils';
import { zoomToFeatures } from '@/lib/map/utils';
import { handleCollectionSelect } from '../search-handlers';
import type { ExtendedGeometry, SearchSourceConfig } from '../search-types';

vi.mock('maplibre-gl', () => ({ Map: class {} }));
vi.mock('@/lib/map/highlight-utils', () => ({
    highlightFeature: vi.fn(),
    highlightFeatureCollection: vi.fn(),
    clearGraphics: vi.fn(),
}));
vi.mock('@/lib/map/utils', () => ({ zoomToFeature: vi.fn(), zoomToFeatures: vi.fn() }));

const config: SearchSourceConfig[] = [
    { type: 'parquet', parquetUrl: 'https://example.com/wells.parquet', displayField: 'name' },
    { type: 'postgREST', url: 'https://example.com/districts', displayField: 'district' },
];

const well: Feature<ExtendedGeometry, GeoJsonProperties> = {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-111.133, 40.936] },
    properties: { name: 'BINGHAM 1' },
};
// The same kind of payload PostgREST sends for mining districts: metres plus a crs member.
const district: Feature<ExtendedGeometry, GeoJsonProperties> = {
    type: 'Feature',
    geometry: {
        type: 'Point',
        coordinates: [-12467782.17, 4943549.06],
        crs: { type: 'name', properties: { name: 'EPSG:3857' } },
    },
    properties: { district: 'Bingham' },
};

describe('collection highlight across sources', () => {
    beforeEach(() => vi.clearAllMocks());

    it.each([
        ['degrees first', [well, district], 1],
        ['metres first', [district, well], 0],
    ])('puts every feature in WGS84 when sources use different CRSs (%s)', (_name, features, districtIndex) => {
        const map = new MapLibreMap({ container: 'map', style: '' });
        handleCollectionSelect({ type: 'FeatureCollection', features }, null, 0, config, map);

        const [highlighted, , crs] = vi.mocked(highlightFeatureCollection).mock.calls[0];
        expect(crs).toBe('EPSG:4326');
        expect(vi.mocked(zoomToFeatures).mock.calls[0][2]).toBe('EPSG:4326');
        expect(highlighted).toHaveLength(2);

        const moved = highlighted[districtIndex].geometry;
        if (moved?.type !== 'Point') throw new Error('expected a point');
        expect(moved.coordinates[0]).toBeCloseTo(-112, 2);
        expect(moved.coordinates[1]).toBeCloseTo(40.53, 1);
        expect(highlighted[1 - districtIndex].geometry).toEqual(well.geometry);
    });
});
