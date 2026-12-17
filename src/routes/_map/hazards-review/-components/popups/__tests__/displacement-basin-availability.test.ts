import { describe, it, expect } from 'vitest'
import { DEFAULT_EXCLUDED_DATA_QUALS, type DisplacementType } from '../displacement-layers'
import { parseRuleFilter, type SldBin } from '../displacement-sld-legend'
import {
    classifyBasinsForType,
    clearsSldDeadband,
    diagnoseEmptyDisplacement,
    formatEmptyDisplacementMessage,
    hasHiddenUnconfirmedLow,
    type DisplacementFeature,
    type DisplacementProps,
} from '../use-displacement-queries'

function makeBin(filter: string, isZero = false, name = filter): SldBin {
    const { include, exclude, min, max } = parseRuleFilter(filter)
    return { name, title: name, min, max, color: '#888888', isZero, include, exclude }
}

const CUMULATIVE_DEADBAND = "NOT (value_inches_min >= '-1' AND value_inches_min < '1')"
const CUMULATIVE_SLD_BINS: SldBin[] = [
    makeBin(`[value_inches_min >= '-5' AND value_inches_min < '-3' AND ${CUMULATIVE_DEADBAND}]`, false, 'sub_3_5'),
    makeBin(`[value_inches_min >= '-3' AND value_inches_min < '-1' AND ${CUMULATIVE_DEADBAND}]`, false, 'sub_1_3'),
    makeBin("[value_inches_min >= '-1' AND value_inches_min < '1']", true, 'zero'),
    makeBin(`[value_inches_min >= '1' AND value_inches_min < '3' AND ${CUMULATIVE_DEADBAND}]`, false, 'up_1_3'),
    makeBin(`[value_inches_min >= '3' AND value_inches_min < '5' AND ${CUMULATIVE_DEADBAND}]`, false, 'up_3_5'),
]
const CUMULATIVE_PLOT_BINS = CUMULATIVE_SLD_BINS.filter(b => !b.isZero)

const RATE_DEADBAND = "NOT (value_inches_min >= '-0.3' AND value_inches_min < '0.3')"
const RATE_SLD_BINS: SldBin[] = [
    makeBin(`[value_inches_min >= '-0.6' AND value_inches_min < '-0.3' AND ${RATE_DEADBAND}]`, false, 'rate_sub'),
    makeBin("[value_inches_min >= '-0.3' AND value_inches_min < '0.3']", true, 'rate_zero'),
    makeBin(`[value_inches_min >= '0.3' AND value_inches_min < '0.6' AND ${RATE_DEADBAND}]`, false, 'rate_up'),
]
const RATE_PLOT_BINS = RATE_SLD_BINS.filter(b => !b.isZero)

const DEFAULT_EXCLUDED = new Set<string>(DEFAULT_EXCLUDED_DATA_QUALS)
const NO_EXCLUDED = new Set<string>()

function feature(overrides: Partial<DisplacementProps> & { location: string; value_inches_min: number; value_inches_max: number }): DisplacementFeature {
    return {
        type: 'Feature',
        geometry: {
            type: 'Polygon',
            coordinates: [[[-112, 40], [-112, 40.01], [-111.99, 40.01], [-111.99, 40], [-112, 40]]],
        },
        properties: {
            type: 'Cumulative' as DisplacementType,
            year: 2024,
            data_qual: 'high',
            independent_confirmation: false,
            ...overrides,
        },
    }
}

describe('clearsSldDeadband', () => {
    it('rejects Antelope Valley deadband shapes on Cumulative, Yearly, and Rate', () => {
        expect(clearsSldDeadband({ value_inches_min: -1, value_inches_max: 1 }, CUMULATIVE_PLOT_BINS)).toBe(false)
        expect(clearsSldDeadband({ value_inches_min: -1, value_inches_max: 0 }, CUMULATIVE_PLOT_BINS)).toBe(false)
        expect(clearsSldDeadband({ value_inches_min: 0, value_inches_max: 1 }, CUMULATIVE_PLOT_BINS)).toBe(false)
        expect(clearsSldDeadband({ value_inches_min: -0.3, value_inches_max: 0 }, RATE_PLOT_BINS)).toBe(false)
        expect(clearsSldDeadband({ value_inches_min: 0, value_inches_max: 0.3 }, RATE_PLOT_BINS)).toBe(false)
    })

    it('accepts measured subsidence and uplift bands outside the SLD deadband', () => {
        expect(clearsSldDeadband({ value_inches_min: -3, value_inches_max: -1 }, CUMULATIVE_PLOT_BINS)).toBe(true)
        expect(clearsSldDeadband({ value_inches_min: 1, value_inches_max: 3 }, CUMULATIVE_PLOT_BINS)).toBe(true)
        expect(clearsSldDeadband({ value_inches_min: -0.6, value_inches_max: -0.3 }, RATE_PLOT_BINS)).toBe(true)
        expect(clearsSldDeadband({ value_inches_min: 0.3, value_inches_max: 0.6 }, RATE_PLOT_BINS)).toBe(true)
    })

    it('rejects non-finite bounds', () => {
        expect(clearsSldDeadband({ value_inches_min: Number.NaN, value_inches_max: -1 }, CUMULATIVE_PLOT_BINS)).toBe(false)
        expect(clearsSldDeadband({ value_inches_min: -3, value_inches_max: Number.POSITIVE_INFINITY }, CUMULATIVE_PLOT_BINS)).toBe(false)
    })
})

describe('classifyBasinsForType', () => {
    it('classifies 100% deadband-only basins across Cumulative, Yearly, and Rate (Antelope Valley shape)', () => {
        const cumulativeFeatures = [
            feature({ location: 'Antelope Valley', type: 'Cumulative', year: 2023, value_inches_min: -1, value_inches_max: 1 }),
            feature({ location: 'Antelope Valley', type: 'Cumulative', year: 2024, value_inches_min: -1, value_inches_max: 1 }),
        ]
        const yearlyFeatures = [
            feature({ location: 'Antelope Valley', type: 'Yearly', year: 2024, value_inches_min: -1, value_inches_max: 0 }),
            feature({ location: 'Antelope Valley', type: 'Yearly', year: 2024, value_inches_min: 0, value_inches_max: 1 }),
        ]
        const rateFeatures = [
            feature({ location: 'Antelope Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: -0.3, value_inches_max: 0 }),
            feature({ location: 'Antelope Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: 0, value_inches_max: 0.3 }),
        ]

        expect(classifyBasinsForType(cumulativeFeatures, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: NO_EXCLUDED,
            effectiveYear: '2024',
        }).basins).toEqual([{ basin: 'Antelope Valley', status: 'deadband-only' }])

        expect(classifyBasinsForType(yearlyFeatures, {
            type: 'Yearly',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: NO_EXCLUDED,
            effectiveYear: '2024',
        }).basins).toEqual([{ basin: 'Antelope Valley', status: 'deadband-only' }])

        expect(classifyBasinsForType(rateFeatures, {
            type: 'Vertical Displacement Rate',
            plotBins: RATE_PLOT_BINS,
            excludedQuals: NO_EXCLUDED,
            effectiveYear: '2024',
        }).basins).toEqual([{ basin: 'Antelope Valley', status: 'deadband-only' }])
    })

    it('classifies unconfirmed low-quality basins as hidden-by-quality by default and available when toggled on (Cache Valley shape)', () => {
        const features = [
            feature({ location: 'Cache Valley', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: false }),
            feature({ location: 'Cache Valley', year: 2024, value_inches_min: -5, value_inches_max: -3, data_qual: 'very low', independent_confirmation: null }),
            feature({ location: 'Confirmed Basin', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: true }),
        ]

        const defaultResult = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
        })
        expect(defaultResult.basins).toEqual([
            { basin: 'Cache Valley', status: 'hidden-by-quality' },
            { basin: 'Confirmed Basin', status: 'available' },
        ])
        expect(defaultResult.yearsByBasin['Cache Valley']?.size ?? 0).toBe(0)
        expect(Array.from(defaultResult.yearsByBasin['Confirmed Basin'] ?? [])).toEqual(['2024'])

        const withLowEnabled = new Set<string>(['unknown'])
        const enabledResult = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: withLowEnabled,
            effectiveYear: '2024',
        })
        expect(enabledResult.basins).toEqual([
            { basin: 'Cache Valley', status: 'available' },
            { basin: 'Confirmed Basin', status: 'available' },
        ])
        expect(Array.from(enabledResult.yearsByBasin['Cache Valley'] ?? [])).toEqual(['2024'])
    })

    it('classifies uplift-only basins separately from subsiding basins', () => {
        const features = [
            feature({ location: 'Both Basin', year: 2024, value_inches_min: 1, value_inches_max: 3 }),
            feature({ location: 'Both Basin', year: 2024, value_inches_min: -3, value_inches_max: -1 }),
            feature({ location: 'Uplift Basin', year: 2024, value_inches_min: 1, value_inches_max: 3 }),
        ]

        const result = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
        })
        expect(result.basins).toEqual([
            { basin: 'Both Basin', status: 'available' },
            { basin: 'Uplift Basin', status: 'uplift-only' },
        ])
    })

    it('classifies basins with measured rows only in other years as no-data-for-year', () => {
        const features = [
            feature({ location: 'Older Basin', year: 2021, value_inches_min: -3, value_inches_max: -1 }),
            feature({ location: 'Older Basin', year: 2024, value_inches_min: -1, value_inches_max: 1 }),
        ]

        const for2024 = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
        })
        expect(for2024.basins).toEqual([{ basin: 'Older Basin', status: 'no-data-for-year' }])
        // Deadband-only 2024 row must not mark 2024 as having measured data for the year picker.
        expect(Array.from(for2024.yearsByBasin['Older Basin'] ?? [])).toEqual(['2021'])

        const for2021 = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2021',
        })
        expect(for2021.basins).toEqual([{ basin: 'Older Basin', status: 'available' }])
    })

    it('classifies basins hidden by a raised Refine threshold as below-threshold', () => {
        const features = [
            feature({ location: 'Shallow Basin', year: 2024, value_inches_min: -3, value_inches_max: -1 }),
            feature({ location: 'Deep Basin', year: 2024, value_inches_min: -5, value_inches_max: -3 }),
        ]

        const result = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
            threshold: 3,
        })
        expect(result.basins).toEqual([
            { basin: 'Deep Basin', status: 'available' },
            { basin: 'Shallow Basin', status: 'below-threshold' },
        ])
    })

    it('ignores features belonging to other displacement types', () => {
        const features = [
            feature({ location: 'Antelope Valley', type: 'Cumulative', year: 2024, value_inches_min: -1, value_inches_max: 1 }),
            feature({ location: 'Antelope Valley', type: 'Yearly', year: 2024, value_inches_min: -3, value_inches_max: -1 }),
        ]

        const result = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
        })
        expect(result.basins).toEqual([{ basin: 'Antelope Valley', status: 'deadband-only' }])
    })

    it('does not hide basins as deadband-only while SLD plotBins are still empty', () => {
        const features = [
            feature({ location: 'Cedar Valley', year: 2024, value_inches_min: -3, value_inches_max: -1 }),
            feature({ location: 'Older Basin', year: 2021, value_inches_min: -3, value_inches_max: -1 }),
        ]

        const result = classifyBasinsForType(features, {
            type: 'Cumulative',
            plotBins: [],
            excludedQuals: DEFAULT_EXCLUDED,
            effectiveYear: '2024',
        })
        expect(result.basins).toEqual([
            { basin: 'Cedar Valley', status: 'available' },
            { basin: 'Older Basin', status: 'no-data-for-year' },
        ])
    })
})

describe('diagnoseEmptyDisplacement', () => {
    it('distinguishes subsidence-only views from both-signs views for uplift-only basins', () => {
        const upliftOnly = [
            feature({ location: 'Uplift Basin', year: 2024, value_inches_min: 1, value_inches_max: 3 }),
        ]

        expect(diagnoseEmptyDisplacement({
            rawScoped: upliftOnly,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: '2024',
            threshold: 1,
            subsidenceOnly: true,
        })).toBe('uplift-only')

        // Stacked Uplift/Subsidence bar chart plots uplift, so it is NOT empty.
        expect(diagnoseEmptyDisplacement({
            rawScoped: upliftOnly,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: null,
            threshold: 1,
            subsidenceOnly: false,
        })).toBeNull()
    })

    it('distinguishes year-scoped KPIs from all-years trend charts for year-filtered basins', () => {
        const olderOnly = [
            feature({ location: 'Older Basin', year: 2021, value_inches_min: -3, value_inches_max: -1 }),
        ]

        expect(diagnoseEmptyDisplacement({
            rawScoped: olderOnly,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: '2024',
            threshold: 1,
            subsidenceOnly: true,
        })).toBe('no-data-for-year')

        expect(diagnoseEmptyDisplacement({
            rawScoped: olderOnly,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: null,
            threshold: 1,
            subsidenceOnly: true,
        })).toBeNull()
    })

    it('returns no-features when rawScoped or plotBins is empty', () => {
        const row = [feature({ location: 'Antelope Valley', year: 2024, value_inches_min: -1, value_inches_max: 1 })]
        expect(diagnoseEmptyDisplacement({
            rawScoped: [],
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            subsidenceOnly: true,
        })).toBe('no-features')

        expect(diagnoseEmptyDisplacement({
            rawScoped: row,
            plotBins: [],
            excludedQuals: DEFAULT_EXCLUDED,
            subsidenceOnly: true,
        })).toBe('no-features')
    })

    it('reports hidden-by-quality or below-threshold rather than no-data-for-year when other years also fail active filters', () => {
        const lowInOtherYear = [
            feature({ location: 'Older Low Basin', year: 2021, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: false }),
        ]
        expect(diagnoseEmptyDisplacement({
            rawScoped: lowInOtherYear,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: '2024',
            threshold: 1,
            subsidenceOnly: true,
        })).toBe('hidden-by-quality')

        const shallowInOtherYear = [
            feature({ location: 'Older Shallow Basin', year: 2021, value_inches_min: -3, value_inches_max: -1, data_qual: 'high' }),
        ]
        expect(diagnoseEmptyDisplacement({
            rawScoped: shallowInOtherYear,
            plotBins: CUMULATIVE_PLOT_BINS,
            excludedQuals: DEFAULT_EXCLUDED,
            year: '2024',
            threshold: 3,
            subsidenceOnly: true,
        })).toBe('below-threshold')
    })
})

describe('hasHiddenUnconfirmedLow', () => {
    it('is true when excluded unconfirmed low/very-low contours exist in scope', () => {
        const rows = [
            feature({ location: 'Cache Valley', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: false }),
        ]
        expect(hasHiddenUnconfirmedLow(rows, CUMULATIVE_PLOT_BINS, DEFAULT_EXCLUDED, '2024')).toBe(true)
    })

    it('is false when hidden contours are high quality, confirmed low, or unknown', () => {
        const highOnly = [
            feature({ location: 'Cedar Valley', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'high' }),
        ]
        const highExcluded = new Set<string>([...DEFAULT_EXCLUDED_DATA_QUALS, 'high'])
        expect(hasHiddenUnconfirmedLow(highOnly, CUMULATIVE_PLOT_BINS, highExcluded, '2024')).toBe(false)

        const confirmedOnly = [
            feature({ location: 'Confirmed Basin', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: true }),
        ]
        const confirmedExcluded = new Set<string>([...DEFAULT_EXCLUDED_DATA_QUALS, 'confirmed low'])
        expect(hasHiddenUnconfirmedLow(confirmedOnly, CUMULATIVE_PLOT_BINS, confirmedExcluded, '2024')).toBe(false)

        const unknownOnly = [
            feature({ location: 'Unknown Basin', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'unknown' }),
        ]
        expect(hasHiddenUnconfirmedLow(unknownOnly, CUMULATIVE_PLOT_BINS, DEFAULT_EXCLUDED, '2024')).toBe(false)
    })
})

describe('formatEmptyDisplacementMessage', () => {
    it('explains measurement error range with the bound and unit without using deadband jargon', () => {
        expect(formatEmptyDisplacementMessage({
            reason: 'deadband-only',
            scopeLabel: 'Antelope Valley',
            zeroBound: 1,
            unit: 'in',
        })).toBe('All measurements in Antelope Valley fall within the ±1 in error range.')

        expect(formatEmptyDisplacementMessage({
            reason: 'deadband-only',
            scopeLabel: 'Antelope Valley',
            zeroBound: 0.3,
            unit: 'in/year',
            isRate: true,
        })).toBe('All measurements in Antelope Valley fall within the ±0.3 in/year error range.')
    })

    it('explains Data quality filtering and points to Low quality only when unconfirmed low is excluded', () => {
        expect(formatEmptyDisplacementMessage({
            reason: 'hidden-by-quality',
            scopeLabel: 'Cache Valley',
            unit: 'in',
            unconfirmedLowExcluded: true,
        })).toBe('Measured displacement in Cache Valley is hidden by Data quality under Refine (enable Low quality to show unconfirmed contours).')

        expect(formatEmptyDisplacementMessage({
            reason: 'hidden-by-quality',
            scopeLabel: 'Cache Valley',
            unit: 'in',
            unconfirmedLowExcluded: false,
        })).toBe('Measured displacement in Cache Valley is hidden by the current Data quality filter under Refine.')
    })

    it('explains uplift-only, year-filtered, and below-threshold states', () => {
        expect(formatEmptyDisplacementMessage({
            reason: 'uplift-only',
            scopeLabel: 'Uplift Basin',
            year: '2024',
            unit: 'in',
        })).toBe('Measured uplift only in Uplift Basin in 2024 — no subsidence to plot.')

        expect(formatEmptyDisplacementMessage({
            reason: 'uplift-only',
            scopeLabel: 'Uplift Basin',
            unit: 'in/year',
            isRate: true,
        })).toBe('Measured uplift only in Uplift Basin — no subsidence above the error range.')

        expect(formatEmptyDisplacementMessage({
            reason: 'no-features',
            unit: 'in/year',
            isRate: true,
        })).toBe('No basins above the error range in the current filters.')

        expect(formatEmptyDisplacementMessage({
            reason: 'no-data-for-year',
            scopeLabel: 'Older Basin',
            year: '2024',
            unit: 'in',
        })).toBe('No measured displacement in Older Basin for 2024 (data is available in other years).')

        expect(formatEmptyDisplacementMessage({
            reason: 'below-threshold',
            scopeLabel: 'Shallow Basin',
            threshold: 3,
            unit: 'in',
        })).toBe('Measured displacement in Shallow Basin is below the ≥ 3.0 in threshold under Refine.')
    })
})
