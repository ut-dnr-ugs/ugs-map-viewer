// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GroundwaterChartPreview } from '../groundwater-chart-preview';
import type { Feature, Geometry, GeoJsonProperties } from 'geojson';

// React test environment flag
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Mock hyparquet parquetRowsByValues
vi.mock('@/lib/parquet-rows', () => ({
    parquetRowsByValues: vi.fn(async ({ values }: { url: string; values: string[] }) => {
        if (values.includes('SPRING-01')) {
            return [
                { flowdate: new Date('2024-01-01T00:00:00Z'), discharge: 42.5, comments: 'Good flow', monitoring_locationid: 'SPRING-01' },
                { flowdate: new Date('2024-06-01T00:00:00Z'), discharge: 45.2, comments: 'Higher flow', monitoring_locationid: 'SPRING-01' },
            ];
        }

        if (values.includes('WELL-01')) {
            return [
                { readingdate: new Date('2023-01-15T12:00:00Z'), waterelevation: 4850.5, dtwbelowcasing: 85.5, measureby: 'SXK', datastatus: 'Approved', monitoring_locationid: 'WELL-01' },
                { readingdate: new Date('2024-02-20T10:00:00Z'), waterelevation: 4852.1, dtwbelowcasing: 83.9, measureby: 'HAH', datastatus: 'Approved', monitoring_locationid: 'WELL-01' },
                { readingdate: new Date('2024-08-10T09:30:00Z'), waterelevation: 4849.8, dtwbelowcasing: 86.2, measureby: 'HAH', datastatus: 'Approved', monitoring_locationid: 'WELL-01' },
            ];
        }

        return [];
    }),
}));

// Mock ResizeObserver for Recharts
class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

let unmounts: (() => void)[] = [];
let queryClient: QueryClient;

function renderComponent(ui: React.ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => {
        root.render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
    });
    const unmount = () => {
        act(() => root.unmount());
        container.remove();
    };
    unmounts.push(unmount);
    return { container, unmount };
}

beforeEach(() => {
    queryClient = new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: 0 },
        },
    });
});

afterEach(() => {
    unmounts.forEach((u) => u());
    unmounts = [];
    document.body.innerHTML = '';
});

describe('GroundwaterChartPreview', () => {
    it('renders water level elevation chart with stats for well locations', async () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: 'WELL-01',
                locationtype: 'Well',
            },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);

        // Allow async query to settle
        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });

        expect(container.textContent).toContain('Water Level Elevation (ft)');
        expect(container.textContent).toContain('Manual Measurement');
        expect(container.textContent).toContain('3 readings');
        expect(container.textContent).toContain('Min: 4849.8');
        expect(container.textContent).toContain('Max: 4852.1');
        expect(container.textContent).toContain('Latest: 4849.8 ft');

        const figure = container.querySelector('[role="figure"]');
        expect(figure).toBeDefined();
        expect(figure?.getAttribute('aria-label')).toBe('Well water level hydrograph chart');
    });

    it('renders spring discharge chart when locationtype is spring', async () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: 'SPRING-01',
                locationtype: 'Spring',
            },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);

        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });

        expect(container.textContent).toContain('Discharge / Flow Rate (gpm)');
        expect(container.textContent).toContain('Spring Discharge');
        expect(container.textContent).toContain('Latest: 45.2 gpm');
        expect(container.textContent).toContain('2 readings');

        const figure = container.querySelector('[role="figure"]');
        expect(figure).toBeDefined();
        expect(figure?.getAttribute('aria-label')).toBe('Spring discharge hydrograph chart');
    });

    it('toggles metric between elevation and depth to water', async () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: { locationid: 'WELL-01', locationtype: 'Well' },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);

        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });

        expect(container.textContent).toContain('Water Level Elevation (ft)');
        expect(container.textContent).toContain('Latest: 4849.8 ft');

        const dtwBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'DTW');
        expect(dtwBtn).toBeDefined();

        act(() => {
            dtwBtn?.click();
        });

        expect(container.textContent).toContain('Depth to Water (ft)');
        expect(container.textContent).toContain('Latest: 86.2 ft');
    });

    it('renders empty state when no readings exist for location', async () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: { locationid: 'EMPTY-01', locationname: 'Test Empty Well' },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);

        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });

        expect(container.textContent).toContain('No measurement readings recorded for Test Empty Well');
    });

    it('renders accessible button elements for time-range selectors and CSV export', async () => {
        const feature: Feature<Geometry, GeoJsonProperties> = {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: { locationid: 'WELL-01' },
        };

        const { container } = renderComponent(<GroundwaterChartPreview feature={feature} />);

        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });

        const buttons = container.querySelectorAll('button[type="button"]');
        const labels = Array.from(buttons).map((b) => b.textContent?.trim());
        expect(labels).toContain('1Y');
        expect(labels).toContain('5Y');
        expect(labels).toContain('All');
        expect(container.textContent).toContain('CSV');
    });
});
