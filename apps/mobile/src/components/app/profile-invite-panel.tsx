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
  title: string;
  buildBody: (movie: string) => string;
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
] as const;

const GENERIC_PAGE_TITLE_PATTERN = /^(?:首页|主页|发现|推荐|搜索|登录|注册|设置|历史|片单|异起看|影视内容|当前视频|正在播放|播放页|全部|电影|电视剧|综艺|动漫|番剧|短剧|loading|about:blank|new tab|untitled|bilibili|哔哩哔哩|腾讯视频|爱奇艺|优酷|芒果tv).*$/i;

function sanitizeRoomMovieTitle(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/_哔哩哔哩_bilibili.*$/i, '')
    .replace(/[_-]\s*(?:腾讯视频|优酷|爱奇艺|芒果TV|咪咕视频).*$/i, '')
    .replace(/【[^】]*】|\[[^\]]*\]/g, '')
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 24) return '';
  if (/^https?:\/\//i.test(cleaned) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(cleaned)) return '';
  if (GENERIC_PAGE_TITLE_PATTERN.test(cleaned)) return '';
  return cleaned;
}

function formatBookTitle(raw: string): string {
  const clean = raw.trim().replace(/^[《「『"']+|[》」』"']+$/g, '');
  return clean ? `《${clean}》` : '';
}

// Authentic, discussion-driven templates (no promotional buzzwords) to avoid Xiaohongshu shadowbans
// and deduplication penalties. Every title matches SCENE_KEYWORD_PATTERN for fast author_share verification.
const XHS_TEMPLATES: readonly XhsTemplate[] = [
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
    title: '异地一起看电影，终于放弃共享屏幕了',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `和对象异地快一年，以前周末一起看电影都是开会议共享屏幕，不是画质糊成马赛克，就是声音慢半拍，吐槽一句得等三秒。\n\n前阵子换成了异起看${m ? `，今晚刚一起刷完${m}` : ''}。其实界面挺素的，好在打开没有一堆开屏弹窗，进度条谁暂停都能自动对齐，也不用把画面糊着共享过去，开麦聊天顺手很多。\n\n不强推，如果现在用的顺手就别折腾；但要是也被共享屏幕画质劝退过，可以试试。\n\n你们异地平时还有啥不卡顿的看片办法？\n#异地恋日常 #异地一起看电影 #情侣日常 #异起看`;
    },
  },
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
    title: '片荒了！求适合异地一起看的高分电影',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `周末晚上又到了和对象固定看片时间，翻了半天不知道看啥了😭\n\n${m ? `刚用异起看同步刷完${m}，边看边开麦吐槽太上头了，现在急需下一部接档！` : '平时我们俩是用异起看同步进度条、开着麦边看边吐槽，所以特别喜欢那种有讨论度、或者节奏轻快不会看困的片子。'}\n\n偏好：悬疑反转 / 轻松喜剧 / 治愈系都可以，别太虐就行！\n\n大家和对象或者搭子一起看电影，有没有哪部是一起看完念念不忘的？评论区抄作业🙏\n#高分电影推荐 #周末看什么 #异地一起看电影 #异起看`;
    },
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
    title: '和异地搭子追剧，终于告别倒数321了',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `笑死，以前和异地好朋友追剧，每次开场都要语音里大喊「3、2、1、点！」，中间谁去拿个外卖或者回条消息，进度条就彻底错开，还得互相报「你现在到几分几秒了」😂\n\n${m ? `这周追${m}` : '最近追新剧'}实在受不了，换了异起看开房间，谁按暂停快进两边直接同步，还能顺手发弹幕吐槽，终于不用当人形对表器了。\n\n顺便问下大家最近都在和搭子追哪部下饭剧？\n#追剧搭子 #一起追剧 #好剧分享 #异起看`;
    },
  },
  {
    id: 'ldr-ritual',
    label: '异地仪式感',
    tag: '异地日记',
    headline: ['异地恋最好的', '睡前仪式感'],
    subtitle: '隔着屏幕也像窝在沙发里',
    points: [
      '晚上十点半，各自洗完澡窝进被窝',
      '选一部不烧脑的片子，开着麦慢慢看',
      '哪怕不说话，知道对面在同步就踏实',
    ],
    prompt: '你们异地晚上视频一般都在干嘛？',
    title: '异地恋晚上不冷场，全靠睡前一起看电影',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `异地久了真的会遇到「每天打视频但不知道聊啥」的阶段，互相干瞪眼又舍不得挂电话。\n\n后来我们俩定了个小习惯：每周抽两三个晚上不硬聊，各自洗完澡钻进被窝，在异起看里开个小房间同步放部片${m ? `（今晚看的是${m}）` : ''}。想吐槽就开麦说两句，累了就安静听着片子声音，看完刚好互道晚安。\n\n其实陪伴不一定非要一直找话题，隔着屏幕同步做一件小事就已经很治愈了。\n\n你们异地晚上打视频一般都会一起干嘛呀？\n#异地恋 #恋爱日常 #睡前仪式感 #异起看`;
    },
  },
  {
    id: 'cross-device',
    label: '跨设备体验',
    tag: '跨端实测',
    headline: ['我用电脑', 'TA用手机一起看'],
    subtitle: '不用迁就同一台设备',
    points: [
      '我在书桌用电脑大屏，TA躺床上刷手机',
      '苹果安卓电脑都能进同一个房间',
      '不用提前传几个G的本地大文件',
    ],
    prompt: '跨设备同步追剧真的省心很多',
    title: '一个用电脑一个用手机，异地也能同步追剧',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `之前找过好几个同步看片的小工具，不是只支持手机，就是得先把几个 G 的电影传给对方，麻烦到直接放弃。\n\n我和对象一个习惯躺床上用手机、一个喜欢坐书桌前用电脑大屏，最近用异起看发现手机和电脑可以直接进同一个房间同步看${m ? `，刚用它一起刷完${m}` : ''}，苹果安卓也能互通，不用互相迁就设备这点真的省心。\n\n不过提前说好，各自网络稳一点体验更好。有和我一样跨设备追剧的吗？\n#异地一起看电影 #同步追剧 #数码生活 #异起看`;
    },
  },
  {
    id: 'late-night-chill',
    label: '周五夜场',
    tag: '周五夜场',
    headline: ['周五晚上的', '云端小影院'],
    subtitle: '各自备好零食，隔空看场老片',
    points: [
      '关掉大灯，点一份喜欢的宵夜',
      '约上远方的朋友重温一部老电影',
      '看完刚好十二点，一周班味散光了',
    ],
    prompt: '周五晚上你最想重温哪部老电影？',
    title: '周五下班不社交，和异地朋友隔空看电影',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `上了一周班周五晚上真的只想躺平，又不想一个人发呆。\n\n今晚和在另一个城市的好朋友各自点了宵夜，窝在被窝里用异起看同步放了部${m || '想重温很久的老片'}，一边吃一边连麦唠嗑，班味瞬间散了一半。\n\n哪怕不在同一座城市，每周能这样隔空约一场电影，也挺像以前住在同一个宿舍的时候。\n\n周五晚上大家一般都怎么放松呀？\n#周末日常 #下班后的松弛感 #一起看电影 #异起看`;
    },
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
    title: '你们和对象一起看电影，能接受边看边聊吗',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `昨晚和对象用异起看同步看片${m ? `（看的${m}）` : ''}，差点笑死在麦里——我是那种看到离谱剧情必须立刻暂停吐槽十句的人，结果对象是「别打断先让我看完这段」的沉浸派😂\n\n好在同步暂停不用重新对进度，不然每次我一按暂停他那边都演完下一集了。\n\n好奇问一下大家：和对象或者朋友一起看电影，你们是「边看边吐槽才开心」，还是「必须安安静静看完再复盘」？\n#情侣相处 #观影习惯 #异地恋日常 #异起看`;
    },
  },
  {
    id: 'ldr-security',
    label: '陪伴安全感',
    tag: '异地安全感',
    headline: ['异地恋最大的', '安全感是陪伴'],
    subtitle: '把时间花在一起，才不容易内耗',
    points: [
      '少一点胡思乱想，多一点一起做的事',
      '连着麦同步追剧，看累了玩两把小游戏',
      '不用刻意找话题，知道你在就很踏实',
    ],
    prompt: '你们异地恋最靠什么维持安全感？',
    title: '异地恋不内耗，靠的是一起追剧和陪伴',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `谈了异地才明白，异地恋最重要的其实不是每天发多少句「在干嘛」，而是实实在在的时间陪伴。最大的安全感，往往就是知道晚上的这段时间你们是留给彼此的。\n\n我们俩平时下班各自忙完，就会开着异起看连上麦，一起同步追剧${m ? `（最近在追${m}）` : ''}，有时候看累了或者不想挑片，就在里面顺手玩两把双人小游戏。\n\n哪怕隔着几百公里，这种一起笑、一起吐槽的参与感，真的比干巴巴打字强太多，两个人感情反而越来越牢固。\n\n你们异地平时都靠什么攒安全感呀？\n#异地恋 #恋爱安全感 #异地恋日常 #异起看`;
    },
  },
  {
    id: 'ldr-games-drama',
    label: '追剧+小游戏',
    tag: '异地约会',
    headline: ['异地打视频', '再也不怕冷场了'],
    subtitle: '线上连麦追剧 + 双人小游戏',
    points: [
      '干聊半小时没话题？直接开房间追剧',
      '看完一集还不困，顺手来两局小游戏',
      '把线上时间过成真正的双人约会',
    ],
    prompt: '异地恋晚上约会你们还有啥玩法？',
    title: '异地恋约会指南：线上一起追剧玩小游戏',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `异地恋最怕的其实不是距离，是两个人想腻在一起，打开视频却只剩「吃饭了吗」「今天累不累」，聊着聊着就冷场了。\n\n后来发现，异地也要有「线上约会」的内容才行！我们现在经常晚上在异起看里连着麦，先同步看一集剧或电影${m ? `（刚看完${m}）` : ''}，看完了不困就在里面一起玩玩双人小游戏，经常笑到停不下来。\n\n虽然暂时见不到面，但每周有固定一起疯、一起放松的时间，真的能很真实地感受到彼此就在身边。\n\n大家异地恋线上约会一般都玩些什么呀？求分享！\n#异地恋约会 #情侣日常 #异地一起看电影 #异起看`;
    },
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
    title: '异地恋怎么越处越稳？一起看剧真的管用',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `异地久了越来越觉得，维系感情靠的不是查岗和嘴上的情话，而是「哪怕不在一座城市，我们依然有很多一起做过的小事」。\n\n比起各自刷手机各忙各的，我们现在更喜欢晚上约好时间在异起看碰头：连着麦一起追追剧${m ? `（比如刚一起看的${m}）` : ''}，周末有空再一起玩玩小游戏，把碎片时间变成真正属于两个人的共同回忆。\n\n那种「你一直在我身边陪着我」的踏实感，真的会让感情稳固很多。祝刷到的所有异地恋都能早日见面！\n#异地恋保鲜 #情侣相处 #恋爱日常 #异起看`;
    },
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
    title: '受够开屏弹窗，换了个干净的同步观影软件',
    buildBody: movie => {
      const m = formatBookTitle(movie);
      return `本来以前用的同步看片软件也凑合，真正让我换掉的，是每次想和对象看会儿剧，一打开先关两层开屏广告，稍微手抖还跳转商城，好心情瞬间没一半。\n\n后来朋友推荐试了异起看，头两天还觉得界面太素了，用了一周反而真香——没有乱七八糟的弹窗和社交广场，进房间同步看片${m ? `（最近在追${m}）` : ''}、开麦聊天，干干净净的。\n\n我现在对小工具的要求真的越来越低了，不卡、不吵、别弹广告就行。\n#同步观影 #异地恋日常 #真实体验 #异起看`;
    },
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
  const currentXhsBody = currentXhsTemplate.buildBody(effectiveXhsMovie);
  const currentXhsCopyText = `${currentXhsTemplate.title}\n\n${currentXhsBody}`;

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
        notify(friend ? '邀请口令已复制，去微信 / QQ 粘贴发给好友' : '配文已复制（第 1 行可填标题），配真实截图发帖流量更好');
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
          notify('封面已存相册，配文已复制（建议把真实观影截图放首图）');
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
                    if (!xhsCustomMovie.trim() && !activeMovieTitle) {
                      setXhsSampleMovieIdx(idx => (idx + 1) % XHS_SAMPLE_MOVIES.length);
                    }
                  }}
                  style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
                >
                  <RefreshCw size={11.5} color="#eeb499" />
                  <Text style={styles.switchCaptionText}>换文案</Text>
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
                <Text style={styles.xhsCaptionTag}>参考脚本 · {currentXhsTemplate.label}</Text>
                <Text style={styles.xhsCaptionIndex}>{(xhsTemplateIdx % XHS_TEMPLATES.length) + 1}/{XHS_TEMPLATES.length}</Text>
              </View>
              <Text style={styles.captionTitle} selectable>{currentXhsTemplate.title}</Text>
              <Text style={styles.captionBody} selectable>{currentXhsBody}</Text>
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
                <Text style={styles.primaryText}>{action === 'copy-text' ? '复制中…' : '复制配文去发图'}</Text>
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
                <Text style={styles.secondaryText}>{action === 'save' ? '保存中…' : '存封面并复制'}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.xhsTipBox}>
              <Text style={styles.xhsMicroTip}>
                防限流技巧：首图优先发你们真实的同屏/连麦截图（本封面可放第 2 张或不用），顺手填片名、微调两句口吻更容易拿到自然赞{shortInviteCode ? `；评论区可留邀请码「${shortInviteCode}」` : ''}。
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
  xhsCaptionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  xhsCaptionTag: { color: '#eeb499', fontSize: 11, fontWeight: '600' },
  xhsCaptionIndex: { color: '#867f8c', fontSize: 11, fontVariant: ['tabular-nums'] },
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
