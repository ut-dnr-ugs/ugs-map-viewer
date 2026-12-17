import { useState, useCallback, useMemo, useId, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { badgeVariants } from '@/components/ui/badge';
import {
    Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A value the filter stores paired with the text a user reads. */
export interface ComboboxOption {
    value: string;
    label: string;
}

interface MultiSelectComboboxProps {
    label: string;
    placeholder: string;
    /** Plain strings when the stored value IS the label; pairs when they differ. */
    options: readonly (string | ComboboxOption)[];
    /** Optional per-option row counts, shown right-aligned in each item. */
    counts?: Record<string, number>;
    isLoading?: boolean;
    /** Disables the trigger and replaces the empty text. */
    error?: Error | null;
    disabled?: boolean;
    selected: string[];
    onChange: (values: string[]) => void;
    /** Rendered between the label and the chips — e.g. an AND/OR toggle. */
    controls?: ReactNode;
    /** Drawn between chips to show how the selections combine. */
    chipSeparator?: string;
    /** Adds an item that clears the selection, using this text. */
    clearAllLabel?: string;
    /** Trigger text once something is selected. Defaults to "n selected". */
    selectedSummary?: (count: number) => string;
}

const toOption = (option: string | ComboboxOption): ComboboxOption => {
    if (typeof option === 'string') return { value: option, label: option };
    return { value: option.value, label: option.label.trim() || option.value };
};

// cmdk keys items by this string: two options sharing a label would collide, and an empty
// one drops the whole list out of keyboard navigation.
const searchValue = (label: string, value: string, aliases: readonly string[] = []) => {
    const parts = [label, ...aliases, value].map(s => s.trim()).filter(Boolean);
    return [...new Set(parts)].join(' ').toLowerCase();
};

const MultiSelectCombobox = ({
    label,
    placeholder,
    options,
    counts,
    isLoading = false,
    error = null,
    disabled = false,
    selected,
    onChange,
    controls,
    chipSeparator,
    clearAllLabel,
    selectedSummary,
}: MultiSelectComboboxProps) => {
    const [open, setOpen] = useState(false);
    // `combobox` takes no name from its contents; referencing the label AND the trigger keeps
    // the field name and the current selection in the announced name.
    const labelId = useId();
    const triggerId = useId();

    // Two labels can map to one value (the formation aliases do), which would duplicate React keys;
    // fold secondary labels into `aliases` so they stay searchable.
    const { items, byValue } = useMemo(() => {
        const map = new Map<string, ComboboxOption & { aliases: string[] }>();
        for (const option of options) {
            const item = toOption(option);
            const existing = map.get(item.value);
            if (!existing) {
                map.set(item.value, { ...item, aliases: [] });
            } else if (item.label !== existing.label && !existing.aliases.includes(item.label)) {
                existing.aliases.push(item.label);
            }
        }
        return { items: [...map.values()], byValue: map };
    }, [options]);

    const handleSelect = useCallback((value: string) => {
        if (selected.includes(value)) onChange(selected.filter(v => v !== value));
        else onChange([...selected, value]);
    }, [selected, onChange]);

    const triggerText = error
        ? 'Error loading data'
        : isLoading
            ? 'Loading...'
            : selected.length === 0
                ? placeholder
                : (selectedSummary?.(selected.length) ?? `${selected.length} selected`);

    return (
        <div>
            <Label id={labelId} className="text-sm font-medium text-muted-foreground mb-2 block">{label}</Label>

            {controls}

            {selected.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-1">
                    {selected.map((value, index) => {
                        const chipLabel = byValue.get(value)?.label ?? value;
                        return (
                            <div key={value} className="flex items-center">
                                {index > 0 && chipSeparator && (
                                    <span className="mr-1 text-xs text-muted-foreground">{chipSeparator}</span>
                                )}
                                {/* A real button: a chip is the only way to drop one selection. */}
                                <button
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => handleSelect(value)}
                                    aria-label={`Remove ${chipLabel}`}
                                    className={cn(
                                        badgeVariants({ variant: 'default' }),
                                        'cursor-pointer text-xs disabled:pointer-events-none disabled:opacity-50',
                                    )}
                                >
                                    {chipLabel}
                                    <X className="ml-1 h-3 w-3 flex-shrink-0" aria-hidden="true" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <Button
                        variant="outline"
                        id={triggerId}
                        role="combobox"
                        aria-labelledby={`${labelId} ${triggerId}`}
                        aria-expanded={open}
                        className="w-full justify-between text-xs h-9"
                        disabled={disabled || isLoading || !!error}
                    >
                        {triggerText}
                        <ChevronsUpDown className="ml-2 h-3 w-3 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>
                {/* Radix gives the content role="dialog", which needs its own name. */}
                <PopoverContent aria-label={`${label} options`} className="w-[--radix-popover-trigger-width] p-0">
                    <Command>
                        <CommandInput placeholder={`Search ${label.toLowerCase()}...`} className="h-8 text-xs" />
                        <CommandList>
                            <CommandEmpty>No results.</CommandEmpty>
                            <CommandGroup>
                                {clearAllLabel && selected.length > 0 && (
                                    <CommandItem
                                        key="clear-all"
                                        value={clearAllLabel.toLowerCase()}
                                        onSelect={() => onChange([])}
                                        className="text-xs"
                                    >
                                        {/* An action, not an option — the check only reserves its column. */}
                                        <Check className="mr-2 h-3 w-3 opacity-0" aria-hidden="true" />
                                        {clearAllLabel}
                                    </CommandItem>
                                )}
                                {items.map(({ value, label: optionLabel, aliases }) => {
                                    const isSelected = selected.includes(value);
                                    return (
                                        <CommandItem
                                            key={value}
                                            value={searchValue(optionLabel, value, aliases)}
                                            onSelect={() => handleSelect(value)}
                                            className={cn('text-xs', counts?.[value] === 0 && 'text-muted-foreground')}
                                        >
                                            <Check
                                                className={cn('mr-2 h-3 w-3', isSelected ? 'opacity-100' : 'opacity-0')}
                                                aria-hidden="true"
                                            />
                                            {optionLabel}
                                            {isSelected && <span className="sr-only"> (selected)</span>}
                                            {counts?.[value] != null && (
                                                <span className="ml-auto pl-2 text-muted-foreground">{counts[value].toLocaleString()}</span>
                                            )}
                                        </CommandItem>
                                    );
                                })}
                            </CommandGroup>
                        </CommandList>
                    </Command>
                </PopoverContent>
            </Popover>
        </div>
    );
};

export { MultiSelectCombobox };
