// Measure the repo's numbers from the source, so no count is ever typed by hand (AGENTS.md rule 1).
// `npm run stats` prints them; the build publishes sections and protocols as stats.json (scripts/prerender.ts),
// which the README badges read, so no count is committed anywhere a new section would have to edit.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

export function measure() {
  const sectionsTs = read('src/web/sections.ts');
  const sections = (sectionsTs.match(/^\s*\{ id: '/gm) || []).length;
  const groups = (sectionsTs.match(/label: '[^']+', icon: '[^']+', ids:/g) || []).length;

  // Protocols the frame builder registers: the entries of the `all` array in src/protocols/index.ts.
  const protocols = (read('src/protocols/index.ts').match(/const all = \[([\s\S]*?)\];/)?.[1].match(/\w+/g) || []).length;

  const testFiles = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'));
  // it()/test() blocks: a floor; the suite reports the exact pass count
  const testCases = testFiles.reduce((n, f) => n + (read(`tests/${f}`).match(/\b(it|test)\s*\(/g) || []).length, 0);

  // Section components using the narrated GuidedStory engine.
  const guidedStories = readdirSync(join(root, 'src/web'))
    .filter((f) => f.endsWith('.tsx') && /from '\.\/GuidedStory'/.test(read(`src/web/${f}`))).length;

  return { sections, groups, protocols, testFiles: testFiles.length, testCases, guidedStories };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = measure();
  console.log(JSON.stringify(s, null, 2));
  console.log(`\n${s.sections} sections across ${s.groups} areas · ${s.protocols} protocols · ${s.testFiles} test files · ${s.testCases}+ test cases`);
  console.log(`${s.guidedStories} of ${s.sections} sections have a narrated guided story.`);
  console.log('For the exact passing count, run: npm run test:run  (CI runs the full suite on every push).');
}
