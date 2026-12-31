import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';

export type InviteChannel = 'friend' | 'notes';
export type NotesCoverTheme =
  | 'white-marker'
  | 'cream-paper'
  | 'mint-note'
  | 'blush-note';

export const NOTES_COVER_THEMES: ReadonlyArray<{ id: NotesCoverTheme; label: string }> = [
  { id: 'white-marker', label: '纯白·荧光笔' },
  { id: 'cream-paper', label: '米白·暖纸' },
  { id: 'mint-note', label: '淡青·便签' },
  { id: 'blush-note', label: '浅粉·手写' },
];

const TEXT_CARD_STYLES: Record<NotesCoverTheme, {
  bg: string;
  watermark: string;
  ink: string;
  highlights: readonly string[];
  accent: string;
}> = {
  'white-marker': {
    bg: '#ffffff',
    watermark: '#f3f4f6',
    ink: '#1f2329',
    highlights: ['#d8f986', '#fef08a', '#bae6fd', '#fbcfe8'],
    accent: '#fb7185',
  },
  'cream-paper': {
    bg: '#fdfaf3',
    watermark: '#f3ece0',
    ink: '#26201a',
    highlights: ['#fde68a', '#fed7aa', '#d9f99d', '#fecdd3'],
    accent: '#f59e0b',
  },
  'mint-note': {
    bg: '#f5faf7',
    watermark: '#e4f1ea',
    ink: '#1c2620',
    highlights: ['#bbf7d0', '#fef08a', '#bae6fd', '#fde68a'],
    accent: '#34d399',
  },
  'blush-note': {
    bg: '#fdf6f7',
    watermark: '#f6e7ea',
    ink: '#281d20',
    highlights: ['#fecdd3', '#fde68a', '#ddd6fe', '#fed7aa'],
    accent: '#f472b6',
  },
};

export const INVITE_ARTWORK_WIDTH = 720;
export const inviteArtworkHeight = { friend: 826, notes: 960 } satisfies Record<InviteChannel, number>;

export function InviteEntryArtwork() {
  return (
    <Svg width={64} height={48} viewBox="0 0 86 65">
      <Rect x={1} y={1} width={84} height={63} rx={5} fill="#342632" stroke="#7a5554" />
      <Circle cx={64} cy={21} r={12} fill="#f3aa77" />
      <Path d="M2 41 24 31 42 38 60 33 84 39v19H2Z" fill="#67444c" />
      <Path d="M6 59c17-10 39-11 60-6l14 6" stroke="#a86b5e" strokeWidth={1.25} fill="none" />
      <Path d="M14 57v-8h2v-6a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v6h2v8zm23 0v-8h2v-6a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v6h2v8z" fill="#f2d6b1" />
      <Path d="M19 57v3m10-3v3m13-3v3m10-3v3" stroke="#f2d6b1" strokeWidth={1.4} />
    </Svg>
  );
}

const ink = '#ffeed8';
const paperInk = '#492a39';
const serif = 'serif';
const stars = [
  [83, 327, 2], [110, 384, 3], [141, 353, 1], [198, 343, 2], [215, 430, 2], [278, 358, 1],
  [337, 379, 3], [389, 338, 2], [467, 344, 2], [597, 344, 2], [624, 375, 3], [647, 409, 2],
  [150, 427, 1], [325, 467, 2], [396, 414, 2], [678, 349, 1], [81, 461, 2],
];

export function QrStamp({ url, y, right = 663, maxSize = 185 }: { url: string; y: number; right?: number; maxSize?: number }) {
  const { size, path } = useMemo(() => {
    const matrix = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
    const segments: string[] = [];
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.get(row, col)) segments.push(`M${col + 4} ${row + 4}h1v1h-1z`);
      }
    }
    return { size: matrix.size + 8, path: segments.join('') };
  }, [url]);
  const scale = Math.floor(maxSize / size);
  const x = right - size * scale;
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Rect width={size} height={size} fill="#fffaf0" />
      <Path d={path} fill="#211d28" />
    </G>
  );
}

function displayTitle(title: string) {
  const chars = Array.from(title);
  if (chars.length <= 12) return [title];
  return [chars.slice(0, 12).join(''), chars.slice(12, 24).join('') + (chars.length > 24 ? '…' : '')];
}

function visualLength(text: string): number {
  let len = 0;
  for (const ch of Array.from(text)) {
    len += /[\u0020-\u007e]/.test(ch) ? 0.56 : 1;
  }
  return len;
}

function clampVisual(text: string, maxVisual: number): string {
  let len = 0;
  let out = '';
  for (const ch of Array.from(text)) {
    const w = /[\u0020-\u007e]/.test(ch) ? 0.56 : 1;
    if (len + w > maxVisual) return `${out}…`;
    out += ch;
    len += w;
  }
  return out;
}

function wrapNativeCoverLines(raw: string, maxCharsPerLine = 9.2): string[] {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return ['想和对象线上一起', '看电影，有没有啥', '好用的办法啊'];
  const chars = Array.from(clean);
  const lines: string[] = [];
  let current = '';
  let currentLen = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = /[\u0020-\u007e]/.test(ch) ? 0.56 : 1;
    const isBreakPunct = /[，,。！？!？：:]/.test(ch);
    if (currentLen + w > maxCharsPerLine && current.length > 0 && !isBreakPunct) {
      lines.push(current.trim());
      current = ch === ' ' ? '' : ch;
      currentLen = ch === ' ' ? 0 : w;
    } else {
      current += ch;
      currentLen += w;
      if (isBreakPunct && currentLen >= maxCharsPerLine * 0.58 && i < chars.length - 2) {
        lines.push(current.trim());
        current = '';
        currentLen = 0;
      }
    }
    if (lines.length >= 4) break;
  }
  if (current.trim() && lines.length < 4) {
    lines.push(current.trim());
  }
  if (lines.length === 4 && current.trim() && !lines[3].endsWith(current.trim())) {
    lines[3] = clampVisual(lines[3], maxCharsPerLine);
  }
  return lines.slice(0, 4);
}

export function InviteArtwork({
  artworkRef,
  channel,
  width,
  title,
  episode,
  note,
  link,
  roomId,
  inviteCode,
  rewardDays,
  notesTheme = 'white-marker',
  notesCoverText = '',
  notesVariant = 0,
}: {
  artworkRef: React.RefObject<Svg | null>;
  channel: InviteChannel;
  width: number;
  title: string;
  episode?: string;
  note: string;
  link?: string;
  roomId?: string;
  inviteCode?: string;
  rewardDays?: number;
  notesTheme?: NotesCoverTheme;
  notesCoverText?: string;
  notesVariant?: number;
}) {
  const height = inviteArtworkHeight[channel];
  const lines = displayTitle(title);
  const footer = 614;
  const safeVariant = Math.abs(Math.floor(notesVariant || 0));
  const cardStyle = TEXT_CARD_STYLES[notesTheme] ?? TEXT_CARD_STYLES['white-marker'];
  const highlightColor = cardStyle.highlights[safeVariant % cardStyle.highlights.length];
  const coverLines = useMemo(() => wrapNativeCoverLines(notesCoverText, 8.8), [notesCoverText]);
  const longestLine = Math.max(...coverLines.map(visualLength), 6);
  const coverFontSize = Math.max(54, Math.min(68, Math.floor(560 / longestLine)));
  const coverLineHeight = Math.round(coverFontSize * 1.46);
  const blockHeight = (coverLines.length - 1) * coverLineHeight + coverFontSize;
  const startY = Math.round((960 - blockHeight) / 2 + coverFontSize * 0.72) - 24;
  const highlightLineIdx = coverLines.length >= 3 ? coverLines.length - 1 : Math.max(0, coverLines.length - 1);
  const highlightLine = coverLines[highlightLineIdx] ?? '';
  const highlightWidth = Math.min(540, Math.max(180, Math.round(visualLength(highlightLine) * coverFontSize * 0.74)));
  const highlightOffsetX = 76 + ((safeVariant % 3 === 1 && visualLength(highlightLine) > 4) ? Math.round(coverFontSize * 0.6) : 0);
  const watermarkKind = safeVariant % 3;
  const accessibleLabel = channel === 'notes'
    ? `${notesCoverText || '小红书极简大字图'}，小红书封面`
    : `${title}，${roomId ? '入房电影票' : '观影邀请票'}`;
  return (
    <Svg ref={artworkRef} width={width} height={width * height / INVITE_ARTWORK_WIDTH}
      viewBox={`0 0 ${INVITE_ARTWORK_WIDTH} ${height}`} accessible accessibilityLabel={accessibleLabel}>
      <Defs>
        <LinearGradient id="night" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#18223e" />
          <Stop offset=".64" stopColor="#563a57" />
          <Stop offset="1" stopColor="#b4676b" />
        </LinearGradient>
        <RadialGradient id="moonlight">
          <Stop offset="0" stopColor="#ffe1ab" stopOpacity=".56" />
          <Stop offset="1" stopColor="#ffd398" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {channel === 'notes' ? (
        <>
          <Rect width={720} height={960} fill={cardStyle.bg} />
          {/* Subtle native XHS text-card background watermark */}
          {watermarkKind === 0 ? (
            <G opacity={0.9}>
              <SvgText x={470} y={295} fill={cardStyle.watermark} fontSize={360} fontWeight="800" transform="rotate(14 470 295)">?</SvgText>
              <SvgText x={70} y={840} fill={cardStyle.watermark} fontSize={270} fontWeight="800" transform="rotate(-16 70 840)">?</SvgText>
            </G>
          ) : watermarkKind === 1 ? (
            <G opacity={0.9}>
              <Circle cx={585} cy={175} r={145} fill={cardStyle.watermark} />
              <Circle cx={120} cy={815} r={115} fill={cardStyle.watermark} />
            </G>
          ) : (
            <G opacity={0.9}>
              <SvgText x={495} y={255} fill={cardStyle.watermark} fontSize={230} fontWeight="700" transform="rotate(10 495 255)">✦</SvgText>
              <SvgText x={82} y={825} fill={cardStyle.watermark} fontSize={185} fontWeight="700" transform="rotate(-12 82 825)">✦</SvgText>
            </G>
          )}

          {/* Marker highlighter stroke behind key line */}
          {highlightLine.length > 0 && (
            <Rect
              x={highlightOffsetX}
              y={startY + highlightLineIdx * coverLineHeight - Math.round(coverFontSize * 0.24)}
              width={Math.min(644 - highlightOffsetX, highlightWidth)}
              height={Math.round(coverFontSize * 0.42)}
              rx={12}
              fill={highlightColor}
              opacity={0.86}
            />
          )}

          {/* Main native big-text lines */}
          {coverLines.map((line, idx) => (
            <SvgText
              key={`${idx}-${line}`}
              x={76}
              y={startY + idx * coverLineHeight}
              fill={cardStyle.ink}
              fontSize={coverFontSize}
              fontWeight="800"
            >
              {line}
            </SvgText>
          ))}

          {/* Tiny playful corner doodle */}
          <G transform="translate(566 776)">
            <Circle cx={34} cy={34} r={34} fill={highlightColor} opacity={0.55} />
            <Path
              d="M34 49 C22 40 16 33 16 26 C16 20 20.5 16 26 16 C29.5 16 32.3 17.8 34 20.4 C35.7 17.8 38.5 16 42 16 C47.5 16 52 20 52 26 C52 33 46 40 34 49 Z"
              fill={cardStyle.accent}
              opacity={0.9}
            />
          </G>
        </>
      ) : (
        <>
          <Rect width={720} height={height} fill="#ecdbc0" />
          <Rect width={720} height={footer} fill="url(#night)" />
          <Rect x={27} y={27} width={666} height={footer - 55} fill="none" stroke="#f4cdbb" strokeOpacity=".41" />
          <SvgText x={56} y={88} fontSize={32} fill={ink} fontWeight="600">异起看</SvgText>
          <SvgText x={664} y={87} textAnchor="end" fontSize={25} fill={ink}>双人电影票</SvgText>
          <Line x1={56} x2={664} y1={112} y2={112} stroke="#f4cdbb" strokeOpacity=".38" />
          {stars.map(([x, y, r]) => <Circle key={x} cx={x} cy={y} r={r} fill="#ffe0ae" opacity=".55" />)}
          <Circle cx={538} cy={437} r={162} fill="url(#moonlight)" />
          <Circle cx={538} cy={437} r={64} fill="#ffce98" />
          <Path d="M0 520 L111 479 L234 519 L339 461 L468 532 L629 483 L720 514 V614 H0Z" fill="#262b48" />
          <Path d="M0 554 L107 539 L207 555 L308 530 L490 556 L614 525 L720 545 V614 H0Z" fill="#1d213a" />
          {lines.map((line, index) => <SvgText key={index} x={56} y={220 + index * 62} fontSize={Array.from(line).length > 9 ? 49 : 66}
            fontFamily={serif} fontWeight="700" fill={ink}>{line}</SvgText>)}
          <SvgText x={58} y={lines.length > 1 ? 330 : 275} fontSize={27} fill="#f6cdb9">{Array.from(episode || '一起看喜欢的故事').slice(0, 21).join('')}</SvgText>
          <SvgText x={56} y={571} fontSize={29} fontFamily={serif} fill={ink}>{Array.from(note).slice(0, 21).join('')}</SvgText>
          <Line x1={24} x2={696} y1={footer + 1} y2={footer + 1} stroke="#9a6759" strokeDasharray="9 9" />
          <Circle cx={0} cy={footer} r={17} fill="#17171e" />
          <Circle cx={720} cy={footer} r={17} fill="#17171e" />
          <SvgText x={57} y={footer + 78} fontSize={36} fontWeight="700" fill={paperInk}>
            {roomId ? '扫码进房' : inviteCode ? (rewardDays ? `扫码领 ${rewardDays} 天体验券` : '扫码领体验券') : '扫码打开异起看'}
          </SvgText>
          <SvgText x={58} y={footer + 132} fontSize={27} fill="#745563">
            {roomId && inviteCode ? `房间 ${roomId} · 码 ${inviteCode}` : roomId ? `房间 ${roomId}` : inviteCode ? `邀请码 ${inviteCode}` : '异地同步观影'}
          </SvgText>
          {link && <QrStamp url={link} y={footer + 23} />}
        </>
      )}
    </Svg>
  );
}
