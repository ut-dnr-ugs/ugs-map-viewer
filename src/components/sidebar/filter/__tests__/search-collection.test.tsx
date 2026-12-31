// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SearchCombobox } from '../search-combobox';
import { fetchParquetResults, withParquetGeometry } from '../search-fetchers';
import type { SearchComboboxProps, SearchSourceConfig } from '../search-types';

vi.mock('@/hooks/use-map', () => ({ useMap: () => ({ map: {} }) }));
vi.mock('@/context/layer-url-provider', () => ({ useLayerUrl: () => ({ updateLayerSelection: vi.fn() }) }));
vi.mock('../search-fetchers', async importOriginal => ({
    ...(await importOriginal<typeof import('../search-fetchers')>()),
    fetchParquetResults: vi.fn(),
    withParquetGeometry: vi.fn(),
    prewarmParquetSources: vi.fn(),
}));

const parquet = (name: string): SearchSourceConfig => ({
    type: 'parquet',
    parquetUrl: `https://example.com/${name}.parquet`,
    sourceName: name,
    displayField: 'name',
    idField: 'name',
});
const config = [parquet('wells'), parquet('units')];

let unmount = () => {};
// React only commits when act() ends, so each poll gets its own.
const settle = (check: () => void) => vi.waitFor(async () => {
    await act(() => new Promise<void>(resolve => { setTimeout(resolve, 20); }));
    check();
}, { timeout: 3000 });

async function searchAll(term: string) {
    const onCollectionSelect = vi.fn<NonNullable<SearchComboboxProps['onCollectionSelect']>>();
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => root.render(
        <QueryClientProvider client={client}>
            <SearchCombobox config={config} onCollectionSelect={onCollectionSelect} />
        </QueryClientProvider>,
    ));
    unmount = () => { act(() => root.unmount()); host.remove(); };

    act(() => host.querySelector('button')?.click());
    const input = document.querySelector('input');
    if (!input) throw new Error('search input did not open');
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, term);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle(() => expect(document.body.textContent).toContain('units hit'));
    act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await settle(() => expect(onCollectionSelect).toHaveBeenCalled());
    return onCollectionSelect;
}

describe('collection search across sources', () => {
    beforeEach(() => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
        Element.prototype.scrollIntoView = vi.fn();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(fetchParquetResults).mockImplementation(async source => ({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', geometry: null, properties: { name: `${source.sourceName} hit` } }],
        }));
        vi.mocked(withParquetGeometry).mockImplementation(async (_source, features) =>
            features.map(f => ({ ...f, geometry: { type: 'Point', coordinates: [-111, 40] } })));
    });
    afterEach(() => { unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

    const namesFrom = (select: Awaited<ReturnType<typeof searchAll>>) =>
        select.mock.calls[0]?.[0]?.features.map(f => f.properties?.name);

    it('resolves each source against its own parquet', async () => {
        const select = await searchAll('salt');
        expect(namesFrom(select)).toEqual(['wells hit', 'units hit']);
        expect(vi.mocked(withParquetGeometry).mock.calls.map(([source, features]) =>
            [source.sourceName, features.map(f => f.properties?.name)],
        )).toEqual([['wells', ['wells hit']], ['units', ['units hit']]]);
    });

    it('keeps the other sources when one fails', async () => {
        vi.mocked(withParquetGeometry).mockRejectedValueOnce(new Error('parquet unavailable'));
        expect(namesFrom(await searchAll('salt'))).toEqual(['units hit']);
    });
});
