import { defaultMasqueradeConfig, type SearchSourceConfig } from '@/components/sidebar/filter/search-combobox';
import { PROD_POSTGREST_URL, parquetUrl } from '@/lib/constants';
import { ucrcWellsWMSTitle } from '@/routes/_map/-shared/layers/ucrc-wells';
import {
    metalMiningDistrictsTitle,
    seamlessGeolunitsWMSTitle,
    sectionsTitle,
    wellWithTopsTitle,
} from './layers/layers';

export const subsurfaceSearchConfig: SearchSourceConfig[] = [
    {
        type: 'parquet',
        parquetUrl: parquetUrl('enmin_ucrc_wells'),
        sourceName: 'UCRC Collection',
        layerName: ucrcWellsWMSTitle,
        displayField: 'well_name',
        secondaryDisplayField: 'uwi',
        idField: 'uwi',
        params: { targetFields: ['uwi', 'well_name'] },
    },
    defaultMasqueradeConfig,
    {
        type: 'parquet',
        parquetUrl: parquetUrl('enmin_plss_sections'),
        sourceName: 'Utah Township, Range & Section',
        layerName: sectionsTitle,
        displayField: 'label',
        secondaryDisplayField: 'section',
        idField: 'frstdivid',
        params: {
            targetFields: ['label', 'section'],
        },
    },
    {
        type: 'parquet',
        parquetUrl: parquetUrl('enmin_ccs_wells_formation'),
        sourceName: 'Wells Database',
        layerName: wellWithTopsTitle,
        displayField: 'api',
        secondaryDisplayField: 'wellname',
        idField: 'api',
        params: {
            targetFields: ['api', 'wellname', 'operator'],
        },
    },
    {
        type: 'postgREST',
        url: `${PROD_POSTGREST_URL}/metalmineralapp_mining_districts`,
        sourceName: 'Mining Districts',
        layerName: metalMiningDistrictsTitle,
        displayField: 'district',
        secondaryDisplayField: 'commodity',
        params: {
            targetFields: ['commodity', 'district'],
            select: 'commodity,district,type,shape',
        },
        headers: {
            'Accept-Profile': 'emp',
            'Accept': 'application/geo+json',
        },
    },
    {
        type: 'postgREST',
        url: PROD_POSTGREST_URL,
        functionName: 'search_geologic_units',
        searchTerm: 'search_term',
        functionParams: { search_scale: 'small' },
        sourceName: 'Geologic Units',
        layerName: seamlessGeolunitsWMSTitle,
        displayField: 'unit_label',
        params: { select: 'unit_label,match_type' },
        groupByField: 'match_type',
        groupLabels: {
            name: 'Name Matches',
            symbol: 'Symbol Matches',
            description: 'Description Matches',
        },
        headers: {
            'Accept-Profile': 'mapping',
        },
    },
];
