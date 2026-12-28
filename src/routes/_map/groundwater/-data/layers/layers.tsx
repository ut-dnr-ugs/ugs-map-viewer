import {
    GROUNDWATER_LOGS_BASE_URL,
} from "@/lib/constants";
import { LayerProps, PMTilesLayerProps } from "@/lib/types/mapping-types";
import { GroundwaterChartPreview } from "../../-components/groundwater-chart-preview";

// ============================================================================
// Groundwater Monitoring Portal Layers
//
// Both groundwater portal layers are now migrated to STAC PMTiles:
// 1. `gw_monitoring_locations` (Well & Spring Locations)
// 2. `gw_sites` (Groundwater Project Study Areas / Site Areas)
//
// Related tables are STAC assets on those items. Continuous transducer and spring
// flow readings use the warehouse's daily-mean summaries (`*_daily`); the full
// readings stay downloadable from the item.
// ============================================================================

// One formatter for every cell: building one per call cost seconds on a long table.
const utcDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC' });

/**
 * Format a date in UTC so date-only values don't roll back to the previous day
 * in timezones west of UTC.
 */
export const formatDate = (v: unknown): string => {
    if (v == null || v === '') return '—';
    const d = v instanceof Date ? v : new Date(typeof v === 'number' ? v : String(v));
    return Number.isNaN(d.getTime()) ? String(v) : utcDate.format(d);
};

const createLogLinkTransform = (label: string) => (value: unknown) => {
    if (!value || typeof value !== 'string') return [];
    const trimmed = value.trim();
    if (!trimmed) return [];
    const clean = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
    const href = clean.startsWith('http://') || clean.startsWith('https://')
        ? clean
        : `${GROUNDWATER_LOGS_BASE_URL}/${clean.split('/').map(encodeURIComponent).join('/')}`;
    return [{ label, href }];
};

// --- Well & Spring Locations (Point Monitoring Locations) ---
export const monitoringLocationsLayerName = 'gw_monitoring_locations';
export const monitoringLocationsTitle = 'Well & Spring Locations';
export const monitoringLocationsWMSTitle = monitoringLocationsTitle;

export const monitoringLocationsConfig: PMTilesLayerProps = {
    type: 'pmtiles',
    stacItemId: monitoringLocationsLayerName,
    pmtilesUrl: '',
    sourceLayer: monitoringLocationsLayerName,
    title: monitoringLocationsTitle,
    opacity: 1,
    visible: true,
    sourceAgency: 'Utah Geological Survey',
    sourceUrl: 'https://gwportal.geology.utah.gov/',
    sublayers: [
        {
            name: monitoringLocationsLayerName,
            popupEnabled: true,
            queryable: true,
            popupFields: {
                'Location Name': { field: 'locationname', type: 'string' },
                'Location ID': { field: 'locationid', type: 'string' },
                'Location Type': { field: 'locationtype', type: 'string' },
                'Well Type': { field: 'welltype', type: 'string' },
                'Aquifer Name': { field: 'aquifername', type: 'string' },
                'National Aquifer': { field: 'nationalaquifer', type: 'string' },
                'Well Depth': { field: 'welldepth', type: 'number', unit: ' ft' },
                'Altitude / Elevation': { field: 'verticalmeasure', type: 'number', unit: ' ft' },
                'Network Name': { field: 'wlnetworkname', type: 'string' },
                'County': { field: 'county', type: 'string' },
                'State': { field: 'state', type: 'string' },
                'Quadrangle': { field: 'quad_name', type: 'string' },
                'Description': { field: 'locationdesc', type: 'string' },
                'WIN': { field: 'win', type: 'number' },
                'USGS ID': { field: 'usgs_id', type: 'string' },
                'Water Right': { field: 'wrnum', type: 'string' },
                'Geophysical Log': { field: 'linkgeophysicallog', type: 'string' },
                'Lithologic Log': { field: 'linklithologiclog', type: 'string' },
                'Development Log': { field: 'linkdevelopmentlog', type: 'string' },
            },
            linkFields: {
                linkgeophysicallog: {
                    transform: createLogLinkTransform('Geophysical Log'),
                },
                linklithologiclog: {
                    transform: createLogLinkTransform('Lithologic Log'),
                },
                linkdevelopmentlog: {
                    transform: createLogLinkTransform('Development Log'),
                },
            },
            relatedTables: [
                {
                    fieldLabel: 'Water Level Hydrograph',
                    displayAs: 'chart',
                    icon: 'chart',
                    collapsible: true,
                    customRender: ({ feature }) => (
                        <GroundwaterChartPreview feature={feature} />
                    ),
                },
                {
                    fieldLabel: 'Transducer Readings (daily mean)',
                    stacAsset: 'gw_reading_daily',
                    displayAs: 'table',
                    displayFields: [
                        { field: 'readingdate', label: 'Date', transform: formatDate },
                        { field: 'waterelevation', label: 'Water Elev (ft)', format: 'number' },
                        { field: 'measureddtw', label: 'Depth to Water (ft)', format: 'number' },
                        { field: 'conductivity', label: 'Conductivity (µS/cm)', format: 'number' },
                        { field: 'temperature', label: 'Temperature (°C)', format: 'number' },
                        { field: 'n_records', label: 'Readings' },
                    ],
                    sortBy: 'readingdate',
                    sortDirection: 'desc',
                },
                {
                    fieldLabel: 'Water Level Measurements',
                    stacAsset: 'gw_manualdata',
                    displayAs: 'table',
                    displayFields: [
                        { field: 'readingdate', label: 'Date', transform: formatDate },
                        { field: 'waterelevation', label: 'Water Elev (ft)', format: 'number' },
                        { field: 'dtwbelowcasing', label: 'Depth to Water (ft)', format: 'number' },
                        { field: 'conductivity', label: 'Conductivity (µS/cm)', format: 'number' },
                        { field: 'datastatus', label: 'Status' },
                        { field: 'measureby', label: 'Measured By' },
                    ],
                    sortBy: 'readingdate',
                    sortDirection: 'desc',
                },
                {
                    fieldLabel: 'Spring Discharge (daily mean)',
                    stacAsset: 'gw_flow_daily',
                    displayAs: 'table',
                    displayFields: [
                        { field: 'flowdate', label: 'Date', transform: formatDate },
                        { field: 'discharge', label: 'Discharge', format: 'number' },
                        { field: 'n_records', label: 'Readings' },
                    ],
                    sortBy: 'flowdate',
                    sortDirection: 'desc',
                },
                {
                    fieldLabel: 'Lithology',
                    stacAsset: 'gw_lithology',
                    displayAs: 'table',
                    displayFields: [
                        { field: 'lithologydepthfrom', label: 'From (ft)', format: 'number' },
                        { field: 'lithologydepthto', label: 'To (ft)', format: 'number' },
                        { field: 'lithologydescription', label: 'Description' },
                        { field: 'observationmethod', label: 'Observation Method' },
                    ],
                    sortBy: 'lithologydepthfrom',
                    sortDirection: 'asc',
                },
                {
                    fieldLabel: 'Field Notes',
                    stacAsset: 'gw_notes',
                    displayAs: 'outline',
                    displayFields: [
                        { field: 'datetime', label: 'Date', transform: formatDate },
                        { field: 'note', label: 'Note' },
                    ],
                    sortBy: 'datetime',
                    sortDirection: 'desc',
                },
            ],
        },
    ],
};

export const monitoringLocationsWMSConfig = monitoringLocationsConfig;

// --- Site Areas (Groundwater Project Study Areas / Basins) ---
export const siteAreasLayerName = 'gw_sites';
export const siteAreasTitle = 'Site Areas';

export const siteAreasConfig: PMTilesLayerProps = {
    type: 'pmtiles',
    stacItemId: siteAreasLayerName,
    pmtilesUrl: '',
    sourceLayer: siteAreasLayerName,
    title: siteAreasTitle,
    opacity: 0.7,
    visible: true,
    sourceAgency: 'Utah Geological Survey',
    sourceUrl: 'https://gwportal.geology.utah.gov/',
    sublayers: [
        {
            name: siteAreasLayerName,
            popupEnabled: true,
            queryable: true,
            popupFields: {
                'Site Name': { field: 'name', type: 'string' },
                'Total Wells': { field: 'totalwellnumber', type: 'number' },
                'Description': { field: 'sitedescription', type: 'string' },
                'Point of Diversion (POD)': { field: 'pod', type: 'string' },
                'Notes': { field: 'notes', type: 'string' },
                'Additional Information': { field: 'linkadditionalinfo', type: 'string' },
            },
            linkFields: {
                linkadditionalinfo: {
                    transform: (value: unknown) => {
                        if (!value || typeof value !== 'string') return [];
                        const trimmed = value.trim();
                        if (!trimmed) return [];
                        const href = trimmed.startsWith('http://') || trimmed.startsWith('https://')
                            ? trimmed
                            : `https://${trimmed.startsWith('/') ? trimmed.slice(1) : trimmed}`;
                        return [{ label: 'Additional Information', href }];
                    },
                },
            },
            relatedTables: [
                {
                    fieldLabel: 'Site Notes',
                    stacAsset: 'gw_notes',
                    displayAs: 'outline',
                    displayFields: [
                        { field: 'datetime', label: 'Date', transform: formatDate },
                        { field: 'note', label: 'Note' },
                    ],
                    sortBy: 'datetime',
                    sortDirection: 'desc',
                },
            ],
        },
    ],
};

export const siteAreasWMSConfig = siteAreasConfig;

const layersConfig: LayerProps[] = [
    monitoringLocationsConfig,
    siteAreasConfig,
];

export default layersConfig;
