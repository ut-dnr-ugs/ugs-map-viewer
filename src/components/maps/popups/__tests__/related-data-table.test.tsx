// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RelatedDataTable } from '../related-data-table';
import type { DisplayField } from '@/lib/types/mapping-types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const rows = Array.from({ length: 120 }, (_, i) => ({ day: `d${String(i).padStart(3, '0')}`, level: i }));
let unmount = () => {};

function show(r: typeof rows, displayFields: DisplayField[]) {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => root.render(<RelatedDataTable rows={r} displayFields={displayFields} />));
    unmount = () => { act(() => root.unmount()); el.remove(); };
    return el;
}

const button = (el: HTMLElement, label: string) => {
    const b = el.querySelector(`button[aria-label="${label}"]`);
    if (!(b instanceof HTMLButtonElement)) throw new Error(`no ${label} button`);
    return b;
};

afterEach(() => unmount());

describe('RelatedDataTable', () => {
    it('shows one page of a long table and steps through the pages', () => {
        const el = show(rows, [{ field: 'day', label: 'Day' }, { field: 'level', label: 'Level' }]);
        expect(el.querySelectorAll('tr')).toHaveLength(51);   // header + 50
        expect(el.textContent).toContain('120 rows');
        expect(el.textContent).toContain('1 / 3');
        act(() => button(el, 'Next page').click());
        expect(el.textContent).toContain('2 / 3');
        expect(el.textContent).toContain('d050');
        expect(el.textContent).not.toContain('d049');
    });

    it('runs a transform for the visible page, not every row', () => {
        const transform = vi.fn((v: unknown) => String(v));
        show(rows, [{ field: 'day', label: 'Day', transform }]);
        // 50 to decide sortability + 50 visible cells, not 120.
        expect(transform.mock.calls.length).toBeLessThanOrEqual(100);
    });

    it('shows no page controls for a short table', () => {
        const el = show(rows.slice(0, 10), [{ field: 'day', label: 'Day' }]);
        expect(el.querySelector('button[aria-label="Next page"]')).toBeNull();
    });

    it('renders zero values as 0 rather than N/A', () => {
        const zeroRows = [{ day: 'd001', level: 0, depth: '0' }];
        const el = show(zeroRows, [
            { field: 'day', label: 'Day' },
            { field: 'level', label: 'Level' },
            { field: 'depth', label: 'Depth' },
        ]);
        const cells = Array.from(el.querySelectorAll('tbody td')).map(td => td.textContent?.trim());
        expect(cells).toEqual(['d001', '0', '0']);
    });
});
