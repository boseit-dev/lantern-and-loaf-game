// Keeps README release details in step with the public releases in boseit-dev/boseit-builds.
// Text between <!-- sync:KIND:SLUG --> and <!-- /sync --> is regenerated; everything else is left alone.
//   KIND: version (1.8.8), date (15 December 2026), downloads (table), checksums (table),
//         history (last 8 releases), catalogue (SLUG "all")
//   node sync-readme.mjs README.md [more.md...]     rewrites the files, prints what changed
//   node sync-readme.mjs --check README.md          exits 1 if anything is out of date (no writes)
// No dependencies (Node 20+). A copy of this file lives in each public repo as .github/sync-readme.mjs,
// run by .github/workflows/sync-release-info.yml; keep the copies identical.
import fs from 'node:fs';

export const GAMES = {
  'grand-apex': { title: 'Grand Apex', site: 'https://grandapex.vercel.app' },
  cookfaster: { title: 'CookFaster', site: 'https://cookfaster.vercel.app' },
  'dispatch-911': { title: 'DISPATCH 911', site: 'https://dispatch911.vercel.app' },
  'night-shift': { title: 'Night Shift', site: 'https://nightshiftgame.vercel.app' },
  rigsmith: { title: 'RIGSMITH', site: 'https://rigsmithgame.vercel.app' },
  'lantern-and-loaf': { title: 'Lantern & Loaf', site: 'https://lanternandloaf.vercel.app' },
};
const BLURB = {
  'grand-apex': 'Formula-style racing game',
  cookfaster: 'Chaotic co-op cooking game for 1 to 10 chefs',
  'dispatch-911': 'Emergency dispatch simulator',
  'night-shift': 'First-person convenience-store horror game',
  rigsmith: 'PC building and repair simulator',
  'lantern-and-loaf': 'Cosy magical bakery adventure',
};

// One file per platform and processor: the installer or disk image when there is one, otherwise the zip.
// Linux builds are left out of the listings on purpose (only Grand Apex has one; its website offers it).
export const KINDS = [
  { re: /windows-x64-setup\.exe$/, label: 'Windows installer (64-bit)', platforms: ['windows'] },
  { re: /windows-x64\.zip$/, label: 'Windows (64-bit, zip)', platforms: ['windows'], unless: /windows-x64-setup\.exe$/ },
  { re: /macos-universal\.zip$/, label: 'macOS (Apple silicon and Intel)', platforms: ['osx'] },
  { re: /macos-arm64\.dmg$/, label: 'macOS, Apple silicon', platforms: ['osx'] },
  { re: /macos-arm64\.zip$/, label: 'macOS, Apple silicon (zip)', platforms: ['osx'], unless: /macos-arm64\.dmg$/ },
  { re: /macos-x64\.dmg$/, label: 'macOS, Intel', platforms: ['osx'] },
  { re: /macos-x64\.zip$/, label: 'macOS, Intel (zip)', platforms: ['osx'], unless: /macos-x64\.dmg$/ },
];
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
export const auDate = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });
export const mb = (n) => `${Math.round(n / 1e6)} MB`;

// Newest public (not draft, not pre-release) release of each game, with its download files.
export async function latest() {
  const headers = { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const r = await fetch('https://api.github.com/repos/boseit-dev/boseit-builds/releases?per_page=100', { headers });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const releases = (await r.json()).filter((x) => !x.draft && !x.prerelease);
  const out = {};
  for (const slug of Object.keys(GAMES)) {
    const tag = new RegExp(`^${slug}-v?(\\d+\\.\\d+\\.\\d+)$`);
    const rels = releases.filter((x) => tag.test(x.tag_name)).sort((a, b) => cmp(b.tag_name.match(tag)[1], a.tag_name.match(tag)[1])), rel = rels[0];
    if (!rel) continue;
    const names = rel.assets.map((a) => a.name);
    const files = KINDS.flatMap((k) => {
      const a = rel.assets.find((x) => k.re.test(x.name) && x.state === 'uploaded');
      if (!a || (k.unless && names.some((n) => k.unless.test(n)))) return [];
      return [{ label: k.label, name: a.name, url: a.browser_download_url, size: a.size, platforms: k.platforms, sha256: (a.digest || '').replace(/^sha256:/, '') }];
    });
    out[slug] = { slug, ...GAMES[slug], version: rel.tag_name.match(tag)[1], released: rel.published_at, page: rel.html_url, files,
      history: rels.slice(0, 8).map((x) => ({ version: x.tag_name.match(tag)[1], released: x.published_at, page: x.html_url })) };
  }
  return out;
}

const render = {
  version: (g) => g.version,
  date: (g) => auDate(g.released),
  downloads: (g) => `\n| Build | Download | Size |\n|---|---|---|\n${g.files.map((f) => `| ${f.label} | [${f.name}](${f.url}) | ${mb(f.size)} |`).join('\n')}\n`,
  checksums: (g) => `\n| File | SHA-256 |\n|---|---|\n${g.files.map((f) => `| \`${f.name}\` | \`${f.sha256 || 'not published'}\` |`).join('\n')}\n`,
  history: (g) => `\n| Version | Released | Release notes |\n|---|---|---|\n${g.history.map((h) => `| ${h.version} | ${auDate(h.released)} | [What's new in ${h.version}](${h.page}) |`).join('\n')}\n`,
  catalogue: (_, all) => `\n| Game | What it is | Latest version | Released | Downloads | Official website |\n|---|---|---|---|---|---|\n${Object.values(all).map((g) =>
    `| **${g.title}** | ${BLURB[g.slug]} | [${g.version}](${g.page}) | ${auDate(g.released)} | ${g.files.map((f) => `[${f.label.replace(/ \(zip\)$/, '')}](${f.url})`).join('<br>')} | [${g.site.replace('https://', '')}](${g.site}) |`).join('\n')}\n`,
};

export function apply(text, all) {
  return text.replace(/<!-- sync:(\w+):([\w-]+) -->[\s\S]*?<!-- \/sync -->/g, (whole, kind, slug) => {
    const g = all[slug];
    if (!render[kind] || (slug !== 'all' && !g)) return whole;
    return `<!-- sync:${kind}:${slug} -->${render[kind](g, all)}<!-- /sync -->`;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes('--check');
  const files = process.argv.slice(2).filter((a) => a !== '--check');
  const all = await latest();
  let stale = 0;
  for (const f of files) {
    const before = fs.readFileSync(f, 'utf8'), after = apply(before, all);
    if (before === after) { console.log(`${f}: up to date`); continue; }
    stale++;
    if (!check) fs.writeFileSync(f, after);
    console.log(`${f}: ${check ? 'out of date' : 'updated'}`);
  }
  if (check && stale) process.exit(1);
}
