// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { GroundwaterChartPreview } from '../groundwater-chart-preview';
import type { Feature, Geometry, GeoJsonProperties } from 'geojson';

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

describe('GroundwaterChartPreview', () => {
    it('renders water level elevation chart for well locations', () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: 'WELL-01',
                locationtype: 'Well',
            },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);
        expect(container.textContent).toContain('Water Level Elevation (ft)');
        expect(container.textContent).toContain('Continuous Transducer');
        expect(container.textContent).toContain('Manual Measurement');
        expect(container.textContent).toContain('Preview chart placeholder');

        const svg = container.querySelector('svg[aria-label]');
        expect(svg).toBeDefined();
        expect(svg?.getAttribute('aria-label')).toBe('Well water level hydrograph preview');
    });

    it('renders spring discharge chart when locationtype is spring', () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: 'SPRING-01',
                locationtype: 'Spring',
            },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);
        expect(container.textContent).toContain('Discharge / Flow Rate (gpm)');
        expect(container.textContent).toContain('Spring Discharge');
        expect(container.textContent).toContain('Latest: 42.5 gpm');

        const svg = container.querySelector('svg[aria-label]');
        expect(svg).toBeDefined();
        expect(svg?.getAttribute('aria-label')).toBe('Spring discharge hydrograph preview');
    });

    it('renders SVG graphic with curve, fill, and time labels', () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: { locationid: '123' },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);
        const paths = container.querySelectorAll('svg path');
        expect(paths.length).toBeGreaterThanOrEqual(2); // area fill + line curve

        const circles = container.querySelectorAll('svg circle');
        expect(circles.length).toBeGreaterThanOrEqual(5); // scatter dots

        expect(container.textContent).toContain('Jan 2024');
        expect(container.textContent).toContain('Present');
    });

    it('renders accessible button elements for time-range selectors', () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: { locationid: '123' },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);
        const buttons = container.querySelectorAll('button[type="button"]');
        expect(buttons.length).toBe(3);
        const labels = Array.from(buttons).map(b => b.textContent?.trim());
        expect(labels).toEqual(['1Y', '5Y', 'All']);
    });
});
