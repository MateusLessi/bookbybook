// Generates synthetic tagged fixtures (tone + solid-colour cover, no copyrighted content) with ffmpeg.
// Usage: node scripts/make-tagged-fixtures.mjs [outDir]
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'tests/fixtures';
const ff = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const cover = join(dir, 'cover-64.png');
const tags = (prefix) => [
  '-metadata',
  `title=${prefix} Capítulo Um`,
  '-metadata',
  'artist=Narradora Sintética',
  '-metadata',
  'album_artist=Autora Sintética',
  '-metadata',
  `album=${prefix} Livro Com Capa`,
];

ff('-f', 'lavfi', '-i', 'color=c=0x06395E:s=64x64', '-frames:v', '1', cover);
for (const version of ['3', '4']) {
  ff(
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=3',
    '-i',
    cover,
    '-map',
    '0:a',
    '-map',
    '1:v',
    '-ac',
    '1',
    '-b:a',
    '32k',
    '-id3v2_version',
    version,
    ...tags(`ID3v2.${version}`),
    '-metadata:s:v',
    'comment=Cover (front)',
    join(dir, `tagged-id3v2${version}.mp3`),
  );
}
ff(
  '-f',
  'lavfi',
  '-i',
  'sine=frequency=550:duration=3',
  '-i',
  cover,
  '-map',
  '0:a',
  '-map',
  '1:v',
  '-c:a',
  'aac',
  '-b:a',
  '32k',
  '-c:v',
  'copy',
  '-disposition:v',
  'attached_pic',
  ...tags('M4B'),
  '-f',
  'ipod',
  join(dir, 'tagged.m4b'),
);
console.log(`wrote tagged fixtures to ${dir}`);
