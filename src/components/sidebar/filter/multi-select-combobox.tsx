import { useState, useCallback, useEffect, useMemo, useId, useRef, type ReactNode } from 'react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { badgeVariants } from '@/components/ui/badge';
import {
    Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizeOptions, searchValue, type ComboboxOption } from './combobox-options';

export type { ComboboxOption };

interface MultiSelectComboboxProps {
    label: string;
    placeholder: string;
    /** Plain strings when the stored value IS the label; pairs when they differ. */
    options: readonly (string | ComboboxOption)[];
    /** Optional per-option row counts, shown right-aligned in each item. */
    counts?: Record<string, number>;
    isLoading?: boolean;
    /** Disables the trigger and shows an error label. */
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
    const inputRef = useRef<HTMLInputElement>(null);
    // `combobox` takes no name from its contents; referencing the label AND the trigger keeps
    // the field name and the current selection in the announced name.
    const labelId = useId();
    const triggerId = useId();

    const { items, byValue } = useMemo(() => normalizeOptions(options), [options]);

    const handleSelect = useCallback((value: string) => {
        if (selected.includes(value)) onChange(selected.filter(v => v !== value));
        else onChange([...selected, value]);
    }, [selected, onChange]);

    const isDisabled = disabled || isLoading || !!error;
    const isOpen = open && !isDisabled;
    const trimmedClearAllLabel = clearAllLabel?.trim();

    useEffect(() => {
        if (isDisabled) setOpen(false);
    }, [isDisabled]);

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

            <Popover open={isOpen} onOpenChange={(next) => setOpen(isDisabled ? false : next)}>
                <PopoverTrigger asChild>
                    <Button
                        variant="outline"
                        id={triggerId}
                        role="combobox"
                        aria-labelledby={`${labelId} ${triggerId}`}
                        aria-expanded={isOpen}
                        className="w-full justify-between text-xs h-9"
                        disabled={isDisabled}
                    >
                        {triggerText}
                        <ChevronsUpDown className="ml-2 h-3 w-3 shrink-0 opacity-50" />
                    </Button>
                </PopoverTrigger>
                {/* Radix gives the content role="dialog", which needs its own name. */}
                <PopoverContent aria-label={`${label} options`} className="w-[--radix-popover-trigger-width] p-0">
                    <Command>
                        <CommandInput
                            ref={inputRef}
                            placeholder={`Search ${label.toLowerCase()}...`}
                            className="h-8 text-xs"
                        />
                        {trimmedClearAllLabel && selected.length > 0 && (
                            <div className="border-b p-1">
                                <button
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => {
                                        onChange([]);
                                        inputRef.current?.focus();
                                    }}
                                    className="flex w-full cursor-pointer items-center rounded-sm px-2 py-1.5 text-left text-xs hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:outline-none"
                                >
                                    {/* An action, not an option — the check only reserves its column. */}
                                    <Check className="mr-2 h-3 w-3 opacity-0" aria-hidden="true" />
                                    {trimmedClearAllLabel}
                                </button>
                            </div>
                        )}
                        <CommandList>
                            <CommandEmpty>No results.</CommandEmpty>
                            <CommandGroup>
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
