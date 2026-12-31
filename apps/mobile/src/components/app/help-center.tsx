import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ImagePlus,
  Inbox,
  MessageCircle,
  ScanLine,
  Sparkles,
  SquarePen,
  X,
} from 'lucide-react-native';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_LABELS,
  FEEDBACK_MAX_ATTACHMENTS,
  FEEDBACK_STATUS_LABELS,
  type ClientFeedbackItem,
  type FeedbackCategory,
} from '@yiqikan/shared';
import { ProfileHeader, ProfileRow, profileStyles as s } from './profile-ui';
import { SupportVerificationCard } from './support-verification-card';
import {
  clearUnreadFeedbackCache,
  DEVELOPER_EMAIL,
  DEVELOPER_XHS_URL,
  feedbackDiagnostics,
  feedbackDraftKey,
  listFeedback,
  loadFeedbackDraft,
  markFeedbackRepliesSeen,
  newFeedbackRequestId,
  openDeveloperProfile,
  selectFeedbackScreenshot,
  submitFeedback,
  uploadFeedbackScreenshot,
} from '../../services/help-feedback';
import { useRoomStore } from '../../store/useRoomStore';

type Page = 'home' | 'compose' | 'tickets' | 'contact' | 'verify' | 'receipt';
type Submission = Parameters<typeof submitFeedback>[0];
type LocalAttachment = { localKey: string; uri: string; imageId: string | null; uploading: boolean };

const SYMPTOM_CHIPS: Record<FeedbackCategory, readonly string[]> = {
  playback: ['画面不同步', '一直转圈 / 黑屏', '声音和画面错位', '切换集数没同步'],
  room: ['连麦没声音 / 有回音', '房间容易断连', '进不去对方房间', '弹幕发不出去'],
  account: ['VIP 未到账', '小红书审核问题', '登录 / 换绑异常', '账号受限复核'],
  suggestion: ['希望支持新视频站', '双人小游戏建议', '界面体验优化', '其他功能建议'],
};

const CATEGORY_PLACEHOLDERS: Record<FeedbackCategory, string> = {
  playback: '例如：在某个视频站看剧时，房主暂停后我这边还在播放，或一直加载不出画面……',
  room: '例如：进入房间开启语音后听不到对方声音，或切后台回来后连接断开……',
  account: '例如：已支付或提交小红书链接后 VIP 未生效，或登录绑定遇到提示……',
  suggestion: '欢迎告诉我们你想增加的新功能、想看的视频站，或者哪里用着不顺手……',
};

const FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: '为什么我和对方的画面不同步？',
    a: '请确认双方打开的是同一部视频和同一集数，成员可在房间控制栏点「同步房主」。若持续偏差，请提交问题并附带运行诊断。',
  },
  {
    q: '视频一直加载、黑屏或播放失败怎么办？',
    a: '可先切换清晰度或刷新当前网页；部分第三方站点受网络线路影响较大。提交反馈时可附 1 张当前页面截图，方便我们快速排查。',
  },
  {
    q: '连麦听不到声音或有回音怎么办？',
    a: '请确认系统已授予麦克风权限，双方尽量佩戴耳机或在语音栏微调人声/影片音量平衡。',
  },
  {
    q: 'VIP 未到账或账号受限如何处理？',
    a: '在「提交问题」选择「账号与限制」并说明情况。需要核验设备身份时，再按开发者指引生成客服核验码。',
  },
];

const STATUS_BADGE_COLORS: Record<ClientFeedbackItem['status'], { bg: string; border: string; text: string }> = {
  pending: { bg: 'rgba(251, 191, 36, 0.14)', border: 'rgba(251, 191, 36, 0.34)', text: '#FCD34D' },
  processing: { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.34)', text: '#7DD3FC' },
  replied: { bg: 'rgba(166, 219, 191, 0.16)', border: 'rgba(166, 219, 191, 0.4)', text: '#A6DBBF' },
  closed: { bg: 'rgba(255, 255, 255, 0.06)', border: 'rgba(255, 255, 255, 0.14)', text: '#ABA5A9' },
};

export function HelpCenter({
  active,
  accountId,
  bundleVersion,
  errorCode,
  onBack,
  onBackHandlerChange,
  copyFeedback,
  initiallyVerify = false,
  unreadReplyCount = 0,
  onRepliesRead,
}: {
  active: boolean;
  accountId: string | null;
  bundleVersion: string;
  errorCode: string | null;
  onBack: () => void;
  onBackHandlerChange: (handler: (() => boolean) | null) => void;
  copyFeedback: () => void;
  initiallyVerify?: boolean;
  unreadReplyCount?: number;
  onRepliesRead?: () => void;
}) {
  const [page, setPage] = useState<Page>(initiallyVerify ? 'verify' : 'home');
  const [category, setCategory] = useState<FeedbackCategory>('playback');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<LocalAttachment[]>([]);
  const [consent, setConsent] = useState(true);
  const [showDiagDetails, setShowDiagDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<ClientFeedbackItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [receipt, setReceipt] = useState<ClientFeedbackItem | null>(null);
  const [question, setQuestion] = useState<number | null>(null);

  const mounted = useRef(true);
  const sequence = useRef(0);
  const requestId = useRef(newFeedbackRequestId());
  const pending = useRef<Submission | null>(null);
  const draftLoaded = useRef(false);
  const writes = useRef(Promise.resolve());
  const latestDraft = useRef<Record<string, unknown> | null>(null);
  const dirty = useRef(false);
  const diagnostic = useRef(feedbackDiagnostics(bundleVersion, errorCode));
  const scroll = useRef<ScrollView | null>(null);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page]);

  const toast = (value: string) => useRoomStore.getState().showToast(value);
  const draftKey = accountId ? feedbackDraftKey(accountId) : null;
  const uploadedAttachments = attachments.filter(item => item.imageId).map(item => ({ id: item.imageId!, uri: item.uri }));
  const hasUploadingAttachment = attachments.some(item => item.uploading);

  latestDraft.current =
    description.trim() || uploadedAttachments.length
      ? {
          category,
          description,
          requestId: requestId.current,
          updatedAt: Date.now(),
          pending: pending.current,
          ...(uploadedAttachments.length ? { attachments: uploadedAttachments } : {}),
        }
      : null;

  function storeDraft() {
    if (!draftKey || !draftLoaded.current) return;
    const value = latestDraft.current;
    writes.current = writes.current
      .catch(() => {})
      .then(() => (value ? AsyncStorage.setItem(draftKey, JSON.stringify(value)) : AsyncStorage.removeItem(draftKey)));
    void writes.current.catch(() => {
      if (mounted.current) toast('本地草稿保存失败，请暂时不要关闭页面');
    });
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      sequence.current++;
      storeDraft();
    };
  }, [draftKey]);

  useEffect(() => {
    if (!accountId) return;
    let valid = true;
    void loadFeedbackDraft(accountId).then(value => {
      if (!valid) return;
      draftLoaded.current = true;
      if (dirty.current) return;
      if (value) {
        setCategory(value.category);
        setDescription(value.description);
        requestId.current = value.requestId;
        if (Array.isArray(value.attachments) && value.attachments.length) {
          setAttachments(
            value.attachments.slice(0, FEEDBACK_MAX_ATTACHMENTS).map(a => ({
              localKey: a.id,
              uri: a.uri,
              imageId: a.id,
              uploading: false,
            })),
          );
        }
        if (
          value.pending &&
          value.pending.requestId === value.requestId &&
          value.pending.description === value.description.trim() &&
          value.pending.category === value.category
        ) {
          pending.current = value.pending;
          setConsent(Boolean(value.pending.diagnostics));
        }
      }
      draftLoaded.current = true;
    });
    return () => {
      valid = false;
    };
  }, [accountId]);

  useEffect(() => {
    if (!draftLoaded.current) return;
    const timer = setTimeout(storeDraft, 350);
    return () => clearTimeout(timer);
  }, [category, description, consent, attachments]);

  function go(next: Page) {
    sequence.current++;
    setBusy(false);
    setError('');
    if (page === 'compose') storeDraft();
    if (next === 'compose') {
      diagnostic.current = feedbackDiagnostics(bundleVersion, errorCode);
    }
    setPage(next);
  }

  function back() {
    if (page !== 'home') {
      go('home');
      return true;
    }
    return false;
  }

  useEffect(() => {
    if (!active) {
      sequence.current++;
      setBusy(false);
      storeDraft();
    }
    onBackHandlerChange(active ? back : null);
    return () => onBackHandlerChange(null);
  }, [active, page, draftKey]);

  async function load(more = false) {
    if (busy) return;
    const ticket = ++sequence.current;
    setBusy(true);
    setError('');
    try {
      const result = await listFeedback(more ? cursor : null);
      if (mounted.current && ticket === sequence.current) {
        let merged: ClientFeedbackItem[] = result.items;
        setItems(old => {
          merged = more ? [...old, ...result.items.filter(i => !old.some(o => o.id === i.id))] : result.items;
          return merged;
        });
        setCursor(result.nextCursor);
        setLoaded(true);
        if (accountId && markFeedbackRepliesSeen) {
          void markFeedbackRepliesSeen(accountId, result.items);
          clearUnreadFeedbackCache?.();
          onRepliesRead?.();
        }
      }
    } catch (e) {
      if (mounted.current && ticket === sequence.current) setError(e instanceof Error ? e.message : '获取失败');
    } finally {
      if (mounted.current && ticket === sequence.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (page === 'tickets' && active) void load();
  }, [page, active]);

  function edited() {
    dirty.current = true;
    if (pending.current) {
      requestId.current = newFeedbackRequestId();
      pending.current = null;
    }
    setError('');
  }

  function applySymptom(label: string) {
    edited();
    const token = `【${label}】`;
    setDescription(current => {
      if (current.includes(token)) return current.replace(token, '').replace(/^\s+/, '');
      const next = current.trim() ? `${token} ${current.trim()}` : `${token} `;
      return next.slice(0, 1500);
    });
  }

  async function pickScreenshot() {
    if (busy || attachments.length >= FEEDBACK_MAX_ATTACHMENTS) return;
    if (!selectFeedbackScreenshot || !uploadFeedbackScreenshot) {
      setError('当前环境暂不支持选择截图');
      return;
    }
    setError('');
    try {
      const picked = await selectFeedbackScreenshot();
      if (!picked || !mounted.current) return;
      const localKey = newFeedbackRequestId();
      edited();
      setAttachments(prev => [...prev, { localKey, uri: picked.uri, imageId: null, uploading: true }]);
      try {
        const imageId = await uploadFeedbackScreenshot(picked.base64, localKey);
        if (!mounted.current) return;
        setAttachments(prev => prev.map(a => (a.localKey === localKey ? { ...a, imageId, uploading: false } : a)));
      } catch (uploadErr) {
        if (!mounted.current) return;
        setAttachments(prev => prev.filter(a => a.localKey !== localKey));
        setError(uploadErr instanceof Error ? uploadErr.message : '截图上传失败，请重试');
      }
    } catch (pickErr) {
      if (mounted.current) setError(pickErr instanceof Error ? pickErr.message : '选择截图失败');
    }
  }

  function removeScreenshot(localKey: string) {
    edited();
    setAttachments(prev => prev.filter(a => a.localKey !== localKey));
  }

  async function submit() {
    if (busy || hasUploadingAttachment) return;
    if (description.trim().length < 5) {
      setError('请再描述具体一点，至少填写 5 个字');
      return;
    }
    const ticket = ++sequence.current;
    setBusy(true);
    setError('');
    if (!pending.current) {
      const attachmentIds = attachments.map(a => a.imageId).filter((id): id is string => Boolean(id));
      pending.current = {
        requestId: requestId.current,
        category,
        description: description.trim(),
        ...(consent ? { diagnostics: diagnostic.current } : {}),
        ...(attachmentIds.length ? { attachments: attachmentIds } : {}),
      };
    }
    const payload = pending.current;
    latestDraft.current = {
      category,
      description,
      requestId: requestId.current,
      updatedAt: Date.now(),
      pending: payload,
      ...(uploadedAttachments.length ? { attachments: uploadedAttachments } : {}),
    };
    storeDraft();
    try {
      const value = await submitFeedback(payload);
      if (!mounted.current || ticket !== sequence.current) return;
      latestDraft.current = null;
      pending.current = null;
      requestId.current = newFeedbackRequestId();
      setDescription('');
      setAttachments([]);
      storeDraft();
      setReceipt(value);
      setPage('receipt');
    } catch (e) {
      if (mounted.current && ticket === sequence.current) {
        setError((e instanceof Error ? e.message : '提交失败') + '。内容已保留，可重试或联系开发者。');
      }
    } finally {
      if (mounted.current && ticket === sequence.current) setBusy(false);
    }
  }

  const titles: Record<Page, string> = {
    home: '帮助与反馈',
    compose: '提交问题',
    tickets: '我的反馈',
    contact: '联系开发者',
    verify: '客服身份核验',
    receipt: '提交结果',
  };

  const button = (label: string, fn: () => void, testID?: string, secondary = false) => (
    <TouchableOpacity
      testID={testID}
      accessibilityRole="button"
      disabled={busy || hasUploadingAttachment || (!accountId && ['提交问题', '提交反馈'].includes(label))}
      onPress={fn}
      style={[secondary ? s.secondary : s.primary, (busy || hasUploadingAttachment) && { opacity: 0.5 }]}
    >
      <Text style={secondary ? s.text : s.primaryText}>{label}</Text>
    </TouchableOpacity>
  );

  const copy = async (value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      toast('已复制');
    } catch {
      toast('复制失败，请重试');
    }
  };

  const diag = diagnostic.current;
  const diagSummaryParts = [
    diag.platform === 'ios' ? 'iOS' : 'Android',
    diag.siteHost ? `站点 ${diag.siteHost}` : null,
    diag.errorCode ? `错误 ${diag.errorCode}` : null,
    diag.recentErrors?.length ? `${diag.recentErrors.length} 条异常记录` : null,
  ].filter(Boolean);

  return (
    <View style={s.page}>
      <ProfileHeader title={titles[page]} onBack={() => { if (!back()) onBack(); }} />
      <ScrollView ref={scroll} indicatorStyle="black" keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
        {page === 'home' && (
          <>
            <View style={localStyles.heroCard}>
              <View style={localStyles.heroBadge}>
                <Sparkles size={12} color="#FFC394" />
                <Text style={localStyles.heroBadgeText}>独立开发者直连处理</Text>
              </View>
              <Text style={localStyles.heroTitle}>遇到问题，直接告诉我</Text>
              <Text style={localStyles.heroDesc}>
                可附带最多 {FEEDBACK_MAX_ATTACHMENTS} 张问题截图和自动故障诊断，开发者回复会在「我的反馈」第一时间提醒你。
              </Text>
              <View style={localStyles.heroActions}>
                <TouchableOpacity
                  testID="btn-submit-problem"
                  accessibilityRole="button"
                  disabled={busy || !accountId}
                  onPress={() => go('compose')}
                  style={[localStyles.primaryCta, (!accountId || busy) && { opacity: 0.5 }]}
                >
                  <SquarePen size={15} color="#281306" />
                  <Text style={localStyles.primaryCtaText}>提交问题</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="btn-contact-developer"
                  accessibilityRole="button"
                  onPress={() => go('contact')}
                  style={localStyles.secondaryCta}
                >
                  <MessageCircle size={15} color="#FFE4CD" />
                  <Text style={localStyles.secondaryCtaText}>小红书联系</Text>
                </TouchableOpacity>
              </View>
              {!accountId && <Text style={localStyles.heroHint}>联网获取用户编号后即可提交问题，也可直接联系开发者。</Text>}
            </View>

            <View style={[s.group, { marginTop: 14 }]}>
              <ProfileRow
                title="我的反馈"
                subtitle={unreadReplyCount > 0 ? `有 ${unreadReplyCount} 条开发者新回复，点此查看` : '查看处理进度与开发者回复'}
                meta={unreadReplyCount > 0 ? '新回复' : undefined}
                icon={Inbox}
                onPress={() => go('tickets')}
                testID="btn-my-feedback"
              />
              <ProfileRow
                divider
                title="客服身份核验"
                subtitle="仅在开发者要求核验账号时使用"
                icon={ScanLine}
                onPress={() => go('verify')}
                testID="btn-support-verification"
              />
            </View>

            <Text style={[s.label, { marginTop: 20 }]}>常见问题</Text>
            <View style={localStyles.faqCard}>
              {FAQS.map((entry, index) => {
                const open = question === index;
                return (
                  <View key={entry.q} style={index > 0 ? localStyles.faqDivider : undefined}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ expanded: open }}
                      onPress={() => setQuestion(open ? null : index)}
                      style={localStyles.faqRow}
                    >
                      <Text style={localStyles.faqQ}>{entry.q}</Text>
                      {open ? <ChevronUp size={16} color="#FFC299" /> : <ChevronDown size={16} color="#8D8790" />}
                    </TouchableOpacity>
                    {open && <Text style={localStyles.faqA}>{entry.a}</Text>}
                  </View>
                );
              })}
            </View>

            <TouchableOpacity testID="btn-copy-feedback" onPress={copyFeedback} style={s.link}>
              <Text style={s.linkText}>复制本机诊断摘要</Text>
            </TouchableOpacity>
          </>
        )}

        {page === 'compose' && (
          <>
            <Text style={localStyles.sectionLabel}>1. 问题类型</Text>
            <View style={localStyles.chipWrap}>
              {FEEDBACK_CATEGORIES.map(key => {
                const selected = key === category;
                return (
                  <TouchableOpacity
                    key={key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={busy}
                    testID={`feedback-category-${key}`}
                    onPress={() => {
                      edited();
                      setCategory(key);
                    }}
                    style={[localStyles.catChip, selected && localStyles.catChipActive]}
                  >
                    <Text style={[localStyles.catChipText, selected && localStyles.catChipTextActive]}>
                      {FEEDBACK_CATEGORY_LABELS[key]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={localStyles.sectionLabel}>快捷症状（点选自动填入）</Text>
            <View style={localStyles.chipWrap}>
              {SYMPTOM_CHIPS[category].map(label => {
                const activeChip = description.includes(`【${label}】`);
                return (
                  <TouchableOpacity
                    key={label}
                    testID={`feedback-symptom-${label}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activeChip }}
                    disabled={busy}
                    onPress={() => applySymptom(label)}
                    style={[localStyles.symptomChip, activeChip && localStyles.symptomChipActive]}
                  >
                    <Text style={[localStyles.symptomText, activeChip && localStyles.symptomTextActive]}>
                      {activeChip ? `✓ ${label}` : `+ ${label}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={localStyles.fieldHeadRow}>
              <Text style={localStyles.sectionLabel}>2. 问题描述</Text>
              <Text style={localStyles.charCount}>{description.length}/1500</Text>
            </View>
            <TextInput
              testID="feedback-description"
              accessibilityLabel="问题描述"
              editable={!busy}
              value={description}
              multiline
              maxLength={1500}
              textAlignVertical="top"
              placeholder={CATEGORY_PLACEHOLDERS[category]}
              placeholderTextColor="#7D7884"
              onChangeText={value => {
                edited();
                setDescription(value);
              }}
              style={[s.input, localStyles.descInput]}
            />

            <View style={localStyles.fieldHeadRow}>
              <Text style={localStyles.sectionLabel}>3. 问题截图（选填，最多 {FEEDBACK_MAX_ATTACHMENTS} 张）</Text>
              <Text style={localStyles.charCount}>{attachments.length}/{FEEDBACK_MAX_ATTACHMENTS}</Text>
            </View>
            <View style={localStyles.mediaRow}>
              {attachments.map(att => (
                <View key={att.localKey} style={localStyles.thumbWrap}>
                  <Image source={{ uri: att.uri }} style={localStyles.thumbImg} resizeMode="cover" />
                  {att.uploading && (
                    <View style={localStyles.thumbOverlay}>
                      <ActivityIndicator size="small" color="#FFC299" />
                    </View>
                  )}
                  {!att.uploading && (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="移除这张截图"
                      onPress={() => removeScreenshot(att.localKey)}
                      style={localStyles.thumbRemove}
                    >
                      <X size={12} color="#FFFFFF" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
              {attachments.length < FEEDBACK_MAX_ATTACHMENTS && (
                <TouchableOpacity
                  testID="btn-add-feedback-image"
                  accessibilityRole="button"
                  accessibilityLabel="添加问题截图"
                  disabled={busy}
                  onPress={() => void pickScreenshot()}
                  style={localStyles.addThumbBtn}
                >
                  <ImagePlus size={20} color="#FFC299" />
                  <Text style={localStyles.addThumbText}>添加截图</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={localStyles.diagCard}>
              <View style={localStyles.diagSwitchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={localStyles.diagTitle}>自动附带运行诊断</Text>
                  <Text style={localStyles.diagSub} numberOfLines={1}>
                    {consent ? diagSummaryParts.join(' · ') : '已关闭 · 仅发送文字与截图'}
                  </Text>
                </View>
                <Switch
                  testID="feedback-diagnostics-consent"
                  accessibilityLabel="附带诊断信息"
                  disabled={busy}
                  value={consent}
                  onValueChange={value => {
                    edited();
                    setConsent(value);
                  }}
                  trackColor={{ false: '#3A3742', true: '#C86D3B' }}
                />
              </View>
              {consent && (
                <>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setShowDiagDetails(v => !v)}
                    style={localStyles.diagToggle}
                  >
                    <Text style={localStyles.diagToggleText}>
                      {showDiagDetails ? '收起诊断详情' : '查看将附带的脱敏诊断信息（不含聊天与私密链接）'}
                    </Text>
                  </TouchableOpacity>
                  {showDiagDetails && (
                    <View style={localStyles.diagDetailBox}>
                      <Text style={localStyles.diagDetailText}>
                        平台：{diag.platform} · 系统：{diag.osVersion} · 设备：{diag.model}
                        {'\n'}版本：{diag.appVersion}（热更 {diag.bundleVersion}）
                        {'\n'}房间：{diag.roomState || 'idle'} · 语音：{diag.voiceState || 'idle'}
                        {diag.siteHost ? `\n当前站点域名：${diag.siteHost}` : ''}
                        {'\n'}错误码：{diag.errorCode || '无'}
                        {diag.recentErrors?.length ? `\n最近异常：${diag.recentErrors.slice(-3).join(' | ')}` : ''}
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>

            {error && <Text role="alert" style={s.error}>{error}</Text>}
            {button(
              hasUploadingAttachment ? '截图上传中…' : busy ? '提交中…' : '提交反馈',
              () => void submit(),
              'btn-send-feedback',
            )}
            <Text style={localStyles.privacyNote}>
              截图与诊断信息仅在你确认提交时上传，30 天后自动清理；请勿填写账号密码等敏感信息。
            </Text>
            <TouchableOpacity style={s.link} onPress={() => go('contact')}>
              <Text style={s.linkText}>暂时无法提交？去小红书联系开发者</Text>
            </TouchableOpacity>
          </>
        )}

        {page === 'receipt' && receipt && (
          <View style={localStyles.receiptWrap}>
            <View style={localStyles.receiptOrb}>
              <Check size={34} color="#A6DBBF" strokeWidth={2.5} />
            </View>
            <Text style={localStyles.receiptTitle}>问题已收到</Text>
            <Text style={localStyles.receiptDesc}>
              开发者处理后会第一时间回复到「我的反馈」，有新回复会在「我的」页面亮起提示。
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => void copy(receipt.reference)}
              style={localStyles.refCard}
            >
              <Text style={localStyles.refLabel}>反馈编号（点此复制）</Text>
              <Text selectable style={localStyles.refCode}>{receipt.reference}</Text>
            </TouchableOpacity>
            <View style={{ width: '100%' }}>
              {button('查看我的反馈', () => go('tickets'), 'btn-view-submitted-feedback')}
            </View>
          </View>
        )}

        {page === 'tickets' && (
          <>
            <TouchableOpacity style={s.link} disabled={busy} onPress={() => void load()} testID="btn-refresh-feedback">
              <Text style={s.linkText}>{busy ? '正在刷新…' : '刷新处理进展'}</Text>
            </TouchableOpacity>
            {busy && !loaded && <ActivityIndicator color="#FFC299" style={{ marginVertical: 20 }} />}
            {error && <Text role="alert" style={s.error}>{error}</Text>}
            {loaded && !items.length && !busy && (
              <View style={localStyles.emptyTickets}>
                <Inbox size={28} color="#8D8790" />
                <Text style={localStyles.emptyTicketsTitle}>你还没有提交过反馈</Text>
                <Text style={localStyles.emptyTicketsDesc}>遇到播放卡顿、不同步或有新想法，随时告诉我</Text>
                <View style={{ width: '100%', marginTop: 8 }}>
                  {button('去提交问题', () => go('compose'))}
                </View>
              </View>
            )}
            {items.map(item => {
              const badge = STATUS_BADGE_COLORS[item.status] ?? STATUS_BADGE_COLORS.pending;
              return (
                <View key={item.id} style={localStyles.ticketCard}>
                  <View style={localStyles.ticketHead}>
                    <Text style={localStyles.ticketCat}>{FEEDBACK_CATEGORY_LABELS[item.category]}</Text>
                    <View style={[localStyles.statusPill, { backgroundColor: badge.bg, borderColor: badge.border }]}>
                      <Text style={[localStyles.statusPillText, { color: badge.text }]}>
                        {FEEDBACK_STATUS_LABELS[item.status]}
                      </Text>
                    </View>
                  </View>
                  <Text selectable style={localStyles.ticketBody}>{item.description}</Text>
                  {!!item.attachments?.length && (
                    <Text style={localStyles.ticketAttachTag}>已附带 {item.attachments.length} 张问题截图</Text>
                  )}
                  {item.reply && (
                    <View style={localStyles.replyBubble}>
                      <Text style={localStyles.replyAuthor}>开发者回复</Text>
                      <Text selectable style={localStyles.replyText}>{item.reply}</Text>
                    </View>
                  )}
                  <Text selectable style={localStyles.ticketMeta}>
                    {item.reference} · {new Date(item.createdAt).toLocaleString('zh-CN')}
                  </Text>
                </View>
              );
            })}
            {cursor && button('加载更多', () => void load(true), undefined, true)}
          </>
        )}

        {page === 'contact' && (
          <>
            <View style={localStyles.heroCard}>
              <Text style={localStyles.heroTitle}>异起看开发者</Text>
              <Text style={localStyles.heroDesc}>
                在小红书聊聊使用体验，也欢迎告诉我你想要的新功能。私信时附上反馈编号，方便快速定位你的记录。
              </Text>
            </View>
            <View style={{ marginTop: 14 }}>
              {button('打开小红书主页', () => {
                void openDeveloperProfile().catch(() => {
                  setError('未能打开小红书，请复制主页链接到浏览器打开。');
                });
              }, 'btn-open-xiaohongshu')}
              {button('复制主页链接', () => void copy(DEVELOPER_XHS_URL), 'btn-copy-xiaohongshu', true)}
            </View>
            {error && <Text role="alert" style={s.error}>{error}</Text>}
            <View style={[s.group, { marginTop: 20 }]}>
              <ProfileRow title="先提交问题" subtitle="附截图和诊断，定位更快" icon={SquarePen} onPress={() => go('compose')} />
              <ProfileRow divider title="复制诊断摘要" icon={Copy} onPress={copyFeedback} />
            </View>
            <TouchableOpacity style={s.link} onPress={() => void copy(DEVELOPER_EMAIL)}>
              <Text style={s.linkText}>复制联系邮箱</Text>
            </TouchableOpacity>
          </>
        )}

        {page === 'verify' && (
          <>
            <Text style={[s.title, { marginTop: 14 }]}>确认是你在操作</Text>
            <Text style={[s.caption, { marginVertical: 14 }]}>
              仅在开发者要求核验账号时使用。核验不代表自动解封，普通问题反馈无需生成。
            </Text>
            <View style={s.group}>
              <SupportVerificationCard active={active && page === 'verify'} />
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const localStyles = StyleSheet.create({
  heroCard: {
    marginTop: 8,
    borderRadius: 18,
    backgroundColor: '#1E171D',
    borderWidth: 1,
    borderColor: 'rgba(255, 184, 128, 0.24)',
    padding: 16,
    gap: 10,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 194, 153, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.34)',
  },
  heroBadgeText: { color: '#FFD3B0', fontSize: 11, fontWeight: '600' },
  heroTitle: { color: '#FAF4EE', fontSize: 19, fontWeight: '700', lineHeight: 26 },
  heroDesc: { color: '#C9BDB9', fontSize: 13, lineHeight: 19 },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryCta: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#F97316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  primaryCtaText: { color: '#281306', fontSize: 14, fontWeight: '700' },
  secondaryCta: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.28)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  secondaryCtaText: { color: '#FFE4CD', fontSize: 13.5, fontWeight: '600' },
  heroHint: { color: '#9D939A', fontSize: 11.5, lineHeight: 17 },

  faqCard: {
    backgroundColor: '#15151C',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  faqDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255, 255, 255, 0.08)' },
  faqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 14,
  },
  faqQ: { flex: 1, color: '#FAF4EE', fontSize: 14, fontWeight: '500', lineHeight: 20 },
  faqA: { color: '#ABA5A9', fontSize: 12.5, lineHeight: 19, paddingHorizontal: 15, paddingBottom: 14 },

  sectionLabel: { color: '#D8CEC9', fontSize: 12.5, fontWeight: '600', marginTop: 12, marginBottom: 8 },
  fieldHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 8 },
  charCount: { color: '#86808C', fontSize: 11.5, fontVariant: ['tabular-nums'] },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 11,
    backgroundColor: '#17171F',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  catChipActive: {
    backgroundColor: 'rgba(249, 115, 22, 0.18)',
    borderColor: 'rgba(255, 194, 153, 0.45)',
  },
  catChipText: { color: '#B7B0BA', fontSize: 13, fontWeight: '500' },
  catChipTextActive: { color: '#FFD3B0', fontWeight: '700' },

  symptomChip: {
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  symptomChipActive: {
    backgroundColor: 'rgba(255, 194, 153, 0.14)',
    borderColor: 'rgba(255, 194, 153, 0.38)',
  },
  symptomText: { color: '#A9A2AD', fontSize: 12 },
  symptomTextActive: { color: '#FFE4CD', fontWeight: '600' },

  descInput: { minHeight: 124, paddingTop: 12, paddingBottom: 12 },

  mediaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  thumbWrap: {
    width: 78,
    height: 78,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#1B1922',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addThumbBtn: {
    width: 78,
    height: 78,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 194, 153, 0.34)',
    backgroundColor: 'rgba(255, 194, 153, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addThumbText: { color: '#E1C9BD', fontSize: 11, fontWeight: '500' },

  diagCard: {
    marginTop: 14,
    marginBottom: 14,
    borderRadius: 14,
    backgroundColor: '#15151C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 13,
    gap: 8,
  },
  diagSwitchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  diagTitle: { color: '#FAF4EE', fontSize: 13.5, fontWeight: '600' },
  diagSub: { color: '#9D97A2', fontSize: 11.5 },
  diagToggle: { alignSelf: 'flex-start', paddingVertical: 2 },
  diagToggleText: { color: '#EEB499', fontSize: 11.5, fontWeight: '500' },
  diagDetailBox: {
    backgroundColor: 'rgba(0, 0, 0, 0.26)',
    borderRadius: 10,
    padding: 10,
  },
  diagDetailText: { color: '#A9A2AD', fontSize: 11.5, lineHeight: 17 },
  privacyNote: { color: '#86808C', fontSize: 11.5, lineHeight: 17, marginTop: 10 },

  receiptWrap: { alignItems: 'center', paddingVertical: 28, gap: 12 },
  receiptOrb: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(166, 219, 191, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(166, 219, 191, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptTitle: { color: '#FAF4EE', fontSize: 21, fontWeight: '700' },
  receiptDesc: { color: '#B8B0BC', fontSize: 13, lineHeight: 20, textAlign: 'center', paddingHorizontal: 10 },
  refCard: {
    width: '100%',
    borderRadius: 14,
    backgroundColor: '#15151C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 194, 153, 0.24)',
    padding: 14,
    alignItems: 'center',
    gap: 4,
    marginVertical: 8,
  },
  refLabel: { color: '#A9A2AD', fontSize: 11.5 },
  refCode: { color: '#FFD3B0', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },

  emptyTickets: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTicketsTitle: { color: '#FAF4EE', fontSize: 16, fontWeight: '600', marginTop: 4 },
  emptyTicketsDesc: { color: '#9D97A2', fontSize: 12.5, textAlign: 'center' },

  ticketCard: {
    backgroundColor: '#15151C',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 15,
    marginBottom: 12,
    gap: 10,
  },
  ticketHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  ticketCat: { color: '#FAF4EE', fontSize: 14, fontWeight: '700' },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  ticketBody: { color: '#E2DAE0', fontSize: 13.5, lineHeight: 20 },
  ticketAttachTag: { color: '#EEB499', fontSize: 11.5, fontWeight: '500' },
  replyBubble: {
    backgroundColor: 'rgba(166, 219, 191, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(166, 219, 191, 0.3)',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  replyAuthor: { color: '#A6DBBF', fontSize: 11.5, fontWeight: '700' },
  replyText: { color: '#E9F7EF', fontSize: 13, lineHeight: 19 },
  ticketMeta: { color: '#86808C', fontSize: 11, fontVariant: ['tabular-nums'] },
});
