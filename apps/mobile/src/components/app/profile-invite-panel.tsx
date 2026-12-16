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
  splitXhsRewardDays,
  VIP_SHORT_INVITE_PATTERN,
  VIP_XHS_COOLDOWN_DAYS,
  VIP_XHS_HANDLE,
  VIP_XHS_NICKNAME,
  VIP_XHS_PROFILE_URL,
  VIP_XHS_RECHECK_HOURS,
  VIP_XHS_REWARD_DAYS,
  type VipXhsPromoStatus,
} from '@yiqikan/shared';
import { PROD_WEB_URL, resolveWebUrl } from '../../services/environment';
import { roomInvite, roomInviteLink } from '../../services/room-invite';
import {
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

// Natural, non-promotional lifestyle templates to avoid Xiaohongshu shadowbans/removals.
const XHS_TEMPLATES = [
  {
    id: 'couple',
    label: '异地恋日常',
    headline: ['异地也能', '一起看电影'] as const,
    subtitle: '远距离的观影小约会',
    text: '找到了一个和对象异地一起看电影的宝藏app！\n\n和对象异地之后，周末最期待的就是晚上开着「异起看」同步追一部片，进度条自动对齐还能直接开麦吐槽，隔着屏幕也像窝在沙发里一起看。\n\n你们异地平时一般怎么一起追剧呀？\n#异地恋日常 #异地一起看电影 #情侣日常 #异起看',
  },
  {
    id: 'bestie',
    label: '追剧搭子',
    headline: ['和追剧搭子', '同步追剧'] as const,
    subtitle: '不用倒数 321 也能一起看',
    text: '终于找到和朋友异地同步追剧的省心办法了！\n\n以前两个人倒数 321 同时点播放，暂停一次就彻底错开。最近换成用「异起看」开房间，谁暂停都能自动同步，还能边看边发弹幕开麦聊剧情。\n\n顺便求推荐适合两个人一起看的高分下饭剧！\n#追剧搭子 #一起看电影 #好剧推荐 #异起看',
  },
  {
    id: 'tool',
    label: '实用分享',
    headline: ['隔着屏幕', '也能一起看'] as const,
    subtitle: '手机电脑互通 · 边看边开麦',
    text: '异地一起看电影/追剧的实用方式分享✨\n\n如果你也经常想和远方的朋友同步追剧，可以试试「异起看」。不用折腾录屏推流，直接进房间就能同步进度条和语音聊天，手机电脑都能连，周末约片很方便。\n\n#异地恋必备 #一起看剧 #观影日常 #异起看',
  },
  {
    id: 'weekend',
    label: '周末松弛感',
    headline: ['周末晚上的', '云端小影院'] as const,
    subtitle: '各自窝在被窝里隔空看电影',
    text: '异地也能一起看电影｜今晚和好朋友隔空看了部老片🎬\n\n各自窝在被窝里，用「异起看」同步放电影、顺便连麦唠嗑，看完刚好互道晚安。哪怕不在同一座城市，也有一起度过周末的感觉。\n\n#周末日常 #电影分享 #异地一起看电影 #异起看',
  },
] as const;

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

export function ProfileInviteCard({
  onPress,
  vipEnabled = true,
  rewardDays,
  xhsRewardDays,
}: {
  onPress: () => void;
  vipEnabled?: boolean;
  rewardDays?: number;
  xhsRewardDays?: number;
}) {
  const title = vipEnabled ? `邀好友一起看，各得 ${formatInviteReward(rewardDays)}` : '请朋友一起看';
  const subtitle = vipEnabled
    ? xhsRewardDays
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
  const [xhsTemplateIdx, setXhsTemplateIdx] = useState(0);
  const [xhsThemeIdx, setXhsThemeIdx] = useState(() => Math.floor(Math.random() * NOTES_COVER_THEMES.length));
  const [xhsUrlInput, setXhsUrlInput] = useState('');
  const [xhsSubmitting, setXhsSubmitting] = useState(false);
  const [xhsFeedback, setXhsFeedback] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(null);
  const artwork = useRef<Svg>(null);
  const openedXhsRef = useRef(false);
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
  const activeMovieTitle = (room?.playback.media?.title || room?.playback.pageTitle || '').trim();
  const notesSubtitle = activeMovieTitle ? `正在看《${activeMovieTitle}》` : currentXhsTemplate.subtitle;

  const xhsEnabled = Boolean(xhsPromo?.enabled);
  const xhsRewardDays = xhsPromo?.rewardDays ?? VIP_XHS_REWARD_DAYS;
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
  const xhsTabLabel = !xhsEnabled
    ? '小红书'
    : xhsPending
      ? '小红书 · 复核中'
      : xhsBonusScheduled || xhsBonusManual
        ? `小红书 · 待发${xhsLatest?.bonusDays ?? xhsBonusDays}天`
        : xhsInCooldown
          ? '小红书 · 已领'
          : `小红书 · 领${xhsRewardDays}天`;

  const buildShareText = () => {
    if (friend) {
      return inviteCode
        ? room
          ? formatVipRoomInviteMessage(inviteCode, room.id, room.hasPassword ? password : undefined, room.playback.media?.title || room.playback.pageTitle || undefined, rewardDays)
          : formatVipGiftInviteMessage(inviteCode, rewardDays)
        : room ? roomInvite(room.id, room.hasPassword, password, webOrigin) : link;
    }
    return currentXhsTemplate.text;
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
        notify(friend ? '邀请口令已复制，去微信 / QQ 粘贴发给好友' : '小红书配文已复制，微调片名发帖更自然');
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
          await Clipboard.setStringAsync(currentXhsTemplate.text).catch(() => {});
          notify('封面已存相册，配文已复制，去小红书粘贴发布即可');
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
      useRoomStore.getState().showToast(result.granted ? `${result.rewardDays} 天 VIP 已到账` : '已提交审核');
      onVipUpdated?.();
    } catch (error) {
      setXhsFeedback({ kind: 'error', text: error instanceof Error ? error.message : '提交失败，请稍后重试' });
    } finally {
      setXhsSubmitting(false);
    }
  };

  const openOfficialXhs = () => {
    void Linking.openURL(VIP_XHS_PROFILE_URL).catch(() => {
      void Clipboard.setStringAsync(VIP_XHS_HANDLE).then(() => {
        useRoomStore.getState().showToast(`已复制小红书号 ${VIP_XHS_HANDLE}，打开小红书搜索即可`);
      }).catch(() => {});
    });
  };

  const openXhsApp = () => {
    openedXhsRef.current = true;
    void Linking.openURL('xhsdiscover://').catch(() => {
      useRoomStore.getState().showToast('未检测到小红书客户端，请手动打开小红书发布笔记');
    });
  };

  // Auto-detect a freshly copied Xiaohongshu note link right after returning from Xiaohongshu.
  useEffect(() => {
    if (!notes || !xhsEnabled || !signedIn || xhsPending || xhsInCooldown) return;
    const sub = AppState.addEventListener('change', nextState => {
      if (nextState !== 'active' || !openedXhsRef.current) return;
      openedXhsRef.current = false;
      void Clipboard.getStringAsync().then(raw => {
        const clip = raw.trim();
        if (!clip || clip === lastAutoFilledClipRef.current) return;
        const extracted = extractXhsUrlFromText(clip);
        if (!extracted) return;
        if (xhsLatest?.noteUrl && extracted === xhsLatest.noteUrl) return;
        lastAutoFilledClipRef.current = clip;
        setXhsUrlInput(clip);
        setXhsFeedback({ kind: 'info', text: '已自动识别你刚复制的小红书链接，点下方按钮即可核验' });
      }).catch(() => {});
    });
    return () => sub.remove();
  }, [notes, signedIn, xhsEnabled, xhsInCooldown, xhsLatest?.noteUrl, xhsPending]);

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
              onPress={() => { setEditing(false); setChannel(option.id); }} activeOpacity={0.75}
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
                  <Sparkles size={12.5} color="#FFC394" />
                  <Text style={styles.xhsBadgeText}>
                    {xhsTwoStage
                      ? `立得 ${xhsInitialDays} 天 VIP · 留满 ${xhsRecheckHours}h 自动再送 ${xhsBonusDays} 天`
                      : `核验通过立得 ${xhsRewardDays} 天 VIP`}
                  </Text>
                </View>
                <Text style={styles.xhsCooldownText}>每 {xhsCooldownDays} 天 1 次</Text>
              </View>
              <Text style={styles.xhsIntroLine}>
                独立开发者用心打磨的产品 · 如果用着顺手，欢迎晒一篇真实观影笔记，送你 {xhsRewardDays} 天 VIP 致谢
              </Text>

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
                      本次 {xhsLatest?.rewardDays ?? xhsRewardDays} 天 VIP 已全部到账！{formatDaysUntil(xhsNextEligibleAt)}可再次晒笔记领 {xhsRewardDays} 天 VIP。
                    </Text>
                  </View>
                )
              ) : null}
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
                  onPress={() => setXhsTemplateIdx(idx => (idx + 1) % XHS_TEMPLATES.length)}
                  style={({ pressed }) => [styles.switchCaptionBtn, pressed && { opacity: 0.7 }]}
                >
                  <RefreshCw size={11.5} color="#eeb499" />
                  <Text style={styles.switchCaptionText}>换文案</Text>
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
                      notesHeadline={currentXhsTemplate.headline}
                      notesSubtitle={notesSubtitle}
                    />
                  </View>
                </View>
              )}
            </View>

            <View style={styles.xhsCaptionInner}>
              <Text style={styles.xhsCaptionTag}>参考配文 · {currentXhsTemplate.label}</Text>
              <Text style={styles.captionBody} selectable>{currentXhsTemplate.text}</Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                testID="profile-save-invite"
                accessibilityRole="button"
                accessibilityState={{ disabled }}
                disabled={disabled}
                onPress={() => void sendInvite('save')}
                activeOpacity={0.75}
                style={[styles.action, styles.primary, disabled && styles.disabled]}
              >
                <Download size={15} color="#301b13" />
                <Text style={styles.primaryText}>{action === 'save' ? '正在保存…' : '存图并复制配文'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="profile-copy-invite"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void sendInvite('copy-text')}
                activeOpacity={0.75}
                style={[styles.action, styles.secondary, busy && styles.disabled]}
              >
                <Copy size={15} color="#eee6e3" />
                <Text style={styles.secondaryText}>{action === 'copy-text' ? '复制中…' : '仅复制配文'}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.xhsMicroTip}>
              用你们真实的同屏/连麦截图配文，流量通常更好；文案保留「异起看」即可{shortInviteCode ? `，评论区可顺手留码「${shortInviteCode}」` : ''}
            </Text>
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
                onPress={openXhsApp}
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
  activeChannel: { backgroundColor: '#49312e' },
  channelText: { color: '#bcb1bf', fontSize: 12.5, textAlign: 'center' },
  activeChannelText: { color: '#ffd1b2', fontWeight: '700' },
  xhsHeaderCard: {
    backgroundColor: '#1d171c',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(255, 171, 120, 0.28)',
    padding: 12,
    gap: 8,
  },
  xhsIntroLine: { color: '#e5d9d6', fontSize: 12.5, lineHeight: 18 },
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
  xhsSwitchGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  xhsStage: { minHeight: 80, alignItems: 'center', paddingVertical: 4 },
  xhsCaptionInner: {
    backgroundColor: '#121118',
    borderColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 11,
    padding: 10,
    gap: 5,
  },
  xhsCaptionTag: { color: '#a89fa8', fontSize: 11, fontWeight: '600' },
  xhsMicroTip: { color: '#948b99', fontSize: 11.5, lineHeight: 16.5 },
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
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 171, 120, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 171, 120, 0.3)',
  },
  xhsBadgeText: { color: '#FFC394', fontSize: 11.5, fontWeight: '700', flexShrink: 1 },
  xhsCooldownText: { color: '#a89fa8', fontSize: 11.5 },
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
