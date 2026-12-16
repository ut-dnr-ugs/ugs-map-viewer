import { describe, it, expect } from 'vitest'
import layersConfig from '../-data/layers/layers'
import { TEMPORAL_COHERENCE_INFO } from '../-components/popups/displacement-layers'
import {
  findAncestorGroupTitles,
  findLayerByTitle,
  flattenDataLayersWithAncestors,
  isWMSLayer,
} from '@/lib/map/layer-utils'

describe('hazards-review InSAR Coherence Mask config', () => {
  it('configures hazards:hazards_insar_mask_all with default GeoServer style, 0.5 opacity, off by default, and non-queryable', () => {
    const mask = findLayerByTitle(layersConfig, 'InSAR Coherence Mask')
    expect(mask).not.toBeNull()
    expect(mask && isWMSLayer(mask)).toBe(true)
    if (!mask || !isWMSLayer(mask)) return

    expect(mask.visible).toBe(false)
    expect(mask.opacity).toBe(0.5)
    expect(mask.styleName).toBeUndefined()
    expect(mask.maxScale).toBeUndefined()
    expect(mask.infoPopover).toBe(TEMPORAL_COHERENCE_INFO)
    expect(mask.sublayers).toEqual([
      {
        name: 'hazards:hazards_insar_mask_all',
        popupEnabled: false,
        queryable: false,
      },
    ])
  })

  it('nests InSAR Coherence Mask under Land Subsidence -> Displacement (InSAR)', () => {
    expect(findAncestorGroupTitles(layersConfig, 'InSAR Coherence Mask')).toEqual([
      'Land Subsidence',
      'Displacement (InSAR)',
    ])
  })

  it('flattens InSAR Coherence Mask after all displacement contours so it stacks below them on the map', () => {
    const titles = flattenDataLayersWithAncestors(layersConfig).map(e => e.layer.title)
    const maskIdx = titles.indexOf('InSAR Coherence Mask')
    const contourTitles = [
      'Displacement Contours - Cumulative',
      'Displacement Contours - Yearly',
      'Displacement Contours - Vertical Displacement Rate',
    ]

    expect(maskIdx).toBeGreaterThan(-1)
    for (const contourTitle of contourTitles) {
      const contourIdx = titles.indexOf(contourTitle)
      expect(contourIdx).toBeGreaterThan(-1)
      expect(maskIdx).toBeGreaterThan(contourIdx)
    }
  })
})
