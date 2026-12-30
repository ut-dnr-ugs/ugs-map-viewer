import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parquetRowsByValues } from '@/lib/parquet-rows';
import { buildCSV, downloadCsvString, sanitizeFilename } from '@/lib/download-utils';
import { TimeSeriesChart, type TimeSeriesDataPoint, type ChartMetricOption } from '@/components/charts/time-series-chart';
import type { Feature, Geometry, GeoJsonProperties } from 'geojson';

const MANUAL_PARQUET_URL = 'https://maps-assets.geology.utah.gov/warehouse/geoparquet/gw_monitoring_locations/related/gw_manualdata.parquet';
const FLOW_PARQUET_URL = 'https://maps-assets.geology.utah.gov/warehouse/geoparquet/gw_monitoring_locations/related/gw_flow.parquet';

interface GroundwaterChartPreviewProps {
    feature?: Feature<Geometry, GeoJsonProperties>;
}

function parseDateValue(v: unknown): Date | null {
    if (v == null || v === '') return null;
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
    const str = String(v).trim();
    if (/^-?\d+(\.\d+)?$/.test(str)) {
        const num = Number(str);
        if (!Number.isFinite(num)) return null;
        if (Math.abs(num) > 1e14) return new Date(Math.floor(num / 1000));
        if (Math.abs(num) > 1e11) return new Date(num);
        if (Math.abs(num) > 1e8) return new Date(num * 1000);
    }
    const d = new Date(str.includes('T') || str.includes('-') ? str : `${str} UTC`);
    if (!Number.isNaN(d.getTime())) return d;
    const fallback = new Date(str);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
}

const formatDateLabel = (ts: number): string => {
    const d = new Date(ts);
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const y = d.getUTCFullYear();
    return `${m}/${day}/${y}`;
};

const WELL_METRICS: ChartMetricOption[] = [
    { id: 'elevation', label: 'Elev', unit: 'ft' },
    { id: 'dtw', label: 'DTW', unit: 'ft' },
];

const SPRING_METRICS: ChartMetricOption[] = [
    { id: 'discharge', label: 'Flow', unit: 'gpm' },
];

export function GroundwaterChartPreview({ feature }: GroundwaterChartPreviewProps) {
    const locationId = String(feature?.properties?.locationid || feature?.properties?.siteid || feature?.id || '').trim();
    const locationName = String(feature?.properties?.locationname || locationId || 'Location');
    const isSpring = String(feature?.properties?.locationtype || '').toLowerCase().includes('spring');

    const [activeMetricId, setActiveMetricId] = useState<string>(isSpring ? 'discharge' : 'elevation');

    // Query manual or flow readings from STAC Parquet
    const { data: rawRows, isLoading, isError } = useQuery({
        queryKey: ['groundwater', 'hydrograph', locationId, isSpring],
        queryFn: async () => {
            if (!locationId) return [];

            if (isSpring) {
                return parquetRowsByValues({
                    url: FLOW_PARQUET_URL,
                    matchingField: 'monitoring_locationid',
                    values: [locationId],
                    sortBy: 'flowdate',
                    sortDirection: 'asc',
                });
            }

            return parquetRowsByValues({
                url: MANUAL_PARQUET_URL,
                matchingField: 'monitoring_locationid',
                values: [locationId],
                sortBy: 'readingdate',
                sortDirection: 'asc',
            });
        },
        staleTime: 1000 * 60 * 60, // 1 hour
        enabled: Boolean(locationId),
    });

    // Map rows to normalized TimeSeriesDataPoint
    const chartData = useMemo<TimeSeriesDataPoint[]>(() => {
        if (!rawRows?.length) return [];
        const out: TimeSeriesDataPoint[] = [];

        if (isSpring) {
            for (const r of rawRows) {
                const rawDate = r.flowdate as unknown;
                const d = parseDateValue(rawDate);
                const ts = d?.getTime() ?? NaN;
                const discharge = typeof r.discharge === 'number' ? r.discharge : Number(r.discharge);
                if (!Number.isNaN(ts) && !Number.isNaN(discharge)) {
                    out.push({
                        timestamp: ts,
                        dateLabel: formatDateLabel(ts),
                        primaryValue: discharge,
                        subDetail: r.comments ? String(r.comments) : undefined,
                    });
                }
            }
            return out;
        }

        for (const r of rawRows) {
            const rawDate = r.readingdate as unknown;
            const d = parseDateValue(rawDate);
            const ts = d?.getTime() ?? NaN;
            const elevation = typeof r.waterelevation === 'number' ? r.waterelevation : Number(r.waterelevation);
            const dtw = typeof r.dtwbelowcasing === 'number' ? r.dtwbelowcasing : Number(r.dtwbelowcasing);
            const val = activeMetricId === 'elevation' ? elevation : dtw;

            if (!Number.isNaN(ts) && !Number.isNaN(val)) {
                out.push({
                    timestamp: ts,
                    dateLabel: formatDateLabel(ts),
                    primaryValue: val,
                    detail: r.measureby ? `Measured by: ${r.measureby}` : undefined,
                    subDetail: r.datastatus ? String(r.datastatus) : undefined,
                    elevation: !Number.isNaN(elevation) ? elevation : undefined,
                    depthToWater: !Number.isNaN(dtw) ? dtw : undefined,
                });
            }
        }
        return out;
    }, [rawRows, isSpring, activeMetricId]);

    // Handle CSV download
    const handleDownloadCsv = () => {
        if (!chartData.length) return;
        const headers = isSpring
            ? ['Date', 'Discharge (gpm)', 'Comments']
            : ['Date', 'Water Elevation (ft)', 'Depth to Water (ft)', 'Notes'];

        const csv = buildCSV(
            chartData,
            headers,
            (r, h) => {
                if (h === 'Date') return r.dateLabel;
                if (h === 'Discharge (gpm)') return r.primaryValue ?? '';
                if (h === 'Comments' || h === 'Notes') return r.subDetail ?? '';
                if (h === 'Water Elevation (ft)') return r.elevation ?? '';
                if (h === 'Depth to Water (ft)') return r.depthToWater ?? '';
                return '';
            }
        );
        const safeName = sanitizeFilename(locationId || 'location');
        downloadCsvString(csv, `${safeName}_hydrograph.csv`);
    };

    const title = isSpring
        ? 'Discharge / Flow Rate (gpm)'
        : activeMetricId === 'elevation'
            ? 'Water Level Elevation (ft)'
            : 'Depth to Water (ft)';

    return (
        <TimeSeriesChart
            data={chartData}
            title={title}
            primaryLabel={isSpring ? 'Spring Discharge' : 'Manual Measurement'}
            metrics={isSpring ? SPRING_METRICS : WELL_METRICS}
            activeMetricId={activeMetricId}
            onMetricChange={setActiveMetricId}
            isLoading={isLoading}
            isError={isError}
            emptyMessage={`No measurement readings recorded for ${locationName}.`}
            onDownloadCsv={handleDownloadCsv}
            ariaLabel={isSpring ? 'Spring discharge hydrograph chart' : 'Well water level hydrograph chart'}
            height={192}
        />
    );
}
