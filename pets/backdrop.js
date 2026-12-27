/* The real sky behind the room: sun, moon, clouds, rain and snow for where the viewer is.
   The engine is smxrt's (sky.js). Weather comes from Open-Meteo, asked only with the browser's
   permission and a position rounded to about 10 km. Without it the sky still follows the clock.
   Preview with ?sky=rainy&sun=-20 */
import smxrtSky, { createSky } from './sky.js';

const canvas = document.getElementById('sky'), veil = document.getElementById('sky-veil');
const sky = createSky(canvas, { still: matchMedia('(prefers-reduced-motion: reduce)').matches });
const query = new URLSearchParams(location.search);
const debug = { sky: query.get('sky') || '', sun: query.get('sun') ? Number(query.get('sun')) : undefined };
let place = null, weather = null, asked = false, fetched = 0;

// WMO weather codes to the sky's conditions.
function condition(code, night) {
  if (code <= 0) return night ? 'clear-night' : 'sunny';
  if (code <= 2) return 'partlycloudy';
  if (code === 3) return 'cloudy';
  if (code <= 48) return 'fog';
  if (code === 56 || code === 57 || code === 66 || code === 67) return 'snowy-rainy';
  if (code === 65 || code === 82) return 'pouring';
  if (code <= 64 || code === 80 || code === 81) return 'rainy';
  if (code <= 77 || code === 85 || code === 86) return 'snowy';
  return code === 95 ? 'lightning-rainy' : 'hail';
}

function draw() {
  const now = new Date();
  // With no position, the clock and time zone stand in, so night is still night.
  const { lat, lon } = place || { lat: 39, lon: -now.getTimezoneOffset() / 4 };
  const sun = smxrtSky.sunPosition(now, lat, lon);
  const state = weather ? condition(weather.weather_code, sun.elevation < 0) : sun.elevation < 0 ? 'clear-night' : 'partlycloudy';
  const hass = {
    config: { latitude: lat, longitude: lon },
    states: {
      'sun.sun': { attributes: sun },
      'weather.here': { state, attributes: weather ? {
        temperature: weather.temperature_2m, cloud_coverage: weather.cloud_cover, wind_speed: weather.wind_speed_10m,
        wind_bearing: weather.wind_direction_10m, visibility: weather.visibility / 1000,
      } : {} },
    },
  };
  const input = smxrtSky.skyInput(hass, 'weather.here', now, debug);
  sky.setInput(input);
  veil.style.opacity = smxrtSky.scrim(input.elevation, input.cloud, false);
}

async function forecast() {
  if (!place || Date.now() - fetched < 10 * 60000) return;
  fetched = Date.now();
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,visibility`;
    weather = (await (await fetch(url, { referrerPolicy: 'no-referrer' })).json()).current || weather;
    draw();
  } catch { /* the clock still drives the sky */ }
}

function locate() {
  if (asked || !navigator.geolocation) return;
  asked = true;
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    place = { lat: Math.round(coords.latitude * 10) / 10, lon: Math.round(coords.longitude * 10) / 10 };
    draw();
    forecast();
  }, () => {}, { maximumAge: 3600000, timeout: 10000 });
}

// The sky only runs while the room is on screen.
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return sky.stop();
  locate();
  draw();
  sky.resize();
  sky.start();
}).observe(canvas);
new ResizeObserver(() => sky.resize()).observe(canvas);
setInterval(() => { draw(); forecast(); }, 30000);
