'use strict';

(() => {
  const ui = id => document.getElementById(id);
  const a = Astronomy;
  const m = skyMath;
  const ns = 'http://www.w3.org/2000/svg';
  const display = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
  const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
  const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short', year: 'numeric' });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Gerätezeit';
  const directions = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
  const tracking = ['--sun', '--moon', '--planet'];
  const controls = ['sky-lat', 'sky-lon', 'sky-date', 'sky-time'];
  const map = ui('shadow-map');
  const scene = ui('sky-scene');
  const video = ui('sky-video');
  const canvas = ui('sky-canvas');
  let mode = 'sky-path';
  let active = false;
  let liveTime = true;
  let chosenInstant;
  let source = 'Beispielort Berlin';
  let data;
  let chartKey;
  let calendarKey;
  let calendar = [];
  let mapsEnabled = false;
  let tilesKey;
  let mapGeometry;
  let compass = false;
  let sensor;
  let stream;
  let cameraRequest = 0;
  let openingCamera = false;
  let catalog;
  let catalogRequest;
  let starKey;
  let stars = [];
  let bodyKey;
  let skyBodies = [];
  let compassPositions = [];
  let frame = 0;

  function numeric(value) {
    const string = value.trim();
    return /^[-+]?\d+(?:[.,]\d+)?$/.test(string) ? Number(string.replace(',', '.')) : NaN;
  }

  function bearing(value) {
    return directions[Math.round(value / 45) % 8] + ' · ' + display.format(value) + '°';
  }

  function html(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function svg(tag, attributes = {}, text) {
    const element = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  const pad = number => String(number).padStart(2, '0');
  function setMoment(moment, live = false) {
    liveTime = live;
    chosenInstant = live ? undefined : moment;
    ui('sky-date').value = [moment.getFullYear(), pad(moment.getMonth() + 1), pad(moment.getDate())].join('-');
    ui('sky-time').value = pad(moment.getHours()) + ':' + pad(moment.getMinutes());
  }

  function setNow() {
    setMoment(new Date(), true);
  }

  function readLocation() {
    const latitude = numeric(ui('sky-lat').value), longitude = numeric(ui('sky-lon').value);
    const date = ui('sky-date').value, time = ui('sky-time').value;
    const moment = chosenInstant ?? (date && time ? new Date(date + 'T' + time) : null);
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
      throw new Error('Breitengrad zwischen −90 und 90 und Längengrad zwischen −180 und 180 eingeben.');
    }
    const year = Number(date.slice(0, 4));
    if (!moment || Number.isNaN(+moment) || year < 1900 || year > 2099) {
      throw new Error('Gültige Aufnahmezeit zwischen 1900 und 2099 eingeben.');
    }
    if (!liveTime && pad(moment.getHours()) + ':' + pad(moment.getMinutes()) !== time) {
      throw new Error('Diese Uhrzeit existiert an diesem Tag in deiner Gerätezeitzone nicht.');
    }
    return { place: new a.Observer(latitude, longitude, 0), moment };
  }

  function selectedBodies() {
    return ['Sun', 'Moon', ui('sky-planet').value].filter(Boolean);
  }

  function renderPath() {
    const { moment, place } = data;
    const list = selectedBodies();
    const [start, end] = m.dayRange(moment);
    const current = list.map(body => m.position(body, moment, place));
    compassPositions = current.slice(0, 2);
    ui('sky-positions').replaceChildren(...list.map((body, index) => {
      const spot = current[index];
      const card = html('article', undefined, 'sky-position');
      card.append(html('h2', m.bodies.get(body)), html('strong', display.format(spot.altitude) + '° Höhe'),
        html('small', bearing(spot.azimuth) + (spot.altitude < 0 ? ' · unter Horizont' : '')));
      if (body === 'Moon') {
        const angle = a.MoonPhase(moment);
        const phase = ['Neumond', 'Zunehmende Sichel', 'Erstes Viertel', 'Zunehmender Mond',
          'Vollmond', 'Abnehmender Mond', 'Letztes Viertel', 'Abnehmende Sichel'][Math.round(angle / 45) % 8];
        card.append(html('small', phase + ' · ' + Math.round(100 * a.Illumination('Moon', moment).phase_fraction) + ' % beleuchtet'));
      }
      return card;
    }));
    const key = [Number(start), place.latitude, place.longitude, ...list].join('/');
    if (key !== chartKey) {
      chartKey = key;
      renderChart(list, start, end, place);
      ui('sky-times').replaceChildren(...list.map(body => {
        const times = m.dailyEvents(body, start, end, place);
        const row = html('div', undefined, 'sky-time-row');
        row.append(html('strong', m.bodies.get(body)));
        for (const [label, time] of [['Aufgang', times.rise], ['Höchststand', times.transit], ['Untergang', times.set]]) {
          const cell = html('span');
          cell.append(html('small', label), html('span', time ? clock.format(time) : '–'));
          row.append(cell);
        }
        return row;
      }));
      renderWindows(m.lightWindows(start, end, place), end);
      ui('sky-twilight').textContent = [[-6, 'Bürgerliche'], [-12, 'Nautische'], [-18, 'Astronomische']]
        .map(([alt, name]) => name + ' Dämmerung ' + m.twilight(start, end, place, alt).map(time => time ? clock.format(time) : '–').join(' / '))
        .join(' · ');
    }
    ui('sky-scrub').max = Math.round((end - start) / 60000) - 1;
    ui('sky-scrub').value = Math.floor((moment - start) / 60000);
    ui('sky-scrub-label').textContent = clock.format(moment);
    ui('sky-scrub').setAttribute('aria-valuetext', clock.format(moment));
    const x = 56 + 562 * ((moment - start) / (end - start));
    ui('sky-plot').querySelector('[data-moment]').setAttribute('transform', 'translate(' + x + ',0)');
    renderCompass();
  }

  function renderWindows(windows, end) {
    const labels = [['golden', 'Goldene Stunde'], ['blue', 'Blaue Stunde'], ['dark', 'Dunkel ohne Mond'], ['milky', 'Milchstraßenzentrum']];
    ui('sky-windows').replaceChildren(...labels.map(([key, title]) => {
      const row = html('div', undefined, 'window-row');
      row.append(html('strong', title));
      const times = html('div', undefined, 'window-times');
      for (const [from, to] of windows[key]) {
        const button = html('button', clock.format(from) + '–' + (to === +end ? '24:00' : clock.format(to)));
        button.type = 'button';
        button.setAttribute('aria-label', title + ' um ' + button.textContent + ' planen');
        button.addEventListener('click', () => {
          setMoment(new Date(Math.floor((from + to) / 120000) * 60000));
          render();
        });
        times.append(button);
      }
      if (!times.childElementCount) times.append(html('small', 'Kein Zeitfenster'));
      row.append(times);
      return row;
    }));
  }

  function renderChart(bodies, start, end, place) {
    const plot = ui('sky-plot');
    const y = altitude => 109 - altitude * 1.02;
    const nodes = [];
    for (const altitude of [-90, -45, 0, 45, 90]) {
      const lineY = y(altitude);
      nodes.push(svg('line', { x1: 56, y1: lineY, x2: 618, y2: lineY,
        stroke: altitude === 0 ? 'var(--horizon)' : 'var(--line)', 'stroke-width': altitude === 0 ? 2 : 1 }));
      nodes.push(svg('text', { x: 48, y: lineY + 6, 'text-anchor': 'end' }, altitude + '°'));
    }
    for (const hour of [0, 6, 12, 18, 24]) {
      const sample = new Date(start);
      sample.setHours(hour, 0, 0, 0);
      const x = 56 + 562 * ((sample - start) / (end - start));
      nodes.push(svg('text', { x, y: 233, 'text-anchor': 'middle' }, pad(hour)));
    }
    for (const [index, body] of bodies.entries()) {
      const points = [];
      for (let i = 0; i <= 144; i++) {
        const sample = new Date(+start + (+end - +start) * i / 144);
        const spot = m.position(body, sample, place);
        points.push((56 + i * 562 / 144).toFixed(1) + ',' + y(spot.altitude).toFixed(1));
      }
      nodes.push(svg('polyline', { points: points.join(' '), fill: 'none', stroke: 'var(' + tracking[index] + ')', 'stroke-width': 3 }));
    }
    nodes.push(svg('line', { 'data-moment': '', x1: 0, x2: 0, y1: 14, y2: 201, stroke: 'var(--text)', 'stroke-width': 2, 'stroke-dasharray': '4 5' }));
    plot.replaceChildren(...nodes);
    ui('sky-legend').replaceChildren(...bodies.map((body, index) => {
      const item = html('span', m.bodies.get(body));
      item.style.setProperty('--track', 'var(' + tracking[index] + ')');
      return item;
    }));
  }

  function renderCompass() {
    const note = ui('sky-compass-status');
    if (!compass) return;
    if (!sensor) {
      note.textContent = 'Warte auf den Kompass. Das Gerät kurz bewegen.';
      return;
    }
    const relative = azimuth => {
      const delta = m.wrap(azimuth - sensor.heading + 180) - 180;
      return Math.abs(delta) < 3 ? 'geradeaus' : display.format(Math.abs(delta)) + '° ' + (delta < 0 ? 'links' : 'rechts');
    };
    if (compassPositions.length === 2) note.textContent = 'Kompass ' + bearing(sensor.heading) + ' · Sonne ' +
      relative(compassPositions[0].azimuth) + ' · Mond ' + relative(compassPositions[1].azimuth);
  }

  function renderShadow() {
    const { place, moment } = data;
    const width = map.clientWidth, height = map.clientHeight;
    if (!width || !height) return;
    const sun = m.position('Sun', moment, place);
    const objectHeight = numeric(ui('shadow-height').value);
    const valid = objectHeight > 0 && objectHeight <= 10000;
    const result = valid ? m.shadow(sun.azimuth, sun.altitude, objectHeight) : null;
    const hasMap = mapsEnabled && Math.abs(place.latitude) < 85;
    map.dataset.map = String(hasMap);
    ui('shadow-credit').hidden = !hasMap;
    ui('shadow-basemap').setAttribute('aria-pressed', String(mapsEnabled));
    ui('shadow-basemap').textContent = mapsEnabled ? 'Karte ausblenden' : 'Karte von OpenStreetMap laden';
    if (mapsEnabled && !hasMap) {
      ui('shadow-hint').textContent = 'Für diese Breite ist die Kartenansicht nicht verfügbar. Das Ortsraster bleibt aktiv.';
    } else {
      ui('shadow-hint').textContent = hasMap ? 'Tippe auf die Karte, um den Aufnahmeort zu verschieben.' :
        'Das Ortsraster funktioniert offline. Optional kannst du die Karte laden und durch Antippen einen Ort wählen.';
    }
    const zoom = Number(ui('shadow-zoom').value);
    const center = m.mercator(place.latitude, place.longitude, zoom);
    mapGeometry = hasMap ? { zoom, x: center[0] - width / 2, y: center[1] - height / 2 } : null;
    renderTiles(mapGeometry, width, height);

    const overlay = ui('shadow-overlay');
    overlay.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    const cx = width / 2, cy = height / 2;
    const nodes = [
      svg('text', { x: cx, y: 22, fill: 'var(--text)', 'text-anchor': 'middle', 'font-size': 14 }, 'N'),
      svg('circle', { cx, cy, r: 6, fill: 'var(--panel)', stroke: 'var(--text)', 'stroke-width': 2 })
    ];
    const addArrow = (x, y, color, dashed) => {
      const angle = Math.atan2(y - cy, x - cx);
      const max = Math.min((cx - 15) / Math.max(0.001, Math.abs(Math.cos(angle))), (cy - 28) / Math.max(0.001, Math.abs(Math.sin(angle))));
      const length = Math.min(max, Math.hypot(x - cx, y - cy));
      if (length < 7) return;
      const ex = cx + Math.cos(angle) * length, ey = cy + Math.sin(angle) * length;
      nodes.unshift(svg('line', { x1: cx, y1: cy, x2: ex, y2: ey, stroke: color, 'stroke-width': 3,
        'stroke-dasharray': dashed ? '5 5' : 'none' }));
      nodes.push(svg('path', { d: 'M -10 -5 L 0 0 L -10 5', transform: 'translate(' + ex + ' ' + ey + ') rotate(' + angle * 180 / Math.PI + ')',
        fill: 'none', stroke: color, 'stroke-width': 3 }));
    };
    if (sun.altitude > 0) {
      const azimuth = sun.azimuth * Math.PI / 180;
      addArrow(cx + Math.sin(azimuth) * 55, cy - Math.cos(azimuth) * 55, 'var(--sun)', true);
    }
    if (result) {
      const angle = result.bearing * Math.PI / 180;
      if (hasMap) {
        const endpoint = m.mercator(...m.destination(place.latitude, place.longitude, result.bearing, Math.min(1e6, result.length)), zoom);
        const world = 256 * 2 ** zoom;
        const dx = (endpoint[0] - center[0] + world * 1.5) % world - world / 2;
        addArrow(cx + dx, cy + endpoint[1] - center[1], 'var(--accent)', false);
      } else {
        const reach = 40 + Math.min(115, 27 * Math.log1p(result.length));
        addArrow(cx + Math.sin(angle) * reach, cy - Math.cos(angle) * reach, 'var(--accent)', false);
      }
    }
    overlay.replaceChildren(...nodes);
    ui('shadow-result').textContent = !valid ? 'Objekthöhe größer als 0 und höchstens 10.000 m eingeben.' :
      !result ? 'Die Sonne steht unter dem Horizont. Es fällt kein direkter Sonnenschatten.' :
        'Schatten ' + bearing(result.bearing) + ' · ' +
        (result.length >= 1000 ? display.format(result.length / 1000) + ' km' : display.format(result.length) + ' m') +
        ' · Sonne ' + bearing(sun.azimuth);
  }

  function renderTiles(geometry, width, height) {
    const holder = ui('shadow-tiles');
    const key = geometry ? [geometry.zoom, geometry.x, geometry.y, width, height].join('/') : '';
    if (key === tilesKey) return;
    tilesKey = key;
    holder.replaceChildren();
    if (!geometry) return;
    const { zoom, x, y } = geometry;
    const count = 2 ** zoom;
    let hint = ui('shadow-hint');
    for (let ty = Math.floor(y / 256); ty * 256 < y + height; ty++) {
      if (ty < 0 || ty >= count) continue;
      for (let tx = Math.floor(x / 256); tx * 256 < x + width; tx++) {
        const tile = html('img');
        tile.alt = '';
        tile.style.left = tx * 256 - x + 'px';
        tile.style.top = ty * 256 - y + 'px';
        tile.addEventListener('error', () => {
          if (tilesKey === key) hint.textContent = 'Kartenkacheln konnten nicht vollständig geladen werden. Die Schattenberechnung bleibt verfügbar.';
          tile.hidden = true;
        });
        tile.src = 'https://tile.openstreetmap.org/' + zoom + '/' + ((tx % count + count) % count) + '/' + ty + '.png';
        holder.append(tile);
      }
    }
  }

  function renderCalendar() {
    const { moment, place } = data;
    const period = Number(ui('sky-period').value);
    const filter = ui('sky-event-filter').value;
    const key = [+moment, period, place.latitude, place.longitude].join('/');
    if (calendarKey !== key) {
      calendar = m.upcoming(moment, period, place);
      calendarKey = key;
    }
    const entries = calendar.filter(event => !filter || event.type === filter);
    ui('sky-events').replaceChildren(...entries.map(event => {
      const row = html('div', undefined, 'sky-event');
      const body = html('div');
      const date = html('time', shortDate.format(event.date) + ' · ' + clock.format(event.date));
      date.dateTime = event.date.toISOString();
      body.append(html('strong', event.title), html('small', event.detail || event.type));
      const jump = html('button', 'Planen');
      jump.type = 'button';
      jump.setAttribute('aria-label', event.title + ' am ' + shortDate.format(event.date) + ' planen');
      jump.addEventListener('click', () => {
        setMoment(event.date);
        selectMode('sky-path');
        ui('sky-path').scrollIntoView({ block: 'start' });
      });
      const timing = html('div', undefined, 'event-timing');
      timing.append(date, jump);
      row.append(body, timing);
      return row;
    }));
    if (!entries.length) ui('sky-events').append(html('p', 'Keine passenden Ereignisse in diesem Zeitraum.'));
  }

  function requestScene() {
    if (!active || mode !== 'sky-ar' || frame) return;
    frame = requestAnimationFrame(() => { frame = 0; drawScene(); });
  }

  async function loadCatalog() {
    if (catalog) return catalog;
    catalogRequest ??= fetch('./constellations.json').then(response => {
      if (!response.ok) throw new Error('Sternbilddaten fehlen.');
      return response.json();
    });
    try {
      catalog = await catalogRequest;
      return catalog;
    } catch (error) {
      catalogRequest = null;
      throw error;
    }
  }

  async function prepareStars() {
    try { await loadCatalog(); requestScene(); }
    catch { ui('sky-ar-status').textContent = 'Sternbilddaten konnten nicht geladen werden. Tippe auf einen anderen Reiter und öffne die Ansicht erneut.'; }
  }

  function drawScene() {
    if (!data || !active || mode !== 'sky-ar') return;
    const { moment, place } = data;
    const usingSensors = Boolean(stream && sensor);
    if (usingSensors && matchMedia('(orientation: landscape)').matches) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * pixelRatio) || canvas.height !== Math.round(height * pixelRatio)) {
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const colors = getComputedStyle(document.documentElement);
    const color = key => colors.getPropertyValue(key).trim();
    const az = Number(ui('sky-az').value), alt = Number(ui('sky-alt').value);
    const calibration = Number(ui('sky-cal').value), fov = Number(ui('sky-fov').value);
    ui('sky-az-label').textContent = bearing(az);
    ui('sky-alt-label').textContent = alt + '°';
    ui('sky-cal-label').textContent = calibration + '°';
    ui('sky-fov-label').textContent = fov + '°';
    const basis = usingSensors ? m.deviceBasis(sensor.heading + calibration, sensor.beta, sensor.gamma) : m.viewBasis(az, alt);
    const focal = width / (2 * Math.tan((stream ? fov : 90) * Math.PI / 360));
    const project = vector => m.project(vector, basis, focal, width, height);
    const inBounds = (point, margin = 0) => point && point[0] >= margin && point[0] <= width - margin &&
      point[1] >= margin && point[1] <= height - margin;
    const key = [+moment, place.latitude, place.longitude].join('/');
    if (catalog && key !== starKey) {
      stars = m.constellationView(catalog, moment, place);
      starKey = key;
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = color('--horizon');
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    for (let deg = 0; deg < 360; deg += 4) {
      const x = project(m.direction(deg, 0)), y = project(m.direction(deg + 4, 0));
      if (x && y && (inBounds(x) || inBounds(y))) { ctx.moveTo(...x); ctx.lineTo(...y); }
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = color('--moon');
    ctx.fillStyle = color('--moon');
    ctx.font = '12px system-ui, sans-serif';
    const labels = [];
    for (const constellation of stars) {
      const points = [];
      ctx.beginPath();
      for (const track of constellation.paths) {
        let last = null;
        for (const node of track) {
          const point = node.altitude >= -0.5 ? project(node.vector) : null;
          if (last && point && (inBounds(last) || inBounds(point))) { ctx.moveTo(...last); ctx.lineTo(...point); }
          if (inBounds(point, 5)) points.push(point);
          last = point;
        }
      }
      ctx.stroke();
      for (const point of points) {
        ctx.beginPath(); ctx.arc(...point, 1.65, 0, Math.PI * 2); ctx.fill();
      }
      if (points.length < 2) continue;
      const center = points.reduce(([x, y], point) => [x + point[0] / points.length, y + point[1] / points.length], [0, 0]);
      const textWidth = ctx.measureText(constellation.name).width;
      const textX = Math.max(4, Math.min(width - textWidth - 4, center[0] - textWidth / 2));
      const textY = Math.max(15, center[1] - 7);
      if (labels.some(([lx, ly, lw]) => Math.abs(ly - textY) < 16 && textX < lx + lw + 5 && textX + textWidth > lx - 5)) continue;
      labels.push([textX, textY, textWidth]);
      paintLabel(ctx, constellation.name, textX, textY, color('--moon'), color('--bg'));
      ctx.strokeStyle = color('--moon');
    }
    if (key !== bodyKey) {
      skyBodies = [...m.bodies].map(([body, name]) => [body, name, m.position(body, moment, place)]);
      const center = m.galacticCenter(moment, place);
      if (m.position('Sun', moment, place).altitude < -6) skyBodies.push(['Galactic', 'Milchstraßenzentrum', center]);
      bodyKey = key;
    }
    for (const [body, name, position] of skyBodies) {
      if (position.altitude < 0) continue;
      const point = project(m.direction(position.azimuth, position.altitude));
      if (!inBounds(point, 8)) continue;
      const tint = color(body === 'Sun' ? '--sun' : body === 'Moon' ? '--moon' : '--planet');
      ctx.fillStyle = tint;
      ctx.beginPath(); ctx.arc(...point, body === 'Sun' || body === 'Moon' ? 5 : 3, 0, Math.PI * 2); ctx.fill();
      paintLabel(ctx, name, Math.max(4, Math.min(width - ctx.measureText(name).width - 4, point[0] + 8)),
        Math.max(14, point[1] - 5), tint, color('--bg'));
    }
    ctx.strokeStyle = color('--accent');
    ctx.beginPath();
    ctx.moveTo(width / 2 - 7, height / 2); ctx.lineTo(width / 2 + 7, height / 2);
    ctx.moveTo(width / 2, height / 2 - 7); ctx.lineTo(width / 2, height / 2 + 7);
    ctx.stroke();
  }

  function paintLabel(ctx, text, x, y, tint, outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = tint;
    ctx.fillText(text, x, y);
    ctx.lineWidth = 1;
  }

  function render() {
    if (!active) return;
    try {
      data = readLocation();
    } catch (error) {
      data = null;
      ui('sky-content').hidden = true;
      ui('sky-error').textContent = error.message;
      stopCamera();
      return;
    }
    ui('sky-error').textContent = '';
    ui('sky-content').hidden = false;
    ui('sky-where').textContent = source + ' · ' + zone;
    try {
      if (mode === 'sky-path') renderPath();
      if (mode === 'sky-shadow') renderShadow();
      if (mode === 'sky-calendar') renderCalendar();
      if (mode === 'sky-ar') requestScene();
    } catch (error) {
      console.error(error);
      ui('sky-error').textContent = 'Diese Himmelsansicht konnte für die gewählten Daten nicht berechnet werden.';
    }
  }

  function enableMotion() {
    if (typeof DeviceOrientationEvent === 'undefined') return Promise.resolve(false);
    return typeof DeviceOrientationEvent.requestPermission === 'function'
      ? DeviceOrientationEvent.requestPermission().then(value => value === 'granted')
      : Promise.resolve(true);
  }

  function onOrientation(event) {
    if (!active || !(compass || stream || openingCamera)) return;
    const heading = Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading >= 0
      ? event.webkitCompassHeading : event.absolute && Number.isFinite(event.alpha) ? m.wrap(360 - event.alpha) : null;
    if (heading === null || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    sensor = { heading, beta: event.beta, gamma: event.gamma };
    if (data && mode === 'sky-path') renderCompass();
    if (stream) {
      const landscape = matchMedia('(orientation: landscape)').matches;
      ui('sky-ar-status').textContent = landscape ? 'iPhone für die Überlagerung hochkant halten.' : 'Kamera-AR · Kompass ' + bearing(heading);
      ui('sky-manual').hidden = true;
      if (!landscape) requestScene();
      else canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function stopCompass() {
    compass = false;
    ui('sky-compass').setAttribute('aria-pressed', 'false');
    ui('sky-compass').textContent = 'Kompass aktivieren';
    ui('sky-compass-status').textContent = '';
  }

  function stopCamera() {
    cameraRequest += 1;
    openingCamera = false;
    if (stream) for (const track of stream.getTracks()) track.stop();
    stream = undefined;
    sensor = undefined;
    video.srcObject = null;
    video.hidden = true;
    scene.classList.remove('live');
    ui('sky-camera').disabled = false;
    ui('sky-camera').setAttribute('aria-pressed', 'false');
    ui('sky-camera').textContent = 'Kamera-AR starten';
    ui('sky-ar-status').textContent = 'Manuelle Himmelsansicht';
    ui('sky-manual').hidden = false;
    ui('sky-calibration').hidden = true;
    requestScene();
  }

  async function toggleCamera() {
    if (stream) { stopCamera(); return; }
    if (!navigator.mediaDevices?.getUserMedia) {
      ui('sky-ar-status').textContent = 'Kamera-AR benötigt eine Browseransicht mit Kameraunterstützung. Die manuelle Ansicht bleibt verfügbar.';
      return;
    }
    const token = ++cameraRequest;
    ui('sky-camera').disabled = true;
    openingCamera = true;
    sensor = undefined;
    try {
      const allowed = await enableMotion();
      if (token !== cameraRequest) return;
      if (!allowed) {
        stopCamera();
        ui('sky-ar-status').textContent = 'Keine Bewegungsfreigabe. Die manuelle Ansicht bleibt verfügbar.';
        return;
      }
      const media = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
      if (token !== cameraRequest) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      stream = media;
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      if (token !== cameraRequest) return;
      scene.classList.add('live');
      ui('sky-camera').setAttribute('aria-pressed', 'true');
      ui('sky-camera').textContent = 'Kamera-AR beenden';
      ui('sky-calibration').hidden = false;
      ui('sky-ar-status').textContent = sensor ? 'Kamera-AR · Kompass ' + bearing(sensor.heading) : 'Warte auf den Kompass. Die Regler bleiben verfügbar.';
      ui('sky-manual').hidden = Boolean(sensor);
      requestScene();
    } catch (error) {
      if (token !== cameraRequest) return;
      stopCamera();
      ui('sky-ar-status').textContent = error.name === 'NotAllowedError' ? 'Kamerazugriff abgelehnt. Die manuelle Ansicht bleibt verfügbar.' :
        'Kamera oder Bewegungssensor konnten nicht gestartet werden. Die manuelle Ansicht bleibt verfügbar.';
    } finally {
      if (token === cameraRequest) {
        openingCamera = false;
        ui('sky-camera').disabled = false;
      }
    }
  }

  function setLocation(lat, lon, label) {
    ui('sky-lat').value = lat.toFixed(5).replace('.', ',');
    ui('sky-lon').value = lon.toFixed(5).replace('.', ',');
    source = label;
    render();
  }

  // The planner uses its own database so inventory backups keep their existing format.
  const planForm = ui('shot-form');
  let plansDb;
  let planEditing;
  let planBusy = false;
  let planRead = 0;

  function openPlans() {
    plansDb ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName + '-plans', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('shots', { keyPath: 'id' });
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    }).catch(error => { plansDb = undefined; throw error; });
    return plansDb;
  }

  async function planRequest(mode, operation) {
    const database = await openPlans();
    return new Promise((resolve, reject) => {
      const tx = database.transaction('shots', mode);
      const request = operation(tx.objectStore('shots'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  function resetPlanEditor() {
    planEditing = undefined;
    planForm.reset();
    ui('shot-save').textContent = 'Aktuelle Planung speichern';
    ui('shot-cancel').hidden = true;
  }

  function usePlan(plan) {
    setMoment(new Date(plan.instant));
    setLocation(plan.lat, plan.lon, plan.title);
  }

  async function changePlan(operation, message) {
    if (planBusy) return false;
    planBusy = true;
    ui('shot-save').disabled = true;
    try {
      await planRequest('readwrite', operation);
      ui('shot-status').textContent = message;
      return true;
    } catch {
      ui('shot-status').textContent = 'Die Änderung konnte nicht gespeichert werden.';
      return false;
    } finally {
      planBusy = false;
      ui('shot-save').disabled = false;
    }
  }

  function planButton(label, action) {
    const button = html('button', label, 'secondary');
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  async function refreshPlans() {
    const token = ++planRead;
    try {
      const plans = await planRequest('readonly', store => store.getAll());
      if (token !== planRead) return;
      plans.sort((a, b) => a.instant.localeCompare(b.instant) || a.title.localeCompare(b.title, 'de'));
      ui('shot-count').textContent = plans.length + (plans.length === 1 ? ' Plan' : ' Pläne');
      ui('shot-list').replaceChildren(...plans.map(plan => {
        const card = html('article', undefined, 'shot-card');
        const date = new Date(plan.instant);
        const description = shortDate.format(date) + ' · ' + clock.format(date) + ' · ' +
          plan.lat.toLocaleString('de-DE', { maximumFractionDigits: 4 }) + '°, ' +
          plan.lon.toLocaleString('de-DE', { maximumFractionDigits: 4 }) + '°';
        card.append(html('strong', plan.title), html('p', description));
        if (plan.note) card.append(html('p', plan.note));
        const actions = html('div', undefined, 'actions');
        actions.append(
          planButton('Öffnen', () => {
            resetPlanEditor();
            usePlan(plan);
            ui('shot-status').textContent = 'Plan geladen.';
            ui('shot-plans').open = false;
            ui('shot-plans').querySelector('summary').focus();
          }),
          planButton('Bearbeiten', () => {
            usePlan(plan);
            planEditing = plan.id;
            planForm.elements.title.value = plan.title;
            planForm.elements.note.value = plan.note;
            ui('shot-save').textContent = 'Änderungen speichern';
            ui('shot-cancel').hidden = false;
            planForm.elements.title.focus();
          }),
          planButton('Löschen', async () => {
            if (!confirm('Aufnahmeplan „' + plan.title + '“ löschen?')) return;
            if (await changePlan(store => store.delete(plan.id), 'Plan gelöscht.')) {
              if (planEditing === plan.id) resetPlanEditor();
              await refreshPlans();
            }
          })
        );
        card.append(actions);
        return card;
      }));
      if (!plans.length) ui('shot-list').append(html('p', 'Keine gespeicherten Aufnahmepläne.', 'sky-note'));
    } catch {
      ui('shot-status').textContent = 'Aufnahmepläne konnten nicht geladen werden.';
    }
  }

  planForm.addEventListener('submit', async event => {
    event.preventDefault();
    const title = planForm.elements.title.value.trim();
    const note = planForm.elements.note.value.trim();
    if (!title) {
      ui('shot-status').textContent = 'Gib dem Plan einen Namen.';
      return;
    }
    let planning;
    try { planning = readLocation(); }
    catch (error) {
      ui('shot-status').textContent = error.message;
      return;
    }
    const plan = {
      id: planEditing || crypto.randomUUID(), title, note, instant: planning.moment.toISOString(),
      lat: planning.place.latitude, lon: planning.place.longitude
    };
    if (await changePlan(store => store.put(plan), planEditing ? 'Änderungen gespeichert.' : 'Aufnahmeplan gespeichert.')) {
      resetPlanEditor();
      await refreshPlans();
    }
  });
  ui('shot-cancel').addEventListener('click', resetPlanEditor);
  ui('shot-plans').addEventListener('toggle', () => { if (ui('shot-plans').open) refreshPlans(); });

  for (const [body, name] of m.planets) ui('sky-planet').add(new Option(name, body));
  setNow();
  document.addEventListener('framekit:view', event => {
    active = event.detail === 'sky-view';
    if (!active) { stopCamera(); stopCompass(); return; }
    if (liveTime) setNow();
    render();
    if (mode === 'sky-ar') prepareStars();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (stream || openingCamera)) stopCamera();
    else if (!document.hidden && active) {
      if (liveTime) setNow();
      render();
    }
  });
  window.addEventListener('pagehide', () => { if (stream || openingCamera) stopCamera(); });
  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('deviceorientationabsolute', onOrientation);
  setInterval(() => {
    if (!active || document.hidden || !liveTime || mode === 'sky-calendar') return;
    setNow();
    render();
  }, 30000);

  for (const id of controls) ui(id).addEventListener('change', () => {
    if (id === 'sky-date' || id === 'sky-time') {
      liveTime = false;
      chosenInstant = undefined;
    }
    else source = 'Manuell gewählter Ort';
    render();
  });
  ui('sky-now').addEventListener('click', () => { setNow(); render(); });
  ui('sky-gps').addEventListener('click', () => {
    const button = ui('sky-gps');
    if (!navigator.geolocation) { ui('sky-error').textContent = 'GPS ist hier nicht verfügbar. Du kannst Koordinaten eingeben.'; return; }
    button.disabled = true;
    ui('sky-where').textContent = 'Standort wird ermittelt …';
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      button.disabled = false;
      setLocation(coords.latitude, coords.longitude, 'GPS · etwa ' + Math.round(coords.accuracy) + ' m Genauigkeit');
    }, () => {
      button.disabled = false;
      ui('sky-where').textContent = source + ' · ' + zone;
      ui('sky-error').textContent = 'Standort nicht verfügbar. Koordinaten lassen sich manuell eingeben.';
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  });
  function selectMode(next) {
    if (mode === next) { render(); return; }
    if (mode === 'sky-ar') stopCamera();
    if (mode === 'sky-path') stopCompass();
    mode = next;
    for (const entry of ui('sky-modes').children) entry.setAttribute('aria-pressed', String(entry.dataset.sky === mode));
    for (const pane of document.querySelectorAll('.sky-pane')) pane.hidden = pane.id !== mode;
    if (liveTime) setNow();
    render();
    if (mode === 'sky-ar') prepareStars();
  }
  ui('sky-modes').addEventListener('click', event => {
    const button = event.target.closest('[data-sky]');
    if (button) selectMode(button.dataset.sky);
  });
  ui('sky-scrub').addEventListener('input', () => {
    if (!data) return;
    const [start] = m.dayRange(data.moment);
    setMoment(new Date(+start + Number(ui('sky-scrub').value) * 60000));
    render();
  });
  ui('sky-compass').addEventListener('click', async () => {
    if (compass) { stopCompass(); return; }
    try {
      if (!await enableMotion()) throw new Error();
      if (!active || mode !== 'sky-path') return;
      sensor = undefined;
      compass = true;
      ui('sky-compass').setAttribute('aria-pressed', 'true');
      ui('sky-compass').textContent = 'Kompass beenden';
      renderCompass();
    } catch {
      ui('sky-compass-status').textContent = 'Kompass in dieser Ansicht nicht verfügbar oder Bewegungsfreigabe abgelehnt.';
    }
  });
  for (const id of ['sky-planet', 'shadow-zoom', 'sky-period', 'sky-event-filter']) ui(id).addEventListener('change', render);
  ui('shadow-height').addEventListener('input', render);
  ui('shadow-basemap').addEventListener('click', () => { mapsEnabled = !mapsEnabled; render(); });
  map.addEventListener('click', event => {
    if (!mapGeometry || event.target.closest('a')) return;
    const bounds = map.getBoundingClientRect();
    const [lat, lon] = m.unproject(mapGeometry.x + event.clientX - bounds.left, mapGeometry.y + event.clientY - bounds.top, mapGeometry.zoom);
    setLocation(lat, lon, 'Auf der Karte gewählt');
  });
  ui('sky-camera').addEventListener('click', toggleCamera);
  for (const id of ['sky-az', 'sky-alt', 'sky-cal', 'sky-fov']) ui(id).addEventListener('input', requestScene);
  new ResizeObserver(() => {
    if (active && mode === 'sky-shadow' && data) renderShadow();
  }).observe(map);
  new ResizeObserver(requestScene).observe(scene);

})();
