import { describe, expect, it } from 'vitest';
import { cogHref, resolveStacCogLayer, type StacItem } from '../stac-layer';
import {
  DISPLACEMENT_ITEM_ID,
  reviewCatalogGroup,
} from '../review-catalog-group';
import { isCOGLayer, isPMTilesLayer } from '@/lib/map/layer-utils';

const COG_MIME = 'image/tiff; application=geotiff; profile=cloud-optimized';

const MASK_COLLECTION_ID = 'hazards_insar_mask_all';

function makeMaskItem(overrides: Partial<StacItem> = {}): StacItem {
  return {
    id: 'hazards_insar_mask_all_20261228',
    collection: MASK_COLLECTION_ID,
    bbox: [-114.05, 36.99, -109.04, 42.0],
    properties: {
      title: 'InSAR Coherence Mask',
      'ugs:renders': {
        default: {
          title: 'InSAR Coherence Mask',
          assets: ['visual', 'cog'],
          nodata: 0,
          colormap: {
            '0': [0, 0, 0, 0],
            '1': [0, 0, 0, 0],
            '2': [26, 150, 65, 255],
          },
          legend: [{ label: 'Coherence ≥ 0.8', color: '#1A9641', value: '2', shape: 'fill' }],
        },
      },
    },
    assets: {
      cog: {
        href: 'https://storage.googleapis.com/ut-dnr-ugs-maps-prod-review/review/cog/hazards_insar_mask_all/mask.cog.tif?sig=1',
        type: COG_MIME,
        roles: ['data'],
      },
      visual: {
        href: 'https://storage.googleapis.com/ut-dnr-ugs-maps-prod-review/review/cog/hazards_insar_mask_all/mask_3857.cog.tif?sig=1',
        type: COG_MIME,
        roles: ['visual'],
      },
    },
    ...overrides,
  };
}

describe('STAC COG resolution', () => {
  it('prefers Web Mercator `visual` COG asset over canonical `cog` asset', () => {
    const item = makeMaskItem();
    expect(cogHref(item)).toContain('mask_3857.cog.tif');
  });

  it('resolves discrete colormap, nodata, legend, and bbox from STAC item', () => {
    const item = makeMaskItem();
    const layer = resolveStacCogLayer(item, { stacItemId: item.id, title: 'InSAR Coherence Mask', opacity: 0.5 });
    expect(layer.type).toBe('cog');
    expect(layer.stacCollectionId).toBe(MASK_COLLECTION_ID);
    expect(layer.colormap?.['2']).toEqual([26, 150, 65, 255]);
    expect(layer.nodata).toBe(0);
    expect(layer.legend).toEqual([{ label: 'Coherence ≥ 0.8', color: '#1A9641', value: '2', shape: 'fill' }]);
    expect(layer.bbox).toEqual([-114.05, 36.99, -109.04, 42.0]);
    expect(layer.opacity).toBe(0.5);
  });

  it('normalizes 3D STAC bboxes and nested per-band rescale arrays', () => {
    const item = makeMaskItem({
      bbox: [-114.05, 36.99, 1200, -109.04, 42.0, 3500],
      properties: {
        title: 'Slope',
        'ugs:renders': {
          default: {
            assets: ['visual'],
            colormap_name: 'viridis',
            rescale: [[0, 100]],
          },
        },
      },
    });
    const layer = resolveStacCogLayer(item, { stacItemId: item.id, title: 'Slope' });
    expect(layer.bbox).toEqual([-114.05, 36.99, -109.04, 42.0]);
    expect(layer.rescale).toEqual([0, 100]);
  });
});

describe('reviewCatalogGroup', () => {
  it('targets hazards_displacement_insar matching /hazards-review', () => {
    expect(DISPLACEMENT_ITEM_ID).toBe('hazards_displacement_insar');
  });

  it('auto-discovers STAC companion links (rel=related) and attaches them generically to the parent layer', () => {
    const vectorItem: StacItem = {
      id: DISPLACEMENT_ITEM_ID,
      properties: { title: 'Ground Displacement Contours' },
      links: [
        { rel: 'related', id: 'hazards_insar_mask_all_20261228' },
      ],
      assets: {
        pmtiles: {
          href: 'https://storage.googleapis.com/ut-dnr-ugs-maps-prod-review/review/pmtiles/hazards_displacement_insar/hazards_displacement_insar.pmtiles?sig=1',
          type: 'application/vnd.pmtiles',
        },
      },
    };
    const maskItem = makeMaskItem();

    const group = reviewCatalogGroup([vectorItem, maskItem], async () => undefined);
    expect(group).not.toBeNull();
    expect(group!.layers).toHaveLength(1);
    const displacementLayer = group!.layers![0];
    expect(isPMTilesLayer(displacementLayer)).toBe(true);
    expect(displacementLayer.companionLayers).toHaveLength(1);
    const mask = displacementLayer.companionLayers![0];
    expect(isCOGLayer(mask)).toBe(true);
    if (isCOGLayer(mask)) {
      expect(mask.cogUrl).not.toContain('sig=');
      expect(mask.legend?.[0]?.color).toBe('#1A9641');
    }
  });
});
