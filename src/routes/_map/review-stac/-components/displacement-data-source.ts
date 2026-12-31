/**
 * Displacement data source switch. hazards-review pulls features from public GeoServer WFS; /review-stac
 * pulls them from the review geoparquet (duckdb-wasm, same-origin behind IAP) — same DisplacementFeature
 * shape, so every chart/filter/legend hook works unchanged. Default is WFS (no provider needed).
 */
import { createContext, useContext } from 'react';
import type { Polygon } from 'geojson';
import { withConnection, escapeSql } from '@/lib/duckdb/client';
import { normalizeRow } from '@/lib/normalize-row';
import type { DisplacementFeature, DisplacementProps } from '@/routes/_map/hazards-review/-components/popups/use-displacement-queries';
import type { SldBin, SldComparison } from '@/routes/_map/hazards-review/-components/popups/displacement-sld-legend';
import { isDisplacementType } from '@/routes/_map/hazards-review/-components/popups/displacement-layers';

// parquet source also carries the per-GeoServer-style-name GL style URL, so displacement bins (chart
// breaks + colors) come from the review GL style — never GeoServer SLD.
export type DisplacementDataSource =
    | { kind: 'wfs' }
    | { kind: 'parquet'; parquetUrl: string; glStyleUrlByStyle?: Record<string, string> };

/** Parse the value breaks + colors out of a review GL style fragment into SldBin[] (the chart's bins).
 *  Each fill layer filters `value_inch` by a half-open range; the zero deadband spans across 0. */
export function parseGlStyleBins(style: {
    layers?: Array<{ type?: string; paint?: Record<string, unknown>; filter?: unknown; metadata?: Record<string, unknown> }>;
}): SldBin[] {
    const bins: SldBin[] = [];
    const seen = new Set<string>();
    // GL twin of parseRuleFilter: the negated deadband subclause is captured as `exclude`, not
    // dropped. binMatches needs both lists — an empty `include` matches nothing, so a bin whose
    // comparisons we fail to parse is skipped rather than becoming a silent catch-all.
    const bounds = (filter: unknown): { include: SldComparison[]; exclude: SldComparison[]; min: number; max: number } | null => {
        const include: SldComparison[] = [];
        const exclude: SldComparison[] = [];
        const walk = (e: unknown, into: SldComparison[]) => {
            if (!Array.isArray(e)) return;
            const op = e[0];
            if (op === '!') { e.slice(1).forEach((sub) => walk(sub, exclude)); return; }
            if (op === 'all' || op === 'any') { e.slice(1).forEach((sub) => walk(sub, into)); return; }
            if (op === '>=' || op === '>' || op === '<=' || op === '<') {
                const g = e[1], v = e[2];
                // Accept `value_inches_min` (hazards_displacement_insar), `value_inches` (legacy contours),
                // and `value_inch` (older SLD-seeded styles).
                const isValueField = Array.isArray(g) && g[0] === 'get'
                    && (g[1] === 'value_inches_min' || g[1] === 'value_inches' || g[1] === 'value_inch');
                if (isValueField && typeof v === 'number') into.push({ op, value: v });
            }
        };
        walk(filter, include);
        if (include.length === 0) return null;
        let min = -Infinity, max = Infinity;
        for (const c of include) {
            if (c.op === '>=' || c.op === '>') min = Math.max(min, c.value);
            else max = Math.min(max, c.value);
        }
        return { include, exclude, min, max };
    };
    for (const l of style.layers ?? []) {
        if (l.type !== 'fill') continue;
        const color = l.paint?.['fill-color'];
        if (typeof color !== 'string') continue;
        const b = bounds(l.filter);
        if (!b) continue;
        const key = `${b.min}|${b.max}`;
        if (seen.has(key)) continue;
        seen.add(key);
        // Rule identity comes from the style's metadata. The deadband can't be inferred
        // from bounds: velocity's class_9 ([-0.075, 0.075]) also spans zero but is real data.
        const meta = l.metadata ?? {};
        const name = meta['ugs:rule'], title = meta['ugs:title'];
        if (typeof name !== 'string' || typeof title !== 'string') continue;
        bins.push({
            name,
            title,
            min: b.min,
            max: b.max,
            color,
            isZero: meta['ugs:zero'] === true,
            include: b.include,
            exclude: b.exclude,
        });
    }
    bins.sort((a, b) => a.min - b.min);
    return bins;
}

const DisplacementSourceContext = createContext<DisplacementDataSource>({ kind: 'wfs' });
export const DisplacementSourceProvider = DisplacementSourceContext.Provider;
export const useDisplacementSource = (): DisplacementDataSource => useContext(DisplacementSourceContext);

/** Stable cache-key fragment for a source. Drops the signature, which changes on every catalog refresh. */
export const sourceKey = (s: DisplacementDataSource): string => (s.kind === 'parquet' ? s.parquetUrl.split('?')[0] : 'wfs');

/**
 * Read the review displacement geoparquet and map rows to DisplacementFeature. Charts read properties;
 * combinedBbox needs geometry, so build a cheap bbox polygon from the parquet's bbox_* columns (no WKB
 * parse). Column names verified against the review parquet (type/year/location/data_qual/value_inches/…).
 */
export async function fetchDisplacementFromParquet(parquetUrl: string): Promise<DisplacementFeature[]> {
  // Only the columns the charts/filters need — NOT geom (large WKB; combinedBbox uses the bbox_* cols).
  // Introspect the parquet schema so both `hazards_displacement_insar` (`value_inches_min`/`max`,
  // `avg_temp_coh`, `independent_confirmation`) and legacy `hazards_displacement_contours` (`value_inches`) work.
  const rows = await withConnection(async (conn) => {
    const escaped = escapeSql(parquetUrl);
    const desc = await conn.query(`DESCRIBE SELECT * FROM read_parquet('${escaped}')`);
    const cols = new Set(desc.toArray().map((r) => String(normalizeRow(r.toJSON()).column_name ?? '')));
    const minExpr = cols.has('value_inches_min') ? 'value_inches_min' : 'value_inches';
    const maxExpr = cols.has('value_inches_max') ? 'value_inches_max' : minExpr;
    const confirmedExpr = cols.has('independent_confirmation') ? 'independent_confirmation' : 'NULL';
    // Cast the date columns to ISO strings — they're dates/timestamps in the parquet and DisplacementProps
    // types them as strings (popups render them verbatim). Without the cast duckdb hands back epoch ms.
    const res = await conn.query(
      `SELECT location, type, year,
              CAST(start_date AS VARCHAR) AS start_date, CAST(end_date AS VARCHAR) AS end_date,
              ${minExpr} AS value_inches_min, ${maxExpr} AS value_inches_max,
              ${confirmedExpr} AS independent_confirmation,
              data_qual,
              bbox_xmin, bbox_ymin, bbox_xmax, bbox_ymax
       FROM read_parquet('${escaped}')`,
    );
    return res.toArray().map((r) => normalizeRow(r.toJSON()));
  });
  return rows.flatMap((r): DisplacementFeature[] => {
    const type = r.type;
    if (!isDisplacementType(type)) return [];
    if (r.bbox_xmin == null || r.bbox_ymin == null || r.bbox_xmax == null || r.bbox_ymax == null) return [];
    const minx = Number(r.bbox_xmin), miny = Number(r.bbox_ymin), maxx = Number(r.bbox_xmax), maxy = Number(r.bbox_ymax);
    if (![minx, miny, maxx, maxy].every(Number.isFinite)) return [];
    const geometry: Polygon = {
      type: 'Polygon',
      coordinates: [[[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy], [minx, miny]]],
    };
    const properties: DisplacementProps = {
      location: r.location != null ? String(r.location) : '',
      type,
      year: r.year != null ? Number(r.year) : null,
      start_date: r.start_date != null ? String(r.start_date) : null,
      end_date: r.end_date != null ? String(r.end_date) : null,
      value_inches_min: r.value_inches_min != null ? Number(r.value_inches_min) : 0,
      value_inches_max: r.value_inches_max != null ? Number(r.value_inches_max) : 0,
      data_qual: r.data_qual != null ? String(r.data_qual) : null,
      independent_confirmation: typeof r.independent_confirmation === 'boolean' ? r.independent_confirmation : null,
    };
    return [{ type: 'Feature', geometry, properties }];
  });
}
