const https = require('node:https');

const OSRM_BASE_URL = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/$/, '');

function getJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'ShashyaSetuBD/1.0' } }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          return reject(new Error(`OSRM returned HTTP ${response.statusCode}.`));
        }
        try { resolve(JSON.parse(body)); }
        catch { reject(new Error('OSRM returned an invalid JSON response.')); }
      });
    });
    request.setTimeout(15000, () => request.destroy(new Error('OSRM request timed out.')));
    request.on('error', reject);
  });
}

/** Calls the external OSRM Route API. OSRM coordinates must be longitude,latitude. */
async function getDrivingRoute(origin, destination) {
  const values = [origin.longitude, origin.latitude, destination.longitude, destination.latitude];
  if (!values.every((n) => Number.isFinite(Number(n)))) {
    throw new Error('Both hubs must have valid latitude and longitude coordinates.');
  }
  const coordinates = `${Number(origin.longitude)},${Number(origin.latitude)};${Number(destination.longitude)},${Number(destination.latitude)}`;
  const url = `${OSRM_BASE_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`;
  const data = await getJson(url);
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error(`OSRM could not find a driving route (${data.code || 'unknown error'}).`);
  }
  const route = data.routes[0];
  return {
    distance_km: Number((route.distance / 1000).toFixed(2)),
    duration_minutes: Number((route.duration / 60).toFixed(1)),
    geometry: route.geometry,
    source: 'OSRM / OpenStreetMap',
    api_url: url,
  };
}

module.exports = { getDrivingRoute };
