import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorScheme, parseGhosttyTheme, restoreGhosttyColors } from './ghostty.mjs';

const dark = 'background = #101020\r\nforeground = F1F1F1\r\n';

test('parses only colors, resolves cell references and prefers readable palette entries', () => {
  const colors = parseGhosttyTheme(dark + `
    config-file = /ignored
    cursor-color = #111111
    palette = 0x04 = 99CCFF
    palette = 0b1 = #ffaaaa
    palette = 0o12 = #aaffaa
    palette = 3 = #ffffaa
    selection-background = cell-foreground
    selection-foreground = cell-background`);
  assert.deepEqual(colors, {
    background: '#101020', foreground: '#f1f1f1', accent: '#99ccff', 'accent-text': '#000000',
    'selection-bg': '#f1f1f1', 'selection-fg': '#101020',
    danger: '#ffaaaa', success: '#aaffaa', warning: '#ffffaa',
  });
  assert.equal(colorScheme(colors.background), 'dark');
  assert.equal(parseGhosttyTheme(dark + 'cursor-color=ffffff\npalette=4=ffaaaa').accent, '#ffffff');
});

test('rejects missing or unsafe required colors and ignores invalid optional values', () => {
  for (const text of ['', 'background=ffffff', dark + 'foreground=url(file:///test)', dark + 'background=#123']) {
    assert.throws(() => parseGhosttyTheme(text), /hexadecimal/);
  }
  const colors = parseGhosttyTheme(dark + 'palette=4=url(test)\ncursor-color=var(--css)');
  assert.equal(colors.accent, colors.foreground);
});

test('prefers ANSI colors, then readable app defaults, then the foreground', () => {
  const defaults = { dark: { warning: '#ffff00', danger: '#111111' } };
  const colors = parseGhosttyTheme(dark, defaults);
  assert.equal(colors.warning, '#ffff00');
  assert.equal(colors.danger, colors.foreground);
  assert.equal(parseGhosttyTheme(dark).warning, colors.foreground);
  assert.equal(parseGhosttyTheme(dark + 'palette = 11 = ffcc00', defaults).warning, '#ffcc00');
});

test('uses 4.5:1 without rounding, including selection text and accent text', () => {
  const light = 'background=ffffff\nforeground=777777\n';
  const colors = parseGhosttyTheme(light + 'cursor-color=767676\nselection-background=aaaaaa\nselection-foreground=bbbbbb');
  assert.equal(colorScheme(colors.background), 'light');
  assert.equal(colors.foreground, '#000000'); // #777777 on white is just below 4.5:1.
  assert.equal(colors.accent, '#767676');
  assert.equal(colors['accent-text'], '#000000');
  assert.equal(parseGhosttyTheme(light + 'cursor-color=757575')['accent-text'], '#ffffff');
  assert.equal(colors['selection-fg'], '#000000');
  const dim = parseGhosttyTheme('background=111111\nforeground=222222');
  assert.equal(dim.foreground, '#ffffff');
  assert.equal(dim['selection-bg'], '#ffffff');
  assert.equal(dim['selection-fg'], '#111111');
});

test('restores only app roles and repairs older low-contrast palettes without mutating them', () => {
  const roles = ['background', 'foreground', 'accent', 'accent-text', 'selection-bg', 'selection-fg'];
  const saved = Object.freeze({ ...parseGhosttyTheme(dark), background: '101020', foreground: '#111111',
    accent: '#111111', 'accent-text': '#eeeeee', 'selection-fg': '#eeeeee' });
  const result = restoreGhosttyColors(saved, roles);
  assert.deepEqual(result, {
    background: '#101020', foreground: '#ffffff', accent: '#ffffff', 'accent-text': '#000000',
    'selection-bg': '#f1f1f1', 'selection-fg': '#101020',
  });
  assert.equal(restoreGhosttyColors(null, roles), null);
  assert.equal(restoreGhosttyColors({ ...saved, accent: 'url(test)' }, roles), null);
  assert.equal(restoreGhosttyColors(result, [...roles, 'success']), null);
});

import { themeKey, restoreAppearanceState, mountAppearance } from './ghostty.mjs';

const roles = ['background', 'foreground', 'accent', 'accent-text', 'selection-bg', 'selection-fg'];
const colors = Object.fromEntries(roles.map(role => [role, parseGhosttyTheme(dark)[role]]));
const theme = name => ({ name, colors });

test('migrates legacy and current states without losing valid themes', () => {
  assert.equal(themeKey(' ＤＡＲＫ '), 'dark');
  for (const mode of ['system', 'light', 'dark', 'ghostty']) {
    assert.deepEqual(restoreAppearanceState({ mode, theme: theme(' One ') }, { roles }),
      { mode, active: 'one', themes: [theme('One')] });
  }
  assert.equal(restoreAppearanceState(theme('One'), { roles }).mode, 'ghostty');
  assert.deepEqual(restoreAppearanceState(null, { roles }), { mode: 'system', active: null, themes: [] });
  const state = restoreAppearanceState({ mode: 'ghostty', active: 'missing', themes: [
    theme('One'), { name: 'bad', colors: {} }, theme('ＴＷＯ'), theme('one'), theme('three'),
  ] }, { roles, maxThemes: 2 });
  assert.deepEqual(state, { mode: 'system', active: 'one', themes: [theme('one'), theme('ＴＷＯ')] });
  assert.equal(restoreAppearanceState({ mode: 'ghostty' }, { roles }).mode, 'system');
});

class Element {
  constructor() { this.children = []; this.listeners = {}; this.disabled = false; this.value = ''; this.textContent = ''; }
  append(child) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  dispatch(type) { return this.listeners[type]?.(); }
  click() { this.clicked = true; }
}
function fixture(initial, labels, get, locks) {
  const properties = {};
  const root = { dataset: {}, style: { setProperty: (key, value) => { properties[key] = value; },
    removeProperty: key => { delete properties[key]; } } };
  const listeners = new Map();
  const doc = { documentElement: root, body: {}, createElement: () => new Element(), hasFocus: () => true,
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: type => listeners.delete(type),
    dispatch: type => listeners.get(type)?.() };
  if (locks) doc.defaultView = { navigator: { locks }, addEventListener() {}, removeEventListener() {} };
  doc.activeElement = doc.body;
  const select = new Element(), fileInput = new Element(), importButton = new Element(),
    removeButton = new Element(), status = new Element();
  let disabled = false;
  Object.defineProperty(select, 'disabled', {
    get: () => disabled,
    set: value => { disabled = value; if (value && doc.activeElement === select) doc.activeElement = doc.body; },
  });
  select.focus = () => { doc.activeElement = select; };
  let saved = initial;
  const storage = { get: get ?? (() => saved), set: state => { saved = structuredClone(state); } };
  const controller = mountAppearance({ doc, select, fileInput, importButton, removeButton, status, storage, roles, labels });
  return { doc, root, properties, select, fileInput, importButton, removeButton, status, storage, controller, saved: () => saved };
}
const file = (name, text = dark, size = text.length) => ({ name, size, text: async () => text });

test('imports, updates, selects, relabels, and removes themes', async () => {
  let lang = 'en';
  const f = fixture(null, { system: () => lang === 'en' ? 'System' : 'Sistema' });
  assert.equal(f.root.dataset.theme, 'system');
  f.fileInput.files = [file('dark'), file('Theme 10'), file('Theme 2'), file('bad', 'bad')];
  await f.fileInput.dispatch('change');
  assert.equal(f.fileInput.value, '');
  assert.equal(f.status.textContent, 'Imported 3 themes (1 skipped).');
  assert.equal(f.select.value, 'ghostty:dark');
  assert.equal(f.root.dataset.ghostty, 'dark');
  assert.deepEqual(f.select.children[3].children.map(option => option.textContent), ['dark', 'Theme 2', 'Theme 10']);
  f.fileInput.files = [file('ＤＡＲＫ', 'background=ffffff\nforeground=000000')];
  await f.fileInput.dispatch('change');
  assert.equal(f.controller.state().themes.length, 3);
  assert.equal(f.root.dataset.ghostty, 'light');
  lang = 'es'; f.controller.relabel();
  assert.equal(f.select.children[0].textContent, 'Sistema');
  await f.removeButton.dispatch('click');
  assert.equal(f.root.dataset.theme, 'system');
  assert.equal(f.root.dataset.ghostty, undefined);
  assert.deepEqual(f.properties, {});
  assert.equal(f.removeButton.disabled, true);
  assert.equal(f.saved().themes.length, 2);
  f.select.value = 'ghostty:theme 2'; await f.select.dispatch('change');
  assert.equal(f.controller.state().active, 'theme 2');
  f.select.value = 'mode:dark'; await f.select.dispatch('change');
  assert.equal(f.root.dataset.theme, 'dark');
  assert.equal(f.removeButton.disabled, true);
});

test('rejects failures without changing state and checks size before reading', async () => {
  const f = fixture({ mode: 'ghostty', active: 'one', themes: [theme('One')] });
  const before = f.controller.state();
  let read = false;
  f.fileInput.files = [{ name: 'big', size: 131073, text: () => { read = true; } }];
  await f.fileInput.dispatch('change');
  assert.equal(read, false);
  assert.equal(f.status.textContent, 'Choose Ghostty theme files of 128 KiB or less.');
  assert.deepEqual(f.controller.state(), before);
  f.fileInput.files = [{ name: 'broken', size: 1, text: async () => { throw Error(); } }];
  await f.fileInput.dispatch('change');
  assert.equal(f.status.textContent, 'Could not read the theme file.');
  assert.deepEqual(f.controller.state(), before);
});

test('disables controls during async storage and reports save failures', async () => {
  let resolve;
  const f = fixture(null);
  f.storage.get = () => new Promise(r => { resolve = r; });
  const pending = f.controller.reload();
  assert.equal(f.select.disabled, true);
  resolve({ mode: 'light', themes: [] });
  await pending;
  assert.equal(f.root.dataset.theme, 'light');
  assert.equal(f.select.disabled, false);
  f.storage.set = () => { throw Error(); };
  f.select.value = 'mode:dark'; await f.select.dispatch('change');
  assert.equal(f.status.textContent, 'The theme is active, but the app could not save your preference.');
  assert.equal(f.root.dataset.theme, 'dark');
});

test('enforces the theme limit while allowing updates and holds controls during reads', async () => {
  const entries = Array.from({ length: 64 }, (_, index) => theme(`Theme ${index}`));
  const f = fixture({ mode: 'light', themes: entries });
  let finish;
  f.fileInput.files = [{ name: 'theme 0', size: 1, text: () => new Promise(resolve => { finish = resolve; }) }, file('extra')];
  const pending = f.fileInput.dispatch('change');
  assert.equal(f.select.disabled, true);
  assert.equal(f.importButton.disabled, true);
  assert.equal(f.removeButton.disabled, true);
  finish(dark);
  await pending;
  assert.equal(f.controller.state().themes.length, 64);
  assert.equal(f.controller.state().active, 'theme 0');
  assert.equal(f.status.textContent, 'Imported 1 themes (1 skipped).');
  f.fileInput.files = [file('extra')];
  await f.fileInput.dispatch('change');
  assert.equal(f.status.textContent, 'You can save up to 64 Ghostty themes.');
  assert.equal(f.select.disabled, false);
});

test('defers reload during import until all files are saved', async () => {
  const f = fixture({ mode: 'ghostty', active: 'one', themes: [theme('One')] });
  let finish;
  f.fileInput.files = [file('Two'), { name: 'One', size: 1, text: () => new Promise(resolve => { finish = resolve; }) }];
  const importing = f.fileInput.dispatch('change');
  await Promise.resolve();
  const reloading = f.controller.reload();
  assert.equal(f.select.disabled, true);
  assert.deepEqual(f.controller.state().themes.map(item => item.name), ['One', 'Two']);
  finish('background=ffffff\nforeground=000000');
  await importing;
  await reloading;
  assert.deepEqual(f.controller.state().themes.map(item => item.name), ['One', 'Two']);
  assert.equal(f.controller.state().active, 'two');
  assert.equal(f.controller.state().themes[0].colors.background, '#ffffff');
  assert.deepEqual(f.controller.state(), f.saved());
  assert.equal(f.select.disabled, false);
});

test('ignores stale reload results and holds controls until all reads settle', async () => {
  const f = fixture(null);
  const resolvers = [];
  f.storage.get = () => new Promise(resolve => resolvers.push(resolve));
  const first = f.controller.reload();
  const second = f.controller.reload();
  resolvers[1]({ mode: 'dark', themes: [] });
  await second;
  assert.equal(f.controller.state().mode, 'dark');
  assert.equal(f.select.disabled, true);
  assert.equal(f.importButton.disabled, true);
  resolvers[0]({ mode: 'light', themes: [] });
  await first;
  assert.equal(f.controller.state().mode, 'dark');
  assert.equal(f.select.disabled, false);

  const older = f.controller.reload();
  const newer = f.controller.reload();
  resolvers[2]({ mode: 'system', themes: [] });
  await older;
  assert.equal(f.controller.state().mode, 'dark');
  assert.equal(f.select.disabled, true);
  resolvers[3]({ mode: 'light', themes: [] });
  await newer;
  assert.equal(f.controller.state().mode, 'light');
  assert.equal(f.select.disabled, false);

  const third = f.controller.reload();
  f.storage.get = () => ({ mode: 'light', themes: [] });
  f.controller.reload();
  assert.equal(f.controller.state().mode, 'light');
  assert.equal(f.select.disabled, true);
  resolvers[4]({ mode: 'dark', themes: [] });
  await third;
  assert.equal(f.controller.state().mode, 'light');
  assert.equal(f.select.disabled, false);
});

test('keeps an unsaved import active when a queued reload follows a save failure', async () => {
  const f = fixture(null);
  let finish;
  f.storage.set = () => { throw Error(); };
  f.fileInput.files = [{ name: 'New', size: 1, text: () => new Promise(resolve => { finish = resolve; }) }];
  const importing = f.fileInput.dispatch('change');
  const reloading = f.controller.reload();
  finish(dark);
  await importing;
  await reloading;
  assert.equal(f.controller.state().active, 'new');
  assert.equal(f.status.textContent, 'The theme is active, but the app could not save your preference.');
  assert.equal(f.select.disabled, false);
});

test('restores selector focus after saving only when the user has not moved focus', async () => {
  const f = fixture(null);
  let finish;
  f.storage.set = () => new Promise(resolve => { finish = resolve; });
  f.select.focus();
  f.select.value = 'mode:dark';
  const first = f.select.dispatch('change');
  assert.equal(f.select.disabled, true);
  assert.equal(f.doc.activeElement, f.doc.body);
  finish();
  await first;
  assert.equal(f.doc.activeElement, f.select);

  f.select.value = 'mode:light';
  const second = f.select.dispatch('change');
  const other = {};
  f.doc.activeElement = other;
  f.doc.dispatch('focusin');
  finish();
  await second;
  assert.equal(f.doc.activeElement, other);

  f.select.focus();
  f.select.value = 'mode:dark';
  const third = f.select.dispatch('change');
  f.doc.dispatch('keydown');
  finish();
  await third;
  assert.equal(f.doc.activeElement, f.doc.body);
});

for (const [kind, failedRead] of [
  ['throws', () => { throw Error('read failed'); }],
  ['rejects', () => Promise.reject(Error('read failed'))],
]) {
  test(`keeps edits disabled when the initial storage read ${kind}, until a successful reload`, async () => {
    const saved = { mode: 'ghostty', active: 'one', themes: [theme('One')] };
    const f = fixture(saved, undefined, failedRead);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.status.textContent, 'Could not read saved appearance. Reload to try again.');
    assert.equal(f.select.disabled, true);
    assert.equal(f.importButton.disabled, true);
    assert.equal(f.removeButton.disabled, true);
    let writes = 0;
    let reads = 0;
    f.storage.set = () => { writes++; };
    f.select.value = 'mode:dark';
    await f.select.dispatch('change');
    f.importButton.dispatch('click');
    f.fileInput.files = [{ name: 'New', size: 1, text: () => { reads++; return dark; } }];
    await f.fileInput.dispatch('change');
    await f.removeButton.dispatch('click');
    assert.equal(f.fileInput.clicked, undefined);
    assert.equal(reads, 0);
    assert.equal(writes, 0);
    assert.deepEqual(f.saved(), saved);

    f.storage.get = () => saved;
    await f.controller.reload();
    assert.deepEqual(f.controller.state(), saved);
    assert.equal(f.status.textContent, '');
    assert.equal(f.select.disabled, false);
    assert.equal(f.importButton.disabled, false);
    assert.equal(f.removeButton.disabled, false);
    f.select.value = 'mode:dark';
    await f.select.dispatch('change');
    assert.equal(writes, 1);
  });

  test(`preserves the active appearance when a later storage read ${kind}`, async () => {
    const saved = { mode: 'ghostty', active: 'one', themes: [theme('One')] };
    const f = fixture(saved);
    f.storage.get = failedRead;
    await f.controller.reload();
    assert.deepEqual(f.controller.state(), saved);
    assert.equal(f.root.dataset.ghostty, 'dark');
    assert.equal(f.status.textContent, 'Could not read saved appearance. Reload to try again.');
    assert.equal(f.select.disabled, true);
    assert.equal(f.removeButton.disabled, true);
  });
}

test('only the latest reload changes the storage read failure state', async () => {
  const f = fixture(null);
  const reads = [];
  f.storage.get = () => new Promise((resolve, reject) => reads.push({ resolve, reject }));
  const older = f.controller.reload();
  const newer = f.controller.reload();
  reads[1].reject(Error('read failed'));
  await newer;
  reads[0].resolve({ mode: 'dark', themes: [] });
  await older;
  assert.equal(f.select.disabled, true);
  assert.equal(f.status.textContent, 'Could not read saved appearance. Reload to try again.');
  const stale = f.controller.reload();
  const latest = f.controller.reload();
  reads[3].resolve({ mode: 'light', themes: [] });
  await latest;
  reads[2].reject(Error('stale failure'));
  await stale;
  assert.equal(f.select.disabled, false);
  assert.equal(f.controller.state().mode, 'light');
  assert.equal(f.status.textContent, '');
});

function concurrentFixtures(initial, providedLocks) {
  let tail = Promise.resolve();
  const locks = providedLocks ?? { request(name, callback) {
    assert.equal(name, 'desktop-kit:appearance');
    const result = tail.then(callback);
    tail = result.catch(() => {});
    return result;
  } };
  let saved = structuredClone(initial);
  const get = () => structuredClone(saved);
  const first = fixture(null, undefined, get, locks);
  const second = fixture(null, undefined, get, locks);
  for (const view of [first, second]) view.storage.set = state => { saved = structuredClone(state); };
  return { first, second, saved: () => saved };
}

function delayedFile(name, content = dark) {
  let start, finish;
  const started = new Promise(resolve => { start = resolve; });
  return { started, finish: () => finish(content), file: { name, size: content.length,
    text: () => { start(); return new Promise(resolve => { finish = resolve; }); } } };
}

test('serializes imports from two views and keeps the last same-theme update', async () => {
  const f = concurrentFixtures({ mode: 'system', active: null, themes: [] });
  assert.equal(f.first.root.dataset.theme, 'system');
  const delayed = delayedFile('One');
  f.first.fileInput.files = [delayed.file];
  const first = f.first.fileInput.dispatch('change');
  await delayed.started;
  f.second.fileInput.files = [file('Two'), file('ＯＮＥ', 'background=ffffff\nforeground=000000')];
  const second = f.second.fileInput.dispatch('change');
  assert.equal(f.second.select.disabled, true);
  delayed.finish();
  await Promise.all([first, second]);
  assert.deepEqual(f.saved().themes.map(item => item.name), ['ＯＮＥ', 'Two']);
  assert.equal(f.saved().themes[0].colors.background, '#ffffff');
  assert.equal(f.saved().active, 'two');
});

test('selection and removal use the latest state inside the shared lock', async () => {
  const initial = { mode: 'ghostty', active: 'one', themes: [theme('One')] };
  const f = concurrentFixtures(initial);
  const delayed = delayedFile('Two');
  f.first.fileInput.files = [delayed.file];
  const importing = f.first.fileInput.dispatch('change');
  await delayed.started;
  f.second.select.value = 'mode:light';
  const selecting = f.second.select.dispatch('change');
  delayed.finish();
  await Promise.all([importing, selecting]);
  assert.equal(f.saved().mode, 'light');
  assert.deepEqual(f.saved().themes.map(item => item.name), ['One', 'Two']);

  const another = delayedFile('Three');
  f.first.fileInput.files = [another.file];
  const importingAgain = f.first.fileInput.dispatch('change');
  await another.started;
  // The second view still shows One as active, so its removal must target One.
  f.second.select.value = 'ghostty:one';
  const selectOne = f.second.select.dispatch('change');
  another.finish();
  await Promise.all([importingAgain, selectOne]);
  assert.deepEqual(f.saved().themes.map(item => item.name), ['One', 'Two', 'Three']);
  const fourth = delayedFile('Four');
  f.first.fileInput.files = [fourth.file];
  const importingFourth = f.first.fileInput.dispatch('change');
  await fourth.started;
  const removing = f.second.removeButton.dispatch('click');
  fourth.finish();
  await Promise.all([importingFourth, removing]);
  assert.equal(f.saved().mode, 'system');
  assert.deepEqual(f.saved().themes.map(item => item.name), ['Two', 'Three', 'Four']);
});

test('rechecks capacity inside the lock for concurrent imports', async () => {
  const themes = Array.from({ length: 63 }, (_, index) => theme(`Theme ${index}`));
  const f = concurrentFixtures({ mode: 'system', active: null, themes });
  const delayed = delayedFile('First');
  f.first.fileInput.files = [delayed.file];
  const first = f.first.fileInput.dispatch('change');
  await delayed.started;
  f.second.fileInput.files = [file('Second')];
  const second = f.second.fileInput.dispatch('change');
  delayed.finish();
  await Promise.all([first, second]);
  assert.equal(f.saved().themes.length, 64);
  assert.equal(f.second.status.textContent, 'You can save up to 64 Ghostty themes.');
});

test('does not write when the read inside the lock fails', async () => {
  const f = concurrentFixtures({ mode: 'system', active: null, themes: [] });
  f.first.storage.get = () => { throw Error('read failed'); };
  f.first.select.value = 'mode:dark';
  await f.first.select.dispatch('change');
  assert.equal(f.saved().mode, 'system');
  assert.equal(f.first.select.disabled, true);
  assert.equal(f.first.status.textContent, 'Could not read saved appearance. Reload to try again.');
});

test('uses the native Web Locks API for concurrent controllers', { skip: !globalThis.navigator?.locks }, async () => {
  const f = concurrentFixtures({ mode: 'system', active: null, themes: [] }, globalThis.navigator.locks);
  const delayed = delayedFile('One');
  f.first.fileInput.files = [delayed.file];
  const first = f.first.fileInput.dispatch('change');
  await delayed.started;
  f.second.fileInput.files = [file('Two')];
  const second = f.second.fileInput.dispatch('change');
  delayed.finish();
  await Promise.all([first, second]);
  assert.deepEqual(f.saved().themes.map(item => item.name), ['One', 'Two']);
});

test('does not write if the Web Locks request fails', async () => {
  const f = concurrentFixtures({ mode: 'system', active: null, themes: [] },
    { request: () => Promise.reject(Error('lock unavailable')) });
  f.first.select.value = 'mode:dark';
  await f.first.select.dispatch('change');
  assert.equal(f.saved().mode, 'system');
  assert.equal(f.first.select.disabled, true);
  assert.equal(f.first.status.textContent, 'Could not read saved appearance. Reload to try again.');
});

test('retries an unsaved import on a later edit without losing another view’s theme', async () => {
  const f = concurrentFixtures({ mode: 'system', active: null, themes: [] });
  const save = f.first.storage.set;
  f.first.storage.set = () => { throw Error('save failed'); };
  f.first.fileInput.files = [file('Unsaved')];
  await f.first.fileInput.dispatch('change');
  assert.equal(f.first.controller.state().active, 'unsaved');
  assert.equal(f.first.status.textContent, 'The theme is active, but the app could not save your preference.');
  f.second.fileInput.files = [file('Other')];
  await f.second.fileInput.dispatch('change');
  f.first.storage.set = save;
  f.first.select.value = 'mode:light';
  await f.first.select.dispatch('change');
  assert.equal(f.saved().mode, 'light');
  assert.deepEqual(f.saved().themes.map(item => item.name), ['Other', 'Unsaved']);
  assert.deepEqual(f.first.controller.state(), f.saved());
  assert.equal(f.first.status.textContent, '');
});

test('preserves an unsaved removal and imports across reload and repeated save failures', async () => {
  const f = concurrentFixtures({ mode: 'ghostty', active: 'one', themes: [theme('One')] });
  const save = f.first.storage.set;
  f.first.storage.set = () => { throw Error('save failed'); };
  await f.first.removeButton.dispatch('click');
  assert.deepEqual(f.first.controller.state().themes, []);
  f.second.fileInput.files = [file('Other')];
  await f.second.fileInput.dispatch('change');
  await f.first.controller.reload();
  assert.deepEqual(f.first.controller.state().themes.map(item => item.name), ['Other']);
  f.first.fileInput.files = [file('New')];
  await f.first.fileInput.dispatch('change');
  assert.deepEqual(f.first.controller.state().themes.map(item => item.name), ['Other', 'New']);
  f.first.storage.set = save;
  f.first.select.value = 'mode:dark';
  await f.first.select.dispatch('change');
  assert.deepEqual(f.saved().themes.map(item => item.name), ['Other', 'New']);
  assert.equal(f.saved().mode, 'dark');
});

test('keeps unsaved themes in memory when a concurrent import fills capacity', async () => {
  const themes = Array.from({ length: 63 }, (_, index) => theme(`Theme ${index}`));
  const f = concurrentFixtures({ mode: 'system', active: null, themes });
  const save = f.first.storage.set;
  f.first.storage.set = () => { throw Error('save failed'); };
  f.first.fileInput.files = [file('Unsaved')];
  await f.first.fileInput.dispatch('change');
  f.second.fileInput.files = [file('Other')];
  await f.second.fileInput.dispatch('change');
  f.first.storage.set = save;
  f.first.select.value = 'mode:light';
  await f.first.select.dispatch('change');
  assert.equal(f.saved().themes.length, 64);
  assert.equal(f.first.controller.state().themes.length, 65);
  assert.equal(f.first.status.textContent, 'You can save up to 64 Ghostty themes.');
  f.first.select.value = 'ghostty:unsaved';
  await f.first.select.dispatch('change');
  await f.first.removeButton.dispatch('click');
  assert.equal(f.saved().themes.length, 64);
  assert.equal(f.saved().themes.at(-1).name, 'Other');
});

test('retries a failed same-name update after another view changes that theme', async () => {
  const initial = { mode: 'ghostty', active: 'one', themes: [theme('One')] };
  const f = concurrentFixtures(initial);
  const save = f.first.storage.set;
  f.first.storage.set = () => { throw Error('save failed'); };
  f.first.fileInput.files = [file('ONE', 'background=ffffff\nforeground=000000')];
  await f.first.fileInput.dispatch('change');
  f.second.fileInput.files = [file('one', 'background=333333\nforeground=ffffff')];
  await f.second.fileInput.dispatch('change');
  f.first.storage.set = save;
  f.first.select.value = 'mode:dark';
  await f.first.select.dispatch('change');
  assert.equal(f.saved().themes[0].name, 'ONE');
  assert.equal(f.saved().themes[0].colors.background, '#ffffff');
});

test('treats every non-string active value as invalid without discarding themes', () => {
  for (const active of [{ toString: null }, 0, false, null, ['one']]) {
    const raw = { mode: 'ghostty', active, themes: [theme('One'), theme('Two')] };
    assert.deepEqual(restoreAppearanceState(raw, { roles }),
      { mode: 'system', active: 'one', themes: [theme('One'), theme('Two')] });
  }
});

for (const [kind, wrap] of [
  ['synchronous', value => value],
  ['asynchronous', value => Promise.resolve(value)],
]) {
  test(`${kind} malformed active values preserve valid themes on startup and save`, async () => {
    const raw = { mode: 'ghostty', active: { toString: null }, themes: [theme('One'), theme('Two')] };
    const f = fixture(raw, undefined, () => wrap(raw));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.controller.state(), { mode: 'system', active: 'one', themes: [theme('One'), theme('Two')] });
    assert.equal(f.select.disabled, false);
    f.select.value = 'mode:light';
    await f.select.dispatch('change');
    assert.deepEqual(f.saved().themes, [theme('One'), theme('Two')]);
    assert.equal(f.saved().mode, 'light');
  });

  test(`${kind} exceptions while accepting storage block edits until successful reload`, async () => {
    const original = { mode: 'ghostty', active: 'one', themes: [theme('One'), theme('Two')] };
    const bad = { mode: 'ghostty', get themes() { throw Error('invalid record'); } };
    const startup = fixture(original, undefined, () => wrap(bad));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(startup.select.disabled, true);
    assert.equal(startup.status.textContent, 'Could not read saved appearance. Reload to try again.');
    startup.storage.get = () => wrap(original);
    await startup.controller.reload();
    assert.deepEqual(startup.controller.state(), original);
    assert.equal(startup.select.disabled, false);
    const f = fixture(original);
    f.storage.get = () => wrap(bad);
    await f.controller.reload();
    assert.deepEqual(f.controller.state(), original);
    assert.equal(f.root.dataset.ghostty, 'dark');
    assert.equal(f.status.textContent, 'Could not read saved appearance. Reload to try again.');
    assert.equal(f.select.disabled, true);
    assert.equal(f.importButton.disabled, true);
    assert.equal(f.removeButton.disabled, true);
    let writes = 0;
    f.storage.set = () => { writes++; };
    f.select.value = 'mode:light';
    await f.select.dispatch('change');
    f.fileInput.files = [file('New')];
    await f.fileInput.dispatch('change');
    await f.removeButton.dispatch('click');
    assert.equal(writes, 0);
    f.storage.get = () => wrap(original);
    await f.controller.reload();
    assert.equal(f.select.disabled, false);
    assert.equal(f.status.textContent, '');
    assert.deepEqual(f.controller.state(), original);
  });
}
