import { useId, useMemo, useState } from 'react';
import { LineChart, Download, Calendar, Droplets } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export type ChartTimeRange = '1Y' | '5Y' | 'All';

export interface TimeSeriesDataPoint {
    timestamp: number;
    dateLabel: string;
    primaryValue?: number;
    secondaryValue?: number;
    detail?: string;
    subDetail?: string;
    [key: string]: unknown;
}

export interface ChartMetricOption {
    id: string;
    label: string;
    unit: string;
}

export interface TimeSeriesChartProps {
    data: TimeSeriesDataPoint[];
    title: string;
    primaryLabel?: string;
    secondaryLabel?: string;
    metrics?: ChartMetricOption[];
    activeMetricId?: string;
    onMetricChange?: (metricId: string) => void;
    range?: ChartTimeRange;
    onRangeChange?: (range: ChartTimeRange) => void;
    isLoading?: boolean;
    isError?: boolean;
    emptyMessage?: string;
    onDownloadCsv?: () => void;
    ariaLabel?: string;
    height?: number;
}

const formatMonthYear = (ts: number): string => {
    return new Date(ts).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        year: '2-digit',
    });
};

export function TimeSeriesChart({
    data,
    title,
    primaryLabel = 'Primary Measurement',
    metrics,
    activeMetricId,
    onMetricChange,
    range: controlledRange,
    onRangeChange,
    isLoading = false,
    isError = false,
    emptyMessage = 'No measurement readings recorded for this location.',
    onDownloadCsv,
    ariaLabel = 'Time series hydrograph chart',
    height = 192,
}: TimeSeriesChartProps) {
    const gradientId = useId();
    const [internalRange, setInternalRange] = useState<ChartTimeRange>('All');
    const range = controlledRange ?? internalRange;

    const handleRangeSelect = (r: ChartTimeRange) => {
        if (onRangeChange) onRangeChange(r);
        else setInternalRange(r);
    };

    // Filter by time range (data is sorted ascending by timestamp)
    const filteredData = useMemo(() => {
        if (!data.length || range === 'All') return data;
        const maxTime = data[data.length - 1]?.timestamp ?? 0;
        const years = range === '1Y' ? 1 : 5;
        const cutoff = maxTime - years * 365.25 * 24 * 60 * 60 * 1000;
        return data.filter(p => p.timestamp >= cutoff);
    }, [data, range]);

    const activeMetric = metrics?.find(m => m.id === activeMetricId) ?? metrics?.[0];
    const unit = activeMetric?.unit ?? '';

    // Summary statistics without spreading into Math.min/max (avoids stack overflow on large sets)
    const stats = useMemo(() => {
        if (!filteredData.length) return null;
        const latest = filteredData[filteredData.length - 1];
        let min = Infinity;
        let max = -Infinity;
        let count = 0;

        for (const d of filteredData) {
            const v = d.primaryValue;
            if (v != null && !Number.isNaN(v)) {
                if (v < min) min = v;
                if (v > max) max = v;
                count++;
            }
        }

        return {
            latestValue: latest.primaryValue != null ? `${latest.primaryValue.toFixed(1)} ${unit}`.trim() : '—',
            latestDate: latest.dateLabel,
            min: count > 0 ? min.toFixed(1) : undefined,
            max: count > 0 ? max.toFixed(1) : undefined,
            count,
        };
    }, [filteredData, unit]);

    return (
        <Card className="overflow-hidden border border-border bg-card mt-1">
            <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <LineChart className="h-4 w-4 text-primary shrink-0" />
                        <span>{title}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                        {metrics && metrics.length > 1 && (
                            <div className="flex rounded border bg-background/50 p-0.5 text-[11px]">
                                {metrics.map(m => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => onMetricChange?.(m.id)}
                                        className={`px-1.5 py-0.5 rounded transition-colors ${
                                            (activeMetricId ?? metrics[0]?.id) === m.id
                                                ? 'bg-primary text-primary-foreground font-medium'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="flex items-center gap-1 text-xs">
                            {(['1Y', '5Y', 'All'] as ChartTimeRange[]).map(t => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => handleRangeSelect(t)}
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
                            <span>{primaryLabel}</span>
                        </span>
                        {stats && (
                            <span className="hidden sm:inline text-[11px] text-muted-foreground">
                                {stats.count} readings (Min: {stats.min} | Max: {stats.max} {unit})
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        {stats && (
                            <span className="font-mono text-xs font-semibold text-foreground">
                                Latest: {stats.latestValue} ({stats.latestDate})
                            </span>
                        )}
                        {onDownloadCsv && filteredData.length > 0 && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={onDownloadCsv}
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
                    <div className="w-full flex flex-col items-center justify-center gap-2 border rounded bg-muted/10 p-4" style={{ height }}>
                        <Skeleton className="w-full h-36" />
                        <div className="flex justify-between w-full">
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-3 w-16" />
                            <Skeleton className="h-3 w-16" />
                        </div>
                    </div>
                ) : isError ? (
                    <div className="w-full flex items-center justify-center border rounded bg-muted/10 text-xs text-destructive" style={{ height }}>
                        Unable to load measurement data.
                    </div>
                ) : filteredData.length === 0 ? (
                    <div className="w-full flex flex-col items-center justify-center border rounded bg-muted/10 text-xs text-muted-foreground p-4 text-center" style={{ height }}>
                        <Droplets className="h-5 w-5 mb-1.5 text-muted-foreground/50" />
                        <span>{emptyMessage}</span>
                    </div>
                ) : (
                    <div
                        className="w-full bg-muted/10 rounded border border-border/50 p-1.5 [&_.recharts-surface]:outline-none"
                        style={{ height }}
                        role="figure"
                        aria-label={ariaLabel}
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart
                                data={filteredData}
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
                                    dataKey="primaryValue"
                                    domain={['auto', 'auto']}
                                    tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }}
                                    tickLine={false}
                                    axisLine={{ stroke: 'currentColor', strokeOpacity: 0.2 }}
                                />
                                <Tooltip
                                    content={({ active, payload }) => {
                                        if (!active || !payload?.length) return null;
                                        const p = payload[0].payload as TimeSeriesDataPoint;

                                        return (
                                            <div className="rounded-md border bg-popover p-2 text-xs shadow-md space-y-1">
                                                <div className="flex items-center gap-1 font-medium text-foreground">
                                                    <Calendar className="h-3 w-3 text-muted-foreground" />
                                                    <span>{p.dateLabel}</span>
                                                </div>
                                                <div className="font-mono text-primary font-semibold">
                                                    {p.primaryValue != null ? `${p.primaryValue.toFixed(2)} ${unit}`.trim() : '—'}
                                                </div>
                                                {p.detail && (
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {p.detail}
                                                    </div>
                                                )}
                                                {p.subDetail && (
                                                    <div className="text-[11px] text-muted-foreground italic">
                                                        {p.subDetail}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    }}
                                />
                                <Area
                                    type="monotone"
                                    dataKey="primaryValue"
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
