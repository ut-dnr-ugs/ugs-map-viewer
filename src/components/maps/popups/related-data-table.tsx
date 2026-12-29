import { useMemo, useState, type ReactNode } from 'react';
import {
    useReactTable,
    getCoreRowModel,
    getSortedRowModel,
    getPaginationRowModel,
    flexRender,
    type ColumnDef,
    type SortingState,
} from '@tanstack/react-table';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumeric } from '@/lib/utils';
import type { DisplayField, RelatedRow } from '@/lib/types/mapping-types';

type Row = RelatedRow;

// A station can have years of readings; the DOM holds one page of them.
const PAGE_SIZE = 50;
// A transform returns a node or a string for every row alike, so a sample decides sortability
// without rendering every row.
const SORT_SAMPLE = 50;

/**
 * Sort key derived from a RAW field value. Numeric values (incl. thousands
 * separators / currency) → number; `N/A`/blank/null → undefined (pinned last via
 * `sortUndefined`); everything else → string. Sorting on the raw value (not the
 * rendered cell) keeps numeric order honest and N/A out of the middle.
 */
function sortKey(raw: unknown): number | string | undefined {
    if (raw == null) return undefined;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : undefined;
    const s = String(raw).trim();
    if (s === '' || /^n\/?a$/i.test(s)) return undefined;
    const stripped = s.replace(/[$,\s]/g, '');
    if (/^[-+]?\d*\.?\d+$/.test(stripped)) {
        const n = Number(stripped);
        if (Number.isFinite(n)) return n;
    }
    return s;
}

/** Render a cell the way the popup does: format → transform → `N/A` fallback. */
function renderCell(df: DisplayField, row: Row, allRows: Row[]): ReactNode {
    const formatted = formatNumeric(row[df.field], df.format);
    const final = df.transform ? df.transform(formatted, row, allRows) : formatted;
    return final != null && final !== '' ? final : 'N/A';
}

/**
 * Sortable related-table (TanStack Table over raw rows). Each `displayField`
 * becomes a column: sorting uses the raw value (numeric or alphabetical, N/A
 * last); the cell renders via the field's format + transform. Columns whose
 * cells are React nodes (links, photo galleries) are not sortable.
 */
export function RelatedDataTable({
    rows,
    displayFields,
    initialSort,
}: {
    rows: Row[];
    displayFields: DisplayField[];
    /** Default sort (from the related-table config's sortBy/sortDirection), in precedence order. */
    initialSort?: { id: string; desc: boolean }[];
}) {
    const [sorting, setSorting] = useState<SortingState>(initialSort ?? []);

    // A column with React-node cells (links, galleries) can't be meaningfully sorted.
    const sortableCols = useMemo(
        () => displayFields.map(df => rows.slice(0, SORT_SAMPLE).every(row => {
            const c = renderCell(df, row, rows);
            return c == null || typeof c === 'string' || typeof c === 'number';
        })),
        [rows, displayFields],
    );

    const columns = useMemo<ColumnDef<Row>[]>(
        () => displayFields.map((df, ci) => ({
            id: df.field,
            accessorFn: (row) => sortKey(row[df.field]),
            header: df.label || df.field,
            // Size cells to one line (the table already side-scrolls); wrap only past the cap.
            // Rendered per visible row, so a long table costs one page of transforms.
            cell: ({ row }) => (
                <div className="w-max max-w-xs [overflow-wrap:anywhere]">{renderCell(df, row.original, rows)}</div>
            ),
            enableSorting: sortableCols[ci],
            sortUndefined: 'last',
            sortDescFirst: false, // first click = ascending for every column (TanStack defaults numbers to desc-first)
            sortingFn: (a, b, id) => {
                const va = a.getValue(id), vb = b.getValue(id);
                if (typeof va === 'number' && typeof vb === 'number') return va - vb;
                return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' });
            },
        })),
        [displayFields, rows, sortableCols],
    );

    const table = useReactTable({
        data: rows,
        columns,
        state: { sorting },
        // A click replaces the seeded multi-key sort instead of toggling inside it, so every
        // header behaves the same however the table was initially sorted — and the column
        // clicked out of a multi-key sort starts ascending, like any other first click.
        onSortingChange: updater => setSorting(prev => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            if (next.length <= 1) return next;
            return [{ ...next[next.length - 1], desc: false }];
        }),
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
        initialState: { pagination: { pageIndex: 0, pageSize: PAGE_SIZE } },
    });
    const pages = table.getPageCount();

    return (
        <>
        <Table>
            <TableHeader className="sticky top-0 bg-card z-10 shadow-sm">
                {table.getHeaderGroups().map(hg => (
                    <TableRow key={hg.id}>
                        {hg.headers.map(header => {
                            const sorted = header.column.getIsSorted();
                            return (
                                <TableHead key={header.id} className="h-8 text-xs">
                                    {header.column.getCanSort() ? (
                                        <button
                                            type="button"
                                            onClick={header.column.getToggleSortingHandler()}
                                            className="flex items-center gap-1 hover:text-foreground"
                                        >
                                            {flexRender(header.column.columnDef.header, header.getContext())}
                                            {sorted === 'asc' && <ChevronUp className="h-3 w-3" />}
                                            {sorted === 'desc' && <ChevronDown className="h-3 w-3" />}
                                            {!sorted && <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                                        </button>
                                    ) : flexRender(header.column.columnDef.header, header.getContext())}
                                </TableHead>
                            );
                        })}
                    </TableRow>
                ))}
            </TableHeader>
            <TableBody>
                {table.getRowModel().rows.map(row => (
                    <TableRow key={row.id}>
                        {row.getVisibleCells().map(cell => (
                            <TableCell key={cell.id} className="py-1.5 text-xs">
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableCell>
                        ))}
                    </TableRow>
                ))}
            </TableBody>
        </Table>
        {pages > 1 && (
            <div className="flex items-center justify-end gap-1 py-1 text-xs text-muted-foreground">
                <span className="mr-1">{rows.length.toLocaleString()} rows</span>
                <Button variant="ghost" size="sm" className="h-6 px-1" aria-label="Previous page"
                    onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
                    <ChevronLeft className="h-3 w-3" />
                </Button>
                <span>{table.getState().pagination.pageIndex + 1} / {pages}</span>
                <Button variant="ghost" size="sm" className="h-6 px-1" aria-label="Next page"
                    onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
                    <ChevronRight className="h-3 w-3" />
                </Button>
            </div>
        )}
        </>
    );
}
