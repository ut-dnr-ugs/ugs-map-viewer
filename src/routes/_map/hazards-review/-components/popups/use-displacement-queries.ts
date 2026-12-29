import { useCallback, useMemo } from 'react'
import { queryOptions, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { bandShallowMagnitude, getPopulatedBinBoundaries } from './displacement-thresholds'
import type { Feature, Polygon, MultiPolygon } from 'geojson'
import { PROD_GEOSERVER_URL } from '@/lib/constants'
import { queryKeys } from '@/lib/query-keys'
import { fetchAllWfsFeatures } from '@/lib/map/wfs-service'
import { DATA_QUAL_ORDER, DISPLACEMENT_TYPE_NAME, LOW_DATA_QUALS, getStyleNameForType, type DisplacementType } from './displacement-layers'
import { isConfirmedLow, passesDataQuality } from './displacement-quality'
import { binMatches, fetchDisplacementSldBins, getZeroBound, type SldBin } from './displacement-sld-legend'
import { useDisplacementSource, sourceKey, fetchDisplacementFromParquet, parseGlStyleBins, type DisplacementDataSource } from '@/routes/_map/review-stac/-components/displacement-data-source'
import { styleFragmentQueryOptions } from '@/components/maps/pmtiles-layer-source'

export interface DisplacementProps {
    location: string
    type: DisplacementType
    /** Year the observation window closes. Populated for every type. */
    year: number | null
    /** Window open date (timestamp). For Cumulative this is the fixed period start. */
    start_date?: string | null
    end_date?: string | null
    /**
     * Displacement band bounds. The layer stores each contour as a range. Depth
     * and SLD classes key on `value_inches_min` (the deep edge of a subsidence
     * band); thresholds key on the edge nearer zero (see bandShallowMagnitude).
     * The popup shows both. In/year for the Rate surface.
     */
    value_inches_min: number
    value_inches_max: number
    /**
     * Data-quality confidence indicator. Pending backend confirmation on
     * whether this is numeric (0–1 / 0–100) or categorical (e.g. A/B/C);
     * typed permissively until the rollout spec is finalized.
     */
    data_qual?: number | string | null
    /** True when a low/very-low contour was confirmed by independent observations (drawn hatched). */
    independent_confirmation?: boolean | null
}

export type DisplacementFeature = Feature<Polygon | MultiPolygon, DisplacementProps>

// `year` is the window's closing year for every type, so one accessor serves
// charts, filters and popups. String-keyed because it indexes option lists.
export function getBucketYear(props: Pick<DisplacementProps, 'year'>): string | null {
    return props.year == null ? null : String(props.year)
}

async function fetchAllDisplacement(signal?: AbortSignal): Promise<DisplacementFeature[]> {
    return fetchAllWfsFeatures<Polygon | MultiPolygon, DisplacementProps>(
        `${PROD_GEOSERVER_URL}/wfs`,
        DISPLACEMENT_TYPE_NAME,
        { sortBy: 'fid', signal },
    )
}

// Single source of truth for the bulk WFS pull. Every chart/filter/legend that
// needs displacement features goes through this — TanStack dedupes the network
// hit across subscribers and lets `queryClient.prefetchQuery(...)` warm the
// cache without coupling to a component.
export const displacementFeaturesQueryOptions = (source: DisplacementDataSource = { kind: 'wfs' }) => queryOptions({
    queryKey: [...queryKeys.hazards.displacementFeatures(), sourceKey(source)],
    queryFn: ({ signal }) => (source.kind === 'parquet' ? fetchDisplacementFromParquet(source.parquetUrl) : fetchAllDisplacement(signal)),
    // Parquet source: don't fire until the (async) signed URL resolves, or duckdb gets read_parquet('').
    enabled: source.kind === 'parquet' ? !!source.parquetUrl : true,
    // The full-layer pull is expensive; treat as session-stable. gcTime keeps it
    // around long enough that a user toggling layers off+on doesn't refetch.
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
})

// The displacement types the map keys on (each is its own WMS layer).
const YEAR_LOOKUP_TYPES: DisplacementType[] = ['Cumulative', 'Yearly', 'Vertical Displacement Rate']

// Cheap "latest year per type" lookup for the MAP's cql, which needs only the
// year (not geometry). One tiny WFS GetFeature per type — sorted by year
// descending, count=1, year-only — returns in ~0.3s / a few hundred bytes, versus
// the multi-second full-layer bulk pull. Decoupling the map's year from that
// pull is what stops every year-window painting stacked while features load.
async function fetchLatestYearsByType(signal: AbortSignal): Promise<Record<DisplacementType, string | null>> {
    const entries = await Promise.all(YEAR_LOOKUP_TYPES.map(async (type): Promise<[DisplacementType, string | null]> => {
        const url = `${PROD_GEOSERVER_URL}/wfs?` + new URLSearchParams({
            service: 'WFS', version: '2.0.0', request: 'GetFeature',
            typeNames: DISPLACEMENT_TYPE_NAME,
            count: '1',
            sortBy: 'year D',
            propertyName: 'year',
            outputFormat: 'application/json',
            CQL_FILTER: `type='${type}'`,
        }).toString()
        // Throw (don't swallow to null): a rejected query retries and exposes
        // isError, and the map gates on the loading state — never a silent blank.
        const res = await fetch(url, { signal })
        if (!res.ok) throw new Error(`WFS latest-year lookup failed for ${type}: ${res.status}`)
        const fc = await res.json()
        const y = fc?.features?.[0]?.properties?.year
        return [type, y == null ? null : String(y)]
    }))
    return Object.fromEntries(entries) as Record<DisplacementType, string | null>
}

export const displacementLatestYearsQueryOptions = () => queryOptions({
    queryKey: queryKeys.hazards.displacementLatestYears(),
    queryFn: ({ signal }) => fetchLatestYearsByType(signal),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
})

export const displacementSldBinsQueryOptions = (styleName: string, source: DisplacementDataSource, client: QueryClient) => queryOptions({
    queryKey: [...queryKeys.hazards.displacementSldBins(styleName), sourceKey(source)],
    // Parquet bins come from the map's own cached GL style (never GeoServer SLD). A failed fetch errors (and retries)
    // instead of caching an empty bin set for the full staleTime.
    queryFn: () =>
        source.kind === 'parquet'
            ? client.fetchQuery(styleFragmentQueryOptions(source.glStyleUrlByStyle?.[styleName])).then(parseGlStyleBins)
            : fetchDisplacementSldBins(styleName),
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    // Parquet: wait for the catalog-resolved style URL, else we'd cache an empty bin set (blank charts).
    enabled: source.kind === 'parquet' ? !!source.glStyleUrlByStyle?.[styleName] : !!styleName,
})

export function useDisplacementFeatures() {
    return useQuery(displacementFeaturesQueryOptions(useDisplacementSource()))
}

// Per-type slicing pushed through `select` so React Query memoizes the filtered
// array by callback identity — components reading only one type don't re-render
// when an unrelated type's features change shape.
export function useDisplacementFeaturesByType(type: DisplacementType) {
    const source = useDisplacementSource()
    const select = useCallback(
        (features: DisplacementFeature[]) => features.filter(f => f.properties.type === type),
        [type],
    )
    return useQuery({ ...displacementFeaturesQueryOptions(source), select })
}

export function useDisplacementSldBins(styleName: string) {
    return useQuery(displacementSldBinsQueryOptions(styleName, useDisplacementSource(), useQueryClient()))
}

// Resolve the SLD "Zero" deadband for a charted type. Returns null when bins
// aren't loaded yet or the style omits a Zero rule.
export function useDisplacementSldZeroBound(type: DisplacementType): number | null {
    const styleName = getStyleNameForType(type) ?? ''
    const select = useCallback(
        (bins: SldBin[]) => (bins.length > 0 ? getZeroBound(bins) : null),
        [],
    )
    const { data = null } = useQuery({
        ...displacementSldBinsQueryOptions(styleName, useDisplacementSource(), useQueryClient()),
        select,
    })
    return data
}

// Distinct, sorted values of one property across a type's features, derived in
// TanStack `select` so the raw full-layer array never reaches the component.
// Backs the year / basin / data-quality option lists — extractor + sort are the
// only things that differ between them.
function useDistinctByType(
    type: DisplacementType,
    extract: (p: DisplacementProps) => string | null | undefined,
    sort?: (a: string, b: string) => number,
): string[] {
    const select = useCallback((features: DisplacementFeature[]) => {
        const set = new Set<string>()
        for (const f of features) {
            if (f.properties.type !== type) continue
            const v = extract(f.properties)
            if (v) set.add(v)
        }
        return Array.from(set).sort(sort)
    }, [type, extract, sort])
    const { data = [] } = useQuery({ ...displacementFeaturesQueryOptions(useDisplacementSource()), select })
    return data
}

// Module-level extractors/sorters so the `select` callback stays referentially
// stable (TanStack memoizes by callback identity).
const extractDataQual = (p: DisplacementProps) =>
    typeof p.data_qual === 'string' && p.data_qual.trim() ? p.data_qual : null
// data_qual best→worst via DATA_QUAL_ORDER; unknown categories sort last, alphabetically.
const sortByDataQualOrder = (a: string, b: string) => {
    const order = DATA_QUAL_ORDER as readonly string[]
    const ia = order.indexOf(a), ib = order.indexOf(b)
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return a.localeCompare(b)
}

export function useDisplacementYearsForType(type: DisplacementType): string[] {
    return useDistinctByType(type, getBucketYear)
}

const EMPTY_FEATURES: DisplacementFeature[] = []
const EMPTY_BINS: SldBin[] = []

// True when a contour band sits outside the SLD uncertainty deadband (shallow
// edge > 0 and value_inches_min lands in a non-zero SLD bin).
export function clearsSldDeadband(
    props: Pick<DisplacementProps, 'value_inches_min' | 'value_inches_max'>,
    plotBins: readonly SldBin[],
): boolean {
    const { value_inches_min: lo, value_inches_max: hi } = props
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return false
    return bandShallowMagnitude(lo, hi) > 0 && plotBins.some(b => binMatches(b, lo))
}

export type EmptyDisplacementReason =
    | 'deadband-only'
    | 'no-data-for-year'
    | 'hidden-by-quality'
    | 'below-threshold'
    | 'uplift-only'
    | 'no-features'

export type BasinAvailabilityStatus =
    | 'available'
    | 'uplift-only'
    | 'no-data-for-year'
    | 'hidden-by-quality'
    | 'below-threshold'
    | 'deadband-only'

export interface BasinAvailability {
    basin: string
    status: BasinAvailabilityStatus
}

export interface DiagnoseEmptyOptions {
    rawScoped: readonly DisplacementFeature[]
    plotBins: readonly SldBin[]
    excludedQuals: ReadonlySet<string>
    year?: string | null
    threshold?: number
    subsidenceOnly?: boolean
}

// Determine why a scoped set of displacement features produces no plotted rows,
// returning null when at least one row passes every active gate.
export function diagnoseEmptyDisplacement({
    rawScoped,
    plotBins,
    excludedQuals,
    year = null,
    threshold = 0,
    subsidenceOnly = true,
}: DiagnoseEmptyOptions): EmptyDisplacementReason | null {
    if (rawScoped.length === 0 || plotBins.length === 0) return 'no-features'

    const aboveDeadband = rawScoped.filter(f => clearsSldDeadband(f.properties, plotBins))
    if (aboveDeadband.length === 0) return 'deadband-only'

    const candidates = year
        ? aboveDeadband.filter(f => getBucketYear(f.properties) === year)
        : aboveDeadband
    if (candidates.length === 0) {
        // Other years have above-deadband rows, but if every other year also
        // fails quality or threshold, report that active filter instead of
        // claiming data is available in other years.
        const anyQual = excludedQuals.size === 0
            ? aboveDeadband
            : aboveDeadband.filter(f => passesDataQuality(f.properties, excludedQuals))
        if (anyQual.length === 0) return 'hidden-by-quality'
        const anyThresh = threshold > 0
            ? anyQual.filter(f => bandShallowMagnitude(f.properties.value_inches_min, f.properties.value_inches_max) >= threshold)
            : anyQual
        if (anyThresh.length === 0) return 'below-threshold'
        if (subsidenceOnly && !anyThresh.some(f => f.properties.value_inches_min < 0)) return 'uplift-only'
        return 'no-data-for-year'
    }

    const qualPassed = excludedQuals.size === 0
        ? candidates
        : candidates.filter(f => passesDataQuality(f.properties, excludedQuals))
    if (qualPassed.length === 0) return 'hidden-by-quality'

    const threshPassed = threshold > 0
        ? qualPassed.filter(f => bandShallowMagnitude(f.properties.value_inches_min, f.properties.value_inches_max) >= threshold)
        : qualPassed
    if (threshPassed.length === 0) return 'below-threshold'

    if (subsidenceOnly && !threshPassed.some(f => f.properties.value_inches_min < 0)) {
        return 'uplift-only'
    }

    return null
}

// True when at least one above-deadband candidate row in scope is an excluded
// unconfirmed low/very-low contour, so empty-state copy only suggests toggling
// "Low quality" when doing so will actually reveal data.
export function hasHiddenUnconfirmedLow(
    rawScoped: readonly DisplacementFeature[],
    plotBins: readonly SldBin[],
    excludedQuals: ReadonlySet<string>,
    year: string | null = null,
): boolean {
    if (rawScoped.length === 0 || plotBins.length === 0 || excludedQuals.size === 0) return false
    const aboveDeadband = rawScoped.filter(f => clearsSldDeadband(f.properties, plotBins))
    const inYear = year ? aboveDeadband.filter(f => getBucketYear(f.properties) === year) : aboveDeadband
    const candidates = inYear.length > 0 ? inYear : aboveDeadband
    return candidates.some(f => {
        const qual = String(f.properties.data_qual ?? '')
        return !isConfirmedLow(f.properties)
            && (LOW_DATA_QUALS as readonly string[]).includes(qual)
            && excludedQuals.has(qual)
    })
}

export interface ClassifyBasinsOptions {
    type: DisplacementType
    plotBins: readonly SldBin[]
    excludedQuals: ReadonlySet<string>
    effectiveYear: string | null
    threshold?: number
}

export interface DisplacementBasinAvailabilityResult {
    basins: BasinAvailability[]
    /** Years with at least one visible measured contour, per basin. */
    yearsByBasin: Record<string, ReadonlySet<string>>
}

// Classify every distinct basin for a displacement type against SLD deadband,
// active year, Data quality exclusions, and threshold, and index measured years
// per basin for mutual year-picker graying.
export function classifyBasinsForType(
    features: readonly DisplacementFeature[],
    { type, plotBins, excludedQuals, effectiveYear, threshold = 0 }: ClassifyBasinsOptions,
): DisplacementBasinAvailabilityResult {
    const byBasin = new Map<string, DisplacementFeature[]>()
    for (const f of features) {
        if (f.properties.type !== type) continue
        const loc = f.properties.location
        if (!loc) continue
        let list = byBasin.get(loc)
        if (!list) {
            list = []
            byBasin.set(loc, list)
        }
        list.push(f)
    }

    const sortedNames = Array.from(byBasin.keys()).sort()
    const basins: BasinAvailability[] = []
    const yearsByBasin: Record<string, Set<string>> = {}
    const binsLoaded = plotBins.length > 0

    for (const basin of sortedNames) {
        const rows = byBasin.get(basin)
        if (!rows) continue
        const years = new Set<string>()

        if (!binsLoaded) {
            // While SLD bins are still loading, fall back to raw year presence
            // so basins never flash as deadband-only.
            for (const f of rows) {
                const y = getBucketYear(f.properties)
                if (y) years.add(y)
            }
            const status: BasinAvailabilityStatus = effectiveYear && !years.has(effectiveYear)
                ? 'no-data-for-year'
                : 'available'
            basins.push({ basin, status })
            yearsByBasin[basin] = years
            continue
        }

        for (const f of rows) {
            if (!clearsSldDeadband(f.properties, plotBins)) continue
            if (excludedQuals.size > 0 && !passesDataQuality(f.properties, excludedQuals)) continue
            if (threshold > 0 && bandShallowMagnitude(f.properties.value_inches_min, f.properties.value_inches_max) < threshold) continue
            const y = getBucketYear(f.properties)
            if (y) years.add(y)
        }
        yearsByBasin[basin] = years

        const reason = diagnoseEmptyDisplacement({
            rawScoped: rows,
            plotBins,
            excludedQuals,
            year: effectiveYear,
            threshold,
            subsidenceOnly: true,
        })
        const status: BasinAvailabilityStatus = reason === null || reason === 'no-features'
            ? 'available'
            : reason
        basins.push({ basin, status })
    }

    return { basins, yearsByBasin }
}

export interface EmptyDisplacementMessageOptions {
    reason: EmptyDisplacementReason
    scopeLabel?: string | null
    year?: string | null
    zeroBound?: number | null
    threshold?: number
    unit: string
    isRate?: boolean
    unconfirmedLowExcluded?: boolean
}

function formatBound(bound: number): string {
    return String(Number(bound.toFixed(2)))
}

export function formatEmptyDisplacementMessage({
    reason,
    scopeLabel,
    year,
    zeroBound,
    threshold,
    unit,
    isRate = false,
    unconfirmedLowExcluded = false,
}: EmptyDisplacementMessageOptions): string {
    const inScope = scopeLabel ? ` in ${scopeLabel}` : ''
    switch (reason) {
        case 'deadband-only':
            return zeroBound != null && zeroBound > 0
                ? `All measurements${inScope} fall within the ±${formatBound(zeroBound)} ${unit} error range.`
                : `All measurements${inScope} fall within the measurement error range.`
        case 'hidden-by-quality':
            return unconfirmedLowExcluded
                ? `Measured displacement${inScope} is hidden by Data quality under Refine (enable Low quality to show unconfirmed contours).`
                : `Measured displacement${inScope} is hidden by the current Data quality filter under Refine.`
        case 'uplift-only': {
            const yearPhrase = year ? ` in ${year}` : ''
            return isRate
                ? `Measured uplift only${inScope}${yearPhrase} — no subsidence above the error range.`
                : `Measured uplift only${inScope}${yearPhrase} — no subsidence to plot.`
        }
        case 'no-data-for-year':
            return year
                ? `No measured displacement${inScope} for ${year} (data is available in other years).`
                : `No measured displacement${inScope} for the selected year (data is available in other years).`
        case 'below-threshold':
            return `Measured displacement${inScope} is below the ≥ ${(threshold ?? 0).toFixed(1)} ${unit} threshold under Refine.`
        case 'no-features':
            return isRate
                ? 'No basins above the error range in the current filters.'
                : 'No measured subsidence in the current filters.'
    }
}

export function useDisplacementBasinAvailabilityForType(
    type: DisplacementType,
    {
        excludedQuals,
        effectiveYear,
        threshold = 0,
    }: {
        excludedQuals: ReadonlySet<string>
        effectiveYear: string | null
        threshold?: number
    },
): DisplacementBasinAvailabilityResult & {
    isLoading: boolean
    isError: boolean
} {
    const {
        data: features = EMPTY_FEATURES,
        isLoading: featuresLoading,
        isError: featuresError,
    } = useDisplacementFeaturesByType(type)
    const styleName = getStyleNameForType(type) ?? ''
    const {
        data: sldBins = EMPTY_BINS,
        isLoading: binsLoading,
        isError: binsError,
    } = useDisplacementSldBins(styleName)
    const plotBins = useMemo(() => sldBins.filter(b => !b.isZero), [sldBins])

    const classified = useMemo(
        () => classifyBasinsForType(features, { type, plotBins, excludedQuals, effectiveYear, threshold }),
        [features, type, plotBins, excludedQuals, effectiveYear, threshold],
    )

    return {
        ...classified,
        isLoading: featuresLoading || binsLoading,
        isError: featuresError || binsError,
    }
}

export function useDisplacementDataQualsForType(type: DisplacementType): string[] {
    return useDistinctByType(type, extractDataQual, sortByDataQualOrder)
}

// Distinct band shallow-edge magnitudes present for a type, ascending. Backs the
// threshold dropdown: an edge only earns a slot when a real band starts above
// it, so an SLD class the data never fills doesn't yield a redundant option that
// filters identically to the next one.
export function useDisplacementValueMagnitudesForType(type: DisplacementType): number[] {
    const select = useCallback((features: DisplacementFeature[]) => {
        const set = new Set<number>()
        for (const f of features) {
            if (f.properties.type !== type) continue
            const { value_inches_min: lo, value_inches_max: hi } = f.properties
            if (Number.isFinite(lo) && Number.isFinite(hi)) set.add(bandShallowMagnitude(lo, hi))
        }
        return Array.from(set).sort((a, b) => a - b)
    }, [type])
    const { data = [] } = useQuery({ ...displacementFeaturesQueryOptions(useDisplacementSource()), select })
    return data
}

// The per-type default threshold: the smallest data-populated SLD edge (see
// getPopulatedBinBoundaries). Used as the effective default so the map, chart and
// threshold dropdown all agree, and so the map hides the measurement-noise
// deadband by default the way the chart already does. null until both the SLD and
// features have loaded — callers fall back to the SLD deadband, then a constant.
export function useDisplacementDefaultThresholdForType(type: DisplacementType): number | null {
    const styleName = getStyleNameForType(type) ?? ''
    const { data: bins = [] } = useDisplacementSldBins(styleName)
    const magnitudes = useDisplacementValueMagnitudesForType(type)
    return useMemo(() => {
        const edges = getPopulatedBinBoundaries(bins, magnitudes)
        return edges.length > 0 ? edges[0] : null
    }, [bins, magnitudes])
}

// Derive latest year per type from the bulk features array. Used only as the
// fail-loud fallback when the cheap dedicated lookup errors (see
// useDisplacementLatestYearByType) — the year filter is mandatory (no "all years"
// sentinel: picking all years for Cumulative paints every nested window at once
// and makes popups unreadable).
function selectLatestYearsFromFeatures(features: DisplacementFeature[]): Record<DisplacementType, string | null> {
    const latest: Record<string, string | null> = {}
    for (const f of features) {
        const t = f.properties.type
        const y = getBucketYear(f.properties)
        if (!y) continue
        const cur = latest[t]
        if (cur == null || y > cur) latest[t] = y
    }
    return latest as Record<DisplacementType, string | null>
}

export interface DisplacementQualityCaps {
    /** True once any loaded feature reports a non-null data_qual value. */
    dataQual: boolean
}

/**
 * Capability probe for the per-feature data-quality fields. UI surfaces (basin
 * coverage stat, advanced filter) gate on this flag so they stay invisible until
 * the data populates the column. Once data ships, the flag flips on automatically
 * with no caller change.
 *
 * The old numeric `pct_valid` field went away when the layer moved to
 * `hazards_displacement_insar_review`. If a replacement quality metric is
 * surfaced later (e.g. `independent_confirmation` or `avg_temp_coh`), probe it
 * here and add it to DisplacementQualityCaps.
 */
export function useDisplacementHasQualityFields(): DisplacementQualityCaps {
    const select = useCallback((features: DisplacementFeature[]): DisplacementQualityCaps => {
        let dataQual = false
        for (const f of features) {
            if (f.properties.data_qual !== undefined && f.properties.data_qual !== null) {
                dataQual = true
                break
            }
        }
        return { dataQual }
    }, [])
    const { data } = useQuery({ ...displacementFeaturesQueryOptions(useDisplacementSource()), select })
    return data ?? { dataQual: false }
}

// Minimal settled/loading shape of the two year queries, so the pending
// derivation can be unit-tested without a React Query harness.
interface YearQueryState {
    data?: unknown
    isError: boolean
}

// Is the latest-year lookup still genuinely loading? It MUST return false on every
// terminal state, or a lookup failure gates the map to blank forever (the exact bug
// this cheap-lookup + bulk-fallback exists to prevent). By state:
//   cheap in flight (no data, no error)        → pending
//   cheap errored, bulk fallback in flight      → pending
//   cheap has data / bulk fell back / BOTH fail → settled
// On both-fail we settle with no year; the filter then drops the year clause
// (all-years visible) instead of emitting a no-match `year = -1`. Key off
// .data/.isError, not .isPending — a disabled bulk query reports status 'pending'
// in TanStack v5, so bulk's loading state is only meaningful once cheap errored.
export function isLatestYearLookupPending(cheap: YearQueryState, bulk: YearQueryState): boolean {
    return (!cheap.data && !cheap.isError) || (cheap.isError && !bulk.data && !bulk.isError)
}

// One shared object while neither source has data (loading, or both lookups
// failed), so memos keyed on `byType` don't rebuild on every render.
const NO_LATEST_YEARS: Readonly<Record<DisplacementType, string | null>> = {
    'Cumulative': null,
    'Yearly': null,
    'Vertical Displacement Rate': null,
}

// Per-type latest-year map for callers that need to resolve year filters
// across every type in one pass (e.g. cql_filter assembly).
// Latest year per type, from the cheap dedicated lookup (not the full-layer bulk
// pull) so the map's year clause resolves fast and doesn't wait on chart data.
export function useDisplacementLatestYearByType(): { byType: Readonly<Record<DisplacementType, string | null>>; isPending: boolean } {
    const source = useDisplacementSource()
    // The cheap lookup is a GeoServer WFS call; the review (parquet) source has no GeoServer, so it reads the bulk pull.
    const isParquet = source.kind === 'parquet'
    const cheap = useQuery({ ...displacementLatestYearsQueryOptions(), enabled: !isParquet })
    // Fallback source only if the cheap lookup errors — `enabled` keeps the full-layer
    // bulk pull off the happy path.
    const bulk = useQuery({
        ...displacementFeaturesQueryOptions(source),
        select: selectLatestYearsFromFeatures,
        enabled: isParquet ? !!source.parquetUrl : cheap.isError,
    })
    const byType = cheap.data ?? bulk.data ?? NO_LATEST_YEARS
    const isPending = isParquet ? !bulk.data && !bulk.isError : isLatestYearLookupPending(cheap, bulk)
    return { byType, isPending }
}
