import { useMemo, useEffect, useRef } from 'react'
import { useSearch } from '@tanstack/react-router'
import GenericMapContainer from '@/components/maps/generic-map-container'
import { MapShell } from '@/components/maps/map-shell'
import { useLayerUrl } from '@/context/layer-url-provider'
import { ucrcWellsWMSTitle } from '@/routes/_map/-shared/layers/ucrc-wells'
import { useMapContextState } from '@/hooks/use-map-context-state'
import { MapContext } from '@/context/map-context'
import { TourAutoStart } from '@/components/tour-auto-start'
import { SearchCombobox, handleCollectionSelect, handleSearchSelect, type SearchComboboxHandle } from '@/components/sidebar/filter/search-combobox'
import { ucrcFilterSchema } from '@/routes/_map/-shared/layers/ucrc-schema'
import { toMaplibreFilter } from '@/lib/filter/generators'
import { fromCql } from '@/lib/filter/parse'
import type { ExpressionSpecification } from 'maplibre-gl'
import { subsurfaceSearchConfig } from './-data/search-config'

export default function Map() {
  const { updateLayerSelection } = useLayerUrl()
  const { contextValue } = useMapContextState();
  const searchRef = useRef<SearchComboboxHandle>(null);

  // Get URL filters and styles
  const searchParams = useSearch({ from: '/_map/subsurface/' })
  const filtersFromUrl = searchParams.filters ?? {}
  const stylesFromUrl = searchParams.layer_styles ?? {}
  const vectorSymbologyFromUrl = searchParams.vector_symbology ?? {}

  // Build style overrides for WMS layers
  const layerStyles = useMemo(() => {
    const styles: Record<string, string> = {}
    for (const [layerTitle, styleName] of Object.entries(stylesFromUrl)) {
      if (styleName) styles[layerTitle] = styleName
    }
    return styles
  }, [stylesFromUrl])

  // Translate UCRC's stored CQL filter into a maplibre filter expression for the vector layer
  const vectorLayerFilters = useMemo(() => {
    const ucrcCql = filtersFromUrl[ucrcWellsWMSTitle]
    const result: Record<string, ExpressionSpecification> = {}
    if (ucrcCql) {
      const expr: ExpressionSpecification | null = toMaplibreFilter(ucrcFilterSchema, fromCql(ucrcFilterSchema, ucrcCql))
      if (expr) result[ucrcWellsWMSTitle] = expr
    }
    return result
  }, [filtersFromUrl])

  // A filtered layer must be on screen (selection reveals its groups too).
  useEffect(() => {
    if (filtersFromUrl[ucrcWellsWMSTitle]) updateLayerSelection(ucrcWellsWMSTitle, true)
  }, [filtersFromUrl, updateLayerSelection])

  const onFeatureSelect = handleSearchSelect
  const onCollectionSelect = handleCollectionSelect

  return (
    <MapContext.Provider value={contextValue}>
      <TourAutoStart route="ccs" />
      <MapShell
        search={
          <SearchCombobox
            ref={searchRef}
            config={subsurfaceSearchConfig}
            defaultSourceName="UCRC Collection"
            onFeatureSelect={onFeatureSelect}
            onCollectionSelect={onCollectionSelect}
            className="w-full"
          />
        }
      >
        <GenericMapContainer
          layerStyles={layerStyles}
          vectorLayerFilters={vectorLayerFilters}
          vectorLayerSymbology={vectorSymbologyFromUrl}
          onClearSearch={() => searchRef.current?.clear()}
        />
      </MapShell>
    </MapContext.Provider>
  )
}
