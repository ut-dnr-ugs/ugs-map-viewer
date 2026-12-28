import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart, Download, Calendar, Droplets } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { parquetRowsByValues } from '@/lib/parquet-rows';
import { buildCSV, downloadCsvString } from '@/lib/download-utils';
import type { Feature, Geometry, GeoJsonProperties } from 'geojson';

const MANUAL_PARQUET_URL = 'https://maps-assets.geology.utah.gov/warehouse/geoparquet/gw_monitoring_locations/related/gw_manualdata.parquet';
const FLOW_PARQUET_URL = 'https://maps-assets.geology.utah.gov/warehouse/geoparquet/gw_monitoring_locations/related/gw_flow.parquet';

export interface HydrographReading {
    timestamp: number;
    dateStr: string;
    elevation?: number;
    depthToWater?: number;
    discharge?: number;
    measuredBy?: string;
    status?: string;
    type: 'manual' | 'continuous';
}

export type TimeRange = '1Y' | '5Y' | 'All';
export type WellMetric = 'elevation' | 'dtw';

interface GroundwaterChartPreviewProps {
    feature?: Feature<Geometry, GeoJsonProperties>;
}

const formatDateLabel = (ts: number): string => {
    const d = new Date(ts);
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const y = d.getUTCFullYear();
    return `${m}/${day}/${y}`;
};

const formatMonthYear = (ts: number): string => {
    return new Date(ts).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        year: '2-digit',
    });
};

export function GroundwaterChartPreview({ feature }: GroundwaterChartPreviewProps) {
    const gradientId = useId();
    const locationId = String(feature?.properties?.locationid || feature?.properties?.siteid || feature?.id || '').trim();
    const locationName = String(feature?.properties?.locationname || locationId || 'Location');
    const isSpring = String(feature?.properties?.locationtype || '').toLowerCase().includes('spring');

    const [range, setRange] = useState<TimeRange>('All');
    const [wellMetric, setWellMetric] = useState<WellMetric>('elevation');

    // Query manual or flow readings from STAC Parquet
    const { data: rawReadings, isLoading, isError } = useQuery({
        queryKey: ['groundwater', 'hydrograph', locationId, isSpring],
        queryFn: async (): Promise<HydrographReading[]> => {
            if (!locationId) return [];

            if (isSpring) {
                const rows = await parquetRowsByValues({
                    url: FLOW_PARQUET_URL,
                    matchingField: 'monitoring_locationid',
                    values: [locationId],
                    sortBy: 'flowdate',
                    sortDirection: 'asc',
                });

                const out: HydrographReading[] = [];
                for (const r of rows) {
                    const rawDate = r.flowdate as unknown;
                    const d = rawDate instanceof Date ? rawDate : new Date(String(rawDate ?? ''));
                    const ts = d.getTime();
                    const discharge = typeof r.discharge === 'number' ? r.discharge : Number(r.discharge);
                    if (!Number.isNaN(ts) && !Number.isNaN(discharge)) {
                        out.push({
                            timestamp: ts,
                            dateStr: formatDateLabel(ts),
                            discharge,
                            status: r.comments ? String(r.comments) : undefined,
                            type: 'manual',
                        });
                    }
                }
                return out;
            }

            const rows = await parquetRowsByValues({
                url: MANUAL_PARQUET_URL,
                matchingField: 'monitoring_locationid',
                values: [locationId],
                sortBy: 'readingdate',
                sortDirection: 'asc',
            });

            const out: HydrographReading[] = [];
            for (const r of rows) {
                const rawDate = r.readingdate as unknown;
                const d = rawDate instanceof Date ? rawDate : new Date(String(rawDate ?? ''));
                const ts = d.getTime();
                const elevation = typeof r.waterelevation === 'number' ? r.waterelevation : Number(r.waterelevation);
                const dtw = typeof r.dtwbelowcasing === 'number' ? r.dtwbelowcasing : Number(r.dtwbelowcasing);
                if (!Number.isNaN(ts)) {
                    out.push({
                        timestamp: ts,
                        dateStr: formatDateLabel(ts),
                        elevation: !Number.isNaN(elevation) ? elevation : undefined,
                        depthToWater: !Number.isNaN(dtw) ? dtw : undefined,
                        measuredBy: r.measureby ? String(r.measureby) : undefined,
                        status: r.datastatus ? String(r.datastatus) : undefined,
                        type: 'manual',
                    });
                }
            }
            return out;
        },
        staleTime: 1000 * 60 * 60, // 1 hour
        enabled: Boolean(locationId),
    });

    const readings = rawReadings ?? [];

    // Filter by time range
    const filteredReadings = useMemo(() => {
        if (!readings.length || range === 'All') return readings;
        const maxTime = Math.max(...readings.map(r => r.timestamp));
        const years = range === '1Y' ? 1 : 5;
        const cutoff = maxTime - years * 365.25 * 24 * 60 * 60 * 1000;
        return readings.filter(r => r.timestamp >= cutoff);
    }, [readings, range]);

    // Summary statistics
    const stats = useMemo(() => {
        if (!filteredReadings.length) return null;
        const latest = filteredReadings[filteredReadings.length - 1];

        if (isSpring) {
            const discharges = filteredReadings.map(r => r.discharge).filter((v): v is number => v != null);
            return {
                latestValue: latest.discharge != null ? `${latest.discharge.toFixed(1)} gpm` : '—',
                latestDate: latest.dateStr,
                min: discharges.length ? Math.min(...discharges).toFixed(1) : undefined,
                max: discharges.length ? Math.max(...discharges).toFixed(1) : undefined,
                count: discharges.length,
                unit: 'gpm',
            };
        }

        const values = filteredReadings
            .map(r => (wellMetric === 'elevation' ? r.elevation : r.depthToWater))
            .filter((v): v is number => v != null);

        const latestVal = wellMetric === 'elevation' ? latest.elevation : latest.depthToWater;
        return {
            latestValue: latestVal != null ? `${latestVal.toFixed(1)} ft` : '—',
            latestDate: latest.dateStr,
            min: values.length ? Math.min(...values).toFixed(1) : undefined,
            max: values.length ? Math.max(...values).toFixed(1) : undefined,
            count: values.length,
            unit: 'ft',
        };
    }, [filteredReadings, isSpring, wellMetric]);

    // Handle CSV download
    const handleDownloadCsv = () => {
        if (!filteredReadings.length) return;
        const headers = isSpring
            ? ['Date', 'Discharge (gpm)', 'Comments']
            : ['Date', 'Water Elevation (ft)', 'Depth to Water (ft)', 'Measured By', 'Status'];

        const csv = buildCSV(
            filteredReadings,
            headers,
            (r, h) => {
                if (h === 'Date') return r.dateStr;
                if (h === 'Discharge (gpm)') return r.discharge ?? '';
                if (h === 'Comments' || h === 'Status') return r.status ?? '';
                if (h === 'Water Elevation (ft)') return r.elevation ?? '';
                if (h === 'Depth to Water (ft)') return r.depthToWater ?? '';
                if (h === 'Measured By') return r.measuredBy ?? '';
                return '';
            }
        );
        downloadCsvString(csv, `${locationId}_hydrograph.csv`);
    };

    const metricTitle = isSpring
        ? 'Discharge / Flow Rate (gpm)'
        : wellMetric === 'elevation'
            ? 'Water Level Elevation (ft)'
            : 'Depth to Water (ft)';

    return (
        <Card className="overflow-hidden border border-border bg-card mt-1">
            <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <LineChart className="h-4 w-4 text-primary shrink-0" />
                        <span>{metricTitle}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        {!isSpring && (
                            <div className="flex rounded border bg-background/50 p-0.5 text-[11px]">
                                <button
                                    type="button"
                                    onClick={() => setWellMetric('elevation')}
                                    className={`px-1.5 py-0.5 rounded transition-colors ${
                                        wellMetric === 'elevation'
                                            ? 'bg-primary text-primary-foreground font-medium'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    Elev
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setWellMetric('dtw')}
                                    className={`px-1.5 py-0.5 rounded transition-colors ${
                                        wellMetric === 'dtw'
                                            ? 'bg-primary text-primary-foreground font-medium'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    DTW
                                </button>
                            </div>
                        )}

                        <div className="flex items-center gap-1 text-xs">
                            {(['1Y', '5Y', 'All'] as TimeRange[]).map(t => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => setRange(t)}
                                    className={`px-1.5 py-0.5 rounded font-medium text-[11px] transition-colors ${
                                        range === t
                                            ? 'bg-primary/10 text-primary'
                                            : 'text-muted-foreground hover:bg-muted'
                                    }`}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </CardHeader>

            <CardContent className="p-3 space-y-2">
                {/* Stats Readout Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground border-b pb-2">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block w-2.5 h-2.5 rounded-full bg-primary" />
                            <span>{isSpring ? 'Spring Discharge' : 'Manual Measurement'}</span>
                        </span>
                        {stats && (
                            <span className="hidden sm:inline text-[11px] text-muted-foreground">
                                {stats.count} readings (Min: {stats.min} | Max: {stats.max} {stats.unit})
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {stats && (
                            <span className="font-mono text-xs font-semibold text-foreground">
                                Latest: {stats.latestValue} ({stats.latestDate})
                            </span>
                        )}
                        {filteredReadings.length > 0 && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={handleDownloadCsv}
                                className="h-6 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                                title="Download chart data as CSV"
                            >
                                <Download className="h-3 w-3 mr-1" />
                                CSV
                            </Button>
                        )}
                    </div>
                </div>

                {/* Chart Canvas */}
                {isLoading ? (
                    <div className="w-full h-48 flex flex-col items-center justify-center gap-2 border rounded bg-muted/10 p-4">
                        <Skeleton className="w-full h-36" />
                        <div className="flex justify-between w-full">
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-3 w-16" />
                        </div>
                    </div>
                ) : isError ? (
                    <div className="w-full h-32 flex items-center justify-center border rounded bg-muted/10 text-xs text-destructive">
                        Unable to load measurement data.
                    </div>
                ) : filteredReadings.length === 0 ? (
                    <div className="w-full h-32 flex flex-col items-center justify-center border rounded bg-muted/10 text-xs text-muted-foreground p-4 text-center">
                        <Droplets className="h-5 w-5 mb-1.5 text-muted-foreground/50" />
                        <span>No measurement readings recorded for {locationName}.</span>
                    </div>
                ) : (
                    <div
                        className="w-full h-48 bg-muted/10 rounded border border-border/50 p-1.5 [&_.recharts-surface]:outline-none"
                        role="figure"
                        aria-label={isSpring ? 'Spring discharge hydrograph chart' : 'Well water level hydrograph chart'}
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart
                                data={filteredReadings}
                                margin={{ top: 8, right: 10, left: -20, bottom: 0 }}
                            >
                                <defs>
                                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="var(--color-primary, #0284c7)" stopOpacity={0.4} />
                                        <stop offset="95%" stopColor="var(--color-primary, #0284c7)" stopOpacity={0.0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.12} />
                                <XAxis
                                    dataKey="timestamp"
                                    type="number"
                                    scale="time"
                                    domain={['dataMin', 'dataMax']}
                                    tickFormatter={formatMonthYear}
                                    tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }}
                                    tickLine={false}
                                    axisLine={{ stroke: 'currentColor', strokeOpacity: 0.2 }}
                                />
                                <YAxis
                                    dataKey={isSpring ? 'discharge' : wellMetric === 'elevation' ? 'elevation' : 'depthToWater'}
                                    domain={['auto', 'auto']}
                                    tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }}
                                    tickLine={false}
                                    axisLine={{ stroke: 'currentColor', strokeOpacity: 0.2 }}
                                />
                                <Tooltip
                                    content={({ active, payload }) => {
                                        if (!active || !payload?.length) return null;
                                        const p = payload[0].payload as HydrographReading;
                                        const val = isSpring ? p.discharge : wellMetric === 'elevation' ? p.elevation : p.depthToWater;
                                        const unit = isSpring ? 'gpm' : 'ft';

                                        return (
                                            <div className="rounded-md border bg-popover p-2 text-xs shadow-md space-y-1">
                                                <div className="flex items-center gap-1 font-medium text-foreground">
                                                    <Calendar className="h-3 w-3 text-muted-foreground" />
                                                    <span>{p.dateStr}</span>
                                                </div>
                                                <div className="font-mono text-primary font-semibold">
                                                    {val != null ? `${val.toFixed(2)} ${unit}` : '—'}
                                                </div>
                                                {p.measuredBy && (
                                                    <div className="text-[11px] text-muted-foreground">
                                                        Measured by: {p.measuredBy}
                                                    </div>
                                                )}
                                                {p.status && (
                                                    <div className="text-[11px] text-muted-foreground italic">
                                                        {p.status}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    }}
                                />
                                <Area
                                    type="monotone"
                                    dataKey={isSpring ? 'discharge' : wellMetric === 'elevation' ? 'elevation' : 'depthToWater'}
                                    stroke="var(--color-primary, #0284c7)"
                                    strokeWidth={2}
                                    fill={`url(#${gradientId})`}
                                    dot={{ r: 3.5, fill: 'var(--color-primary, #0284c7)', stroke: '#ffffff', strokeWidth: 1 }}
                                    activeDot={{ r: 5, stroke: '#ffffff', strokeWidth: 1.5 }}
                                    isAnimationActive={false}
                                />
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
