import { describe, expect, it } from 'vitest';
import { featuresFromPayload } from '../search-fetchers';

const located = { type: 'Feature', geometry: { type: 'Point', coordinates: [-111, 40] }, properties: {} };
const unlocated = { type: 'Feature', geometry: null, properties: {} };

describe('featuresFromPayload', () => {
    it('reads a collection and a bare feature array the same way', () => {
        expect(featuresFromPayload({ type: 'FeatureCollection', features: [located, unlocated] })).toEqual([located, unlocated]);
        expect(featuresFromPayload([located, unlocated])).toEqual([located, unlocated]);
    });

    it('drops anything that is not a feature', () => {
        expect(featuresFromPayload([located, { station: 'A' }, null])).toEqual([located]);
        expect(featuresFromPayload({ message: 'function not found' })).toEqual([]);
        expect(featuresFromPayload(null)).toEqual([]);
    });
});
