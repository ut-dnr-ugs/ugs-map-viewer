import { describe, it, expect } from 'vitest';
import type {
    LayerProps,
    GroupLayerProps,
    WMSLayerProps,
    PMTilesLayerProps,
    ExtendedSublayerProperties,
    FieldConfig,
} from '@/lib/types/mapping-types';
import { formatFieldValue } from '@/lib/field-formatting';
import {
    NO_USGS_LINK_LABEL,
    resolveUsgsQfaultUrl,
    formatUsgsQfaultValue,
    createUsgsQfaultLinkTransform,
} from '@/lib/usgs-qfault-link';
import hazardsLayers from '@/routes/_map/hazards/-data/layers/layers';
import hazardsPmtilesLayers from '@/routes/_map/hazards/-data/layers/layers-pmtiles';
import geophysicsLayers from '@/routes/_map/geophysics/-data/layers/layers';
import carbonStorageLayers from '@/routes/_map/carbonstorage/-data/layers/layers';
import hazardsReviewLayers from '@/routes/_map/hazards-review/-data/layers/layers';

function isGroupLayer(layer: LayerProps): layer is GroupLayerProps {
    return layer.type === 'group';
}

function hasSublayers(layer: LayerProps): layer is WMSLayerProps | PMTilesLayerProps {
    return layer.type === 'wms' || layer.type === 'pmtiles';
}

function findQfaultsSublayer(layers: LayerProps[]): ExtendedSublayerProperties | undefined {
    for (const layer of layers) {
        if (isGroupLayer(layer) && layer.layers) {
            const found = findQfaultsSublayer(layer.layers);
            if (found) return found;
        } else if (hasSublayers(layer) && layer.sublayers) {
            const match = layer.sublayers.find((sub) => sub.name?.includes('hazards_qfaults'));
            if (match) return match;
        }
    }
    return undefined;
}

describe('resolveUsgsQfaultUrl', () => {
    it('rewrites retired https cfusion report URL with fault_id and section_id to static PDF URL', () => {
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2351&section_id=a',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf');
    });

    it('rewrites http cfusion report URL and upgrades scheme to https', () => {
        expect(
            resolveUsgsQfaultUrl(
                'http://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=1004&section_id=b',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/1004b.pdf');
    });

    it('rewrites cfusion report URL with empty or missing section_id', () => {
        expect(
            resolveUsgsQfaultUrl(
                'http://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=1256&section_id=',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/1256.pdf');

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=1256',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/1256.pdf');
    });

    it('rewrites retired cfusion show_report_AB_archive.cfm URLs with and without section_id', () => {
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB_archive.cfm?fault_id=2472&section_id=',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2472.pdf');

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB_archive.cfm?fault_id=2521&section_id=a',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2521a.pdf');
    });

    it('handles mixed-case query parameter names, uppercase section_id, and reversed parameter order', () => {
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?section_id=A&fault_id=2351',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf');

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?Fault_ID=2351&Section_ID=A',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf');
    });

    it('returns null for fault 2546 with or without a section_id since no USGS report PDF exists', () => {
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2546&section_id=',
            ),
        ).toBeNull();

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2546&section_id=a',
            ),
        ).toBeNull();

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2546.pdf',
            ),
        ).toBeNull();

        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2546a.pdf',
            ),
        ).toBeNull();

        expect(
            resolveUsgsQfaultUrl(
                'http://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2546.pdf',
            ),
        ).toBeNull();

        expect(
            resolveUsgsQfaultUrl(
                'http://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2546a.pdf',
            ),
        ).toBeNull();
    });

    it('passes through already-migrated static PDF URLs and upgrades http to https on earthquake.usgs.gov', () => {
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2386a.pdf',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2386a.pdf');

        expect(
            resolveUsgsQfaultUrl(
                'http://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2386a.pdf',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2386a.pdf');
    });

    it('normalizes pass-through http(s) URLs to strip control characters and encode spaces', () => {
        expect(resolveUsgsQfaultUrl('https://doi.org/10.34191/RI-280')).toBe(
            'https://doi.org/10.34191/RI-280',
        );
        expect(resolveUsgsQfaultUrl('https://example.com/a b')).toBe(
            'https://example.com/a%20b',
        );
        expect(resolveUsgsQfaultUrl('https://example.com/a\nb\tc')).toBe(
            'https://example.com/abc',
        );
    });

    it('returns null for empty, non-URL, malformed cfusion, and unsafe protocol values', () => {
        expect(resolveUsgsQfaultUrl(null)).toBeNull();
        expect(resolveUsgsQfaultUrl(undefined)).toBeNull();
        expect(resolveUsgsQfaultUrl('')).toBeNull();
        expect(resolveUsgsQfaultUrl('   ')).toBeNull();
        expect(resolveUsgsQfaultUrl(NO_USGS_LINK_LABEL)).toBeNull();
        expect(resolveUsgsQfaultUrl('javascript:alert(1)')).toBeNull();
        expect(resolveUsgsQfaultUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
        expect(resolveUsgsQfaultUrl('ftp://earthquake.usgs.gov/report.pdf')).toBeNull();
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=abc&section_id=a',
            ),
        ).toBeNull();
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2351&section_id=../secret',
            ),
        ).toBeNull();
        expect(
            resolveUsgsQfaultUrl(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm',
            ),
        ).toBeNull();
    });
});

describe('formatUsgsQfaultValue', () => {
    it('returns the rewritten PDF URL when usgs_link is present', () => {
        expect(
            formatUsgsQfaultValue(
                'http://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2351&section_id=a',
            ),
        ).toBe('https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf');
    });

    it('returns fallback label when link is missing or unavailable', () => {
        expect(formatUsgsQfaultValue(null)).toBe(NO_USGS_LINK_LABEL);
        expect(formatUsgsQfaultValue(undefined)).toBe(NO_USGS_LINK_LABEL);
        expect(formatUsgsQfaultValue('')).toBe(NO_USGS_LINK_LABEL);
        expect(
            formatUsgsQfaultValue(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2546&section_id=',
            ),
        ).toBe(NO_USGS_LINK_LABEL);
    });
});

describe('createUsgsQfaultLinkTransform', () => {
    it('returns a link definition with default USGS Reference label and rewritten href', () => {
        const transform = createUsgsQfaultLinkTransform();
        expect(
            transform(
                'http://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2351&section_id=a',
            ),
        ).toEqual([
            {
                label: 'USGS Reference',
                href: 'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf',
            },
        ]);
    });

    it('supports custom labels and is idempotent after formatUsgsQfaultValue', () => {
        const transform = createUsgsQfaultLinkTransform('Detailed Report');
        const popupVal = formatUsgsQfaultValue(
            'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB_archive.cfm?fault_id=2472&section_id=',
        );
        expect(transform(popupVal)).toEqual([
            {
                label: 'Detailed Report',
                href: 'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2472.pdf',
            },
        ]);
    });

    it('returns an unlinked fallback label when missing or for fault 2546', () => {
        const transform = createUsgsQfaultLinkTransform();
        expect(transform(null)).toEqual([{ label: NO_USGS_LINK_LABEL, href: '' }]);
        expect(transform(NO_USGS_LINK_LABEL)).toEqual([{ label: NO_USGS_LINK_LABEL, href: '' }]);
        expect(
            transform(
                'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2546&section_id=',
            ),
        ).toEqual([{ label: NO_USGS_LINK_LABEL, href: '' }]);
    });
});

describe('map layer configs rewrite Quaternary fault usgs_link values', () => {
    const retiredUrl =
        'http://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2351&section_id=a';
    const expectedPdf =
        'https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Reports/2351a.pdf';
    const missingFaultUrl =
        'https://earthquake.usgs.gov/cfusion/qfault/show_report_AB.cfm?fault_id=2546&section_id=';

    const cases: Array<{
        name: string;
        layers: LayerProps[];
        expectedLabel: string;
        missingPopupValue: string;
    }> = [
        { name: 'hazards', layers: hazardsLayers, expectedLabel: 'USGS Reference', missingPopupValue: NO_USGS_LINK_LABEL },
        { name: 'hazards-pmtiles', layers: hazardsPmtilesLayers, expectedLabel: 'Detailed Report', missingPopupValue: NO_USGS_LINK_LABEL },
        { name: 'geophysics', layers: geophysicsLayers, expectedLabel: 'USGS Reference', missingPopupValue: NO_USGS_LINK_LABEL },
        { name: 'carbonstorage', layers: carbonStorageLayers, expectedLabel: 'USGS Reference', missingPopupValue: NO_USGS_LINK_LABEL },
        { name: 'hazards-review', layers: hazardsReviewLayers, expectedLabel: 'Detailed Report', missingPopupValue: '' },
    ];

    it.each(cases)('$name qfaults popupFields and linkFields rewrite retired cfusion URL and suppress 2546', ({ layers, expectedLabel, missingPopupValue }) => {
        const sublayer = findQfaultsSublayer(layers);
        expect(sublayer).toBeDefined();

        const popupEntry: FieldConfig | undefined = Object.values(sublayer?.popupFields ?? {}).find(
            (cfg): cfg is FieldConfig => cfg.field === 'usgs_link',
        );
        expect(popupEntry).toBeDefined();
        expect(popupEntry?.type).toBe('string');

        const formattedValid = formatFieldValue(popupEntry, retiredUrl, { usgs_link: retiredUrl });
        expect(formattedValid).toBe(expectedPdf);

        const formattedMissing = formatFieldValue(popupEntry, missingFaultUrl, { usgs_link: missingFaultUrl });
        expect(formattedMissing).toBe(missingPopupValue);

        const formattedNull = formatFieldValue(popupEntry, null, { usgs_link: null });
        expect(formattedNull).toBe(missingPopupValue);

        const linkTransform = sublayer?.linkFields?.['usgs_link']?.transform;
        expect(linkTransform).toBeDefined();

        expect(linkTransform?.(formattedValid)).toEqual([
            { label: expectedLabel, href: expectedPdf },
        ]);
        expect(linkTransform?.(retiredUrl)).toEqual([
            { label: expectedLabel, href: expectedPdf },
        ]);
        expect(linkTransform?.(missingFaultUrl)).toEqual([
            { label: NO_USGS_LINK_LABEL, href: '' },
        ]);
        expect(linkTransform?.(formattedMissing)).toEqual([
            { label: NO_USGS_LINK_LABEL, href: '' },
        ]);
    });
});
