// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PopupContentDisplay } from '../popup-content-display';
import type { ExtendedFeature, LayerContentProps } from '../types';

vi.mock('@/components/ui/link', () => ({
    Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => (
        <a href={to} className={className}>{children}</a>
    ),
    isHttpUrl: (v: unknown) => typeof v === 'string' && /^https?:\/\//i.test(v),
}));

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

describe('PopupContentDisplay with chart related table', () => {
    it('renders a collapsible section with a chart icon that displays chart only when expanded', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                locationid: 'WELL-01',
                locationname: 'Sample Monitoring Well',
            },
        };

        const layer: LayerContentProps = {
            groupLayerTitle: 'Groundwater',
            layerTitle: 'Well & Spring Locations',
            sourceCRS: 'EPSG:4326',
            visible: true,
            features: [feature],
            popupFields: {
                'Location Name': { field: 'locationname', type: 'string' },
            },
            relatedTables: [
                {
                    fieldLabel: 'Water Level Hydrograph',
                    displayAs: 'chart',
                    icon: 'chart',
                    collapsible: true,
                    customRender: () => (
                        <div data-testid="dummy-hydrograph-chart">Hydrograph Chart Mockup</div>
                    ),
                },
            ],
        };

        const { container } = renderComponent(
            <PopupContentDisplay
                feature={feature}
                layer={layer}
            />
        );

        // Dropdown button should be visible with label
        const button = container.querySelector('button[aria-expanded]');
        expect(button).toBeDefined();
        expect(button?.getAttribute('aria-expanded')).toBe('false');
        expect(container.textContent).toContain('Water Level Hydrograph');

        // Small chart icon (svg with lucide-line-chart or lucide class) should be rendered beside the label
        const chartIcon = button?.querySelector('svg.lucide-line-chart, svg.lucide');
        expect(chartIcon).toBeDefined();

        // Chart content should NOT be rendered yet
        expect(container.querySelector('[data-testid="dummy-hydrograph-chart"]')).toBeNull();

        // Click to expand
        act(() => {
            button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });

        // Now aria-expanded should be true and chart content rendered
        expect(button?.getAttribute('aria-expanded')).toBe('true');
        const chart = container.querySelector('[data-testid="dummy-hydrograph-chart"]');
        expect(chart).not.toBeNull();
        expect(chart?.textContent).toBe('Hydrograph Chart Mockup');
    });

    it('suppresses redundant property title when hideLabel is true', () => {
        const feature: ExtendedFeature = {
            type: 'Feature',
            namespace: 'Well & Spring Locations',
            geometry: { type: 'Point', coordinates: [-112, 40] },
            properties: {
                linklog: 'test-log.pdf',
            },
        };

        const layer: LayerContentProps = {
            groupLayerTitle: 'Groundwater',
            layerTitle: 'Well & Spring Locations',
            sourceCRS: 'EPSG:4326',
            visible: true,
            features: [feature],
            popupFields: {
                'Geophysical Log': { field: 'linklog', type: 'string', hideLabel: true },
            },
            linkFields: {
                linklog: {
                    transform: (v: string) => [{ label: 'Geophysical Log', href: `https://example.com/${v}` }],
                },
            },
        };

        const { container } = renderComponent(
            <PopupContentDisplay
                feature={feature}
                layer={layer}
            />
        );

        // The bold label header should NOT be present
        const boldHeader = container.querySelector('p.font-bold');
        expect(boldHeader).toBeNull();

        // Only the link element should be rendered
        const link = container.querySelector('a');
        expect(link).not.toBeNull();
        expect(link?.textContent).toContain('Geophysical Log');
        expect(link?.getAttribute('href')).toBe('https://example.com/test-log.pdf');
    });
});
