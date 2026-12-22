/* AURÉVA UI refinements for browsing transparency and real-world weather. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const minutes = (b, category, day) => Math.max(0, Number(b?.dailyMinutesByCategory?.[`${day}:${category}`]) || 0);

  function render(state) {
    if (!state || !$('browsePointsToday')) return;
    const b = state.browsing || {}, day = todayKey();
    const productive = minutes(b, 'productive', day);
    const tracked = Math.max(0, Number(b.dailyActiveMinutes?.[day]) || 0);
    const notCredited = Math.max(0, tracked - productive);
    const points = Math.max(0, Number(b.dailyBrowserPoints?.[day]) || 0);
    const focus = state.digitalAwareness?.activeFocusSession && Date.now() < Date.parse(state.digitalAwareness.activeFocusSession.endsAt);
    const tracking = b.trackingEnabled !== false;
    $('browsePointsToday').textContent = `+${points}`;
    $('browseUsefulMinutes').textContent = `${Math.round(productive)}m`;
    $('browseOtherMinutes').textContent = `${Math.round(notCredited)}m`;
    $('browseTrackedMinutes').textContent = `${Math.round(tracked)}m`;
    $('browseMeterFill').style.width = `${Math.min(100, points / 20 * 100)}%`;
    const card = $('browsePointsToday').closest('.browsing-card');
    let note = 'Useful pages earn points. Unclear pages stay neutral.';
    let status = 'ready';
    if (!tracking) { note = 'Browsing rewards are paused in Setup.'; status = 'paused'; }
    else if (focus) { note = 'Focus is active. Browsing rewards pause until it ends.'; status = 'paused'; }
    else if (points >= 20) { note = 'Today’s browsing reward limit is reached. Real-life care still counts.'; status = 'complete'; }
    else if (productive <= 0 && tracked > 0) { note = `AUREVA tracked ${Math.round(tracked)} minutes, but could not confirm useful pages yet. Check “Current page”.`; status = 'unclassified'; }
    else if (productive <= 0) { note = 'No active browsing time has been recorded today.'; status = 'unclassified'; }
    else if (points <= 0) { note = 'Useful time is building. The first browsing point takes a little time.'; status = 'building'; }
    else { note = 'Your useful browsing is adding to your garden.'; status = 'earning'; }
    $('browsePointsNote').textContent = note;
    if (card) card.dataset.status = status;
  }

  const weatherCodes = {
    0:['☀️','Clear sky'], 1:['🌤️','Mostly clear'], 2:['⛅','Partly cloudy'], 3:['☁️','Cloudy'],
    45:['🌫️','Fog'], 48:['🌫️','Fog'], 51:['🌦️','Light drizzle'], 53:['🌦️','Drizzle'], 55:['🌧️','Heavy drizzle'],
    56:['🌧️','Freezing drizzle'], 57:['🌧️','Freezing drizzle'], 61:['🌧️','Light rain'], 63:['🌧️','Rain'], 65:['🌧️','Heavy rain'],
    66:['🌧️','Freezing rain'], 67:['🌧️','Freezing rain'], 71:['🌨️','Light snow'], 73:['🌨️','Snow'], 75:['❄️','Heavy snow'],
    77:['🌨️','Snow grains'], 80:['🌦️','Rain showers'], 81:['🌧️','Showers'], 82:['⛈️','Heavy showers'],
    85:['🌨️','Snow showers'], 86:['❄️','Heavy snow showers'], 95:['⛈️','Thunderstorm'], 96:['⛈️','Thunderstorm'], 99:['⛈️','Thunderstorm']
  };
  function weatherAdvice(current, daily, code) {
    const feels = Number(current.apparent_temperature ?? current.temperature_2m);
    const uv = Number(daily?.uv_index_max);
    const rain = Number(daily?.precipitation_probability_max);
    const wind = Number(current.wind_speed_10m);
    if (Number.isFinite(feels) && feels >= 38) return ['warning', 'High heat · hydrate and seek shade.'];
    if (Number.isFinite(uv) && uv >= 8) return ['warning', 'Very high UV · protect your skin outside.'];
    if (code >= 95) return ['warning', 'Thunderstorm conditions · check local alerts.'];
    if (Number.isFinite(rain) && rain >= 70) return ['normal', 'Rain is likely · consider an umbrella.'];
    if (Number.isFinite(wind) && wind >= 45) return ['warning', 'Strong winds · take care outdoors.'];
    if (Number.isFinite(feels) && feels <= 13) return ['normal', 'Cool outside · bring an extra layer.'];
    return ['normal', 'A little outdoor time can be refreshing.'];
  }
  function displayWeather(data) {
    if (!data || !$('weatherTemp')) return;
    const c = data.current || {}, d = data.daily || {}, code = Number(c.weather_code);
    const [icon, label] = weatherCodes[code] || ['🌤️','Current conditions'];
    const [level, tip] = weatherAdvice(c, d, code);
    $('weatherIcon').textContent = icon;
    const temperature = Number(c.temperature_2m);
    $('weatherTemp').textContent = Number.isFinite(temperature) ? `${Math.round(temperature)}°` : '—°';
    $('weatherCondition').textContent = label;
    $('weatherTip').textContent = tip;
    $('weatherPlace').textContent = data.city || 'Saved location';
    $('weatherPlace').title = data.updatedAt ? `Updated ${new Date(data.updatedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}` : '';
    $('weatherCondition').title = `Feels like ${Math.round(Number(c.apparent_temperature ?? c.temperature_2m))}° · humidity ${Math.round(Number(c.relative_humidity_2m)||0)}%`;
    const card = $('weatherTemp').closest('.outside-card');
    if (card) { card.classList.remove('loading'); card.classList.toggle('warning', level === 'warning'); }
  }
  function weatherMessage(message, icon='🌤️') {
    if (!$('weatherTemp')) return;
    $('weatherIcon').textContent = icon;
    $('weatherTemp').textContent = '—°';
    $('weatherCondition').textContent = message;
    $('weatherTip').textContent = 'Set a city to see local conditions.';
    const card = $('weatherTemp').closest('.outside-card');
    if (card) card.classList.remove('loading','warning');
  }
  async function fetchWeather(city) {
    const card = $('weatherTemp')?.closest('.outside-card');
    if (!city) { weatherMessage('Add your city'); return; }
    if (card) { card.classList.add('loading'); card.classList.remove('warning'); }
    $('weatherCondition').textContent = 'Checking…';
    try {
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
      const geoResponse = await fetch(geoUrl, { signal: AbortSignal.timeout(12000) });
      if (!geoResponse.ok) throw new Error('City lookup failed');
      const geo = await geoResponse.json();
      const place = geo?.results?.[0];
      if (!place) throw new Error('City not found. Check the spelling.');
      const params = new URLSearchParams({
        latitude: String(place.latitude), longitude: String(place.longitude),
        current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
        daily: 'uv_index_max,precipitation_probability_max', timezone: 'auto', forecast_days: '1'
      });
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('Weather is unavailable right now');
      const forecast = await response.json();
      const data = { city: [place.name, place.admin1].filter(Boolean).join(', '), current: forecast.current || {}, daily: forecast.daily || {}, updatedAt: new Date().toISOString() };
      await chrome.storage.local.set({ aurevaWeatherCity: city, aurevaWeatherCache: data });
      $('weatherCityInput').value = city;
      $('weatherLocationForm').classList.add('hidden');
      $('weatherLocationToggle').textContent = 'Change';
      displayWeather(data);
    } catch (error) {
      if (card) card.classList.remove('loading');
      try {
        const cached = await chrome.storage.local.get('aurevaWeatherCache');
        if (cached.aurevaWeatherCache?.current) {
          displayWeather(cached.aurevaWeatherCache);
          $('weatherTip').textContent = 'Showing the last saved reading · refresh when online.';
          return;
        }
      } catch {}
      $('weatherCondition').textContent = 'Weather unavailable';
      $('weatherTip').textContent = String(error?.message || 'Check your connection and try again.').slice(0, 100);
    }
  }
  async function initWeather() {
    if (!$('weatherTemp') || !globalThis.chrome?.storage?.local) return;
    const saved = await chrome.storage.local.get(['aurevaWeatherCity','aurevaWeatherCache']);
    $('weatherCityInput').value = saved.aurevaWeatherCity || '';
    if (saved.aurevaWeatherCache?.current) displayWeather(saved.aurevaWeatherCache);
    else if (saved.aurevaWeatherCity) weatherMessage('Loading weather…');
    else weatherMessage('Add your city');
    $('weatherLocationToggle').addEventListener('click', () => {
      $('weatherLocationForm').classList.toggle('hidden');
      if (!$('weatherLocationForm').classList.contains('hidden')) $('weatherCityInput').focus();
    });
    $('weatherSaveCity').addEventListener('click', () => {
      const city = $('weatherCityInput').value.trim();
      if (!city) { $('weatherCityInput').focus(); return; }
      fetchWeather(city);
    });
    $('weatherCityInput').addEventListener('keydown', event => { if (event.key === 'Enter') $('weatherSaveCity').click(); });
    $('weatherRefresh').addEventListener('click', async () => {
      const current = await chrome.storage.local.get('aurevaWeatherCity');
      if (current.aurevaWeatherCity) fetchWeather(current.aurevaWeatherCity);
      else { $('weatherLocationForm').classList.remove('hidden'); $('weatherCityInput').focus(); }
    });
    if (saved.aurevaWeatherCity) fetchWeather(saved.aurevaWeatherCity);
  }
  window.AurevaRefresh = { render, refreshWeather: city => fetchWeather(city) };
  initWeather().catch(() => weatherMessage('Add your city'));
})();
