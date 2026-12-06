// Islands share dist/index.html with the vanilla app, so their stylesheet must not reuse the app's names
// (AGENTS.md, "UI stack"). Two directions matter:
// - a Tailwind utility (.hidden, .grid, ...) would restyle any app element that carries that class;
// - an app rule written for that class would restyle the island.
// A theme variable that islands.css sets on :root would also replace an app variable of the same name.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const unescape = name => name.replace(/\\(.)/g, '$1');

export function islandNames(css) {
  const classes = new Set();
  // Class selectors, escaped as Tailwind writes them (.\@min-\[420px\]\/approval\:block).
  for (const [, name] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.((?:[A-Za-z_-]|\\.)(?:[\w-]|\\.)*)(?=[^{}]*\{)/g)) classes.add(unescape(name));
  const variables = new Set();
  for (const [, body] of css.matchAll(/:root,:host\{([^}]*)\}/g)) {
    for (const [, name] of body.matchAll(/(--[\w-]+):/g)) variables.add(name);
  }
  return { classes, variables };
}

export function appNames(dist) {
  const files = readdirSync(dist).filter(name => /\.(?:html|css|js)$/.test(name)).map(name => [name, readFileSync(join(dist, name), 'utf8')]);
  const used = new Map(), styled = new Map(), variables = new Map();
  const note = (map, name, file) => { if (!map.has(name)) map.set(name, file); };
  for (const [file, text] of files) {
    const styles = file.endsWith('.css') ? [text] : file.endsWith('.html') ? [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]) : [];
    for (const sheet of styles) {
      for (const [, name] of sheet.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(-?[A-Za-z_][\w-]*)(?=[^{};]*\{)/g)) note(styled, name, file);
    }
    for (const [, list] of text.matchAll(/\bclass(?:Name)?\s*=\s*["'`]([^"'`]*)["'`]/g)) for (const name of list.split(/\s+/).filter(Boolean)) note(used, name, file);
    for (const [, args] of text.matchAll(/classList\.(?:add|remove|toggle|contains|replace)\(([^)]*)\)/g)) {
      for (const [, name] of args.matchAll(/["'`]([\w-]+)["'`]/g)) note(used, name, file);
    }
    // The vanilla html(tag, className, text) helper.
    for (const [, list] of text.matchAll(/\bhtml\(\s*["'`]\w+["'`]\s*,\s*["'`]([^"'`]*)["'`]/g)) for (const name of list.split(/\s+/).filter(Boolean)) note(used, name, file);
    for (const [, name] of text.matchAll(/(--[\w-]+)\s*:/g)) note(variables, name, file);
  }
  return { used, styled, variables };
}

// Class names the islands deliberately share with the app: the island renders them so existing CSS and QA keep applying.
export const shared = new Set(['approval-lock', 'approval-identity', 'compass-ui']);

export function collisions(css, dist) {
  const island = islandNames(css), app = appNames(dist), found = [];
  for (const name of island.classes) {
    if (shared.has(name)) continue;
    if (app.used.has(name)) found.push(`class .${name} is also used by the app (${app.used.get(name)})`);
    if (app.styled.has(name)) found.push(`class .${name} is also styled by the app (${app.styled.get(name)})`);
  }
  for (const name of island.variables) {
    if (app.variables.has(name)) found.push(`variable ${name} is also set by the app (${app.variables.get(name)})`);
  }
  return found;
}
