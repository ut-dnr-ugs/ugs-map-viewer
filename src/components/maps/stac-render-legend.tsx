import { useQuery } from '@tanstack/react-query'
import { activeRenderOf, spriteIconsQueryOptions, styleFragmentQueryOptions } from '@/components/maps/pmtiles-layer-source'
import { LegendSwatchGrid } from '@/components/maps/legend-swatch-grid'
import type { PMTilesLayerProps } from '@/lib/types/mapping-types'
import { swatchShapeOf } from '@/lib/legend/swatch-shape'
import { useVectorSymbology } from '@/components/sidebar/filter/symbology-legend'

/**
 * Read-only legend for a PMTiles layer, straight from its active STAC render's `legend`.
 * Replaces the WMS GetLegendGraphic image that vector layers no longer have.
 */
export function StacRenderLegend({ layer }: { layer: PMTilesLayerProps }) {
    const { value: symbology } = useVectorSymbology(layer.title ?? '')
    const render = activeRenderOf(layer, symbology)
    const entries = render?.legend ?? []
    const allShaped = entries.length > 0 && entries.every(e => e.shape != null)
    const hasIcons = entries.some(e => !!e.icon)
    // Same query the map draws from, so this is normally a cache hit. Skip when there are no
    // entries or every entry already declares its own swatch shape in STAC.
    const { data: fragment, isLoading } = useQuery(
        styleFragmentQueryOptions(entries.length > 0 && !allShaped ? render?.styleUrl : undefined),
    )
    const { data: spriteIcons, isLoading: spriteLoading } = useQuery(
        spriteIconsQueryOptions(hasIcons ? render?.sprite : undefined),
    )

    if (entries.length === 0) {
        return <div className="px-1 py-1 text-xs text-muted-foreground italic">No legend available</div>
    }
    // Wait briefly for shape or sprite icons rather than flashing fallback dots first; if a fetch
    // fails, fall back cleanly to the entry's geometric swatch + color.
    if ((!allShaped && isLoading) || (hasIcons && !!render?.sprite && spriteLoading)) {
        return <div className="px-1 py-1 text-xs text-muted-foreground">Loading legend...</div>
    }

    const shape = swatchShapeOf(fragment?.layers?.map(l => l.type) ?? [])

    return (
        <LegendSwatchGrid
            columns="single"
            shape={shape}
            items={entries.map(e => ({
                key: e.value ?? e.label,
                label: e.label,
                color: e.color,
                stroke: e.stroke,
                shape: e.shape,
                iconUrl: e.icon ? spriteIcons?.[e.icon] : undefined,
                lineStyle: e.lineStyle,
                teeth: e.teeth,
            }))}
        />
    )
}
