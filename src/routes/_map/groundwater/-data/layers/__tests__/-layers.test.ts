import { describe, it, expect } from 'vitest';
import layersConfig, {
    monitoringLocationsTitle,
    monitoringLocationsWMSTitle,
    monitoringLocationsLayerName,
    siteAreasTitle,
    siteAreasLayerName,
    formatDate,
} from '../layers';
import type { PMTilesLayerProps } from '@/lib/types/mapping-types';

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

        it('formats epoch milliseconds and ISO timestamps from parquet', () => {
            expect(formatDate(Date.UTC(2023, 1, 4))).toBe(new Date('2023-02-04').toLocaleDateString(undefined, { timeZone: 'UTC' }));
            expect(formatDate('2023-02-04T00:00:00.000Z')).toBe(new Date('2023-02-04').toLocaleDateString(undefined, { timeZone: 'UTC' }));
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

        it('has popups, link fields, the chart, and the STAC related tables configured', () => {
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
        });
    });

    describe('Site Areas layer', () => {
        const siteAreasLayer = layersConfig.find(
            (l): l is PMTilesLayerProps => l.type === 'pmtiles' && l.title === siteAreasTitle
        );

        it('is configured as PMTiles backed by STAC item gw_sites', () => {
            expect(siteAreasLayer).toBeDefined();
            expect(siteAreasLayer?.type).toBe('pmtiles');
            expect(siteAreasLayer?.stacItemId).toBe(siteAreasLayerName);
            expect(siteAreasLayer?.sourceLayer).toBe(siteAreasLayerName);
            expect(siteAreasLayer?.stacItemId).toBe('gw_sites');
            const sublayer = siteAreasLayer?.sublayers?.[0];
            expect(sublayer?.name).toBe(siteAreasLayerName);
        });

        it('has popup fields, link fields, and site notes configured', () => {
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

            expect(sublayer?.relatedTables?.map(r => r.stacAsset)).toEqual(['gw_notes']);
        });
    });
});
