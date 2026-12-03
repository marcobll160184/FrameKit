'use strict';

const skyMath = (() => {
  const rad = Math.PI / 180;
  const day = 86400000;
  const earthRadius = 6371008.8;
  const planets = [
    ['Mercury', 'Merkur'], ['Venus', 'Venus'], ['Mars', 'Mars'], ['Jupiter', 'Jupiter'],
    ['Saturn', 'Saturn'], ['Uranus', 'Uranus'], ['Neptune', 'Neptun']
  ];
  const bodies = new Map([['Sun', 'Sonne'], ['Moon', 'Mond'], ...planets]);
  const wrap = degrees => (degrees % 360 + 360) % 360;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const dateAt = millis => new Date(millis);
  const a = Astronomy;

  function position(body, date, place, refraction = 'normal') {
    const equator = a.Equator(body, date, place, true, true);
    return a.Horizon(date, place, equator.ra, equator.dec, refraction);
  }

  function dayRange(date) {
    return [
      new Date(date.getFullYear(), date.getMonth(), date.getDate()),
      new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
    ];
  }

  function dailyEvents(body, start, end, place) {
    const days = (+end - +start) / day;
    const riseSet = direction => a.SearchRiseSet(body, place, direction, start, days)?.date;
    const transit = a.SearchHourAngle(body, place, 0, start, 1).time.date;
    return { rise: riseSet(1), set: riseSet(-1), transit: transit < end ? transit : null };
  }

  function twilight(start, end, place, altitude) {
    const days = (+end - +start) / day;
    return [1, -1].map(direction => a.SearchAltitude('Sun', place, direction, start, days, altitude)?.date);
  }

  function shadow(azimuth, altitude, height) {
    if (altitude <= 0 || !Number.isFinite(height) || height <= 0) return null;
    return { bearing: wrap(azimuth + 180), length: height / Math.tan(altitude * rad) };
  }

  function destination(latitude, longitude, bearing, metres) {
    const lat = latitude * rad, lon = longitude * rad, angle = bearing * rad;
    const distance = metres / earthRadius;
    const targetLat = Math.asin(Math.sin(lat) * Math.cos(distance) + Math.cos(lat) * Math.sin(distance) * Math.cos(angle));
    const targetLon = lon + Math.atan2(Math.sin(angle) * Math.sin(distance) * Math.cos(lat),
      Math.cos(distance) - Math.sin(lat) * Math.sin(targetLat));
    return [targetLat / rad, wrap(targetLon / rad + 180) - 180];
  }

  function mercator(latitude, longitude, zoom) {
    const size = 256 * 2 ** zoom;
    const lat = clamp(latitude, -85.05112878, 85.05112878) * rad;
    return [(longitude + 180) / 360 * size, (0.5 - Math.asinh(Math.tan(lat)) / (2 * Math.PI)) * size];
  }

  function unproject(x, y, zoom) {
    const size = 256 * 2 ** zoom;
    return [Math.atan(Math.sinh(Math.PI * (1 - 2 * clamp(y, 0, size) / size))) / rad, wrap(x / size * 360) - 180];
  }

  function direction(azimuth, altitude) {
    const az = azimuth * rad, alt = altitude * rad;
    return [Math.sin(az) * Math.cos(alt), Math.cos(az) * Math.cos(alt), Math.sin(alt)];
  }

  const dot = (left, right) => left.reduce((sum, component, index) => sum + component * right[index], 0);

  function viewBasis(azimuth, altitude, roll = 0) {
    const forward = direction(azimuth, altitude);
    const right = direction(azimuth + 90, 0);
    const up = direction(azimuth + 180, 90 - altitude);
    const angle = roll * rad;
    return {
      forward,
      right: right.map((x, i) => x * Math.cos(angle) + up[i] * Math.sin(angle)),
      up: up.map((x, i) => x * Math.cos(angle) - right[i] * Math.sin(angle))
    };
  }

  function deviceBasis(heading, beta, gamma) {
    const yaw = heading * rad, pitch = beta * rad, roll = gamma * rad;
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(roll), sy = Math.sin(roll);
    const rotate = (x, y, z) => [x * Math.cos(yaw) + y * Math.sin(yaw), -x * Math.sin(yaw) + y * Math.cos(yaw), z];
    return { forward: rotate(-sy, sx * cy, -cx * cy), right: rotate(cy, sx * sy, -cx * sy), up: rotate(0, cx, sx) };
  }

  function project(vector, basis, focal, width, height) {
    const depth = dot(vector, basis.forward);
    if (depth <= 0.02) return null;
    return [width / 2 + dot(vector, basis.right) / depth * focal, height / 2 - dot(vector, basis.up) / depth * focal];
  }

  function starHorizon(ra, dec, date, place, refraction = 'normal') {
    const time = a.MakeTime(date);
    const vector = a.VectorFromSphere(new a.Spherical(dec, wrap(ra), 1), time);
    return a.HorizonFromVector(a.RotateVector(a.Rotation_EQJ_HOR(time, place), vector), refraction);
  }

  function galacticCenter(date, place, refraction = 'normal') {
    const spot = starHorizon(266.4168, -29.0078, date, place, refraction);
    return { azimuth: spot.lon, altitude: spot.lat };
  }

  function crossings(sample, start, end) {
    const times = [];
    let left = +start;
    let leftValue = sample(dateAt(left));
    while (left < +end) {
      const right = Math.min(left + 180000, +end);
      const rightValue = sample(dateAt(right));
      if ((rightValue > 0) !== (leftValue > 0)) {
        let lo = left, hi = right;
        while (hi - lo > 1000) {
          const mid = (lo + hi) / 2;
          if ((sample(dateAt(mid)) > 0) === (leftValue > 0)) lo = mid;
          else hi = mid;
        }
        times.push((lo + hi) / 2);
      }
      left = right;
      leftValue = rightValue;
    }
    return times;
  }

  function lightWindows(start, end, place) {
    const sun = date => position('Sun', date, place, '').altitude;
    const moon = date => position('Moon', date, place, '').altitude;
    const center = date => galacticCenter(date, place, '').altitude;
    const days = (+end - +start) / day;
    const edges = [-18, -6, -4, 6].flatMap(threshold => [1, -1].map(direction =>
      +a.SearchAltitude('Sun', place, direction, start, days, threshold)?.date
    ));
    edges.push(...[1, -1].map(direction => +a.SearchAltitude('Moon', place, direction, start, days, -.83)?.date));
    edges.push(...crossings(center, start, end));
    const bounds = [+start, ...edges.filter(time => time > +start && time < +end), +end].sort((a, b) => a - b);
    const windows = { golden: [], blue: [], dark: [], milky: [] };
    const append = (key, from, to) => {
      const last = windows[key].at(-1);
      if (last && last[1] === from) last[1] = to;
      else windows[key].push([from, to]);
    };
    for (let i = 1; i < bounds.length; i++) {
      const from = bounds[i - 1], to = bounds[i];
      if (to <= from) continue;
      const middle = dateAt((from + to) / 2);
      const altitude = sun(middle);
      if (altitude >= -4 && altitude <= 6) append('golden', from, to);
      if (altitude >= -6 && altitude < -4) append('blue', from, to);
      if (altitude < -18 && moon(middle) < -.83) {
        append('dark', from, to);
        if (center(middle) > 0) append('milky', from, to);
      }
    }
    return windows;
  }

  function constellationView(catalog, date, place) {
    const rotation = a.Rotation_EQJ_HOR(date, place);
    const time = a.MakeTime(date);
    const fromJ2000 = ([ra, dec]) => {
      const equatorial = a.VectorFromSphere(new a.Spherical(dec, wrap(ra), 1), time);
      const horizontal = a.HorizonFromVector(a.RotateVector(rotation, equatorial), 'normal');
      return { vector: direction(horizontal.lon, horizontal.lat), altitude: horizontal.lat };
    };
    return catalog.map(([name, paths]) => ({ name, paths: paths.map(line => line.map(fromJ2000)) }));
  }

  function closestApproaches(start, finish, place) {
    const separation = (left, right) => a.AngleBetween(left, right);
    const evaluate = (left, right, millis) => separation(a.GeoVector(left, dateAt(millis), true), a.GeoVector(right, dateAt(millis), true));
    const pairs = planets.flatMap(([body], i) => planets.slice(i + 1).map(([other]) => [body, other]));
    const samples = [];
    for (let time = +start - day; time < +finish + day; time += day) {
      samples.push({ time, vectors: Object.fromEntries(planets.map(([body]) => [body, a.GeoVector(body, dateAt(time), true)])) });
    }
    const result = [];
    for (const [left, right] of pairs) {
      const series = samples.map(({ vectors }) => separation(vectors[left], vectors[right]));
      for (let i = 1; i < series.length - 1; i++) {
        if (series[i] > 6 || series[i] >= series[i - 1] || series[i] >= series[i + 1]) continue;
        let lo = samples[i - 1].time, hi = samples[i + 1].time;
        while (hi - lo > 60000) {
          const third = (hi - lo) / 3;
          if (evaluate(left, right, lo + third) < evaluate(left, right, hi - third)) hi -= third;
          else lo += third;
        }
        const moment = dateAt((lo + hi) / 2);
        const angle = evaluate(left, right, +moment);
        if (moment < start || moment >= finish || angle > 5) continue;
        const above = [left, right].every(body => position(body, moment, place).altitude > 0);
        const sun = position('Sun', moment, place).altitude;
        const faint = [left, right].some(body => body === 'Uranus' || body === 'Neptune');
        result.push({ type: 'Planeten', title: bodies.get(left) + ' & ' + bodies.get(right), date: moment,
          detail: angle.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + '° Abstand · ' +
            (!above ? 'Unter dem Horizont' : sun > -6 ? 'Heller Himmel' : faint ? 'Fernglas oder Teleskop einplanen' : 'Über dem Horizont bei dunklem Himmel') });
      }
    }
    return result;
  }

  function upcoming(start, days, place) {
    const finish = dateAt(+start + days * day);
    const results = closestApproaches(start, finish, place);
    const kind = { penumbral: 'Halbschatten-', partial: 'Partielle ', total: 'Totale ', annular: 'Ringförmige ' };
    for (let eclipse = a.SearchLunarEclipse(start); eclipse.peak.date < finish; eclipse = a.NextLunarEclipse(eclipse.peak)) {
      const date = eclipse.peak.date;
      const above = position('Moon', date, place).altitude > 0;
      results.push({ type: 'Finsternis', title: (kind[eclipse.kind] || '') + 'Mondfinsternis', date,
        detail: 'Maximum · Mond ' + (above ? 'über' : 'unter') + ' dem Horizont' });
    }
    for (let eclipse = a.SearchGlobalSolarEclipse(start); eclipse.peak.date < finish; eclipse = a.NextGlobalSolarEclipse(eclipse.peak)) {
      const date = eclipse.peak.date;
      const local = a.SearchLocalSolarEclipse(dateAt(+date - day), place);
      const seen = Math.abs(+local.peak.time.date - +date) < day;
      results.push({ type: 'Finsternis', title: (kind[seen ? local.kind : eclipse.kind] || '') + 'Sonnenfinsternis',
        date: seen ? local.peak.time.date : date, detail: seen ? 'Lokales Maximum · ' + Math.round(100 * local.obscuration) + ' % der Sonnenscheibe bedeckt' : 'Weltweites Maximum · am gewählten Ort nicht sichtbar' });
    }
    const phases = ['Neumond', 'Erstes Viertel', 'Vollmond', 'Letztes Viertel'];
    for (let quarter = a.SearchMoonQuarter(start); quarter.time.date < finish; quarter = a.NextMoonQuarter(quarter)) {
      results.push({ type: 'Mondphase', title: phases[quarter.quarter], date: quarter.time.date, detail: '' });
    }
    return results.sort((left, right) => left.date - right.date);
  }

  return { planets, bodies, wrap, dayRange, position, dailyEvents, twilight, shadow, destination, mercator, unproject,
    direction, viewBasis, deviceBasis, project, constellationView, galacticCenter, lightWindows, upcoming };
})();
