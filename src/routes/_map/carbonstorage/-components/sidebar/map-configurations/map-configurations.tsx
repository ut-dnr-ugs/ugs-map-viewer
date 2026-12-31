import React from 'react';
import { TerrainCard } from '@/components/sidebar/terrain-card';
import { CoordinateFormatCard } from '@/components/sidebar/coordinate-format-card';
import { UnitsCard } from '@/components/sidebar/units-card';
import { useMemo, useCallback, useId } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query-keys';
import { RadioTiles } from '@/components/ui/radio-tiles';
import { Label } from '@/components/ui/label';
import { MultiSelectCombobox } from '@/components/sidebar/filter/multi-select-combobox';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { fetchStacAssetHref } from '@/lib/map/stac/stac-layer';
import { wellWithTopsWMSTitle } from '../../../-data/layers/layers';
import {
    parseWellFilter,
    serializeWellFilter,
    type WellFilterState,
    type YesNoAll,
} from '../../../-data/well-filters';

const YES_NO_ALL_OPTIONS: { value: YesNoAll; label: string }[] = [
    { value: 'yes', label: 'Yes' },
    { value: 'no', label: 'No' },
    { value: 'all', label: 'All' },
];

interface FormationMapping {
    value: string; // Column name (e.g., 'fm_greenriver')
    label: string; // user-friendly alias (e.g., 'Green River')
}

const fetchFormationData = async (): Promise<FormationMapping[]> => {
    const parquetUrl = await fetchStacAssetHref('enmin_ccs_wells_formation', 'enmin_ccs_wells_formationdepths');
    if (!parquetUrl) {
        throw new Error('Related asset enmin_ccs_wells_formationdepths not found on STAC item enmin_ccs_wells_formation');
    }
    const { withConnection, escapeSql } = await import('@/lib/duckdb/client');
    return withConnection(async (conn) => {
        const query = `
            SELECT DISTINCT formation_alias AS label, formation_name AS value
            FROM read_parquet('${escapeSql(parquetUrl)}')
            WHERE formation_alias IS NOT NULL AND formation_name IS NOT NULL
            ORDER BY formation_alias ASC
        `;
        const result = await conn.query(query);
        return result.toArray().map((r) => {
            const { label, value } = r.toJSON();
            return { label: String(label), value: String(value) };
        });
    });
};

const useWellFilterManager = () => {
    const navigate = useNavigate({ from: '/carbonstorage/' });
    const search = useSearch({ from: '/_map/carbonstorage/' });

    const rawFilter = search.filters?.[wellWithTopsWMSTitle];
    const simpleState = useMemo(() => parseWellFilter(rawFilter), [rawFilter]);

    const updateFilters = useCallback((newState: Partial<WellFilterState>) => {
        navigate({
            search: (prev) => {
                const currentFilters = prev.filters || {};
                const serialized = serializeWellFilter({
                    ...parseWellFilter(currentFilters[wellWithTopsWMSTitle]),
                    ...newState,
                });

                let newFilters: Record<string, string> | undefined;
                if (serialized) {
                    newFilters = { ...currentFilters, [wellWithTopsWMSTitle]: serialized };
                } else {
                    const { [wellWithTopsWMSTitle]: _, ...rest } = currentFilters;
                    newFilters = Object.keys(rest).length > 0 ? rest : undefined;
                }

                return { ...prev, filters: newFilters };
            },
            replace: true,
        });
    }, [navigate]);

    return { simpleState, updateFilters };
};

const MapConfigurations = () => {
    const { simpleState, updateFilters } = useWellFilterManager();
    const { core, las, formations, formation_operator } = simpleState;

    const {
        data: formationMappings = [],
        isLoading: isFormationLoading,
        error: formationError
    } = useQuery({
        queryKey: queryKeys.carbonStorage.formations(),
        queryFn: fetchFormationData,
        staleTime: 1000 * 60 * 60,
    });

    const handleHasCoreChange = useCallback((value: YesNoAll) => {
        updateFilters({ core: value });
    }, [updateFilters]);

    const handleHasLasChange = useCallback((value: YesNoAll) => {
        updateFilters({ las: value });
    }, [updateFilters]);

    const handleFormationChange = useCallback((newFormations: string[]) => {
        updateFilters({ formations: newFormations });
    }, [updateFilters]);

    const handleFormationOperatorChange = useCallback((useAnd: boolean) => {
        updateFilters({ formation_operator: useAnd ? 'and' : undefined });
    }, [updateFilters]);

    return (
        <div className='space-y-4 p-4 max-h-full overflow-y-auto'>
            <div className="mb-4">
                <h2 className="text-lg font-medium">Map Configurations</h2>
            </div>

            <CoordinateFormatCard />

            <UnitsCard />

            {/* Card for Wells Database Filter */}
            <Card>
                <CardHeader className="py-3 px-4">
                    <CardTitle className="text-base">Filter Wells Database</CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-4">
                    <YesNoAllFilter
                        label="Cores/Cuttings Available?"
                        value={core}
                        onChange={handleHasCoreChange}
                    />

                    <YesNoAllFilter
                        label="LAS Data Available?"
                        value={las}
                        onChange={handleHasLasChange}
                    />

                    <WellFormationFilter
                        value={formations}
                        onChange={handleFormationChange}
                        mappings={formationMappings}
                        isLoading={isFormationLoading}
                        error={formationError}
                        useAndOperator={formation_operator === 'and'}
                        onOperatorChange={handleFormationOperatorChange}
                    />
                </CardContent>
            </Card>
            <TerrainCard />
        </div>
    );
}

const YesNoAllFilter = React.memo(({
    label,
    value,
    onChange,
}: {
    label: string;
    value: YesNoAll;
    onChange: (value: YesNoAll) => void;
}) => (
    <div>
        <Label className="text-sm font-medium text-muted-foreground mb-2 block">{label}</Label>
        <RadioTiles
            label={label}
            value={value}
            onValueChange={onChange}
            options={YES_NO_ALL_OPTIONS}
            className="grid-cols-3"
            itemClassName="p-2 text-xs cursor-pointer select-none"
        />
    </div>
));

interface WellFormationFilterProps {
    disabled?: boolean;
    value: string[];
    onChange: (value: string[]) => void;
    mappings: FormationMapping[];
    isLoading: boolean;
    error: Error | null;
    useAndOperator: boolean;
    onOperatorChange: (useAnd: boolean) => void;
}

const WellFormationFilter = React.memo(({
    disabled = false,
    value,
    onChange,
    mappings,
    isLoading,
    error,
    useAndOperator,
    onOperatorChange
}: WellFormationFilterProps) => {
    const operatorId = useId();

    // Only meaningful once two formations are picked: one selection combines with nothing.
    const operatorToggle = value.length > 1 ? (
        <div className="mb-3 flex items-center space-x-3">
            <div className="flex items-center space-x-2">
                <span className={cn(
                    "text-xs font-medium transition-colors",
                    !useAndOperator ? "text-primary" : "text-muted-foreground"
                )}>
                    OR
                </span>
                <Switch
                    id={operatorId}
                    checked={useAndOperator}
                    onCheckedChange={onOperatorChange}
                    disabled={disabled}
                />
                <span className={cn(
                    "text-xs font-medium transition-colors",
                    useAndOperator ? "text-primary" : "text-muted-foreground"
                )}>
                    AND
                </span>
            </div>
            <Label
                htmlFor={operatorId}
                className={cn(
                    "text-xs text-muted-foreground",
                    disabled ? "cursor-not-allowed" : "cursor-pointer",
                )}
            >
                {useAndOperator
                    ? "Wells must have all selected formations"
                    : "Wells can have any selected formation"
                }
            </Label>
        </div>
    ) : null;

    return (
        <MultiSelectCombobox
            label="Formation Present"
            placeholder="Select formations..."
            options={mappings}
            selected={value}
            onChange={onChange}
            isLoading={isLoading}
            error={error}
            disabled={disabled}
            controls={operatorToggle}
            chipSeparator={useAndOperator ? 'AND' : 'OR'}
            clearAllLabel="Clear All Selections"
            selectedSummary={(count) => `${count} formation${count === 1 ? '' : 's'} selected`}
        />
    );
});

YesNoAllFilter.displayName = 'YesNoAllFilter';
WellFormationFilter.displayName = 'WellFormationFilter';

export default React.memo(MapConfigurations);