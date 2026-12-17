// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { GroundwaterFeatureImage } from '../groundwater-feature-image';
import { getGroundwaterImageUrl, getGroundwaterFirebaseUrl } from '../groundwater-image-utils';
import { GROUNDWATER_PHOTO_BASE_URL, GROUNDWATER_FIREBASE_STORAGE_URL } from '@/lib/constants';
import type { ExtendedFeature } from '@/components/maps/popups/types';

// React test environment flag
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmounts: (() => void)[] = [];

function renderComponent(ui: React.ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(ui));
    const unmount = () => {
        act(() => root.unmount());
        container.remove();
    };
    unmounts.push(unmount);
    return { container, unmount };
}

afterEach(() => {
    unmounts.forEach((u) => u());
    unmounts = [];
    document.body.innerHTML = '';
});

describe('getGroundwaterImageUrl', () => {
    it('returns null for empty, null, or non-string inputs', () => {
        expect(getGroundwaterImageUrl(null)).toBeNull();
        expect(getGroundwaterImageUrl(undefined)).toBeNull();
        expect(getGroundwaterImageUrl('')).toBeNull();
        expect(getGroundwaterImageUrl('   ')).toBeNull();
        expect(getGroundwaterImageUrl(123)).toBeNull();
    });

    it('returns absolute URL unchanged if already an http(s) URL', () => {
        const url = 'https://maps-assets.geology.utah.gov/groundwater/photos/well1.jpg';
        expect(getGroundwaterImageUrl(url)).toBe(url);
    });

    it('constructs CDN URL for relative filenames', () => {
        const filename = 'SunsetDr_B-107small.jpg';
        const expected = `${GROUNDWATER_PHOTO_BASE_URL}/${filename}`;
        expect(getGroundwaterImageUrl(filename)).toBe(expected);
    });

    it('handles paths that already include the images/ prefix', () => {
        const path = 'images/Snake Valley images/Site 02 photo.jpg';
        const expected = `${GROUNDWATER_PHOTO_BASE_URL}/Snake%20Valley%20images/Site%2002%20photo.jpg`;
        expect(getGroundwaterImageUrl(path)).toBe(expected);
    });

    it('handles paths with leading slash', () => {
        const path = '/wetlands/P1097.JPG';
        const expected = `${GROUNDWATER_PHOTO_BASE_URL}/wetlands/P1097.JPG`;
        expect(getGroundwaterImageUrl(path)).toBe(expected);
    });

    it('normalizes backslashes to forward slashes', () => {
        const path = 'SnakeValley\\Site 02\\photo.jpg';
        const expected = `${GROUNDWATER_PHOTO_BASE_URL}/SnakeValley/Site%2002/photo.jpg`;
        expect(getGroundwaterImageUrl(path)).toBe(expected);
    });
});

describe('getGroundwaterFirebaseUrl', () => {
    it('returns null for empty or non-string inputs', () => {
        expect(getGroundwaterFirebaseUrl(null)).toBeNull();
        expect(getGroundwaterFirebaseUrl('')).toBeNull();
    });

    it('constructs Firebase Storage URL for relative filenames', () => {
        const filename = 'SunsetDr_B-107small.jpg';
        const expected = `${GROUNDWATER_FIREBASE_STORAGE_URL}/images%2FSunsetDr_B-107small.jpg?alt=media`;
        expect(getGroundwaterFirebaseUrl(filename)).toBe(expected);
    });

    it('normalizes backslashes to forward slashes for Firebase URL', () => {
        const path = 'SnakeValley\\Site 02\\photo.jpg';
        const expected = `${GROUNDWATER_FIREBASE_STORAGE_URL}/images%2FSnakeValley%2FSite%2002%2Fphoto.jpg?alt=media`;
        expect(getGroundwaterFirebaseUrl(path)).toBe(expected);
    });
});

describe('GroundwaterFeatureImage component', () => {
    it('renders fallback placeholder when monitoring location has no imagepath', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '123',
                locationname: 'Test Location',
            },
        };

        const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
        const img = container.querySelector('img');
        expect(img).toBeDefined();
        expect(img?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/no-image-available-new.png`
        );
    });

    it('renders null when non-monitoring location (e.g. site area) has no imagepath', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Site Areas',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                siteid: 12,
                name: 'Study Area 12',
            },
        };

        const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
        expect(container.innerHTML).toBe('');
    });

    it('renders image element when feature has imagepath', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '123',
                locationname: 'Well P1097',
                imagepath: 'wetlands/P1097.JPG',
            },
        };

        const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
        const img = container.querySelector('img');
        expect(img).toBeDefined();
        expect(img?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/wetlands/P1097.JPG`
        );
        expect(img?.getAttribute('alt')).toBe('Well P1097');
    });

    it('falls back from CDN to Firebase and then to placeholder when errors occur', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '123',
                locationname: 'Broken Well',
                imagepath: 'nonexistent.jpg',
            },
        };

        const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
        const img = container.querySelector('img');
        expect(img).toBeDefined();
        // Starts with CDN URL
        expect(img?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/nonexistent.jpg`
        );

        // First error falls back to Firebase Storage
        act(() => {
            img?.dispatchEvent(new Event('error'));
        });
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            `${GROUNDWATER_FIREBASE_STORAGE_URL}/images%2Fnonexistent.jpg?alt=media`
        );

        // Second error falls back to official placeholder
        act(() => {
            container.querySelector('img')?.dispatchEvent(new Event('error'));
        });
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/no-image-available-new.png`
        );
    });

    it('defers image loading until card intersects viewport', () => {
        let observerCallback: IntersectionObserverCallback | null = null;
        const mockObserver = class {
            constructor(cb: IntersectionObserverCallback) {
                observerCallback = cb;
            }
            observe() {}
            disconnect() {}
            unobserve() {}
        };
        const origIO = globalThis.IntersectionObserver;
        globalThis.IntersectionObserver = mockObserver as unknown as typeof IntersectionObserver;

        try {
            const feature: ExtendedFeature = {
                type: 'Feature',
                namespace: 'Well & Spring Locations',
                geometry: { type: 'Point', coordinates: [-112, 40] },
                properties: {
                    locationid: '123',
                    locationname: 'Lazy Well',
                    imagepath: 'wetlands/lazy.jpg',
                },
            };

            const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
            // Initially, when not intersecting, no img tag is mounted
            expect(container.querySelector('img')).toBeNull();

            // Simulate intersecting viewport
            act(() => {
                if (observerCallback) {
                    observerCallback(
                        [{ isIntersecting: true } as IntersectionObserverEntry],
                        {} as IntersectionObserver
                    );
                }
            });

            // Now the image element is mounted and loading
            const img = container.querySelector('img');
            expect(img).not.toBeNull();
            expect(img?.getAttribute('src')).toBe(`${GROUNDWATER_PHOTO_BASE_URL}/wetlands/lazy.jpg`);
            expect(img?.getAttribute('loading')).toBe('lazy');
        } finally {
            globalThis.IntersectionObserver = origIO;
        }
    });

    it('skips duplicate URL fallback and does not loop when imagepath is an absolute URL', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '123',
                locationname: 'External Well',
                imagepath: 'https://example.com/photo.jpg',
            },
        };

        const { container } = renderComponent(<GroundwaterFeatureImage feature={feature} />);
        const img = container.querySelector('img');
        expect(img?.getAttribute('src')).toBe('https://example.com/photo.jpg');

        // On error, because firebaseUrl === primaryUrl, it should skip firebaseUrl and directly fall back to placeholder
        act(() => {
            img?.dispatchEvent(new Event('error'));
        });
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/no-image-available-new.png`
        );
    });

    it('resets image state when feature prop changes', () => {
        const feature1: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '1',
                locationname: 'Well 1',
                imagepath: 'photo1.jpg',
            },
        };

        const feature2: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: '2',
                locationname: 'Well 2',
                imagepath: 'photo2.jpg',
            },
        };

        const container = document.createElement('div');
        document.body.append(container);
        const root = createRoot(container);

        act(() => root.render(<GroundwaterFeatureImage feature={feature1} />));
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/photo1.jpg`
        );

        // Rerender with feature2
        act(() => root.render(<GroundwaterFeatureImage feature={feature2} />));
        expect(container.querySelector('img')?.getAttribute('src')).toBe(
            `${GROUNDWATER_PHOTO_BASE_URL}/photo2.jpg`
        );

        act(() => root.unmount());
        container.remove();
    });
});
