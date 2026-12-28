import { describe, it, expect } from 'vitest'
import { entryIcon, legendHasIcons, legendLookups } from '@/lib/legend/legend-lookups'

describe('legendLookups', () => {
    it('colours a flat entry by its value and shows its label', () => {
        const { colorFor, labelFor } = legendLookups([{ label: 'Coal', value: 'coal', color: '#000000' }])
        expect(colorFor('coal')).toBe('#000000')
        expect(labelFor('coal')).toBe('Coal')
    })

    it('falls back to the label as the value when none is given', () => {
        const { colorFor, labelFor } = legendLookups([{ label: 'QT', color: '#fef989' }])
        expect(colorFor('QT')).toBe('#fef989')
        expect(labelFor('QT')).toBe('QT')
    })

    it('uses grouped items\' own shades and labels', () => {
        const { colorFor, labelFor } = legendLookups([{
            label: 'Core', color: '#111111',
            values: [{ value: 'CORESAMPLES', color: '#222222', label: 'Core Samples' }],
        }])
        expect(colorFor('CORESAMPLES')).toBe('#222222')
        expect(labelFor('CORESAMPLES')).toBe('Core Samples')
    })

    it('greys out values the legend does not list', () => {
        expect(legendLookups([]).colorFor('unknown')).toBe('#bdbdbd')
    })

    it('resolves sprite icons for flat and grouped entries', () => {
        const { iconFor } = legendLookups([
            { label: 'Gas', color: '#E31A1C', icon: 'ogm-gas-v' },
            {
                label: 'Wells',
                color: '#111111',
                icon: 'well-default',
                values: [
                    { value: 'A', color: '#222222' },
                    { value: 'B', color: '#333333', icon: 'well-b' },
                ],
            },
        ])
        expect(iconFor('Gas')).toBe('ogm-gas-v')
        expect(iconFor('A')).toBe('well-default')
        expect(iconFor('B')).toBe('well-b')
        expect(iconFor('missing')).toBeUndefined()
    })
})

describe('entryIcon / legendHasIcons', () => {
    const group = (icons: (string | undefined)[]) => ({
        label: 'G', color: '#000000', values: icons.map((icon, i) => ({ value: `v${i}`, color: '#000000', icon })),
    })
    it('uses the entry icon first', () => {
        expect(entryIcon({ ...group(['a']), icon: 'own' })).toBe('own')
    })
    it('uses the icon every grouped item shares, none when they differ', () => {
        expect(entryIcon(group(['a', 'a']))).toBe('a')
        expect(entryIcon(group(['a', 'b']))).toBeUndefined()
        expect(entryIcon(group(['a', undefined]))).toBeUndefined()
    })
    it('sees icons on grouped items', () => {
        expect(legendHasIcons([group([undefined, 'a'])])).toBe(true)
        expect(legendHasIcons([group([undefined])])).toBe(false)
    })
})
