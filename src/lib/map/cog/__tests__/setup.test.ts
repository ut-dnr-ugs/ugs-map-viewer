import { describe, expect, it, vi } from 'vitest';
import {
  buildCogProtocolUrl,
  cogNeedsRange,
  createDiscreteColorFunction,
  extractBaseCogUrl,
  registerSignedCogSource,
  resolveCogUrl,
} from '../setup';
import type { COGLayerProps } from '@/lib/types/mapping-types';

describe('createDiscreteColorFunction', () => {
  const fn = createDiscreteColorFunction(
    { '0': [0, 0, 0, 0], '1': [0, 0, 0, 0], '2': [26, 150, 65, 255] },
    0,
  );

  it('maps exact integer values to RGBA and keeps nodata / unmapped values transparent', () => {
    const out = new Uint8ClampedArray(4);

    fn([2], out, {});
    expect(Array.from(out)).toEqual([26, 150, 65, 255]);

    fn([1], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);

    fn([0], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);

    fn([99], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);

    fn([Number.NaN], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);

    // Non-integer floats must not snap to an adjacent class
    fn([1.51], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);
  });

  it('ignores non-integer / empty colormap keys', () => {
    const fnWithBadKey = createDiscreteColorFunction({ '': [255, 0, 0, 255], '2': [26, 150, 65, 255] });
    const out = new Uint8ClampedArray(4);
    fnWithBadKey([0], out, {});
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);
    fnWithBadKey([2], out, {});
    expect(Array.from(out)).toEqual([26, 150, 65, 255]);
  });
});

describe('buildCogProtocolUrl & cogNeedsRange', () => {
  it('handles discrete colormap without requiring stats range', () => {
    const layer: COGLayerProps = {
      type: 'cog',
      title: 'InSAR Coherence Mask',
      cogUrl: 'https://example.invalid/review/cog/hazards_insar_mask_all/mask_3857.cog.tif',
      colormap: { '0': [0, 0, 0, 0], '2': [26, 150, 65, 255] },
      nodata: 0,
    };
    expect(cogNeedsRange(layer)).toBe(false);
    expect(buildCogProtocolUrl(layer)).toBe(`cog://${layer.cogUrl}`);
  });

  it('builds named continuous colormap URL when colormapName and range are supplied', () => {
    const layer: COGLayerProps = {
      type: 'cog',
      title: 'Slope',
      cogUrl: 'https://example.invalid/cog/slope.cog.tif',
      colormapName: 'viridis',
    };
    expect(cogNeedsRange(layer)).toBe(true);
    expect(buildCogProtocolUrl(layer, [0, 100])).toBe('cog://https://example.invalid/cog/slope.cog.tif#color:viridis,0,100,c');
  });

  it('preserves custom hex colorStops format', () => {
    const layer: COGLayerProps = {
      type: 'cog',
      title: 'Gravity',
      cogUrl: 'https://example.invalid/cog/gravity.cog.tif',
      colorStops: ['#000000', '#ffffff'],
      continuous: false,
    };
    expect(buildCogProtocolUrl(layer, [-10, 10])).toBe(
      'cog://https://example.invalid/cog/gravity.cog.tif#color:["#000000","#ffffff"],-10,10',
    );
  });
});

describe('signed COG URL helpers', () => {
  it('extracts base URL from TileJSON and z/x/y tile URLs', () => {
    expect(extractBaseCogUrl('cog://https://host/a.cog.tif#color:viridis,0,1,c')).toBe('https://host/a.cog.tif');
    expect(extractBaseCogUrl('cog://https://host/a.cog.tif/10/192/389')).toBe('https://host/a.cog.tif');
  });

  it('resolves registered signed URLs and passes public URLs through', async () => {
    const unsigned = 'https://review.example/review/cog/mask_3857.cog.tif';
    const resolver = vi.fn().mockResolvedValue(`${unsigned}?X-Goog-Signature=abc`);
    registerSignedCogSource(unsigned, resolver);

    expect(await resolveCogUrl(unsigned)).toBe(`${unsigned}?X-Goog-Signature=abc`);
    expect(await resolveCogUrl('https://public.example/cog/other.cog.tif')).toBe('https://public.example/cog/other.cog.tif');
    expect(resolver).toHaveBeenCalledTimes(1);
  });
});
