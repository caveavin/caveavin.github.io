// The colors of app/style.css: every text must be readable, whatever the kind of wine and the theme.
import { COLORS } from '../app/js/records.js';
import { equal, read, test } from './harness.js';

const css = (await read('../app/style.css')).replace(/\/\*[\s\S]*?\*\//g, '');
const dark = [...css.matchAll(/@media \(prefers-color-scheme: dark\) \{([\s\S]*?\n)\}/g)].map(([, block]) => block).join('');
const light = css.replace(/@media \(prefers-color-scheme: dark\) \{[\s\S]*?\n\}/g, '');

// The variables that the rules of a text give to a selector.
const variables = (text, selector) => Object.fromEntries([...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(',').map((s) => s.trim()).includes(selector))
  .flatMap(([, , rules]) => [...rules.matchAll(/--([\w-]+): (#[0-9a-f]+)/g)].map(([, name, value]) => [name, value])));

const luminance = (hex) => {
  const digits = hex.length === 4 ? [...hex.slice(1)].map((d) => d + d) : hex.slice(1).match(/../g);
  const [r, g, b] = digits.map((d) => parseInt(d, 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

// WCAG: 4.5 for a text, 3 for an icon.
const NEEDED = [['on-wine', 'wine', 4.5], ['accent', 'card', 4.5], ['accent', 'bg', 4.5], ['ink', 'tint', 4.5], ['accent', 'tint', 3], ['ink', 'alert', 4.5]];

await test('the texts are readable in the color of every wine, in both themes', () => {
  equal([contrast('#fff', '#000'), contrast('#777', '#777')], [21, 1]);
  const weak = [];
  for (const [theme, text] of [['light', light], ['dark', dark]]) {
    for (const color of COLORS) {
      const own = variables(text, `[data-color="${color}"]`);
      equal([theme, color, Object.keys(own)], [theme, color, ['wine', 'on-wine', 'accent', 'tint']]);
      const all = { ...variables(text, ':root'), ...own };
      for (const [front, back, needed] of NEEDED) if (!(contrast(all[front], all[back]) >= needed)) weak.push(`${theme} ${color}: ${front} on ${back}`);
    }
  }
  equal(weak, []);
});
await test('an error and a deletion never take the color of a wine', () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selectors]) => /\.(?:problem|danger)\b/.test(selectors));
  equal(rules.length > 1, true);
  equal(rules.filter(([, , rule]) => /var\(--(?:wine|on-wine|accent|tint)\)/.test(rule)).map(([, selectors]) => selectors.trim()), []);
});
