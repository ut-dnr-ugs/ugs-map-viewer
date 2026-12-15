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
// NOTE: Related tables are detached until all related tables are ingested into
// the UGS data warehouse lakehouse.
// ============================================================================

/**
 * Format a date string in UTC so date-only strings don't roll back to the
 * previous day in timezones west of UTC.
 */
export const formatDate = (v: unknown): string => {
    if (!v) return '—';
    const d = new Date(String(v));
    return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(undefined, { timeZone: 'UTC' });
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
                {
                    fieldLabel: 'Lithology',
                    stacAsset: 'gw_lithology',
                    displayAs: 'table',
                    displayFields: [
                        { field: 'lithologydepthfrom', label: 'From (ft)', format: 'number' },
                        { field: 'lithologydepthto', label: 'To (ft)', format: 'number' },
                        { field: 'lithologydescription', label: 'Description' },
                        { field: 'observationmethod', label: 'Method' },
                    ],
                    sortBy: 'lithologydepthfrom',
                    sortDirection: 'asc',
                },
                {
                    fieldLabel: 'Water Level Hydrograph',
                    displayAs: 'chart',
                    icon: 'chart',
                    collapsible: true,
                    customRender: ({ feature }) => (
                        <GroundwaterChartPreview feature={feature} />
                    ),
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
