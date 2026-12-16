import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { PROD_GEOSERVER_URL } from '@/lib/constants'
import { buildGetLegendGraphicUrl } from '@/lib/legend/wms-legend-service'
import { isWMSLayer } from '@/lib/map/layer-utils'
import { queryKeys } from '@/lib/query-keys'
import type { LayerProps } from '@/lib/types/mapping-types'

export interface RasterColormapEntry {
  label: string
  color: string
  quantity?: string
  opacity: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Extract visible (`opacity > 0`) raster colormap entries from a GeoServer
 * `GetLegendGraphic?format=application/json` response.
 */
export function parseRasterColormapEntries(legendJson: unknown): RasterColormapEntry[] {
  if (!isRecord(legendJson) || !Array.isArray(legendJson.Legend)) return []
  const firstLegend = legendJson.Legend[0]
  if (!isRecord(firstLegend) || !Array.isArray(firstLegend.rules)) return []

  const entries: RasterColormapEntry[] = []
  for (const rule of firstLegend.rules) {
    if (!isRecord(rule) || !Array.isArray(rule.symbolizers)) continue
    for (const sym of rule.symbolizers) {
      if (!isRecord(sym) || !isRecord(sym.Raster)) continue
      const colormap = sym.Raster.colormap
      if (!isRecord(colormap) || !Array.isArray(colormap.entries)) continue
      for (const raw of colormap.entries) {
        if (!isRecord(raw)) continue
        const color = typeof raw.color === 'string' ? raw.color.trim() : ''
        if (!color) continue
        const opacity =
          raw.opacity === undefined || raw.opacity === null || raw.opacity === ''
            ? 1
            : Number(raw.opacity)
        if (!Number.isFinite(opacity) || opacity <= 0) continue
        const quantity =
          typeof raw.quantity === 'string' || typeof raw.quantity === 'number'
            ? String(raw.quantity)
            : undefined
        const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : (quantity ?? '')
        entries.push({ label, color, quantity, opacity })
      }
    }
  }
  return entries
}

export async function fetchWmsRasterColormap(
  layerName: string,
  wmsBaseUrl?: string,
  styleName?: string,
  signal?: AbortSignal,
): Promise<RasterColormapEntry[]> {
  const url = buildGetLegendGraphicUrl(layerName, wmsBaseUrl, styleName)
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`WMS legend ${res.status}`)
  const data: unknown = await res.json()
  return parseRasterColormapEntries(data)
}

export function useWmsRasterColormap(
  layer: LayerProps | undefined,
): UseQueryResult<RasterColormapEntry[]> {
  const wmsLayer = layer && isWMSLayer(layer) ? layer : undefined
  const layerName = wmsLayer?.sublayers?.[0]?.name
  const baseUrl = wmsLayer?.url
    ? wmsLayer.url.replace(/\/wms\/?$/, '')
    : PROD_GEOSERVER_URL
  const styleName = wmsLayer?.styleName

  return useQuery({
    queryKey: queryKeys.layers.wmsRasterColormap(baseUrl, layerName ?? '', styleName),
    queryFn: ({ signal }) =>
      layerName ? fetchWmsRasterColormap(layerName, baseUrl, styleName, signal) : Promise.resolve([]),
    enabled: Boolean(layerName),
    staleTime: 5 * 60 * 1000,
    retry: 1,
  })
}
