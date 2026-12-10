import { useMemo } from 'react'
import type { ExpressionSpecification } from 'maplibre-gl'
import GenericMapContainer from '@/components/maps/generic-map-container'
import { MapShell } from '@/components/maps/map-shell'
import { useMapContextState } from '@/hooks/use-map-context-state'
import { MapContext } from '@/context/map-context'
import { TourAutoStart } from '@/components/tour-auto-start'
import { GroundwaterInfoDiv } from './-components/groundwater-info-div'
import { monitoringLocationsTitle } from './-data/layers/layers'

export default function Map() {
    const { contextValue } = useMapContextState();

    // Hide locations where display !== '1', matching the legacy portal CQL filter
    const vectorLayerFilters = useMemo<Record<string, ExpressionSpecification>>(() => ({
        [monitoringLocationsTitle]: ['==', ['to-string', ['get', 'display']], '1'],
    }), []);

    return (
        <MapContext.Provider value={contextValue}>
            <TourAutoStart />
            <MapShell>
                <GenericMapContainer
                    vectorLayerFilters={vectorLayerFilters}
                    popupFeatureFilter={(feature, layer) => {
                        if (layer.layerTitle === monitoringLocationsTitle) {
                            return String(feature.properties?.display) === '1';
                        }
                        return true;
                    }}
                    popupNavigationMode="stepper"
                    customPopupFeatureRender={(props) => <GroundwaterInfoDiv {...props} />}
                />
            </MapShell>
        </MapContext.Provider>
    )
}
