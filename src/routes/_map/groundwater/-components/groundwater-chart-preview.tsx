import { useId } from 'react';
import { LineChart } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { Feature, Geometry, GeoJsonProperties } from 'geojson';

interface GroundwaterChartPreviewProps {
    feature?: Feature<Geometry, GeoJsonProperties>;
}

/**
 * Preview hydrograph chart matching the legacy Groundwater Monitoring Portal.
 * Displayed inside the related table collapsible dropdown section.
 */
export function GroundwaterChartPreview({ feature }: GroundwaterChartPreviewProps) {
    const gradientId = useId();
    const isSpring = String(feature?.properties?.locationtype || '')
        .toLowerCase()
        .includes('spring');

    return (
        <Card className="overflow-hidden border border-border bg-card mt-1">
            <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <LineChart className="h-4 w-4 text-primary" />
                        <span>{isSpring ? 'Discharge / Flow Rate (gpm)' : 'Water Level Elevation (ft)'}</span>
                    </div>
                    <div className="flex items-center gap-1 text-xs">
                        <button
                            type="button"
                            className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                            1Y
                        </button>
                        <button
                            type="button"
                            className="px-1.5 py-0.5 rounded text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                            5Y
                        </button>
                        <button
                            type="button"
                            className="px-1.5 py-0.5 rounded text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                            All
                        </button>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="p-3 space-y-2">
                {/* Chart Legend / Current stat */}
                <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground border-b pb-2">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                            <span className="inline-block w-3 h-0.5 bg-primary rounded" />
                            <span>{isSpring ? 'Spring Discharge' : 'Continuous Transducer'}</span>
                        </span>
                        {!isSpring && (
                            <span className="flex items-center gap-1">
                                <span className="inline-block w-2 h-2 rounded-full bg-primary/80" />
                                <span>Manual Measurement</span>
                            </span>
                        )}
                    </div>
                    <span className="font-mono text-xs font-semibold text-foreground">
                        {isSpring ? 'Latest: 42.5 gpm' : 'Latest: 4,851.2 ft'}
                    </span>
                </div>

                {/* SVG Chart Graphic */}
                <div className="relative w-full h-44 bg-muted/10 rounded border border-border/50 p-2 overflow-hidden flex flex-col justify-between">
                    <svg
                        className="w-full h-32 overflow-visible"
                        viewBox="0 0 400 120"
                        preserveAspectRatio="none"
                        aria-label={isSpring ? 'Spring discharge hydrograph preview' : 'Well water level hydrograph preview'}
                        role="img"
                    >
                        <defs>
                            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--color-primary, #0284c7)" stopOpacity="0.35" />
                                <stop offset="100%" stopColor="var(--color-primary, #0284c7)" stopOpacity="0.02" />
                            </linearGradient>
                        </defs>

                        {/* Horizontal Grid lines */}
                        <line x1="0" y1="20" x2="400" y2="20" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="50" x2="400" y2="50" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="80" x2="400" y2="80" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="110" x2="400" y2="110" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />

                        {/* Y-axis Labels */}
                        <text x="2" y="18" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">
                            {isSpring ? '50 gpm' : '4870 ft'}
                        </text>
                        <text x="2" y="48" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">
                            {isSpring ? '40 gpm' : '4860 ft'}
                        </text>
                        <text x="2" y="78" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">
                            {isSpring ? '30 gpm' : '4850 ft'}
                        </text>
                        <text x="2" y="108" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">
                            {isSpring ? '20 gpm' : '4840 ft'}
                        </text>

                        {/* Area Fill */}
                        <path
                            d="M 20 120 L 20 75 Q 60 55, 90 60 T 150 40 T 210 65 T 270 50 T 330 35 T 390 45 L 390 120 Z"
                            fill={`url(#${gradientId})`}
                        />

                        {/* Hydrograph Curve */}
                        <path
                            d="M 20 75 Q 60 55, 90 60 T 150 40 T 210 65 T 270 50 T 330 35 T 390 45"
                            fill="none"
                            stroke="var(--color-primary, #0284c7)"
                            strokeWidth="2"
                            strokeLinecap="round"
                        />

                        {/* Manual Measurement Scatter Dots */}
                        <circle cx="20" cy="75" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="90" cy="60" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="150" cy="40" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="210" cy="65" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="270" cy="50" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="330" cy="35" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="390" cy="45" r="3" fill="var(--color-primary, #0284c7)" stroke="#ffffff" strokeWidth="1" />
                    </svg>

                    {/* X-axis Date Labels */}
                    <div className="flex justify-between px-2 text-xs text-muted-foreground font-mono">
                        <span>Jan 2024</span>
                        <span>May 2024</span>
                        <span>Sep 2024</span>
                        <span>Jan 2025</span>
                        <span>May 2025</span>
                        <span>Sep 2025</span>
                        <span>Present</span>
                    </div>
                </div>

                <p className="text-xs text-muted-foreground text-center italic">
                    Preview chart placeholder. Interactive time-series will connect once lakehouse tables are ingested.
                </p>
            </CardContent>
        </Card>
    );
}
