import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

export type InviteChannel = 'friend' | 'notes';
export type NotesCoverTheme =
  | 'polaroid-quote'
  | 'cinema-ticket'
  | 'memo-list'
  | 'chat-note'
  | 'note-paper'
  | 'note-night'
  | 'sunset-paper'
  | 'midnight-cinema';

export const NOTES_COVER_THEMES: ReadonlyArray<{ id: NotesCoverTheme; label: string }> = [
  { id: 'polaroid-quote', label: '大字·情绪卡' },
  { id: 'cinema-ticket', label: '票根·放映卡' },
  { id: 'memo-list', label: '备忘录·白纸' },
  { id: 'chat-note', label: '对话·便签' },
  { id: 'note-paper', label: '手账·米白' },
  { id: 'note-night', label: '黑底·大字报' },
  { id: 'sunset-paper', label: '插画·暖杏' },
  { id: 'midnight-cinema', label: '插画·星夜' },
];

const POLAROID_PALETTES = [
  { bg: '#fbf7f1', border: '#e9dfd1', tagBg: '#f8e5d4', tagInk: '#9c4e2a', hl: '#fde4c6', accent: '#df7b48', ink: '#1f1916', sub: '#6d5a50' },
  { bg: '#f4f7f3', border: '#dce5d9', tagBg: '#dfecdc', tagInk: '#355c3c', hl: '#dcefd9', accent: '#4d8a5a', ink: '#1b241d', sub: '#5b6d5e' },
  { bg: '#f8f5fa', border: '#e3dce9', tagBg: '#ece2f4', tagInk: '#62427b', hl: '#eadff5', accent: '#8c63ad', ink: '#221c27', sub: '#695d74' },
  { bg: '#fdf6f5', border: '#efdcd9', tagBg: '#f9e1de', tagInk: '#9d4347', hl: '#fadcd8', accent: '#d8666b', ink: '#261a1b', sub: '#765b5d' },
] as const;

const TICKET_PALETTES = [
  { bg: '#15141c', card: '#1e1b26', stroke: '#3b3347', accent: '#f3a469', soft: '#332521', ink: '#fff4e8', sub: '#cbb8b2' },
  { bg: '#141a1d', card: '#1c2429', stroke: '#314048', accent: '#7bc6b7', soft: '#1c3031', ink: '#eef8f5', sub: '#aec4c0' },
  { bg: '#1b151a', card: '#261d24', stroke: '#473342', accent: '#f19cb0', soft: '#39222c', ink: '#fff1f5', sub: '#cfb7c2' },
] as const;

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

function headlineFontSize(lines: readonly [string, string], maxWidthPx: number, baseSize = 80): number {
  const longest = Math.max(visualLength(lines[0]), visualLength(lines[1]), 1);
  return Math.max(52, Math.min(baseSize, Math.floor(maxWidthPx / longest)));
}

const DEFAULT_NOTES_POINTS = [
  '周末窝在各自被窝里，同步放一部喜欢的片',
  '想吐槽就开麦聊两句，累了就安静听着声音',
  '看完互道晚安，异地也有一起度过周末的感觉',
] as const;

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
  notesTheme = 'memo-list',
  notesTag = '异地日记',
  notesHeadline = ['异地恋最好的', '睡前仪式感'],
  notesSubtitle = '隔着屏幕也像窝在沙发里',
  notesPoints = DEFAULT_NOTES_POINTS,
  notesPrompt = '评论区聊聊你们平时都在看啥 ↓',
  notesDate,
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
  notesTag?: string;
  notesHeadline?: readonly [string, string];
  notesSubtitle?: string;
  notesPoints?: readonly string[];
  notesPrompt?: string;
  notesDate?: string;
  notesVariant?: number;
}) {
  const height = inviteArtworkHeight[channel];
  const lines = displayTitle(title);
  const footer = 614;
  const dateLabel = useMemo(() => {
    if (notesDate) return notesDate;
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}.${mm}.${dd}`;
  }, [notesDate]);
  const safeVariant = Math.abs(Math.floor(notesVariant || 0));
  const polaroidPalette = POLAROID_PALETTES[safeVariant % POLAROID_PALETTES.length];
  const ticketPalette = TICKET_PALETTES[safeVariant % TICKET_PALETTES.length];
  const cleanNotesTag = clampVisual(notesTag, 7);
  const cleanNotesSubtitle = clampVisual(notesSubtitle, 17);
  const cleanNotesPrompt = clampVisual(notesPrompt, 20);
  const cleanPoints = (notesPoints.length ? notesPoints : DEFAULT_NOTES_POINTS).slice(0, 3).map(item => clampVisual(item, 17.5));
  const coverHeadSize = headlineFontSize(notesHeadline, 560, 80);
  const heroHeadSize = headlineFontSize(notesHeadline, 560, 88);
  const illusHeadSize = headlineFontSize(notesHeadline, 550, 72);
  const accessibleLabel = channel === 'notes'
    ? `${notesHeadline.join('')}，小红书封面`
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
        <LinearGradient id="sunset" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#662d49" />
          <Stop offset=".58" stopColor="#a75159" />
          <Stop offset="1" stopColor="#de8866" />
        </LinearGradient>
        <RadialGradient id="moonlight">
          <Stop offset="0" stopColor="#ffe1ab" stopOpacity=".56" />
          <Stop offset="1" stopColor="#ffd398" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {channel === 'notes' ? (
        notesTheme === 'polaroid-quote' ? (
          <>
            <Rect width={720} height={960} fill={polaroidPalette.bg} />
            <Rect x={34} y={34} width={652} height={892} rx={28} fill="none" stroke={polaroidPalette.border} strokeWidth={2} />
            <Rect x={68} y={84} width={Math.min(240, Math.max(136, Math.round(visualLength(cleanNotesTag) * 24 + 48)))} height={46} rx={23} fill={polaroidPalette.tagBg} />
            <SvgText x={92} y={115} fill={polaroidPalette.tagInk} fontSize={23} fontWeight="700">{`# ${cleanNotesTag}`}</SvgText>
            <SvgText x={652} y={115} textAnchor="end" fill={polaroidPalette.sub} fontSize={22} fontWeight="500">{dateLabel}</SvgText>
            <Rect x={68} y={248 + heroHeadSize + 8} width={Math.min(560, Math.max(220, Math.round(visualLength(notesHeadline[1]) * heroHeadSize + 16)))} height={28} rx={8} fill={polaroidPalette.hl} />
            <SvgText x={68} y={248} fill={polaroidPalette.ink} fontSize={heroHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={68} y={248 + heroHeadSize + 28} fill={polaroidPalette.ink} fontSize={heroHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <Rect x={68} y={456} width={96} height={8} rx={4} fill={polaroidPalette.accent} />
            <SvgText x={68} y={534} fill={polaroidPalette.sub} fontSize={34} fontWeight="600">{cleanNotesSubtitle}</SvgText>
            <Rect x={68} y={596} width={584} height={156} rx={22} fill="#ffffff" stroke={polaroidPalette.border} strokeWidth={1.8} />
            <SvgText x={100} y={658} fill={polaroidPalette.ink} fontSize={30} fontWeight="600">{cleanPoints[0]}</SvgText>
            <SvgText x={100} y={716} fill={polaroidPalette.sub} fontSize={27} fontWeight="500">{cleanPoints[1] ?? cleanPoints[0]}</SvgText>
            <Line x1={68} x2={652} y1={816} y2={816} stroke={polaroidPalette.border} strokeWidth={1.8} strokeDasharray="6 6" />
            <SvgText x={68} y={874} fill={polaroidPalette.tagInk} fontSize={26} fontWeight="600">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'cinema-ticket' ? (
          <>
            <Rect width={720} height={960} fill={ticketPalette.bg} />
            <Rect x={42} y={44} width={636} height={872} rx={28} fill={ticketPalette.card} stroke={ticketPalette.stroke} strokeWidth={2} />
            <Rect x={76} y={92} width={Math.min(220, Math.max(132, Math.round(visualLength(cleanNotesTag) * 24 + 44)))} height={44} rx={22} fill={ticketPalette.soft} />
            <SvgText x={98} y={122} fill={ticketPalette.accent} fontSize={23} fontWeight="700">{cleanNotesTag}</SvgText>
            <SvgText x={644} y={122} textAnchor="end" fill={ticketPalette.sub} fontSize={22} fontWeight="500">{`TONIGHT · ${dateLabel}`}</SvgText>
            <Line x1={76} x2={644} y1={164} y2={164} stroke={ticketPalette.stroke} strokeWidth={1.5} />
            <SvgText x={76} y={272} fill={ticketPalette.ink} fontSize={coverHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={76} y={272 + coverHeadSize + 24} fill={ticketPalette.accent} fontSize={coverHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <Rect x={76} y={432} width={568} height={96} rx={18} fill={ticketPalette.bg} stroke={ticketPalette.stroke} strokeWidth={1.5} />
            <SvgText x={104} y={472} fill={ticketPalette.sub} fontSize={21} fontWeight="600">NOW PLAYING · 异地同屏场次</SvgText>
            <SvgText x={104} y={510} fill={ticketPalette.ink} fontSize={31} fontWeight="700">{cleanNotesSubtitle}</SvgText>
            <SvgText x={76} y={592} fill={ticketPalette.ink} fontSize={28} fontWeight="500">{`·  ${cleanPoints[0]}`}</SvgText>
            <SvgText x={76} y={646} fill={ticketPalette.sub} fontSize={27} fontWeight="500">{`·  ${cleanPoints[1] ?? cleanPoints[0]}`}</SvgText>
            <Line x1={42} x2={678} y1={722} y2={722} stroke={ticketPalette.stroke} strokeWidth={2} strokeDasharray="10 10" />
            <Circle cx={42} cy={722} r={20} fill={ticketPalette.bg} />
            <Circle cx={678} cy={722} r={20} fill={ticketPalette.bg} />
            <SvgText x={76} y={792} fill={ticketPalette.sub} fontSize={22} fontWeight="600">SEAT 01 &amp; 02 · 隔空并排落座</SvgText>
            <SvgText x={76} y={850} fill={ticketPalette.accent} fontSize={27} fontWeight="700">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'memo-list' ? (
          <>
            <Rect width={720} height={960} fill="#fffdf8" />
            <Rect width={720} height={14} fill="#e7b34c" />
            <SvgText x={64} y={96} fill="#c88c1e" fontSize={26} fontWeight="700">‹ 备忘录</SvgText>
            <SvgText x={656} y={96} textAnchor="end" fill="#a29789" fontSize={23} fontWeight="500">{dateLabel}</SvgText>
            <Line x1={56} x2={664} y1={130} y2={130} stroke="#efe6d8" strokeWidth={2} />
            <SvgText x={64} y={248} fill="#1f1c18" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={64} y={248 + coverHeadSize + 24} fill="#1f1c18" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <Rect x={64} y={418} width={Math.min(592, Math.max(210, Math.round(visualLength(cleanNotesSubtitle) * 30 + 44)))} height={52} rx={12} fill="#fdf3dc" />
            <SvgText x={86} y={454} fill="#8a5a14" fontSize={29} fontWeight="600">{cleanNotesSubtitle}</SvgText>
            <Line x1={64} x2={656} y1={516} y2={516} stroke="#efe6d8" strokeWidth={2} />
            {cleanPoints.map((point, idx) => (
              <G key={idx}>
                <Circle cx={82} cy={584 + idx * 82} r={11} fill="none" stroke="#d99b26" strokeWidth={3} />
                <Circle cx={82} cy={584 + idx * 82} r={5} fill="#d99b26" />
                <SvgText x={112} y={595 + idx * 82} fill="#38322a" fontSize={29} fontWeight="500">{point}</SvgText>
                {idx < 2 && <Line x1={112} x2={656} y1={626 + idx * 82} y2={626 + idx * 82} stroke="#f4ede2" strokeWidth={1.5} />}
              </G>
            ))}
            <Line x1={64} x2={656} y1={836} y2={836} stroke="#efe6d8" strokeWidth={2} strokeDasharray="6 6" />
            <SvgText x={64} y={892} fill="#968572" fontSize={25} fontWeight="600">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'chat-note' ? (
          <>
            <Rect width={720} height={960} fill="#f2f4ef" />
            <Rect x={34} y={34} width={652} height={892} rx={24} fill="#f9faf7" stroke="#dde3d7" strokeWidth={2} />
            <Rect x={66} y={80} width={164} height={44} rx={22} fill="#e2ebdc" />
            <SvgText x={148} y={110} textAnchor="middle" fill="#3e6243" fontSize={23} fontWeight="700">{cleanNotesTag}</SvgText>
            <SvgText x={654} y={110} textAnchor="end" fill="#8b9687" fontSize={23}>{dateLabel}</SvgText>
            <SvgText x={66} y={248} fill="#1f2922" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={66} y={248 + coverHeadSize + 24} fill="#2f5238" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <SvgText x={66} y={432} fill="#667465" fontSize={31} fontWeight="500">{cleanNotesSubtitle}</SvgText>
            <Rect x={66} y={486} width={544} height={86} rx={22} fill="#ffffff" stroke="#dfe6da" strokeWidth={2} />
            <SvgText x={94} y={540} fill="#2c352d" fontSize={28} fontWeight="500">{cleanPoints[0]}</SvgText>
            <Rect x={110} y={594} width={544} height={86} rx={22} fill="#e5f0df" stroke="#cde0c4" strokeWidth={2} />
            <SvgText x={138} y={648} fill="#25422a" fontSize={28} fontWeight="600">{cleanPoints[1] ?? cleanPoints[0]}</SvgText>
            {cleanPoints[2] && (
              <>
                <Rect x={66} y={702} width={544} height={86} rx={22} fill="#ffffff" stroke="#dfe6da" strokeWidth={2} />
                <SvgText x={94} y={756} fill="#2c352d" fontSize={28} fontWeight="500">{cleanPoints[2]}</SvgText>
              </>
            )}
            <SvgText x={360} y={874} textAnchor="middle" fill="#6f7f6d" fontSize={25} fontWeight="600">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'note-paper' ? (
          <>
            <Rect width={720} height={960} fill="#fbf6ee" />
            <Rect x={38} y={38} width={644} height={884} rx={18} fill="none" stroke="#dccab8" strokeWidth={2} />
            <Rect x={68} y={86} width={164} height={44} rx={22} fill="#f2dfd0" />
            <SvgText x={150} y={116} textAnchor="middle" fill="#8b4228" fontSize={23} fontWeight="700">{cleanNotesTag}</SvgText>
            <SvgText x={652} y={116} textAnchor="end" fill="#9c8778" fontSize={23} fontWeight="500">{dateLabel}</SvgText>
            <SvgText x={68} y={266} fill="#251c1a" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={68} y={266 + coverHeadSize + 24} fill="#251c1a" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <Rect x={68} y={422} width={120} height={8} rx={4} fill="#e67e4d" />
            <SvgText x={68} y={488} fill="#6b564a" fontSize={32} fontWeight="500">{cleanNotesSubtitle}</SvgText>
            <Line x1={68} x2={652} y1={542} y2={542} stroke="#e4d6c7" strokeWidth={2} strokeDasharray="8 8" />
            {cleanPoints.map((point, idx) => (
              <G key={idx}>
                <Circle cx={82} cy={612 + idx * 74} r={6.5} fill="#e67e4d" />
                <SvgText x={108} y={622 + idx * 74} fill="#3d2f2a" fontSize={29} fontWeight="600">{point}</SvgText>
              </G>
            ))}
            <SvgText x={68} y={884} fill="#916854" fontSize={26} fontWeight="600">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'note-night' ? (
          <>
            <Rect width={720} height={960} fill="#14131a" />
            <Rect x={38} y={38} width={644} height={884} rx={18} fill="none" stroke="#342e3d" strokeWidth={2} />
            <Rect x={68} y={86} width={164} height={44} rx={22} fill="#342321" />
            <SvgText x={150} y={116} textAnchor="middle" fill="#ffb88c" fontSize={23} fontWeight="700">{cleanNotesTag}</SvgText>
            <SvgText x={652} y={116} textAnchor="end" fill="#857b8d" fontSize={23} fontWeight="500">{dateLabel}</SvgText>
            <SvgText x={68} y={270} fill="#fff3e6" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[0]}</SvgText>
            <SvgText x={68} y={270 + coverHeadSize + 24} fill="#ffc79c" fontSize={coverHeadSize} fontWeight="800">{notesHeadline[1]}</SvgText>
            <Rect x={68} y={426} width={120} height={8} rx={4} fill="#f08c55" />
            <SvgText x={68} y={492} fill="#c4b5be" fontSize={32}>{cleanNotesSubtitle}</SvgText>
            <Rect x={68} y={554} width={584} height={246} rx={16} fill="#1e1b26" stroke="#362f40" strokeWidth={1.5} />
            {cleanPoints.map((point, idx) => (
              <SvgText key={idx} x={100} y={622 + idx * 68} fill="#f7e2d0" fontSize={28} fontWeight="500">
                {`·  ${point}`}
              </SvgText>
            ))}
            <SvgText x={68} y={884} fill="#a898a3" fontSize={25} fontWeight="600">{cleanNotesPrompt}</SvgText>
          </>
        ) : notesTheme === 'midnight-cinema' ? (
          <>
            <Rect width={720} height={960} fill="#1b1e30" />
            <Rect x={40} y={41} width={640} height={878} fill="none" stroke="#645c7d" strokeWidth={1.2} />
            <SvgText x={66} y={99} fill={ink} fontSize={28} fontWeight="600">{cleanNotesTag}</SvgText>
            <SvgText x={652} y={99} textAnchor="end" fill="#b4a7c4" fontSize={23}>{dateLabel}</SvgText>
            <SvgText x={64} y={220} fill={ink} fontSize={illusHeadSize} fontFamily={serif} fontWeight="700">{notesHeadline[0]}</SvgText>
            <SvgText x={64} y={220 + illusHeadSize + 22} fill={ink} fontSize={illusHeadSize} fontFamily={serif} fontWeight="700">{notesHeadline[1]}</SvgText>
            <SvgText x={68} y={386} fill="#d7bed0" fontSize={32}>{cleanNotesSubtitle}</SvgText>
            <Rect x={65} y={435} width={590} height={376} rx={7} fill="#2b2c46" />
            <Rect x={81} y={451} width={558} height={344} fill="url(#night)" />
            {stars.slice(0, 10).map(([x, y, r], idx) => (
              <Circle key={idx} cx={Math.min(620, Math.max(96, x))} cy={468 + ((y * 3) % 140)} r={r} fill="#ffe8be" opacity=".68" />
            ))}
            <Circle cx={492} cy={558} r={68} fill="#ffdba6" />
            <Path d="M81 710 Q238 588 381 666 Q494 720 639 620 V795 H81Z" fill="#2c2d4a" />
            <Path d="M81 751 Q284 666 455 724 Q539 750 639 716 V795 H81Z" fill="#1e2038" />
            <Circle cx={234} cy={664} r={39} fill="#141526" />
            <Path d="M174 795V749a60 60 0 0 1 120 0v46z" fill="#141526" />
            <Circle cx={374} cy={664} r={39} fill="#1f2036" />
            <Path d="M314 795V749a60 60 0 0 1 120 0v46z" fill="#1f2036" />
            <SvgText x={68} y={874} fill="#dfd1df" fontSize={26}>{cleanNotesPrompt}</SvgText>
          </>
        ) : (
          <>
            <Rect width={720} height={960} fill="#f3e6d7" />
            <Rect x={40} y={41} width={640} height={878} fill="none" stroke="#a77576" strokeWidth={1} />
            <SvgText x={66} y={99} fill={paperInk} fontSize={28} fontWeight="600">{cleanNotesTag}</SvgText>
            <SvgText x={652} y={99} textAnchor="end" fill="#8b656e" fontSize={23}>{dateLabel}</SvgText>
            <SvgText x={64} y={220} fill={paperInk} fontSize={illusHeadSize} fontFamily={serif} fontWeight="700">{notesHeadline[0]}</SvgText>
            <SvgText x={64} y={220 + illusHeadSize + 22} fill={paperInk} fontSize={illusHeadSize} fontFamily={serif} fontWeight="700">{notesHeadline[1]}</SvgText>
            <SvgText x={68} y={386} fill="#784756" fontSize={32}>{cleanNotesSubtitle}</SvgText>
            <Rect x={65} y={435} width={590} height={376} rx={7} fill="#3f293f" />
            <Rect x={81} y={451} width={558} height={344} fill="url(#sunset)" />
            <Circle cx={492} cy={561} r={75} fill="#ffd5a3" />
            <Path d="M81 710 Q238 581 381 663 Q494 724 639 616 V795 H81Z" fill="#753d56" />
            <Path d="M81 751 Q284 663 455 724 Q539 750 639 716 V795 H81Z" fill="#533047" />
            <Circle cx={234} cy={664} r={39} fill="#291e32" />
            <Path d="M174 795V749a60 60 0 0 1 120 0v46z" fill="#291e32" />
            <Circle cx={374} cy={664} r={39} fill="#3e2339" />
            <Path d="M314 795V749a60 60 0 0 1 120 0v46z" fill="#3e2339" />
            <SvgText x={68} y={874} fill="#6e4452" fontSize={26}>{cleanNotesPrompt}</SvgText>
          </>
        )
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
