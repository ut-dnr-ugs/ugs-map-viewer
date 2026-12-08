import GenericMapContainer from '@/components/maps/generic-map-container'
import { MapShell } from '@/components/maps/map-shell'
import { useMapContextState } from '@/hooks/use-map-context-state'
import { MapContext } from '@/context/map-context'
import { TourAutoStart } from '@/components/tour-auto-start'
import { GroundwaterFeatureImage } from './-components/groundwater-feature-image'

export default function Map() {
    const { contextValue } = useMapContextState();

    return (
        <MapContext.Provider value={contextValue}>
            <TourAutoStart />
            <MapShell>
                <GenericMapContainer
                    popupFeatureTopRender={(feature) => {
                        const key = String(
                            feature.properties?.locationid ||
                            feature.properties?.siteid ||
                            feature.id ||
                            feature.properties?.imagepath
                        );
                        return <GroundwaterFeatureImage key={key} feature={feature} />;
                    }}
                />
            </MapShell>
        </MapContext.Provider>
    )
}
