// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PopupContentWithPagination } from '../popup-content-with-pagination';
import type { ExtendedFeature, LayerContentProps } from '../types';

vi.mock('@/hooks/use-get-current-page', () => ({
    useGetCurrentPage: () => 'groundwater',
}));

vi.mock('@/hooks/use-get-popup-buttons', () => ({
    useGetPopupButtons: () => null,
}));

vi.mock('@/hooks/use-bulk-related-table', () => ({
    useBulkRelatedTable: () => ({ dataByTable: [], isLoading: false, error: null }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderComponent(ui: React.ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(ui));
    return {
        container,
        unmount: () => {
            act(() => root.unmount());
            container.remove();
        },
    };
}

afterEach(() => {
    document.body.innerHTML = '';
});

describe('PopupContentWithPagination stepper mode', () => {
    const feature1: ExtendedFeature = {
        type: 'Feature',
        id: 'feat-1',
        geometry: { type: 'Point', coordinates: [-111.9, 40.7] },
        properties: { locationname: 'Well Alpha', locationid: 'W-01' },
        namespace: 'groundwater',
    };

    const feature2: ExtendedFeature = {
        type: 'Feature',
        id: 'feat-2',
        geometry: { type: 'Point', coordinates: [-111.8, 40.6] },
        properties: { locationname: 'Well Bravo', locationid: 'W-02' },
        namespace: 'groundwater',
    };

    const feature3: ExtendedFeature = {
        type: 'Feature',
        id: 'feat-3',
        geometry: { type: 'Point', coordinates: [-111.7, 40.5] },
        properties: { locationname: 'Spring Charlie', locationid: 'S-01' },
        namespace: 'groundwater',
    };

    const mockLayer: LayerContentProps = {
        groupLayerTitle: 'Groundwater',
        layerTitle: 'Well & Spring Locations',
        sourceCRS: 'EPSG:4326',
        features: [feature1, feature2, feature3],
        visible: true,
    };

    it('renders the stepper control with (1 of 3) when navigationMode="stepper"', () => {
        const { container } = renderComponent(
            <PopupContentWithPagination
                layerContent={[mockLayer]}
                navigationMode="stepper"
            />
        );

        const stepper = container.querySelector('[data-testid="feature-stepper"]');
        expect(stepper).not.toBeNull();
        expect(stepper?.textContent).toContain('(1 of 3)');
        expect(stepper?.textContent).toContain('Well Alpha');

        // Previous button disabled at first feature
        const prevBtn = stepper?.querySelector('button[aria-label="Previous feature"]') as HTMLButtonElement;
        expect(prevBtn?.disabled).toBe(true);

        // Next button enabled
        const nextBtn = stepper?.querySelector('button[aria-label="Next feature"]') as HTMLButtonElement;
        expect(nextBtn?.disabled).toBe(false);
    });

    it('steps forward and backward, updating map highlight and feature display', () => {
        const highlightFn = vi.fn();
        const indexChangeFn = vi.fn();

        const { container } = renderComponent(
            <PopupContentWithPagination
                layerContent={[mockLayer]}
                navigationMode="stepper"
                onHighlightChange={highlightFn}
                onActiveFeatureIndexChange={indexChangeFn}
            />
        );

        const stepper = container.querySelector('[data-testid="feature-stepper"]')!;
        const nextBtn = stepper.querySelector('button[aria-label="Next feature"]') as HTMLButtonElement;
        const prevBtn = stepper.querySelector('button[aria-label="Previous feature"]') as HTMLButtonElement;

        // Step from 1 -> 2
        act(() => {
            nextBtn.click();
        });

        expect(stepper.textContent).toContain('(2 of 3)');
        expect(stepper.textContent).toContain('Well Bravo');
        expect(indexChangeFn).toHaveBeenCalledWith(1);
        expect(highlightFn).toHaveBeenLastCalledWith([
            expect.objectContaining({ id: 'feat-2' })
        ]);

        // Step from 2 -> 3
        act(() => {
            nextBtn.click();
        });

        expect(stepper.textContent).toContain('(3 of 3)');
        expect(stepper.textContent).toContain('Spring Charlie');
        expect(nextBtn.disabled).toBe(true);
        expect(prevBtn.disabled).toBe(false);

        // Step back from 3 -> 2
        act(() => {
            prevBtn.click();
        });

        expect(stepper.textContent).toContain('(2 of 3)');
        expect(stepper.textContent).toContain('Well Bravo');
    });

    it('renders customFeatureRender for the active feature in stepper mode', () => {
        const customRender = vi.fn(({ feature }) => (
            <div data-testid="custom-render">Active: {feature.properties?.locationname}</div>
        ));

        const { container } = renderComponent(
            <PopupContentWithPagination
                layerContent={[mockLayer]}
                navigationMode="stepper"
                customFeatureRender={customRender}
            />
        );

        const rendered = container.querySelector('[data-testid="custom-render"]');
        expect(rendered?.textContent).toBe('Active: Well Alpha');
        expect(customRender).toHaveBeenCalledTimes(1);
        expect(customRender).toHaveBeenCalledWith(
            expect.objectContaining({
                feature: feature1,
                layer: mockLayer,
            })
        );
    });

    it('retains default dropdown mode when navigationMode is omitted', () => {
        const { container } = renderComponent(
            <PopupContentWithPagination
                layerContent={[mockLayer]}
            />
        );

        // Does NOT render stepper
        expect(container.querySelector('[data-testid="feature-stepper"]')).toBeNull();
        // Renders SelectTrigger dropdown
        expect(container.textContent).toContain('All (3 results)');
    });
});
