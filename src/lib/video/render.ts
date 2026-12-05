import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

export interface RenderVideoInput {
  title: string;
  script: string;
  voice: boolean;
}

export interface RenderedVideo {
  id: string;
  url: string;
  durationSeconds: number;
  voice: boolean;
  width: number;
  height: number;
  createdAt: string;
}

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 24;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(value: string, maxChars: number, maxLines: number): string[] {
  const words = value.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function buildSlideSvg(input: RenderVideoInput): string {
  const titleLines = wrapText(input.title, 22, 3);
  const bodyLines = wrapText(input.script, 44, 8);

  const titleSvg = titleLines
    .map(
      (line, index) =>
        `<text x="90" y="${380 + index * 88}" font-family="Helvetica Neue, Arial, sans-serif" font-size="74" font-weight="600" fill="#F4F8FF" letter-spacing="-2">${escapeXml(line)}</text>`,
    )
    .join('');

  const bodySvg = bodyLines
    .map(
      (line, index) =>
        `<text x="90" y="${760 + index * 62}" font-family="Helvetica Neue, Arial, sans-serif" font-size="39" font-weight="400" fill="#B9C9E0">${escapeXml(line)}</text>`,
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#060B14"/>
      <stop offset="48%" stop-color="#0B1526"/>
      <stop offset="100%" stop-color="#12253D"/>
    </linearGradient>
    <radialGradient id="blue" cx="20%" cy="8%" r="62%">
      <stop offset="0%" stop-color="#5B8CFF" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#5B8CFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="ember" cx="88%" cy="86%" r="58%">
      <stop offset="0%" stop-color="#FF6A4D" stop-opacity="0.2"/>
      <stop offset="100%" stop-color="#FF6A4D" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FF6A4D"/>
      <stop offset="100%" stop-color="#6F9BFF"/>
    </linearGradient>
  </defs>

  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#blue)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#ember)"/>

  <g stroke="#9EBEEB" stroke-opacity="0.055" stroke-width="1">
    ${Array.from({ length: 14 }, (_, index) => `<line x1="0" y1="${140 + index * 130}" x2="${WIDTH}" y2="${140 + index * 130}"/>`).join('')}
    ${Array.from({ length: 8 }, (_, index) => `<line x1="${80 + index * 140}" y1="0" x2="${80 + index * 140}" y2="${HEIGHT}"/>`).join('')}
  </g>

  <circle cx="90" cy="176" r="5" fill="#5CD6A4"/>
  <circle cx="90" cy="176" r="12" fill="#5CD6A4" fill-opacity="0.12"/>
  <text x="116" y="184" font-family="Helvetica Neue, Arial, sans-serif" font-size="19" font-weight="500" fill="#8EA3C2" letter-spacing="6">JNN · AI BRIEFING</text>

  <rect x="90" y="226" width="86" height="4" rx="2" fill="url(#rule)"/>

  ${titleSvg}

  <line x1="90" y1="690" x2="990" y2="690" stroke="#9EBEEB" stroke-opacity="0.16"/>

  ${bodySvg}

  <g>
    <circle cx="96" cy="1710" r="22" fill="none" stroke="#FF8A6B" stroke-opacity="0.7"/>
    <circle cx="96" cy="1710" r="9" fill="#FF6A4D"/>
    <text x="134" y="1706" font-family="Helvetica Neue, Arial, sans-serif" font-size="24" font-weight="600" fill="#F2F7FF">Jeremiah Nwabueze Nwite</text>
    <text x="134" y="1738" font-family="Helvetica Neue, Arial, sans-serif" font-size="16" font-weight="400" fill="#7E92B2" letter-spacing="3">AI COMMAND CENTRE · ARIA</text>
  </g>

  <rect x="90" y="1812" width="900" height="2" fill="#9EBEEB" fill-opacity="0.14"/>
  <text x="90" y="1852" font-family="Helvetica Neue, Arial, sans-serif" font-size="15" font-weight="400" fill="#657A9B" letter-spacing="4">BUILT WITH THE ZERO-BUDGET AI STACK</text>
  <text x="990" y="1852" text-anchor="end" font-family="Helvetica Neue, Arial, sans-serif" font-size="15" font-weight="400" fill="#657A9B" letter-spacing="3">9:16</text>
</svg>`;
}

function run(command: string, args: string[], timeoutMs: number): Promise<{ code: number; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${command} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output });
    });
  });
}

async function probeDuration(file: string): Promise<number | null> {
  try {
    const result = await run(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
      15_000,
    );
    if (result.code !== 0) return null;
    const value = Number.parseFloat(result.output.trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export async function renderVideo(input: RenderVideoInput): Promise<RenderedVideo> {
  const id = randomUUID();
  const stamp = new Date();
  const tempDir = path.join(process.cwd(), 'storage', 'video-tmp', id);
  const outputDir = path.join(process.cwd(), 'public', 'generated', 'videos');
  await fs.mkdir(tempDir, { recursive: true });
  await fs.mkdir(outputDir, { recursive: true });

  const slidePath = path.join(tempDir, 'slide.png');
  const voicePath = path.join(tempDir, 'voice.aiff');
  const outputPath = path.join(outputDir, `${id}.mp4`);

  try {
    const svg = buildSlideSvg(input);
    await sharp(Buffer.from(svg)).png().toFile(slidePath);

    let hasVoice = false;
    if (input.voice) {
      const spoken = await run(
        'say',
        ['-v', 'Daniel', '-r', '158', '-o', voicePath, input.script],
        45_000,
      ).catch(() => ({ code: 1, output: 'say unavailable' }));
      hasVoice = spoken.code === 0;
      if (!hasVoice) {
        await fs.rm(voicePath, { force: true });
      }
    }

    const audioDuration = hasVoice ? await probeDuration(voicePath) : null;
    const words = input.script.trim().split(/\s+/).length;
    const estimated = Math.max(12, Math.min(40, words / 2.5 + 5));
    const duration = Math.max(10, Math.min(45, audioDuration ? audioDuration + 2.2 : estimated));
    const fadeOutStart = Math.max(0.5, duration - 1);

    const filter = [
      `scale=${Math.round(WIDTH * 1.06)}:${Math.round(HEIGHT * 1.06)}`,
      `zoompan=z='min(zoom+0.00035,1.06)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${WIDTH}x${HEIGHT}:fps=${FPS}`,
      'fade=t=in:st=0:d=0.7',
      `fade=t=out:st=${fadeOutStart.toFixed(2)}:d=1`,
      'format=yuv420p',
    ].join(',');

    const args = [
      '-y',
      '-loop',
      '1',
      '-i',
      slidePath,
      ...(hasVoice ? ['-i', voicePath] : []),
      '-filter_complex',
      `[0:v]${filter}[v]`,
      '-map',
      '[v]',
      ...(hasVoice ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '128k'] : []),
      '-t',
      duration.toFixed(2),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '21',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outputPath,
    ];

    const render = await run('ffmpeg', args, 120_000);
    if (render.code !== 0) {
      throw new Error(`FFmpeg failed: ${render.output.slice(-900)}`);
    }

    const stat = await fs.stat(outputPath);
    if (stat.size < 10_000) {
      throw new Error('Rendered video is unexpectedly small.');
    }

    return {
      id,
      url: `/generated/videos/${id}.mp4`,
      durationSeconds: Number(duration.toFixed(2)),
      voice: hasVoice,
      width: WIDTH,
      height: HEIGHT,
      createdAt: stamp.toISOString(),
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}
