import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  createTagFilterState,
  mountTagFilter,
  mountTagList,
  mountTagManager,
  sortTags,
  tagKey,
} from './tags.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

class Element {
  constructor(doc, tag = 'div') {
    this.ownerDocument = doc;
    this.tag = tag;
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.checked = false;
    this.open = false;
    this.required = false;
    this.scrollTop = 0;
    this._text = '';
  }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.children = []; }
  get selectedOptions() {
    const match = this.children.find(child => child.value === this.value);
    return match ? [match] : [];
  }
  appendChild(child) { this.children.push(child); return child; }
  replaceChildren() { this.children = []; this._text = ''; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  querySelectorAll(tag) {
    return this.children.flatMap(child => [...(child.tag === tag ? [child] : []), ...child.querySelectorAll(tag)]);
  }
  fire(type, event = { preventDefault() {} }) {
    for (const fn of this.listeners[type] ?? []) fn(event);
  }
  click() { this.fire('click'); }
  focus() { this.ownerDocument.activeElement = this; }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire('close'); }
}

function makeDoc() {
  const doc = { activeElement: null };
  doc.createElement = tag => new Element(doc, tag);
  return doc;
}

test('module includes MIT notice and avoids unsafe dynamic APIs', () => {
  const source = readFileSync(new URL('./tags.mjs', import.meta.url), 'utf8');
  assert.match(source, /MIT License/);
  assert.doesNotMatch(source, /\.innerHTML\s*=|\beval\(|\bnew Function\(/);
});

test('tagKey and sortTags normalize Unicode width, case, and numeric order', () => {
  assert.equal(tagKey('  Ｆantasy  '), 'fantasy');
  assert.equal(tagKey('E\u0301lf'), 'e\u0301lf'.normalize('NFKC'));
  assert.equal(tagKey(null), '');
  const tags = [
    { name: 'Tag 10', count: 2 },
    { name: 'alpha', count: 1 },
    { name: 'Tag 2', count: 2 },
    { name: 'Magic', count: 5 },
  ];
  assert.deepEqual(sortTags(tags, 'count').map(t => t.name), ['Magic', 'Tag 2', 'Tag 10', 'alpha']);
  assert.deepEqual(sortTags(tags, 'popular').map(t => t.name), ['Magic', 'Tag 2', 'Tag 10', 'alpha']);
  assert.deepEqual(sortTags(tags, 'name').map(t => t.name), ['alpha', 'Magic', 'Tag 2', 'Tag 10']);
});

test('createTagFilterState manages include, exclude, untagged, suggestions, and registry edits', () => {
  const state = createTagFilterState();
  assert.equal(state.active, false);
  assert.equal(state.add('  '), false);
  assert.equal(state.add('Music', 'include'), true);
  assert.equal(state.add('Ｆull', 'exclude'), true);
  assert.equal(state.add('music', 'exclude'), true);
  assert.deepEqual(state.includes(), []);
  assert.deepEqual(state.excludes(), ['Ｆull', 'music']);
  assert.equal(state.toggle('music', 'exclude'), true);
  assert.equal(state.add('Old', 'include'), true);
  state.setUntagged(true);
  assert.equal(state.active, true);

  assert.deepEqual(
    state.suggest([
      { name: 'full', count: 9 },
      { name: 'Go', count: 4 },
      { name: 'Golang', count: 2 },
      { name: 'Old', count: 8 },
    ], 'ＧＯ').map(t => t.name),
    ['Go', 'Golang'],
  );

  assert.equal(state.applyChange('rename', 'OLD', 'New'), true);
  assert.deepEqual(state.includes(), ['New']);
  assert.equal(state.add('Target', 'exclude'), true);
  assert.equal(state.applyChange('merge', 'new', 'TARGET'), true);
  assert.deepEqual(state.includes(), []);
  assert.deepEqual(state.excludes(), ['Ｆull', 'Target']);
  assert.equal(state.applyChange('remove', 'full'), true);
  assert.deepEqual(state.excludes(), ['Target']);
  assert.equal(state.applyChange('delete', 'target'), true);
  assert.equal(state.size, 0);
  assert.equal(state.untagged, true);
  state.clear();
  assert.equal(state.active, false);
});

test('mountTagFilter renders suggestions, chips, untagged toggle, and Enter selection', () => {
  const doc = makeDoc();
  const panel = doc.createElement('details');
  panel.open = true;
  const input = doc.createElement('input');
  const mode = doc.createElement('select');
  mode.value = 'include';
  const suggestions = doc.createElement('div');
  const message = doc.createElement('p');
  const active = doc.createElement('div');
  const clear = doc.createElement('button');
  const untagged = doc.createElement('input');
  let changes = 0;
  const filter = mountTagFilter({
    doc, panel, input, mode, suggestions, message, active, clear, untagged,
    allowCustom: true,
    onChange: () => { changes++; },
  });
  filter.setSuggestions([
    { name: 'music', count: 4 },
    { name: 'noise', count: 1 },
    { name: 'news', count: 2 },
  ]);
  assert.deepEqual(suggestions.querySelectorAll('button').map(b => b.textContent), ['music (4)', 'news (2)', 'noise (1)']);
  input.value = 'n';
  input.fire('input');
  assert.deepEqual(suggestions.querySelectorAll('button').map(b => b.textContent), ['news (2)', 'noise (1)']);
  input.fire('keydown', { key: 'ArrowDown', isComposing: false, preventDefault() {} });
  assert.equal(doc.activeElement, suggestions.querySelectorAll('button')[0]);
  mode.value = 'exclude';
  input.fire('keydown', { key: 'Enter', isComposing: false, preventDefault() {} });
  assert.deepEqual(filter.state.excludes(), ['news']);
  assert.equal(changes, 1);
  assert.equal(clear.hidden, false);
  input.value = 'custom';
  input.fire('input');
  input.fire('keydown', { key: 'Enter', isComposing: false, preventDefault() {} });
  assert.deepEqual(filter.state.excludes(), ['news', 'custom']);
  untagged.checked = true;
  untagged.fire('change');
  assert.equal(filter.state.untagged, true);
  clear.click();
  assert.equal(filter.state.active, false);
  assert.equal(untagged.checked, false);
  assert.equal(clear.hidden, true);
});

test('mountTagList hides single-use tags without a query when configured and sorts both ways', () => {
  const doc = makeDoc();
  const search = doc.createElement('input');
  const sort = doc.createElement('select');
  sort.value = 'count';
  const list = doc.createElement('ul');
  const status = doc.createElement('p');
  let selected = null;
  const tagList = mountTagList({
    doc, search, sort, list, status,
    hideSingleWithoutQuery: true,
    onSelect: tag => { selected = tag.name; },
  });
  tagList.setTags([
    { name: 'Magic', count: 3 },
    { name: 'Solo', count: 1 },
    { name: 'Alpha', count: 2 },
  ]);
  assert.deepEqual(list.querySelectorAll('button').map(b => b.textContent), ['Magic (3)', 'Alpha (2)']);
  assert.match(status.textContent, /1 tags on only one item/);
  sort.value = 'name';
  sort.fire('change');
  assert.deepEqual(list.querySelectorAll('button').map(b => b.textContent), ['Alpha (2)', 'Magic (3)']);
  search.value = 'sol';
  search.fire('input');
  assert.deepEqual(list.querySelectorAll('button').map(b => b.textContent), ['Solo (1)']);
  list.querySelectorAll('button')[0].click();
  assert.equal(selected, 'Solo');
});

test('mountTagManager resets stale previews, enforces confirmation, and ignores stale preview responses', async () => {
  const doc = makeDoc();
  const dialog = doc.createElement('dialog');
  const openButton = doc.createElement('button');
  const form = doc.createElement('form');
  const fields = doc.createElement('fieldset');
  const action = doc.createElement('select');
  action.value = 'create';
  const source = doc.createElement('select');
  const name = doc.createElement('input');
  const value = doc.createElement('input');
  const target = doc.createElement('select');
  const submit = doc.createElement('button');
  const close = doc.createElement('button');
  const previewBox = doc.createElement('div');
  const previewContent = doc.createElement('div');
  const applyControls = doc.createElement('div');
  const confirm = doc.createElement('input');
  const apply = doc.createElement('button');
  const status = doc.createElement('p');
  const previews = [];
  const applied = [];
  const manager = mountTagManager({
    doc, dialog, openButton, form, fields, action, source, name, value, target, submit, close,
    previewBox, previewContent, applyControls, confirm, apply, status,
    valueLabels: { create: 'Description', alias: 'New alias' },
    loadCatalog: async () => ({ tags: [{ name: 'old', count: 2 }, { name: 'new', count: 1 }], revision: 'r1' }),
    submitDirect: async args => ({ status: `Direct ${args.action}: ${args.name}` }),
    previewChange: () => {
      const pending = deferred();
      previews.push(pending);
      return pending.promise;
    },
    applyChange: async current => { applied.push(current); return { status: 'Applied!' }; },
    renderPreview: (container, preview) => { container.textContent = preview.text; },
  });

  await manager.open();
  assert.equal(dialog.open, true);
  assert.equal(value.hidden, false);

  action.value = 'merge';
  action.fire('change');
  source.value = 'old';
  target.value = 'new';
  const stalePreview = form.fire('submit', { preventDefault() {} });
  // Edit while preview request is in flight: response must be dropped.
  target.fire('change');
  previews[0].resolve({ text: 'stale' });
  await stalePreview;
  await tick();
  assert.equal(previewBox.hidden, true);

  const freshPreview = form.fire('submit', { preventDefault() {} });
  previews[1].resolve({ text: 'merge old into new' });
  await freshPreview;
  await tick();
  assert.equal(previewBox.hidden, false);
  assert.equal(previewContent.textContent, 'merge old into new');
  assert.equal(apply.disabled, true);

  // Editing invalidates the preview and disables Apply.
  name.value = 'changed';
  name.fire('input');
  assert.equal(previewBox.hidden, true);
  assert.equal(apply.disabled, true);
  await apply.click();
  assert.equal(applied.length, 0);

  // Confirm checkbox gates Apply.
  const finalPreview = form.fire('submit', { preventDefault() {} });
  previews[2].resolve({ text: 'ready' });
  await finalPreview;
  await tick();
  confirm.checked = true;
  confirm.fire('change');
  assert.equal(apply.disabled, false);
  apply.click();
  await tick();
  assert.equal(applied.length, 1);
  assert.equal(applied[0].source, 'old');
  assert.equal(applied[0].target, 'new');
});
