import React, { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  PlusCircle,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react-native';
import type Svg from 'react-native-svg';
import {
  extractXhsUrlFromText,
  formatInviteReward,
  getXhsMaxRewardDays,
  splitXhsRewardDays,
  VIP_SHORT_INVITE_PATTERN,
  VIP_XHS_COOLDOWN_DAYS,
  VIP_XHS_HANDLE,
  VIP_XHS_LIKE_WINDOW_DAYS,
  VIP_XHS_NICKNAME,
  VIP_XHS_PROFILE_URL,
  VIP_XHS_RECHECK_HOURS,
  VIP_XHS_REWARD_DAYS,
  type VipXhsPromoStatus,
} from '@yiqikan/shared';
import { PROD_WEB_URL, resolveWebUrl } from '../../services/environment';
import { roomInvite, roomInviteLink } from '../../services/room-invite';
import {
  claimVipXhsLikes,
  formatVipGiftInviteMessage,
  formatVipRoomInviteMessage,
  markClipboardTextSelfCopied,
  submitVipXhsNote,
  vipInviteUrl,
} from '../../services/vip';
import { useRoomStore } from '../../store/useRoomStore';
import { APP_BACKGROUND } from '../../theme/colors';
import { captureArtwork } from '../../utils/capture-artwork';
import {
  InviteArtwork,
  InviteEntryArtwork,
  inviteArtworkHeight,
  INVITE_ARTWORK_WIDTH,
  NOTES_COVER_THEMES,
  type InviteChannel,
} from './invite-artwork';

const downloadUrl = `${PROD_WEB_URL}/#download`;
const defaultNote = '给你留了一个座位，今晚一起看？';
const defaultTitle = '今晚一起看';
const ios = Platform.OS === 'ios';
// UIKit renders at screen density and uses the SVG view's bounds to lay out the artwork.
const captureScale = ios ? 0.5 : 1;
const captureWidth = INVITE_ARTWORK_WIDTH * captureScale;

const channels = [
  { id: 'friend', text: '发给好友' },
  { id: 'notes', text: '小红书' },
] satisfies { id: InviteChannel; text: string }[];

interface XhsTemplate {
  id: string;
  label: string;
  tag: string;
  headline: readonly [string, string];
  subtitle: string;
  points: readonly [string, string, string];
  prompt: string;
  titles: readonly [string, string, string];
  openers: readonly [string, string, string];
  middles: readonly [(movie: string) => string, (movie: string) => string, (movie: string) => string];
  closers: readonly [string, string, string];
  tagPool: readonly string[];
}

const XHS_SAMPLE_MOVIES = [
  '时空恋旅人',
  '疯狂动物城',
  '怦然心动',
  '寻梦环游记',
  '请回答1988',
  '海街日记',
  '绿皮书',
  '爱在黎明破晓前',
  '真爱至上',
  '千与千寻',
  '武林外传',
  '哈利·波特',
  '情书',
  '触不可及',
  '小鬼当家',
  '看不见的客人',
  '罗马假日',
  '楚门的世界',
  '傲慢与偏见',
  '花束般的恋爱',
  '夏洛特烦恼',
  '当幸福来敲门',
  '星际穿越',
  '查理和巧克力工厂',
] as const;

const GENERIC_PAGE_TITLE_PATTERN = /^(?:首页|主页|发现|推荐|搜索|登录|注册|设置|历史|片单|异起看|影视内容|当前视频|正在播放|播放页|全部|电影|电视剧|综艺|动漫|番剧|短剧|loading|about:blank|new tab|untitled|bilibili|哔哩哔哩|腾讯视频|爱奇艺|优酷|芒果tv).*$/i;
const DIRTY_RAW_VIDEO_PATTERN = /(?:一口气看完|reaction|解说|吐槽|盘点|剪辑|混剪|vlog|实况|攻略|测评|教程|开箱|翻唱|直播回放|恐怖版)/i;
const DIRTY_MOVIE_TITLE_PATTERN = /(?:全\s*\d+\s*[集话期季部]|第\s*\d+\s*[集话期季部回]|更新至|ep\s*\d+|s\d+e\d+|全集|合集|大结局|高清|超清|蓝光|4k|1080p|720p|bd|hd|中字|双语|国语|粤语|未删减|无删减|抢先版|完整版|正片|预告|花絮|纯享|现场|live|mv|pv|mad|amv|\bcut\b)/i;

export function sanitizeRoomMovieTitle(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  if (DIRTY_RAW_VIDEO_PATTERN.test(raw)) return '';
  const cleaned = raw
    .replace(/_哔哩哔哩_bilibili.*$/i, '')
    .replace(/[_-]\s*(?:腾讯视频|优酷|爱奇艺|芒果TV|咪咕视频|乐视|搜狐视频|西瓜视频).*$/i, '')
    .replace(/【[^】]*】|\[[^\]]*\]/g, '')
    .replace(/[（(][^）)]*(?:高清|蓝光|中字|国语|粤语|未删减|完整版|4k|1080p|720p|第\d+集|全\d+集)[^）)]*[）)]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 16) return '';
  if (/^https?:\/\//i.test(cleaned) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleaned)) return '';
  if (/[|｜/]/.test(cleaned) || cleaned.split(' ').length >= 3) return '';
  if (GENERIC_PAGE_TITLE_PATTERN.test(cleaned) || DIRTY_MOVIE_TITLE_PATTERN.test(cleaned)) return '';
  return cleaned;
}

function formatBookTitle(raw: string): string {
  const clean = raw.trim().replace(/^[《「『"']+|[》」』"']+$/g, '');
  return clean ? `《${clean}》` : '';
}

function pickBySeed<T>(items: readonly T[], seed: number, offset: number): T {
  const safe = Math.abs(Math.floor(seed + offset * 7));
  return items[safe % items.length];
}

function pickXhsTags(tagPool: readonly string[], seed: number): string {
  const safe = Math.abs(Math.floor(seed));
  const pool = tagPool.filter(tag => tag !== '#异起看');
  const count = Math.min(3, pool.length);
  const picked: string[] = [];
  if (pool.length > 0) {
    const start = safe % pool.length;
    const step = pool.length > 3 && safe % 2 === 1 ? 2 : 1;
    for (let i = 0; picked.length < count && i < pool.length * 2; i++) {
      const candidate = pool[(start + i * step) % pool.length];
      if (!picked.includes(candidate)) picked.push(candidate);
    }
  }
  const insertAt = safe % (picked.length + 1);
  picked.splice(insertAt, 0, '#异起看');
  return picked.join(' ');
}

export function buildXhsNoteCopy(
  template: XhsTemplate,
  movie: string,
  variantSeed: number,
): { title: string; body: string } {
  const m = formatBookTitle(movie);
  const title = pickBySeed(template.titles, variantSeed, 1);
  const opener = pickBySeed(template.openers, variantSeed, 2);
  const middle = pickBySeed(template.middles, variantSeed, 3)(m);
  const closer = pickBySeed(template.closers, variantSeed, 4);
  const tags = pickXhsTags(template.tagPool, variantSeed);
  const paragraphs = [opener, middle, closer].filter(Boolean);
  return {
    title,
    body: `${paragraphs.join('\n\n')}\n${tags}`,
  };
}

// Authentic, discussion-driven templates with segment-level randomization to prevent
// Xiaohongshu text deduplication penalties. Every title matches SCENE_KEYWORD_PATTERN
// and every body mentions 异起看 + the formatted movie naturally (no promotional buzzwords).
export const XHS_TEMPLATES: readonly XhsTemplate[] = [
  {
    id: 'movie-list-ask',
    label: '片单求助',
    tag: '求片单',
    headline: ['求推荐适合', '两人连麦看的片'],
    subtitle: '周末异地观影片荒了',
    points: [
      '悬疑反转：边看边猜凶手最上头',
      '轻松喜剧：下饭吐槽两小时不冷场',
      '老片重温：睡前各自窝被窝连麦看',
    ],
    prompt: '评论区留下你们二刷过的高分片 ↓',
    titles: [
      '片荒了！求适合异地一起看的高分电影',
      '和对象同步看电影，最近有没有不踩雷的片单',
      '周末连麦追剧片荒，求适合两个人一起看的电影',
    ],
    openers: [
      '周末晚上又到了和对象固定看片时间，翻了半天列表实在不知道看啥了😭',
      '和异地对象每周末都会约一场线上电影，但最近把收藏夹都刷空了，彻底片荒！',
      '求救！今晚和对象说好要一起看电影，挑了二十分钟还没定下来看哪部😂',
    ],
    middles: [
      m => `${m ? `刚用异起看同步刷完${m}，边看边开麦吐槽太上头了，现在急需下一部接档！` : '平时我们是用异起看同步进度条、开着麦边看边聊，所以特别喜欢节奏轻快或者有讨论度的片子。'}`,
      m => `${m ? `前两天在异起看里连着麦一起看完了${m}，谁按暂停两边一起停，边看边猜剧情特别有氛围，现在想再找一部同款耐看的。` : '我们俩习惯在异起看开个房间同步放片，不用互相倒数点播放，就是片源挑花眼了。'}`,
      m => `${m ? `用异起看和对象刚刷完${m}，画面同步还挺稳的，就是好片越看越少，怕随便选一部看到一半双双犯困哈哈。` : '用异起看同步看剧确实省心，但每次最花时间的环节永远是“今晚到底看什么”。'}`,
    ],
    closers: [
      '偏好：悬疑反转 / 轻松喜剧 / 治愈系都可以，别太虐就行！大家有没有和对象看完念念不忘的片子？评论区抄作业🙏',
      '不管老片新片、电影还是下饭剧都行，只要适合边看边聊不冷场就行～求友友们按头安利几部！',
      '你们和对象或者追剧搭子一起看过最上头的是哪一部？先谢谢评论区救急的姐妹们！',
    ],
    tagPool: ['#高分电影推荐', '#周末看什么', '#异地一起看电影', '#情侣必看电影', '#片荒求推荐', '#异起看'],
  },
  {
    id: 'newyear-fireworks',
    label: '跨年烟花',
    tag: '异地跨年',
    headline: ['异地跨年也能', '同步看片放烟花'],
    subtitle: '不能见面也要有跨年仪式感',
    points: [
      '先同步看部温暖老电影或跨年晚会',
      '23:59 在房间里一起点满屏线上烟花',
      '隔着几百公里，零点也要同步倒数',
    ],
    prompt: '异地跨年你们都准备怎么过？',
    titles: [
      '异地跨年怎么过？同步看电影+放烟花太浪漫了',
      '不能见面也能一起跨年：同步看片加线上放烟花',
      '异地恋跨年安排好啦，一起看剧再等零点放烟花',
    ],
    openers: [
      '今年跨年又赶上异地见不到面，本来还有点小失落，结果提前把线上跨年安排好了，突然又开始期待起来✨',
      '问一圈发现好多异地恋今年跨年都只能各自在家过，其实提前安排点小仪式感，隔着屏幕也挺治愈的。',
      '距离跨年没几天了，和对象提前把当晚流程定好了：不干聊、不冷场，线上也要好好过个跨年夜。',
    ],
    middles: [
      m => `打算晚上先在异起看开个双人房间，同步刷一部${m || '温暖老片'}或者一起看跨年晚会，刚刚还试了里面新出的线上同步放烟花，两个人点屏幕能同时炸开烟花，零点一起倒数太有氛围了🎆`,
      m => `我们准备晚饭后在异起看连着麦一起看${m || '跨年电影'}，进度条自动对齐也不用怕延迟，等快到十二点再切到房间里的同步烟花一起倒数，看累了还能玩两把双人小游戏。`,
      m => `提前在异起看试好了跨年当晚的玩法：先窝在被窝里同步重温${m || '最喜欢的电影'}，再一起在屏幕里点满屏跨年烟花，哪怕不在同一座城市也有并排坐在一起的感觉。`,
    ],
    closers: [
      '异地跨年的友友们，你们当晚打算一起看晚会还是看哪部电影呀？来互相参考下跨年安排～',
      '祝今年不能见面一起跨年的异地恋，明年都能手牵手看真烟花！你们跨年准备看啥片？',
      '除了同步看电影和放烟花，大家异地跨年还有什么低成本又有仪式感的小点子吗？',
    ],
    tagPool: ['#异地跨年', '#异地恋仪式感', '#异地一起看电影', '#跨年怎么过', '#情侣日常', '#异起看'],
  },
  {
    id: 'winter-break-ldr',
    label: '寒假异地',
    tag: '寒假异地',
    headline: ['放寒假第一晚', '秒变回异地恋'],
    subtitle: '各自回家也要保持同频日常',
    points: [
      '刚从天天见面切回各自在家，有点不习惯',
      '晚上约好点开房间，连麦同步追剧不冷场',
      '看完顺手来两局双人小游戏，笑到不想睡',
    ],
    prompt: '放寒假变异地恋的举个手🙋',
    titles: [
      '放寒假秒变异地恋，晚上一起追剧终于不冷场了',
      '寒假回家变异地恋怎么过？同步看电影太管用了',
      '刚放寒假就和对象异地了，靠连麦同步看剧续命',
    ],
    openers: [
      '在学校天天粘在一起，一放寒假各自买票回家，突然切回异地恋模式真的好不适应😭',
      '期末考完各自回家，最怕的就是寒假这一个多月每天打视频只剩「吃饭了吗」「在干嘛」。',
      '一放寒假全员异地恋哈哈哈，回家第一晚两个人对着手机发呆，赶紧把线上约会安排上了。',
    ],
    middles: [
      m => `还好提前下了异起看，晚上洗完澡各自钻被窝，开个房间连着麦同步追${m || '下饭剧'}，谁按暂停两边直接对齐，看完不想睡还能切双人游乐场玩两把懂TA挑战，时间过得飞快。`,
      m => `这两天回家晚上都靠异起看续命，一个用电脑大屏、一个躺床上用手机同步看${m || '老电影'}，还能发弹幕和拍一拍，画质也不糊，感觉离得也没那么远了。`,
      m => `回家之后和对象定了个寒假约定：每天抽一小时在异起看同步追${m || '新剧'}，边看边开麦吐槽，看累了就顺手下两盘双人五子棋，比干巴巴发消息有意思多了。`,
    ],
    closers: [
      '有没有同款放寒假刚变回异地恋的姐妹？你们寒假在家晚上都和对象一起干嘛呀？',
      '寒假异地党报到！顺便蹲几部适合寒假和对象一口气追完的轻松剧～',
      '寒假还要异地好几周，大家都是怎么保持每天不冷场的呀？',
    ],
    tagPool: ['#寒假异地恋', '#大学生异地恋', '#异地一起看电影', '#情侣日常', '#一起追剧', '#异起看'],
  },
  {
    id: 'short-casual',
    label: '真实碎碎念',
    tag: '今晚在看',
    headline: ['今晚和TA', '隔空看场电影'],
    subtitle: '简简单单就很治愈',
    points: [
      '各自窝在被窝里，进度条自动对齐',
      '不用一直找话题，知道对面在就很安心',
      '看完互道晚安，晚风都变温柔了',
    ],
    prompt: '今晚你们准备看哪一部？',
    titles: [
      '异地恋的晚上，同步看场电影就觉得很踏实',
      '和对象隔空一起看电影，终于不用来回对进度了',
      '今晚和异地搭子连麦看剧，比干聊天舒服多了',
    ],
    openers: [
      '异地久了发现，比起每天硬找话题，晚上各自窝在被窝里安静同步看部片反而最治愈。',
      '忙完一天真的懒得社交，只想洗完澡开着麦，和远方的那个人安安静静刷一部老片。',
      '今晚懒得打字聊天了，直接约了对象隔空看电影，有声音陪着就不觉得孤单。',
    ],
    middles: [
      m => `刚在异起看里同步刷完${m || '一部老电影'}，谁暂停两边一起停，开着麦偶尔吐槽两句，感觉人就在旁边一样。`,
      m => `在异起看开了个小房间同步看${m || '今晚挑的片'}，画质挺清楚的也不卡，看完刚好顺手玩了两把小游戏说晚安。`,
      m => `用异起看连着麦一起看了${m || '收藏很久的片子'}，不用再开会议糊成马赛克，终于舒舒服服把一整部看完啦。`,
    ],
    closers: [
      '你们今晚都在和谁一起看什么片呀？',
      '下一部看什么好呢，评论区随便丢几部高分片吧～',
      '晚安，祝所有异地恋都能早点见面🌙',
    ],
    tagPool: ['#异地恋日常', '#睡前仪式感', '#异地一起看电影', '#晚安日记', '#情侣日常', '#异起看'],
  },
  {
    id: 'screen-share-pain',
    label: '踩坑吐槽',
    tag: '异地实测',
    headline: ['终于不用', '开会议看片了'],
    subtitle: '异地同步观影踩坑总结',
    points: [
      '以前共享屏幕：画质糊、声音还延迟',
      '现在直接对齐进度条，各自看高清画质',
      '没有开屏弹窗，手机电脑都能进房',
    ],
    prompt: '你们异地平时都用什么一起看剧？',
    titles: [
      '异地一起看电影，终于放弃共享屏幕了',
      '被会议共享屏幕画质劝退后，换了个同步看剧办法',
      '异地同步看电影别再投屏卡顿了，实测对齐进度香多了',
    ],
    openers: [
      '和对象异地快一年，以前周末一起看电影都是开会议共享屏幕，不是画质糊成马赛克，就是声音慢半拍，吐槽一句得等三秒。',
      '受够了以前共享屏幕看电影的体验！手机发烫不说，稍微切个网络画面就糊成一团，声音还老有回音。',
      '之前异地追剧试过微信视频共享、会议投屏，每次看个两小时电影手机烫得像暖手宝，画质还压得惨不忍睹。',
    ],
    middles: [
      m => `前阵子换成了异起看${m ? `，今晚刚一起刷完${m}` : ''}。其实界面挺素的，好在打开没有一堆开屏弹窗，进度条谁暂停都能自动对齐，也不用把画面糊着共享过去，开麦聊天顺手很多。`,
      m => `后来试了异起看，发现它是两边各自播放高清源、只同步进度条，${m ? `昨晚拿来同步看${m}画质清清楚楚，` : ''}谁点暂停快进对面立刻跟上，连麦也没有回音。`,
      m => `最近改用异起看开房间一起看${m || '电影'}，手机和平板电脑都能进同一个房间，不用再靠共享屏幕硬扛画质压缩，省心太多了。`,
    ],
    closers: [
      '不强推，如果现在用的顺手就别折腾；但要是也被共享屏幕画质劝退过，可以试试。你们平时还有啥不卡顿的办法？',
      '感觉适合跟我一样对画质有执念的异地党，大家平时和对象一起看剧还有什么不卡顿的方案吗？',
      '反正我现在是彻底告别共享屏幕了哈哈，有同款被投屏画质劝退过的姐妹吗？',
    ],
    tagPool: ['#异地恋日常', '#异地一起看电影', '#同步看剧', '#情侣日常', '#实用工具', '#异起看'],
  },
  {
    id: 'couple-space',
    label: '情侣空间',
    tag: '双人片单',
    headline: ['把想看的片', '放进双人片单里'],
    subtitle: '攒满属于两个人的观影回忆',
    points: [
      '共享待看片单，刷到好片顺手存进去',
      '房间里连麦还能拍一拍、给个抱抱',
      '看着相伴看剧天数慢慢变多，好有成就感',
    ],
    prompt: '你们的共享待看片单里第一部是什么？',
    titles: [
      '和异地对象攒了个共享片单，一起看电影更有仪式感了',
      '异地恋一起看剧的小细节：连麦、拍一拍和共享片单',
      '异地同步观影还能攒相伴天数，这个双人空间太戳我了',
    ],
    openers: [
      '以前平时刷到想和对象一起看的电影，转发到聊天框里过两天就被淹没了，真到周末又想不起来看啥。',
      '谈异地恋之后特别在意各种小小的数据记录，比如一起看过了几部片、相伴追剧第几天，看着就觉得很踏实。',
      '发现一个让异地看电影更有仪式感的小习惯：把想看的片子全放进共享片单，每看完一部就像完成一次线上约会。',
    ],
    middles: [
      m => `现在我们在异起看里建了双人共享片单${m ? `，刚把${m}从待看清单里勾掉` : ''}。进房间连着麦还能互相拍一拍、发个抱抱，个人页还会记着两个人的相伴看剧天数，细节挺戳人的。`,
      m => `最近在异起看用上了情侣空间和双人片单，平时谁刷到好剧就顺手加进去，晚上直接点开同步看${m || '清单里的片'}，不用再翻半天聊天记录找片名了。`,
      m => `在异起看同步看了几天${m || '电影'}，最喜欢的反而是房间里的连麦互动和共享片单，隔着屏幕点一下给对方一个抱抱，异地恋瞬间没那么干巴巴了。`,
    ],
    closers: [
      '你们平时都是怎么记和对象想一起看的电影清单的呀？',
      '共享片单里还空着好多位子，大家快推点适合两个人慢慢刷的片子～',
      '有没有同款喜欢攒“两个人一起做过的小事”的情侣呀？',
    ],
    tagPool: ['#情侣片单', '#异地恋仪式感', '#异地一起看电影', '#恋爱记录', '#情侣日常', '#异起看'],
  },
  {
    id: 'ldr-long-term',
    label: '异地保鲜',
    tag: '异地保鲜',
    headline: ['异地越久越懂', '陪伴比情话管用'],
    subtitle: '隔着屏幕也能把感情越处越稳',
    points: [
      '少一点猜忌内耗，多攒一点共同回忆',
      '同步追同一部剧、玩同一局小游戏',
      '让彼此真正参与进每天的小日常里',
    ],
    prompt: '祝所有异地恋都能熬到见面的那天',
    titles: [
      '异地恋怎么越处越稳？一起看剧真的管用',
      '异地恋不内耗的秘诀：把时间花在一起看剧陪伴上',
      '异地越久越明白，每周一起同步看场电影比情话管用',
    ],
    openers: [
      '异地久了越来越觉得，维系感情靠的不是查岗和嘴上的情话，而是「哪怕不在一座城市，我们依然有很多一起做过的小事」。',
      '谈了异地才明白，最容易让人内耗的不是距离，而是各自忙完之后只能对着屏幕干发呆。',
      '之前也经历过异地冷淡期，后来发现少一点胡思乱想、多一点实实在在的线上陪伴，感情反而越处越稳。',
    ],
    middles: [
      m => `比起各自刷手机各忙各的，我们现在更喜欢晚上约好时间在异起看碰头：连着麦一起追追剧${m ? `（比如刚一起看的${m}）` : ''}，周末有空再一起玩玩双人小游戏，把碎片时间变成属于两个人的共同回忆。`,
      m => `我们俩现在固定每周抽两三个晚上在异起看开个房间，连着麦同步看${m || '喜欢的片子'}，看累了就切里面的小游戏玩两局，那种「你一直在我身边」的踏实感真的很治愈。`,
      m => `晚上各自忙完后在异起看同步刷一集${m || '下饭剧'}，顺便开麦聊聊今天发生的琐事，不用刻意找话题也不怕冷场，安全感慢慢就攒起来了。`,
    ],
    closers: [
      '那种「你一直在我身边陪着我」的踏实感，真的会让感情稳固很多。祝刷到的所有异地恋都能早日见面！',
      '你们异地恋平时都是靠什么小习惯攒安全感的呀？来评论区交流下～',
      '希望每一对熬过异地的恋人都能够奔现成功，你们平时晚上都怎么陪伴彼此的？',
    ],
    tagPool: ['#异地恋保鲜', '#异地恋安全感', '#情侣相处', '#恋爱日常', '#异地一起看电影', '#异起看'],
  },
  {
    id: 'ldr-games-drama',
    label: '追剧+小游戏',
    tag: '异地约会',
    headline: ['异地打视频', '再也不怕冷场了'],
    subtitle: '线上连麦追剧 + 双人小游戏',
    points: [
      '干聊半小时没话题？直接开房间追剧',
      '看完一集还不困，顺手来两局懂TA挑战',
      '把线上时间过成真正的双人约会',
    ],
    prompt: '异地恋晚上约会你们还有啥玩法？',
    titles: [
      '异地恋约会指南：线上一起追剧再玩双人小游戏',
      '异地打视频总冷场？同步看剧+双人小游戏救了我',
      '和对象线上约会新玩法：连麦看电影加双人游乐场',
    ],
    openers: [
      '异地恋最怕的其实不是距离，是两个人想腻在一起，打开视频却只剩「吃饭了吗」「今天累不累」，聊着聊着就冷场了。',
      '不知道有没有姐妹跟我一样，每天都很想和对象打语音，但真接通了聊完十分钟就开始大眼瞪小眼😂',
      '后来才悟出来，异地恋也得有具体的「线上约会内容」，光靠干聊天真的很容易耗尽话题！',
    ],
    middles: [
      m => `我们现在经常晚上在异起看里连着麦，先同步看一集剧或电影${m ? `（刚看完${m}）` : ''}，看完了不困就在里面点开双人游乐场玩「懂TA挑战」和五子棋，经常笑到停不下来。`,
      m => `最近在异起看解锁了新约会流程：晚饭后同步追${m || '下饭剧'}，看完直接在房间里切双人躲猫猫和情侣默契二选一，连麦不用断，一晚上过得超充实。`,
      m => `现在和对象线上约会都在异起看解决，挑一部${m || '轻松电影'}同步看，不想看片的时候就玩里面的双人小游戏，终于不会再为了“接下来干嘛”冷场了。`,
    ],
    closers: [
      '大家异地恋线上约会一般还会玩些什么呀？求分享好玩的小点子！',
      '玩默契挑战发现对象居然猜中我好多奇怪习惯哈哈，你们平时线上都怎么约会？',
      '虽然暂时见不到面，但每周有固定一起笑、一起疯的时间真的太重要了～',
    ],
    tagPool: ['#异地恋约会', '#双人小游戏', '#异地一起看电影', '#情侣日常', '#异地恋攻略', '#异起看'],
  },
  {
    id: 'countdown-321',
    label: '追剧搭子',
    tag: '追剧搭子',
    headline: ['再也不用', '倒数321点播放'],
    subtitle: '和追剧搭子的异地日常',
    points: [
      '以前：3、2、1点！哎你快了两秒！',
      '拿个外卖回来进度条彻底对不上',
      '现在：一个人暂停，两边一起停',
    ],
    prompt: '有没有同款隔空追剧的搭子？',
    titles: [
      '和异地搭子追剧，终于告别倒数321了',
      '隔空和朋友一起追剧，再也不用当人形对表器了',
      '和闺蜜异地同步追剧，谁按暂停两边一起停太爽了',
    ],
    openers: [
      '笑死，以前和异地好朋友追剧，每次开场都要语音里大喊「3、2、1、点！」，中间谁去拿个外卖，进度条就彻底错开😂',
      '以前和闺蜜隔空追同一部剧，最常说的一句话就是“你现在到几分几秒了？哎你比我快三秒别剧透！”',
      '谁懂异地追剧搭子的痛啊，一个人笑出声了另一个人画面还没演到，同步进度全靠嘴喊倒计时。',
    ],
    middles: [
      m => `${m ? `这周追${m}` : '最近追新剧'}实在受不了，换了异起看开房间，谁按暂停快进两边直接同步，还能顺手发弹幕吐槽，终于不用当人形对表器了。`,
      m => `换到异起看一起刷${m || '下饭剧'}之后简直打开新世界，暂停拿快递、快进跳过片头两边自动对齐，开着麦吐槽完全零延迟。`,
      m => `现在和搭子追${m || '新剧'}直接进异起看房间，多人也能一起同步看，谁有事按暂停大家都一起停，再也没吵过“你剧透我了”。`,
    ],
    closers: [
      '顺便问下大家最近都在和搭子追哪部下饭剧？求接档！',
      '有同款异地追剧搭子的吗？以前是不是也天天语音喊 321 点播放哈哈哈哈',
      '有个能一起边追剧边疯狂吐槽的搭子真的太快乐了，你们最近在追哪部？',
    ],
    tagPool: ['#追剧搭子', '#一起追剧', '#好剧分享', '#异地一起看电影', '#下饭剧推荐', '#异起看'],
  },
  {
    id: 'cross-device',
    label: '跨设备体验',
    tag: '跨端实测',
    headline: ['我用电脑', 'TA用手机一起看'],
    subtitle: '不用迁就同一台设备',
    points: [
      '我在书桌用电脑大屏，TA躺床上刷手机',
      '苹果安卓平板电脑都能进同一个房间',
      '不用提前传几个G的本地大文件',
    ],
    prompt: '跨设备同步追剧真的省心很多',
    titles: [
      '一个用电脑一个用手机，异地也能同步追剧',
      '苹果安卓和电脑互通！异地跨设备一起看电影实测',
      '我用电脑大屏TA躺床刷手机，终于能同步看片了',
    ],
    openers: [
      '之前找过好几个同步看片的小工具，不是只支持手机，就是得先把几个 G 的电影传给对方，麻烦到直接放弃。',
      '我和对象看片习惯完全不一样：我喜欢坐书桌前用电脑大屏，TA喜欢窝被窝里刷手机，以前找同步软件找得头秃。',
      '苹果配安卓再加上电脑，异地想找个不挑设备的同步看电影工具真的比想象中难太多。',
    ],
    middles: [
      m => `最近用异起看发现手机和电脑可以直接进同一个房间同步看${m ? `，刚用它一起刷完${m}` : ''}，苹果安卓平板也能互通，不用互相迁就设备这点真的省心。`,
      m => `实测在异起看里电脑端建房、手机端扫码直接就能进，昨晚各用各的设备同步刷完${m || '一整部电影'}，进度对齐很稳，也不用提前互传大文件。`,
      m => `换了异起看之后终于不用迁就设备了，我开电脑大屏、对象拿手机躺床上一起同步看${m || '剧'}，开着麦聊天也很顺。`,
    ],
    closers: [
      '不过提前说好，各自网络稳一点体验更好。有和我一样跨设备追剧的吗？',
      '跨端互通这点对电脑党太友好了，大家平时都习惯用手机、平板还是电脑一起看片呀？',
      '终于不用为了同步看剧被迫放弃大屏了哈哈，有同款习惯的吗？',
    ],
    tagPool: ['#异地一起看电影', '#同步追剧', '#数码生活', '#效率工具', '#跨设备', '#异起看'],
  },
  {
    id: 'discussion-hook',
    label: '观点讨论',
    tag: '深夜小调查',
    headline: ['看电影时', '能接受一直吐槽吗'],
    subtitle: '和对象同步看剧的真实分歧',
    points: [
      'A 派：看片就要边看边吐槽才有意思',
      'B 派：安静看完再聊，别剧透别打断',
      '异地连麦看片，你们俩是哪一派？',
    ],
    prompt: '评论区站队：吐槽派 vs 安静派',
    titles: [
      '你们和对象一起看电影，能接受边看边聊吗',
      '异地连麦看电影分歧：边看边吐槽 vs 安静看完',
      '和对象同步看剧，遇到离谱剧情会立刻暂停吐槽吗',
    ],
    openers: [
      '昨晚和对象同步看片差点笑死在麦里——我是那种看到离谱剧情必须立刻暂停吐槽十句的人，结果对象是「别打断先让我看完」的沉浸派😂',
      '好奇做个小调查！每次和对象异地连麦看电影，我嘴就停不下来，总想随时暂停讨论剧情，对象却说这样会出戏哈哈。',
      '两个人一起看电影最容易出现的分歧：一个想边看边疯狂输出弹幕吐槽，一个只想安安静静沉浸式看完。',
    ],
    middles: [
      m => `好在用异起看同步看${m || '电影'}时，我按暂停他那边也会同步停住，不用吐槽完再重新对进度，不然每次我一说话他那边都演完下一段了。`,
      m => `昨晚在异起看刷${m || '悬疑片'}，我忍不住发了一堆弹幕吐槽，幸好暂停是两边同步的，讨论完继续放一点不耽误剧情。`,
      m => `现在我们俩在异起看连麦看${m || '剧'}折中了一下：搞笑片随便暂停开麦吐槽，正经悬疑片就先发弹幕忍到看完再复盘。`,
    ],
    closers: [
      '好奇问一下大家：和对象或者朋友一起看电影，你们是「边看边吐槽才开心」，还是「必须安安静静看完再复盘」？',
      '评论区站个队吧！A 派随时暂停吐槽，B 派安静看完再聊，你们和对象一致吗？',
      '要是两个不同派的人谈恋爱，一起看电影是不是每天都在互相嫌弃哈哈哈',
    ],
    tagPool: ['#情侣相处', '#观影习惯', '#异地恋日常', '#异地一起看电影', '#情感讨论', '#异起看'],
  },
  {
    id: 'ldr-ritual',
    label: '睡前仪式感',
    tag: '异地日记',
    headline: ['异地恋最好的', '睡前仪式感'],
    subtitle: '隔着屏幕也像窝在沙发里',
    points: [
      '晚上十点半，各自洗完澡窝进被窝',
      '选一部不烧脑的片子，开着麦慢慢看',
      '哪怕不说话，知道对面在同步就踏实',
    ],
    prompt: '你们异地晚上视频一般都在干嘛？',
    titles: [
      '异地恋晚上不冷场，全靠睡前一起看电影',
      '隔着屏幕的睡前仪式感：和对象每晚同步看会儿片',
      '异地晚上打视频不知道聊啥？试试睡前连麦看电影',
    ],
    openers: [
      '异地久了真的会遇到「每天打视频但不知道聊啥」的阶段，互相干瞪眼又舍不得挂电话。',
      '晚上十点半各自洗完澡钻进被窝，是一天里最容易想念对方的时候，也是最适合一起看场老电影的时间。',
      '比起睡前各刷各的短视频，现在更喜欢留出四十分钟，隔着屏幕一起同步做一件安静的小事。',
    ],
    middles: [
      m => `后来我们俩定了个小习惯：每周抽两三个晚上不硬聊，在异起看里开个小房间同步放部片${m ? `（今晚看的是${m}）` : ''}。想吐槽就开麦说两句，累了就安静听着片子声音，看完刚好互道晚安。`,
      m => `最近每晚都会和对象在异起看连着麦刷一会儿${m || '治愈老片'}，不用刻意找话题，听着对面偶尔笑出声就觉得特别安心。`,
      m => `在异起看开房间一起重温${m || '经典老电影'}成了我们的固定睡前节目，画面进度自动同步，困了就互相说晚安下线，幸福感拉满。`,
    ],
    closers: [
      '其实陪伴不一定非要一直找话题，隔着屏幕同步做一件小事就已经很治愈了。你们异地晚上打视频一般都在干嘛呀？',
      '睡前看部节奏舒服的片子真的特别助眠，有没有适合睡前一起看的治愈系电影推荐？',
      '把每个普通的异地夜晚过成小小约会，感觉离见面的日子又近了一点～',
    ],
    tagPool: ['#异地恋', '#恋爱日常', '#睡前仪式感', '#异地一起看电影', '#异地恋日常', '#异起看'],
  },
  {
    id: 'indie-clean',
    label: '无广真实体验',
    tag: '真实体验',
    headline: ['被弹窗劝退后', '换了个素净看片软件'],
    subtitle: '没有花里胡哨，打开就能一起看',
    points: [
      '打开没有摇一摇和连环开屏广告',
      '进房间同步播放 + 语音连麦够用了',
      '对小工具的要求其实就一条：别吵',
    ],
    prompt: '你们换过最好用的无广告小软件是啥？',
    titles: [
      '受够开屏弹窗，换了个干净的同步观影软件',
      '异地一起看电影工具实测：没开屏广告真的太舒服了',
      '终于找到一个干干净净、只专注同步看剧的小软件',
    ],
    openers: [
      '本来以前用的同步看片软件也凑合，真正让我换掉的，是每次想和对象看会儿剧，一打开先关两层开屏广告，手一抖还跳转商城。',
      '现在好多一起看剧的软件越做越臃肿，满屏社交广场和弹窗，我就只是想安安静静和对象看个电影而已啊！',
      '对工具类软件的要求真的越来越简单了：别弹摇一摇广告、别逼我社交，能稳稳同步看电影就行。',
    ],
    middles: [
      m => `后来朋友推荐试了异起看，头两天还觉得界面太素了，用了一周反而真香——没有乱七八糟的弹窗，进房间同步看片${m ? `（最近在追${m}）` : ''}、开麦聊天，干干净净的。`,
      m => `换到异起看之后清爽多了，打开直接建房拉对象同步看${m || '电影'}，不用先躲一堆开屏广告，连麦和进度同步也都挺顺手。`,
      m => `最近在用异起看同步刷${m || '老剧'}，界面克制干净没有杂七杂八的推送，只想纯粹和对象/朋友一起看片的话体验挺舒服的。`,
    ],
    closers: [
      '我现在对小工具的要求真的越来越低了，不卡、不吵、别弹广告就行。你们还用过哪些干净好用的小软件？',
      '有没有同款被各种摇一摇开屏广告劝退的？清爽干净真的太加分了！',
      '希望这种安安静静做功能的小工具以后也能一直保持清爽呀～',
    ],
    tagPool: ['#同步观影', '#异地恋日常', '#真实体验', '#无广告软件', '#异地一起看电影', '#异起看'],
  },
];

function formatShortDate(ts: number) {
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

function formatDaysUntil(ts: number) {
  const days = Math.max(1, Math.ceil((ts - Date.now()) / 86_400_000));
  return `${formatShortDate(ts)}（约 ${days} 天后）`;
}

function formatShortDateTime(ts: number) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hh}:${mm}`;
}

type XhsTierVisual = {
  tag: string;
  bg: string;
  border: string;
  tagBg: string;
  tagColor: string;
  numberColor: string;
  unitColor: string;
  reqColor: string;
};

const XHS_TIER_BASE_VISUAL: XhsTierVisual = {
  tag: '保底',
  bg: 'rgba(16, 185, 129, 0.11)',
  border: 'rgba(52, 211, 153, 0.36)',
  tagBg: 'rgba(16, 185, 129, 0.22)',
  tagColor: '#6EE7B7',
  numberColor: '#6EE7B7',
  unitColor: '#A7F3D0',
  reqColor: '#A7F3D0',
};

const XHS_TIER_MID_VISUALS: XhsTierVisual[] = [
  {
    tag: '冲赞',
    bg: 'rgba(249, 115, 22, 0.12)',
    border: 'rgba(251, 146, 60, 0.42)',
    tagBg: 'rgba(249, 115, 22, 0.24)',
    tagColor: '#FDBA74',
    numberColor: '#FFA964',
    unitColor: '#FED7AA',
    reqColor: '#FED7AA',
  },
  {
    tag: '进阶',
    bg: 'rgba(56, 189, 248, 0.11)',
    border: 'rgba(56, 189, 248, 0.38)',
    tagBg: 'rgba(56, 189, 248, 0.22)',
    tagColor: '#7DD3FC',
    numberColor: '#38BDF8',
    unitColor: '#BAE6FD',
    reqColor: '#BAE6FD',
  },
];

const XHS_TIER_TOP_VISUAL: XhsTierVisual = {
  tag: '最高',
  bg: 'rgba(250, 204, 21, 0.13)',
  border: 'rgba(250, 204, 21, 0.52)',
  tagBg: 'rgba(250, 204, 21, 0.24)',
  tagColor: '#FEF08A',
  numberColor: '#FDE047',
  unitColor: '#FEF08A',
  reqColor: '#FDE68A',
};

function getXhsLikeTierVisual(index: number, total: number): XhsTierVisual {
  if (index === total - 1) return XHS_TIER_TOP_VISUAL;
  return XHS_TIER_MID_VISUALS[index % XHS_TIER_MID_VISUALS.length];
}

export function ProfileInviteCard({
  onPress,
  vipEnabled = true,
  rewardDays,
  xhsRewardDays,
  xhsMaxRewardDays,
}: {
  onPress: () => void;
  vipEnabled?: boolean;
  rewardDays?: number;
  xhsRewardDays?: number;
  xhsMaxRewardDays?: number;
}) {
  const hasXhsUpgrade = Boolean(vipEnabled && xhsRewardDays && xhsMaxRewardDays && xhsMaxRewardDays > xhsRewardDays);
  const title = !vipEnabled
    ? '请朋友一起看'
    : hasXhsUpgrade
      ? '免费领 VIP · 邀好友 / 晒小红书'
      : `邀好友一起看，各得 ${formatInviteReward(rewardDays)}`;
  const subtitle = vipEnabled
    ? hasXhsUpgrade
      ? `${rewardDays ? `好友各得 ${rewardDays} 天` : '邀好友领 VIP'} · 晒小红书最高领 ${xhsMaxRewardDays} 天`
      : xhsRewardDays
        ? `发电影票领 ${rewardDays ? `${rewardDays} 天` : 'VIP'} · 晒小红书领 ${xhsRewardDays} 天`
        : '发电影票或口令 · 好友登录即到账'
    : '发一张电影票';
  return (
    <TouchableOpacity
      testID="profile-invite-entry"
      accessibilityRole="button"
      accessibilityLabel={`${title}，${subtitle}`}
      onPress={onPress}
      style={styles.card}
      activeOpacity={0.88}
    >
      <View style={styles.cardCopy}>
        <Text style={styles.cardTitle} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
        <View style={styles.cardAction}>
          <Text style={styles.cardSubtitle} numberOfLines={1}>{subtitle}</Text>
          <ArrowUpRight size={15} color="#653a31" strokeWidth={2} />
        </View>
      </View>
      <View style={styles.cardStub} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <InviteEntryArtwork />
        <View style={[styles.cardNotch, styles.topNotch]} />
        <View style={[styles.cardNotch, styles.bottomNotch]} />
      </View>
    </TouchableOpacity>
  );
}

type InviteAction = 'share-text' | 'share' | 'save' | 'copy-image' | 'copy-text';

export function ProfileInvitePanel({
  onCreateRoom,
  inviteCode,
  rewardDays,
  signedIn = false,
  xhsPromo,
  friendHeader,
  onLogin,
  onVipUpdated,
}: {
  onCreateRoom?: () => void;
  inviteCode?: string;
  rewardDays?: number;
  signedIn?: boolean;
  xhsPromo?: VipXhsPromoStatus;
  friendHeader?: React.ReactNode;
  onLogin?: () => void;
  onVipUpdated?: () => void;
}) {
  const room = useRoomStore(state => state.roomState);
  const connected = useRoomStore(state => state.isConnected);
  const password = useRoomStore(state => state.savedPassword);
  const [channel, setChannel] = useState<InviteChannel>('friend');
  const [note, setNote] = useState(defaultNote);
  const [editing, setEditing] = useState(false);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [action, setAction] = useState<InviteAction | null>(null);
  const [xhsTemplateIdx, setXhsTemplateIdx] = useState(() => Math.floor(Math.random() * XHS_TEMPLATES.length));
  const [xhsThemeIdx, setXhsThemeIdx] = useState(() => Math.floor(Math.random() * NOTES_COVER_THEMES.length));
  const [xhsSampleMovieIdx, setXhsSampleMovieIdx] = useState(() => Math.floor(Math.random() * XHS_SAMPLE_MOVIES.length));
  const [xhsVariantSeed, setXhsVariantSeed] = useState(() => Math.floor(Math.random() * 10000));
  const [xhsTitleCopied, setXhsTitleCopied] = useState(false);
  const [xhsCustomMovie, setXhsCustomMovie] = useState('');
  const [editingXhsMovie, setEditingXhsMovie] = useState(false);
  const [xhsUrlInput, setXhsUrlInput] = useState('');
  const [xhsSubmitting, setXhsSubmitting] = useState(false);
  const [xhsFeedback, setXhsFeedback] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [xhsLikeUrlInput, setXhsLikeUrlInput] = useState('');
  const [xhsLikeSubmitting, setXhsLikeSubmitting] = useState(false);
  const [xhsLikeFeedback, setXhsLikeFeedback] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const artwork = useRef<Svg>(null);
  const openedXhsRef = useRef(false);
  const openedXhsTargetRef = useRef<'post' | 'likes'>('post');
  const lastAutoFilledClipRef = useRef('');
  const processing = useRef(false);

  const friend = channel === 'friend';
  const notes = channel === 'notes';
  const needsPassword = room?.hasPassword && !password;
  const blocked = friend && !!room && (!connected || needsPassword);
  const busy = action !== null;
  const movie = room?.playback.media?.title || room?.playback.pageTitle || defaultTitle;
  const episode = room?.playback.media?.episode?.label;
  const webOrigin = resolveWebUrl();
  const shortInviteCode = inviteCode && VIP_SHORT_INVITE_PATTERN.test(inviteCode) ? inviteCode : undefined;
  const link = notes || blocked ? undefined
    : inviteCode
      ? vipInviteUrl(inviteCode, friend && room ? room.id : undefined, friend && room?.hasPassword ? password : undefined)
      : friend && room ? roomInviteLink(room.id, room.hasPassword, password, webOrigin) : downloadUrl;
  const previewHeight = friend ? 244 : 232;
  const aspectRatio = INVITE_ARTWORK_WIDTH / inviteArtworkHeight[channel];
  const width = Math.max(1, Math.min(layoutWidth - 20, previewHeight * aspectRatio));
  const currentXhsTemplate = XHS_TEMPLATES[xhsTemplateIdx % XHS_TEMPLATES.length];
  const currentXhsTheme = NOTES_COVER_THEMES[xhsThemeIdx % NOTES_COVER_THEMES.length];
  const activeMovieTitle = sanitizeRoomMovieTitle(room?.playback.media?.title) || sanitizeRoomMovieTitle(room?.playback.pageTitle);
  const sampleMovieTitle = XHS_SAMPLE_MOVIES[xhsSampleMovieIdx % XHS_SAMPLE_MOVIES.length];
  const effectiveXhsMovie = (xhsCustomMovie.trim() || activeMovieTitle || sampleMovieTitle).trim();
  const formattedXhsMovie = formatBookTitle(effectiveXhsMovie);
  const notesSubtitle = formattedXhsMovie ? `最近在看 ${formattedXhsMovie}` : currentXhsTemplate.subtitle;
  const currentXhsCopy = buildXhsNoteCopy(currentXhsTemplate, effectiveXhsMovie, xhsVariantSeed);
  const currentXhsTitle = currentXhsCopy.title;
  const currentXhsBody = currentXhsCopy.body;
  // Copy body cleanly without repeating title so users don't paste the title into Xiaohongshu's body field.
  const currentXhsCopyText = currentXhsBody;

  const xhsEnabled = Boolean(xhsPromo?.enabled);
  const xhsRewardDays = xhsPromo?.rewardDays ?? VIP_XHS_REWARD_DAYS;
  const xhsLikeTiers = xhsPromo?.likeTiers ?? [];
  const xhsMaxRewardDays = xhsPromo?.maxRewardDays ?? getXhsMaxRewardDays(xhsRewardDays, xhsLikeTiers);
  const xhsLikeWindowDays = xhsPromo?.likeWindowDays ?? VIP_XHS_LIKE_WINDOW_DAYS;
  const xhsHasLikeTiers = xhsLikeTiers.length > 0 && xhsMaxRewardDays > xhsRewardDays && xhsLikeWindowDays > 0;
  const xhsSplit = splitXhsRewardDays(xhsRewardDays);
  const xhsInitialDays = xhsPromo?.initialDays ?? xhsSplit.initialDays;
  const xhsBonusDays = xhsPromo?.bonusDays ?? xhsSplit.bonusDays;
  const xhsRecheckHours = xhsPromo?.recheckHours ?? VIP_XHS_RECHECK_HOURS;
  const xhsTwoStage = xhsBonusDays > 0;
  const xhsCooldownDays = xhsPromo?.cooldownDays ?? VIP_XHS_COOLDOWN_DAYS;
  const xhsLatest = xhsPromo?.latestSubmission ?? null;
  const xhsPending = xhsLatest?.status === 'pending';
  const xhsNextEligibleAt = xhsPromo?.nextEligibleAt ?? null;
  const xhsInCooldown = Boolean(xhsNextEligibleAt && xhsNextEligibleAt > Date.now());
  const xhsCanSubmitNow = xhsEnabled && !xhsPending && !(xhsInCooldown && xhsNextEligibleAt);
  const xhsBonusScheduled = xhsInCooldown && xhsLatest?.status === 'approved' && xhsLatest.bonusStatus === 'scheduled';
  const xhsBonusManual = xhsInCooldown && xhsLatest?.status === 'approved' && xhsLatest.bonusStatus === 'manual';
  const xhsLikeBonusDays = xhsLatest?.likeBonusDays ?? 0;
  const xhsLikeManual = xhsLatest?.status === 'approved' && xhsLatest.likeBonusStatus === 'manual';
  const xhsCanClaimLikes = Boolean(xhsEnabled && signedIn && xhsPromo?.canClaimLikeBonus);
  const xhsTotalEarnedDays = xhsLatest?.status === 'approved' ? xhsLatest.rewardDays + xhsLikeBonusDays : 0;
  const xhsNextLikeTier = xhsLikeTiers.find(t => t.totalDays > xhsTotalEarnedDays) ?? null;
  const xhsTabLabel = !xhsEnabled
    ? '小红书'
    : xhsPending
      ? '小红书 · 复核中'
      : xhsLikeManual
        ? '小红书 · 冲赞复核'
        : xhsCanClaimLikes
          ? (xhsNextLikeTier ? `小红书 · 冲赞领${xhsNextLikeTier.totalDays}天` : '小红书 · 冲赞加赠')
          : xhsBonusScheduled || xhsBonusManual
            ? `小红书 · 待发${xhsLatest?.bonusDays ?? xhsBonusDays}天`
            : xhsInCooldown
              ? '小红书 · 已领'
              : xhsHasLikeTiers
                ? `小红书 · 最高${xhsMaxRewardDays}天`
                : `小红书 · 领${xhsRewardDays}天`;

  const buildShareText = () => {
    if (friend) {
      return inviteCode
        ? room
          ? formatVipRoomInviteMessage(inviteCode, room.id, room.hasPassword ? password : undefined, room.playback.media?.title || room.playback.pageTitle || undefined, rewardDays)
          : formatVipGiftInviteMessage(inviteCode, rewardDays)
        : room ? roomInvite(room.id, room.hasPassword, password, webOrigin) : link;
    }
    return currentXhsCopyText;
  };

  const checkInvite = () => {
    const current = useRoomStore.getState();
    if (friend && (current.roomState?.id !== room?.id || current.roomState?.instanceId !== room?.instanceId
      || current.roomState?.hasPassword !== room?.hasPassword || (room?.hasPassword && current.savedPassword !== password))) {
      throw new Error('房间状态已变化，请重新分享');
    }
    if (friend && room && (!current.isConnected || needsPassword)) throw new Error('当前房间暂时无法分享');
  };

  const sendInvite = async (next: InviteAction) => {
    if (processing.current) return;
    processing.current = true;
    setAction(next);
    const notify = (message: string) => useRoomStore.getState().showToast(message);
    try {
      checkInvite();
      if (next === 'copy-text') {
        const text = buildShareText();
        if (!text) throw new Error('当前房间暂时无法分享');
        await Clipboard.setStringAsync(text);
        if (friend) markClipboardTextSelfCopied?.(text, inviteCode);
        notify(
          friend
            ? '邀请口令已复制，去微信 / QQ 粘贴发给好友'
            : xhsTitleCopied
              ? '正文已复制，去小红书粘贴正文即可发布'
              : '正文已复制，记得也点上方「复制标题」填进标题栏',
        );
        return;
      }
      if (next === 'share-text') {
        const text = buildShareText();
        if (!text) throw new Error('当前房间暂时无法分享');
        if (Share?.share) {
          await Share.share({ message: text });
        } else {
          await Clipboard.setStringAsync(text);
          if (friend) markClipboardTextSelfCopied?.(text, inviteCode);
          notify('邀请口令已复制，去微信 / QQ 粘贴发给好友');
        }
        return;
      }
      if (!artwork.current) throw new Error('图片还在准备，请重试');
      const image = await captureArtwork(artwork.current, captureWidth, inviteArtworkHeight[channel] * captureScale);
      checkInvite();
      if (next === 'copy-image') {
        await Clipboard.setImageAsync(image);
        notify('图片已复制');
        return;
      }
      const { saveInviteImage, shareInviteImage } = await import('../../services/invite-image');
      checkInvite();
      if (next === 'save') {
        await saveInviteImage(image, checkInvite);
        if (notes) {
          await Clipboard.setStringAsync(currentXhsCopyText).catch(() => {});
          notify(
            xhsTitleCopied
              ? '封面已存相册、正文已复制（建议把实拍/截屏放首图）'
              : '封面已存相册、正文已复制，发帖时记得再复制上方标题',
          );
        } else if (friend) {
          notify('电影票已存相册，可直接发给微信 / QQ 好友');
        } else {
          notify('图片已保存到相册');
        }
        return;
      }
      await shareInviteImage(image, friend ? '分享电影票' : '分享观影海报', checkInvite);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      notify(/^(房间状态|当前房间|图片还在|图片生成|请允许|无法打开图片)/.test(message)
        ? message : ({
          'share-text': '暂时无法打开分享，可以先复制邀请口令',
          share: '无法打开图片分享，可以先保存到相册',
          save: '保存失败，请检查相册权限后重试',
          'copy-image': '无法复制图片，可以改用分享或保存',
          'copy-text': '复制失败，请重试',
        }[next]));
    } finally {
      setAction(null);
      processing.current = false;
    }
  };

  const handleCopyXhsTitle = async () => {
    try {
      await Clipboard.setStringAsync(currentXhsTitle);
      setXhsTitleCopied(true);
      useRoomStore.getState().showToast('标题已复制，去小红书粘贴到「标题栏」');
    } catch {
      useRoomStore.getState().showToast('复制失败，请重试');
    }
  };

  const handlePasteXhsUrl = async () => {
    try {
      const clip = (await Clipboard.getStringAsync()).trim();
      if (!clip) {
        setXhsFeedback({ kind: 'error', text: '剪贴板里还没有链接，请先在小红书点「分享 → 复制链接」' });
        return;
      }
      const extracted = extractXhsUrlFromText(clip);
      // Keep the full pasted share text so the server can read the note title alongside the link.
      setXhsUrlInput(clip);
      setXhsFeedback(extracted ? null : { kind: 'error', text: '未识别到小红书笔记链接，请确认是从笔记的「分享 → 复制链接」复制的' });
    } catch {
      setXhsFeedback({ kind: 'error', text: '无法读取剪贴板，请直接粘贴到输入框' });
    }
  };

  const handleSubmitXhs = async () => {
    if (!signedIn) { onLogin?.(); return; }
    if (xhsSubmitting) return;
    const raw = xhsUrlInput.trim();
    if (!raw) {
      setXhsFeedback({ kind: 'error', text: '请先粘贴你的小红书笔记链接' });
      return;
    }
    setXhsSubmitting(true);
    setXhsFeedback(null);
    try {
      const result = await submitVipXhsNote(raw);
      setXhsUrlInput('');
      setXhsFeedback({ kind: result.granted ? 'success' : 'info', text: result.message });
      useRoomStore.getState().showToast(result.granted ? `${result.initialDays ?? result.rewardDays} 天 VIP 已到账` : '已提交审核');
      onVipUpdated?.();
    } catch (error) {
      setXhsFeedback({ kind: 'error', text: error instanceof Error ? error.message : '提交失败，请稍后重试' });
    } finally {
      setXhsSubmitting(false);
    }
  };

  const handlePasteXhsLikeUrl = async () => {
    try {
      const clip = (await Clipboard.getStringAsync()).trim();
      if (!clip) {
        setXhsLikeFeedback({ kind: 'error', text: '剪贴板里还没有链接，请先在小红书点「分享 → 复制链接」' });
        return;
      }
      const extracted = extractXhsUrlFromText(clip);
      setXhsLikeUrlInput(clip);
      setXhsLikeFeedback(extracted ? null : { kind: 'error', text: '未识别到小红书笔记链接，请确认是从原笔记的「分享 → 复制链接」复制的' });
    } catch {
      setXhsLikeFeedback({ kind: 'error', text: '无法读取剪贴板，请直接粘贴到输入框' });
    }
  };

  const handleSubmitXhsLikes = async () => {
    if (!signedIn) { onLogin?.(); return; }
    if (xhsLikeSubmitting) return;
    const raw = xhsLikeUrlInput.trim();
    if (!raw) {
      setXhsLikeFeedback({ kind: 'error', text: '请先粘贴你刚复制的小红书最新分享链接' });
      return;
    }
    setXhsLikeSubmitting(true);
    setXhsLikeFeedback(null);
    try {
      const result = await claimVipXhsLikes(raw);
      if (result.granted || result.manual) setXhsLikeUrlInput('');
      setXhsLikeFeedback({ kind: result.granted ? 'success' : 'info', text: result.message });
      useRoomStore.getState().showToast(
        result.granted
          ? `已补发 +${result.deltaDays} 天 VIP`
          : result.manual
            ? '已转人工复核赞数'
            : `当前识别到 ${result.likeCount ?? 0} 赞`,
      );
      onVipUpdated?.();
    } catch (error) {
      setXhsLikeFeedback({ kind: 'error', text: error instanceof Error ? error.message : '核验失败，请稍后重试' });
    } finally {
      setXhsLikeSubmitting(false);
    }
  };

  const openOfficialXhs = () => {
    void Linking.openURL(VIP_XHS_PROFILE_URL).catch(() => {
      void Clipboard.setStringAsync(VIP_XHS_HANDLE).then(() => {
        useRoomStore.getState().showToast(`已复制小红书号 ${VIP_XHS_HANDLE}，打开小红书搜索即可`);
      }).catch(() => {});
    });
  };

  const openXhsApp = (target: 'post' | 'likes' = 'post') => {
    openedXhsRef.current = true;
    openedXhsTargetRef.current = target;
    void Linking.openURL('xhsdiscover://').catch(() => {
      useRoomStore.getState().showToast('未检测到小红书客户端，请手动打开小红书');
    });
  };

  // Auto-detect a freshly copied Xiaohongshu note link right after returning from Xiaohongshu.
  useEffect(() => {
    if (!notes || !xhsEnabled || !signedIn || (!xhsCanSubmitNow && !xhsCanClaimLikes)) return;
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active' || !openedXhsRef.current) return;
      openedXhsRef.current = false;
      const target = openedXhsTargetRef.current;
      void Clipboard.getStringAsync().then(raw => {
        const clip = raw.trim();
        if (!clip || clip === lastAutoFilledClipRef.current) return;
        const extracted = extractXhsUrlFromText(clip);
        if (!extracted) return;
        lastAutoFilledClipRef.current = clip;
        if (target === 'likes' && xhsCanClaimLikes) {
          setXhsLikeUrlInput(clip);
          setXhsLikeFeedback({ kind: 'info', text: '已自动识别你刚复制的最新笔记链接，点下方按钮即可自动核验赞数' });
          return;
        }
        if (xhsCanSubmitNow) {
          if (xhsLatest?.noteUrl && extracted === xhsLatest.noteUrl) return;
          setXhsUrlInput(clip);
          setXhsFeedback({ kind: 'info', text: '已自动识别你刚复制的小红书链接，点下方按钮即可核验' });
        }
      }).catch(() => {});
    });
    return () => sub.remove();
  }, [notes, signedIn, xhsCanClaimLikes, xhsCanSubmitNow, xhsEnabled, xhsLatest?.noteUrl]);

  const disabled = blocked || busy || editing || !layoutWidth;
  const instructions = notes ? '3:4 干净封面 · 无二维码防限流，搭配真实观影截图效果更好'
    : !room ? (inviteCode ? '口令可去微信粘贴；电影票图扫码会引导下载并自动带入邀请码' : '电影票扫码可引导下载，创建房间后可发入房票')
      : !connected ? '正在恢复房间连接'
        : needsPassword ? '当前设备没有保存入房密码，请房主发票'
          : room.hasPassword ? '含入房密码与邀请码，复制口令去微信 / QQ 粘贴最方便' : '复制口令去微信粘贴，或存图发给好友扫码下载并进房';

  return (
    <View style={styles.panel}>
      <View style={styles.channels} accessibilityLabel="分享场景">
        {channels.map(option => {
          const isFriendReward = option.id === 'friend' && Boolean(rewardDays && rewardDays > 0);
          return (
            <TouchableOpacity key={option.id} testID={`profile-invite-channel-${option.id}`} accessibilityRole="button"
              accessibilityState={{ selected: channel === option.id, disabled: busy }} disabled={busy}
              onPress={() => { setEditing(false); setEditingXhsMovie(false); setChannel(option.id); }} activeOpacity={0.75}
              style={[styles.channel, channel === option.id && styles.activeChannel]}>
              <Text style={[styles.channelText, channel === option.id && styles.activeChannelText]}>
                {option.id === 'notes' ? xhsTabLabel : isFriendReward ? `发给好友 · 各得${rewardDays}天` : option.text}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {notes ? (
        <>
          {xhsEnabled && (
            <View testID="xhs-promo-card" style={styles.xhsHeaderCard}>
              <View style={styles.xhsHeader}>
                <View style={styles.xhsBadge}>
                  <Sparkles size={12.5} color="#FB7185" />
                  <Text style={styles.xhsBadgeText}>
                    {xhsHasLikeTiers ? (
                      <>
                        晒笔记领 VIP · 最高{' '}
                        <Text style={styles.xhsBadgeAccent}>{xhsMaxRewardDays} 天</Text>
                      </>
                    ) : xhsTwoStage ? (
                      <>
                        立得 <Text style={styles.xhsBadgeAccent}>{xhsInitialDays} 天</Text> · 留满 {xhsRecheckHours}h 再送{' '}
                        <Text style={styles.xhsBadgeAccent}>{xhsBonusDays} 天</Text>
                      </>
                    ) : (
                      <>
                        核验通过立得 <Text style={styles.xhsBadgeAccent}>{xhsRewardDays} 天 VIP</Text>
                      </>
                    )}
                  </Text>
                </View>
                <View style={styles.xhsCooldownPill}>
                  <Text style={styles.xhsCooldownText}>每 {xhsCooldownDays} 天 1 次</Text>
                </View>
              </View>

              {xhsHasLikeTiers ? (
                <View style={styles.xhsIntroList}>
                  <View style={styles.xhsIntroRow}>
                    <View style={[styles.xhsIntroDot, styles.xhsIntroDotBase]} />
                    <Text style={[styles.xhsIntroLine, styles.xhsIntroRowText]}>
                      {xhsTwoStage ? (
                        <>
                          晒笔记 <Text style={styles.xhsHighlightBase}>立得 {xhsInitialDays} 天</Text>
                          ，留满 {xhsRecheckHours}h 自动补 <Text style={styles.xhsHighlightBase}>{xhsBonusDays} 天</Text>
                        </>
                      ) : (
                        <>
                          晒真实观影笔记，保底领 <Text style={styles.xhsHighlightBase}>{xhsRewardDays} 天 VIP</Text>
                        </>
                      )}
                    </Text>
                  </View>
                  <View style={styles.xhsIntroRow}>
                    <View style={[styles.xhsIntroDot, styles.xhsIntroDotTop]} />
                    <Text style={[styles.xhsIntroLine, styles.xhsIntroRowText]}>
                      {xhsLikeWindowDays} 天内涨赞再贴链接自动补差，最高{' '}
                      <Text style={styles.xhsHighlightTop}>{xhsMaxRewardDays} 天 VIP</Text>
                    </Text>
                  </View>
                </View>
              ) : (
                <Text style={styles.xhsIntroLine}>
                  独立开发者用心打磨 · 晒一篇真实观影笔记，
                  {xhsTwoStage ? (
                    <>
                      <Text style={styles.xhsHighlightBase}>立得 {xhsInitialDays} 天</Text>
                      、留满 {xhsRecheckHours}h 自动补 <Text style={styles.xhsHighlightBase}>{xhsBonusDays} 天</Text>
                    </>
                  ) : (
                    <>
                      送你 <Text style={styles.xhsHighlightBase}>{xhsRewardDays} 天 VIP</Text> 致谢
                    </>
                  )}
                </Text>
              )}

              {xhsHasLikeTiers && (
                <View style={styles.xhsTierRow}>
                  {(() => {
                    const baseReached = xhsLatest?.status === 'approved';
                    const v = XHS_TIER_BASE_VISUAL;
                    return (
                      <View
                        style={[
                          styles.xhsTierChip,
                          { backgroundColor: v.bg, borderColor: baseReached ? '#34D399' : v.border },
                        ]}
                      >
                        <View style={[styles.xhsTierTag, { backgroundColor: v.tagBg }]}>
                          <Text style={[styles.xhsTierTagText, { color: v.tagColor }]}>
                            {baseReached ? '✓ 已领' : v.tag}
                          </Text>
                        </View>
                        <View style={styles.xhsTierValueRow}>
                          <Text style={[styles.xhsTierNum, { color: v.numberColor }]}>{xhsRewardDays}</Text>
                          <Text style={[styles.xhsTierUnit, { color: v.unitColor }]}>天</Text>
                        </View>
                        <Text style={[styles.xhsTierReq, { color: v.reqColor }]} numberOfLines={1}>
                          发帖留 {xhsRecheckHours}h
                        </Text>
                      </View>
                    );
                  })()}
                  {xhsLikeTiers.map((tier, idx) => {
                    const reached = xhsTotalEarnedDays >= tier.totalDays;
                    const v = getXhsLikeTierVisual(idx, xhsLikeTiers.length);
                    return (
                      <View
                        key={`${tier.minLikes}-${tier.totalDays}`}
                        style={[
                          styles.xhsTierChip,
                          {
                            backgroundColor: v.bg,
                            borderColor: reached ? '#34D399' : v.border,
                          },
                        ]}
                      >
                        <View style={[styles.xhsTierTag, { backgroundColor: reached ? 'rgba(16, 185, 129, 0.24)' : v.tagBg }]}>
                          <Text style={[styles.xhsTierTagText, { color: reached ? '#6EE7B7' : v.tagColor }]}>
                            {reached ? '✓ 已领' : v.tag}
                          </Text>
                        </View>
                        <View style={styles.xhsTierValueRow}>
                          <Text style={[styles.xhsTierPrefix, { color: v.unitColor }]}>共</Text>
                          <Text style={[styles.xhsTierNum, { color: v.numberColor }]}>{tier.totalDays}</Text>
                          <Text style={[styles.xhsTierUnit, { color: v.unitColor }]}>天</Text>
                        </View>
                        <Text style={[styles.xhsTierReq, { color: v.reqColor }]} numberOfLines={1}>
                          获赞 ≥ {tier.minLikes}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}

              {xhsPending ? (
                <View style={styles.xhsStateBox}>
                  <Clock3 size={16} color="#FBBF24" />
                  <Text style={styles.xhsStateText}>
                    {xhsTwoStage
                      ? `已收到你的笔记链接，正在人工复核。通过后立得 ${xhsInitialDays} 天 VIP，笔记保持公开满 ${xhsRecheckHours} 小时后自动再送 ${xhsBonusDays} 天。`
                      : `已收到你的笔记链接，正在人工复核，通过后 ${xhsRewardDays} 天 VIP 将自动到账。`}
                  </Text>
                </View>
              ) : xhsInCooldown && xhsNextEligibleAt ? (
                xhsLatest?.status === 'approved' && xhsLatest.bonusStatus === 'scheduled' ? (
                  <View style={styles.xhsStateBox}>
                    <Clock3 size={16} color="#FBBF24" />
                    <Text style={styles.xhsStateText}>
                      首日 {xhsLatest.initialDays ?? xhsInitialDays} 天 VIP 已到账！保持笔记公开，预计
                      {xhsLatest.recheckAfter ? ` ${formatShortDateTime(xhsLatest.recheckAfter)}` : `满 ${xhsRecheckHours} 小时后`}
                      自动复核并再送 {xhsLatest.bonusDays ?? xhsBonusDays} 天。
                    </Text>
                  </View>
                ) : xhsLatest?.status === 'approved' && xhsLatest.bonusStatus === 'manual' ? (
                  <View style={styles.xhsStateBox}>
                    <Clock3 size={16} color="#FBBF24" />
                    <Text style={styles.xhsStateText}>
                      首日 {xhsLatest.initialDays ?? xhsInitialDays} 天 VIP 已到账，剩余 {xhsLatest.bonusDays ?? xhsBonusDays} 天正在人工复核发放中，请继续保持笔记公开。
                    </Text>
                  </View>
                ) : xhsLatest?.status === 'approved' && xhsLatest.bonusStatus === 'forfeited' ? (
                  <View style={styles.xhsStateBox}>
                    <Clock3 size={16} color="#FBBF24" />
                    <Text style={styles.xhsStateText}>
                      首日 {xhsLatest.initialDays ?? xhsInitialDays} 天 VIP 已发放；满 {xhsRecheckHours} 小时复核时未检测到公开笔记，剩余 {xhsLatest.bonusDays ?? xhsBonusDays} 天未再发放。{formatDaysUntil(xhsNextEligibleAt)}可再次分享领取。
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.xhsStateBox, styles.xhsStateBoxSuccess]}>
                    <CheckCircle2 size={16} color="#A6DBBF" />
                    <Text style={styles.xhsStateText}>
                      本次已累计到账 {xhsTotalEarnedDays || (xhsLatest?.rewardDays ?? xhsRewardDays)} 天 VIP！{formatDaysUntil(xhsNextEligibleAt)}可再次发新笔记领取。
                    </Text>
                  </View>
                )
              ) : null}
            </View>
          )}

          {/* Secondary Like-Bonus Claim Card (within likeWindowDays after approval) */}
          {xhsEnabled && signedIn && (xhsCanClaimLikes || xhsLikeManual) && (
            <View testID="xhs-like-claim-card" style={styles.xhsLikeCard}>
              <View style={styles.xhsStepHeader}>
                <Text style={styles.xhsStepTitle}>冲赞补领 VIP</Text>
                <Text style={styles.xhsStepSub}>
                  {xhsLatest?.likeWindowEndsAt ? `${formatShortDate(xhsLatest.likeWindowEndsAt)}前有效` : `发帖 ${xhsLikeWindowDays} 天内有效`}
                </Text>
              </View>
              {xhsLikeManual ? (
                <View style={styles.xhsStateBox}>
                  <Clock3 size={16} color="#FBBF24" />
                  <Text style={styles.xhsStateText}>
                    已收到你提交的最新笔记链接，因小红书页面访问受限正在人工复核赞数，核实达标后对应天数将自动到账。
                  </Text>
                </View>
              ) : (
                <View style={styles.xhsForm}>
                  <Text style={styles.xhsMicroTip}>
                    {xhsNextLikeTier
                      ? `这篇笔记满 ${xhsNextLikeTier.minLikes} 赞即可再补 ${xhsNextLikeTier.totalDays - xhsTotalEarnedDays} 天（累计 ${xhsNextLikeTier.totalDays} 天）。去小红书打开原笔记点「分享 → 复制链接」，贴到下方即可自动核验赞数。`
                      : '去小红书打开原笔记点「分享 → 复制链接」，贴到下方自动核验赞数并补发差额 VIP。'}
                  </Text>
                  {xhsLatest?.likeCheckDetail && !xhsLikeFeedback && (
                    <Text style={styles.xhsInfoText}>上次核验：{xhsLatest.likeCheckDetail}</Text>
                  )}
                  <TouchableOpacity
                    testID="xhs-like-open-app"
                    accessibilityRole="button"
                    onPress={() => openXhsApp('likes')}
                    activeOpacity={0.8}
                    style={[styles.action, styles.secondary]}
                  >
                    <ExternalLink size={14} color="#FFC394" />
                    <Text style={styles.secondaryText}>打开小红书复制原笔记最新链接</Text>
                  </TouchableOpacity>
                  <View style={styles.xhsInputRow}>
                    <TextInput
                      testID="xhs-like-url-input"
                      accessibilityLabel="冲赞核验小红书最新分享链接"
                      value={xhsLikeUrlInput}
                      onChangeText={value => {
                        setXhsLikeUrlInput(value);
                        setXhsLikeFeedback(null);
                      }}
                      editable={!xhsLikeSubmitting}
                      placeholder="粘贴刚复制的原笔记最新分享链接"
                      placeholderTextColor="#7f7a85"
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={styles.xhsInput}
                    />
                    <Pressable
                      testID="xhs-like-paste-url"
                      accessibilityRole="button"
                      disabled={xhsLikeSubmitting}
                      onPress={() => void handlePasteXhsLikeUrl()}
                      style={({ pressed }) => [styles.xhsPasteBtn, pressed && { opacity: 0.7 }]}
                    >
                      <Copy size={12.5} color="#FFC394" />
                      <Text style={styles.xhsPasteBtnText}>粘贴</Text>
                    </Pressable>
                  </View>
                  <TouchableOpacity
                    testID="xhs-like-submit"
                    accessibilityRole="button"
                    disabled={xhsLikeSubmitting || !xhsLikeUrlInput.trim()}
                    onPress={() => void handleSubmitXhsLikes()}
                    activeOpacity={0.8}
                    style={[styles.action, styles.primary, (xhsLikeSubmitting || !xhsLikeUrlInput.trim()) && styles.disabled]}
                  >
                    <Text style={styles.primaryText}>
                      {xhsLikeSubmitting
                        ? '正在自动核验赞数…'
                        : xhsNextLikeTier
                          ? `立即核验赞数 · 最高再补 ${xhsMaxRewardDays - xhsTotalEarnedDays} 天`
                          : '立即核验赞数并补领 VIP'}
                    </Text>
                  </TouchableOpacity>
                  {xhsLikeFeedback && (
                    <Text
                      accessibilityLiveRegion="polite"
                      style={xhsLikeFeedback.kind === 'error' ? styles.xhsErrorText : xhsLikeFeedback.kind === 'success' ? styles.xhsSuccessText : styles.xhsInfoText}
                    >
                      {xhsLikeFeedback.text}
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}

          {/* Step 1: Prepare cover + caption */}
          <View style={styles.xhsStepCard}>
            <View style={styles.xhsStepHeader}>
              <Text style={styles.xhsStepTitle}>{xhsCanSubmitNow ? '1. 备好封面和配文' : '封面与配文'}</Text>
              <View style={styles.xhsSwitchGroup}>
                <Pressable
                  testID="xhs-next-theme"
                  accessibilityRole="button"
                  onPress={() => setXhsThemeIdx(idx => (idx + 1) % NOTES_COVER_THEMES.length)}
                  style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
                >
                  <RefreshCw size={11.5} color="#eeb499" />
                  <Text style={styles.switchCaptionText}>{currentXhsTheme.label}</Text>
                </Pressable>
                <Pressable
                  testID="xhs-next-caption"
                  accessibilityRole="button"
                  onPress={() => {
                    setXhsTemplateIdx(idx => (idx + 1) % XHS_TEMPLATES.length);
                    setXhsVariantSeed(seed => seed + 13);
                    setXhsTitleCopied(false);
                    if (!xhsCustomMovie.trim() && !activeMovieTitle) {
                      setXhsSampleMovieIdx(idx => (idx + 1) % XHS_SAMPLE_MOVIES.length);
                    }
                  }}
                  style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
                >
                  <RefreshCw size={11.5} color="#eeb499" />
                  <Text style={styles.switchCaptionText}>换主题</Text>
                </Pressable>
                <Pressable
                  testID="xhs-edit-movie"
                  accessibilityRole="button"
                  onPress={() => setEditingXhsMovie(value => !value)}
                  style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.switchCaptionText}>
                    {editingXhsMovie ? '完成' : effectiveXhsMovie ? '改片名' : '写片名'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View testID="profile-invite-artwork" style={styles.xhsStage} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
              {layoutWidth > 0 && (
                <View style={[styles.preview, ios && { width, height: width / aspectRatio }]}>
                  <View style={ios ? [styles.iosArtwork, { width: captureWidth, height: captureWidth / aspectRatio,
                    transform: [{ scale: width / captureWidth }] }] : undefined}>
                    <InviteArtwork
                      rewardDays={rewardDays}
                      artworkRef={artwork}
                      channel="notes"
                      width={ios ? captureWidth : width}
                      title={movie}
                      episode={episode}
                      note={note.trim() || defaultNote}
                      notesTheme={currentXhsTheme.id}
                      notesTag={currentXhsTemplate.tag}
                      notesHeadline={currentXhsTemplate.headline}
                      notesSubtitle={notesSubtitle}
                      notesPoints={currentXhsTemplate.points}
                      notesPrompt={currentXhsTemplate.prompt}
                      notesVariant={xhsVariantSeed}
                    />
                  </View>
                </View>
              )}
            </View>

            {editingXhsMovie && (
              <TextInput
                testID="xhs-custom-movie-input"
                accessibilityLabel="自定义片名防撞图"
                autoFocus
                value={xhsCustomMovie}
                onChangeText={setXhsCustomMovie}
                onSubmitEditing={() => setEditingXhsMovie(false)}
                maxLength={18}
                returnKeyType="done"
                placeholder={activeMovieTitle ? `当前片名：${activeMovieTitle}（可改写）` : `当前推荐：${sampleMovieTitle}（点此改写）`}
                placeholderTextColor="#867f8c"
                style={styles.xhsCustomMovieInput}
              />
            )}

            <View style={styles.xhsCaptionInner}>
              <View style={styles.xhsCaptionHead}>
                <Text style={styles.xhsCaptionTag}>参考文案 · {currentXhsTemplate.label}</Text>
                <View style={styles.xhsCaptionMetaRight}>
                  <Pressable
                    testID="xhs-reroll-variant"
                    accessibilityRole="button"
                    onPress={() => {
                      setXhsVariantSeed(seed => seed + 17);
                      setXhsTitleCopied(false);
                    }}
                    style={({ pressed }) => [styles.xhsMiniAction, pressed && { opacity: 0.7 }]}
                  >
                    <RefreshCw size={10.5} color="#eeb499" />
                    <Text style={styles.xhsMiniActionText}>换种说法</Text>
                  </Pressable>
                  <Text style={styles.xhsCaptionIndex}>{(xhsTemplateIdx % XHS_TEMPLATES.length) + 1}/{XHS_TEMPLATES.length}</Text>
                </View>
              </View>

              <View style={styles.xhsFieldBox}>
                <View style={styles.xhsFieldHead}>
                  <Text style={styles.xhsFieldLabel}>① 标题（填小红书标题栏）</Text>
                  <Pressable
                    testID="xhs-copy-title"
                    accessibilityRole="button"
                    onPress={() => void handleCopyXhsTitle()}
                    style={({ pressed }) => [
                      styles.xhsCopyTitleBtn,
                      xhsTitleCopied && styles.xhsCopyTitleBtnDone,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Copy size={11} color={xhsTitleCopied ? '#6EE7B7' : '#FFC394'} />
                    <Text style={[styles.xhsCopyTitleText, xhsTitleCopied && styles.xhsCopyTitleTextDone]}>
                      {xhsTitleCopied ? '已复制标题' : '复制标题'}
                    </Text>
                  </Pressable>
                </View>
                <Text style={styles.captionTitle} selectable>{currentXhsTitle}</Text>
              </View>

              <View style={styles.xhsFieldDivider} />

              <View style={styles.xhsFieldBox}>
                <Text style={styles.xhsFieldLabel}>② 正文（填小红书正文栏）</Text>
                <Text style={styles.captionBody} selectable>{currentXhsBody}</Text>
              </View>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                testID="profile-copy-invite"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void sendInvite('copy-text')}
                activeOpacity={0.75}
                style={[styles.action, styles.primary, busy && styles.disabled]}
              >
                <Copy size={15} color="#301b13" />
                <Text style={styles.primaryText}>{action === 'copy-text' ? '复制中…' : '复制正文'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="profile-save-invite"
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => void sendInvite('save')}
                activeOpacity={0.75}
                style={[styles.action, styles.secondary, disabled && styles.disabled]}
              >
                <Download size={15} color="#eee6e3" />
                <Text style={styles.secondaryText}>{action === 'save' ? '保存中…' : '存封面并复制正文'}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.xhsTipBox}>
              <Text style={styles.xhsMicroTip}>
                涨赞防限流：标题和正文请分开粘贴；把你们看电影/连麦/放烟花的实拍或截屏放首图（本封面放第 2 张）更容易冲 30 赞；正文别写网址或下载链接，有人问再在评论区自然回复。
              </Text>
            </View>
          </View>

          {/* Step 2: Jump directly to Xiaohongshu */}
          {xhsEnabled && (
            <View style={styles.xhsStepCard}>
              <View style={styles.xhsStepHeader}>
                <Text style={styles.xhsStepTitle}>{xhsCanSubmitNow ? '2. 去小红书发公开笔记' : '去小红书分享'}</Text>
                <Pressable onPress={openOfficialXhs} style={({ pressed }) => [styles.xhsOfficialMini, pressed && { opacity: 0.7 }]}>
                  <Text style={styles.xhsOfficialMiniText}>官方号 @{VIP_XHS_NICKNAME}</Text>
                  <ExternalLink size={11.5} color="#eeb499" />
                </Pressable>
              </View>
              <TouchableOpacity
                testID="xhs-open-app"
                accessibilityRole="button"
                onPress={() => openXhsApp('post')}
                activeOpacity={0.8}
                style={[styles.action, styles.xhsOpenBtn]}
              >
                <ExternalLink size={15} color="#ffffff" />
                <Text style={styles.xhsOpenBtnText}>打开小红书去发布</Text>
              </TouchableOpacity>
              <Text style={styles.xhsMicroTip}>
                设为公开笔记，发完点「分享 → 复制链接」切回本页，会自动识别链接
              </Text>
            </View>
          )}

          {/* Step 3: Paste / auto-filled link to claim */}
          {xhsCanSubmitNow && (
            <View style={styles.xhsStepCard}>
              <View style={styles.xhsStepHeader}>
                <Text style={styles.xhsStepTitle}>3. 粘贴链接领会员</Text>
                {xhsTwoStage && (
                  <Text style={styles.xhsStepSub}>立得 {xhsInitialDays} 天 · 留满 {xhsRecheckHours}h 自动再送 {xhsBonusDays} 天</Text>
                )}
              </View>
              {!signedIn ? (
                <TouchableOpacity testID="xhs-login-cta" accessibilityRole="button" onPress={onLogin} activeOpacity={0.8}
                  style={[styles.action, styles.primary]}>
                  <Text style={styles.primaryText}>
                    {xhsTwoStage ? `登录后提交领 ${xhsRewardDays} 天 VIP（立得 ${xhsInitialDays} 天）` : `登录后提交链接领 ${xhsRewardDays} 天 VIP`}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.xhsForm}>
                  {xhsLatest?.status === 'rejected' && !!xhsLatest.rejectReason && (
                    <Text style={styles.xhsErrorText}>上次未通过：{xhsLatest.rejectReason}（调整后可重新提交）</Text>
                  )}
                  <View style={styles.xhsInputRow}>
                    <TextInput
                      testID="xhs-note-url-input"
                      accessibilityLabel="小红书笔记分享链接"
                      value={xhsUrlInput}
                      onChangeText={value => {
                        setXhsUrlInput(value);
                        setXhsFeedback(null);
                      }}
                      editable={!xhsSubmitting}
                      placeholder="粘贴小红书复制的整段分享内容"
                      placeholderTextColor="#7f7a85"
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={styles.xhsInput}
                    />
                    <Pressable
                      testID="xhs-paste-url"
                      accessibilityRole="button"
                      disabled={xhsSubmitting}
                      onPress={() => void handlePasteXhsUrl()}
                      style={({ pressed }) => [styles.xhsPasteBtn, pressed && { opacity: 0.7 }]}
                    >
                      <Copy size={12.5} color="#FFC394" />
                      <Text style={styles.xhsPasteBtnText}>粘贴</Text>
                    </Pressable>
                  </View>
                  <TouchableOpacity
                    testID="xhs-submit-note"
                    accessibilityRole="button"
                    disabled={xhsSubmitting || !xhsUrlInput.trim()}
                    onPress={() => void handleSubmitXhs()}
                    activeOpacity={0.8}
                    style={[styles.action, styles.primary, (xhsSubmitting || !xhsUrlInput.trim()) && styles.disabled]}
                  >
                    <Text style={styles.primaryText}>
                      {xhsSubmitting
                        ? '正在自动核验…'
                        : xhsTwoStage
                          ? `立即核验 · 立得 ${xhsInitialDays} 天 VIP`
                          : `立即核验并领 ${xhsRewardDays} 天 VIP`}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {xhsFeedback && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={xhsFeedback.kind === 'error' ? styles.xhsErrorText : xhsFeedback.kind === 'success' ? styles.xhsSuccessText : styles.xhsInfoText}
                >
                  {xhsFeedback.text}
                </Text>
              )}
            </View>
          )}
        </>
      ) : (
        <>
          {friendHeader}
          <View testID="profile-invite-artwork" style={styles.stage} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
            {layoutWidth > 0 && (
              <View style={[styles.preview, ios && { width, height: width / aspectRatio }]}>
                <View style={ios ? [styles.iosArtwork, { width: captureWidth, height: captureWidth / aspectRatio,
                  transform: [{ scale: width / captureWidth }] }] : undefined}>
                  <InviteArtwork rewardDays={rewardDays} artworkRef={artwork} channel={channel} width={ios ? captureWidth : width} title={movie}
                    episode={episode} note={note.trim() || defaultNote} link={link} roomId={friend ? room?.id : undefined}
                    inviteCode={shortInviteCode} />
                </View>
              </View>
            )}
          </View>

          <View style={styles.previewDetails}>
            <Text style={styles.hint}>{instructions}</Text>
            {friend && (
              <TouchableOpacity testID="profile-invite-edit-note" accessibilityRole="button" disabled={busy}
                onPress={() => setEditing(value => !value)} style={styles.editNote}>
                <Text style={styles.linkText}>{editing ? '完成' : '改留言'}</Text>
              </TouchableOpacity>
            )}
          </View>
          {editing && (
            <TextInput testID="profile-invite-note" accessibilityLabel="写给好友的留言" autoFocus maxLength={21}
              returnKeyType="done" onSubmitEditing={() => setEditing(false)} style={styles.noteInput}
              placeholder="写给好友的留言" placeholderTextColor="#aaa1ad" value={note} onChangeText={setNote} />
          )}

          <View style={styles.actions}>
            <TouchableOpacity
              testID="profile-copy-invite"
              accessibilityRole="button"
              accessibilityState={{ disabled: blocked || busy || editing }}
              disabled={blocked || busy || editing}
              onPress={() => void sendInvite('copy-text')}
              activeOpacity={0.75}
              style={[styles.action, styles.primary, (blocked || busy || editing) && styles.disabled]}
            >
              <Copy size={16} color="#301b13" />
              <Text style={styles.primaryText}>{action === 'copy-text' ? '正在复制…' : '复制邀请口令'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="profile-save-invite"
              accessibilityRole="button"
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() => void sendInvite('save')}
              activeOpacity={0.75}
              style={[styles.action, styles.secondary, disabled && styles.disabled]}
            >
              <Download size={16} color="#eee6e3" />
              <Text style={styles.secondaryText}>{action === 'save' ? '正在保存…' : '存电影票图'}</Text>
            </TouchableOpacity>
          </View>

          {!room && onCreateRoom && (
            <TouchableOpacity testID="profile-create-invite-room" accessibilityRole="button" disabled={busy}
              onPress={onCreateRoom} activeOpacity={0.75} style={styles.createRoom}>
              <PlusCircle size={17} color="#f6af85" />
              <Text style={styles.createRoomText}>创建房间后发入房票</Text>
              <ChevronRight size={16} color="#c09a8d" />
            </TouchableOpacity>
          )}

          <View style={styles.textActions}>
            <TouchableOpacity testID="profile-copy-invite-image" accessibilityRole="button" disabled={disabled}
              onPress={() => void sendInvite('copy-image')} style={styles.textAction}>
              <ImageIcon size={14} color="#eeb499" />
              <Text style={styles.linkText}>复制图片</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="profile-share-invite" accessibilityRole="button" disabled={disabled}
              onPress={() => void sendInvite('share')} style={styles.textAction}>
              <Share2 size={14} color="#eeb499" />
              <Text style={styles.linkText}>{action === 'share' ? '准备中…' : '系统分享图片'}</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', marginTop: 12, minHeight: 74, borderRadius: 16, overflow: 'hidden', backgroundColor: '#f2e4cf' },
  cardCopy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 15 },
  cardTitle: { color: '#2e201e', fontSize: 16, fontWeight: '700' },
  cardAction: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardSubtitle: { color: '#653a31', fontSize: 11.5, fontWeight: '600', flexShrink: 1 },
  cardStub: { width: 82, backgroundColor: '#342632', alignItems: 'center', justifyContent: 'center' },
  cardNotch: { backgroundColor: APP_BACKGROUND, borderRadius: 8, position: 'absolute', left: -7, width: 14, height: 14 },
  topNotch: { top: -7 },
  bottomNotch: { bottom: -7 },
  panel: { gap: 10, paddingBottom: 12 },
  channels: { flexDirection: 'row', gap: 4, padding: 4, backgroundColor: '#1a1a23', borderRadius: 12 },
  channel: { flex: 1, minHeight: 42, minWidth: 0, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4, borderRadius: 9 },
  activeChannel: {
    backgroundColor: '#3f252a',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 171, 120, 0.36)',
  },
  channelText: { color: '#bcb1bf', fontSize: 12.5, textAlign: 'center' },
  activeChannelText: { color: '#ffe5d0', fontWeight: '700' },
  xhsHeaderCard: {
    backgroundColor: '#19151e',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.28)',
    padding: 12,
    gap: 9,
  },
  xhsIntroList: { gap: 5 },
  xhsIntroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  xhsIntroDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 6.5, flexShrink: 0 },
  xhsIntroDotBase: { backgroundColor: '#34D399' },
  xhsIntroDotTop: { backgroundColor: '#FACC15' },
  xhsIntroLine: { color: '#d7cfd9', fontSize: 12.5, lineHeight: 18 },
  xhsIntroRowText: { flex: 1 },
  xhsHighlightBase: { color: '#6EE7B7', fontWeight: '800' },
  xhsHighlightTop: { color: '#FDE047', fontWeight: '800' },
  xhsTierRow: { flexDirection: 'row', gap: 8 },
  xhsTierChip: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 4,
  },
  xhsTierTag: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  xhsTierTagText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.2 },
  xhsTierValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 1.5,
  },
  xhsTierPrefix: { fontSize: 11, fontWeight: '600' },
  xhsTierNum: {
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  xhsTierUnit: { fontSize: 11, fontWeight: '700' },
  xhsTierReq: { fontSize: 10.5, fontWeight: '600', opacity: 0.92 },
  xhsLikeCard: {
    backgroundColor: '#1b1822',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 195, 148, 0.32)',
    padding: 12,
    gap: 9,
  },
  xhsStepCard: {
    backgroundColor: '#17171e',
    borderColor: '#2a2834',
    borderWidth: 1,
    borderRadius: 15,
    padding: 12,
    gap: 10,
  },
  xhsStepHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  xhsStepTitle: { color: '#fff3e8', fontSize: 13.5, fontWeight: '700' },
  xhsStepSub: { color: '#eeb499', fontSize: 11, fontWeight: '600' },
  xhsSwitchGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  xhsStage: { minHeight: 80, alignItems: 'center', paddingVertical: 4 },
  xhsCustomMovieInput: {
    minHeight: 40,
    color: '#fff3e8',
    backgroundColor: '#121118',
    borderColor: 'rgba(255, 195, 148, 0.22)',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    fontSize: 12.5,
  },
  xhsCaptionInner: {
    backgroundColor: '#121118',
    borderColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 11,
    padding: 10,
    gap: 6,
  },
  xhsCaptionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  xhsCaptionTag: { color: '#eeb499', fontSize: 11, fontWeight: '600' },
  xhsCaptionMetaRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  xhsMiniAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(238, 180, 153, 0.1)',
  },
  xhsMiniActionText: { color: '#eeb499', fontSize: 10.5, fontWeight: '600' },
  xhsCaptionIndex: { color: '#867f8c', fontSize: 11, fontVariant: ['tabular-nums'] },
  xhsFieldBox: { gap: 5 },
  xhsFieldHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  xhsFieldLabel: { color: '#9c93a3', fontSize: 11, fontWeight: '600' },
  xhsCopyTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.34)',
  },
  xhsCopyTitleBtnDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.42)',
  },
  xhsCopyTitleText: { color: '#FFC394', fontSize: 11, fontWeight: '700' },
  xhsCopyTitleTextDone: { color: '#6EE7B7' },
  xhsFieldDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 2 },
  captionTitle: { color: '#fff3e8', fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  xhsTipBox: {
    backgroundColor: 'rgba(255, 195, 148, 0.08)',
    borderColor: 'rgba(255, 195, 148, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  xhsMicroTip: { color: '#bfb4c2', fontSize: 11.5, lineHeight: 17 },
  xhsOfficialMini: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  xhsOfficialMiniText: { color: '#eeb499', fontSize: 11.5, fontWeight: '600' },
  xhsOpenBtn: { backgroundColor: '#e23b53' },
  xhsOpenBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  xhsHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  xhsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 113, 133, 0.44)',
  },
  xhsBadgeText: { color: '#FFE4E6', fontSize: 11.5, fontWeight: '700', flexShrink: 1 },
  xhsBadgeAccent: { color: '#FDE047', fontWeight: '800' },
  xhsCooldownPill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  xhsCooldownText: { color: '#b4aab9', fontSize: 10.5, fontWeight: '600' },
  xhsForm: { gap: 8 },
  xhsInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  xhsInput: {
    flex: 1,
    minHeight: 44,
    color: '#fff',
    backgroundColor: '#131218',
    borderColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    fontSize: 13,
  },
  xhsPasteBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
  },
  xhsPasteBtnText: { color: '#FFC394', fontSize: 12.5, fontWeight: '600' },
  xhsStateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 11,
    backgroundColor: 'rgba(251, 191, 36, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 191, 36, 0.25)',
  },
  xhsStateBoxSuccess: {
    backgroundColor: 'rgba(166, 219, 191, 0.12)',
    borderColor: 'rgba(166, 219, 191, 0.28)',
  },
  xhsStateText: { flex: 1, color: '#eee6e3', fontSize: 12, lineHeight: 18 },
  xhsErrorText: { color: '#fda4af', fontSize: 12, lineHeight: 18 },
  xhsSuccessText: { color: '#A6DBBF', fontSize: 12, lineHeight: 18, fontWeight: '600' },
  xhsInfoText: { color: '#fcd34d', fontSize: 12, lineHeight: 18 },
  switchCaptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(238, 180, 153, 0.12)',
  },
  switchCaptionText: { color: '#eeb499', fontSize: 12, fontWeight: '600' },
  captionBody: { color: '#d4cdd6', fontSize: 12.5, lineHeight: 19 },
  stage: { minHeight: 80, backgroundColor: '#17171e', borderColor: '#2a2834', borderWidth: 1,
    borderRadius: 16, paddingVertical: 12, alignItems: 'center' },
  preview: { borderRadius: 10, overflow: 'hidden' },
  iosArtwork: { position: 'absolute', top: 0, left: 0, transformOrigin: 'top left' },
  previewDetails: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 30 },
  hint: { color: '#b9aebd', fontSize: 12, lineHeight: 18, flex: 1, minWidth: 0 },
  editNote: { minHeight: 38, paddingLeft: 6, justifyContent: 'center' },
  noteInput: { minHeight: 44, color: '#f7e4db', backgroundColor: '#23202a', borderColor: '#54424a',
    borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, fontSize: 15 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 46, padding: 8, borderRadius: 11 },
  primary: { backgroundColor: '#ffab78' },
  primaryText: { color: '#301b13', fontSize: 13.5, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  secondary: { backgroundColor: '#25222d', borderColor: '#38323e', borderWidth: 1 },
  secondaryText: { color: '#eee6e3', fontSize: 13.5, fontWeight: '600', flexShrink: 1 },
  textActions: { flexDirection: 'row', justifyContent: 'space-around', gap: 8, flexWrap: 'wrap' },
  textAction: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 6, gap: 5 },
  linkText: { color: '#eeb499', fontSize: 12.5, flexShrink: 1 },
  createRoom: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 9,
    paddingHorizontal: 12, backgroundColor: '#221c23', borderRadius: 10 },
  createRoomText: { flex: 1, color: '#eee6e3', fontSize: 13, fontWeight: '600' },
  disabled: { opacity: 0.45 },
});
