import type { LayerSpecification } from 'maplibre-gl';

export const TERRITORY_SOURCE_ID = 'perimeter-territories';
export const ROUTE_SOURCE_ID = 'perimeter-active-route';
export const PLAYERS_SOURCE_ID = 'perimeter-nearby-players';
export const LOCATION_SOURCE_ID = 'perimeter-current-location';

export const territoryFillLayer: LayerSpecification = {
  id: 'territory-fill',
  type: 'fill',
  source: TERRITORY_SOURCE_ID,
  paint: {
    'fill-color': [
      'match',
      ['get', 'ownershipClass'],
      'own',
      '#10b981',
      'opponent',
      '#f97316',
      'under_attack',
      '#ef4444',
      'capturing',
      '#f59e0b',
      'captured',
      '#22d3ee',
      'protected',
      '#60a5fa',
      '#64748b',
    ],
    'fill-opacity': [
      'match',
      ['get', 'ownershipClass'],
      'under_attack',
      0.32,
      'capturing',
      0.34,
      'own',
      0.24,
      0.18,
    ],
  },
};

export const territoryOutlineOwnLayer: LayerSpecification = {
  id: 'territory-outline-solid',
  type: 'line',
  source: TERRITORY_SOURCE_ID,
  filter: ['in', ['get', 'ownershipClass'], ['literal', ['own', 'captured']]],
  paint: {
    'line-color': ['match', ['get', 'ownershipClass'], 'captured', '#22d3ee', '#10b981'],
    'line-width': 3,
  },
};

export const territoryOutlineDashedLayer: LayerSpecification = {
  id: 'territory-outline-dashed',
  type: 'line',
  source: TERRITORY_SOURCE_ID,
  filter: ['in', ['get', 'ownershipClass'], ['literal', ['opponent', 'protected', 'neutral']]],
  paint: {
    'line-color': [
      'match',
      ['get', 'ownershipClass'],
      'protected',
      '#60a5fa',
      'opponent',
      '#f97316',
      '#64748b',
    ],
    'line-width': 2.5,
    'line-dasharray': [3, 2],
  },
};

export const territoryOutlineAlertLayer: LayerSpecification = {
  id: 'territory-outline-alert',
  type: 'line',
  source: TERRITORY_SOURCE_ID,
  filter: ['in', ['get', 'ownershipClass'], ['literal', ['under_attack', 'capturing']]],
  paint: {
    'line-color': ['match', ['get', 'ownershipClass'], 'under_attack', '#ef4444', '#f59e0b'],
    'line-width': 3,
    'line-dasharray': [1.5, 1.5],
  },
};

export const territoryLabelLayer: LayerSpecification = {
  id: 'territory-labels',
  type: 'symbol',
  source: TERRITORY_SOURCE_ID,
  minzoom: 12.6,
  layout: {
    'text-field': [
      'concat',
      ['get', 'name'],
      '\n@',
      ['get', 'ownerUsername'],
      ' · ',
      [
        'case',
        ['<', ['get', 'areaM2'], 100000],
        ['concat', ['to-string', ['round', ['get', 'areaM2']]], ' m²'],
        [
          'concat',
          ['to-string', ['/', ['round', ['/', ['get', 'areaM2'], 100000]], 10]],
          ' km²',
        ],
      ],
    ],
    'text-size': 11,
    'text-variable-anchor': ['center', 'top', 'bottom', 'left', 'right'],
    'text-radial-offset': 0.35,
    'text-allow-overlap': false,
    'text-padding': 4,
  },
  paint: {
    'text-color': '#f8fafc',
    'text-halo-color': '#090d16',
    'text-halo-width': 1.75,
  },
};

export const activeRouteLayer: LayerSpecification = {
  id: 'active-route-line',
  type: 'line',
  source: ROUTE_SOURCE_ID,
  layout: {
    'line-cap': 'round',
    'line-join': 'round',
  },
  paint: {
    'line-color': '#22d3ee',
    'line-width': 4,
  },
};

export const nearbyPlayersLayer: LayerSpecification = {
  id: 'nearby-players-circle',
  type: 'circle',
  source: PLAYERS_SOURCE_ID,
  paint: {
    'circle-radius': 7,
    'circle-color': '#f97316',
    'circle-stroke-width': 2.5,
    'circle-stroke-color': '#090d16',
  },
};

export const currentLocationHaloLayer: LayerSpecification = {
  id: 'current-location-halo',
  type: 'circle',
  source: LOCATION_SOURCE_ID,
  paint: {
    'circle-radius': 16,
    'circle-color': '#10b981',
    'circle-opacity': 0.24,
  },
};

export const currentLocationCoreLayer: LayerSpecification = {
  id: 'current-location-core',
  type: 'circle',
  source: LOCATION_SOURCE_ID,
  paint: {
    'circle-radius': 7,
    'circle-color': '#34d399',
    'circle-stroke-width': 3,
    'circle-stroke-color': '#f8fafc',
  },
};
