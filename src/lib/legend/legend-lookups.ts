import type { LegendEntry } from '@/lib/types/mapping-types'
import type { SwatchShape } from '@/lib/legend/swatch-shape'

const FALLBACK_COLOR = '#bdbdbd'

/** An entry's sprite icon: its own, else the one every grouped item shares. */
export function entryIcon(e: LegendEntry): string | undefined {
    if (e.icon) return e.icon
    const icons = new Set(e.values?.map(v => v.icon))
    return icons.size === 1 ? [...icons][0] : undefined
}

/** Whether any entry or grouped item draws a sprite icon, so the sprite sheet is worth fetching. */
export const legendHasIcons = (entries: readonly LegendEntry[]) =>
    entries.some(e => !!e.icon || !!e.values?.some(v => !!v.icon))

/** Swatch colour, outline, shape, sprite icon, and display text per field value, from a render's legend. */
export function legendLookups(entries: readonly LegendEntry[]) {
    const color = new Map<string, string>()
    const stroke = new Map<string, string | undefined>()
    const shape = new Map<string, SwatchShape | undefined>()
    const icon = new Map<string, string | undefined>()
    const label = new Map<string, string>()
    for (const e of entries) {
        const key = e.value ?? e.label
        color.set(key, e.color)
        stroke.set(key, e.stroke)
        shape.set(key, e.shape)
        icon.set(key, e.icon)
        if (e.value) label.set(e.value, e.label)
    }
    // Grouped renders: each item's own shade, icon, and label win over its group's.
    for (const e of entries) {
        for (const v of e.values ?? []) {
            color.set(v.value, v.color)
            if (e.stroke) stroke.set(v.value, e.stroke)
            if (e.shape) shape.set(v.value, e.shape)
            const itemIcon = v.icon ?? e.icon
            if (itemIcon) icon.set(v.value, itemIcon)
            if (v.label) label.set(v.value, v.label)
        }
    }
    return {
        colorFor: (value: string) => color.get(value) ?? FALLBACK_COLOR,
        strokeFor: (value: string) => stroke.get(value),
        shapeFor: (value: string) => shape.get(value),
        iconFor: (value: string) => icon.get(value),
        labelFor: (value: string) => label.get(value) ?? value,
    }
}
