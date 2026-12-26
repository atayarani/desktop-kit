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
