import { useLayerUrl } from '@/context/layer-url-provider';
import { getGroupChildren, isGroupLayer } from '@/lib/map/layer-utils';
import { GroupLayerProps, LayerProps } from '@/lib/types/mapping-types';

const getPrimaryChildLayerTitles = (layer: LayerProps): string[] => {
    if (isGroupLayer(layer)) {
        return (layer.layers || []).flatMap(child => getPrimaryChildLayerTitles(child));
    }
    return layer.title ? [layer.title] : [];
};

const getAllChildLayerTitles = (layer: LayerProps): string[] => {
    if (isGroupLayer(layer)) {
        return getGroupChildren(layer).flatMap(child => getAllChildLayerTitles(child));
    }
    return layer.title ? [layer.title] : [];
};

/**
 * Pure group checkbox state and Select All / Deselect All target computation.
 * Companion overlays are opt-in: Select All targets primary children only, while
 * Deselect All clears both primary and companion children.
 */
export const computeGroupSelectionState = (
    layerConfig: GroupLayerProps,
    selectedLayerTitles: ReadonlySet<string>,
) => {
    const primaryChildTitles = getPrimaryChildLayerTitles(layerConfig);
    const allChildTitles = getAllChildLayerTitles(layerConfig);
    const selectedPrimaryCount = primaryChildTitles.filter(t => selectedLayerTitles.has(t)).length;
    const selectedAllCount = allChildTitles.filter(t => selectedLayerTitles.has(t)).length;

    let groupCheckboxState: 'all' | 'some' | 'none' = 'none';
    if (selectedPrimaryCount === primaryChildTitles.length && primaryChildTitles.length > 0) {
        groupCheckboxState = 'all';
    } else if (selectedAllCount > 0) {
        groupCheckboxState = 'some';
    }

    const shouldSelectAll = groupCheckboxState !== 'all';
    return {
        groupCheckboxState,
        isGroupVisible: selectedAllCount > 0,
        nextToggleAction: {
            titles: shouldSelectAll ? primaryChildTitles : allChildTitles,
            select: shouldSelectAll,
        },
    };
};

export const useLayerItemState = (layerConfig: LayerProps) => {
    const { selectedLayerTitles, updateLayerSelection } = useLayerUrl();

    const title = layerConfig.title || '';

    // SINGLE LAYER LOGIC
    if (!isGroupLayer(layerConfig)) {
        const isSelected = selectedLayerTitles.has(title);

        const handleToggleSelection = (select: boolean) => {
            if (title) {
                updateLayerSelection(title, select);
            }
        };

        return {
            isSelected,
            handleToggleSelection,
            isGroupVisible: true,
            groupCheckboxState: null,
            handleSelectAllToggle: () => { },
        };
    }

    // GROUP LAYER LOGIC
    const { groupCheckboxState, isGroupVisible, nextToggleAction } = computeGroupSelectionState(
        layerConfig,
        selectedLayerTitles,
    );

    const handleSelectAllToggle = () => {
        updateLayerSelection(nextToggleAction.titles, nextToggleAction.select);
    };

    return {
        isSelected: false,
        handleToggleSelection: () => { },
        isGroupVisible,
        groupCheckboxState,
        handleSelectAllToggle,
    };
};
