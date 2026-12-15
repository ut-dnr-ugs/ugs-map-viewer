import { describe, it, expect, vi, afterEach } from 'vitest';
import layersConfig, {
    monitoringLocationsTitle,
    monitoringLocationsWMSTitle,
    monitoringLocationsLayerName,
    siteAreasTitle,
    siteAreasLayerName,
    formatDate,
} from '../layers';
import type { PMTilesLayerProps } from '@/lib/types/mapping-types';
import { resolveStacLayerTree } from '@/lib/map/stac/stac-layer';
import { isPMTilesLayer } from '@/lib/map/layer-utils';

describe('groundwater layer configuration', () => {
    describe('formatDate helper', () => {
        it('formats valid ISO dates in UTC without local day shift', () => {
            expect(formatDate('2023-10-27')).toBe(new Date('2023-10-27').toLocaleDateString(undefined, { timeZone: 'UTC' }));
            expect(formatDate('2009-06-10T00:00:00')).toBe(new Date('2009-06-10T00:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC' }));
        });

        it('returns placeholder for null, undefined, or empty string', () => {
            expect(formatDate(null)).toBe('—');
            expect(formatDate(undefined)).toBe('—');
            expect(formatDate('')).toBe('—');
        });

        it('returns original string if value is not a valid date', () => {
            expect(formatDate('invalid-date')).toBe('invalid-date');
        });
    });

    it('contains both monitoring locations and site areas layers', () => {
        expect(layersConfig).toHaveLength(2);
        const titles = layersConfig.map(l => l.title);
        expect(titles).toContain(monitoringLocationsWMSTitle);
        expect(titles).toContain(siteAreasTitle);
    });

    describe('Well & Spring Locations layer', () => {
        const locationsLayer = layersConfig.find(
            (l): l is PMTilesLayerProps => l.type === 'pmtiles' && l.title === monitoringLocationsTitle
        );

        it('is configured as PMTiles backed by STAC item gw_monitoring_locations', () => {
            expect(locationsLayer).toBeDefined();
            expect(locationsLayer?.type).toBe('pmtiles');
            expect(locationsLayer?.stacItemId).toBe(monitoringLocationsLayerName);
            expect(locationsLayer?.sourceLayer).toBe(monitoringLocationsLayerName);
            expect(locationsLayer?.stacItemId).toBe('gw_monitoring_locations');
            const sublayer = locationsLayer?.sublayers?.[0];
            expect(sublayer?.name).toBe(monitoringLocationsLayerName);
        });

        it('has popups, link fields, and related tables configured', () => {
            const sublayer = locationsLayer?.sublayers?.[0];
            expect(sublayer?.popupEnabled).toBe(true);
            expect(sublayer?.queryable).toBe(true);
            expect(sublayer?.popupFields?.['Location Name']?.field).toBe('locationname');
            expect(sublayer?.popupFields?.['Location ID']?.field).toBe('locationid');

            const linkFields = sublayer?.linkFields;
            expect(linkFields).toBeDefined();
            expect(linkFields?.linkgeophysicallog).toBeDefined();
            expect(linkFields?.linklithologiclog).toBeDefined();
            expect(linkFields?.linkdevelopmentlog).toBeDefined();
            const geoRes = linkFields?.linkgeophysicallog?.transform?.('geophysical_logs/PW12-multi.pdf', {});
            expect(geoRes?.[0]?.href).toContain('groundwater/logs/geophysical_logs/PW12-multi.pdf');
            expect(linkFields?.linkgeophysicallog?.transform?.(null, {})).toEqual([]);
            expect(linkFields?.linkgeophysicallog?.transform?.('', {})).toEqual([]);

            const related = sublayer?.relatedTables;
            expect(related).toBeDefined();
            expect(related).toHaveLength(3);

            // Field Notes
            expect(related?.[0]?.fieldLabel).toBe('Field Notes');
            expect(related?.[0]?.stacAsset).toBe('gw_notes');
            expect(related?.[0]?.displayAs).toBe('outline');

            // Lithology
            expect(related?.[1]?.fieldLabel).toBe('Lithology');
            expect(related?.[1]?.stacAsset).toBe('gw_lithology');
            expect(related?.[1]?.displayAs).toBe('table');

            // Water Level Hydrograph preview
            expect(related?.[2]?.fieldLabel).toBe('Water Level Hydrograph');
            expect(related?.[2]?.displayAs).toBe('chart');
            expect(related?.[2]?.icon).toBe('chart');
            expect(related?.[2]?.collapsible).toBe(true);
            expect(typeof related?.[2]?.customRender).toBe('function');
        });
    });

    describe('Site Areas layer', () => {
        const siteAreasLayer = layersConfig.find(
            (l): l is PMTilesLayerProps => l.type === 'pmtiles' && l.title === siteAreasTitle
        );

        it('is configured as PMTiles backed by STAC item gw_sites with notes related table', () => {
            expect(siteAreasLayer).toBeDefined();
            expect(siteAreasLayer?.type).toBe('pmtiles');
            expect(siteAreasLayer?.stacItemId).toBe(siteAreasLayerName);
            expect(siteAreasLayer?.sourceLayer).toBe(siteAreasLayerName);
            expect(siteAreasLayer?.stacItemId).toBe('gw_sites');
            const sublayer = siteAreasLayer?.sublayers?.[0];
            expect(sublayer?.name).toBe(siteAreasLayerName);

            const related = sublayer?.relatedTables;
            expect(related).toBeDefined();
            expect(related).toHaveLength(1);
            expect(related?.[0]?.fieldLabel).toBe('Site Notes');
            expect(related?.[0]?.stacAsset).toBe('gw_notes');
            expect(related?.[0]?.displayAs).toBe('outline');
        });

        it('has popup fields and link fields configured with site notes related table', () => {
            const sublayer = siteAreasLayer?.sublayers?.[0];
            expect(sublayer?.popupEnabled).toBe(true);
            expect(sublayer?.popupFields?.['Site Name']?.field).toBe('name');

            const linkFields = sublayer?.linkFields;
            expect(linkFields).toBeDefined();
            expect(linkFields?.linkadditionalinfo).toBeDefined();
            const addRes = linkFields?.linkadditionalinfo?.transform?.('geology.utah.gov/online/pi/pi-88.pdf', {});
            expect(addRes?.[0]?.href).toBe('https://geology.utah.gov/online/pi/pi-88.pdf');
            expect(linkFields?.linkadditionalinfo?.transform?.(null, {})).toEqual([]);
            expect(linkFields?.linkadditionalinfo?.transform?.('', {})).toEqual([]);
        });
    });

    describe('STAC related table resolution', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('resolves gw_notes and gw_lithology related tables via resolveStacLayerTree', async () => {
            const indexJson = {
                type: 'FeatureCollection',
                collection: 'ugs-serving-topics',
                count: 2,
                items: [
                    {
                        id: 'gw_monitoring_locations',
                        properties: { 'ugs:dbt_schema': 'gwportal' },
                        assets: {
                            pmtiles: { href: 'https://cdn/gw_monitoring_locations.pmtiles', roles: ['visual'] },
                            gw_notes: { href: 'https://cdn/gw_notes.parquet', roles: ['data', 'related'] },
                            gw_lithology: { href: 'https://cdn/gw_lithology.parquet', roles: ['data', 'related'] },
                        },
                        partial: true,
                    },
                    {
                        id: 'gw_sites',
                        properties: { 'ugs:dbt_schema': 'gwportal' },
                        assets: {
                            pmtiles: { href: 'https://cdn/gw_sites.pmtiles', roles: ['visual'] },
                            gw_notes: { href: 'https://cdn/gw_sites_notes.parquet', roles: ['data', 'related'] },
                        },
                        partial: true,
                    },
                ],
            };

            const fullLocations = {
                id: 'gw_monitoring_locations',
                properties: { 'ugs:dbt_schema': 'gwportal' },
                assets: {
                    pmtiles: { href: 'https://cdn/gw_monitoring_locations.pmtiles', roles: ['visual'] },
                    gw_notes: {
                        href: 'https://cdn/gw_notes.parquet',
                        roles: ['data', 'related'],
                        'ugs:foreign_keys': [{ fields: ['monitoring_locationid'], reference: { resource: 'gw_monitoring_locations', fields: ['locationid'] } }],
                    },
                    gw_lithology: {
                        href: 'https://cdn/gw_lithology.parquet',
                        roles: ['data', 'related'],
                        'ugs:foreign_keys': [{ fields: ['monitoring_locationid'], reference: { resource: 'gw_monitoring_locations', fields: ['locationid'] } }],
                    },
                },
            };

            const fullSites = {
                id: 'gw_sites',
                properties: { 'ugs:dbt_schema': 'gwportal' },
                assets: {
                    pmtiles: { href: 'https://cdn/gw_sites.pmtiles', roles: ['visual'] },
                    gw_notes: {
                        href: 'https://cdn/gw_sites_notes.parquet',
                        roles: ['data', 'related'],
                        'ugs:foreign_keys': [{ fields: ['siteid'], reference: { resource: 'gw_sites', fields: ['siteid'] } }],
                    },
                },
            };

            vi.stubGlobal('fetch', vi.fn((url: string) => {
                let data: unknown = indexJson;
                if (url.includes('gw_monitoring_locations.json')) data = fullLocations;
                else if (url.includes('gw_sites.json')) data = fullSites;
                return Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(data),
                } as Response);
            }));

            const resolved = await resolveStacLayerTree(layersConfig);
            expect(resolved).toHaveLength(2);

            const [locationsRes, sitesRes] = resolved;
            expect(isPMTilesLayer(locationsRes)).toBe(true);
            expect(isPMTilesLayer(sitesRes)).toBe(true);

            // Verify monitoring locations related tables
            const locRelated = (locationsRes as PMTilesLayerProps).sublayers?.[0]?.relatedTables;
            expect(locRelated).toBeDefined();
            expect(locRelated).toHaveLength(3);

            // Field Notes resolved
            expect(locRelated?.[0]?.fieldLabel).toBe('Field Notes');
            expect(locRelated?.[0]?.url).toBe('https://cdn/gw_notes.parquet');
            expect(locRelated?.[0]?.fetchMode).toBe('parquet');
            expect(locRelated?.[0]?.matchingField).toBe('monitoring_locationid');
            expect(locRelated?.[0]?.targetField).toBe('locationid');

            // Lithology resolved
            expect(locRelated?.[1]?.fieldLabel).toBe('Lithology');
            expect(locRelated?.[1]?.url).toBe('https://cdn/gw_lithology.parquet');
            expect(locRelated?.[1]?.fetchMode).toBe('parquet');
            expect(locRelated?.[1]?.matchingField).toBe('monitoring_locationid');
            expect(locRelated?.[1]?.targetField).toBe('locationid');

            // Water Level Hydrograph chart preview unchanged
            expect(locRelated?.[2]?.fieldLabel).toBe('Water Level Hydrograph');
            expect(locRelated?.[2]?.displayAs).toBe('chart');

            // Verify site areas related tables
            const siteRelated = (sitesRes as PMTilesLayerProps).sublayers?.[0]?.relatedTables;
            expect(siteRelated).toBeDefined();
            expect(siteRelated).toHaveLength(1);
            expect(siteRelated?.[0]?.fieldLabel).toBe('Site Notes');
            expect(siteRelated?.[0]?.url).toBe('https://cdn/gw_sites_notes.parquet');
            expect(siteRelated?.[0]?.fetchMode).toBe('parquet');
            expect(siteRelated?.[0]?.matchingField).toBe('siteid');
            expect(siteRelated?.[0]?.targetField).toBe('siteid');
        });
    });
});
