import { useMemo } from 'react';
import {
    Shrink,
    ExternalLink,
    FileText,
    LineChart,
    Download,
    MapPin,
    Droplets,
    Activity,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { GroundwaterFeatureImage } from './groundwater-feature-image';
import { GROUNDWATER_LOGS_BASE_URL } from '@/lib/constants';
import type { CustomFeatureRenderProps } from '@/components/maps/popups/types';

/**
 * Format a relative or absolute log path into a full CDN URL.
 */
function resolveLogHref(path: unknown): string | null {
    if (!path || typeof path !== 'string') return null;
    const trimmed = path.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
    const normalized = trimmed.replace(/\\/g, '/');
    const clean = normalized.startsWith('/') ? normalized.slice(1) : normalized;
    return `${GROUNDWATER_LOGS_BASE_URL}/${clean.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * Fake chart preview mockup matching the legacy portal's hydrograph.
 */
function FakeHydrographChart({ isSpring }: { isSpring: boolean }) {
    return (
        <Card className="overflow-hidden border border-border bg-card">
            <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <LineChart className="h-4 w-4 text-primary" />
                        <span>{isSpring ? 'Discharge / Flow Rate (gpm)' : 'Water Level Elevation (ft)'}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium">1Y</span>
                        <span className="px-1.5 py-0.5 rounded text-muted-foreground hover:bg-muted cursor-pointer">5Y</span>
                        <span className="px-1.5 py-0.5 rounded text-muted-foreground hover:bg-muted cursor-pointer">All</span>
                    </div>
                </div>
            </CardHeader>
            <CardContent className="p-3 space-y-2">
                {/* Chart Legend / Current stat */}
                <div className="flex flex-wrap items-center justify-between text-[11px] text-muted-foreground border-b pb-2">
                    <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                            <span className="inline-block w-3 h-0.5 bg-blue-500 rounded" />
                            <span>{isSpring ? 'Spring Discharge' : 'Continuous Transducer'}</span>
                        </span>
                        {!isSpring && (
                            <span className="flex items-center gap-1">
                                <span className="inline-block w-2 h-2 rounded-full bg-blue-800" />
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
                    <svg className="w-full h-32 overflow-visible" viewBox="0 0 400 120" preserveAspectRatio="none">
                        <defs>
                            <linearGradient id="gwGradient" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.35" />
                                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.02" />
                            </linearGradient>
                        </defs>

                        {/* Horizontal Grid lines */}
                        <line x1="0" y1="20" x2="400" y2="20" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="50" x2="400" y2="50" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="80" x2="400" y2="80" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />
                        <line x1="0" y1="110" x2="400" y2="110" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="3 3" />

                        {/* Y-axis Labels */}
                        <text x="2" y="18" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">4870 ft</text>
                        <text x="2" y="48" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">4860 ft</text>
                        <text x="2" y="78" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">4850 ft</text>
                        <text x="2" y="108" fill="currentColor" opacity="0.4" fontSize="8" fontFamily="sans-serif">4840 ft</text>

                        {/* Area Fill */}
                        <path
                            d="M 20 120 L 20 75 Q 60 55, 90 60 T 150 40 T 210 65 T 270 50 T 330 35 T 390 45 L 390 120 Z"
                            fill="url(#gwGradient)"
                        />

                        {/* Hydrograph Curve */}
                        <path
                            d="M 20 75 Q 60 55, 90 60 T 150 40 T 210 65 T 270 50 T 330 35 T 390 45"
                            fill="none"
                            stroke="#3b82f6"
                            strokeWidth="2"
                            strokeLinecap="round"
                        />

                        {/* Manual Measurement Scatter Dots */}
                        <circle cx="20" cy="75" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="90" cy="60" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="150" cy="40" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="210" cy="65" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="270" cy="50" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="330" cy="35" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                        <circle cx="390" cy="45" r="3" fill="#1e40af" stroke="#ffffff" strokeWidth="1" />
                    </svg>

                    {/* X-axis Date Labels */}
                    <div className="flex justify-between px-2 text-[10px] text-muted-foreground font-mono">
                        <span>Jan 2024</span>
                        <span>May 2024</span>
                        <span>Sep 2024</span>
                        <span>Jan 2025</span>
                        <span>May 2025</span>
                        <span>Sep 2025</span>
                        <span>Present</span>
                    </div>
                </div>

                <p className="text-[10px] text-muted-foreground text-center italic">
                    Preview chart placeholder. Interactive time-series will connect once lakehouse tables are ingested.
                </p>
            </CardContent>
        </Card>
    );
}

/**
 * Download Groundwater Data HTML patterned after the legacy Groundwater Monitoring Portal.
 */
function GroundwaterDataDownload() {
    return (
        <div
            id="csv-download"
            className="rounded-md border border-border bg-muted/20 p-3 space-y-3"
        >
            <div className="flex items-center justify-between border-b pb-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Download className="h-4 w-4 text-primary" />
                    Download Groundwater Data
                </span>
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-muted-foreground/30 text-muted-foreground">
                    UI Preview
                </Badge>
            </div>

            <div id="download" className="space-y-3">
                {/* Buttons side by side */}
                <div className="buttonrowleft buttonrow flex flex-row gap-2 flex-wrap">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        id="btnDownload"
                        className="flex-1 min-w-[140px] text-xs h-8 gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download Transducer Data</span>
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        id="btnDownloadMan"
                        className="flex-1 min-w-[140px] text-xs h-8 gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download Manual Data</span>
                    </Button>
                </div>

                {/* Date range pickers */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Date Range:</span>
                    <input
                        type="date"
                        id="fromDate"
                        defaultValue="2020-01-01"
                        className="h-7 w-32 rounded border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                    <span>to</span>
                    <input
                        type="date"
                        id="toDate"
                        defaultValue={new Date().toISOString().split('T')[0]}
                        className="h-7 w-32 rounded border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                </div>

                {/* Data detail radio group */}
                <div id="flowDownload" className="flex items-center gap-3 text-xs text-muted-foreground pt-1 border-t border-border/50">
                    <span className="font-medium text-foreground">Data Detail:</span>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input type="radio" name="flowDownload" className="flowDL text-primary" value="all" />
                        <span>All</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input type="radio" name="flowDownload" className="flowDL text-primary" value="daily" defaultChecked />
                        <span>Daily Average</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input type="radio" name="flowDownload" className="flowDL text-primary" value="monthly" />
                        <span>Monthly Average</span>
                    </label>
                </div>
            </div>
        </div>
    );
}

export function GroundwaterInfoDiv({
    feature,
    layer,
    zoomToFeature,
}: CustomFeatureRenderProps) {
    const props = useMemo(() => feature?.properties || {}, [feature?.properties]);

    const isSiteArea =
        layer.layerTitle === 'Site Areas' ||
        Boolean(props.siteid && !props.locationid);

    // Zoom action handler
    const handleZoom = () => {
        zoomToFeature(layer.sourceCRS, layer.maxZoomLevel);
    };

    if (isSiteArea) {
        return (
            <div data-testid="groundwater-info-div-site-area" className="space-y-4">
                {/* Header */}
                <div className="flex items-start justify-between gap-2 border-b pb-3">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="border-amber-500/50 text-amber-600 dark:text-amber-400 font-semibold">
                                Site Area
                            </Badge>
                            {props.siteid && (
                                <span className="text-xs text-muted-foreground">ID: {String(props.siteid)}</span>
                            )}
                        </div>
                        <h2 className="text-base font-bold text-foreground leading-tight">
                            {String(props.name || 'Unnamed Study Area')}
                        </h2>
                    </div>
                    <Button variant="outline" size="sm" onClick={handleZoom} className="shrink-0 gap-1.5 h-8">
                        <Shrink className="h-4 w-4" />
                        <span className="hidden sm:inline">Zoom</span>
                    </Button>
                </div>

                {/* Site Details Card with Picture inside */}
                <Card className="overflow-hidden">
                    <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-primary" />
                            Site Details
                        </span>
                    </CardHeader>
                    <CardContent className="p-3 text-xs space-y-3">
                        {/* Area Picture (if present) */}
                        <GroundwaterFeatureImage
                            key={String(props.siteid || feature.id || props.imagepath)}
                            feature={feature}
                        />

                        {/* Description */}
                        {props.sitedesc && (
                            <div className="text-xs text-muted-foreground leading-relaxed bg-muted/30 p-2.5 rounded-md border">
                                {String(props.sitedesc)}
                            </div>
                        )}

                        {/* Attributes List */}
                        <div className="divide-y divide-border/60 border-t pt-1">
                            {props.totalwellnumber != null && (
                                <div className="flex justify-between py-1.5">
                                    <span className="text-muted-foreground font-medium">Total Wells</span>
                                    <span className="font-semibold text-foreground">{String(props.totalwellnumber)}</span>
                                </div>
                            )}
                            {props.pod && (
                                <div className="flex justify-between py-1.5">
                                    <span className="text-muted-foreground font-medium">Point of Contact</span>
                                    <span className="text-foreground">{String(props.pod)}</span>
                                </div>
                            )}
                            {props.addinfo && (
                                <div className="flex justify-between py-1.5">
                                    <span className="text-muted-foreground font-medium">Additional Info</span>
                                    <span className="text-foreground">{String(props.addinfo)}</span>
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>
        );
    }

    // Monitoring Locations (Wells and Springs)
    const locationName = String(props.locationname || props.locationid || 'Monitoring Location');
    const locationType = String(props.locationtype || 'Well');
    const isSpring = locationType.toLowerCase() === 'spring';

    const logLithologic = resolveLogHref(props.linklithologiclog);
    const logGeophysical = resolveLogHref(props.linkgeophysicallog);
    const logDevelopment = resolveLogHref(props.linkdevelopmentlog);
    const hasLogs = Boolean(logLithologic || logGeophysical || logDevelopment);

    return (
        <div data-testid="groundwater-info-div-location" className="space-y-4">
            {/* Header */}
            <div className="flex items-start justify-between gap-2 border-b pb-3">
                <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <Badge
                            variant="outline"
                            className={isSpring
                                ? "border-emerald-500/50 text-emerald-600 dark:text-emerald-400 font-semibold"
                                : "border-blue-500/50 text-blue-600 dark:text-blue-400 font-semibold"
                            }
                        >
                            {isSpring ? (
                                <span className="flex items-center gap-1">
                                    <Droplets className="h-3 w-3" />
                                    Spring
                                </span>
                            ) : (
                                <span className="flex items-center gap-1">
                                    <Activity className="h-3 w-3" />
                                    {props.welltype ? String(props.welltype) : 'Well'}
                                </span>
                            )}
                        </Badge>
                        {props.locationid && (
                            <span className="text-xs font-mono text-muted-foreground">
                                ID: {String(props.locationid)}
                            </span>
                        )}
                    </div>
                    <h2 className="text-base font-bold text-foreground leading-tight">
                        Location: {locationName}
                    </h2>
                </div>
                <Button variant="outline" size="sm" onClick={handleZoom} className="shrink-0 gap-1.5 h-8">
                    <Shrink className="h-4 w-4" />
                    <span className="hidden sm:inline">Zoom</span>
                </Button>
            </div>

            {/* Site Details Card - Houses Image + Location Attributes */}
            <Card className="overflow-hidden">
                <CardHeader className="py-2.5 px-3 border-b bg-muted/20">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        Site Details
                    </span>
                </CardHeader>
                <CardContent className="p-3 text-xs space-y-3">
                    {/* Site / Well Picture directly inside Site Details card */}
                    <GroundwaterFeatureImage
                        key={String(props.locationid || props.siteid || feature.id || props.imagepath)}
                        feature={feature}
                    />

                    {/* Description */}
                    {props.locationdesc && (
                        <div className="text-xs text-muted-foreground leading-relaxed bg-muted/30 p-2.5 rounded-md border">
                            {String(props.locationdesc)}
                        </div>
                    )}

                    {/* Location Metadata */}
                    <div className="divide-y divide-border/60 border-t pt-1">
                        {props.latitude != null && props.longitude != null && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Coordinates</span>
                                <span className="font-mono text-foreground">
                                    {Number(props.latitude).toFixed(5)}, {Number(props.longitude).toFixed(5)}
                                    {props.horizontalcoordrefsystem ? ` (${String(props.horizontalcoordrefsystem)})` : ''}
                                </span>
                            </div>
                        )}
                        {props.county && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">County</span>
                                <span className="text-foreground">{String(props.county)}{props.state ? `, ${String(props.state)}` : ''}</span>
                            </div>
                        )}
                        {props.quad_name && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Quadrangle</span>
                                <span className="text-foreground">{String(props.quad_name)}</span>
                            </div>
                        )}
                        {props.verticalmeasure != null && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Ground Elevation</span>
                                <span className="text-foreground font-semibold">
                                    {Number(props.verticalmeasure).toFixed(1)} {String(props.verticalunit || 'ft')}
                                </span>
                            </div>
                        )}
                        {props.welldepth != null && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Borehole Depth</span>
                                <span className="text-foreground font-semibold">
                                    {String(props.welldepth)} ft
                                </span>
                            </div>
                        )}
                        {props.aquifername && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Screened Unit</span>
                                <span className="text-foreground">{String(props.aquifername)}</span>
                            </div>
                        )}
                        {props.nationalaquifer && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">National Aquifer</span>
                                <span className="text-foreground">{String(props.nationalaquifer)}</span>
                            </div>
                        )}
                        {props.wlnetworkname && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Monitoring Network</span>
                                <span className="text-foreground">{String(props.wlnetworkname)}</span>
                            </div>
                        )}
                        {props.wrnum && (
                            <div className="flex justify-between py-1.5">
                                <span className="text-muted-foreground font-medium">Water Right</span>
                                <span className="font-mono text-foreground">{String(props.wrnum)}</span>
                            </div>
                        )}
                        {props.win != null && (
                            <div className="flex justify-between py-1.5 items-center">
                                <span className="text-muted-foreground font-medium">WIN</span>
                                <a
                                    href={`https://waterrights.utah.gov/wellinfo/welldrilling/wlbrowse.asp?WIN=${encodeURIComponent(String(props.win))}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary hover:underline font-mono inline-flex items-center gap-1"
                                >
                                    <span>{String(props.win)}</span>
                                    <ExternalLink className="h-3 w-3" />
                                </a>
                            </div>
                        )}
                        {props.usgs_id && (
                            <div className="flex justify-between py-1.5 items-center">
                                <span className="text-muted-foreground font-medium">USGS Well No.</span>
                                <a
                                    href={`https://nwis.waterdata.usgs.gov/nwis/gwlevels/?site_no=${encodeURIComponent(String(props.usgs_id))}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-primary hover:underline font-mono inline-flex items-center gap-1"
                                >
                                    <span>{String(props.usgs_id)}</span>
                                    <ExternalLink className="h-3 w-3" />
                                </a>
                            </div>
                        )}
                    </div>

                    {/* Well Drilling & Geologic Logs */}
                    {hasLogs && (
                        <div className="space-y-2 border-t pt-2">
                            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                <FileText className="h-3.5 w-3.5 text-primary" />
                                Drilling & Geophysical Logs
                            </span>
                            <div className="flex flex-wrap gap-2">
                                {logLithologic && (
                                    <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                                        <a href={logLithologic} target="_blank" rel="noopener noreferrer">
                                            <FileText className="h-3.5 w-3.5 text-primary" />
                                            <span>Lithologic Log</span>
                                            <ExternalLink className="h-3 w-3 text-muted-foreground" />
                                        </a>
                                    </Button>
                                )}
                                {logGeophysical && (
                                    <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                                        <a href={logGeophysical} target="_blank" rel="noopener noreferrer">
                                            <FileText className="h-3.5 w-3.5 text-primary" />
                                            <span>Geophysical Log</span>
                                            <ExternalLink className="h-3 w-3 text-muted-foreground" />
                                        </a>
                                    </Button>
                                )}
                                {logDevelopment && (
                                    <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
                                        <a href={logDevelopment} target="_blank" rel="noopener noreferrer">
                                            <FileText className="h-3.5 w-3.5 text-primary" />
                                            <span>Development Log</span>
                                            <ExternalLink className="h-3 w-3 text-muted-foreground" />
                                        </a>
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Fake Chart Preview Placeholder */}
            <FakeHydrographChart isSpring={isSpring} />

            {/* Groundwater Data Download Section (patterned after the legacy portal) */}
            <GroundwaterDataDownload />
        </div>
    );
}
