import { useMemo, useState, useId } from 'react'
import { XIcon, ChevronDown, ChevronRight, Info } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useDisplacementFilters, useEffectiveThresholdsIn, useEffectiveYear } from './displacement-filter-context'
import { HatchSwatch } from './displacement-chart-hover'
import {
    DATA_QUAL_DESCRIPTIONS,
    DEFAULT_EXCLUDED_DATA_QUALS,
    LOW_DATA_QUALS,
    DISPLACEMENT_LAYER_TYPES,
    TEMPORAL_COHERENCE_INFO,
    getShortUnitForType,
    getStyleNameForType,
    isChartedType,
    isDisplacementLayerTitle,
    type ChartedType,
    type DisplacementType,
} from './displacement-layers'
import {
    useDisplacementBasinAvailabilityForType,
    useDisplacementDataQualsForType,
    useDisplacementSldBins,
    useDisplacementValueMagnitudesForType,
    useDisplacementYearsForType,
    type BasinAvailabilityStatus,
} from './use-displacement-queries'
import { getPopulatedBinBoundaries } from './displacement-thresholds'
import { CONFIRMED_LOW_KEY } from './displacement-quality'

// Compare a live exclusion set against the high/medium default so "dirty" means
// "the reviewer changed data-quality from the default", not "anything excluded".
function isDefaultDataQuals(excluded: ReadonlySet<string>): boolean {
    return excluded.size === DEFAULT_EXCLUDED_DATA_QUALS.length
        && DEFAULT_EXCLUDED_DATA_QUALS.every(q => excluded.has(q))
}

// Label the year dropdown by type semantics: 'Water Year' for Yearly,
// 'Period End Year' for Cumulative + Vertical Displacement Rate.
function yearLabelFor(type: DisplacementType): string {
    return type === 'Yearly' ? 'Water Year' : 'Period End Year'
}

function isGreyedBasinStatus(status: BasinAvailabilityStatus): boolean {
    return status === 'hidden-by-quality' || status === 'no-data-for-year' || status === 'below-threshold'
}

function basinStatusTag(status: BasinAvailabilityStatus, displayYear: string, thresholdIn: number, unit: string): string | null {
    switch (status) {
        case 'hidden-by-quality': return 'data quality'
        case 'no-data-for-year': return displayYear ? `no ${displayYear} data` : 'no data for year'
        case 'below-threshold': return `< ${thresholdIn.toFixed(1)} ${unit}`
        case 'uplift-only': return 'uplift only'
        default: return null
    }
}

function formatGreyedBasinsHint(
    statuses: ReadonlySet<BasinAvailabilityStatus>,
    displayYear: string,
    thresholdIn: number,
    unit: string,
): string | null {
    const clauses: string[] = []
    if (statuses.has('hidden-by-quality')) clauses.push('are hidden by Data quality under Refine')
    if (statuses.has('no-data-for-year')) {
        clauses.push(displayYear ? `have no measured data for ${displayYear}` : 'have no measured data for the selected year')
    }
    if (statuses.has('below-threshold')) clauses.push(`are below the ≥ ${thresholdIn.toFixed(1)} ${unit} threshold under Refine`)
    if (clauses.length === 0) return null
    if (clauses.length === 1) return `Greyed-out basins ${clauses[0]}.`
    const last = clauses[clauses.length - 1]
    return `Greyed-out basins ${clauses.slice(0, -1).join(', ')} or ${last}.`
}

// Tap/click (not hover) so it works on touch; Radix handles focus, Escape and outside taps.
function TemporalCoherenceInfo() {
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground"
                    aria-label={TEMPORAL_COHERENCE_INFO.ariaLabel}
                >
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
            </PopoverTrigger>
            <PopoverContent side="top" align="start" className="w-72 max-w-[calc(100vw-2rem)] p-3 text-xs leading-relaxed">
                <p className="mb-1 font-semibold">{TEMPORAL_COHERENCE_INFO.title}</p>
                <p>{TEMPORAL_COHERENCE_INFO.body}</p>
            </PopoverContent>
        </Popover>
    )
}

export function renderDisplacementLayerFilters(layerTitle: string): React.ReactNode {
    if (!isDisplacementLayerTitle(layerTitle)) return null
    const typeValue = DISPLACEMENT_LAYER_TYPES[layerTitle]
    return <DisplacementLayerFilters typeValue={typeValue} />
}

function DisplacementLayerFilters({ typeValue }: { typeValue: DisplacementType }) {
    const { yearOverridesByType, thresholdsIn, basinsByType, excludedDataQualsByType, setYearOverride, setThreshold, addBasin, removeBasin, clearBasins, toggleDataQual, setDataQualsVisible, clearDataQuals } = useDisplacementFilters()
    const yearOverride = yearOverridesByType[typeValue]
    const effective = useEffectiveThresholdsIn()

    const isCharted = isChartedType(typeValue)

    // Year + data-quality options derived inside TanStack `select`. hasYear
    // flips on once any years exist for this type.
    const years = useDisplacementYearsForType(typeValue)
    const hasYear = years.length > 0
    const dataQuals = useDisplacementDataQualsForType(typeValue)
    const effectiveYear = useEffectiveYear(typeValue)
    const selectedBasins = basinsByType[typeValue]
    const excludedQuals = excludedDataQualsByType[typeValue]
    const dataQualsDirty = !isDefaultDataQuals(excludedQuals)
    // Split tiers for the UI: high/medium stay individual toggles; low + very-low
    // show as two rows, confirmed (hatched) and unconfirmed, each its own toggle.
    const highTierQuals = useMemo(() => dataQuals.filter(q => !(LOW_DATA_QUALS as readonly string[]).includes(q)), [dataQuals])
    const hasLowQuals = useMemo(() => dataQuals.some(q => (LOW_DATA_QUALS as readonly string[]).includes(q)), [dataQuals])
    // One toggle drives both low tiers together, but a hand-edited URL can exclude
    // just one. Reflect that honestly: all-visible = checked, all-hidden = unchecked,
    // a split = indeterminate (clicking then re-syncs both).
    const unconfirmedLowExcluded = (LOW_DATA_QUALS as readonly string[]).filter(q => excludedQuals.has(q)).length
    const unconfirmedLowVisible = unconfirmedLowExcluded === 0
    const unconfirmedLowIndeterminate = unconfirmedLowExcluded > 0 && unconfirmedLowExcluded < LOW_DATA_QUALS.length

    // Year dropdown always reflects the effective year (override or latest).
    // Empty string is a transient state only while features are still loading.
    const displayYear = effectiveYear && years.includes(effectiveYear) ? effectiveYear : (years[years.length - 1] ?? '')
    const thresholdIn = isCharted ? effective[typeValue] : 0
    const unit = getShortUnitForType(typeValue)

    const {
        basins: basinAvailability,
        yearsByBasin,
        zeroBound,
        plotBinsLoaded,
        isLoading: basinsLoading,
        isError: basinsError,
    } = useDisplacementBasinAvailabilityForType(
        typeValue,
        {
            excludedQuals,
            effectiveYear: hasYear ? (displayYear || null) : null,
            threshold: thresholdIn,
        },
    )

    const deadbandCount = useMemo(
        () => basinAvailability.filter(b => b.status === 'deadband-only').length,
        [basinAvailability],
    )
    const availableBasins = useMemo(
        () => basinAvailability.filter(b => b.status !== 'deadband-only' && !selectedBasins.has(b.basin)),
        [basinAvailability, selectedBasins],
    )
    const greyedHint = useMemo(() => {
        const statuses = new Set<BasinAvailabilityStatus>()
        for (const item of availableBasins) {
            if (isGreyedBasinStatus(item.status)) statuses.add(item.status)
        }
        return formatGreyedBasinsHint(statuses, displayYear, thresholdIn, unit)
    }, [availableBasins, displayYear, thresholdIn, unit])

    let basinPlaceholder = 'Add a basin…'
    if (basinsError) basinPlaceholder = 'Basins unavailable'
    else if (basinsLoading) basinPlaceholder = 'Loading basins…'
    else if (availableBasins.length === 0) {
        if (selectedBasins.size > 0) basinPlaceholder = 'All basins selected'
        else if (basinAvailability.length > 0) basinPlaceholder = 'No basins above uncertainty'
    }

    // Mutual graying between the basin and year pickers: once basins are
    // selected, years with no visible measured data for ANY selected basin grey
    // out (union, not intersection). Basins hidden only by active year, Data
    // quality, or threshold filters stay selectable so reviewers can inspect them.
    const yearsWithDataForSelectedBasins = useMemo(() => {
        if (selectedBasins.size === 0) return null
        const union = new Set<string>()
        for (const b of selectedBasins) {
            for (const y of yearsByBasin[b] ?? []) union.add(y)
        }
        return union
    }, [selectedBasins, yearsByBasin])
    const rawThreshold = isCharted ? thresholdsIn[typeValue] : null
    const isDirty = yearOverride !== null || rawThreshold !== null || selectedBasins.size > 0 || dataQualsDirty

    // Data quality + threshold are power-user controls — tuck them under a
    // collapsed "Refine" disclosure so basin + year lead. A "· modified" hint
    // keeps active refinements visible while collapsed. Matches the button +
    // chevron disclosure used elsewhere (CollapsibleSection, popup-content-display).
    const [refineOpen, setRefineOpen] = useState(false)
    const refineId = useId()
    const refineDirty = dataQualsDirty || (isCharted && rawThreshold !== null)

    function resetLocal() {
        if (yearOverride !== null) setYearOverride(typeValue, null)
        if (isCharted) setThreshold(typeValue, null)
        if (selectedBasins.size > 0) clearBasins(typeValue)
        if (dataQualsDirty) clearDataQuals(typeValue)
    }

    return (
        <div className="flex flex-col gap-2 px-2 py-1">
            {isDirty && (
                <Button variant="ghost" size="sm" className="h-7 self-start px-2 text-xs" onClick={resetLocal}>
                    Reset all
                </Button>
            )}

            <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                    <Label className="text-xs">
                        Basins
                        {selectedBasins.size > 0 && (
                            <span className="ml-1 text-muted-foreground">· {selectedBasins.size} selected</span>
                        )}
                    </Label>
                    {selectedBasins.size > 0 && (
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs"
                            onClick={() => clearBasins(typeValue)}
                        >
                            Reset Basins
                        </Button>
                    )}
                </div>
                {selectedBasins.size > 0 && (
                    <div className="flex flex-wrap gap-1">
                        {Array.from(selectedBasins).sort().map(loc => (
                            <button
                                key={loc}
                                type="button"
                                onClick={() => removeBasin(typeValue, loc)}
                                className="inline-flex items-center gap-1 rounded border border-border bg-muted px-2 py-0.5 text-xs text-foreground hover:bg-muted/70"
                            >
                                <span className="max-w-[12rem] truncate">{loc}</span>
                                <XIcon className="h-3 w-3" />
                            </button>
                        ))}
                    </div>
                )}
                <Select
                    value=""
                    onValueChange={(loc) => loc && addBasin(typeValue, loc)}
                    disabled={basinsLoading || basinsError || availableBasins.length === 0}
                >
                    <SelectTrigger className="h-8" aria-label="Add a basin to the filter">
                        <SelectValue placeholder={basinPlaceholder} />
                    </SelectTrigger>
                    <SelectContent>
                        {availableBasins.map(item => {
                            const isMuted = isGreyedBasinStatus(item.status)
                            const tag = basinStatusTag(item.status, displayYear, thresholdIn, unit)
                            return (
                                <SelectItem
                                    key={item.basin}
                                    value={item.basin}
                                    textValue={item.basin}
                                    data-muted={isMuted ? 'true' : undefined}
                                    className={cn(isMuted && 'text-muted-foreground italic')}
                                >
                                    {item.basin}
                                    {tag && <span className="ml-1.5 text-xs text-muted-foreground">· {tag}</span>}
                                </SelectItem>
                            )
                        })}
                    </SelectContent>
                </Select>
                {basinsError && (
                    <p className="text-xs text-destructive">Failed to load basins.</p>
                )}
                {greyedHint && (
                    <p className="text-xs text-muted-foreground">{greyedHint}</p>
                )}
                {plotBinsLoaded && deadbandCount > 0 && (
                    <p className="text-xs text-muted-foreground">
                        {deadbandCount} {deadbandCount === 1 ? 'basin' : 'basins'} within{' '}
                        {zeroBound != null && zeroBound > 0 ? `±${Number(zeroBound.toFixed(2))} ${unit} uncertainty` : 'uncertainty'} omitted.
                    </p>
                )}
            </div>

            {hasYear && (
                <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                        <Label className="text-xs">{yearLabelFor(typeValue)}</Label>
                        {yearOverride !== null && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-xs"
                                onClick={() => setYearOverride(typeValue, null)}
                            >
                                Reset {yearLabelFor(typeValue)}
                            </Button>
                        )}
                    </div>
                    <Select value={displayYear} onValueChange={(y) => setYearOverride(typeValue, y)}>
                        <SelectTrigger className="h-8" aria-label={yearLabelFor(typeValue)}><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {years.map(y => (
                                <SelectItem
                                    key={y}
                                    value={y}
                                    className={cn(yearsWithDataForSelectedBasins !== null && !yearsWithDataForSelectedBasins.has(y) && 'text-muted-foreground opacity-50')}
                                >
                                    {y}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {yearOverride === null && (
                        <p className="text-xs text-muted-foreground">Defaults to latest. Pick a year above.</p>
                    )}
                    {yearsWithDataForSelectedBasins !== null && years.some(y => !yearsWithDataForSelectedBasins.has(y)) && (
                        <p className="text-xs text-muted-foreground">Greyed-out years have no visible measured data for the selected basin(s).</p>
                    )}
                </div>
            )}

            {(dataQuals.length > 0 || isCharted) && (
                <div className="flex flex-col gap-1">
                    <button
                        type="button"
                        onClick={() => setRefineOpen(o => !o)}
                        aria-expanded={refineOpen}
                        aria-controls={refineId}
                        className="flex items-center gap-1 self-start rounded px-1 -ml-1 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {refineOpen
                            ? <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                            : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                        <span>Refine · data quality{isCharted ? ', threshold' : ''}</span>
                        {refineDirty && <span className="ml-1 font-medium text-foreground">· modified</span>}
                    </button>
                    {refineOpen && (
                        <div id={refineId} className="flex flex-col gap-2">
                            {dataQuals.length > 0 && (
                                <div className="flex flex-col gap-1">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-0.5">
                                            <Label className="text-xs">Data quality</Label>
                                            <TemporalCoherenceInfo />
                                        </div>
                                        {dataQualsDirty && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-6 px-2 text-xs"
                                                onClick={() => clearDataQuals(typeValue)}
                                            >
                                                Reset
                                            </Button>
                                        )}
                                    </div>
                                    <div className="flex flex-col gap-1">
                                        {/* High / medium — real show/hide toggles. */}
                                        {highTierQuals.map(q => (
                                            <label key={q} className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
                                                <Checkbox
                                                    checked={!excludedQuals.has(q)}
                                                    onCheckedChange={() => toggleDataQual(typeValue, q)}
                                                    aria-label={`Toggle ${q} data quality`}
                                                    className="mt-0.5"
                                                />
                                                <span className="flex flex-col leading-tight">
                                                    <span className="capitalize">{q}</span>
                                                    {DATA_QUAL_DESCRIPTIONS[q] && (
                                                        <span className="text-[10px] text-muted-foreground">{DATA_QUAL_DESCRIPTIONS[q]}</span>
                                                    )}
                                                </span>
                                            </label>
                                        ))}
                                        {hasLowQuals && (
                                            <>
                                                {/* Confirmed low/very-low: drawn hatched, on by default. Swatch matches the map + legend. */}
                                                <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
                                                    <Checkbox
                                                        checked={!excludedQuals.has(CONFIRMED_LOW_KEY)}
                                                        onCheckedChange={() => toggleDataQual(typeValue, CONFIRMED_LOW_KEY)}
                                                        aria-label="Toggle low-quality contours with independent observations"
                                                        className="mt-0.5"
                                                    />
                                                    <span className="flex flex-col leading-tight">
                                                        <span className="flex items-center gap-1.5">
                                                            Low quality, independent observations
                                                            <HatchSwatch className="h-3 w-3" />
                                                        </span>
                                                        <span className="text-[10px] text-muted-foreground">{DATA_QUAL_DESCRIPTIONS['low']}, hatched on the map</span>
                                                    </span>
                                                </label>
                                                {/* Unconfirmed low + very-low: the noise. One toggle, off by default. */}
                                                <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
                                                    <Checkbox
                                                        checked={unconfirmedLowIndeterminate ? 'indeterminate' : unconfirmedLowVisible}
                                                        onCheckedChange={(v) => setDataQualsVisible(typeValue, LOW_DATA_QUALS, v === true)}
                                                        aria-label="Toggle low-quality contours without independent observations"
                                                        className="mt-0.5"
                                                    />
                                                    <span className="flex flex-col leading-tight">
                                                        <span>Low quality</span>
                                                        <span className="text-[10px] text-muted-foreground">{DATA_QUAL_DESCRIPTIONS['low']}, not independently confirmed</span>
                                                    </span>
                                                </label>
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}

                            {isCharted && (
                                <ThresholdSelect
                                    typeValue={typeValue}
                                    currentThresholdIn={thresholdIn}
                                    onChange={(n) => setThreshold(typeValue, n)}
                                    onReset={() => setThreshold(typeValue, null)}
                                />
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

interface ThresholdSelectProps {
    typeValue: ChartedType
    currentThresholdIn: number
    onChange: (n: number) => void
    onReset: () => void
}

// Threshold as a dropdown of the SLD bin edges the data actually fills (see
// getPopulatedBinBoundaries — empty-band edges are dropped so no two options
// filter to the same set). The first, smallest offered edge is the per-type
// default (marked "· default") and is exactly what the effective threshold
// resolves to when unset, so the map, chart, and dropdown all agree. Picking it
// resets to that default; larger edges tighten the filter on |value| (both
// signs). Below the default isn't offered — that band is the measurement-noise
// deadband, which the chart and (at the default) the map both exclude.
function ThresholdSelect({ typeValue, currentThresholdIn, onChange, onReset }: ThresholdSelectProps) {
    const styleName = getStyleNameForType(typeValue) ?? ''
    const { data: sldBins = [] } = useDisplacementSldBins(styleName)
    const magnitudes = useDisplacementValueMagnitudesForType(typeValue)
    const boundaries = useMemo(() => getPopulatedBinBoundaries(sldBins, magnitudes), [sldBins, magnitudes])
    if (boundaries.length === 0) return null

    const fmt = (n: number) => n.toFixed(1)
    const defaultThreshold = boundaries[0]
    // currentThresholdIn (the effective threshold) defaults to this same floor,
    // so normally it equals defaultThreshold. Clamp up only so a stale sub-floor
    // override (e.g. an old URL) can't render blank against options that start at
    // the floor.
    const selected = fmt(Math.max(currentThresholdIn, defaultThreshold))

    return (
        <div className="flex flex-col gap-1 rounded border border-dashed border-border p-2">
            <Label className="text-xs">Threshold (|in|)</Label>
            <Select
                value={selected}
                onValueChange={(v) => {
                    const n = parseFloat(v)
                    if (Math.abs(n - defaultThreshold) < 1e-6) onReset()
                    else onChange(n)
                }}
            >
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {boundaries.map(b => (
                        <SelectItem key={b} value={fmt(b)}>
                            {fmt(b)} in{Math.abs(b - defaultThreshold) < 1e-6 ? ' · default' : ''}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
                Hides features with |value| below this (keeps both subsidence and uplift). Applies to the map, chart, and stats.
            </p>
        </div>
    )
}

