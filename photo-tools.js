'use strict';

const photoMath = (() => {
  const formats = new Map([
    ['full', { name: 'Vollformat', width: 36, height: 24, coc: .03 }],
    ['aps', { name: 'APS-C (1,5×)', width: 23.6, height: 15.7, coc: .02 }],
    ['canon', { name: 'Canon APS-C (1,6×)', width: 22.3, height: 14.9, coc: .019 }],
    ['mft', { name: 'Micro Four Thirds', width: 17.3, height: 13, coc: .015 }],
    ['one', { name: '1 Zoll', width: 13.2, height: 8.8, coc: .011 }],
    ['mf', { name: 'Mittelformat (44 × 33 mm)', width: 44, height: 33, coc: .04 }]
  ]);

  function number(value) {
    return /^[-+]?\d+(?:[.,]\d+)?$/.test(value.trim()) ? Number(value.replace(',', '.')) : NaN;
  }

  function exposureTime(value) {
    const tokens = value.split('/').map(number);
    if (tokens.length > 2 || !tokens.every(token => Number.isFinite(token) && token > 0)) return NaN;
    return tokens[0] / (tokens[1] ?? 1);
  }

  function optics(sensor, focal, aperture, metres, coc, portrait) {
    const distance = metres * 1000;
    if (![focal, aperture, metres, coc].every(Number.isFinite) || !(focal > 0 && focal <= 3000 && aperture > 0 && coc > 0 && distance > focal && metres <= 100000)) return null;
    const reduced = focal ** 2 / (aperture * coc);
    const hyperfocal = (reduced + focal) / 1000;
    const near = distance * reduced / (reduced + (distance - focal)) / 1000;
    const farTerm = reduced - (distance - focal);
    const far = farTerm > 0 ? distance * reduced / farTerm / 1000 : Infinity;
    const axes = portrait ? [sensor.height, sensor.width] : [sensor.width, sensor.height];
    const angles = axes.map(axis => 2 * Math.atan(axis / (2 * focal)) * 180 / Math.PI);
    const size = axes.map(axis => axis * (distance - focal) / focal / 1000);
    return { hyperfocal, near, far, angles, size };
  }

  function untrackedLimit(sensor, focal, megapixels, declination, drift) {
    if (!(focal > 0 && focal <= 3000 && megapixels > 0 && megapixels <= 1000 && Math.abs(declination) < 90 && drift > 0 && drift <= 100)) return NaN;
    const pixelPitch = Math.sqrt(sensor.width * sensor.height / (megapixels * 1e6));
    const rate = 2 * Math.PI / 86164.0905;
    return drift * pixelPitch / (focal * rate * Math.cos(declination * Math.PI / 180));
  }

  function equivalent(seconds, beforeAperture, afterAperture, beforeIso, afterIso, compensation) {
    if (![seconds, beforeAperture, afterAperture, beforeIso, afterIso].every(value => Number.isFinite(value) && value > 0) ||
        !Number.isFinite(compensation) || Math.abs(compensation) > 20) return null;
    const time = seconds * (afterAperture / beforeAperture) ** 2 * beforeIso / afterIso * 2 ** compensation;
    const ev100 = Math.log2(beforeAperture ** 2 / seconds * 100 / beforeIso);
    return Number.isFinite(time) && time > 0 && Number.isFinite(ev100) ? { time, ev100 } : null;
  }

  function timelapse(clip, fps, captureMinutes, sizeMB) {
    if (!(clip > 0 && fps > 0 && fps <= 1000 && captureMinutes > 0 && sizeMB >= 0)) return null;
    const frames = Math.round(clip * fps);
    if (frames < 2 || frames > 1e7) return null;
    const interval = captureMinutes * 60 / (frames - 1);
    const storage = frames * sizeMB;
    return Number.isFinite(interval) && Number.isFinite(storage) ? { frames, interval, storage } : null;
  }

  return { formats, number, exposureTime, optics, untrackedLimit, equivalent, timelapse };
})();

(() => {
  const byId = id => document.getElementById(id);
  const parse = id => photoMath.number(byId(id).value);
  const fmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
  const fine = new Intl.NumberFormat('de-DE', { maximumSignificantDigits: 4 });
  const pretty = (value, units) => Number.isFinite(value) ? fmt.format(value) + ' ' + units : '–';
  const measure = value => value === Infinity ? '∞' : fine.format(value) + ' m';
  const set = (key, value) => { byId(key).textContent = value; };
  const timeText = seconds => Number.isFinite(seconds) && seconds > 0
    ? seconds < 1 ? '1/' + fine.format(1 / seconds) + ' s' : fine.format(seconds) + ' s'
    : '–';
  const secondsFrom = id => photoMath.exposureTime(byId(id).value);
  const sensor = id => photoMath.formats.get(byId(id).value);
  let ndSeconds;
  let starSeconds;
  let duration;
  let remaining;
  let deadline = 0;
  let ticking;
  let audio;

  function renderOptics() {
    const result = photoMath.optics(sensor('photo-format'), parse('photo-focal'), parse('photo-aperture'),
      parse('photo-distance'), parse('photo-coc'), byId('photo-orientation').value === 'portrait');
    set('dof-range', result ? measure(result.near) + ' – ' + measure(result.far) : '–');
    set('dof-hyper', result ? measure(result.hyperfocal) : '–');
    set('fov-angle', result ? result.angles.map(angle => pretty(angle, '°')).join(' × ') : '–');
    set('fov-area', result ? result.size.map(measure).join(' × ') : '–');
  }

  function renderND() {
    const stops = parse('nd-stops');
    ndSeconds = stops >= 0 && stops <= 40 ? secondsFrom('nd-time') * 2 ** stops : NaN;
    set('nd-result', timeText(ndSeconds));
    byId('nd-to-timer').disabled = !(ndSeconds >= 1 && ndSeconds <= 86400);
  }

  function renderEV() {
    const result = photoMath.equivalent(secondsFrom('ev-time'), parse('ev-aperture-old'), parse('ev-aperture-new'),
      parse('ev-iso-old'), parse('ev-iso-new'), parse('ev-comp'));
    set('ev-result', result ? timeText(result.time) : '–');
    set('ev-value', result ? pretty(result.ev100, 'EV') : '–');
  }

  function renderStars() {
    starSeconds = photoMath.untrackedLimit(sensor('stars-format'), parse('stars-focal'), parse('stars-mp'), parse('stars-dec'), parse('stars-pixel'));
    set('stars-result', timeText(starSeconds));
    byId('stars-to-timer').disabled = !(starSeconds >= 1 && starSeconds <= 86400);
  }

  function renderLapse() {
    const result = photoMath.timelapse(parse('lapse-duration'), parse('lapse-fps'), parse('lapse-capture'), parse('lapse-size'));
    set('lapse-frames', result ? fmt.format(result.frames) : '–');
    set('lapse-interval', result ? timeText(result.interval) : '–');
    set('lapse-storage', result ? result.storage >= 1000 ? pretty(result.storage / 1000, 'GB') : pretty(result.storage, 'MB') : '–');
  }

  function timerInput() {
    const value = byId('timer-length').value.trim();
    if (/^\d{1,4}:[0-5]\d$/.test(value)) {
      const [minutes, seconds] = value.split(':').map(Number);
      return 60 * minutes + seconds;
    }
    return photoMath.number(value);
  }

  function drawTimer(seconds) {
    const rounded = Math.max(0, Math.ceil(seconds));
    const term = number => String(number).padStart(2, '0');
    set('timer-display', Number.isFinite(seconds) ? term(Math.floor(rounded / 60)) + ':' + term(rounded % 60) : '–');
  }

  function resetTimer() {
    clearInterval(ticking);
    deadline = 0;
    const seconds = timerInput();
    duration = remaining = seconds >= 1 && seconds <= 86400 ? seconds : NaN;
    byId('timer-length').disabled = false;
    byId('timer-start').disabled = !Number.isFinite(duration);
    set('timer-start', 'Start');
    drawTimer(remaining);
    set('timer-status', 'Für das Tonsignal FrameKit im Vordergrund lassen.');
  }

  function alarm() {
    if (audio?.state !== 'running') return;
    for (const delay of [0, .28]) {
      const oscillator = audio.createOscillator(), gain = audio.createGain();
      const start = audio.currentTime + delay;
      oscillator.frequency.value = 620;
      gain.gain.setValueAtTime(.17, start);
      gain.gain.exponentialRampToValueAtTime(.001, start + .19);
      oscillator.connect(gain); gain.connect(audio.destination);
      oscillator.start(start); oscillator.stop(start + .2);
    }
  }

  function tick() {
    if (!deadline) return;
    remaining = Math.max(0, (deadline - Date.now()) / 1000);
    drawTimer(remaining);
    if (remaining > 0) return;
    clearInterval(ticking);
    deadline = 0;
    byId('timer-length').disabled = false;
    set('timer-start', 'Neu starten');
    set('timer-status', 'Belichtungszeit abgelaufen.');
    alarm();
  }

  function toggleTimer() {
    if (deadline) {
      tick();
      if (!deadline) return;
      clearInterval(ticking);
      deadline = 0;
      set('timer-start', 'Fortsetzen');
      set('timer-status', 'Timer pausiert.');
      return;
    }
    if (!Number.isFinite(duration)) return;
    if (remaining <= 0) remaining = duration;
    const Context = window.AudioContext || window.webkitAudioContext;
    try {
      if (Context) {
        audio ??= new Context();
        audio.resume().catch(() => {});
      }
    } catch { /* Visual countdown remains available. */ }
    deadline = Date.now() + remaining * 1000;
    byId('timer-length').disabled = true;
    set('timer-start', 'Pause');
    set('timer-status', 'Timer läuft.');
    ticking = setInterval(tick, 100);
    tick();
  }

  function sendTimer(value) {
    const timer = byId('tool-timer');
    if (!byId('timer-length').disabled || confirm('Laufende oder pausierte Zeit ersetzen?')) {
      byId('timer-length').value = String(Math.round(value * 100) / 100).replace('.', ',');
      resetTimer();
    }
    timer.open = true;
    timer.scrollIntoView({ block: 'center' });
    timer.querySelector('summary').focus({ preventScroll: true });
  }

  for (const id of ['photo-format', 'stars-format']) {
    for (const [key, { name }] of photoMath.formats) byId(id).add(new Option(name, key));
  }
  byId('photo-format').addEventListener('change', () => {
    byId('photo-coc').value = String(sensor('photo-format').coc).replace('.', ',');
    renderOptics();
  });
  const groups = [
    [renderOptics, 'photo-focal', 'photo-aperture', 'photo-distance', 'photo-coc', 'photo-orientation'],
    [renderND, 'nd-time', 'nd-stops'],
    [renderEV, 'ev-time', 'ev-comp', 'ev-aperture-old', 'ev-aperture-new', 'ev-iso-old', 'ev-iso-new'],
    [renderStars, 'stars-format', 'stars-focal', 'stars-mp', 'stars-dec', 'stars-pixel'],
    [renderLapse, 'lapse-duration', 'lapse-fps', 'lapse-capture', 'lapse-size']
  ];
  for (const [render, ...ids] of groups) {
    for (const id of ids) byId(id).addEventListener('input', render);
    render();
  }
  byId('timer-length').addEventListener('input', resetTimer);
  byId('timer-start').addEventListener('click', toggleTimer);
  byId('timer-reset').addEventListener('click', resetTimer);
  byId('nd-to-timer').addEventListener('click', () => sendTimer(ndSeconds));
  byId('stars-to-timer').addEventListener('click', () => sendTimer(starSeconds));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  resetTimer();
})();
