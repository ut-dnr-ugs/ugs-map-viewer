import { useMemo } from 'react'
import { createRasterSymbol } from '@/lib/legend/symbolizers/raster'
import { mountDomNode } from '@/lib/legend/mount-dom-node'
import { useCogRange } from '@/hooks/use-cog-metadata'
import type { COGLayerProps } from '@/lib/types/mapping-types'
import type { Symbolizer } from '@/lib/types/geoserver-types'

export function CogLegend({ layer }: { layer: COGLayerProps }) {
    const needsRampRange = !layer.legend?.length && Boolean(layer.colorStops?.length)
    const range = useCogRange(layer, needsRampRange)

    const svg = useMemo(() => {
        if (layer.legend?.length || !layer.colorStops?.length || !range) return null
        const [min, max] = range
        const n = layer.colorStops.length
        // Synthesize a GeoServer-shaped Symbolizer so we reuse createRasterSymbol's gradient + labels.
        const symbolizers: Symbolizer[] = [{
            Raster: {
                colormap: {
                    type: 'ramp',
                    entries: layer.colorStops.map((color, i) => ({
                        color,
                        quantity: String(min + ((max - min) * i) / (n - 1)),
                        opacity: '1',
                        label: '',
                    })),
                },
            },
        }]
        return createRasterSymbol(symbolizers, { unit: layer.legendUnit, range })
    }, [layer.colorStops, layer.legend, layer.legendUnit, range])

    if (layer.legend?.length) {
        return (
            <div className="flex flex-col gap-1 px-0.5 py-1 text-xs">
                {layer.legend.map((entry, i) => (
                    <div key={`${entry.value ?? entry.label}-${i}`} className="flex items-center gap-2">
                        <span
                            className="inline-block h-3 w-4 shrink-0 rounded-[2px] border border-border/60"
                            style={{ backgroundColor: entry.color }}
                            aria-hidden="true"
                        />
                        <span>{entry.label}</span>
                    </div>
                ))}
            </div>
        )
    }

    if (!svg) return null
    return <span className="block px-0.5 py-1" ref={mountDomNode(svg)} />
}
