import { describe, it, expect } from 'vitest'
import { computeGroupSelectionState } from '../use-layer-item-state'
import type { GroupLayerProps, WMSLayerProps } from '@/lib/types/mapping-types'

const wms = (title: string): WMSLayerProps => ({
  type: 'wms',
  title,
  url: 'https://example.com/wms',
  sublayers: [{ name: `ws:${title}` }],
})

describe('computeGroupSelectionState', () => {
  const landSubsidence: GroupLayerProps = {
    type: 'group',
    title: 'Land Subsidence',
    layers: [
      wms('Earth Fissures'),
      {
        type: 'group',
        title: 'Displacement (InSAR)',
        variantSelector: true,
        layers: [wms('Cumulative'), wms('Yearly')],
        companionLayers: [wms('InSAR Coherence Mask')],
      },
    ],
  }

  it('Select All selects primary children only and does not auto-enable companion overlays', () => {
    const state = computeGroupSelectionState(landSubsidence, new Set())
    expect(state.groupCheckboxState).toBe('none')
    expect(state.isGroupVisible).toBe(false)
    expect(state.nextToggleAction).toEqual({
      titles: ['Earth Fissures', 'Cumulative', 'Yearly'],
      select: true,
    })
  })

  it('treats all primary children selected as "all" even while companion overlay is off, and Deselect All clears companions too', () => {
    const state = computeGroupSelectionState(
      landSubsidence,
      new Set(['Earth Fissures', 'Cumulative', 'Yearly']),
    )
    expect(state.groupCheckboxState).toBe('all')
    expect(state.nextToggleAction).toEqual({
      titles: ['Earth Fissures', 'Cumulative', 'Yearly', 'InSAR Coherence Mask'],
      select: false,
    })
  })

  it('marks group as "some" and visible when only a companion overlay is selected', () => {
    const state = computeGroupSelectionState(landSubsidence, new Set(['InSAR Coherence Mask']))
    expect(state.groupCheckboxState).toBe('some')
    expect(state.isGroupVisible).toBe(true)
    expect(state.nextToggleAction).toEqual({
      titles: ['Earth Fissures', 'Cumulative', 'Yearly'],
      select: true,
    })
  })
})
