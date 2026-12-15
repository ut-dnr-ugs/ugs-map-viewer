import type { LinkDefinition } from '@/lib/types/mapping-types';

export const NO_USGS_LINK_LABEL = 'No USGS link available';

const USGS_EARTHQUAKE_HOST = 'earthquake.usgs.gov';
const USGS_QFAULT_REPORTS_BASE_URL = `https://${USGS_EARTHQUAKE_HOST}/static/lfs/nshm/qfaults/Reports`;
const RETIRED_CFUSION_PATH_RE = /^\/cfusion\/qfault\/show_report_AB(?:_archive)?\.cfm$/i;
const STATIC_REPORT_PATH_RE = /^\/static\/lfs\/nshm\/qfaults\/Reports\/([^/]+)\.pdf$/i;
const FAULT_ID_RE = /^\d+$/;
const SECTION_ID_RE = /^[a-z0-9]*$/;

/** Fault/section IDs whose static report PDF does not exist on USGS (returns 403). */
const MISSING_USGS_REPORT_IDS = new Set(['2546']);

function getSearchParamCaseInsensitive(params: URLSearchParams, name: string): string {
    const target = name.toLowerCase();
    for (const [key, val] of params.entries()) {
        if (key.toLowerCase() === target) {
            return val;
        }
    }
    return '';
}

/**
 * Resolve a Quaternary Fault `usgs_link` value to a working HTTPS URL.
 *
 * Rewrites retired USGS ColdFusion report links (`show_report_AB.cfm` and
 * `show_report_AB_archive.cfm`) to the static PDF archive, upgrades `http:`
 * links on `earthquake.usgs.gov` to `https:`, and returns `null` for missing,
 * malformed, unsafe, or known-absent report IDs.
 */
export function resolveUsgsQfaultUrl(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
    }

    if (parsed.hostname.toLowerCase() === USGS_EARTHQUAKE_HOST) {
        if (RETIRED_CFUSION_PATH_RE.test(parsed.pathname)) {
            const faultId = getSearchParamCaseInsensitive(parsed.searchParams, 'fault_id').trim();
            const sectionId = getSearchParamCaseInsensitive(parsed.searchParams, 'section_id')
                .trim()
                .toLowerCase();
            if (!FAULT_ID_RE.test(faultId) || !SECTION_ID_RE.test(sectionId)) {
                return null;
            }
            const reportId = `${faultId}${sectionId}`;
            if (MISSING_USGS_REPORT_IDS.has(reportId)) {
                return null;
            }
            return `${USGS_QFAULT_REPORTS_BASE_URL}/${reportId}.pdf`;
        }

        const staticMatch = STATIC_REPORT_PATH_RE.exec(parsed.pathname);
        if (staticMatch && MISSING_USGS_REPORT_IDS.has(staticMatch[1].toLowerCase())) {
            return null;
        }

        if (parsed.protocol === 'http:') {
            parsed.protocol = 'https:';
        }
    }

    return parsed.toString();
}

export function formatUsgsQfaultValue(value: unknown): string {
    return resolveUsgsQfaultUrl(value) ?? NO_USGS_LINK_LABEL;
}

export function createUsgsQfaultLinkTransform(
    label = 'USGS Reference',
): (value: unknown) => LinkDefinition[] {
    return (value: unknown): LinkDefinition[] => {
        const href = resolveUsgsQfaultUrl(value);
        if (!href) {
            return [{ label: NO_USGS_LINK_LABEL, href: '' }];
        }
        return [{ label, href }];
    };
}
