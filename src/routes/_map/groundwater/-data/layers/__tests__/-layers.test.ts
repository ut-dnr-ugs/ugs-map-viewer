import { describe, it, expect, vi, afterEach } from 'vitest';
import layersConfig, {
    monitoringLocationsTitle,
    monitoringLocationsWMSTitle,
    monitoringLocationsLayerName,
    siteAreasTitle,
    siteAreasLayerName,
    formatDate,
    formatNoteDate,
} from '../layers';
import type { PMTilesLayerProps } from '@/lib/types/mapping-types';
import { resolveStacLayerTree } from '@/lib/map/stac/stac-layer';
import { isPMTilesLayer } from '@/lib/map/layer-utils';

describe('groundwater layer configuration', () => {
    describe('date formatting helpers', () => {
        it('formatDate formats dates as MM/DD/YYYY in UTC without local day shift', () => {
            expect(formatDate('2023-10-27')).toBe('10/27/2023');
            expect(formatDate('2009-06-10T00:00:00')).toBe('06/10/2009');
            expect(formatDate('2009-06-10T00:00:00Z')).toBe('06/10/2009');
            expect(formatDate(Date.UTC(2023, 1, 4))).toBe('02/04/2023');
            expect(formatDate('2023-02-04T00:00:00.000Z')).toBe('02/04/2023');
            expect(formatDate(null)).toBe('—');
            expect(formatDate(undefined)).toBe('—');
            expect(formatDate('')).toBe('—');
        });

        it('returns original string if value is not a valid date', () => {
            expect(formatDate('invalid-date')).toBe('invalid-date');
        });

        it('formatNoteDate returns plain UTC date string for midnight and date+time when time is present', () => {
            expect(formatNoteDate('2017-11-06')).toBe('11/06/2017');
            expect(formatNoteDate('2017-11-06T00:00:00')).toBe('11/06/2017');
            expect(formatNoteDate('2017-11-06T00:00:00Z')).toBe('11/06/2017');
            expect(formatNoteDate('2017-11-06T12:30:00Z')).toBe('11/06/2017, 12:30 PM');
            expect(formatNoteDate('2017-11-06 12:30:00')).toBe('11/06/2017, 12:30 PM');
            expect(formatNoteDate(null)).toBe('—');
            expect(formatNoteDate('')).toBe('—');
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

        it('has popups, link fields, the chart, and the STAC related tables configured', () => {
            const sublayer = locationsLayer?.sublayers?.[0];
            expect(sublayer?.popupEnabled).toBe(true);
            expect(sublayer?.queryable).toBe(true);
            expect(sublayer?.popupFields?.['Location Name']?.field).toBe('locationname');
            expect(sublayer?.popupFields?.['Location ID']?.field).toBe('locationid');
            expect(sublayer?.popupFields?.['Geophysical Log']?.hideLabel).toBe(true);
            expect(sublayer?.popupFields?.['Lithologic Log']?.hideLabel).toBe(true);
            expect(sublayer?.popupFields?.['Development Log']?.hideLabel).toBe(true);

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
            expect(related?.map(r => r.stacAsset ?? r.fieldLabel)).toEqual([
                'Water Level Hydrograph', 'gw_reading_daily', 'gw_manualdata', 'gw_flow_daily', 'gw_lithology', 'gw_notes',
            ]);
            // Join keys come from the asset's ugs:foreign_keys, not the config.
            expect(related?.some(r => r.stacAsset && (r.matchingField || r.targetField || r.url))).toBe(false);
            expect(related?.[0]?.fieldLabel).toBe('Water Level Hydrograph');
            expect(related?.[0]?.displayAs).toBe('chart');
            expect(related?.[0]?.icon).toBe('chart');
            expect(related?.[0]?.collapsible).toBe(true);
            expect(typeof related?.[0]?.customRender).toBe('function');
            expect(related?.[4]?.displayAs).toBe('table');
            expect(related?.[5]?.displayAs).toBe('table');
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
            expect(related?.[0]?.displayAs).toBe('table');
        });

        it('has popup fields, link fields, and site notes configured', () => {
            const sublayer = siteAreasLayer?.sublayers?.[0];
            expect(sublayer?.popupEnabled).toBe(true);
            expect(sublayer?.popupFields?.['Site Name']?.field).toBe('name');
            expect(sublayer?.popupFields?.['Additional Information']?.hideLabel).toBe(true);

            const linkFields = sublayer?.linkFields;
            expect(linkFields).toBeDefined();
            expect(linkFields?.linkadditionalinfo).toBeDefined();
            const addRes = linkFields?.linkadditionalinfo?.transform?.('geology.utah.gov/online/pi/pi-88.pdf', {});
            expect(addRes?.[0]?.href).toBe('https://geology.utah.gov/online/pi/pi-88.pdf');
            expect(linkFields?.linkadditionalinfo?.transform?.(null, {})).toEqual([]);
            expect(linkFields?.linkadditionalinfo?.transform?.('', {})).toEqual([]);

            expect(sublayer?.relatedTables?.map(r => r.stacAsset)).toEqual(['gw_notes']);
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
                const data = url.includes('gw_monitoring_locations.json')
                    ? fullLocations
                    : url.includes('gw_sites.json')
                        ? fullSites
                        : indexJson;
                return Promise.resolve(new Response(JSON.stringify(data), {
                    status: 200,
                    headers: { 'Content-Type': 'application/json' },
                }));
            }));

            const resolved = await resolveStacLayerTree(layersConfig);
            expect(resolved).toHaveLength(2);

            const [locationsRes, sitesRes] = resolved;
            expect(isPMTilesLayer(locationsRes)).toBe(true);
            expect(isPMTilesLayer(sitesRes)).toBe(true);
            if (!isPMTilesLayer(locationsRes) || !isPMTilesLayer(sitesRes)) {
                throw new Error('Expected resolved groundwater layers to be PMTilesLayerProps');
            }

            const locRelated = locationsRes.sublayers?.[0]?.relatedTables;
            expect(locRelated).toBeDefined();
            expect(locRelated).toHaveLength(3);

            const fieldNotes = locRelated?.find(r => r.fieldLabel === 'Field Notes');
            expect(fieldNotes?.url).toBe('https://cdn/gw_notes.parquet');
            expect(fieldNotes?.fetchMode).toBe('parquet');
            expect(fieldNotes?.matchingField).toBe('monitoring_locationid');
            expect(fieldNotes?.targetField).toBe('locationid');

            const lithology = locRelated?.find(r => r.fieldLabel === 'Lithology');
            expect(lithology?.url).toBe('https://cdn/gw_lithology.parquet');
            expect(lithology?.fetchMode).toBe('parquet');
            expect(lithology?.matchingField).toBe('monitoring_locationid');
            expect(lithology?.targetField).toBe('locationid');

            const siteRelated = sitesRes.sublayers?.[0]?.relatedTables;
            expect(siteRelated).toHaveLength(1);
            expect(siteRelated?.[0]?.fieldLabel).toBe('Site Notes');
            expect(siteRelated?.[0]?.url).toBe('https://cdn/gw_sites_notes.parquet');
            expect(siteRelated?.[0]?.matchingField).toBe('siteid');
            expect(siteRelated?.[0]?.targetField).toBe('siteid');
        });
    });
});
