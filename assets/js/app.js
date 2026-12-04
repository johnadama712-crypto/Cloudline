(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const app = $('#weatherApp');
  const input = $('#cityInput');
  const suggestions = $('#suggestions');
  const searchWrap = $('#searchWrap');
  const state = {
    place: { name: 'Buenos Aires', country: 'Argentina', latitude: -34.6037, longitude: -58.3816, timezone: 'America/Argentina/Buenos_Aires' },
    weather: null,
    unit: localStorage.getItem('weather-unit') || 'celsius',
    days: 5,
    suggestionTimer: null,
    toastTimer: null,
    requestId: 0,
    lastFetched: null,
  };

  const codes = {
    0: ['Clear sky', '☀'], 1: ['Mostly clear', '🌤'], 2: ['Partly cloudy', '⛅'], 3: ['Overcast', '☁'],
    45: ['Foggy', '🌫'], 48: ['Icy fog', '🌫'], 51: ['Light drizzle', '🌦'], 53: ['Drizzle', '🌦'], 55: ['Heavy drizzle', '🌧'],
    56: ['Freezing drizzle', '🌧'], 57: ['Freezing drizzle', '🌧'], 61: ['Light rain', '🌦'], 63: ['Rain', '🌧'], 65: ['Heavy rain', '🌧'],
    66: ['Freezing rain', '🌧'], 67: ['Freezing rain', '🌧'], 71: ['Light snow', '🌨'], 73: ['Snow', '❄'], 75: ['Heavy snow', '❄'],
    77: ['Snow grains', '❄'], 80: ['Rain showers', '🌦'], 81: ['Rain showers', '🌧'], 82: ['Heavy showers', '🌧'],
    85: ['Snow showers', '🌨'], 86: ['Heavy snow showers', '🌨'], 95: ['Thunderstorm', '⛈'], 96: ['Thunderstorm', '⛈'], 99: ['Thunderstorm', '⛈'],
  };

  function describe(code) { return codes[Number(code)] || ['Cloudy', '☁']; }
  function celsius(value) { return Number.isFinite(Number(value)) ? Math.round(Number(value)) : null; }
  function temperature(value) {
    const c = celsius(value);
    if (c === null) return '—';
    return state.unit === 'fahrenheit' ? Math.round((c * 9) / 5 + 32) : c;
  }
  function unitLabel() { return state.unit === 'fahrenheit' ? '°F' : '°C'; }
  function localTimezone() {
    if (state.place.timezone && state.place.timezone !== 'auto') return state.place.timezone;
    if (state.weather && state.weather.timezone && state.weather.timezone !== 'auto') return state.weather.timezone;
    return undefined;
  }
  function wind(value) {
    if (!Number.isFinite(Number(value))) return '—';
    const speed = state.unit === 'fahrenheit' ? Number(value) * 0.621371 : Number(value);
    return `${Math.round(speed)} ${state.unit === 'fahrenheit' ? 'mph' : 'km/h'}`;
  }
  function safeDate(dateString, options) {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return '—';
    try { return new Intl.DateTimeFormat(undefined, options).format(date); }
    catch (_) { return new Intl.DateTimeFormat(undefined, { ...options, timeZone: undefined }).format(date); }
  }
  function safeCalendarDate(dateString, options) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
    if (!match) return '—';
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }).format(date);
  }
  function safeLocalTime(dateTimeString) {
    const match = /T(\d{2}):(\d{2})/.exec(dateTimeString);
    if (!match) return '—';
    const date = new Date(Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])));
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', hour12: true, timeZone: 'UTC' }).format(date).replace(/\s/g, '').toLowerCase();
  }
  function updateLocalClock() {
    if (!state.weather) return;
    const now = new Date();
    const zone = localTimezone();
    $('#localDate').textContent = safeDate(now, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: zone });
    $('#hourlyDay').textContent = safeDate(now, { weekday: 'long', timeZone: zone }).toUpperCase();
  }
  function localHourKey(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: localTimezone(), year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).reduce((values, part) => {
      if (part.type !== 'literal') values[part.type] = part.value;
      return values;
    }, {});
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00`;
  }
  function currentForCityTime(weather) {
    const current = weather.current;
    const hourly = weather.hourly;
    if (!hourly || !Array.isArray(hourly.time)) return current;
    const currentHour = localHourKey();
    const index = hourly.time.indexOf(currentHour);
    if (index < 0) return current;
    return {
      ...current,
      time: hourly.time[index],
      temperature_2m: hourly.temperature_2m[index],
      weather_code: hourly.weather_code[index],
    };
  }
  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3800);
  }
  function coordinateText(place) {
    const lat = Math.abs(place.latitude).toFixed(2) + (place.latitude < 0 ? '° S' : '° N');
    const lon = Math.abs(place.longitude).toFixed(2) + (place.longitude < 0 ? '° W' : '° E');
    return `${lat}, ${lon}`;
  }
  function locationStorageKey(place = state.place) { return `${place.name},${place.country}`.toLowerCase(); }
  function syncFavorite() {
    const favorites = JSON.parse(localStorage.getItem('weather-favorites') || '[]');
    const saved = favorites.includes(locationStorageKey());
    const button = $('#favoriteButton');
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', saved ? 'Remove city from favorites' : 'Save city to favorites');
    button.title = saved ? 'Remove this city from favorites' : 'Save this city';
  }
  function renderLocation() {
    $('#cityName').textContent = state.place.name;
    $('#countryName').innerHTML = '';
    const country = document.createTextNode(state.place.country || '');
    const sep = document.createElement('span');
    sep.className = 'location-separator';
    sep.textContent = ' / ';
    const coords = document.createElement('span');
    coords.id = 'coordinates';
    coords.textContent = coordinateText(state.place);
    $('#countryName').append(country, sep, coords);
    input.value = '';
    syncFavorite();
  }
  function renderWeather() {
    const weather = state.weather;
    if (!weather || !weather.current) return;
    const current = currentForCityTime(weather);
    const temperatureCelsius = Number(current.temperature_2m);
    app.dataset.tempBand = temperatureCelsius <= 0 ? 'freezing'
      : temperatureCelsius < 10 ? 'cold'
        : temperatureCelsius < 18 ? 'cool'
          : temperatureCelsius < 26 ? 'mild'
            : temperatureCelsius < 33 ? 'warm' : 'hot';
    const [label, icon] = describe(current.weather_code);
    $('#temperature').innerHTML = `${temperature(current.temperature_2m)}<span>${unitLabel()}</span>`;
    $('#currentSymbol').textContent = icon;
    $('#condition').textContent = label;
    $('#captionCondition').textContent = `${label}, with the sky doing its thing.`;
    $('#captionSubtitle').textContent = 'Take a little look at the hours ahead.';
    updateLocalClock();
    $('#wind').textContent = wind(current.wind_speed_10m);
    $('#humidity').textContent = Number.isFinite(Number(current.relative_humidity_2m)) ? `${Math.round(current.relative_humidity_2m)}%` : '—';
    $('#visibility').textContent = Number.isFinite(Number(current.visibility)) ? `${(current.visibility / 1000).toFixed(0)} km` : '—';
    $('#updatedAt').textContent = `Updated ${safeDate(state.lastFetched || new Date(), { hour: '2-digit', minute: '2-digit', timeZone: localTimezone() })}`;
    renderDaily();
    renderHourly();
  }
  function renderDaily() {
    const daily = state.weather && state.weather.daily;
    const list = $('#dailyForecast');
    if (!daily || !Array.isArray(daily.time)) return;
    const count = Math.min(state.days, daily.time.length);
    list.replaceChildren();
    for (let i = 0; i < count; i += 1) {
      const row = document.createElement('div');
      row.className = 'daily-row';
      const icon = document.createElement('span');
      icon.className = 'daily-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = describe(daily.weather_code[i])[1];
      const date = document.createElement('span');
      date.className = 'daily-date';
      date.textContent = safeCalendarDate(daily.time[i], { weekday: 'short', day: 'numeric', month: 'short' });
      const range = document.createElement('span');
      range.className = 'daily-range';
      const high = document.createElement('span');
      high.textContent = `${temperature(daily.temperature_2m_max[i])}${unitLabel()}`;
      const low = document.createElement('span');
      low.textContent = `${temperature(daily.temperature_2m_min[i])}${unitLabel()}`;
      range.append(high, low);
      row.append(icon, date, range);
      list.append(row);
    }
  }
  function renderHourly() {
    const hourly = state.weather && state.weather.hourly;
    const list = $('#hourlyForecast');
    if (!hourly || !Array.isArray(hourly.time)) return;
    const cityHour = localHourKey();
    let start = hourly.time.findIndex((time) => time >= cityHour);
    if (start < 0) start = 0;
    list.replaceChildren();
    for (let i = start; i < Math.min(start + 7, hourly.time.length); i += 1) {
      const card = document.createElement('div');
      card.className = `hourly-card${i === start ? ' is-current' : ''}`;
      const time = document.createElement('span');
      time.className = 'hourly-time';
      time.textContent = i === start ? 'Now' : safeLocalTime(hourly.time[i]);
      const icon = document.createElement('span');
      icon.className = 'hourly-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = describe(hourly.weather_code[i])[1];
      const temp = document.createElement('span');
      temp.className = 'hourly-temp';
      temp.textContent = `${temperature(hourly.temperature_2m[i])}${unitLabel()}`;
      const rain = document.createElement('span');
      rain.className = 'hourly-rain';
      rain.textContent = `${Math.round(hourly.precipitation_probability[i] || 0)}% rain`;
      card.append(time, icon, temp, rain);
      list.append(card);
    }
  }
  async function fetchWeather(place) {
    const id = ++state.requestId;
    const endpoint = new URL('https://api.open-meteo.com/v1/forecast');
    endpoint.search = new URLSearchParams({
      latitude: String(place.latitude), longitude: String(place.longitude),
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,visibility',
      hourly: 'temperature_2m,precipitation_probability,weather_code',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset',
      timezone: place.timezone || 'auto', forecast_days: '14', wind_speed_unit: 'kmh',
    }).toString();
    $('#condition').textContent = 'Finding the latest forecast…';
    try {
      const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('Weather service is unavailable. Try again shortly.');
      const data = await response.json();
      if (id !== state.requestId) return;
      state.weather = data;
      state.lastFetched = new Date();
      renderWeather();
    } catch (error) {
      if (id !== state.requestId) return;
      $('#condition').textContent = 'Forecast unavailable';
      showToast('We couldn’t load the weather just now. Please try again shortly.');
    }
  }
  function pickPlace(place) {
    state.place = { name: place.name, country: place.country || place.country_code || '', latitude: Number(place.latitude), longitude: Number(place.longitude), timezone: place.timezone || 'auto' };
    suggestions.hidden = true;
    renderLocation();
    fetchWeather(state.place);
  }
  async function searchCities(query, limit = 5) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({ name: query, count: String(limit), language: 'en', format: 'json' }).toString();
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('City search is unavailable');
    const payload = await response.json();
    return payload.results || [];
  }
  function renderSuggestions(places) {
    suggestions.replaceChildren();
    if (!places.length) {
      suggestions.hidden = true;
      showToast('We couldn’t find that city. Check the spelling and try again.');
      return;
    }
    places.forEach((place) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'suggestion';
      option.setAttribute('role', 'option');
      const pin = document.createElement('span');
      pin.className = 'suggestion-pin';
      pin.textContent = '⌖';
      const name = document.createElement('span');
      name.className = 'suggestion-name';
      name.textContent = place.name;
      const details = document.createElement('span');
      details.className = 'suggestion-country';
      details.textContent = [place.admin1, place.country].filter(Boolean).join(', ');
      option.append(pin, name, details);
      option.addEventListener('click', () => pickPlace(place));
      suggestions.append(option);
    });
    suggestions.hidden = false;
  }
  async function submitSearch() {
    const query = input.value.trim();
    if (!query) { showToast('Type a city name to search.'); input.focus(); return; }
    suggestions.hidden = true;
    try {
      const places = await searchCities(query, 1);
      if (!places.length) { showToast('We couldn’t find that city. Check the spelling and try again.'); return; }
      pickPlace(places[0]);
    } catch (_) {
      showToast('City search is unavailable. Check your connection and try again.');
    }
  }

  $('#searchButton').addEventListener('click', submitSearch);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); submitSearch(); }
    if (event.key === 'Escape') suggestions.hidden = true;
    if (event.key === 'ArrowDown' && !suggestions.hidden) { event.preventDefault(); suggestions.querySelector('button')?.focus(); }
  });
  input.addEventListener('input', () => {
    window.clearTimeout(state.suggestionTimer);
    const query = input.value.trim();
    if (query.length < 3) { suggestions.hidden = true; return; }
    state.suggestionTimer = window.setTimeout(async () => {
      try { renderSuggestions(await searchCities(query)); }
      catch (_) { suggestions.hidden = true; }
    }, 300);
  });
  document.addEventListener('click', (event) => { if (!searchWrap.contains(event.target)) suggestions.hidden = true; });
  document.querySelectorAll('.unit-button').forEach((button) => button.addEventListener('click', () => {
    state.unit = button.dataset.unit;
    localStorage.setItem('weather-unit', state.unit);
    document.querySelectorAll('.unit-button').forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    renderWeather();
  }));
  document.querySelectorAll('.range-button').forEach((button) => button.addEventListener('click', () => {
    state.days = Number(button.dataset.days);
    document.querySelectorAll('.range-button').forEach((item) => {
      const active = item === button;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });
    renderDaily();
  }));
  $('#themeToggle').addEventListener('click', () => {
    const theme = app.dataset.theme === 'dark' ? 'light' : 'dark';
    app.dataset.theme = theme;
    localStorage.setItem('weather-theme', theme);
    $('#themeToggle').setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  });
  $('#favoriteButton').addEventListener('click', () => {
    let favorites = [];
    try { favorites = JSON.parse(localStorage.getItem('weather-favorites') || '[]'); } catch (_) { favorites = []; }
    const key = locationStorageKey();
    favorites = favorites.includes(key) ? favorites.filter((item) => item !== key) : [...favorites, key];
    localStorage.setItem('weather-favorites', JSON.stringify(favorites));
    syncFavorite();
    showToast(favorites.includes(key) ? `${state.place.name} saved to your favorites.` : `${state.place.name} removed from your favorites.`);
  });
  $('#locationButton').addEventListener('click', () => {
    if (!navigator.geolocation) { showToast('Location is unavailable in this browser. You can still search for a city.'); return; }
    $('#locationButton').disabled = true;
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      $('#locationButton').disabled = false;
      try {
        const places = await fetch(`https://geocoding-api.open-meteo.com/v1/reverse?latitude=${encodeURIComponent(coords.latitude)}&longitude=${encodeURIComponent(coords.longitude)}&language=en&format=json`).then((response) => response.json());
        const place = places.results && places.results[0];
        pickPlace(place || { name: 'Your location', country: '', latitude: coords.latitude, longitude: coords.longitude, timezone: 'auto' });
      } catch (_) { pickPlace({ name: 'Your location', country: '', latitude: coords.latitude, longitude: coords.longitude, timezone: 'auto' }); }
    }, (error) => {
      $('#locationButton').disabled = false;
      showToast(error.code === error.PERMISSION_DENIED ? 'Location access was denied. You can still search by city.' : 'We couldn’t get your location. Please search for a city.');
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });

  const savedTheme = localStorage.getItem('weather-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') app.dataset.theme = savedTheme;
  $('#themeToggle').setAttribute('aria-label', `Switch to ${app.dataset.theme === 'dark' ? 'light' : 'dark'} theme`);
  document.querySelectorAll('.unit-button').forEach((item) => {
    const active = item.dataset.unit === state.unit;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-pressed', String(active));
  });
  renderLocation();
  fetchWeather(state.place);
  window.setInterval(updateLocalClock, 30000);
  window.setInterval(() => { if (state.weather) fetchWeather(state.place); }, 15 * 60 * 1000);
})();
