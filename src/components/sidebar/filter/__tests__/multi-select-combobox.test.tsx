// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MultiSelectCombobox } from '../multi-select-combobox';
import { normalizeOptions, searchValue, toOption } from '../combobox-options';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
        globalThis.ResizeObserver = class {
            observe() {}
            unobserve() {}
            disconnect() {}
        };
    }
    if (!Element.prototype.scrollIntoView) {
        Element.prototype.scrollIntoView = () => {};
    }
});

let cleanup: (() => void) | null = null;

function render(ui: ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(ui));
    cleanup = () => {
        act(() => root.unmount());
        container.remove();
        cleanup = null;
    };
    return {
        container,
        rerender: (next: ReactNode) => act(() => root.render(next)),
    };
}

function click(el: Element) {
    act(() => {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
}

function setInputValue(input: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
        setter?.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
}

afterEach(() => {
    cleanup?.();
    document.body.innerHTML = '';
});

describe('toOption', () => {
    it('wraps plain strings as identical value and label', () => {
        expect(toOption('Uintah')).toEqual({ value: 'Uintah', label: 'Uintah' });
    });

    it('trims label and falls back to stored value when label is blank', () => {
        expect(toOption({ value: 'fm_akah', label: '  Akah  ' })).toEqual({
            value: 'fm_akah',
            label: 'Akah',
        });
        expect(toOption({ value: 'fm_akah', label: '   ' })).toEqual({
            value: 'fm_akah',
            label: 'fm_akah',
        });
    });
});

describe('searchValue', () => {
    it('lowercases before deduplicating and folds in aliases', () => {
        expect(searchValue('Akah', 'akah')).toBe('akah');
        expect(searchValue('Akah', 'fm_akah', ['Akah Formation', 'AKAH'])).toBe(
            'akah akah formation fm_akah',
        );
    });

    it('falls back to a non-empty token when all inputs are blank', () => {
        expect(searchValue('', '   ')).toBe('__empty__');
    });
});

describe('normalizeOptions', () => {
    it('folds secondary labels for the same value into aliases', () => {
        const { items, byValue } = normalizeOptions([
            { value: 'fm_akah', label: 'Akah' },
            { value: 'fm_akah', label: 'Akah Formation' },
            { value: 'fm_akah', label: 'Akah Formation' },
        ]);
        expect(items).toEqual([
            { value: 'fm_akah', label: 'Akah', aliases: ['Akah Formation'] },
        ]);
        expect(byValue.get('fm_akah')?.label).toBe('Akah');
    });

    it('promotes a real label when a blank alias sorts before it', () => {
        const { items } = normalizeOptions([
            { value: 'fm_foo', label: '' },
            { value: 'fm_foo', label: 'Foo' },
            { value: 'fm_foo', label: 'Foo Alt' },
        ]);
        expect(items).toEqual([
            { value: 'fm_foo', label: 'Foo', aliases: ['Foo Alt'] },
        ]);
    });

    it('keeps an explicit label that matches value as primary over later aliases', () => {
        const { items } = normalizeOptions([
            { value: 'Navajo', label: 'Navajo' },
            { value: 'Navajo', label: 'Navajo Sandstone' },
        ]);
        expect(items).toEqual([
            { value: 'Navajo', label: 'Navajo', aliases: ['Navajo Sandstone'] },
        ]);
    });

    it('skips options with blank or whitespace-only values', () => {
        const { items } = normalizeOptions([
            '',
            '   ',
            { value: '  ', label: 'Ghost' },
            { value: 'fm_aneth', label: 'Aneth' },
        ]);
        expect(items).toEqual([
            { value: 'fm_aneth', label: 'Aneth', aliases: [] },
        ]);
    });
});

describe('MultiSelectCombobox', () => {
    const formations = [
        { value: 'fm_akah', label: 'Akah' },
        { value: 'fm_aneth', label: 'Aneth' },
    ];

    it('shows loading, error, and disabled states on trigger and chips', () => {
        const onChange = vi.fn();
        const { container, rerender } = render(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah']}
                onChange={onChange}
                isLoading
            />,
        );

        const trigger = () => container.querySelector('[role="combobox"]') as HTMLButtonElement;
        expect(trigger().disabled).toBe(true);
        expect(trigger().textContent).toContain('Loading...');

        rerender(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah']}
                onChange={onChange}
                error={new Error('boom')}
            />,
        );
        expect(trigger().disabled).toBe(true);
        expect(trigger().textContent).toContain('Error loading data');

        rerender(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah']}
                onChange={onChange}
                disabled
            />,
        );
        const chip = container.querySelector('button[aria-label="Remove Akah"]') as HTMLButtonElement;
        expect(trigger().disabled).toBe(true);
        expect(chip.disabled).toBe(true);
        click(chip);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('closes an open popover when disabled, isLoading, or error becomes true and stays closed after recovery', () => {
        const onChange = vi.fn();
        const { container, rerender } = render(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={[]}
                onChange={onChange}
            />,
        );

        const trigger = container.querySelector('[role="combobox"]') as HTMLButtonElement;
        for (const flag of [{ isLoading: true }, { disabled: true }, { error: new Error('boom') }]) {
            click(trigger);
            expect(document.body.querySelector('[aria-label="Formation Present options"]')).not.toBeNull();
            expect(trigger.getAttribute('aria-expanded')).toBe('true');

            rerender(
                <MultiSelectCombobox
                    label="Formation Present"
                    placeholder="Select formations..."
                    options={formations}
                    selected={[]}
                    onChange={onChange}
                    {...flag}
                />,
            );
            expect(document.body.querySelector('[aria-label="Formation Present options"]')).toBeNull();
            expect(trigger.getAttribute('aria-expanded')).toBe('false');

            rerender(
                <MultiSelectCombobox
                    label="Formation Present"
                    placeholder="Select formations..."
                    options={formations}
                    selected={[]}
                    onChange={onChange}
                />,
            );
            expect(document.body.querySelector('[aria-label="Formation Present options"]')).toBeNull();
            expect(trigger.getAttribute('aria-expanded')).toBe('false');
        }
    });

    it('renders clearAllLabel only when selections exist, keeps it out of cmdk search, and refocuses input', () => {
        const onChange = vi.fn();
        const { container, rerender } = render(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={[]}
                onChange={onChange}
                clearAllLabel="Clear All Selections"
            />,
        );

        const trigger = container.querySelector('[role="combobox"]') as HTMLButtonElement;
        click(trigger);
        expect(document.body.textContent).not.toContain('Clear All Selections');

        rerender(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah']}
                onChange={onChange}
                clearAllLabel="   "
            />,
        );
        expect(document.body.querySelectorAll('button')).toHaveLength(2);

        rerender(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah']}
                onChange={onChange}
                clearAllLabel="Clear All Selections"
            />,
        );
        const searchInput = document.body.querySelector('input') as HTMLInputElement;
        setInputValue(searchInput, 'cat');
        expect(document.body.textContent).toContain('No results.');

        const clearButton = [...document.body.querySelectorAll('button')].find(
            (b) => b.textContent?.includes('Clear All Selections'),
        ) as HTMLButtonElement;
        expect(clearButton).toBeDefined();
        click(clearButton);
        expect(onChange).toHaveBeenCalledWith([]);
        expect(document.activeElement).toBe(searchInput);
    });

    it('toggles options via CommandItem and matches folded aliases in search', () => {
        const onChange = vi.fn();
        const { container } = render(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={[
                    { value: 'fm_akah', label: 'Akah' },
                    { value: 'fm_akah', label: 'Paradox Member' },
                    { value: 'fm_aneth', label: 'Aneth' },
                ]}
                selected={['fm_aneth']}
                onChange={onChange}
            />,
        );

        click(container.querySelector('[role="combobox"]') as HTMLButtonElement);
        const searchInput = document.body.querySelector('input') as HTMLInputElement;
        setInputValue(searchInput, 'paradox');

        const options = [...document.body.querySelectorAll('[role="option"]')];
        expect(options).toHaveLength(1);
        expect(options[0].textContent).toContain('Akah');
        click(options[0]);
        expect(onChange).toHaveBeenCalledWith(['fm_aneth', 'fm_akah']);

        setInputValue(searchInput, 'aneth');
        const anethOption = document.body.querySelector('[role="option"]') as HTMLElement;
        expect(anethOption.textContent).toContain('(selected)');
        click(anethOption);
        expect(onChange).toHaveBeenCalledWith([]);
    });

    it('removes a single chip and renders chip separators', () => {
        const onChange = vi.fn();
        const { container } = render(
            <MultiSelectCombobox
                label="Formation Present"
                placeholder="Select formations..."
                options={formations}
                selected={['fm_akah', 'fm_aneth']}
                onChange={onChange}
                chipSeparator="AND"
                selectedSummary={(n) => `${n} formations selected`}
            />,
        );

        expect(container.textContent).toContain('AND');
        expect(container.textContent).toContain('2 formations selected');
        const removeAkah = container.querySelector('button[aria-label="Remove Akah"]') as HTMLButtonElement;
        click(removeAkah);
        expect(onChange).toHaveBeenCalledWith(['fm_aneth']);
    });
});
