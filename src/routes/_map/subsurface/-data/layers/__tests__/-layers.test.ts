import { describe, it, expect } from 'vitest';
import { isValidElement } from 'react';
import layersConfig, {
    formatLasValue,
    wellWithTopsLayerName,
    wellWithTopsTitle,
} from '../layers';
import { subsurfaceSearchConfig } from '../../search-config';
import { parquetUrl } from '@/lib/constants';
import type {
    GroupLayerProps,
    LayerProps,
    PMTilesLayerProps,
    WMSLayerProps,
} from '@/lib/types/mapping-types';

function isGroupLayer(layer: LayerProps): layer is GroupLayerProps {
    return layer.type === 'group';
}

function isPMTilesLayer(layer: LayerProps): layer is PMTilesLayerProps {
    return layer.type === 'pmtiles';
}

function isWMSLayer(layer: LayerProps): layer is WMSLayerProps {
    return layer.type === 'wms';
}

function flattenLeaves(layers: LayerProps[]): LayerProps[] {
    const out: LayerProps[] = [];
    for (const layer of layers) {
        if (isGroupLayer(layer) && layer.layers) {
            out.push(...flattenLeaves(layer.layers));
        } else {
            out.push(layer);
        }
    }
    return out;
}

describe('subsurface Oil and Gas Wells warehouse layer', () => {
    const leaves = flattenLeaves(layersConfig);
    const otherSubsurfaceGroup = layersConfig.find(
        (layer): layer is GroupLayerProps =>
            isGroupLayer(layer) && layer.title === 'Other Subsurface Data'
    );
    const wellsLayer = otherSubsurfaceGroup?.layers?.find(
        (layer): layer is PMTilesLayerProps =>
            isPMTilesLayer(layer) && layer.title === 'Oil and Gas Wells'
    );

    it('removes the legacy GeoServer WMS wellswithtops_hascore layer', () => {
        const legacyWms = leaves.find(
            (layer) =>
                isWMSLayer(layer) &&
                layer.sublayers?.some((sub) => sub.name?.includes('wellswithtops_hascore'))
        );
        expect(legacyWms).toBeUndefined();
    });

    it('configures Oil and Gas Wells as a STAC PMTiles layer backed by enmin_ccs_wells_formation', () => {
        expect(wellWithTopsLayerName).toBe('enmin_ccs_wells_formation');
        expect(wellWithTopsTitle).toBe('Oil and Gas Wells');

        expect(wellsLayer).toBeDefined();
        expect(wellsLayer?.type).toBe('pmtiles');
        expect(wellsLayer?.stacItemId).toBe('enmin_ccs_wells_formation');
        expect(wellsLayer?.sourceLayer).toBe('enmin_ccs_wells_formation');
        expect(wellsLayer?.pmtilesUrl).toBe('');
        expect(wellsLayer?.title).toBe('Oil and Gas Wells');
        expect(wellsLayer?.formerTitles).toEqual([
            'Oil and Gas Wells (Source: Utah Division of Oil, Gas & Mining)',
        ]);
        expect(wellsLayer?.visible).toBe(false);
        expect(wellsLayer?.opacity).toBe(0.8);
        expect(wellsLayer?.sourceAgency).toBe('Utah Division of Oil, Gas & Mining');
        expect(wellsLayer?.sourceUrl).toBe('https://gis.utah.gov/products/sgid/energy/oil-gas-wells/');
    });

    it('preserves well popup fields and disclaimer copy', () => {
        const sublayer = wellsLayer?.sublayers?.[0];
        expect(sublayer?.name).toBe('enmin_ccs_wells_formation');
        expect(sublayer?.queryable).toBe(true);
        expect(sublayer?.popupEnabled).toBe(false);
        expect(sublayer?.popupFields?.['API']).toEqual({ field: 'api', type: 'string' });
        expect(sublayer?.popupFields?.['Well Name']).toEqual({ field: 'wellname', type: 'string' });

        const disclaimer = sublayer?.popupFields?.['Disclaimer'];
        expect(disclaimer?.type).toBe('custom');
        if (disclaimer?.type === 'custom') {
            expect(disclaimer.transform?.({})).toBe(
                'Formation top information and LAS file availability is provided as-is and may not be fully complete or accurate.'
            );
        }
    });

    it('configures Formation Tops and LAS File Information as STAC related tables without PostgREST URLs', () => {
        const relatedTables = wellsLayer?.sublayers?.[0]?.relatedTables ?? [];
        expect(relatedTables).toHaveLength(2);

        const formationTops = relatedTables.find((rt) => rt.fieldLabel === 'Formation Tops');
        expect(formationTops).toBeDefined();
        expect(formationTops?.stacAsset).toBe('enmin_ccs_wells_formationdepths');
        expect(formationTops?.matchingField).toBe('api');
        expect(formationTops?.targetField).toBe('api');
        expect(formationTops?.url).toBeUndefined();
        expect(formationTops?.headers).toBeUndefined();
        expect(formationTops?.sortBy).toBe('formation_depth');
        expect(formationTops?.sortDirection).toBe('asc');
        expect(formationTops?.displayAs).toBe('table');

        const lasTable = relatedTables.find((rt) => rt.fieldLabel === 'LAS File Information');
        expect(lasTable).toBeDefined();
        expect(lasTable?.stacAsset).toBe('enmin_ccs_las');
        expect(lasTable?.matchingField).toBe('wells_formation_api');
        expect(lasTable?.targetField).toBe('api');
        expect(lasTable?.url).toBeUndefined();
        expect(lasTable?.headers).toBeUndefined();
        expect(lasTable?.displayAs).toBe('table');
    });

    it('handles null, undefined, empty, whitespace-only, and non-string values in LAS related table display transforms', () => {
        expect(formatLasValue('Gamma Ray')).toBe('Gamma Ray');
        expect(formatLasValue('')).toBe('No Data');
        expect(formatLasValue('   ')).toBe('No Data');
        expect(formatLasValue(null)).toBe('No Data');
        expect(formatLasValue(undefined)).toBe('No Data');
        expect(formatLasValue(123)).toBe('123');
        expect(formatLasValue(0)).toBe('0');

        const lasTable = wellsLayer?.sublayers?.[0]?.relatedTables?.find(
            (rt) => rt.fieldLabel === 'LAS File Information'
        );
        const fields = lasTable?.displayFields ?? [];

        for (const fieldName of [
            'display_description',
            'display_field_name',
            'display_well_status',
            'display_well_type',
        ]) {
            const field = fields.find((f) => f.field === fieldName);
            expect(field?.transform?.('Gamma Ray')).toBe('Gamma Ray');
            expect(field?.transform?.('')).toBe('No Data');
        }

        const sourceField = fields.find((f) => f.field === 'source');
        expect(isValidElement(sourceField?.transform?.('DOGM'))).toBe(true);
        expect(isValidElement(sourceField?.transform?.('UGS'))).toBe(true);
        expect(sourceField?.transform?.('Other Agency')).toBe('Other Agency');
        expect(sourceField?.transform?.('')).toBe('No Data');
    });

    it('searches Wells Database against warehouse GeoParquet instead of PostgREST', () => {
        const legacyPostgrest = subsurfaceSearchConfig.find(
            (source) =>
                source.type === 'postgREST' && source.url.includes('wellswithtops_hascore')
        );
        expect(legacyPostgrest).toBeUndefined();

        const wellsSearch = subsurfaceSearchConfig.find(
            (source) => source.sourceName === 'Wells Database'
        );
        expect(wellsSearch).toBeDefined();
        expect(wellsSearch?.type).toBe('parquet');
        if (wellsSearch?.type === 'parquet') {
            expect(wellsSearch.parquetUrl).toBe(parquetUrl('enmin_ccs_wells_formation'));
            expect(wellsSearch.layerName).toBe('Oil and Gas Wells');
            expect(wellsSearch.displayField).toBe('api');
            expect(wellsSearch.secondaryDisplayField).toBe('wellname');
            expect(wellsSearch.idField).toBe('api');
            expect(wellsSearch.params?.targetFields).toEqual(['api', 'wellname', 'operator']);
        }
    });
});
