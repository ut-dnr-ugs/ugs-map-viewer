import { describe, it, expect } from 'vitest'
import layersConfig from '../-data/layers/layers'
import { findAncestorGroupTitles, findLayerByTitle, isWMSLayer } from '@/lib/map/layer-utils'

describe('hazards-review Earth Fissure Hazard config', () => {
    it('points to hazards:hazards_earthfissure_review in EPSG:4326 with hazards_earthfissure_style', () => {
        const layer = findLayerByTitle(layersConfig, 'Earth Fissure Hazard')
        expect(layer).not.toBeNull()
        expect(layer && isWMSLayer(layer)).toBe(true)
        if (!layer || !isWMSLayer(layer)) return

        expect(layer.crs).toBe('EPSG:4326')
        expect(layer.styleName).toBe('hazards_earthfissure_style')
        expect(layer.sublayers).toHaveLength(1)
        expect(layer.sublayers[0].name).toBe('hazards:hazards_earthfissure_review')
        expect(layer.sublayers[0].queryable).toBe(true)
        expect(layer.sublayers[0].popupFields).toEqual({
            'Mapped Scale': { field: 'efhmappedscale', type: 'string' },
        })
        expect(layer.sublayers[0].relatedTables?.[0].targetField).toBe('efhhazardunit')
        expect(layer.sublayers[0].relatedTables?.[0].url).toContain('/hazards_unitdescriptions_current')
    })

    it('nests Earth Fissure Hazard under Land Subsidence', () => {
        expect(findAncestorGroupTitles(layersConfig, 'Earth Fissure Hazard')).toEqual(['Land Subsidence'])
    })
})
