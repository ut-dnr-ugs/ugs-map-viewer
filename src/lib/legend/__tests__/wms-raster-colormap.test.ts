import { describe, it, expect, vi, afterEach } from 'vitest'
import { parseRasterColormapEntries, fetchWmsRasterColormap } from '../wms-raster-colormap'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseRasterColormapEntries', () => {
  it('extracts opaque entries from GeoServer GetLegendGraphic JSON and omits transparent ones', () => {
    const geoserverResponse = {
      Legend: [
        {
          layerName: 'hazards_insar_mask_all',
          title: 'hazards_insar_mask_all',
          rules: [
            {
              symbolizers: [
                {
                  Raster: {
                    colormap: {
                      entries: [
                        { label: 'Outside basin', quantity: '0', color: '#000000', opacity: '0.0' },
                        { label: 'Coherence < 0.8', quantity: '1', color: '#000000', opacity: '0.0' },
                        { label: 'Coherence >= 0.8', quantity: '2', color: '#1A9641', opacity: '1.0' },
                      ],
                      type: 'values',
                    },
                    opacity: '1.0',
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseRasterColormapEntries(geoserverResponse)).toEqual([
      { label: 'Coherence >= 0.8', color: '#1A9641', quantity: '2', opacity: 1 },
    ])
  })

  it('tracks updated thresholds and treats omitted, null, or empty-string opacity as visible (1)', () => {
    const updatedSld = {
      Legend: [
        {
          rules: [
            {
              symbolizers: [
                {
                  Raster: {
                    colormap: {
                      entries: [
                        { label: 'Invalid', quantity: '0', color: '#000000', opacity: '0' },
                        { label: 'Coherence >= 1', quantity: '1', color: '#2B83BA' },
                        { label: 'Null opacity', quantity: '2', color: '#1A9641', opacity: null },
                        { label: 'Empty opacity', quantity: '3', color: '#D7191C', opacity: '' },
                      ],
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseRasterColormapEntries(updatedSld)).toEqual([
      { label: 'Coherence >= 1', color: '#2B83BA', quantity: '1', opacity: 1 },
      { label: 'Null opacity', color: '#1A9641', quantity: '2', opacity: 1 },
      { label: 'Empty opacity', color: '#D7191C', quantity: '3', opacity: 1 },
    ])
  })

  it('preserves order when multiple opaque entries exist', () => {
    const multiEntry = {
      Legend: [
        {
          rules: [
            {
              symbolizers: [
                {
                  Raster: {
                    colormap: {
                      entries: [
                        { label: 'Moderate', quantity: '1', color: '#FDAE61', opacity: '0.6' },
                        { label: 'High', quantity: '2', color: '#1A9641', opacity: '1.0' },
                      ],
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseRasterColormapEntries(multiEntry)).toEqual([
      { label: 'Moderate', color: '#FDAE61', quantity: '1', opacity: 0.6 },
      { label: 'High', color: '#1A9641', quantity: '2', opacity: 1 },
    ])
  })

  it('returns an empty array for all-transparent, empty, or malformed payloads', () => {
    const allTransparent = {
      Legend: [
        {
          rules: [
            {
              symbolizers: [
                {
                  Raster: {
                    colormap: {
                      entries: [{ label: 'Hidden', quantity: '0', color: '#000000', opacity: '0.0' }],
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    }

    expect(parseRasterColormapEntries(allTransparent)).toEqual([])
    expect(parseRasterColormapEntries({ Legend: [] })).toEqual([])
    expect(parseRasterColormapEntries({})).toEqual([])
    expect(parseRasterColormapEntries(null)).toEqual([])
    expect(parseRasterColormapEntries('unexpected')).toEqual([])
  })
})

describe('fetchWmsRasterColormap', () => {
  it('fetches GetLegendGraphic JSON and returns parsed opaque entries', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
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

    const controller = new AbortController()
    const entries = await fetchWmsRasterColormap(
      'hazards:hazards_insar_mask_all',
      'https://example.com/geoserver',
      undefined,
      controller.signal,
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/geoserver/wms?service=WMS&request=GetLegendGraphic&format=application%2Fjson&layer=hazards%3Ahazards_insar_mask_all',
      { signal: controller.signal },
    )
    expect(entries).toEqual([
      { label: 'Coherence >= 0.8', color: '#1A9641', quantity: '2', opacity: 1 },
    ])
  })

  it('throws on a non-OK HTTP response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Server Error', { status: 500 }))

    await expect(
      fetchWmsRasterColormap('hazards:hazards_insar_mask_all', 'https://example.com/geoserver'),
    ).rejects.toThrow('WMS legend 500')
  })
})
