import { describe, expect, it } from 'vitest';
import { parseGlStyleBins } from '../displacement-data-source';
import { buildBandAtLeastMaplibreFilter, buildDataQualityMaplibreFilter } from '../displacement-vector-filters';
import { CONFIRMED_LOW_KEY } from '@/routes/_map/hazards-review/-components/popups/displacement-quality';

describe('parseGlStyleBins (hazards_displacement_insar value_inches_min)', () => {
  it('parses value_inches_min fill layers and zero error-range metadata', () => {
    const bins = parseGlStyleBins({
      layers: [
        {
          type: 'fill',
          metadata: { 'ugs:rule': 'class_1', 'ugs:title': '< -13 in', 'ugs:zero': false },
          paint: { 'fill-color': '#C00000' },
          filter: ['<', ['get', 'value_inches_min'], -13],
        },
        {
          type: 'fill',
          metadata: { 'ugs:rule': 'Zero', 'ugs:title': '-1 – 1 in (within uncertainty)', 'ugs:zero': true },
          paint: { 'fill-color': '#FFFFFF' },
          filter: ['all', ['>=', ['get', 'value_inches_min'], -1], ['<', ['get', 'value_inches_min'], 1]],
        },
        {
          type: 'fill',
          paint: { 'fill-pattern': 'slash-confirmed-low' },
          filter: ['==', ['get', 'independent_confirmation'], true],
        },
      ],
    });
    expect(bins).toHaveLength(2);
    expect(bins[0]).toMatchObject({ name: 'class_1', color: '#C00000', isZero: false, max: -13 });
    expect(bins[1]).toMatchObject({ name: 'Zero', color: '#FFFFFF', isZero: true, min: -1, max: 1 });
  });
});

describe('buildDataQualityMaplibreFilter', () => {
  it('returns null when nothing is excluded', () => {
    expect(buildDataQualityMaplibreFilter(new Set())).toBeNull();
  });

  it('keeps independently-confirmed low contours visible when unconfirmed low is excluded', () => {
    const expr = buildDataQualityMaplibreFilter(new Set(['low', 'very low']));
    expect(expr?.[0]).toBe('any');
    expect(JSON.stringify(expr)).toContain('independent_confirmation');
  });

  it('drops confirmed-low contours when CONFIRMED_LOW_KEY is excluded', () => {
    const expr = buildDataQualityMaplibreFilter(new Set(['low', 'very low', CONFIRMED_LOW_KEY]));
    expect(expr?.[0]).toBe('all');
    expect(JSON.stringify(expr)).toContain('independent_confirmation');
  });
});

describe('buildBandAtLeastMaplibreFilter', () => {
  it('checks shallow edge (value_inches_max <= -t or value_inches_min >= t)', () => {
    const expr = buildBandAtLeastMaplibreFilter(3);
    expect(expr[0]).toBe('any');
    expect(JSON.stringify(expr)).toContain('value_inches_max');
    expect(JSON.stringify(expr)).toContain('-3');
    expect(JSON.stringify(expr)).toContain('value_inches_min');
  });
});
