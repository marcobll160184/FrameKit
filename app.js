'use strict';

const $ = id => document.getElementById(id);
const form = $('gear-form');
const editor = $('editor');
const categories = [
  ['all', 'Alle', 'kit'], ['camera', 'Kameras', 'camera'], ['lens', 'Objektive', 'aperture'],
  ['accessory', 'Zubehör', 'kit'], ['tripod', 'Stative', 'tripod'], ['filter', 'Filter', 'filter'],
  ['battery', 'Akkus & Batterien', 'battery'], ['card', 'Speicherkarten', 'card']
];
const equipmentCategories = new Map(categories.slice(1).map(([id, name, icon]) => [id, { name, icon }]));
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' });
const demo = new URLSearchParams(location.search).get('demo') === '1';
const databaseName = demo ? 'FrameKit-demo' : 'FrameKit-inventory';
const themes = { dark: '#111313', light: '#f4f6f2', night: '#070000' };
const maxPrice = 99999999999;
const maxRecords = 20000;
const samples = [
  ['camera', 'Sony α7 IV', 219900, '2025-03-15', 'Foto Koch'],
  ['lens', 'Sigma 24–70 mm f/2.8 DG DN II', 119900, '2025-04-04', 'Foto Erhardt'],
  ['lens', 'Sony FE 85 mm f/1.8', 48900, '2024-07-12', 'MPB', 'sold'],
  ['tripod', 'Peak Design Travel Tripod', 34900, '2025-05-22', 'Foto Koch'],
  ['filter', 'NiSi True Color CPL 82 mm', 11900, '2025-06-02', 'NiSi'],
  ['battery', 'Sony NP-FZ100', 7900, '2025-03-15', 'Foto Koch'],
  ['card', 'SanDisk Extreme Pro 128 GB', 4900, '2025-03-16', 'Calumet'],
  ['accessory', 'Peak Design Slide Lite', 5900, '2025-03-16', 'Calumet']
];
let db;
let records = [];
let category = 'all';
let editing = null;
let busy = false;
let toastTimer;
let loadSequence = 0;

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  svg.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#' + name);
  svg.append(use);
  return svg;
}

function tell(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('equipment', { keyPath: 'id' });
      if (demo) {
        samples.forEach(([category, name, cents, date, merchant, status = 'owned'], index) => {
          store.add({ id: 'demo-' + index, category, name, cents, date, merchant, status, notes: '' });
        });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readAll() {
  return new Promise((resolve, reject) => {
    const request = db.transaction('equipment').objectStore('equipment').getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function write(change) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('equipment', 'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('Datenbankänderung abgebrochen.'));
    try {
      change(tx.objectStore('equipment'));
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

function priceInCents(input) {
  const clean = input.trim();
  if (!/^\d{1,9}(?:[.,]\d{1,2})?$/.test(clean)) return null;
  const [whole, fraction = ''] = clean.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function dateIsValid(date) {
  if (date === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function render() {
  const lookup = new Map(categories.map(([id]) => [id, { count: 0, cents: 0 }]));
  let sold = 0;
  for (const record of records) {
    const totals = lookup.get(record.category);
    totals.count += 1;
    totals.cents += record.cents;
    lookup.get('all').cents += record.cents;
    sold += Number(record.status === 'sold');
  }
  lookup.get('all').count = records.length;
  $('grand-total').textContent = euro.format(lookup.get('all').cents / 100);
  $('owned-count').textContent = (records.length - sold) + ' im Bestand';
  $('sold-count').textContent = sold ? sold + ' verkauft' : '';
  const categoryButtons = $('categories');
  if (!categoryButtons.childElementCount) {
    for (const [id, name, symbol] of categories) {
      const button = element('button', 'category');
      button.type = 'button';
      button.dataset.category = id;
      const tile = element('span', 'tile-icon');
      tile.append(icon(symbol));
      const text = element('span');
      text.append(element('b', '', name), element('small'));
      button.append(tile, text);
      button.addEventListener('click', () => { category = id; render(); });
      categoryButtons.append(button);
    }
  }
  for (const button of categoryButtons.children) {
    const id = button.dataset.category;
    const { count, cents } = lookup.get(id);
    button.setAttribute('aria-pressed', String(category === id));
    button.querySelector('small').textContent = count + ' · ' + euro.format(cents / 100);
  }

  const query = $('query').value.trim().toLocaleLowerCase('de');
  const status = $('status-filter').value;
  const visible = records.filter(record =>
    (category === 'all' || record.category === category) &&
    (status === 'all' || record.status === status) &&
    [record.name, record.merchant, record.notes, equipmentCategories.get(record.category).name]
      .some(value => value.toLocaleLowerCase('de').includes(query))
  ).sort((a, b) => Number(a.status === 'sold') - Number(b.status === 'sold') ||
    b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'de'));
  $('list-count').textContent = visible.length + (visible.length === 1 ? ' Eintrag' : ' Einträge');
  $('items').replaceChildren(...visible.map(itemRow));
  if (!visible.length) {
    const empty = element('div', 'empty');
    if (!records.length && !query && status === 'all') {
      empty.append(element('strong', '', 'Dein Inventar ist leer.'));
      const add = element('button', 'primary', 'Ersten Eintrag anlegen');
      add.type = 'button';
      add.addEventListener('click', () => openEditor());
      empty.append(add);
      if (!demo) {
        const link = element('a', 'inline secondary', 'Beispielinventar ansehen');
        link.href = '?demo=1';
        empty.append(link);
      }
    } else {
      empty.append(element('p', '', 'Keine Ausrüstung für diese Auswahl.'));
    }
    $('items').append(empty);
  }
}

function itemRow(record) {
  const info = equipmentCategories.get(record.category);
  const button = element('button', 'item' + (record.status === 'sold' ? ' sold' : ''));
  button.type = 'button';
  const tile = element('span', 'tile-icon');
  tile.append(icon(info.icon));
  const title = element('span');
  const meta = [record.status === 'sold' ? 'Verkauft' : '', record.date ? day.format(new Date(record.date)) : '', record.merchant]
    .filter(Boolean).join(' · ');
  title.append(element('span', 'item-name', record.name), element('span', 'item-meta', meta || info.name));
  button.append(tile, title, element('span', 'item-price', euro.format(record.cents / 100)));
  button.addEventListener('click', () => openEditor(record));
  return button;
}

function openEditor(record) {
  if (!db || busy) return;
  editing = record?.id || null;
  form.reset();
  const field = name => form.elements.namedItem(name);
  field('category').value = record?.category || (category === 'all' ? 'camera' : category);
  if (record) {
    for (const key of ['name', 'status', 'date', 'merchant', 'notes']) field(key).value = record[key];
    field('price').value = (record.cents / 100).toFixed(2).replace('.', ',');
  }
  $('editor-title').textContent = record ? 'Ausrüstung bearbeiten' : 'Ausrüstung hinzufügen';
  $('delete').hidden = !record;
  $('form-error').textContent = '';
  editor.showModal();
}

async function refresh() {
  const sequence = ++loadSequence;
  const next = await readAll();
  if (sequence !== loadSequence) return;
  records = next;
  render();
}

async function changeData(change, message, errorOutput = tell) {
  if (!db || busy) return false;
  busy = true;
  const buttons = [form.querySelector('[type="submit"]'), $('delete'), $('close-editor'), $('import')];
  for (const button of buttons) button.disabled = true;
  try {
    await write(change);
    if (editor.open) editor.close();
    tell(message);
    try {
      await refresh();
    } catch {
      tell('Änderung gespeichert. Bitte lade die Ansicht neu.');
    }
    return true;
  } catch {
    errorOutput('Speichern fehlgeschlagen. Bitte versuche es erneut.');
    return false;
  } finally {
    busy = false;
    for (const button of buttons) button.disabled = false;
  }
}

let dayTheme = 'dark';
try { if (localStorage.getItem('framekit-day-theme') === 'light') dayTheme = 'light'; } catch { /* Optional display preference. */ }

function setTheme(theme) {
  if (theme !== 'night') dayTheme = theme;
  $('night-toggle').setAttribute('aria-pressed', String(theme === 'night'));
  $('night-settings').hidden = theme !== 'night';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = themes[theme];
  for (const button of $('themes').children) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme));
  }
  try {
    localStorage.setItem('framekit-theme', theme);
    localStorage.setItem('framekit-day-theme', dayTheme);
  } catch { /* Optional display preference. */ }
}

function setView(id) {
  for (const view of document.querySelectorAll('.view')) view.hidden = view.id !== id;
  for (const tab of document.querySelectorAll('.tabs button')) {
    if (tab.dataset.view === id) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  document.dispatchEvent(new CustomEvent('framekit:view', { detail: id }));
}

function validatedBackup(data) {
  if (data?.app !== 'FrameKit' || data.version !== 1 || !Array.isArray(data.records) ||
      data.records.length > maxRecords) throw new Error('Diese Datei ist keine gültige FrameKit-Sicherung.');
  const ids = new Set();
  return data.records.map(record => {
    const lengths = { id: 100, name: 120, merchant: 120, notes: 1200, date: 10 };
    if (!record || Object.entries(lengths).some(([key, max]) =>
      typeof record[key] !== 'string' || record[key].length > max) ||
      !record.id || ids.has(record.id) || !record.name.trim() ||
      !equipmentCategories.has(record.category) || !['owned', 'sold'].includes(record.status) ||
      !Number.isInteger(record.cents) || record.cents < 0 || record.cents > maxPrice || !dateIsValid(record.date)) {
      throw new Error('Die Sicherung enthält einen ungültigen Eintrag.');
    }
    const { id, name, merchant, notes, date, category, status, cents } = record;
    ids.add(id);
    return { id, name, merchant, notes, date, category, status, cents };
  });
}

const sensors = [['Vollformat', 1], ['APS-C (1,5×)', 1.5], ['Canon APS-C (1,6×)', 1.6], ['Micro Four Thirds', 2], ['1 Zoll (2,7×)', 2.7]];
function crop() {
  const input = $('focal').value.trim();
  const focal = /^\d+(?:[.,]\d+)?$/.test(input) ? Number(input.replace(',', '.')) : NaN;
  if (!(focal >= 0.1 && focal <= 100000)) {
    $('crop-result').textContent = '–';
    $('full-frame').textContent = 'Bitte eine Brennweite von 0,1 bis 100.000 mm eingeben.';
    return;
  }
  const eq = focal * Number($('sensor-from').value);
  $('crop-result').textContent = number.format(eq / Number($('sensor-to').value)) + ' mm';
  $('full-frame').textContent = 'Kleinbildäquivalent: ' + number.format(eq) + ' mm';
}

for (const [id, { name }] of equipmentCategories) form.elements.namedItem('category').add(new Option(name, id));
for (const id of ['sensor-from', 'sensor-to']) {
  for (const [name, factor] of sensors) $(id).add(new Option(name, factor));
  $(id).addEventListener('change', crop);
}
$('sensor-from').value = '1.5';
$('focal').addEventListener('input', crop);
crop();

document.querySelectorAll('.tabs button').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$('themes').addEventListener('click', e => {
  const theme = e.target.dataset.themeChoice;
  if (Object.hasOwn(themes, theme)) setTheme(theme);
});
let savedTheme;
try { savedTheme = localStorage.getItem('framekit-theme'); } catch { /* Use default. */ }
setTheme(Object.hasOwn(themes, savedTheme) ? savedTheme : 'dark');
$('night-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'night' ? dayTheme : 'night'));
const nightLevel = $('night-level');
function setNightLevel() {
  const value = nightLevel.value + '%';
  document.documentElement.style.setProperty('--night-level', value);
  $('night-level-label').textContent = value;
  try { localStorage.setItem('framekit-night-level', nightLevel.value); } catch { /* Optional display preference. */ }
}
try {
  const prior = localStorage.getItem('framekit-night-level');
  if (prior !== null && Number(prior) >= 55 && Number(prior) <= 100) nightLevel.value = prior;
} catch { /* Use default. */ }
nightLevel.addEventListener('input', setNightLevel);
setNightLevel();
if (demo) {
  $('mode-label').textContent = 'Beispielinventar';
  $('demo-link').href = './';
  $('demo-link').textContent = 'Zum eigenen Inventar';
  $('backup-help').textContent = 'Du bearbeitest hier die lokale Beispieldatenbank.';
  document.querySelector('.brand').href = '?demo=1';
}

$('query').addEventListener('input', render);
$('status-filter').addEventListener('change', render);
$('add-top').addEventListener('click', () => openEditor());
$('close-editor').addEventListener('click', () => editor.close());
editor.addEventListener('cancel', event => { if (busy) event.preventDefault(); });

form.addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const name = data.name.trim();
  const cents = priceInCents(data.price);
  const error = message => { $('form-error').textContent = message; };
  if (!name) return error('Bitte gib einen Namen ein.');
  if (cents === null) return error('Bitte gib den Preis in Euro ein, zum Beispiel 49,90.');
  if (!dateIsValid(data.date)) return error('Bitte prüfe das Kaufdatum.');
  if (!editing && records.length >= maxRecords) return error('Das Inventar kann bis zu 20.000 Einträge enthalten.');
  const id = editing || globalThis.crypto.randomUUID();
  const record = { id, name, category: data.category, cents, date: data.date, merchant: data.merchant.trim(),
    status: data.status, notes: data.notes.trim() };
  changeData(store => store.put(record), 'Eintrag gespeichert.', error);
});

$('delete').addEventListener('click', () => {
  const record = records.find(item => item.id === editing);
  if (record && confirm('„' + record.name + '“ endgültig löschen?')) {
    changeData(store => store.delete(record.id), 'Eintrag gelöscht.', message => { $('form-error').textContent = message; });
  }
});
$('export').addEventListener('click', async () => {
  try {
    const current = await readAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'FrameKit', version: 1, records: current }, null, 2)],
      { type: 'application/json' }));
    const link = element('a');
    link.href = url;
    link.download = demo ? 'FrameKit-Beispielinventar.json' : 'FrameKit-Sicherung.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch {
    tell('Export fehlgeschlagen.');
  }
});
$('import').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 44000000) throw new Error('Die Sicherungsdatei ist zu groß.');
    const incoming = validatedBackup(JSON.parse(await file.text()));
    if (confirm('Alle Einträge in ' + (demo ? 'der Demo' : 'deinem Inventar') + ' durch ' + incoming.length + ' Einträge aus der Sicherung ersetzen?')) {
      await changeData(store => {
        store.clear();
        for (const record of incoming) store.add(record);
      }, 'Sicherung importiert.');
    }
  } catch (error) {
    tell(error instanceof SyntaxError ? 'Diese Datei enthält kein gültiges JSON.' : error.message);
  }
});

(async () => {
  for (const id of ['add-top', 'export', 'import']) $(id).disabled = true;
  try {
    db = await openDatabase();
    await refresh();
    for (const id of ['add-top', 'export', 'import']) $(id).disabled = false;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refresh().catch(() => tell('Inventar konnte nicht aktualisiert werden.'));
    });
  } catch {
    $('mode-label').textContent = 'Datenbankfehler';
    $('items').append(element('p', 'empty', 'Die lokale Datenbank konnte nicht geöffnet werden. Bitte lade die App erneut.'));
  }
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('./sw.js'); }
    catch { tell('Offline-Modus konnte nicht eingerichtet werden.'); }
  }
})();
