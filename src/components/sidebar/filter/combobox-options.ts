/** A value the filter stores paired with the text a user reads. */
export interface ComboboxOption {
    value: string;
    label: string;
}

export interface NormalizedComboboxOption extends ComboboxOption {
    aliases: string[];
}

export const toOption = (option: string | ComboboxOption): ComboboxOption => {
    if (typeof option === 'string') return { value: option, label: option };
    return { value: option.value, label: option.label.trim() || option.value };
};

// cmdk keys items by this string: two options sharing a label would collide, and an empty
// one drops the whole list out of keyboard navigation.
export const searchValue = (label: string, value: string, aliases: readonly string[] = []) => {
    const parts = [label, ...aliases, value].map(s => s.trim().toLowerCase()).filter(Boolean);
    return [...new Set(parts)].join(' ') || '__empty__';
};

// Two labels can map to one value (the formation aliases do), which would duplicate React keys;
// fold secondary labels into `aliases` so they stay searchable.
export const normalizeOptions = (options: readonly (string | ComboboxOption)[]) => {
    const byValue = new Map<string, NormalizedComboboxOption>();
    const hasExplicitLabel = new Set<string>();
    for (const option of options) {
        const item = toOption(option);
        if (!item.value.trim()) continue;
        const explicit = typeof option === 'string' || option.label.trim().length > 0;
        const existing = byValue.get(item.value);
        if (!existing) {
            byValue.set(item.value, { ...item, aliases: [] });
            if (explicit) hasExplicitLabel.add(item.value);
        } else if (!hasExplicitLabel.has(item.value) && explicit) {
            existing.label = item.label;
            hasExplicitLabel.add(item.value);
        } else if (explicit && item.label !== existing.label && !existing.aliases.includes(item.label)) {
            existing.aliases.push(item.label);
        }
    }
    return { items: [...byValue.values()], byValue };
};
