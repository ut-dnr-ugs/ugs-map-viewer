// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { parseRuleFilter, type SldBin } from '../displacement-sld-legend'
import { DisplacementFilterProvider } from '../displacement-filter-context'
import { renderDisplacementLayerFilters } from '../displacement-layer-filters'
import { DisplacementLayerCharts } from '../displacement-layer-charts'
import { DisplacementRateStats } from '../displacement-rate-stats'
import {
    displacementFeaturesQueryOptions,
    displacementLatestYearsQueryOptions,
    displacementSldBinsQueryOptions,
    type DisplacementFeature,
    type DisplacementProps,
} from '../use-displacement-queries'
import type { DisplacementType } from '../displacement-layers'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Minimal jsdom polyfills for Radix Select and Recharts ResponsiveContainer.
if (typeof Element !== 'undefined') {
    if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false
    if (!Element.prototype.setPointerCapture) Element.prototype.setPointerCapture = () => {}
    if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {}
    if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
}
if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
    }
}

let mockSearch: Record<string, unknown> = {}
const listeners = new Set<() => void>()

vi.mock('@tanstack/react-router', () => ({
    useSearch: () => mockSearch,
    useNavigate: () => (opts: { search?: (prev: Record<string, unknown>) => Record<string, unknown> }) => {
        if (typeof opts.search === 'function') {
            mockSearch = opts.search(mockSearch)
            listeners.forEach(fn => fn())
        }
    },
}))

vi.mock('@/hooks/use-map', () => ({
    useMap: () => ({ map: null }),
}))

function makeBin(filter: string, isZero = false, name = filter): SldBin {
    const { include, exclude, min, max } = parseRuleFilter(filter)
    return { name, title: name, min, max, color: '#4477aa', isZero, include, exclude }
}

const CUMULATIVE_DEADBAND = "NOT (value_inches_min >= '-1' AND value_inches_min < '1')"
const CUMULATIVE_BINS: SldBin[] = [
    makeBin(`[value_inches_min >= '-5' AND value_inches_min < '-3' AND ${CUMULATIVE_DEADBAND}]`, false, 'sub_3_5'),
    makeBin(`[value_inches_min >= '-3' AND value_inches_min < '-1' AND ${CUMULATIVE_DEADBAND}]`, false, 'sub_1_3'),
    makeBin("[value_inches_min >= '-1' AND value_inches_min < '1']", true, 'zero'),
    makeBin(`[value_inches_min >= '1' AND value_inches_min < '3' AND ${CUMULATIVE_DEADBAND}]`, false, 'up_1_3'),
]

const RATE_DEADBAND = "NOT (value_inches_min >= '-0.3' AND value_inches_min < '0.3')"
const RATE_BINS: SldBin[] = [
    makeBin(`[value_inches_min >= '-0.6' AND value_inches_min < '-0.3' AND ${RATE_DEADBAND}]`, false, 'rate_sub'),
    makeBin("[value_inches_min >= '-0.3' AND value_inches_min < '0.3']", true, 'rate_zero'),
    makeBin(`[value_inches_min >= '0.3' AND value_inches_min < '0.6' AND ${RATE_DEADBAND}]`, false, 'rate_up'),
]

function makeFeature(overrides: Partial<DisplacementProps> & { location: string; value_inches_min: number; value_inches_max: number }): DisplacementFeature {
    return {
        type: 'Feature',
        geometry: {
            type: 'Polygon',
            coordinates: [[[-112, 40], [-112, 40.01], [-111.99, 40.01], [-111.99, 40], [-112, 40]]],
        },
        properties: {
            type: 'Cumulative' as DisplacementType,
            year: 2024,
            start_date: '2017-01-01',
            end_date: '2024-12-31',
            data_qual: 'high',
            independent_confirmation: false,
            ...overrides,
        },
    }
}

const SAMPLE_FEATURES: DisplacementFeature[] = [
    // Cumulative
    makeFeature({ location: 'Antelope Valley', type: 'Cumulative', year: 2024, value_inches_min: -1, value_inches_max: 1 }),
    makeFeature({ location: 'Cache Valley', type: 'Cumulative', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'low', independent_confirmation: false }),
    makeFeature({ location: 'Cedar Valley', type: 'Cumulative', year: 2024, value_inches_min: -3, value_inches_max: -1, data_qual: 'high' }),
    makeFeature({ location: 'Older Basin', type: 'Cumulative', year: 2021, value_inches_min: -3, value_inches_max: -1, data_qual: 'high' }),
    makeFeature({ location: 'Uplift Basin', type: 'Cumulative', year: 2024, value_inches_min: 1, value_inches_max: 3, data_qual: 'high' }),
    // Vertical Displacement Rate
    makeFeature({ location: 'Antelope Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: -0.3, value_inches_max: 0 }),
    makeFeature({ location: 'Antelope Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: 0, value_inches_max: 0.3 }),
    makeFeature({ location: 'Cache Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: -0.6, value_inches_max: -0.3, data_qual: 'low', independent_confirmation: false }),
    makeFeature({ location: 'Cedar Valley', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: -0.6, value_inches_max: -0.3, data_qual: 'high' }),
    makeFeature({ location: 'Uplift Basin', type: 'Vertical Displacement Rate', year: 2024, value_inches_min: 0.3, value_inches_max: 0.6, data_qual: 'high' }),
]

function createSeededClient() {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    const wfsSource = { kind: 'wfs' } as const
    client.setQueryData(displacementFeaturesQueryOptions(wfsSource).queryKey, SAMPLE_FEATURES)
    client.setQueryData(displacementLatestYearsQueryOptions().queryKey, {
        'Cumulative': '2024',
        'Yearly': '2024',
        'Vertical Displacement Rate': '2024',
    })
    client.setQueryData(
        displacementSldBinsQueryOptions('hazards_displacement_insar_cumulative', wfsSource, client).queryKey,
        CUMULATIVE_BINS,
    )
    client.setQueryData(
        displacementSldBinsQueryOptions('hazards_displacement_insar_velocity', wfsSource, client).queryKey,
        RATE_BINS,
    )
    return client
}

function setBasinFilter(type: DisplacementType, basins: string[], opts?: { excludedQuals?: string[]; threshold?: number }) {
    const payload: Record<string, unknown> = { basins: { [type]: basins } }
    if (opts?.excludedQuals) payload.excludedQuals = { [type]: opts.excludedQuals }
    if (opts?.threshold !== undefined) payload.thresholds = { [type]: opts.threshold }
    mockSearch = { filters: { 'Displacement Contours': JSON.stringify(payload) } }
}

describe('DisplacementLayerFilters empty-basin handling', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
        mockSearch = {}
        listeners.clear()
        container = document.createElement('div')
        document.body.appendChild(container)
        root = createRoot(container)
    })

    afterEach(() => {
        act(() => root.unmount())
        vi.restoreAllMocks()
        document.body.innerHTML = ''
    })

    function mountFilters(client: QueryClient) {
        const render = () => {
            act(() => {
                root.render(
                    <QueryClientProvider client={client}>
                        <DisplacementFilterProvider>
                            {renderDisplacementLayerFilters('Displacement Contours - Cumulative')}
                        </DisplacementFilterProvider>
                    </QueryClientProvider>,
                )
            })
        }
        listeners.add(render)
        render()
        return render
    }

    it('keeps all basins listed with plain names, greys out within-error/quality/year basins, and updates dynamically when Low quality is toggled', () => {
        const client = createSeededClient()
        mountFilters(client)

        expect(container.textContent).toContain('Greyed-out basins have no visible data in the current filters.')
        expect(container.textContent).not.toContain('omitted')

        // Open the basin dropdown to inspect options.
        const trigger = container.querySelector('button[aria-label="Add a basin to the filter"]') as HTMLButtonElement
        expect(trigger).not.toBeNull()
        act(() => {
            trigger.focus()
            trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        })

        const items = Array.from(document.querySelectorAll('[role="option"]'))
        expect(items.map(el => el.textContent)).toEqual([
            'Antelope Valley',
            'Cache Valley',
            'Cedar Valley',
            'Older Basin',
            'Uplift Basin',
        ])

        const antelopeItem = items.find(el => el.textContent === 'Antelope Valley')
        expect(antelopeItem?.getAttribute('data-muted')).toBe('true')
        expect(antelopeItem?.getAttribute('data-disabled')).toBeNull()
        expect(antelopeItem?.classList.contains('opacity-50')).toBe(false)
        const descId = antelopeItem?.getAttribute('aria-describedby')
        expect(descId).toBeTruthy()
        expect(document.getElementById(descId ?? '')?.textContent).toBe('No visible data in the current filters')

        const cacheItem = items.find(el => el.textContent === 'Cache Valley')
        expect(cacheItem?.getAttribute('data-muted')).toBe('true')
        expect(cacheItem?.getAttribute('data-disabled')).toBeNull()

        const cedarItem = items.find(el => el.textContent === 'Cedar Valley')
        expect(cedarItem?.getAttribute('data-muted')).toBeNull()

        const olderItem = items.find(el => el.textContent === 'Older Basin')
        expect(olderItem?.getAttribute('data-muted')).toBe('true')

        const upliftItem = items.find(el => el.textContent === 'Uplift Basin')
        expect(upliftItem?.getAttribute('data-muted')).toBeNull()

        // Close dropdown, open Refine, and toggle Low quality ON.
        act(() => {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        })
        const refineBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('Refine'))
        expect(refineBtn).toBeDefined()
        act(() => {
            if (refineBtn) refineBtn.click()
        })

        const lowQualCheckbox = container.querySelector('button[aria-label="Toggle low-quality contours without independent observations"]') as HTMLButtonElement
        expect(lowQualCheckbox).not.toBeNull()
        act(() => lowQualCheckbox.click())

        // Re-open the basin dropdown: Cache Valley is now active (no longer muted), Antelope Valley stays muted.
        const triggerAfter = container.querySelector('button[aria-label="Add a basin to the filter"]') as HTMLButtonElement | null
        expect(triggerAfter).not.toBeNull()
        act(() => {
            triggerAfter?.focus()
            triggerAfter?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
        })
        const itemsAfter = Array.from(document.querySelectorAll('[role="option"]'))
        const cacheAfter = itemsAfter.find(el => el.textContent === 'Cache Valley')
        expect(cacheAfter).toBeDefined()
        expect(cacheAfter?.getAttribute('data-muted')).toBeNull()
        const antelopeAfter = itemsAfter.find(el => el.textContent === 'Antelope Valley')
        expect(antelopeAfter?.getAttribute('data-muted')).toBe('true')
    })

    it('shows a disabled loading placeholder while WFS features are pending and hides the greyed-out caption', () => {
        vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}))
        const pendingClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        })
        mountFilters(pendingClient)
        const trigger = container.querySelector('button[aria-label="Add a basin to the filter"]') as HTMLButtonElement | null
        expect(trigger?.disabled).toBe(true)
        expect(container.textContent).toContain('Loading basins…')
        expect(container.textContent).not.toContain('Greyed-out basins')
    })

    it('surfaces an error message and disables the select when the displacement query fails', async () => {
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('WFS 500'))
        const errorClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        })
        mountFilters(errorClient)
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 0))
        })
        const trigger = container.querySelector('button[aria-label="Add a basin to the filter"]') as HTMLButtonElement | null
        expect(trigger?.disabled).toBe(true)
        expect(container.textContent).toContain('Basins unavailable')
        expect(container.textContent).toContain('Failed to load basins.')
        expect(container.textContent).not.toContain('Greyed-out basins')
    })
})

describe('DisplacementLayerCharts empty-state explanations', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
        mockSearch = {}
        listeners.clear()
        container = document.createElement('div')
        document.body.appendChild(container)
        root = createRoot(container)
    })

    afterEach(() => {
        act(() => root.unmount())
        vi.restoreAllMocks()
        document.body.innerHTML = ''
    })

    function mountCharts(client: QueryClient, mode: 'panel' | 'analysis' = 'panel') {
        act(() => {
            root.render(
                <QueryClientProvider client={client}>
                    <DisplacementFilterProvider>
                        <DisplacementLayerCharts typeValue="Cumulative" layerTitle="Displacement Contours - Cumulative" mode={mode} />
                    </DisplacementFilterProvider>
                </QueryClientProvider>,
            )
        })
    }

    it('explains measurement error range when a within-error basin is selected', () => {
        setBasinFilter('Cumulative', ['Antelope Valley'])
        mountCharts(createSeededClient())
        expect(container.textContent).toContain('All measurements in Antelope Valley fall within the ±1 in error range.')
        expect(container.textContent?.toLowerCase()).not.toContain('deadband')
    })

    it('explains Data quality filtering when an unconfirmed low-quality basin is selected', () => {
        setBasinFilter('Cumulative', ['Cache Valley'])
        mountCharts(createSeededClient())
        expect(container.textContent).toContain('Measured displacement in Cache Valley is hidden by Data quality under Refine (enable Low quality to show unconfirmed contours).')
    })

    it('does not advise enabling Low quality when High quality was unchecked on a high-quality-only basin', () => {
        setBasinFilter('Cumulative', ['Cedar Valley'], { excludedQuals: ['high', 'low', 'very low', 'unknown'] })
        mountCharts(createSeededClient())
        const summary = container.querySelector('p')?.textContent ?? ''
        const depthFigure = container.querySelector('[role="figure"]')?.textContent ?? ''
        expect(summary).toBe('Measured displacement in Cedar Valley is hidden by the current Data quality filter under Refine.')
        expect(depthFigure).toBe('Measured displacement in Cedar Valley is hidden by the current Data quality filter under Refine.')
    })

    it('explains below-threshold when a raised Refine threshold hides a basin', () => {
        setBasinFilter('Cumulative', ['Cedar Valley'], { threshold: 3 })
        mountCharts(createSeededClient())
        expect(container.textContent).toContain('Measured displacement in Cedar Valley is below the ≥ 3.0 in threshold under Refine.')
    })

    it('explains uplift-only when an uplift-only basin is selected', () => {
        setBasinFilter('Cumulative', ['Uplift Basin'])
        mountCharts(createSeededClient())
        expect(container.textContent).toContain('Measured uplift only in Uplift Basin in 2024 — no subsidence to plot.')
    })

    it('explains empty state in analysis pop-out mode', () => {
        setBasinFilter('Cumulative', ['Cache Valley'])
        mountCharts(createSeededClient(), 'analysis')
        expect(container.textContent).toContain('Measured displacement in Cache Valley is hidden by Data quality under Refine')
    })
})

describe('DisplacementRateStats empty-state explanations', () => {
    let container: HTMLDivElement
    let root: Root

    beforeEach(() => {
        mockSearch = {}
        listeners.clear()
        container = document.createElement('div')
        document.body.appendChild(container)
        root = createRoot(container)
    })

    afterEach(() => {
        act(() => root.unmount())
        vi.restoreAllMocks()
        document.body.innerHTML = ''
    })

    function mountRate(client: QueryClient, mode: 'panel' | 'analysis' = 'panel') {
        act(() => {
            root.render(
                <QueryClientProvider client={client}>
                    <DisplacementFilterProvider>
                        <DisplacementRateStats layerTitle="Displacement Contours - Vertical Displacement Rate" mode={mode} />
                    </DisplacementFilterProvider>
                </QueryClientProvider>,
            )
        })
    }

    it('explains ±0.3 in/year error range for Antelope Valley on Rate without using deadband jargon', () => {
        setBasinFilter('Vertical Displacement Rate', ['Antelope Valley'])
        mountRate(createSeededClient())
        expect(container.textContent).toContain('All measurements in Antelope Valley fall within the ±0.3 in/year error range.')
        expect(container.textContent?.toLowerCase()).not.toContain('deadband')
    })

    it('explains Data quality filtering for Cache Valley on Rate', () => {
        setBasinFilter('Vertical Displacement Rate', ['Cache Valley'])
        mountRate(createSeededClient())
        expect(container.textContent).toContain('Measured displacement in Cache Valley is hidden by Data quality under Refine')
    })

    it('explains uplift-only for Uplift Basin on Rate', () => {
        setBasinFilter('Vertical Displacement Rate', ['Uplift Basin'])
        mountRate(createSeededClient())
        expect(container.textContent).toContain('Measured uplift only in Uplift Basin in 2024 — no subsidence above the error range.')
    })

    it('explains empty state in Rate analysis pop-out mode without using deadband jargon', () => {
        setBasinFilter('Vertical Displacement Rate', ['Antelope Valley'])
        mountRate(createSeededClient(), 'analysis')
        expect(container.textContent).toContain('All measurements in Antelope Valley fall within the ±0.3 in/year error range.')
        expect(container.textContent?.toLowerCase()).not.toContain('deadband')
    })

    it('surfaces an error banner on Rate when queries fail', async () => {
        vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('WFS 500'))
        const errorClient = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        })
        mountRate(errorClient)
        await act(async () => {
            await new Promise(resolve => setTimeout(resolve, 0))
        })
        expect(container.textContent).toContain('Failed to load stats.')
    })
})
