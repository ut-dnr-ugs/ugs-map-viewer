import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss, { type AtRule, type ChildNode, type Node, type Rule } from 'postcss';
import { describe, it, expect } from 'vitest';

const INDEX_CSS_PATH = resolve(__dirname, '../../../../../index.css');
const PRINT_STYLES_PATH = resolve(__dirname, '../print-styles.css');

const VIEWPORT_HEIGHT_LOCK = /^100(%|[dsl]?vh)$/i;
const CLIPPING_OVERFLOW = /^(hidden|clip|auto|scroll)$/i;

function ruleAppliesTo(node: ChildNode, medium: 'print' | 'screen'): boolean {
    let current: Node | undefined = node.parent;
    while (current) {
        if (current.type === 'atrule' && (current as AtRule).name.toLowerCase() === 'media') {
            const params = (current as AtRule).params.toLowerCase();
            const isNegated = params.includes('not');
            const hasPrint = /\bprint\b/.test(params);
            const hasScreen = /\bscreen\b/.test(params);

            if (medium === 'print') {
                if (hasPrint && isNegated) return false;
                if (!hasPrint && hasScreen && !isNegated) return false;
            }
            if (medium === 'screen') {
                if (hasScreen && isNegated) return false;
                if (!hasScreen && hasPrint && !isNegated) return false;
            }
        }
        current = current.parent;
    }
    return true;
}

function effectiveDecls(css: string, targetSelector: string, medium: 'print' | 'screen'): Record<string, string> {
    const root = postcss.parse(css);
    const decls: Record<string, string> = {};
    const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/'/g, '"');

    root.walkRules((rule: Rule) => {
        if (!ruleAppliesTo(rule, medium)) return;

        const normalizedSelectors = rule.selectors.map(normalize);
        if (!normalizedSelectors.includes(normalize(targetSelector))) return;

        rule.walkDecls((decl) => {
            decls[decl.prop.toLowerCase()] = decl.value.trim();
        });
    });

    return decls;
}

describe('print pagination stylesheets', () => {
    const indexCss = readFileSync(INDEX_CSS_PATH, 'utf8');
    const printStylesCss = readFileSync(PRINT_STYLES_PATH, 'utf8');

    it.each(['html', 'body', 'body > #root'])(
        'does not viewport-lock or clip %s in print media (prevents 1-page Chrome print truncation)',
        (selector) => {
            const decls = effectiveDecls(indexCss, selector, 'print');

            if (decls.height) {
                expect(decls.height).not.toMatch(VIEWPORT_HEIGHT_LOCK);
            }
            if (decls.overflow) {
                expect(decls.overflow).not.toMatch(CLIPPING_OVERFLOW);
            }
            if (decls['overflow-y']) {
                expect(decls['overflow-y']).not.toMatch(CLIPPING_OVERFLOW);
            }
        }
    );

    it('keeps viewport locks active on screen so the interactive map shell does not scroll', () => {
        expect(effectiveDecls(indexCss, 'html', 'screen')).toMatchObject({
            height: '100dvh',
            overflow: 'hidden',
        });
        expect(effectiveDecls(indexCss, 'body', 'screen')).toMatchObject({
            height: '100dvh',
            overflow: 'hidden',
        });
        expect(effectiveDecls(indexCss, 'body > #root', 'screen')).toMatchObject({
            height: '100%',
            overflow: 'clip',
        });
    });

    it.each(['[data-layout="layout"]', '[data-layout="body"]'])(
        'relaxes %s in report print styles so native browser printing paginates all pages',
        (selector) => {
            const decls = effectiveDecls(printStylesCss, selector, 'print');

            expect(decls.display).toBe('block');
            expect(decls.height).toBe('auto');
            expect(decls.overflow).toBe('visible');
        }
    );

    it.each(['#cover', '#summary'])(
        'isolates %s with clean page break after so report sections do not fragment',
        (selector) => {
            const decls = effectiveDecls(printStylesCss, selector, 'print');

            expect(decls['break-after']).toBe('page');
        }
    );
});
