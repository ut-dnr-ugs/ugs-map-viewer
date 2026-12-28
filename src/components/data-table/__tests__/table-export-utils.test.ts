import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RelatedTable } from '@/lib/types/mapping-types';
import { exportTableData } from '../table-export-utils';

const downloads = vi.hoisted(() => ({
    zip: null as { files: Record<string, string>; filename: string } | null,
    csv: null as { content: string; filename: string } | null,
}));

vi.mock('@/lib/download-utils', async (real) => ({
    ...await real<typeof import('@/lib/download-utils')>(),
    downloadZip: (files: Record<string, string>, filename: string) => {
        downloads.zip = { files, filename };
    },
    downloadCsvString: (content: string, filename: string) => {
        downloads.csv = { content, filename };
    },
}));

beforeEach(() => {
    downloads.zip = null;
    downloads.csv = null;
});

describe('exportTableData', () => {
    it('skips chart-only related entries and keys main.csv by the first data table targetField', () => {
        const chartEntry: RelatedTable = {
            fieldLabel: 'Water Level Hydrograph',
            displayAs: 'chart',
        };
        const dataTable: RelatedTable = {
            fieldLabel: 'Water Level Measurements',
            targetField: 'locationid',
            matchingField: 'locationid',
            displayAs: 'table',
            displayFields: [{ field: 'waterelevation', label: 'Water Elev (ft)' }],
        };

        exportTableData({
            format: 'csv',
            layerTitle: 'Well & Spring Locations',
            columnConfigs: [{ id: 'locationname', field: 'locationname', label: 'Location Name' }],
            dataToExport: [{
                id: 'row-1',
                layerTitle: 'Well & Spring Locations',
                properties: { locationid: 'LOC-42', locationname: 'Test Well' },
                feature: {
                    id: 'feature-999',
                    type: 'Feature',
                    namespace: 'gw_monitoring_locations',
                    geometry: { type: 'Point', coordinates: [-111.9, 40.7] },
                    properties: { locationid: 'LOC-42', locationname: 'Test Well' },
                },
                sourceCRS: 'EPSG:4326',
            }],
            relatedTables: [chartEntry, dataTable],
            relatedDataMaps: [
                new Map(),
                new Map([['LOC-42', [{ locationid: 'LOC-42', waterelevation: 4512 }]]]),
            ],
            includeRelated: true,
        });

        expect(downloads.zip).not.toBeNull();
        expect(Object.keys(downloads.zip!.files)).toEqual([
            'main.csv',
            'related-water-level-measurements.csv',
        ]);
        expect(downloads.zip!.files['main.csv']).toContain('LOC-42');
        expect(downloads.zip!.files['main.csv']).not.toContain('feature-999');
        expect(downloads.zip!.files['related-water-level-measurements.csv']).toContain('LOC-42');
        expect(downloads.zip!.files['related-water-level-measurements.csv']).toContain('4512');
    });

    it('downloads a plain CSV when the only related entries are chart-only', () => {
        exportTableData({
            format: 'csv',
            layerTitle: 'Wells',
            columnConfigs: [{ id: 'locationname', field: 'locationname', label: 'Location Name' }],
            dataToExport: [{
                id: 'row-1',
                layerTitle: 'Wells',
                properties: { locationname: 'Test Well' },
                feature: {
                    id: 'feature-1',
                    type: 'Feature',
                    namespace: 'gw_monitoring_locations',
                    geometry: { type: 'Point', coordinates: [-111.9, 40.7] },
                    properties: { locationname: 'Test Well' },
                },
                sourceCRS: 'EPSG:4326',
            }],
            relatedTables: [{ fieldLabel: 'Water Level Hydrograph', displayAs: 'chart' }],
            relatedDataMaps: [new Map()],
            includeRelated: true,
        });

        expect(downloads.zip).toBeNull();
        expect(downloads.csv).not.toBeNull();
        expect(downloads.csv!.content).not.toContain('_feature_key');
    });
});
