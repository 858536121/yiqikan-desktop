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
  VIP_XHS_LIKE_WINDOW_DAYS,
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
  type InviteChannel,
} from './invite-artwork';
import {
  buildXhsNoteCopy,
  sanitizeRoomMovieTitle,
  XHS_SCENES,
} from '../../utils/xhs-templates';

export { buildXhsNoteCopy, sanitizeRoomMovieTitle, XHS_SCENES };

const downloadUrl = `${PROD_WEB_URL}/#download`;
const defaultNote = '给你留了一个座位，今晚一起看？';
const defaultTitle = '今晚一起看';
const ios = Platform.OS === 'ios';
// UIKit renders at screen density and uses the SVG view's bounds to lay out the artwork.
const captureScale = ios ? 0.5 : 1;
const captureWidth = INVITE_ARTWORK_WIDTH * captureScale;

const friendFirstChannels = [
  { id: 'friend', text: '发给好友' },
  { id: 'notes', text: '小红书' },
] satisfies { id: InviteChannel; text: string }[];

const notesFirstChannels = [
  { id: 'notes', text: '小红书' },
  { id: 'friend', text: '发给好友' },
] satisfies { id: InviteChannel; text: string }[];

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
      ? `晒小红书免费领 VIP · 最高 ${xhsMaxRewardDays} 天`
      : xhsRewardDays
        ? `晒小红书免费领 ${xhsRewardDays} 天 VIP`
        : `邀好友一起看，各得 ${formatInviteReward(rewardDays)}`;
  const subtitle = vipEnabled
    ? hasXhsUpgrade
      ? `发笔记保底 ${xhsRewardDays} 天 · ${rewardDays ? `邀好友各得 ${rewardDays} 天` : '邀好友领 VIP'}`
      : xhsRewardDays
        ? `发笔记立得 ${xhsRewardDays} 天 · ${rewardDays ? `邀好友各得 ${rewardDays} 天` : '邀好友领 VIP'}`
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
  const xhsEnabled = Boolean(xhsPromo?.enabled);
  const [channel, setChannel] = useState<InviteChannel>(() => (xhsPromo?.enabled ? 'notes' : 'friend'));
  const userSwitchedChannelRef = useRef(false);
  const [note, setNote] = useState(defaultNote);
  const [editing, setEditing] = useState(false);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [action, setAction] = useState<InviteAction | null>(null);
  const [xhsSceneIdx, setXhsSceneIdx] = useState(() => Math.floor(Math.random() * XHS_SCENES.length));
  const [xhsVariantSeed, setXhsVariantSeed] = useState(() => Math.floor(Math.random() * 100000));
  const [xhsCopiedField, setXhsCopiedField] = useState<'title' | 'body' | null>(null);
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

  // Sync default tab with remote xhsPromo toggle (e.g. iOS/Android review mode disables xhsPromo remotely).
  useEffect(() => {
    if (!xhsEnabled) {
      setChannel('friend');
      return;
    }
    if (!userSwitchedChannelRef.current) {
      setChannel('notes');
    }
  }, [xhsEnabled]);

  const channels = xhsEnabled ? notesFirstChannels : friendFirstChannels;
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
  const previewHeight = 244;
  const aspectRatio = INVITE_ARTWORK_WIDTH / inviteArtworkHeight[channel];
  const width = Math.max(1, Math.min(Math.max(layoutWidth, 240) - 20, previewHeight * aspectRatio));
  const currentXhsScene = XHS_SCENES[xhsSceneIdx % XHS_SCENES.length];
  const activeMovieTitle = sanitizeRoomMovieTitle(room?.playback.media?.title) || sanitizeRoomMovieTitle(room?.playback.pageTitle);
  const currentXhsCopy = buildXhsNoteCopy(currentXhsScene, activeMovieTitle, xhsVariantSeed);
  const currentXhsTitle = currentXhsCopy.coverText;
  const currentXhsBody = currentXhsCopy.body;
  const currentXhsCopyText = `${currentXhsTitle}\n\n${currentXhsBody}`;

  const handleNextXhsScene = () => {
    const step = 1 + Math.floor(Math.random() * Math.max(1, XHS_SCENES.length - 1));
    setXhsSceneIdx(idx => (idx + step) % XHS_SCENES.length);
    setXhsVariantSeed(seed => seed + 17 + Math.floor(Math.random() * 53));
    setXhsCopiedField(null);
  };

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
            : '大字与正文已复制，可直接去小红书粘贴发布',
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
          await Clipboard.setStringAsync(currentXhsBody).catch(() => {});
          notify('极简大字图已存相册、短正文已复制，去小红书选图粘贴即可');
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

  const handleCopyXhsField = async (field: 'title' | 'body') => {
    try {
      await Clipboard.setStringAsync(field === 'title' ? currentXhsTitle : currentXhsBody);
      setXhsCopiedField(field);
      useRoomStore.getState().showToast(
        field === 'title'
          ? '封面大字已复制，去小红书点「+」→「写文字」粘贴即可'
          : '短正文已复制，去小红书「展开说说」粘贴即可',
      );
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

  const disabled = blocked || busy || editing || (friend && !layoutWidth);
  const instructions = notes ? '用小红书自带「写文字」自动出图或发实拍图，原生不撞图'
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
              onPress={() => { userSwitchedChannelRef.current = true; setEditing(false); setChannel(option.id); }} activeOpacity={0.75}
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

          {/* Step 1: Single-track native XHS "写文字" flow — zero extra choices */}
          <View style={styles.xhsStepCard}>
            <View style={styles.xhsStepHeader}>
              <View style={styles.xhsTitleGroup}>
                <Text style={styles.xhsStepTitle}>{xhsCanSubmitNow ? '1. 复制文案' : '参考文案'}</Text>
                <View style={styles.xhsSceneChip}>
                  <Text style={styles.xhsSceneChipText}>{currentXhsScene.label}</Text>
                </View>
              </View>
              <Pressable
                testID="xhs-next-caption"
                accessibilityRole="button"
                onPress={handleNextXhsScene}
                style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
              >
                <RefreshCw size={11.5} color="#FFC394" />
                <Text style={styles.switchCaptionText}>换一条</Text>
              </Pressable>
            </View>

            <View style={styles.xhsFlowStrip}>
              <View style={styles.xhsFlowItem}>
                <View style={styles.xhsFlowNumBox}>
                  <Text style={styles.xhsFlowNumText}>1</Text>
                </View>
                <Text style={styles.xhsFlowText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  「+」写文字贴封面
                </Text>
              </View>
              <ChevronRight size={12} color="#6d6575" style={styles.xhsFlowArrow} />
              <View style={styles.xhsFlowItem}>
                <View style={styles.xhsFlowNumBox}>
                  <Text style={styles.xhsFlowNumText}>2</Text>
                </View>
                <Text style={styles.xhsFlowText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                  「展开说说」贴正文
                </Text>
              </View>
            </View>

            <View style={styles.xhsCaptionInner}>
              <View style={styles.xhsFieldBox}>
                <View style={styles.xhsFieldHead}>
                  <View style={styles.xhsFieldLabelRow}>
                    <Text style={styles.xhsFieldTag}>封面</Text>
                    <Text style={styles.xhsFieldSub}>贴进「写文字」自动出图</Text>
                  </View>
                  <Pressable
                    testID="xhs-copy-title"
                    accessibilityRole="button"
                    onPress={() => void handleCopyXhsField('title')}
                    style={({ pressed }) => [
                      styles.xhsCopyActionBtn,
                      xhsCopiedField === 'title' && styles.xhsCopyActionBtnDone,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <Copy size={11.5} color={xhsCopiedField === 'title' ? '#6EE7B7' : '#301b13'} />
                    <Text style={[styles.xhsCopyActionText, xhsCopiedField === 'title' && styles.xhsCopyActionTextDone]}>
                      {xhsCopiedField === 'title' ? '已复制' : '复制封面'}
                    </Text>
                  </Pressable>
                </View>
                <Text testID="xhs-cover-text" style={styles.captionTitle} selectable>{currentXhsTitle}</Text>
              </View>

              <View style={styles.xhsFieldDivider} />

              <View style={styles.xhsFieldBox}>
                <View style={styles.xhsFieldHead}>
                  <View style={styles.xhsFieldLabelRow}>
                    <Text style={styles.xhsFieldTag}>正文</Text>
                    <Text style={styles.xhsFieldSub}>贴进「展开说说」</Text>
                  </View>
                  <Pressable
                    testID="xhs-copy-body"
                    accessibilityRole="button"
                    onPress={() => void handleCopyXhsField('body')}
                    style={({ pressed }) => [
                      styles.xhsCopyActionBtn,
                      xhsCopiedField === 'body' && styles.xhsCopyActionBtnDone,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <Copy size={11.5} color={xhsCopiedField === 'body' ? '#6EE7B7' : '#301b13'} />
                    <Text style={[styles.xhsCopyActionText, xhsCopiedField === 'body' && styles.xhsCopyActionTextDone]}>
                      {xhsCopiedField === 'body' ? '已复制' : '复制正文'}
                    </Text>
                  </Pressable>
                </View>
                <Text testID="xhs-body-text" style={styles.captionBody} selectable>{currentXhsBody}</Text>
              </View>
            </View>

            {xhsEnabled && (
              <Text style={styles.xhsFootnote}>
                粘到小红书后可顺手改两字；保留「异起看」自动过审，勿写网址或下载
              </Text>
            )}
          </View>

          {/* Step 2: Jump directly to Xiaohongshu */}
          {xhsEnabled && (
            <View style={styles.xhsStepCard}>
              <View style={styles.xhsStepHeader}>
                <Text style={styles.xhsStepTitle}>{xhsCanSubmitNow ? '2. 去小红书发公开笔记' : '去小红书分享'}</Text>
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
  xhsStepHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  xhsTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  xhsStepTitle: { color: '#fff3e8', fontSize: 14, fontWeight: '700' },
  xhsStepSub: { color: '#eeb499', fontSize: 11, fontWeight: '600' },
  xhsSceneChip: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 171, 120, 0.14)',
  },
  xhsSceneChipText: { color: '#FFC394', fontSize: 11, fontWeight: '600' },
  xhsFlowStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
  },
  xhsFlowItem: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  xhsFlowNumBox: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#ffab78',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  xhsFlowNumText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#301b13',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  xhsFlowArrow: { flexShrink: 0 },
  xhsFlowText: {
    color: '#c7bdc9',
    fontSize: 11.5,
    fontWeight: '500',
    flexShrink: 1,
    includeFontPadding: false,
  },
  xhsFootnote: {
    color: '#887f8f',
    fontSize: 11,
    lineHeight: 16,
  },
  xhsCaptionInner: {
    backgroundColor: '#111017',
    borderColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  xhsFieldBox: { gap: 6 },
  xhsFieldHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  xhsFieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  xhsFieldTag: { color: '#ffe5d0', fontSize: 12, fontWeight: '700' },
  xhsFieldSub: { color: '#867e8f', fontSize: 11 },
  xhsCopyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#ffab78',
  },
  xhsCopyActionBtnDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(52, 211, 153, 0.45)',
  },
  xhsCopyActionText: { color: '#301b13', fontSize: 11.5, fontWeight: '700' },
  xhsCopyActionTextDone: { color: '#6EE7B7' },
  xhsFieldDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.09)', marginVertical: 2 },
  captionTitle: {
    color: '#ffffff',
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 22,
  },
  captionBody: {
    color: '#d9d2dc',
    fontSize: 13.5,
    lineHeight: 21,
  },
  xhsMicroTip: { color: '#bfb4c2', fontSize: 11.5, lineHeight: 17 },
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
