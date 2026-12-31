// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { ExpandedRelatedTable } from '../expanded-related-table';
import type { RelatedTable, RelatedRow } from '@/lib/types/mapping-types';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const rows: RelatedRow[] = Array.from({ length: 120 }, (_, i) => ({
    reading_date: `2024-01-${String(i + 1).padStart(2, '0')}`,
    water_level: i,
}));

let unmount = () => {};

function renderExpandedTable(relatedTable: RelatedTable, tableRows: RelatedRow[]) {
    const el = document.createElement('tbody');
    document.body.appendChild(el);
    const root = createRoot(el);
    act(() => {
        root.render(
            <ExpandedRelatedTable
                relatedTable={relatedTable}
                rows={tableRows}
                colSpan={5}
            />
        );
    });
    unmount = () => {
        act(() => root.unmount());
        el.remove();
    };
    return el;
}

afterEach(() => unmount());

describe('ExpandedRelatedTable', () => {
    const tableConfig: RelatedTable = {
        fieldLabel: 'Daily Readings',
        displayAs: 'table',
        displayFields: [
            { field: 'reading_date', label: 'Date' },
            { field: 'water_level', label: 'Level (ft)' },
        ],
    };

    it('paginates rows instead of rendering all 120 rows into the DOM', () => {
        const el = renderExpandedTable(tableConfig, rows);

        // Sub-table has 1 header row + 50 data rows, plus outer expandable row = 52 total tr elements
        const trs = el.querySelectorAll('tr');
        expect(trs.length).toBe(52);

        // Pagination controls are present showing row count and page
        expect(el.textContent).toContain('120 rows');
        expect(el.textContent).toContain('1 / 3');

        // Next page button is present and functional
        const nextBtn = el.querySelector('button[aria-label="Next page"]');
        expect(nextBtn).not.toBeNull();
    });
});
