// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { GroundwaterInfoDiv } from '../groundwater-info-div';
import type { ExtendedFeature, LayerContentProps } from '@/components/maps/popups/types';

// React test environment flag
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let unmounts: (() => void)[] = [];

function renderComponent(ui: React.ReactNode) {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    act(() => root.render(ui));
    const unmount = () => {
        act(() => root.unmount());
        container.remove();
    };
    unmounts.push(unmount);
    return { container, unmount };
}

afterEach(() => {
    unmounts.forEach((u) => u());
    unmounts = [];
    document.body.innerHTML = '';
});

describe('GroundwaterInfoDiv', () => {
    const mockWellFeature: ExtendedFeature = {
        type: 'Feature',
        id: 'gw_monitoring_locations.101',
        geometry: { type: 'Point', coordinates: [-113.5, 39.2] },
        properties: {
            locationid: 'UT-WELL-001',
            locationname: 'Snake Valley Test Well 1',
            locationtype: 'Well',
            welltype: 'Piezometer',
            latitude: 39.20000,
            longitude: -113.50000,
            county: 'Millard',
            state: 'UT',
            quad_name: 'Gandy NE',
            verticalmeasure: 4850.5,
            verticalunit: 'ft',
            welldepth: 320,
            aquifername: 'Basin Fill',
            nationalaquifer: 'Basin and Range basin-fill aquifers',
            wlnetworkname: 'Snake Valley Network',
            wrnum: '18-2045',
            win: 43210,
            usgs_id: '391200113300001',
            locationdesc: 'Located 2 miles north of ranch road.',
            linklithologiclog: 'lithologic_logs/well1-lith.pdf',
            linkgeophysicallog: 'geophysical_logs/well1-geo.pdf',
            altlocationid: 'ALT-101',
        },
        namespace: 'gw_monitoring_locations',
    };

    const mockSpringFeature: ExtendedFeature = {
        type: 'Feature',
        id: 'gw_monitoring_locations.202',
        geometry: { type: 'Point', coordinates: [-113.8, 39.5] },
        properties: {
            locationid: 'UT-SPRING-002',
            locationname: 'Warm Springs',
            locationtype: 'Spring',
            latitude: 39.50000,
            longitude: -113.80000,
            county: 'Juab',
            state: 'UT',
            altlocationid: 'ALT-202',
        },
        namespace: 'gw_monitoring_locations',
    };

    const mockSiteAreaFeature: ExtendedFeature = {
        type: 'Feature',
        id: 'gw_sites.5',
        geometry: { type: 'Polygon', coordinates: [] },
        properties: {
            siteid: 'SITE-005',
            name: 'Snake Valley Study Area',
            totalwellnumber: 42,
            sitedesc: 'Regional groundwater monitoring project in west-central Utah.',
            pod: 'UGS Groundwater Section',
            addinfo: 'Joint study with USGS and UGRC.',
        },
        namespace: 'gw_sites',
    };

    const mockWellLayer: LayerContentProps = {
        groupLayerTitle: 'Groundwater',
        layerTitle: 'Well & Spring Locations',
        sourceCRS: 'EPSG:4326',
        features: [mockWellFeature],
        visible: true,
    };

    const mockSiteAreaLayer: LayerContentProps = {
        groupLayerTitle: 'Groundwater',
        layerTitle: 'Site Areas',
        sourceCRS: 'EPSG:4326',
        features: [mockSiteAreaFeature],
        visible: true,
    };

    it('renders site details for a well with image and attributes inside one tile', () => {
        const zoomFn = vi.fn();
        const { container } = renderComponent(
            <GroundwaterInfoDiv
                feature={mockWellFeature}
                layer={mockWellLayer}
                zoomToFeature={zoomFn}
            />
        );

        expect(container.textContent).toContain('Location: Snake Valley Test Well 1');
        expect(container.textContent).toContain('ID: UT-WELL-001');
        expect(container.textContent).toContain('Site Details');
        expect(container.textContent).toContain('Piezometer');
        expect(container.textContent).toContain('Millard, UT');
        expect(container.textContent).toContain('Gandy NE');
        expect(container.textContent).toContain('4850.5 ft');
        expect(container.textContent).toContain('320 ft');
        expect(container.textContent).toContain('Basin Fill');
        expect(container.textContent).toContain('Snake Valley Network');
        expect(container.textContent).toContain('18-2045');
        expect(container.textContent).toContain('43210');
        expect(container.textContent).toContain('391200113300001');
        expect(container.textContent).toContain('Located 2 miles north of ranch road.');

        // External log links
        expect(container.textContent).toContain('Lithologic Log');
        expect(container.textContent).toContain('Geophysical Log');

        // Zoom button interaction
        const zoomButton = container.querySelector('button');
        act(() => {
            zoomButton?.click();
        });
        expect(zoomFn).toHaveBeenCalledWith('EPSG:4326', undefined);
    });

    it('renders spring badge and spring discharge chart mockup for a spring', () => {
        const { container } = renderComponent(
            <GroundwaterInfoDiv
                feature={mockSpringFeature}
                layer={mockWellLayer}
                zoomToFeature={vi.fn()}
            />
        );

        expect(container.textContent).toContain('Location: Warm Springs');
        expect(container.textContent).toContain('Spring');
        expect(container.textContent).toContain('Discharge / Flow Rate (gpm)');
        expect(container.textContent).toContain('Spring Discharge');
    });

    it('renders site area details for a polygon feature', () => {
        const { container } = renderComponent(
            <GroundwaterInfoDiv
                feature={mockSiteAreaFeature}
                layer={mockSiteAreaLayer}
                zoomToFeature={vi.fn()}
            />
        );

        expect(container.textContent).toContain('Snake Valley Study Area');
        expect(container.textContent).toContain('Site Area');
        expect(container.textContent).toContain('Site Details');
        expect(container.textContent).toContain('Total Wells');
        expect(container.textContent).toContain('42');
        expect(container.textContent).toContain('Point of Contact');
        expect(container.textContent).toContain('UGS Groundwater Section');
        expect(container.textContent).toContain('Additional Info');
        expect(container.textContent).toContain('Joint study with USGS and UGRC.');
    });

    it('renders the fake hydrograph chart mockup and groundwater data download section', () => {
        const { container } = renderComponent(
            <GroundwaterInfoDiv
                feature={mockWellFeature}
                layer={mockWellLayer}
                zoomToFeature={vi.fn()}
            />
        );

        // Hydrograph chart
        expect(container.textContent).toContain('Water Level Elevation (ft)');
        expect(container.textContent).toContain('Continuous Transducer');
        expect(container.textContent).toContain('Manual Measurement');
        expect(container.querySelector('svg')).not.toBeNull();

        // Download section patterned after the old app
        const downloadSec = container.querySelector('#csv-download');
        expect(downloadSec).not.toBeNull();
        expect(downloadSec?.querySelector('#btnDownload')?.textContent).toContain('Download Transducer Data');
        expect(downloadSec?.querySelector('#btnDownloadMan')?.textContent).toContain('Download Manual Data');
        expect(downloadSec?.querySelector('#fromDate')).not.toBeNull();
        expect(downloadSec?.querySelector('#toDate')).not.toBeNull();
        expect(downloadSec?.querySelector('#flowDownload')?.textContent).toContain('Daily Average');
    });
});
