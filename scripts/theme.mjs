// Theme tooling: `node scripts/theme.mjs <new|check|build> [--id <theme>] [--from <theme>]`
import { cpSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const themesDir = join(root, 'src', 'themes');
// Present only in a workspace that has both repositories side by side.
const backendCatalog = resolve(root, '..', 'Mecart backend', 'AppDAL', 'Entities', 'ThemeCatalog.generated.cs');

const BUILT_IN = ['classic', 'cards', 'editorial', 'discovery'];
const ENGINE = '^1.0';
const ID = /^[a-z][a-z0-9-]{1,30}$/;
const KINDS = ['classic_hero', 'hero', 'products', 'banner', 'features', 'brands', 'categories', 'product_carousel', 'testimonials',
  'hero_slider', 'categories_grid', 'countdown', 'newsletter', 'stats', 'cta_full', 'video', 'video_carousel', 'markdown'];
const PRESET_COLORS = ['primaryColor', 'secondaryColor', 'accentColor', 'surfaceColor', 'cardBgColor', 'borderColor', 'textColor',
  'navbarBgColor', 'navbarTextColor', 'footerBgColor', 'footerTextColor', 'btnPrimaryBg', 'btnPrimaryText'];
const PRESET_RADII = ['borderRadius', 'buttonBorderRadius', 'productCardBorderRadius', 'searchBorderRadius'];
const PRESET_OTHER = ['fontFamily', 'cardShadowStyle'];
const SAFE_LINK = /^\/(menu|account)(\?[a-zA-Z0-9%_=&+.,-]*)?$/;
const SAFE_IMAGE = /^(https:\/\/|\/assets\/)[^\s"'\\]*$/;

const themeIds = () => readdirSync(themesDir, { withFileTypes: true })
  .filter(e => e.isDirectory() && !e.name.startsWith('_')).map(e => e.name).sort();

const read = (id, file) => readFileSync(join(themesDir, id, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const readJson = (id, file) => JSON.parse(read(id, file));

async function checkCss(id, css, fail) {
  const { default: postcss } = await import('postcss');
  const scope = `[data-theme="${id}"] .storefront-wrapper`;
  let tree;
  try { tree = postcss.parse(css); } catch (error) { return fail(`styles.css: ${error.reason ?? error.message}`); }
  tree.walkAtRules(rule => {
    if (!['media', 'supports', 'container', 'keyframes'].includes(rule.name)) fail(`styles.css: @${rule.name} is not allowed`);
    if (rule.name === 'keyframes' && !rule.params.startsWith(`${id}-`)) fail(`styles.css: keyframes "${rule.params}" must start with "${id}-"`);
  });
  tree.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && rule.parent.name === 'keyframes') return;
    for (const selector of postcss.list.comma(rule.selector)) {
      if (!selector.startsWith(`${scope} `) && selector !== scope) fail(`styles.css: "${selector}" must start with ${scope}`);
      if (/checkout|payment/i.test(selector)) fail(`styles.css: themes cannot restyle checkout or payment ("${selector}")`);
    }
  });
  tree.walkDecls(decl => {
    if (/url\s*\(\s*['"]?\s*(https?:|\/\/|data:)|expression\s*\(|javascript:|\\/i.test(decl.value))
      fail(`styles.css: unsafe value in "${decl.prop}"`);
  });
}

async function check(id) {
  const errors = [];
  const fail = message => errors.push(message);
  if (!ID.test(id) || BUILT_IN.includes(id)) return [`"${id}" is not a valid theme id`];
  for (const file of ['theme.json', 'templates/home.json', 'styles.css'])
    if (!existsSync(join(themesDir, id, file))) fail(`missing ${file}`);
  if (errors.length) return errors;

  let manifest, home;
  try { manifest = readJson(id, 'theme.json'); home = readJson(id, 'templates/home.json'); }
  catch (error) { return [`invalid JSON: ${error.message}`]; }

  if (manifest.id !== id) fail('theme.json: id must match the folder name');
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? '')) fail('theme.json: version must be semver (1.0.0)');
  if (manifest.engine !== ENGINE) fail(`theme.json: engine must be "${ENGINE}"`);
  for (const key of ['name', 'description'])
    if (!manifest[key]?.ar?.trim() || !manifest[key]?.en?.trim()) fail(`theme.json: ${key} needs ar and en`);
  if (!manifest.author?.name) fail('theme.json: author.name is required');
  if (!Array.isArray(manifest.categories) || !manifest.categories.length) fail('theme.json: categories is required');
  if (!/^bi-[a-z0-9-]+$/.test(manifest.icon ?? '')) fail('theme.json: icon must be a Bootstrap Icons class');
  for (const [key, value] of Object.entries(manifest.preset ?? {})) {
    if (PRESET_COLORS.includes(key) ? !/^#[0-9a-fA-F]{6}$/.test(value)
      : PRESET_RADII.includes(key) ? !/^\d{1,3}px$/.test(value)
        : !PRESET_OTHER.includes(key) || !/^[A-Za-z0-9 -]{1,40}$/.test(value)) fail(`theme.json: invalid preset "${key}"`);
  }

  const sections = home.sections;
  if (!Array.isArray(sections) || !sections.length || sections.length > 16) return [...errors, 'home.json: 1 to 16 sections are required'];
  if (sections.filter(s => s.kind === 'products' || s.kind === 'product_carousel').length > 8) fail('home.json: at most 8 product sections');
  sections.forEach((s, i) => {
    const at = `home.json: section ${i + 1}`;
    if (!KINDS.includes(s.kind)) fail(`${at}: unknown kind "${s.kind}"`);
    for (const key of ['id', 'productIds', 'categoryId']) if (key in s) fail(`${at}: "${key}" is store specific`);
    if (s.source && !['featured', 'latest', 'offers', 'bestsellers'].includes(s.source)) fail(`${at}: source "${s.source}" is not portable`);
    if (s.limit !== undefined && !(s.limit >= 1 && s.limit <= 12)) fail(`${at}: limit must be 1 to 12`);
    if (s.markdownContent) fail(`${at}: themes cannot ship HTML content`);
    for (const entry of [s, ...(s.items ?? []), ...(s.slides ?? [])]) {
      if (entry.link && !SAFE_LINK.test(entry.link)) fail(`${at}: unsafe link "${entry.link}"`);
      for (const key of ['imageUrl', 'mobileImageUrl'])
        if (entry[key] && !SAFE_IMAGE.test(entry[key])) fail(`${at}: unsafe ${key}`);
    }
  });

  await checkCss(id, read(id, 'styles.css'), fail);
  return errors;
}

/** Every generated file, computed in memory so `check` can detect a stale one. */
function generate() {
  const header = '// Generated by scripts/theme.mjs. Do not edit.\n';
  const files = new Map();
  const ids = themeIds();
  for (const id of ids) {
    const assets = { css: read(id, 'styles.css'), home: readJson(id, 'templates/home.json').sections };
    files.set(join(themesDir, id, 'theme.generated.ts'),
      `${header}import type { ThemeAssets } from '../_sdk/theme.types';\n\n` +
      `const assets: ThemeAssets = ${JSON.stringify(assets, null, 2)};\n\nexport default assets;\n`);
  }
  const entries = ids.map(id =>
    `  {\n    manifest: ${JSON.stringify(readJson(id, 'theme.json'))},\n` +
    `    load: () => import('./${id}/theme.generated').then(m => m.default),\n  },\n`).join('');
  files.set(join(themesDir, 'registry.generated.ts'),
    `${header}import type { ThemeEntry } from './_sdk/theme.types';\n\nexport const THEMES: ThemeEntry[] = [\n${entries}];\n`);
  if (existsSync(dirname(backendCatalog))) {
    files.set(backendCatalog,
      `${header}namespace AppDAL.Entities;\n\npublic static partial class ThemeCatalog\n{\n` +
      `    private static string[] Packaged => [${ids.map(id => `"${id}"`).join(', ')}];\n}\n`);
  }
  return files;
}

function build() {
  for (const [path, content] of generate()) {
    if (!existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== content) writeFileSync(path, content);
  }
}

const [command, ...args] = process.argv.slice(2);
const option = name => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };

if (command === 'build') {
  build();
} else if (command === 'new') {
  const id = option('id'), from = option('from') ?? 'souq';
  if (!id || !ID.test(id) || BUILT_IN.includes(id) || existsSync(join(themesDir, id))) throw new Error('Pass --id with a new, lowercase theme id.');
  if (!themeIds().includes(from)) throw new Error(`Unknown source theme "${from}".`);
  cpSync(join(themesDir, from), join(themesDir, id), { recursive: true, filter: source => !source.endsWith('theme.generated.ts') });
  writeFileSync(join(themesDir, id, 'theme.json'), JSON.stringify({ ...readJson(id, 'theme.json'), id, version: '0.1.0', name: { ar: id, en: id } }, null, 2) + '\n');
  writeFileSync(join(themesDir, id, 'styles.css'), read(id, 'styles.css').replaceAll(`[data-theme="${from}"]`, `[data-theme="${id}"]`).replaceAll(`@keyframes ${from}-`, `@keyframes ${id}-`));
  build();
  console.log(`Created src/themes/${id}. Edit it, then run: npm run theme:build && npm run theme:check`);
} else if (command === 'check') {
  const ids = option('id') ? [option('id')] : themeIds();
  let failed = false;
  for (const id of ids) {
    const errors = await check(id);
    failed ||= errors.length > 0;
    console.log(errors.length ? `FAIL ${id}\n  - ${errors.join('\n  - ')}` : `PASS ${id}`);
  }
  if (!failed) {
    for (const [path, content] of generate()) {
      if (!existsSync(path) || readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== content) {
        failed = true;
        console.log(`FAIL stale generated file: ${path} (run npm run theme:build)`);
      }
    }
  }
  process.exitCode = failed ? 1 : 0;
} else {
  console.log('Usage: node scripts/theme.mjs <new|check|build> [--id <theme>] [--from <theme>]');
  process.exitCode = 1;
}
