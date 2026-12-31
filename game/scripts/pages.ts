/** After a build: version.json and the redirects, so the site works from the repo root, from /docs or from an Actions upload. */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../../', import.meta.url), at = (p: string) => new URL(p, root);
const version = readFileSync(at('VERSION'), 'utf8').trim(), html = readFileSync(at('docs/play/index.html'));
writeFileSync(at('docs/play/version.json'), JSON.stringify({ version, build: createHash('sha256').update(html).digest('hex').slice(0, 12) }) + '\n');
const go = (to: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Zapovia Blackout</title>
<meta http-equiv="refresh" content="0; url=${to}"><link rel="canonical" href="${to}"></head>
<body><p><a href="${to}">Play Zapovia Blackout</a></p></body></html>
`;
writeFileSync(at('index.html'), go('docs/play/')); writeFileSync(at('docs/index.html'), go('play/'));
writeFileSync(at('.nojekyll'), ''); writeFileSync(at('docs/.nojekyll'), '');
console.log(`docs/play is version ${version}`);
