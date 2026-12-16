// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { fetchLegendDataForVisibleLayers } from '../generic-map-container'
import type { GroupLayerProps, WMSLayerProps } from '@/lib/types/mapping-types'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('fetchLegendDataForVisibleLayers with companion WMS raster mask', () => {
  it('includes enabled companion WMS layers and renders opaque raster colormap entries as square swatches', async () => {
    const maskLayer: WMSLayerProps = {
      type: 'wms',
      title: 'InSAR Coherence Mask',
      url: 'https://example.com/geoserver/wms',
      visible: false,
      opacity: 0.5,
      sublayers: [{ name: 'hazards:hazards_insar_mask_all', popupEnabled: false, queryable: false }],
    }
    const group: GroupLayerProps = {
      type: 'group',
      title: 'Displacement (InSAR)',
      variantSelector: true,
      layers: [],
      companionLayers: [maskLayer],
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          Legend: [
            {
              rules: [
                {
                  symbolizers: [
                    {
                      Raster: {
                        colormap: {
                          entries: [
                            { label: 'Outside basin', quantity: '0', color: '#000000', opacity: '0.0' },
                            { label: 'Coherence >= 0.8', quantity: '2', color: '#1A9641', opacity: '1.0' },
                          ],
                        },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const legendItems = await fetchLegendDataForVisibleLayers(
      [group],
      new Set(['InSAR Coherence Mask']),
    )

    expect(legendItems).toHaveLength(1)
    expect(legendItems[0].layerTitle).toBe('InSAR Coherence Mask')
    expect(legendItems[0].symbols).toHaveLength(1)
    expect(legendItems[0].symbols[0].label).toBe('Coherence >= 0.8')
    expect(legendItems[0].symbols[0].svgHtml).toContain('#1A9641')
  })
})
