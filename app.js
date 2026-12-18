(function () {
  'use strict';

  var ISS_URL = 'https://api.wheretheiss.at/v1/satellites/25544';
  var WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
  var COUNTRIES_URL = 'https://restcountries.com/v3.1/all?fields=name,cca2,cca3,flags,latlng,population,currencies,languages,region,subregion,capital,area';
  var KEYS = {
    iss: 'owp.iss.v1',
    countries: 'owp.countries.v1',
    weather: 'owp.weather.v1.',
    postcards: 'owp.postcards.v1'
  };
  var WEEK = 7 * 24 * 60 * 60 * 1000;
  var WEATHER_TTL = 12 * 60 * 1000;
  var POLL_MS = 30000;
  var MAX_POSTCARDS = 12;

  var WMO = {
    0: ['Clear sky', 'clear'],
    1: ['Mainly clear', 'clear'],
    2: ['Partly cloudy', 'partly'],
    3: ['Overcast', 'cloudy'],
    45: ['Fog', 'fog'],
    48: ['Rime fog', 'fog'],
    51: ['Light drizzle', 'drizzle'],
    53: ['Drizzle', 'drizzle'],
    55: ['Dense drizzle', 'drizzle'],
    56: ['Freezing drizzle', 'sleet'],
    57: ['Freezing drizzle', 'sleet'],
    61: ['Light rain', 'rain'],
    63: ['Rain', 'rain'],
    65: ['Heavy rain', 'rain'],
    66: ['Freezing rain', 'sleet'],
    67: ['Freezing rain', 'sleet'],
    71: ['Light snow', 'snow'],
    73: ['Snow', 'snow'],
    75: ['Heavy snow', 'snow'],
    77: ['Snow grains', 'snow'],
    80: ['Light showers', 'rain'],
    81: ['Showers', 'rain'],
    82: ['Violent showers', 'storm'],
    85: ['Snow showers', 'snow'],
    86: ['Heavy snow showers', 'snow'],
    95: ['Thunderstorm', 'storm'],
    96: ['Storm with hail', 'storm'],
    99: ['Severe storm', 'storm']
  };

  var state = {
    iss: null,
    countries: null,
    country: null,
    weather: null,
    serial: '0000',
    busy: false,
    timer: 0,
    toastTimer: 0
  };

  var globe = null;

  var els = {
    status: document.getElementById('status'),
    statusText: document.getElementById('status-text'),
    refresh: document.getElementById('refresh'),
    save: document.getElementById('save'),
    newWeather: document.getElementById('new-weather'),
    toast: document.getElementById('toast'),
    postcard: document.getElementById('postcard'),
    postcardCaption: document.getElementById('postcard-caption'),
    archive: document.getElementById('archive'),
    archiveCount: document.getElementById('archive-count'),
    issReadout: document.getElementById('iss-readout'),
    globeCaption: document.getElementById('globe-caption'),
    statAlt: document.getElementById('stat-alt'),
    statVel: document.getElementById('stat-vel'),
    statVis: document.getElementById('stat-vis'),
    canvas: document.getElementById('globe')
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function cacheSet(key, data) {
    writeJSON(key, { t: Date.now(), data: data });
  }

  function cacheGet(key, maxAge) {
    var record = readJSON(key);
    if (!record || !record.data) return null;
    if (maxAge != null && Date.now() - record.t > maxAge) return null;
    return record;
  }

  function haversine(aLat, aLon, bLat, bLon) {
    var R = 6371;
    var dLat = (bLat - aLat) * Math.PI / 180;
    var dLon = (bLon - aLon) * Math.PI / 180;
    var la1 = aLat * Math.PI / 180;
    var la2 = bLat * Math.PI / 180;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function fmt(value, digits) {
    if (value == null || isNaN(value)) return '—';
    return Number(value).toLocaleString('en-US', {
      maximumFractionDigits: digits == null ? 0 : digits,
      minimumFractionDigits: 0
    });
  }

  function fmtCoord(value, positive, negative) {
    if (value == null || isNaN(value)) return '—';
    return Math.abs(value).toFixed(2) + '° ' + (value >= 0 ? positive : negative);
  }

  function clock() {
    return new Date().toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function setStatus(kind, text) {
    if (!els.status) return;
    els.status.dataset.kind = kind;
    els.statusText.textContent = text;
  }

  function syncButtons() {
    var ready = !state.busy && !!state.iss && !!state.weather;
    if (els.save) els.save.disabled = !ready;
    if (els.newWeather) els.newWeather.disabled = !!state.busy;
    if (els.refresh) els.refresh.disabled = !!state.busy;
  }

  function toast(text, kind) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.dataset.kind = kind || 'ok';
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      els.toast.textContent = '';
    }, 4200);
  }

  function fetchJSON(url, timeout) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeout || 12000);
    return fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    }).then(function (response) {
      if (!response.ok) {
        var error = new Error('HTTP ' + response.status);
        error.status = response.status;
        throw error;
      }
      return response.json();
    }).finally(function () {
      clearTimeout(timer);
    });
  }

  function loadISS() {
    return fetchJSON(ISS_URL).then(function (data) {
      if (!data || typeof data.latitude !== 'number' || typeof data.longitude !== 'number') {
        throw new Error('Malformed ISS payload');
      }
      cacheSet(KEYS.iss, data);
      return { data: data, cached: false };
    }).catch(function (error) {
      var cached = cacheGet(KEYS.iss, null);
      if (cached) return { data: cached.data, cached: true, error: error };
      throw error;
    });
  }

  function loadCountries(force) {
    var fresh = cacheGet(KEYS.countries, WEEK);
    if (fresh && !force) return Promise.resolve({ data: fresh.data, cached: false });

    return fetchJSON(COUNTRIES_URL, 22000).then(function (data) {
      if (!Array.isArray(data) || !data.length) throw new Error('Malformed country payload');
      cacheSet(KEYS.countries, data);
      return { data: data, cached: false };
    }).catch(function (error) {
      var cached = cacheGet(KEYS.countries, null);
      if (cached) return { data: cached.data, cached: true, error: error };
      return { data: null, cached: false, error: error };
    });
  }

  function weatherUrl(lat, lng) {
    return WEATHER_URL +
      '?latitude=' + lat.toFixed(4) +
      '&longitude=' + lng.toFixed(4) +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
      '&wind_speed_unit=kmh&timezone=auto&forecast_days=1';
  }

  function loadWeather(lat, lng, force) {
    var key = KEYS.weather + lat.toFixed(1) + ',' + lng.toFixed(1);
    var fresh = cacheGet(key, WEATHER_TTL);
    if (fresh && !force) return Promise.resolve({ data: fresh.data, cached: false });

    return fetchJSON(weatherUrl(lat, lng)).then(function (data) {
      if (!data || !data.current) throw new Error('Malformed weather payload');
      cacheSet(key, data);
      return { data: data, cached: false };
    }).catch(function (error) {
      var cached = cacheGet(key, null);
      if (cached) return { data: cached.data, cached: true, error: error };
      return { data: null, cached: false, error: error };
    });
  }

  function pickCountry(list, lat, lng) {
    if (!Array.isArray(list)) return null;
    var best = null;
    var bestDistance = Infinity;
    for (var i = 0; i < list.length; i += 1) {
      var country = list[i];
      if (!country || !Array.isArray(country.latlng) || country.latlng.length < 2) continue;
      var distance = haversine(lat, lng, country.latlng[0], country.latlng[1]);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = country;
      }
    }
    return best ? { country: best, distance: bestDistance } : null;
  }

  function makeSerial(iss) {
    var stamp = Math.floor((iss.timestamp || Date.now() / 1000) / 60);
    return String(stamp % 10000).padStart(4, '0');
  }

  function updateReadouts() {
    var iss = state.iss;
    if (!iss) return;
    if (els.issReadout) {
      els.issReadout.textContent = fmtCoord(iss.latitude, 'N', 'S') + ' · ' + fmtCoord(iss.longitude, 'E', 'W');
    }
    if (els.statAlt) els.statAlt.textContent = fmt(iss.altitude, 1);
    if (els.statVel) els.statVel.textContent = fmt(iss.velocity, 0);
    if (els.statVis) els.statVis.textContent = iss.visibility === 'daylight' ? 'DAY' : 'NIGHT';
  }

  function weatherArt(kind, isDay) {
    function wrap(inner) {
      return '<svg viewBox="0 0 200 130" role="presentation" focusable="false">' + inner + '</svg>';
    }

    var cloud = '<g class="wa-cloud">' +
      '<ellipse cx="82" cy="78" rx="29" ry="20" fill="#d7e3e7" stroke="#3c4c5f" stroke-width="1.6"/>' +
      '<ellipse cx="117" cy="75" rx="24" ry="16" fill="#d7e3e7" stroke="#3c4c5f" stroke-width="1.6"/>' +
      '<circle cx="99" cy="62" r="20" fill="#d7e3e7" stroke="#3c4c5f" stroke-width="1.6"/>' +
      '<rect x="53" y="76" width="85" height="18" rx="9" fill="#d7e3e7" stroke="#3c4c5f" stroke-width="1.6"/>' +
      '</g>';

    var drops = '<g stroke="#4f86a6" stroke-width="3.2" stroke-linecap="round">' +
      '<line class="wa-drop" x1="80" y1="100" x2="77" y2="112"/>' +
      '<line class="wa-drop" x1="99" y1="100" x2="96" y2="112"/>' +
      '<line class="wa-drop" x1="118" y1="100" x2="115" y2="112"/>' +
      '</g>';

    var flakes = '<g fill="#6aa8c6">' +
      '<circle class="wa-flake" cx="80" cy="104" r="3"/>' +
      '<circle class="wa-flake" cx="99" cy="108" r="3"/>' +
      '<circle class="wa-flake" cx="118" cy="104" r="3"/>' +
      '</g>';

    var bolt = '<path class="wa-bolt" d="M104 92l-16 24h11l-6 18 20-26h-11l7-16z" fill="#ffb347" stroke="#b86f12" stroke-width="1.4" stroke-linejoin="round"/>';

    var sun = '<g class="wa-sun">' +
      '<circle cx="100" cy="60" r="24" fill="#ffb347" stroke="#d98a1f" stroke-width="1.5"/>' +
      '<g stroke="#ffb347" stroke-width="3" stroke-linecap="round" opacity=".85">' +
      '<line x1="100" y1="18" x2="100" y2="27"/>' +
      '<line x1="100" y1="93" x2="100" y2="102"/>' +
      '<line x1="58" y1="60" x2="49" y2="60"/>' +
      '<line x1="142" y1="60" x2="151" y2="60"/>' +
      '<line x1="70" y1="30" x2="77" y2="37"/>' +
      '<line x1="130" y1="30" x2="123" y2="37"/>' +
      '<line x1="70" y1="90" x2="77" y2="83"/>' +
      '<line x1="130" y1="90" x2="123" y2="83"/>' +
      '</g>' +
      '</g>';

    var moon = '<g>' +
      '<circle cx="104" cy="58" r="26" fill="#5c6678"/>' +
      '<circle cx="118" cy="49" r="24" fill="#f4ead6"/>' +
      '<g fill="#5c6678">' +
      '<path class="wa-star" d="M58 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>' +
      '<path class="wa-star" d="M150 70l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z"/>' +
      '<circle class="wa-star" cx="70" cy="86" r="1.8"/>' +
      '</g>' +
      '</g>';

    var fogLines = '<g stroke="#7f96a8" stroke-width="3" stroke-linecap="round">' +
      '<line class="wa-fog-line" x1="62" y1="102" x2="138" y2="102"/>' +
      '<line class="wa-fog-line" x1="72" y1="112" x2="128" y2="112"/>' +
      '</g>';

    if (kind === 'clear') return wrap(isDay ? sun : moon);
    if (kind === 'partly') {
      var orb = isDay
        ? '<g transform="translate(34 -6) scale(.72)">' + sun + '</g>'
        : '<g transform="translate(24 0) scale(.7)">' + moon + '</g>';
      return wrap(orb + cloud);
    }
    if (kind === 'rain') return wrap(cloud + drops);
    if (kind === 'drizzle') {
      return wrap(cloud + '<g stroke="#4f86a6" stroke-width="2.6" stroke-linecap="round">' +
        '<line class="wa-drop" x1="88" y1="100" x2="86" y2="109"/>' +
        '<line class="wa-drop" x1="110" y1="100" x2="108" y2="109"/>' +
        '</g>');
    }
    if (kind === 'snow') return wrap(cloud + flakes);
    if (kind === 'sleet') return wrap(cloud + drops + flakes);
    if (kind === 'storm') return wrap(cloud + drops + bolt);
    if (kind === 'fog') return wrap(cloud + fogLines);
    return wrap(cloud);
  }

  function renderPostcard() {
    var iss = state.iss;
    if (!iss || !els.postcard) return;

    var pick = state.country;
    var country = pick ? pick.country : null;
    var current = state.weather && state.weather.current ? state.weather.current : null;
    var meta = current ? (WMO[current.weather_code] || ['Weather', 'cloudy']) : ['Weather unavailable', 'cloudy'];
    var desc = meta[0];
    var kind = meta[1];
    var isDay = current ? !!current.is_day : true;
    var temp = current ? Math.round(current.temperature_2m) : null;
    var feels = current ? Math.round(current.apparent_temperature) : null;
    var wind = current ? Math.round(current.wind_speed_10m) : null;
    var humidity = current ? Math.round(current.relative_humidity_2m) : null;

    var countriesKnown = Array.isArray(state.countries);
    var name = country
      ? country.name.common
      : (countriesKnown ? 'Open water' : 'Unknown ground');
    var capital = country && Array.isArray(country.capital) && country.capital.length
      ? country.capital[0]
      : (country ? 'No capital listed' : (countriesKnown ? 'No land nearby' : 'Location data unavailable'));
    var region = country
      ? [country.subregion || country.region, capital].filter(Boolean).join(' · ')
      : (countriesKnown ? 'Earth · open ocean' : 'Earth · location unknown');
    var flag = country && country.flags ? (country.flags.svg || country.flags.png || '') : '';
    var population = country ? fmt(country.population) : '—';
    var currency = '—';
    if (country && country.currencies) {
      currency = Object.keys(country.currencies).map(function (code) {
        var c = country.currencies[code];
        return code + (c && c.symbol ? ' ' + c.symbol : '');
      }).slice(0, 2).join(', ');
    }
    var languages = country && country.languages
      ? Object.keys(country.languages).map(function (code) { return country.languages[code]; }).slice(0, 3).join(', ')
      : '—';
    var distance = pick ? Math.round(pick.distance) : null;
    var stampDate = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).toUpperCase();

    var html = [
      '<div class="pc-top">',
      '<div class="pc-stamp">',
      flag ? '<img class="pc-flag" src="' + esc(flag) + '" alt="Flag of ' + esc(name) + '" loading="lazy" referrerpolicy="no-referrer">' : '',
      '<span class="pc-stamp-label">ORBIT MAIL</span>',
      '</div>',
      '<div class="pc-heading">',
      '<p class="pc-kicker">Greetings from</p>',
      '<h3>' + esc(name) + '</h3>',
      '<p class="pc-sub">' + esc(region) + '</p>',
      '</div>',
      '</div>',
      '<div class="pc-art" aria-hidden="true">' + weatherArt(kind, isDay) + '</div>',
      '<div class="pc-weather-row">',
      '<span class="pc-temp">' + (temp == null ? '—' : temp + '°') + '</span>',
      '<div class="pc-weather-copy">',
      '<p class="pc-desc">' + esc(desc) + '</p>',
      '<p class="pc-feels">' +
      (feels == null ? 'No forecast available' : 'Feels ' + feels + '°') +
      (wind == null ? '' : ' · ' + wind + ' km/h wind') +
      (humidity == null ? '' : ' · ' + humidity + '% RH') +
      '</p>',
      '</div>',
      '</div>',
      '<dl class="pc-meta">',
      '<div><dt>Ground point</dt><dd>' + fmtCoord(iss.latitude, 'N', 'S') + ' ' + fmtCoord(iss.longitude, 'E', 'W') + '</dd></div>',
      '<div><dt>Nearest country</dt><dd>' +
      (country
        ? esc(name) + (distance != null ? ' · ' + fmt(distance) + ' km' : '')
        : (countriesKnown ? 'Open ocean' : 'Unavailable')) +
      '</dd></div>',
      '<div><dt>Population</dt><dd>' + population + '</dd></div>',
      '<div><dt>Currency</dt><dd>' + esc(currency) + '</dd></div>',
      '<div><dt>Languages</dt><dd>' + esc(languages) + '</dd></div>',
      '<div><dt>Station</dt><dd>' + fmt(iss.altitude, 1) + ' km · ' + fmt(iss.velocity, 0) + ' km/h</dd></div>',
      '</dl>',
      '<div class="pc-foot">',
      '<p>POSTED ' + esc(stampDate) + ' · ' + (iss.visibility === 'daylight' ? 'DAYLIGHT PASS' : 'ECLIPSE PASS') + '</p>',
      '<span class="pc-serial">Nº ' + esc(state.serial) + '</span>',
      '</div>'
    ].join('');

    els.postcard.dataset.state = 'ready';
    els.postcard.innerHTML = html;

    var flagImage = els.postcard.querySelector('.pc-flag');
    if (flagImage) {
      flagImage.addEventListener('error', function () { flagImage.style.display = 'none'; });
    }

    if (els.postcardCaption) {
      els.postcardCaption.textContent = 'Nº ' + state.serial + ' · ' + clock();
    }
    if (els.globeCaption) {
      if (country) {
        els.globeCaption.textContent = 'Sub-satellite point near ' + name + '. About ' + fmt(distance) + ' km from the country centroid.';
      } else if (countriesKnown) {
        els.globeCaption.textContent = 'Sub-satellite point over open water, far from any country centroid.';
      } else {
        els.globeCaption.textContent = 'Sub-satellite point recorded. Country lookup is unavailable right now.';
      }
    }

    syncButtons();
  }

  function renderUnavailable() {
    if (!els.postcard) return;
    els.postcard.dataset.state = 'error';
    els.postcard.innerHTML = [
      '<div class="pc-error">',
      '<svg viewBox="0 0 120 120" aria-hidden="true">',
      '<circle cx="60" cy="60" r="44" fill="none" stroke="#3c4c5f" stroke-width="1.5" stroke-dasharray="5 7"/>',
      '<ellipse cx="60" cy="60" rx="58" ry="20" transform="rotate(-26 60 60)" fill="none" stroke="#ffb347" stroke-width="2"/>',
      '<circle cx="60" cy="60" r="17" fill="#e6d7b8" stroke="#3c4c5f" stroke-width="1.5"/>',
      '<path d="M42 42l36 36M78 42L42 78" stroke="#ff6b5e" stroke-width="3" stroke-linecap="round"/>',
      '</svg>',
      '<h3>No signal yet</h3>',
      '<p>The orbit feed or the weather service did not answer. Cached postcards below are still safe on this device.</p>',
      '<button class="btn" type="button" data-retry>Try again</button>',
      '</div>'
    ].join('');

    var retry = els.postcard.querySelector('[data-retry]');
    if (retry) retry.addEventListener('click', function () { capture(true); });
    if (els.postcardCaption) els.postcardCaption.textContent = 'Offline';
    syncButtons();
  }

  function readPostcards() {
    var data = readJSON(KEYS.postcards);
    return Array.isArray(data) ? data : [];
  }

  function writePostcards(list) {
    writeJSON(KEYS.postcards, list.slice(0, MAX_POSTCARDS));
  }

  function renderArchive() {
    if (!els.archive) return;
    var list = readPostcards();
    if (els.archiveCount) {
      els.archiveCount.textContent = list.length + ' saved';
    }

    if (!list.length) {
      els.archive.innerHTML = '<div class="archive-empty">' +
        '<svg viewBox="0 0 64 64" aria-hidden="true">' +
        '<rect x="9" y="14" width="46" height="36" rx="4" fill="none" stroke="#7fe3c4" stroke-width="1.6"/>' +
        '<path d="M9 22l23 14 23-14" fill="none" stroke="#7fe3c4" stroke-width="1.6"/>' +
        '<circle cx="49" cy="17" r="6" fill="#ffb347"/>' +
        '</svg>' +
        '<span>No postcards yet. Wait for the station to drift over land, then save a dispatch. Everything stays in this browser.</span>' +
        '</div>';
      return;
    }

    els.archive.innerHTML = list.map(function (card) {
      var when = new Date(card.savedAt);
      var whenText = isNaN(when.getTime())
        ? 'Unknown date'
        : when.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      return '<article class="mini-card">' +
        '<button class="mini-remove" type="button" data-remove="' + esc(card.id) + '" aria-label="Delete postcard from ' + esc(card.name) + '">' +
        '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '</button>' +
        '<div class="mini-top">' +
        (card.flag ? '<img class="mini-flag" src="' + esc(card.flag) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
        '<div><p class="mini-name">' + esc(card.name) + '</p><p class="mini-date">' + esc(whenText) + '</p></div>' +
        '</div>' +
        '<div class="mini-stats"><span class="mini-temp">' + esc(card.temp) + '°</span><span class="mini-desc">' + esc(card.desc) + '</span></div>' +
        '<p class="mini-coords">' + fmtCoord(card.lat, 'N', 'S') + ' ' + fmtCoord(card.lng, 'E', 'W') +
        ' · ' + (card.visibility === 'daylight' ? 'day' : 'night') + '</p>' +
        '</article>';
    }).join('');

    Array.prototype.forEach.call(els.archive.querySelectorAll('.mini-flag'), function (image) {
      image.addEventListener('error', function () { image.style.display = 'none'; });
    });
  }

  function savePostcard() {
    if (!state.iss || !state.weather || !state.weather.current) {
      toast('Wait for a live forecast before saving.', 'warn');
      return;
    }

    var country = state.country ? state.country.country : null;
    var current = state.weather.current;
    var meta = WMO[current.weather_code] || ['Weather', 'cloudy'];
    var card = {
      id: 'pc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      savedAt: new Date().toISOString(),
      serial: state.serial,
      name: country
        ? country.name.common
        : (Array.isArray(state.countries) ? 'Open water' : 'Unknown ground'),
      flag: country && country.flags ? (country.flags.svg || country.flags.png || '') : '',
      region: country ? (country.subregion || country.region || 'Earth') : 'Earth',
      lat: Number(state.iss.latitude.toFixed(3)),
      lng: Number(state.iss.longitude.toFixed(3)),
      temp: Math.round(current.temperature_2m),
      desc: meta[0],
      kind: meta[1],
      isDay: !!current.is_day,
      altitude: Math.round(state.iss.altitude),
      velocity: Math.round(state.iss.velocity),
      visibility: state.iss.visibility
    };

    var list = readPostcards().filter(function (item) { return item.id !== card.id; });
    list.unshift(card);
    writePostcards(list);
    renderArchive();
    toast('Postcard saved to this device.', 'ok');
  }

  function removePostcard(id) {
    var list = readPostcards().filter(function (item) { return item.id !== id; });
    writePostcards(list);
    renderArchive();
    toast('Postcard removed.', 'warn');
  }

  function capture(force) {
    if (state.busy) return;
    state.busy = true;
    syncButtons();
    setStatus('loading', 'Fetching live orbit…');

    var cached = false;
    var problem = null;

    loadISS().then(function (issResult) {
      state.iss = issResult.data;
      cached = cached || issResult.cached;
      if (issResult.error) problem = issResult.error;

      state.serial = makeSerial(state.iss);
      updateReadouts();
      if (globe) globe.follow(state.iss.latitude, state.iss.longitude, state.iss.footprint);

      return Promise.all([
        loadCountries(force),
        loadWeather(state.iss.latitude, state.iss.longitude, force)
      ]);
    }).then(function (results) {
      var countriesResult = results[0];
      var weatherResult = results[1];

      state.countries = countriesResult.data;
      state.country = pickCountry(countriesResult.data, state.iss.latitude, state.iss.longitude);
      state.weather = weatherResult.data;

      cached = cached || countriesResult.cached || weatherResult.cached;
      problem = [countriesResult.error, weatherResult.error].filter(Boolean).reduce(function (pick, error) {
        if (!pick) return error;
        if (pick.status !== 429 && error.status === 429) return error;
        return pick;
      }, problem || null);

      renderPostcard();

      if (!navigator.onLine) {
        setStatus('offline', cached ? 'Offline · cached orbit' : 'Offline');
      } else if (problem && problem.status === 429) {
        setStatus('limited', 'Rate limited · showing cache');
      } else if (problem && cached) {
        setStatus('cached', 'Cached · ' + clock());
      } else if (problem) {
        setStatus('partial', 'Partial data · ' + clock());
      } else if (cached) {
        setStatus('cached', 'Cached · ' + clock());
      } else {
        setStatus('live', 'Live · ' + clock());
      }

      state.busy = false;
      syncButtons();
    }).catch(function () {
      state.busy = false;
      syncButtons();
      setStatus(navigator.onLine ? 'error' : 'offline', navigator.onLine ? 'Orbit data unavailable' : 'Offline · no cached orbit');
      renderUnavailable();
    });
  }

  function createGlobe(canvas) {
    if (!canvas) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var TAU = Math.PI * 2;
    var D2R = Math.PI / 180;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var W = 0;
    var H = 0;
    var dpr = 1;
    var stars = [];
    var raf = 0;
    var running = false;
    var lastTs = 0;
    var firstFollow = true;
    var footprintKm = 2200;
    var issPoint = null;
    var trail = [];
    var view = { lat: 18, lon: 0, tLat: 18, tLon: 0 };

    var LAND = [
      [
        [-168, 65], [-164, 70], [-150, 71], [-135, 70], [-125, 70], [-115, 69],
        [-100, 70], [-85, 73], [-75, 73], [-62, 66], [-55, 58], [-60, 50],
        [-66, 45], [-70, 42], [-75, 36], [-81, 26], [-83, 23], [-90, 29],
        [-97, 26], [-105, 22], [-110, 24], [-114, 30], [-120, 34], [-124, 40],
        [-124, 48], [-130, 54], [-140, 60], [-150, 60], [-160, 58], [-168, 65]
      ],
      [
        [-81, 8], [-76, 11], [-70, 12], [-62, 11], [-52, 5], [-44, -2],
        [-35, -6], [-38, -13], [-42, -22], [-48, -25], [-54, -34], [-62, -40],
        [-66, -46], [-70, -52], [-75, -50], [-74, -42], [-72, -32], [-71, -20],
        [-75, -14], [-80, -5], [-81, 8]
      ],
      [
        [-10, 36], [-9, 43], [-2, 48], [2, 51], [6, 53], [8, 57],
        [12, 55], [18, 55], [22, 60], [28, 65], [30, 70], [40, 70],
        [50, 70], [60, 72], [70, 73], [80, 74], [90, 75], [100, 76],
        [110, 74], [120, 73], [130, 72], [140, 71], [150, 70], [160, 69],
        [170, 68], [180, 66], [172, 60], [162, 58], [152, 58], [145, 52],
        [140, 48], [135, 44], [130, 42], [128, 38], [122, 34], [120, 30],
        [115, 24], [110, 20], [108, 14], [105, 9], [102, 4], [98, 8],
        [95, 14], [92, 21], [88, 22], [82, 18], [78, 10], [73, 16],
        [68, 22], [62, 25], [56, 27], [50, 30], [44, 37], [38, 38],
        [32, 37], [28, 40], [24, 38], [20, 42], [16, 40], [12, 45],
        [6, 43], [0, 40], [-6, 38], [-10, 36]
      ],
      [
        [-17, 15], [-16, 22], [-10, 27], [-4, 32], [4, 33], [10, 34],
        [18, 32], [24, 32], [32, 31], [35, 25], [38, 18], [43, 12],
        [51, 12], [45, 3], [42, -5], [40, -12], [36, -20], [33, -26],
        [27, -33], [19, -34], [14, -28], [12, -18], [9, -6], [5, 2],
        [-2, 5], [-8, 5], [-13, 9], [-17, 15]
      ],
      [
        [113, -22], [114, -27], [116, -32], [122, -34], [129, -32], [135, -34],
        [140, -38], [147, -38], [150, -35], [153, -28], [153, -25], [148, -20],
        [142, -11], [136, -12], [130, -11], [125, -14], [120, -18], [113, -22]
      ],
      [
        [-45, 60], [-38, 65], [-30, 70], [-22, 74], [-20, 80], [-35, 83],
        [-55, 82], [-62, 76], [-58, 68], [-52, 63], [-45, 60]
      ],
      [
        [-5, 50], [-3, 54], [-5, 58], [-2, 58], [1, 53], [1, 51], [-5, 50]
      ],
      [
        [43, -12], [50, -15], [49, -25], [45, -25], [43, -18], [43, -12]
      ],
      [
        [130, 31], [135, 34], [140, 36], [142, 40], [145, 44], [141, 45],
        [138, 37], [133, 34], [130, 31]
      ],
      [
        [172, -34], [178, -38], [174, -42], [170, -46], [166, -46], [170, -42], [172, -34]
      ]
    ];

    function resize() {
      var rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars();
      if (!running) draw(performance.now() / 1000);
    }

    function buildStars() {
      stars = [];
      var count = Math.max(40, Math.round(W * H / 5200));
      for (var i = 0; i < count; i += 1) {
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: Math.random() * 1.3 + 0.3,
          p: Math.random() * TAU,
          s: 0.5 + Math.random() * 1.5
        });
      }
    }

    function vec(lat, lon) {
      var la = lat * D2R;
      var lo = (lon - view.lon) * D2R;
      var cla = view.lat * D2R;
      var x = Math.cos(la) * Math.sin(lo);
      var y = Math.cos(cla) * Math.sin(la) - Math.sin(cla) * Math.cos(la) * Math.cos(lo);
      var z = Math.sin(cla) * Math.sin(la) + Math.cos(cla) * Math.cos(la) * Math.cos(lo);
      return { x: x, y: y, z: z };
    }

    function project(lat, lon, R, cx, cy) {
      var v = vec(lat, lon);
      return { x: cx + v.x * R, y: cy - v.y * R, z: v.z };
    }

    function clipPolygon(poly) {
      var pts = [];
      var i;
      for (i = 0; i < poly.length; i += 1) {
        pts.push(vec(poly[i][1], poly[i][0]));
      }
      var out = [];
      for (i = 0; i < pts.length; i += 1) {
        var a = pts[i];
        var b = pts[(i + 1) % pts.length];
        var aIn = a.z >= 0;
        var bIn = b.z >= 0;
        if (aIn) out.push(a);
        if (aIn !== bIn) {
          var t = a.z / (a.z - b.z);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: 0 });
        }
      }
      return out;
    }

    function drawStars(t) {
      ctx.save();
      for (var i = 0; i < stars.length; i += 1) {
        var s = stars[i];
        var alpha = reduce ? 0.5 : 0.35 + 0.35 * Math.sin(t * s.s + s.p);
        ctx.globalAlpha = Math.max(0.12, alpha);
        ctx.fillStyle = i % 9 === 0 ? '#ffb347' : '#cfe4f2';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawSphere(R, cx, cy) {
      var g = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.42, R * 0.1, cx, cy, R * 1.05);
      g.addColorStop(0, '#16324a');
      g.addColorStop(0.55, '#0c2236');
      g.addColorStop(1, '#050d18');
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TAU);
      ctx.strokeStyle = 'rgba(127,227,196,0.24)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    function drawGraticule(R, cx, cy) {
      ctx.save();
      ctx.strokeStyle = 'rgba(142,202,230,0.16)';
      ctx.lineWidth = 1;
      var lon;
      var lat;
      for (lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        var started = false;
        for (lat = -84; lat <= 84; lat += 3) {
          var p = project(lat, lon, R, cx, cy);
          if (p.z > 0) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }
      for (lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        started = false;
        for (lon = -180; lon <= 180; lon += 3) {
          var q = project(lat, lon, R, cx, cy);
          if (q.z > 0) {
            if (!started) { ctx.moveTo(q.x, q.y); started = true; } else { ctx.lineTo(q.x, q.y); }
          } else {
            started = false;
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawLand(R, cx, cy) {
      for (var p = 0; p < LAND.length; p += 1) {
        var poly = clipPolygon(LAND[p]);
        if (poly.length < 3) continue;
        ctx.beginPath();
        for (var i = 0; i < poly.length; i += 1) {
          var sx = cx + poly[i].x * R;
          var sy = cy - poly[i].y * R;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        var g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        g.addColorStop(0, 'rgba(63,143,119,0.72)');
        g.addColorStop(1, 'rgba(31,90,74,0.82)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(127,227,196,0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    function drawFootprint(R, cx, cy) {
      if (!issPoint) return;
      var angular = Math.min(Math.PI / 2, (footprintKm / 2) / 6371);
      var pts = [];
      for (var b = 0; b <= 360; b += 6) {
        var bearing = b * D2R;
        var lat1 = issPoint.lat * D2R;
        var lon1 = issPoint.lon * D2R;
        var lat2 = Math.asin(Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing));
        var lon2 = lon1 + Math.atan2(
          Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
          Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
        );
        pts.push(project(lat2 / D2R, lon2 / D2R, R, cx, cy));
      }
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255,179,71,0.55)';
      ctx.beginPath();
      var started = false;
      for (var i = 0; i < pts.length; i += 1) {
        var point = pts[i];
        if (point.z > 0) {
          if (!started) { ctx.moveTo(point.x, point.y); started = true; } else { ctx.lineTo(point.x, point.y); }
        } else {
          started = false;
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawTrail(R, cx, cy) {
      if (trail.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,107,94,0.8)';
      ctx.shadowBlur = 8;
      for (var i = 1; i < trail.length; i += 1) {
        var a = trail[i - 1];
        var b = trail[i];
        var pa = project(a.lat, a.lon, R, cx, cy);
        var pb = project(b.lat, b.lon, R, cx, cy);
        if (pa.z <= 0 || pb.z <= 0) continue;
        var ratio = i / trail.length;
        ctx.strokeStyle = 'rgba(255,107,94,' + (ratio * 0.85).toFixed(3) + ')';
        ctx.lineWidth = 1 + ratio * 2;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawMarker(R, cx, cy, t) {
      if (!issPoint) return;
      var p = project(issPoint.lat, issPoint.lon, R, cx, cy);
      if (p.z < 0) return;
      var pulse = reduce ? 0.6 : (t * 0.7) % 1;

      ctx.save();
      for (var i = 0; i < 2; i += 1) {
        var k = (pulse + i * 0.5) % 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10 + k * 26, 0, TAU);
        ctx.strokeStyle = 'rgba(255,179,71,' + (0.55 * (1 - k)).toFixed(3) + ')';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.shadowColor = 'rgba(255,179,71,0.9)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#ffb347';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.translate(p.x, p.y);
      ctx.rotate(-0.35);
      ctx.fillStyle = '#8ecae6';
      ctx.fillRect(-20, -4, 13, 8);
      ctx.fillRect(7, -4, 13, 8);
      ctx.fillStyle = '#f4ead6';
      ctx.fillRect(-5, -6, 10, 12);
      ctx.strokeStyle = 'rgba(7,11,20,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-5, -6, 10, 12);
      ctx.restore();
    }

    function draw(t) {
      if (!W || !H) return;
      ctx.clearRect(0, 0, W, H);
      drawStars(t);

      var cx = W / 2;
      var cy = H / 2;
      var R = Math.min(W, H) * 0.4;

      var atmo = ctx.createRadialGradient(cx, cy, R * 0.88, cx, cy, R * 1.22);
      atmo.addColorStop(0, 'rgba(127,227,196,0.12)');
      atmo.addColorStop(0.6, 'rgba(142,202,230,0.08)');
      atmo.addColorStop(1, 'rgba(127,227,196,0)');
      ctx.fillStyle = atmo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.22, 0, TAU);
      ctx.fill();

      drawSphere(R, cx, cy);
      drawGraticule(R, cx, cy);
      drawLand(R, cx, cy);
      drawFootprint(R, cx, cy);
      drawTrail(R, cx, cy);
      drawMarker(R, cx, cy, t);
    }

    function loop(ts) {
      if (!running) return;
      var t = ts / 1000;
      var dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
      lastTs = ts;
      var k = Math.min(1, dt * 3);
      view.lat += (view.tLat - view.lat) * k;
      var dLon = ((view.tLon - view.lon + 540) % 360) - 180;
      view.lon += dLon * k;
      draw(t);
      raf = requestAnimationFrame(loop);
    }

    function start() {
      if (reduce) {
        draw(0);
        return;
      }
      if (running) return;
      running = true;
      lastTs = 0;
      raf = requestAnimationFrame(loop);
    }

    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function follow(lat, lon, footprint) {
      view.tLat = Math.max(-68, Math.min(68, lat));
      view.tLon = lon;
      issPoint = { lat: lat, lon: lon };
      if (typeof footprint === 'number' && footprint > 0) footprintKm = footprint;

      if (firstFollow) {
        view.lat = view.tLat;
        view.lon = view.tLon;
        firstFollow = false;
      }

      var last = trail[trail.length - 1];
      var moved = !last ||
        Math.abs(last.lat - lat) > 0.03 ||
        Math.abs(((last.lon - lon + 540) % 360) - 180) > 0.03 ||
        Date.now() - last.t > 20000;

      if (moved) {
        trail.push({ lat: lat, lon: lon, t: Date.now() });
        if (trail.length > 70) trail.shift();
      }

      if (reduce) draw(0);
    }

    if (window.ResizeObserver) {
      var observer = new ResizeObserver(function () { resize(); });
      observer.observe(canvas.parentElement || canvas);
    } else {
      window.addEventListener('resize', resize);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });

    requestAnimationFrame(resize);

    return {
      start: start,
      stop: stop,
      follow: follow
    };
  }

  function init() {
    globe = createGlobe(els.canvas);
    if (globe) globe.start();

    if (els.refresh) {
      els.refresh.addEventListener('click', function () { capture(true); });
    }
    if (els.newWeather) {
      els.newWeather.addEventListener('click', function () { capture(true); });
    }
    if (els.save) {
      els.save.addEventListener('click', savePostcard);
    }
    if (els.archive) {
      els.archive.addEventListener('click', function (event) {
        var button = event.target.closest('[data-remove]');
        if (!button) return;
        removePostcard(button.getAttribute('data-remove'));
      });
    }

    window.addEventListener('online', function () {
      toast('Back online — refreshing.', 'ok');
      capture(true);
    });
    window.addEventListener('offline', function () {
      setStatus('offline', 'Offline · using cached data');
    });

    renderArchive();
    syncButtons();
    capture(true);

    state.timer = setInterval(function () {
      if (!document.hidden) capture(false);
    }, POLL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
