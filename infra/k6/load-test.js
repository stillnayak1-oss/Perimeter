/* global __ENV */
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 25 },
    { duration: '1m', target: 50 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    'http_req_duration{endpoint:map_territories}': ['p(95)<300'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:4000';
const ACCESS_TOKEN = __ENV.ACCESS_TOKEN || '';

export default function () {
  const mapRes = http.get(
    `${BASE_URL}/v1/map/territories?bbox=77.57,12.92,77.66,13.00&zoom=14`,
    {
      tags: { endpoint: 'map_territories' },
      headers: ACCESS_TOKEN ? { Authorization: `Bearer ${ACCESS_TOKEN}` } : {},
    },
  );

  check(mapRes, {
    'map status is 200': (r) => r.status === 200,
    'map returns geojson feature collection': (r) => r.body && r.body.includes('FeatureCollection'),
  });

  if (ACCESS_TOKEN && __ENV.ACTIVITY_ID) {
    const ptRes = http.post(
      `${BASE_URL}/v1/activities/${__ENV.ACTIVITY_ID}/points`,
      JSON.stringify({
        points: [
          {
            seq: Math.floor(Date.now() / 1000),
            recordedAt: new Date().toISOString(),
            lat: 12.9716,
            lng: 77.5946,
            accuracyM: 8,
          },
        ],
      }),
      {
        tags: { endpoint: 'point_ingest' },
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ACCESS_TOKEN}`,
        },
      },
    );
    check(ptRes, { 'ingest status is 200': (r) => r.status === 200 });
  }

  sleep(0.5);
}
