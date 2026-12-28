/**
 * /review-stac — a map view whose layers ARE the review STAC catalog (auto-discovered), served
 * same-origin behind review-serving's IAP. Reviewer identity comes from /whoami (IAP). Only functional
 * in the IAP review build; the public build can't reach the private catalog (route guard bounces it).
 */
import { useSearch } from '@tanstack/react-router';
import { User } from 'lucide-react';
import GenericMapContainer from '@/components/maps/generic-map-container';
import { MapShell } from '@/components/maps/map-shell';
import { useMapContextState } from '@/hooks/use-map-context-state';
import { MapContext } from '@/context/map-context';
import { useWhoami } from '@/hooks/use-whoami';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { ExpressionSpecification } from 'maplibre-gl';
import { useReviewVectorFilters } from './-components/use-review-vector-filters';
import { useDisplacementFilterOverride, FeatureCommentsForPopup } from './-components/layer-panels';
import { useReviewDisplacementSource } from './-components/use-review-displacement';
import { DisplacementSourceProvider } from '@/routes/_map/hazards-review/-components/popups/displacement-data-source';
import { DisplacementFilterProvider } from '@/routes/_map/hazards-review/-components/popups/displacement-filter-context';
import { DisplacementAnalysisProvider } from '@/routes/_map/hazards-review/-components/popups/displacement-analysis-context';
import { DisplacementAnalysisHost } from '@/routes/_map/hazards-review/-components/popups/displacement-analysis-host';

export default function ReviewStacMap() {
  return (
    <DisplacementSourceProvider value={useReviewDisplacementSource()}>
      <DisplacementFilterProvider>
        {/* The displacement panel's "Expand" opens a single pop-out owned by this provider + host. */}
        <DisplacementAnalysisProvider>
          <ReviewStacMapContent />
        </DisplacementAnalysisProvider>
      </DisplacementFilterProvider>
    </DisplacementSourceProvider>
  );
}

/** Per layer, AND the filters from both records. */
function combineFilters(a: Record<string, ExpressionSpecification>, b: Record<string, ExpressionSpecification>): Record<string, ExpressionSpecification> {
  const out = { ...a };
  for (const [key, filter] of Object.entries(b)) {
    const existing = out[key];
    out[key] = existing ? ['all', existing, filter] : filter;
  }
  return out;
}

function ReviewStacMapContent() {
  const { contextValue } = useMapContextState();
  const { email, user } = useWhoami();
  // Schema filters for every layer; the displacement layer also gets the InSAR panel's expression.
  const vectorLayerFilters = combineFilters(useReviewVectorFilters(), useDisplacementFilterOverride());
  const vectorLayerSymbology = useSearch({ from: '/_map', select: (s) => s.vector_symbology });

  return (
    <MapContext.Provider value={contextValue}>
      <MapShell
        actions={
          <div
            className="flex items-center gap-2 rounded-full border bg-background/95 p-1 text-xs backdrop-blur-sm sm:px-3 sm:py-1.5"
            title={email ?? undefined}
          >
            <Avatar className="size-6">
              <AvatarFallback className="bg-primary/10 text-xs text-primary">
                {user ? user.slice(0, 2).toUpperCase() : <User className="size-3" />}
              </AvatarFallback>
            </Avatar>
            <span className="hidden text-muted-foreground sm:inline">{user ?? 'signed in'}</span>
          </div>
        }
      >
        <GenericMapContainer
          layerConfigKey="review-stac"
          vectorLayerFilters={vectorLayerFilters}
          vectorLayerSymbology={vectorLayerSymbology}
          popupFeatureRender={(feature, layer) => (
            <FeatureCommentsForPopup layerTitle={layer.layerTitle} properties={feature.properties} />
          )}
        />
      </MapShell>
      {/* Inside MapContext: the pop-out's basin clicks zoom the map. */}
      <DisplacementAnalysisHost />
    </MapContext.Provider>
  );
}
