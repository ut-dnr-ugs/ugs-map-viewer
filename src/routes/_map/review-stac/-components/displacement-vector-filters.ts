/**
 * MapLibre-expression twin of useDisplacementLayerFilters (which builds GeoServer CQL), for the
 * /review-stac vector displacement layer: `type == X` plus the reviewer's year / shallow-edge
 * threshold / SLD deadband / basin / data-quality filters (including the confirmed-low override).
 */
import { useMemo } from 'react'
import type { ExpressionSpecification } from 'maplibre-gl'
import { isChartedType, LOW_DATA_QUALS, type DisplacementType } from '@/routes/_map/hazards-review/-components/popups/displacement-layers'
import { CONFIRMED_LOW_KEY } from '@/routes/_map/hazards-review/-components/popups/displacement-quality'
import { useDisplacementFilters, useEffectiveThresholdsIn } from '@/routes/_map/hazards-review/-components/popups/displacement-filter-context'
import { useDisplacementLatestYearByType, useDisplacementSldZeroBound } from '@/routes/_map/hazards-review/-components/popups/use-displacement-queries'

/** MapLibre-expression twin of `bandAtLeastCql`: keeps contours whose shallow edge is >= `threshold`. */
export function buildBandAtLeastMaplibreFilter(threshold: number): ExpressionSpecification {
    const minVal: ExpressionSpecification = ['to-number', ['coalesce', ['get', 'value_inches_min'], ['get', 'value_inches']], 0]
    const maxVal: ExpressionSpecification = ['to-number', ['coalesce', ['get', 'value_inches_max'], ['get', 'value_inches_min'], ['get', 'value_inches']], 0]
    return ['any', ['<=', maxVal, -threshold], ['>=', minVal, threshold]]
}

/** MapLibre-expression twin of `dataQualityCql` — keeps confirmed-low contours independent of unconfirmed low. */
export function buildDataQualityMaplibreFilter(excluded: ReadonlySet<string>): ExpressionSpecification | null {
    if (excluded.size === 0) return null
    const lowValues = [...LOW_DATA_QUALS]
    const qualExpr: ExpressionSpecification = ['coalesce', ['get', 'data_qual'], '']
    const isConfirmedLowExpr: ExpressionSpecification = [
        'all',
        ['==', ['get', 'independent_confirmation'], true],
        ['match', qualExpr, lowValues, true, false],
    ]
    const categories = [...excluded].filter((q) => q !== CONFIRMED_LOW_KEY)
    const categoryClause: ExpressionSpecification | null = categories.length > 0
        ? ['!', ['match', qualExpr, categories, true, false]]
        : null

    if (excluded.has(CONFIRMED_LOW_KEY)) {
        const notConfirmedLow: ExpressionSpecification = ['!', isConfirmedLowExpr]
        return categoryClause ? ['all', notConfirmedLow, categoryClause] : notConfirmedLow
    }
    return categoryClause ? ['any', isConfirmedLowExpr, categoryClause] : null
}

export function useDisplacementVectorFilter(type: DisplacementType): ExpressionSpecification {
    const { yearOverridesByType, basinsByType, excludedDataQualsByType } = useDisplacementFilters()
    const effective = useEffectiveThresholdsIn()
    const { byType: latestByType, isPending: latestYearPending } = useDisplacementLatestYearByType()
    const zeroBound = useDisplacementSldZeroBound(type)

    return useMemo(() => {
        const clauses: ExpressionSpecification[] = [['==', ['get', 'type'], type]]
        const year = yearOverridesByType[type] ?? latestByType[type] ?? null
        // `year` holds the window's closing year for every type — same clause as the cql twin.
        if (year) {
            clauses.push(['==', ['to-string', ['get', 'year']], String(year)])
        } else if (latestYearPending) {
            // Avoid flashing all years stacked while latest year resolves.
            return ['all', ['==', ['get', 'type'], type], ['==', ['get', 'year'], -1]]
        }
        if (isChartedType(type) && effective[type] > 0) {
            clauses.push(buildBandAtLeastMaplibreFilter(effective[type]))
        }
        if (zeroBound != null && zeroBound > 0) {
            clauses.push(buildBandAtLeastMaplibreFilter(zeroBound))
        }
        const basins = basinsByType[type]
        if (basins.size > 0) clauses.push(['match', ['get', 'location'], Array.from(basins), true, false])
        const qualityFilter = buildDataQualityMaplibreFilter(excludedDataQualsByType[type])
        if (qualityFilter) clauses.push(qualityFilter)
        return ['all', ...clauses]
    }, [type, yearOverridesByType, latestByType, latestYearPending, effective, zeroBound, basinsByType, excludedDataQualsByType])
}
