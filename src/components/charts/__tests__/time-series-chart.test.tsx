// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { TimeSeriesChart, type TimeSeriesDataPoint, type ChartMetricOption } from '../time-series-chart';

// React test environment flag
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Mock ResizeObserver for Recharts
class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

let unmounts: (() => void)[] = [];

function renderComponent(ui: React.ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => {
        root.render(ui);
    });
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

describe('TimeSeriesChart (Generic Reusable Component)', () => {
    const sampleData: TimeSeriesDataPoint[] = [
        { timestamp: new Date('2020-01-01T00:00:00Z').getTime(), dateLabel: '01/01/2020', primaryValue: 100 },
        { timestamp: new Date('2022-01-01T00:00:00Z').getTime(), dateLabel: '01/01/2022', primaryValue: 150 },
        { timestamp: new Date('2024-06-01T00:00:00Z').getTime(), dateLabel: '06/01/2024', primaryValue: 200 },
    ];

    const sampleMetrics: ChartMetricOption[] = [
        { id: 'elev', label: 'Elevation', unit: 'ft' },
        { id: 'dtw', label: 'Depth', unit: 'ft' },
    ];

    it('renders title, stats, and metric options', () => {
        const onMetricChange = vi.fn();
        const { container } = renderComponent(
            <TimeSeriesChart
                data={sampleData}
                title="Lake Surface Elevation"
                primaryLabel="Gauge Height"
                metrics={sampleMetrics}
                activeMetricId="elev"
                onMetricChange={onMetricChange}
            />
        );

        expect(container.textContent).toContain('Lake Surface Elevation');
        expect(container.textContent).toContain('Gauge Height');
        expect(container.textContent).toContain('3 readings');
        expect(container.textContent).toContain('Latest: 200.0 ft (06/01/2024)');
        expect(container.textContent).toContain('Min: 100.0');
        expect(container.textContent).toContain('Max: 200.0');

        const buttons = container.querySelectorAll('button');
        const elevBtn = Array.from(buttons).find(b => b.textContent?.trim() === 'Elevation');
        expect(elevBtn).toBeDefined();

        const depthBtn = Array.from(buttons).find(b => b.textContent?.trim() === 'Depth');
        expect(depthBtn).toBeDefined();
        act(() => {
            depthBtn?.click();
        });
        expect(onMetricChange).toHaveBeenCalledWith('dtw');
    });

    it('filters data by time range buttons', () => {
        const { container } = renderComponent(
            <TimeSeriesChart
                data={sampleData}
                title="Test Range Filter"
            />
        );

        expect(container.textContent).toContain('3 readings');

        const oneYearBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === '1Y');
        expect(oneYearBtn).toBeDefined();

        act(() => {
            oneYearBtn?.click();
        });

        // 1Y from 2024-06-01 only includes the 2024 point
        expect(container.textContent).toContain('1 readings');
    });

    it('renders empty message when no data is provided', () => {
        const { container } = renderComponent(
            <TimeSeriesChart
                data={[]}
                title="Empty Chart"
                emptyMessage="No sensor readings available for this station."
            />
        );

        expect(container.textContent).toContain('No sensor readings available for this station.');
    });

    it('triggers CSV download handler on CSV button click', () => {
        const onDownload = vi.fn();
        const { container } = renderComponent(
            <TimeSeriesChart
                data={sampleData}
                title="Download Test"
                onDownloadCsv={onDownload}
            />
        );

        const csvBtn = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.includes('CSV'));
        expect(csvBtn).toBeDefined();

        act(() => {
            csvBtn?.click();
        });

        expect(onDownload).toHaveBeenCalledTimes(1);
    });
});
