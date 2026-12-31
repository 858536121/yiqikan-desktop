import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MODAL_SUPPORTED_ORIENTATIONS } from '../../utils/modal-orientations';
import { CaretRight } from 'phosphor-react-native/src/icons/CaretRight';
import { Check } from 'phosphor-react-native/src/icons/Check';
import { Copy } from 'phosphor-react-native/src/icons/Copy';
import { Lightning } from 'phosphor-react-native/src/icons/Lightning';
import { PencilSimple } from 'phosphor-react-native/src/icons/PencilSimple';
import { Plus } from 'phosphor-react-native/src/icons/Plus';
import { ShareNetwork } from 'phosphor-react-native/src/icons/ShareNetwork';
import { UserMinus } from 'phosphor-react-native/src/icons/UserMinus';
import { X } from 'phosphor-react-native/src/icons/X';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import {
  formatPartnerDaysTogether,
  formatPartnerLastSeen,
  formatPublicUserId,
  PARTNER_RELATION_META,
  PARTNER_RELATION_TYPES,
  type PartnerPreviewResult,
  type PartnerRelationType,
  type PartnerStatusResponse,
  type ProfileAvatar,
  type VipStatus,
} from '@yiqikan/shared';
import { APP_ACCENT, APP_BACKGROUND, appControlColors, vipColors } from '../../theme/colors';
import { useAccountProfile } from '../../services/account-auth';
import { resolveWebUrl } from '../../services/environment';
import { avatarImageUrl } from '../../utils/profile-avatar';
import {
  createPartnerInviteLink,
  createPartnerWaitingRoom,
  previewPartner,
  quickJoinPartnerRoom,
  requestPartner,
  respondPartnerRequest,
  unbindPartner,
  updatePartnerSettings,
  usePartnerStore,
} from '../../services/partner';
import { useRoomStore } from '../../store/useRoomStore';
import { useChatKeyboard } from '../../hooks/use-chat-keyboard';
import { ProfileAvatarView } from './profile-ui';
import {
  DualVipMicroBadge,
  PartnerWaveBridgeSvg,
  RelationEmblemSvg,
  StealthMoonSvg,
} from '../icons/PartnerArtworkIcons';

export function PartnerProfileStage({
  signedIn,
  displayName,
  publicId,
  avatar,
  avatarPath,
  profileEditable,
  vipStatus,
  partnerStatus,
  inRoom,
  onEditProfile,
  onCopyPublicId,
  onOpenBind,
  onOpenManage,
  onLogin,
  onQuickActionDone,
}: {
  signedIn: boolean;
  displayName: string;
  publicId?: string | null;
  avatar?: ProfileAvatar;
  avatarPath?: string | null;
  profileEditable: boolean;
  vipStatus: VipStatus | null;
  partnerStatus: PartnerStatusResponse | null;
  inRoom: boolean;
  onEditProfile: () => void;
  onCopyPublicId: () => void;
  onOpenBind: () => void;
  onOpenManage: () => void;
  onLogin: () => void;
  onQuickActionDone?: () => void;
}) {
  const relation = partnerStatus?.relation ?? null;
  const incoming = partnerStatus?.incomingRequests ?? [];
  const outgoing = partnerStatus?.outgoingRequest ?? null;
  const [busyId, setBusyId] = useState<string | null>(null);

  const isVipActive = Boolean(vipStatus?.expiresAt && vipStatus.expiresAt > Date.now());
  const dualVipLit = Boolean(relation && relation.vipSharing.active);
  const myVipRing = isVipActive || dualVipLit;
  const peerVipRing = dualVipLit;
  const relType: PartnerRelationType = relation?.relationType ?? 'couple';
  const relMeta = PARTNER_RELATION_META[relType];

  const presenceInfo = useMemo(() => {
    if (!relation) return null;
    const p = relation.partner;
    if (p.presence === 'in_room' && p.room?.canQuickJoin) {
      const titleSuffix = p.room.mediaTitle ? ` · 《${p.room.mediaTitle}》` : '';
      const isGroup = (p.room.memberCount ?? 1) > 1;
      return {
        dot: '#F97316',
        short: isGroup ? '观影中' : '在房等你',
        detail: `${isGroup ? '正在观影中' : '正在房间等你'}${titleSuffix}`,
        cta: isGroup ? '加入房间' : '一键进房',
        canQuickJoin: true,
        color: '#FFC299',
      };
    }
    if (p.presence === 'online') {
      return { dot: '#75DFA8', short: '当前在线', detail: '当前在线', cta: '开房等 TA', canQuickJoin: false, color: '#A6DBBF' };
    }
    const last = p.presence === 'hidden' ? '最近离线' : formatPartnerLastSeen(p.lastSeenAt);
    return { dot: '#6B7280', short: last, detail: last, cta: '开房等 TA', canQuickJoin: false, color: '#ABA5A9' };
  }, [relation]);

  const handleRespond = async (relationId: string, action: 'accept' | 'reject' | 'cancel') => {
    if (busyId) return;
    setBusyId(relationId);
    try {
      const res = await respondPartnerRequest(relationId, action);
      if (res.outcome === 'accepted') {
        useRoomStore.getState().showToast('绑定成功！双人空间已开启');
      } else if (res.outcome === 'rejected') {
        useRoomStore.getState().showToast('已婉拒该绑定申请');
      } else {
        useRoomStore.getState().showToast('已撤回绑定申请');
      }
    } catch (err) {
      useRoomStore.getState().showToast(err instanceof Error ? err.message : '操作失败，请重试');
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAction = async () => {
    if (!relation || !presenceInfo) return;
    if (inRoom) {
      onQuickActionDone?.();
      return;
    }
    if (presenceInfo.canQuickJoin && relation.partner.room?.roomId) {
      await quickJoinPartnerRoom(relation.partner.room.roomId);
      onQuickActionDone?.();
    } else {
      await createPartnerWaitingRoom();
      onQuickActionDone?.();
    }
  };

  const bridgeColor = dualVipLit ? vipColors.goldStrong : relation ? relMeta.accentColor : 'rgba(251, 113, 133, 0.5)';

  return (
    <View style={[styles.stageCard, dualVipLit && styles.stageCardVip]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="partnerStageBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0" stopColor={dualVipLit ? '#2C1D15' : '#181721'} stopOpacity={1} />
              <Stop offset="0.58" stopColor={dualVipLit ? '#1C1518' : '#14151D'} stopOpacity={1} />
              <Stop offset="1" stopColor="#12131A" stopOpacity={1} />
            </LinearGradient>
            <RadialGradient id="partnerStageGlow" cx="50%" cy="22%" rx="62%" ry="58%">
              <Stop offset="0" stopColor={dualVipLit ? '#FF9F5A' : relMeta.accentColor} stopOpacity={dualVipLit ? 0.18 : 0.12} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#partnerStageBg)" />
          <Rect width="100%" height="100%" fill="url(#partnerStageGlow)" />
        </Svg>
      </View>

      <View style={styles.twinRow}>
        {/* Left: Me */}
        <View style={styles.peerCol}>
          <TouchableOpacity
            testID="btn-edit-profile"
            accessibilityRole="button"
            accessibilityLabel={profileEditable ? `编辑个人资料，${displayName}` : '登录后设置昵称和头像'}
            onPress={onEditProfile}
            activeOpacity={0.78}
            style={[styles.avatarRingWrap, myVipRing && styles.avatarRingVip]}
          >
            <ProfileAvatarView
              size={58}
              avatar={avatar}
              name={displayName}
              imageUri={avatarImageUrl(avatarPath, resolveWebUrl())}
            />
            {myVipRing && (
              <View style={styles.vipTopTag}>
                <DualVipMicroBadge />
              </View>
            )}
            {relation?.myInvisible && (
              <View style={styles.invisibleCornerBadge}>
                <StealthMoonSvg size={12} />
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={onEditProfile} activeOpacity={0.7} style={styles.peerNameBtn}>
            <Text style={styles.peerName} numberOfLines={1}>{displayName}</Text>
            {profileEditable && <PencilSimple size={12} color="#9A9CA3" weight="duotone" />}
          </TouchableOpacity>
          {signedIn && publicId ? (
            <TouchableOpacity
              testID="btn-copy-user-id"
              accessibilityRole="button"
              accessibilityLabel={`复制用户编号，${formatPublicUserId(publicId)}`}
              onPress={onCopyPublicId}
              activeOpacity={0.7}
              style={styles.idMiniRow}
            >
              <Text style={styles.idMiniText} numberOfLines={1}>{formatPublicUserId(publicId)}</Text>
              <Copy size={11} color="#8f928b" weight="duotone" />
            </TouchableOpacity>
          ) : (
            <Text style={styles.idMiniText} numberOfLines={1}>未登录 · 游客</Text>
          )}
        </View>

        {/* Center: Custom ECG Heartbeat / Relation Wave Bridge */}
        <TouchableOpacity
          testID="partner-stage-bridge"
          accessibilityRole="button"
          accessibilityLabel={relation ? '管理双人关系与隐身设置' : '绑定专属伴侣'}
          onPress={relation ? onOpenManage : signedIn ? onOpenBind : onLogin}
          activeOpacity={0.75}
          style={styles.bridgeCol}
        >
          <PartnerWaveBridgeSvg relationType={relType} bound={Boolean(relation)} vipLit={dualVipLit} width={104} height={36} />
          <View style={[styles.daysPill, dualVipLit && styles.daysPillVip]}>
            <Text style={[styles.daysPillText, dualVipLit && styles.daysPillTextVip]} numberOfLines={1}>
              {relation ? formatPartnerDaysTogether(relation.daysTogether, relType) : '绑定双人空间'}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Right: Partner or + Bind Slot */}
        {relation ? (
          <TouchableOpacity
            testID="partner-stage-peer"
            accessibilityRole="button"
            accessibilityLabel={`查看与 ${relation.partner.nickname} 的关系管理`}
            onPress={onOpenManage}
            activeOpacity={0.78}
            style={styles.peerCol}
          >
            <View style={[styles.avatarRingWrap, peerVipRing && styles.avatarRingVip]}>
              <ProfileAvatarView
                size={58}
                avatar={relation.partner.avatar as ProfileAvatar}
                name={relation.partner.nickname}
                imageUri={avatarImageUrl(relation.partner.avatarPath, resolveWebUrl())}
              />
              {peerVipRing && (
                <View style={styles.vipTopTag}>
                  <DualVipMicroBadge />
                </View>
              )}
              {presenceInfo?.dot && (
                <View style={[styles.presenceCornerDot, { backgroundColor: presenceInfo.dot }]} />
              )}
            </View>
            <Text style={styles.peerName} numberOfLines={1}>{relation.partner.nickname}</Text>
            <Text style={[styles.peerStatusMini, { color: presenceInfo?.color ?? '#ABA5A9' }]} numberOfLines={1}>
              {presenceInfo?.short ?? relMeta.badge}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            testID="partner-stage-bind-slot"
            accessibilityRole="button"
            accessibilityLabel="绑定专属 TA"
            onPress={signedIn ? onOpenBind : onLogin}
            activeOpacity={0.78}
            style={styles.peerCol}
          >
            <View style={styles.bindBubble}>
              <Text style={styles.bindBubbleText}>绑定 TA</Text>
            </View>
            <View style={styles.bindPlusCircle}>
              <Plus size={22} color="#E6B89C" weight="bold" />
            </View>
            <Text style={styles.peerNameMuted} numberOfLines={1}>等待加入</Text>
            <Text style={styles.idMiniText} numberOfLines={1}>情侣 · 密友 · 搭子</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Bottom Quick Action Bar when Bound */}
      {relation && presenceInfo && (
        <View style={styles.stageActionFooter}>
          <View style={styles.stageActionStatus}>
            {presenceInfo.dot && <View style={[styles.inlineDot, { backgroundColor: presenceInfo.dot }]} />}
            <Text style={[styles.stageActionText, { color: presenceInfo.color }]} numberOfLines={1}>
              {presenceInfo.detail}
            </Text>
          </View>
          <TouchableOpacity
            testID="partner-stage-quick-action"
            accessibilityRole="button"
            accessibilityLabel={inRoom ? '返回房间' : presenceInfo.cta}
            onPress={() => void handleQuickAction()}
            activeOpacity={0.82}
            style={[
              styles.stageQuickBtn,
              presenceInfo.canQuickJoin && !inRoom ? styles.stageQuickBtnPrimary : styles.stageQuickBtnSecondary,
            ]}
          >
            <Text
              style={[
                styles.stageQuickBtnText,
                presenceInfo.canQuickJoin && !inRoom ? styles.stageQuickBtnTextPrimary : styles.stageQuickBtnTextSecondary,
              ]}
            >
              {inRoom ? '正在房中' : presenceInfo.cta}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Pending Incoming Requests */}
      {!relation && incoming.length > 0 && (
        <View style={styles.pendingWrap}>
          {incoming.slice(0, 2).map(req => {
            const label = PARTNER_RELATION_META[req.relationType].label;
            const busy = busyId === req.relationId;
            return (
              <View key={req.relationId} style={styles.pendingCard}>
                <View style={styles.pendingCopy}>
                  <Text style={styles.pendingTitle} numberOfLines={1}>
                    {req.peer.nickname} 想与你绑定「{label}」
                  </Text>
                  <Text style={styles.pendingSub} numberOfLines={1}>
                    同意后支持免密一键进房与双人 VIP 共享
                  </Text>
                </View>
                <View style={styles.pendingBtns}>
                  <TouchableOpacity
                    disabled={Boolean(busyId)}
                    onPress={() => void handleRespond(req.relationId, 'reject')}
                    style={styles.pendingRejectBtn}
                  >
                    <X size={14} color="#ABA5A9" weight="bold" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    disabled={Boolean(busyId)}
                    onPress={() => void handleRespond(req.relationId, 'accept')}
                    style={styles.pendingAcceptBtn}
                  >
                    {busy ? <ActivityIndicator size="small" color="#281306" /> : <Check size={14} color="#281306" weight="bold" />}
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Pending Outgoing Request */}
      {!relation && outgoing && (
        <View style={styles.pendingWrap}>
          <View style={styles.pendingCard}>
            <View style={styles.pendingCopy}>
              <Text style={styles.pendingTitle} numberOfLines={1}>
                已向「{outgoing.peer.nickname}」发送绑定申请
              </Text>
              <Text style={styles.pendingSub} numberOfLines={1}>
                等待 TA 在异起看「我的」里点同意
              </Text>
            </View>
            <TouchableOpacity
              disabled={Boolean(busyId)}
              onPress={() => void handleRespond(outgoing.relationId, 'cancel')}
              style={styles.pendingCancelBtn}
            >
              <Text style={styles.pendingCancelText}>撤回</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

export function PartnerBindSheet({
  visible,
  onClose,
  initialTargetAccountId,
  initialTargetName,
  onBound,
}: {
  visible: boolean;
  onClose: () => void;
  initialTargetAccountId?: string | null;
  initialTargetName?: string | null;
  onBound?: () => void;
}) {
  const partnerStatus = usePartnerStore(s => s.status);
  const myPublicId = useAccountProfile(s => s.summary?.publicId ?? null);
  const keyboard = useChatKeyboard(visible);
  const [relationType, setRelationType] = useState<PartnerRelationType>('couple');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<PartnerPreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleLookup = async () => {
    Keyboard.dismiss();
    const text = query.trim();
    if (!text) {
      setError('请输入对方的用户编号或绑定口令');
      return;
    }
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const res = await previewPartner(text);
      setPreview(res);
      if (res.relationType) setRelationType(res.relationType);
    } catch (err) {
      setError(err instanceof Error ? err.message : '查找失败，请检查编号');
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    setBusy(true);
    setError('');
    try {
      const res = initialTargetAccountId
        ? await requestPartner({ targetAccountId: initialTargetAccountId, relationType })
        : preview?.kind === 'invite_code' && preview.code
          ? await requestPartner({ code: preview.code, relationType })
          : await requestPartner({ publicId: preview?.target.publicId ?? query.trim(), relationType });
      useRoomStore.getState().showToast(
        res.outcome === 'accepted' ? '绑定成功！双人空间与共享 VIP 已同步开启' : '绑定申请已发送，等 TA 同意后立即生效',
      );
      setQuery('');
      setPreview(null);
      onBound?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败，请稍后重试');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyInvite = async () => {
    setBusy(true);
    setError('');
    try {
      const link = await createPartnerInviteLink(relationType);
      await Clipboard.setStringAsync(link.shareText);
      useRoomStore.getState().showToast('已复制绑定口令，发给微信/QQ 里的 TA 即可一键确认');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成绑定口令失败');
    } finally {
      setBusy(false);
    }
  };

  const cooldownText = useMemo(() => {
    if (!partnerStatus?.rebindCooldownUntil) return null;
    const daysLeft = Math.max(1, Math.ceil((partnerStatus.rebindCooldownUntil - Date.now()) / 86_400_000));
    return `解绑换新冷却中（剩 ${daysLeft} 天），重新绑定原伴侣不受限制`;
  }, [partnerStatus?.rebindCooldownUntil]);

  const androidKeyboardLift = Platform.OS === 'android' ? keyboard.inset : 0;
  const sheetBottomPad = Math.max(keyboard.bottomInset, 16) + 12;

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.sheetBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={keyboard.onLayout}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheetBox, { paddingBottom: sheetBottomPad, marginBottom: androidKeyboardLift }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>绑定专属 TA</Text>
            <TouchableOpacity onPress={onClose} style={styles.sheetCloseBtn}>
              <X size={18} color="#ABA5A9" />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {!initialTargetAccountId && !!myPublicId && (
              <TouchableOpacity
                testID="partner-bind-copy-my-id"
                accessibilityRole="button"
                accessibilityLabel={`复制我的用户编号 ${formatPublicUserId(myPublicId)}`}
                onPress={() => {
                  void Clipboard.setStringAsync(formatPublicUserId(myPublicId)).then(() => {
                    useRoomStore.getState().showToast('已复制我的用户编号');
                  });
                }}
                activeOpacity={0.78}
                style={styles.myIdStrip}
              >
                <Text style={styles.myIdLabel}>我的编号</Text>
                <Text style={styles.myIdValue} numberOfLines={1}>
                  {formatPublicUserId(myPublicId)}
                </Text>
                <View style={styles.myIdCopyChip}>
                  <Copy size={12} color="#E1C9BD" weight="duotone" />
                  <Text style={styles.myIdCopyText}>复制</Text>
                </View>
              </TouchableOpacity>
            )}

            {cooldownText && (
              <View style={styles.cooldownBanner}>
                <Text style={styles.cooldownText}>{cooldownText}</Text>
              </View>
            )}

            <Text style={styles.fieldLabel}>1. 选择你们的关系标签（可随时切换）</Text>
            <View style={styles.relationPickerRow}>
              {PARTNER_RELATION_TYPES.map(type => {
                const selected = relationType === type;
                const meta = PARTNER_RELATION_META[type];
                return (
                  <TouchableOpacity
                    key={type}
                    onPress={() => setRelationType(type)}
                    activeOpacity={0.8}
                    style={[styles.relationPill, selected && styles.relationPillActive]}
                  >
                    <RelationEmblemSvg type={type} size={16} active={selected} />
                    <Text style={[styles.relationPillText, selected && styles.relationPillTextActive]}>
                      {meta.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {initialTargetAccountId ? (
              <View style={styles.previewCard}>
                <View style={styles.previewInfo}>
                  <Text style={styles.previewName}>邀请「{initialTargetName || '同房好友'}」绑定</Text>
                  <Text style={styles.previewSub}>对方同意后立即开启双人空间与 VIP 共享</Text>
                </View>
                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleSend()}
                  style={styles.primaryPillBtn}
                >
                  {busy ? <ActivityIndicator size="small" color="#281306" /> : <Text style={styles.primaryPillBtnText}>发送邀请</Text>}
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <Text style={styles.fieldLabel}>2. 输入对方用户编号（YQK）或粘贴绑定口令（YQP）</Text>
                <View style={styles.searchInputRow}>
                  <TextInput
                    style={styles.searchInput}
                    value={query}
                    onChangeText={text => {
                      setQuery(text);
                      setError('');
                    }}
                    placeholder="如 YQK 5830 1942 76 或粘贴口令"
                    placeholderTextColor="#7C7A82"
                    autoCapitalize="characters"
                    returnKeyType="search"
                    onSubmitEditing={() => void handleLookup()}
                  />
                  <TouchableOpacity
                    disabled={busy}
                    onPress={() => void handleLookup()}
                    style={styles.lookupBtn}
                  >
                    {busy ? <ActivityIndicator size="small" color="#FFD3B0" /> : <Text style={styles.lookupBtnText}>查找</Text>}
                  </TouchableOpacity>
                </View>

                {preview && (
                  <View style={styles.previewCard}>
                    <View style={styles.previewLeft}>
                      <ProfileAvatarView
                        size={40}
                        avatar={preview.target.avatar as ProfileAvatar}
                        name={preview.target.nickname}
                        imageUri={avatarImageUrl(preview.target.avatarPath, resolveWebUrl())}
                      />
                      <View style={styles.previewInfo}>
                        <Text style={styles.previewName} numberOfLines={1}>{preview.target.nickname}</Text>
                        <Text style={styles.previewSub} numberOfLines={1}>
                          {formatPublicUserId(preview.target.publicId)}
                          {preview.target.alreadyBound ? ' · 已有绑定' : !preview.target.signedIn ? ' · 尚未登录正式账号' : ''}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      disabled={busy || preview.target.isSelf || preview.target.alreadyBound || !preview.target.signedIn}
                      onPress={() => void handleSend()}
                      style={[
                        styles.primaryPillBtn,
                        (preview.target.isSelf || preview.target.alreadyBound || !preview.target.signedIn) && styles.disabledBtn,
                      ]}
                    >
                      <Text style={styles.primaryPillBtnText}>
                        {preview.target.isSelf
                          ? '本人'
                          : preview.target.alreadyBound
                            ? '已绑定'
                            : preview.kind === 'invite_code'
                              ? '确认绑定'
                              : '发送邀请'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                <TouchableOpacity
                  disabled={busy}
                  onPress={() => void handleCopyInvite()}
                  activeOpacity={0.8}
                  style={styles.wechatShareBtn}
                >
                  <ShareNetwork size={15} color="#FFD3B0" weight="duotone" />
                  <Text style={styles.wechatShareBtnText}>不知道编号？生成微信/QQ 绑定口令发给 TA</Text>
                </TouchableOpacity>
              </>
            )}

            {!!error && <Text style={styles.errorText}>{error}</Text>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function PartnerManageSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const partnerStatus = usePartnerStore(s => s.status);
  const insets = useSafeAreaInsets();
  const relation = partnerStatus?.relation ?? null;
  const [busy, setBusy] = useState(false);
  const [confirmUnbind, setConfirmUnbind] = useState(false);

  if (!relation) return null;

  const cooldownDays = partnerStatus?.rebindCooldownDays ?? 7;

  const handleChangeType = async (nextType: PartnerRelationType) => {
    if (busy || nextType === relation.relationType) return;
    setBusy(true);
    try {
      await updatePartnerSettings({ relationType: nextType });
      useRoomStore.getState().showToast(`已切换为「${PARTNER_RELATION_META[nextType].label}」`);
    } catch (err) {
      useRoomStore.getState().showToast(err instanceof Error ? err.message : '修改失败');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleInvisible = async (nextValue: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await updatePartnerSettings({ invisible: nextValue });
      useRoomStore.getState().showToast(nextValue ? '已开启隐身：对 TA 隐藏在线与当前房间' : '已恢复对 TA 显示在线状态');
    } catch (err) {
      useRoomStore.getState().showToast(err instanceof Error ? err.message : '设置失败');
    } finally {
      setBusy(false);
    }
  };

  const handleUnbind = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await unbindPartner();
      setConfirmUnbind(false);
      onClose();
      useRoomStore.getState().showToast('已解除绑定关系');
    } catch (err) {
      useRoomStore.getState().showToast(err instanceof Error ? err.message : '解绑失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS} onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheetBox, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>双人关系与隐私管理</Text>
            <TouchableOpacity onPress={onClose} style={styles.sheetCloseBtn}>
              <X size={18} color="#ABA5A9" />
            </TouchableOpacity>
          </View>

          <View style={styles.sheetBody}>
            <View style={styles.manageCard}>
              <Text style={styles.manageCardTitle}>
                与「{relation.partner.nickname}」 · {formatPartnerDaysTogether(relation.daysTogether, relation.relationType)}
              </Text>
              <Text style={styles.manageCardSub}>
                {relation.vipSharing.active && relation.vipSharing.sharedExpiresAt
                  ? `双人 VIP 共享生效中 · 同步有效至 ${new Date(relation.vipSharing.sharedExpiresAt).toLocaleDateString('zh-CN')}（双方已有 VIP 按较晚日生效、不叠加）`
                  : '任意一方开通正式 VIP 即可为两人同步点亮；若双方各有 VIP 按较晚日共享（不叠加），解绑后各自保留原有效期'}
              </Text>
            </View>

            <View style={styles.manageCard}>
              <Text style={styles.manageCardTitle}>关系标签</Text>
              <View style={styles.relationPickerRow}>
                {PARTNER_RELATION_TYPES.map(type => {
                  const selected = relation.relationType === type;
                  return (
                    <TouchableOpacity
                      key={type}
                      disabled={busy}
                      onPress={() => void handleChangeType(type)}
                      style={[styles.relationPill, selected && styles.relationPillActive]}
                    >
                      <RelationEmblemSvg type={type} size={16} active={selected} />
                      <Text style={[styles.relationPillText, selected && styles.relationPillTextActive]}>
                        {PARTNER_RELATION_META[type].label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.invisibleRowCard}>
              <View style={styles.invisibleRowCopy}>
                <View style={styles.invisibleTitleLine}>
                  <StealthMoonSvg size={16} />
                  <Text style={styles.manageCardTitle}>隐身状态（对 TA 隐藏在线与房间）</Text>
                </View>
                <Text style={styles.manageCardSub}>
                  开启后对 TA 显示为普通离线状态并隐藏当前房间，不影响双人 VIP 共享
                </Text>
              </View>
              <Switch
                value={relation.myInvisible}
                disabled={busy}
                onValueChange={v => void handleToggleInvisible(v)}
                trackColor={{ false: '#35363F', true: APP_ACCENT }}
                thumbColor="#FAF4EE"
              />
            </View>

            {!confirmUnbind ? (
              <TouchableOpacity
                disabled={busy}
                onPress={() => setConfirmUnbind(true)}
                style={styles.unbindTrigger}
              >
                <UserMinus size={15} color="#F08A8E" weight="duotone" />
                <Text style={styles.unbindTriggerText}>解除当前绑定关系</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.unbindConfirmBox}>
                <Text style={styles.unbindConfirmText}>
                  解绑后伴侣共享 VIP 将立即失效；解绑后 {cooldownDays} 天内无法绑定新伴侣（重新绑定「{relation.partner.nickname}」不受限制）。确认解除吗？
                </Text>
                <View style={styles.unbindConfirmActions}>
                  <TouchableOpacity onPress={() => setConfirmUnbind(false)} style={styles.unbindCancelBtn}>
                    <Text style={styles.unbindCancelText}>先不解绑</Text>
                  </TouchableOpacity>
                  <TouchableOpacity disabled={busy} onPress={() => void handleUnbind()} style={styles.unbindDangerBtn}>
                    {busy ? <ActivityIndicator size="small" color="#FFF" /> : <Text style={styles.unbindDangerText}>确认解除</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function PartnerRoomQuickCard({
  onOpenBind,
  onOpenManage,
}: {
  onOpenBind?: () => void;
  onOpenManage?: () => void;
}) {
  const partnerStatus = usePartnerStore(s => s.status);
  const relation = partnerStatus?.relation ?? null;
  const incoming = partnerStatus?.incomingRequests ?? [];
  const [busyId, setBusyId] = useState<string | null>(null);

  const signedIn = Boolean(partnerStatus?.signedIn);
  const handleBindTap = () => {
    if (!signedIn) {
      useRoomStore.getState().showToast('请先在「我的」登录账号后再绑定 TA');
      return;
    }
    onOpenBind?.();
  };

  const handleRespond = async (relationId: string, action: 'accept' | 'reject') => {
    if (busyId) return;
    setBusyId(relationId);
    try {
      const res = await respondPartnerRequest(relationId, action);
      useRoomStore.getState().showToast(res.outcome === 'accepted' ? '绑定成功！双人空间已开启' : '已婉拒该绑定申请');
    } catch (err) {
      useRoomStore.getState().showToast(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  if (!relation) {
    return (
      <View style={styles.roomCompactWrap}>
        {incoming.length > 0 && incoming.slice(0, 1).map(req => {
          const label = PARTNER_RELATION_META[req.relationType].label;
          const busy = busyId === req.relationId;
          return (
            <View key={req.relationId} style={styles.pendingCard}>
              <View style={styles.pendingCopy}>
                <Text style={styles.pendingTitle} numberOfLines={1}>
                  {req.peer.nickname} 想与你绑定「{label}」
                </Text>
                <Text style={styles.pendingSub} numberOfLines={1}>
                  同意后免密一键进房、共享双人 VIP
                </Text>
              </View>
              <View style={styles.pendingBtns}>
                <TouchableOpacity
                  disabled={Boolean(busyId)}
                  onPress={() => void handleRespond(req.relationId, 'reject')}
                  style={styles.pendingRejectBtn}
                >
                  <X size={14} color="#ABA5A9" />
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={Boolean(busyId)}
                  onPress={() => void handleRespond(req.relationId, 'accept')}
                  style={styles.pendingAcceptBtn}
                >
                  {busy ? <ActivityIndicator size="small" color="#281306" /> : <Check size={14} color="#281306" />}
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        <TouchableOpacity
          testID="room-empty-partner-bind"
          onPress={handleBindTap}
          activeOpacity={0.82}
          style={styles.roomBindStrip}
        >
          <RelationEmblemSvg type="couple" size={22} active />
          <View style={styles.roomBindNudgeCopy}>
            <Text style={styles.roomBindNudgeTitle} numberOfLines={1}>绑定专属 TA · 免输房号密码一键进房</Text>
            <Text style={styles.roomBindNudgeSub} numberOfLines={1}>支持情侣 / 密友 / 搭子 · 1 人开 VIP 2 人同享</Text>
          </View>
          <CaretRight size={16} color="#8F928B" weight="bold" />
        </TouchableOpacity>
      </View>
    );
  }

  const relMeta = PARTNER_RELATION_META[relation.relationType];
  const p = relation.partner;
  const canQuickJoin = Boolean(p.presence === 'in_room' && p.room?.canQuickJoin && p.room.roomId);
  const isGroupRoom = canQuickJoin && (p.room?.memberCount ?? 1) > 1;
  const statusText = canQuickJoin
    ? `${isGroupRoom ? '正在观影中' : '正在房间等你'}${p.room?.mediaTitle ? ` · 《${p.room.mediaTitle}》` : ''}`
    : p.presence === 'online'
      ? '当前在线'
      : p.presence === 'hidden'
        ? '最近离线'
        : formatPartnerLastSeen(p.lastSeenAt);
  const dotColor = canQuickJoin ? '#F97316' : p.presence === 'online' ? '#75DFA8' : '#6B7280';

  const handlePrimary = () => {
    if (canQuickJoin && p.room?.roomId) {
      void quickJoinPartnerRoom(p.room.roomId);
    } else {
      void createPartnerWaitingRoom();
    }
  };

  return (
    <View style={[styles.roomQuickCard, canQuickJoin && styles.roomQuickCardLive]}>
      <View style={styles.roomQuickTop}>
        <View style={styles.roomQuickPeer}>
          <View style={[styles.avatarRingWrap, relation.vipSharing.active && styles.avatarRingVip]}>
            <ProfileAvatarView
              size={42}
              avatar={p.avatar as ProfileAvatar}
              name={p.nickname}
              imageUri={avatarImageUrl(p.avatarPath, resolveWebUrl())}
            />
            {dotColor && <View style={[styles.presenceCornerDotSmall, { backgroundColor: dotColor }]} />}
          </View>
          <View style={styles.roomQuickPeerText}>
            <View style={styles.roomQuickNameLine}>
              <Text style={styles.roomQuickName} numberOfLines={1}>{p.nickname}</Text>
              <View style={styles.roomQuickBadge}>
                <Text style={[styles.roomQuickBadgeText, { color: relMeta.accentColor }]}>{relMeta.badge}</Text>
              </View>
            </View>
            <Text style={[styles.roomQuickStatus, canQuickJoin && { color: '#FFC299' }]} numberOfLines={1}>
              {statusText}
            </Text>
          </View>
        </View>
        {onOpenManage && (
          <TouchableOpacity onPress={onOpenManage} style={styles.roomQuickManageBtn}>
            <Text style={styles.roomQuickManageText}>管理</Text>
          </TouchableOpacity>
        )}
      </View>

      <TouchableOpacity
        testID="room-partner-quick-cta"
        onPress={handlePrimary}
        activeOpacity={0.84}
        style={styles.roomQuickCta}
      >
        <Lightning size={16} color="#281306" weight="fill" />
        <Text style={styles.roomQuickCtaText}>
          {canQuickJoin
            ? isGroupRoom
              ? `加入「${p.nickname}」所在的房间`
              : `一键免密进入「${p.nickname}」的房间`
            : `开好专属房，等「${p.nickname}」一键进来`}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export function PartnerWatchBanner({ isInRoom, onJoined }: { isInRoom: boolean; onJoined?: () => void }) {
  const partnerStatus = usePartnerStore(s => s.status);
  const relation = partnerStatus?.relation ?? null;
  const incoming = partnerStatus?.incomingRequests ?? [];
  const [busyId, setBusyId] = useState<string | null>(null);

  if (isInRoom) return null;

  if (!relation && incoming.length > 0) {
    const req = incoming[0];
    const label = PARTNER_RELATION_META[req.relationType].label;
    const busy = busyId === req.relationId;
    const handleRespond = async (action: 'accept' | 'reject') => {
      if (busyId) return;
      setBusyId(req.relationId);
      try {
        const res = await respondPartnerRequest(req.relationId, action);
        useRoomStore.getState().showToast(res.outcome === 'accepted' ? '绑定成功！双人空间已开启' : '已婉拒该绑定申请');
      } catch (err) {
        useRoomStore.getState().showToast(err instanceof Error ? err.message : '操作失败，请重试');
      } finally {
        setBusyId(null);
      }
    };
    return (
      <View testID="watch-partner-invite-banner" style={styles.watchBanner}>
        <View style={styles.watchBannerLeft}>
          <ProfileAvatarView
            size={34}
            avatar={req.peer.avatar as ProfileAvatar}
            name={req.peer.nickname}
            imageUri={avatarImageUrl(req.peer.avatarPath, resolveWebUrl())}
          />
          <View style={styles.watchBannerCopy}>
            <Text style={styles.watchBannerTitle} numberOfLines={1}>
              {req.peer.nickname} 想与你绑定「{label}」
            </Text>
            <Text style={styles.watchBannerSub} numberOfLines={1}>
              同意后支持免密一键进房与双人 VIP 共享
            </Text>
          </View>
        </View>
        <View style={styles.pendingBtns}>
          <TouchableOpacity
            disabled={Boolean(busyId)}
            onPress={() => void handleRespond('reject')}
            style={styles.pendingRejectBtn}
          >
            <X size={14} color="#ABA5A9" weight="bold" />
          </TouchableOpacity>
          <TouchableOpacity
            disabled={Boolean(busyId)}
            onPress={() => void handleRespond('accept')}
            style={styles.pendingAcceptBtn}
          >
            {busy ? <ActivityIndicator size="small" color="#281306" /> : <Check size={14} color="#281306" weight="bold" />}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!relation) return null;
  const p = relation.partner;
  if (p.presence !== 'in_room' || !p.room?.canQuickJoin || !p.room.roomId) return null;

  const isGroupRoom = (p.room.memberCount ?? 1) > 1;

  return (
    <View testID="watch-partner-waiting-banner" style={styles.watchBanner}>
      <View style={styles.watchBannerLeft}>
        <ProfileAvatarView
          size={34}
          avatar={p.avatar as ProfileAvatar}
          name={p.nickname}
          imageUri={avatarImageUrl(p.avatarPath, resolveWebUrl())}
        />
        <View style={styles.watchBannerCopy}>
          <Text style={styles.watchBannerTitle} numberOfLines={1}>
            {p.nickname} {isGroupRoom ? '正在观影中' : '正在房间等你'}
          </Text>
          <Text style={styles.watchBannerSub} numberOfLines={1}>
            {p.room.mediaTitle ? `正在看《${p.room.mediaTitle}》` : `房间 ${p.room.roomId} · 免密直进`}
          </Text>
        </View>
      </View>
      <TouchableOpacity
        testID="watch-partner-quick-join"
        onPress={() => {
          void quickJoinPartnerRoom(p.room!.roomId);
          onJoined?.();
        }}
        activeOpacity={0.82}
        style={styles.watchBannerBtn}
      >
        <Text style={styles.watchBannerBtnText}>{isGroupRoom ? '加入房间' : '一键进房'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  stageCard: {
    borderRadius: 20,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: '#18181E',
    paddingHorizontal: 14,
    paddingTop: 22,
    paddingBottom: 14,
  },
  stageCardVip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.28)',
  },
  twinRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  peerCol: {
    width: 100,
    alignItems: 'center',
    gap: 5,
    position: 'relative',
  },
  avatarRingWrap: {
    position: 'relative',
    borderRadius: 34,
    padding: 2,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  avatarRingVip: {
    borderWidth: 2,
    borderColor: vipColors.goldStrong,
  },
  vipTopTag: {
    position: 'absolute',
    top: -9,
    alignSelf: 'center',
  },
  vipTopTagText: {
    color: '#281306',
    fontSize: 9.5,
    fontWeight: '800',
  },
  invisibleCornerBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#252430',
    borderWidth: 1.5,
    borderColor: APP_BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presenceCornerDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
    borderColor: '#14151D',
  },
  presenceCornerDotSmall: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 2,
    borderColor: '#16161E',
  },
  peerNameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  peerName: {
    color: '#FAF4EE',
    fontSize: 13.5,
    fontWeight: '600',
    maxWidth: 88,
  },
  peerNameMuted: {
    color: '#E1C9BD',
    fontSize: 13,
    fontWeight: '600',
  },
  peerStatusMini: {
    fontSize: 11,
    fontWeight: '500',
  },
  idMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  idMiniText: {
    color: '#8f928b',
    fontSize: 10.5,
    maxWidth: 86,
  },
  bridgeCol: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 12,
    paddingHorizontal: 2,
    gap: 6,
  },
  bridgeLineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 4,
  },
  bridgeArm: {
    flex: 1,
    height: 1.5,
    borderRadius: 1,
  },
  bridgeCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  daysPillVip: {
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
  },
  daysPillText: {
    color: '#D5CFCB',
    fontSize: 10.5,
    fontWeight: '500',
  },
  daysPillTextVip: {
    color: vipColors.gold,
  },
  bindBubble: {
    position: 'absolute',
    top: -16,
    right: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: '#36211F',
    borderWidth: 1,
    borderColor: 'rgba(251, 113, 133, 0.55)',
    zIndex: 2,
  },
  bindBubbleText: {
    color: '#FFC3B8',
    fontSize: 10,
    fontWeight: '700',
  },
  bindPlusCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 195, 148, 0.45)',
    backgroundColor: 'rgba(255, 195, 148, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageActionFooter: {
    marginTop: 14,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageActionStatus: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  inlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  stageActionText: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  stageQuickBtn: {
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  stageQuickBtnPrimary: {
    backgroundColor: APP_ACCENT,
    borderColor: appControlColors.accentButton.edge,
  },
  stageQuickBtnSecondary: {
    backgroundColor: 'rgba(255, 195, 148, 0.14)',
    borderColor: 'rgba(255, 195, 148, 0.34)',
  },
  stageQuickBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stageQuickBtnTextPrimary: {
    color: '#281306',
  },
  stageQuickBtnTextSecondary: {
    color: vipColors.gold,
  },
  pendingWrap: {
    marginTop: 12,
    gap: 8,
  },
  pendingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 195, 148, 0.09)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.28)',
  },
  pendingCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pendingTitle: {
    color: '#FFF4EA',
    fontSize: 12.5,
    fontWeight: '600',
  },
  pendingSub: {
    color: '#C9B3A4',
    fontSize: 11,
  },
  pendingBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pendingRejectBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingAcceptBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: APP_ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  pendingCancelText: {
    color: '#D5CFCB',
    fontSize: 11.5,
    fontWeight: '600',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.64)',
    justifyContent: 'flex-end',
  },
  sheetBox: {
    backgroundColor: '#191A20',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderCurve: 'continuous',
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 32 : 22,
    maxHeight: '85%',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sheetTitle: {
    color: '#FAF4EE',
    fontSize: 17,
    fontWeight: '700',
  },
  sheetCloseBtn: {
    padding: 6,
  },
  sheetBody: {
    gap: 12,
  },
  myIdStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    borderCurve: 'continuous',
    backgroundColor: '#23242B',
  },
  myIdLabel: {
    color: '#9296A2',
    fontSize: 12,
    fontWeight: '600',
  },
  myIdValue: {
    flex: 1,
    color: '#FAF4EE',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
  myIdCopyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
  },
  myIdCopyText: {
    color: '#E1C9BD',
    fontSize: 11.5,
    fontWeight: '600',
  },
  cooldownBanner: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 195, 148, 0.3)',
  },
  cooldownText: {
    color: '#FFC394',
    fontSize: 12,
    lineHeight: 17,
  },
  fieldLabel: {
    color: '#E1C9BD',
    fontSize: 12.5,
    fontWeight: '600',
  },
  relationPickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  relationPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#24201E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  relationPillActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    borderColor: APP_ACCENT,
  },
  relationPillText: {
    color: '#ABA5A9',
    fontSize: 12.5,
    fontWeight: '600',
  },
  relationPillTextActive: {
    color: '#FFD3B0',
  },
  searchInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#0c0d12',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    color: '#FAF4EE',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  lookupBtn: {
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#2F2520',
    borderWidth: 1,
    borderColor: 'rgba(255,195,148,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lookupBtnText: {
    color: '#FFD3B0',
    fontSize: 13,
    fontWeight: '700',
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#24201E',
    borderWidth: 1,
    borderColor: 'rgba(255,195,148,0.26)',
  },
  previewLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  previewName: {
    color: '#FAF4EE',
    fontSize: 14,
    fontWeight: '700',
  },
  previewSub: {
    color: '#ABA5A9',
    fontSize: 11.5,
  },
  primaryPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: APP_ACCENT,
  },
  primaryPillBtnText: {
    color: '#281306',
    fontSize: 12.5,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.45,
  },
  wechatShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  wechatShareBtnText: {
    color: '#FFE4CD',
    fontSize: 12.5,
    fontWeight: '600',
  },
  errorText: {
    color: '#F08A8E',
    fontSize: 12,
  },
  manageCard: {
    padding: 13,
    borderRadius: 14,
    backgroundColor: '#24201E',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,195,148,0.16)',
    gap: 8,
  },
  manageCardTitle: {
    color: '#FAF4EE',
    fontSize: 13.5,
    fontWeight: '600',
  },
  manageCardSub: {
    color: '#ABA5A9',
    fontSize: 11.5,
    lineHeight: 16,
  },
  invisibleRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 13,
    borderRadius: 14,
    backgroundColor: '#24201E',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  invisibleRowCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  invisibleTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unbindTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  unbindTriggerText: {
    color: '#F08A8E',
    fontSize: 13,
    fontWeight: '600',
  },
  unbindConfirmBox: {
    padding: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(240, 138, 142, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(240, 138, 142, 0.35)',
    gap: 10,
  },
  unbindConfirmText: {
    color: '#FAD4D6',
    fontSize: 12,
    lineHeight: 18,
  },
  unbindConfirmActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  unbindCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  unbindCancelText: {
    color: '#E5E4DF',
    fontSize: 12,
    fontWeight: '600',
  },
  unbindDangerBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#E15C62',
  },
  unbindDangerText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  roomQuickCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 14,
    backgroundColor: '#1C1D20',
    gap: 12,
  },
  roomQuickCardLive: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.42)',
    backgroundColor: '#231916',
  },
  roomCompactWrap: {
    gap: 10,
  },
  roomBindStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: '#1C1D20',
  },
  roomBindStripIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(249, 115, 22, 0.15)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 184, 128, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomQuickTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  roomQuickPeer: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  roomQuickPeerText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  roomQuickNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  roomQuickName: {
    color: '#FAF4EE',
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  roomQuickBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  roomQuickBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  roomQuickStatus: {
    color: '#ABA5A9',
    fontSize: 12,
  },
  roomQuickManageBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  roomQuickManageText: {
    color: '#ABA5A9',
    fontSize: 11.5,
    fontWeight: '600',
  },
  roomQuickCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: APP_ACCENT,
  },
  roomQuickCtaText: {
    color: '#281306',
    fontSize: 14,
    fontWeight: '700',
  },
  foyerFooter: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    gap: 10,
  },
  foyerStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  foyerStatusText: {
    color: '#C9B3A4',
    fontSize: 12,
    textAlign: 'center',
    flexShrink: 1,
  },
  foyerBindCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 195, 148, 0.34)',
  },
  foyerBindCtaText: {
    color: vipColors.gold,
    fontSize: 13,
    fontWeight: '700',
  },
  roomBindNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: '#1E1818',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.24)',
    marginBottom: 14,
  },
  roomBindNudgeCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  roomBindNudgeTitle: {
    color: vipColors.gold,
    fontSize: 13,
    fontWeight: '700',
  },
  roomBindNudgeSub: {
    color: '#C9B3A4',
    fontSize: 11.5,
  },
  watchBanner: {
    marginHorizontal: 24,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: '#261A16',
    borderWidth: 1,
    borderColor: 'rgba(249, 115, 22, 0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  watchBannerLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  watchBannerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  watchBannerTitle: {
    color: '#FFF4EA',
    fontSize: 13,
    fontWeight: '700',
  },
  watchBannerSub: {
    color: '#FFC299',
    fontSize: 11.5,
  },
  watchBannerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: APP_ACCENT,
  },
  watchBannerBtnText: {
    color: '#281306',
    fontSize: 12,
    fontWeight: '700',
  },
});
