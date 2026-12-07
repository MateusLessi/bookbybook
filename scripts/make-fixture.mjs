// Generates synthetic audio fixtures (no copyrighted content) with ffmpeg.
// Usage: node scripts/make-fixture.mjs <out.mp3> <durationSec> [bitrate] [frequencyHz]
import { execFileSync } from 'node:child_process';

const [out = 'tests/fixtures/tone-90s.mp3', duration = '90', bitrate = '32k', frequency = '330'] =
  process.argv.slice(2);
execFileSync(
  'ffmpeg',
  [
    '-loglevel',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=${frequency}:duration=${duration}`,
    '-ac',
    '1',
    '-b:a',
    bitrate,
    '-metadata',
    'title=Synthetic Tone',
    '-metadata',
    'artist=BookByBook Tests',
    out,
  ],
  { stdio: 'inherit' },
);
console.log(`wrote ${out}`);
