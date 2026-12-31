import React, { useEffect, useMemo, useState } from 'react';
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
  ChevronRight,
  ClipboardPaste,
  Film,
  Globe,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import {
  APP_ACCENT,
  appControlColors as colors,
} from '../../theme/colors';
import { haptics } from '../../services/haptics';
import {
  CUSTOM_SITE_COLORS,
  MAX_CUSTOM_SITES,
  addCustomSite,
  canonicalCompareUrl,
  deriveSiteName,
  extractSiteDomain,
  hideDefaultSite,
  loadRecentSiteCandidates,
  normalizeCustomSiteUrl,
  pickSiteColor,
  setShowLocalVideoCard,
  updateCustomSite,
  useCustomSites,
  type CustomSite,
  type RecentVisitedSite,
} from '../../services/custom-sites';
import { useResolvedSiteIcon } from '../../services/site-icon-resolver';
import { AppActionRow, AppActionSheet, AppButton, AppIconButton } from './app-ui';

export interface ManageableHomeSite {
  key: string;
  kind: 'custom' | 'default' | 'local';
  name: string;
  url: string;
  color: string;
  icon?: string;
  custom?: CustomSite;
}

function SiteMiniBadge({
  name,
  url,
  color,
  icon,
}: {
  name: string;
  url: string;
  color: string;
  icon?: string;
}) {
  const { iconUri, handleIconError } = useResolvedSiteIcon(url, icon);

  const clean = (name || extractSiteDomain(url) || '站').replace(/^[【\[\(（\s]+/, '');
  const letter = (clean.charAt(0) || '站').toUpperCase();

  return (
    <View style={[styles.miniBadge, { backgroundColor: `${color}22`, borderColor: `${color}48` }]}>
      {iconUri ? (
        <ExpoImage
          source={{ uri: iconUri }}
          style={styles.miniBadgeImage}
          contentFit="contain"
          cachePolicy="memory-disk"
          onError={handleIconError}
        />
      ) : (
        <Text style={[styles.miniBadgeLetter, { color }]}>{letter}</Text>
      )}
    </View>
  );
}

export function CustomSiteEditorSheet({
  visible,
  editingSite,
  existingUrls,
  visibleKeys,
  excludeHost,
  onClose,
  onSaved,
  onOpenDiscover,
  onOpenLocalVideo,
}: {
  visible: boolean;
  editingSite?: ManageableHomeSite | null;
  existingUrls: readonly string[];
  visibleKeys?: readonly string[];
  excludeHost?: string;
  onClose: () => void;
  onSaved?: (site: CustomSite, mode: 'added' | 'updated') => void;
  onOpenDiscover?: () => void;
  onOpenLocalVideo?: () => void;
}) {
  const isEditing = Boolean(editingSite);
  const customSitesCount = useCustomSites(state => state.data.sites.length);
  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [color, setColor] = useState<string>(CUSTOM_SITE_COLORS[0]);
  const [colorTouched, setColorTouched] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clipboardCandidate, setClipboardCandidate] = useState<{ url: string; domain: string } | null>(null);
  const [recentCandidates, setRecentCandidates] = useState<RecentVisitedSite[]>([]);
  const [quickAddedDomains, setQuickAddedDomains] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!visible) return;
    setError('');
    setBusy(false);
    setQuickAddedDomains({});
    if (editingSite) {
      setUrlInput(editingSite.url);
      setNameInput(editingSite.name);
      setColor(editingSite.color);
      setColorTouched(true);
      setClipboardCandidate(null);
      setRecentCandidates([]);
      return;
    }
    setUrlInput('');
    setNameInput('');
    setColor(CUSTOM_SITE_COLORS[0]);
    setColorTouched(false);

    let cancelled = false;
    void Clipboard.getStringAsync()
      .then(raw => {
        if (cancelled) return;
        const normalized = normalizeCustomSiteUrl(raw);
        if (!normalized) {
          setClipboardCandidate(null);
          return;
        }
        const domain = extractSiteDomain(normalized);
        if (!domain || (excludeHost && domain === excludeHost.toLowerCase().replace(/^www\./, ''))) {
          setClipboardCandidate(null);
          return;
        }
        setClipboardCandidate({ url: normalized, domain });
      })
      .catch(() => {
        if (!cancelled) setClipboardCandidate(null);
      });

    void loadRecentSiteCandidates(existingUrls, excludeHost, 4)
      .then(list => {
        if (!cancelled) setRecentCandidates(list);
      })
      .catch(() => {
        if (!cancelled) setRecentCandidates([]);
      });

    return () => {
      cancelled = true;
    };
  }, [editingSite, excludeHost, existingUrls, visible]);

  const normalizedPreviewUrl = useMemo(() => normalizeCustomSiteUrl(urlInput), [urlInput]);
  const previewDomain = useMemo(() => extractSiteDomain(normalizedPreviewUrl), [normalizedPreviewUrl]);
  const autoName = useMemo(
    () => (normalizedPreviewUrl ? deriveSiteName(normalizedPreviewUrl) : ''),
    [normalizedPreviewUrl],
  );
  const previewName = nameInput.trim() || autoName || '常用网站';

  useEffect(() => {
    if (!colorTouched && normalizedPreviewUrl) {
      setColor(pickSiteColor(normalizedPreviewUrl));
    }
  }, [colorTouched, normalizedPreviewUrl]);

  async function handlePaste() {
    try {
      const raw = (await Clipboard.getStringAsync()).trim();
      if (!raw) {
        setError('剪贴板里没有链接');
        return;
      }
      setUrlInput(raw);
      setError('');
      const normalized = normalizeCustomSiteUrl(raw);
      if (normalized && !colorTouched) {
        setColor(pickSiteColor(normalized));
      }
    } catch {
      setError('无法读取剪贴板，请长按输入框粘贴');
    }
  }

  function applyClipboardCandidate() {
    if (!clipboardCandidate) return;
    haptics.selection();
    setUrlInput(clipboardCandidate.url);
    if (!nameInput.trim()) {
      setNameInput(deriveSiteName(clipboardCandidate.url));
    }
    if (!colorTouched) {
      setColor(pickSiteColor(clipboardCandidate.url));
    }
    setClipboardCandidate(null);
    setError('');
  }

  async function handleQuickAddRecent(item: RecentVisitedSite) {
    if (busy || quickAddedDomains[item.domain]) return;
    setBusy(true);
    setError('');
    try {
      const result = await addCustomSite({
        url: item.url,
        name: item.name,
        icon: item.icon,
      });
      haptics.impact('light');
      setQuickAddedDomains(prev => ({ ...prev, [item.domain]: true }));
      onSaved?.(result.site, 'added');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '添加失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit() {
    if (busy) return;
    const normalized = normalizeCustomSiteUrl(urlInput);
    if (!normalized) {
      setError('请输入有效的网站地址，例如 bilibili.com');
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setError('');
    try {
      if (editingSite?.custom) {
        const updated = await updateCustomSite(editingSite.custom.id, {
          url: normalized,
          name: nameInput.trim() || deriveSiteName(normalized),
          color,
        });
        haptics.impact('light');
        onSaved?.(updated, 'updated');
        onClose();
      } else if (editingSite && editingSite.kind === 'default') {
        const oldKey = canonicalCompareUrl(editingSite.url);
        const nextKey = canonicalCompareUrl(normalized);
        const slotOrder = (visibleKeys ?? []).map(k => (k === oldKey ? nextKey : k));
        if (nextKey !== oldKey) {
          await hideDefaultSite(editingSite.url);
        }
        const result = await addCustomSite({
          url: normalized,
          name: nameInput.trim() || deriveSiteName(normalized),
          color,
          preserveSlotOrder: slotOrder,
        });
        haptics.impact('light');
        onSaved?.(result.site, 'updated');
        onClose();
      } else {
        const result = await addCustomSite({
          url: normalized,
          name: nameInput.trim() || deriveSiteName(normalized),
          color,
        });
        if (!result.added) {
          setError('这个网址已经在首页常用站点里了');
          return;
        }
        haptics.impact('light');
        onSaved?.(result.site, 'added');
        onClose();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请重试');
    } finally {
      setBusy(false);
    }
  }

  const reachedLimit = !isEditing && customSitesCount >= MAX_CUSTOM_SITES;

  return (
    <AppActionSheet
      visible={visible}
      tone="accent"
      heading={isEditing ? '编辑常用站点' : '添加常用网站'}
      description={isEditing ? '修改名称、网址或卡片主题色' : '仅保存在你的本机首页，点击即可直达'}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeTestID="custom-site-editor-close"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!isEditing && clipboardCandidate && !urlInput.trim() && (
          <Pressable
            testID="custom-site-clipboard-pill"
            accessibilityRole="button"
            accessibilityLabel={`填入剪贴板链接 ${clipboardCandidate.domain}`}
            onPress={applyClipboardCandidate}
            style={({ pressed }) => [styles.clipboardPill, pressed && styles.pressed]}
          >
            <ClipboardPaste size={14} color={colors.accentButton.edge} />
            <Text style={styles.clipboardPillText} numberOfLines={1}>
              发现剪贴板链接：{clipboardCandidate.domain}
            </Text>
            <Text style={styles.clipboardPillAction}>填入</Text>
          </Pressable>
        )}

        {!isEditing && onOpenDiscover && (
          <View style={styles.discoverTopSection}>
            <Pressable
              testID="custom-site-open-discover"
              accessibilityRole="button"
              accessibilityLabel="从常用网址导航一键添加"
              accessibilityHint="浏览公开网址目录，点一下就能加到首页"
              onPress={() => {
                Keyboard.dismiss();
                haptics.selection();
                onClose();
                onOpenDiscover();
              }}
              style={({ pressed }) => [styles.discoverFeaturedRow, pressed && styles.pressed]}
            >
              <View style={styles.discoverIcon}>
                <Globe size={17} color={APP_ACCENT} strokeWidth={1.95} />
              </View>
              <View style={styles.localVideoCopy}>
                <Text style={styles.localVideoTitle}>从常用网址导航一键添加</Text>
                <Text style={styles.localVideoDesc}>不用记网址，挑好点一下就能加到首页</Text>
              </View>
              <View style={styles.discoverCtaPill}>
                <Text style={styles.discoverCtaPillText}>去挑选</Text>
                <ChevronRight size={13} color="#FB923C" strokeWidth={2.2} />
              </View>
            </Pressable>
            <View style={styles.manualDivider}>
              <View style={styles.manualDividerLine} />
              <Text style={styles.manualDividerText}>或手动输入网址</Text>
              <View style={styles.manualDividerLine} />
            </View>
          </View>
        )}

        {!!normalizedPreviewUrl && (
          <View style={styles.previewWrap} testID="custom-site-preview">
            <View style={[styles.previewCard, { borderColor: `${color}45` }]}>
              <SiteMiniBadge
                name={previewName}
                url={normalizedPreviewUrl}
                color={color}
                icon={editingSite?.icon}
              />
              <View style={styles.previewCopy}>
                <Text style={styles.previewName} numberOfLines={1}>{previewName}</Text>
                <Text style={styles.previewDomain} numberOfLines={1}>{previewDomain}</Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.field}>
          <Text style={styles.label}>网址</Text>
          <View style={styles.inputRow}>
            <TextInput
              testID="custom-site-url-input"
              accessibilityLabel="网站网址"
              style={[styles.input, styles.urlInput]}
              value={urlInput}
              onChangeText={val => {
                setUrlInput(val);
                if (error) setError('');
              }}
              placeholder="输入网址，如 bilibili.com"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              returnKeyType="next"
              editable={!busy && !reachedLimit}
            />
            <AppIconButton
              label="粘贴网址"
              icon={ClipboardPaste}
              testID="custom-site-paste-btn"
              color={colors.accent}
              onPress={() => void handlePaste()}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>名称（选填）</Text>
          <TextInput
            testID="custom-site-name-input"
            accessibilityLabel="站点名称"
            style={styles.input}
            value={nameInput}
            onChangeText={val => {
              setNameInput(val);
              if (error) setError('');
            }}
            placeholder={autoName ? `留空将自动命名为「${autoName}」` : '留空将根据网址自动命名'}
            placeholderTextColor={colors.muted}
            maxLength={24}
            returnKeyType="done"
            onSubmitEditing={() => void handleSubmit()}
            editable={!busy && !reachedLimit}
          />
        </View>

        <View style={styles.colorRow}>
          <Text style={styles.colorLabel}>主题色</Text>
          <View style={styles.colorSwatches}>
            {CUSTOM_SITE_COLORS.map(swatch => {
              const selected = color.toLowerCase() === swatch.toLowerCase();
              return (
                <Pressable
                  key={swatch}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`选择主题色 ${swatch}`}
                  onPress={() => {
                    haptics.selection();
                    setColor(swatch);
                    setColorTouched(true);
                  }}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: swatch },
                    selected && styles.colorSwatchSelected,
                  ]}
                >
                  {selected && <Check size={13} color="#18120E" strokeWidth={2.8} />}
                </Pressable>
              );
            })}
          </View>
        </View>

        {!!error && <Text style={styles.errorText} accessibilityLiveRegion="polite">{error}</Text>}

        <AppButton
          testID="custom-site-submit"
          tone="accent"
          label={isEditing ? '保存修改' : '添加到首页'}
          icon={isEditing ? Check : Plus}
          busy={busy}
          disabled={reachedLimit || !urlInput.trim()}
          onPress={() => void handleSubmit()}
        />

        {!isEditing && recentCandidates.length > 0 && (
          <View style={styles.sectionBlock} testID="custom-site-recent-section">
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>最近逛过的网站</Text>
              <Text style={styles.sectionHint}>点一下直接固定到首页</Text>
            </View>
            <View style={styles.recentList}>
              {recentCandidates.map((item, idx) => {
                const added = Boolean(quickAddedDomains[item.domain]);
                const itemColor = pickSiteColor(item.url);
                return (
                  <View
                    key={item.domain}
                    style={[styles.recentRow, idx > 0 && styles.recentRowBorder]}
                  >
                    <SiteMiniBadge
                      name={item.name}
                      url={item.url}
                      color={itemColor}
                      icon={item.icon}
                    />
                    <View style={styles.recentCopy}>
                      <Text style={styles.recentName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.recentDomain} numberOfLines={1}>{item.domain}</Text>
                    </View>
                    <Pressable
                      testID={`custom-site-recent-add-${item.domain}`}
                      accessibilityRole="button"
                      accessibilityLabel={added ? `已添加 ${item.name}` : `添加 ${item.name} 到首页`}
                      disabled={busy || added || reachedLimit}
                      onPress={() => void handleQuickAddRecent(item)}
                      style={({ pressed }) => [
                        styles.recentAddPill,
                        added && styles.recentAddPillDone,
                        pressed && styles.pressed,
                      ]}
                    >
                      {added ? (
                        <>
                          <Check size={12} color={colors.done} strokeWidth={2.5} />
                          <Text style={styles.recentAddPillTextDone}>已添加</Text>
                        </>
                      ) : (
                        <>
                          <Plus size={12} color={colors.accentButton.ink} strokeWidth={2.4} />
                          <Text style={styles.recentAddPillText}>添加</Text>
                        </>
                      )}
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {!isEditing && onOpenLocalVideo && (
          <View style={styles.extraShortcutsSection}>
            <Pressable
              testID="custom-site-open-local-video"
              accessibilityRole="button"
              accessibilityLabel="打开手机本地视频"
              onPress={() => {
                Keyboard.dismiss();
                haptics.selection();
                onClose();
                onOpenLocalVideo();
              }}
              style={({ pressed }) => [styles.localVideoRow, pressed && styles.pressed]}
            >
              <View style={styles.localVideoIcon}>
                <Film size={16} color="#34D399" strokeWidth={1.9} />
              </View>
              <View style={styles.localVideoCopy}>
                <Text style={styles.localVideoTitle}>打开手机本地视频</Text>
                <Text style={styles.localVideoDesc}>选本地视频文件，与电脑或好友同步播放</Text>
              </View>
              <ChevronRight size={16} color={colors.muted} />
            </Pressable>
          </View>
        )}
      </ScrollView>
    </AppActionSheet>
  );
}

export function CustomSiteManageSheet({
  visible,
  sites,
  hiddenDefaultCount,
  onClose,
  onAddNew,
  onEditSite,
  onMoveSite,
  onRemoveSite,
  onRestoreDefaults,
}: {
  visible: boolean;
  sites: readonly ManageableHomeSite[];
  hiddenDefaultCount: number;
  onClose: () => void;
  onAddNew: () => void;
  onEditSite: (site: ManageableHomeSite) => void;
  onMoveSite: (site: ManageableHomeSite, direction: 'up' | 'down') => void;
  onRemoveSite: (site: ManageableHomeSite) => void;
  onRestoreDefaults: () => void;
}) {
  const customSitesCount = useCustomSites(state => state.data.sites.length);
  const showLocalVideo = useCustomSites(state => state.data.showLocalVideo);

  return (
    <AppActionSheet
      visible={visible}
      tone="accent"
      heading="管理常用站点"
      description="所有首页站点均可自由调整顺序、编辑或移除"
      onClose={onClose}
      closeTestID="custom-site-manage-close"
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {sites.length > 0 ? (
          <View style={styles.manageList}>
            {sites.map((site, index) => (
              <View
                key={site.key}
                testID={`manage-custom-site-${site.custom?.id ?? site.key}`}
                style={[styles.manageRow, index > 0 && styles.recentRowBorder]}
              >
                {site.kind === 'local' ? (
                  <View style={styles.localVideoIcon}>
                    <Film size={16} color="#34D399" strokeWidth={1.9} />
                  </View>
                ) : (
                  <SiteMiniBadge
                    name={site.name}
                    url={site.url}
                    color={site.color}
                    icon={site.icon}
                  />
                )}
                <View style={styles.recentCopy}>
                  <Text style={styles.recentName} numberOfLines={1}>{site.name}</Text>
                  <Text style={styles.recentDomain} numberOfLines={1}>
                    {site.kind === 'local' ? '手机本地放映' : extractSiteDomain(site.url)}
                  </Text>
                </View>
                <View style={styles.manageActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`上移 ${site.name}`}
                    disabled={index === 0}
                    onPress={() => {
                      haptics.selection();
                      onMoveSite(site, 'up');
                    }}
                    style={({ pressed }) => [
                      styles.smallActionBtn,
                      index === 0 && styles.smallActionDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <ArrowUp size={15} color={colors.ink} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`下移 ${site.name}`}
                    disabled={index === sites.length - 1}
                    onPress={() => {
                      haptics.selection();
                      onMoveSite(site, 'down');
                    }}
                    style={({ pressed }) => [
                      styles.smallActionBtn,
                      index === sites.length - 1 && styles.smallActionDisabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <ArrowDown size={15} color={colors.ink} />
                  </Pressable>
                  {site.kind !== 'local' && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`编辑 ${site.name}`}
                      onPress={() => {
                        onClose();
                        onEditSite(site);
                      }}
                      style={({ pressed }) => [styles.smallActionBtn, pressed && styles.pressed]}
                    >
                      <Pencil size={14} color={colors.accent} />
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`移除 ${site.name}`}
                    onPress={() => {
                      haptics.impact('light');
                      onRemoveSite(site);
                    }}
                    style={({ pressed }) => [styles.smallActionBtn, pressed && styles.pressed]}
                  >
                    <Trash2 size={14} color={colors.watchControls.mutedMic} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyManageBox}>
            <Text style={styles.emptyManageText}>首页还没有常用站点</Text>
          </View>
        )}

        <View style={styles.toggleRow}>
          <View style={styles.localVideoIcon}>
            <Film size={16} color="#34D399" strokeWidth={1.9} />
          </View>
          <View style={styles.localVideoCopy}>
            <Text style={styles.localVideoTitle}>在首页显示「本地视频」卡片</Text>
            <Text style={styles.localVideoDesc}>从手机选本地视频文件，与电脑或好友同步看</Text>
          </View>
          <Switch
            testID="manage-toggle-local-video"
            value={showLocalVideo}
            onValueChange={next => {
              haptics.selection();
              void setShowLocalVideoCard(next);
            }}
            trackColor={{ false: '#35363E', true: 'rgba(249, 115, 22, 0.55)' }}
            thumbColor={showLocalVideo ? APP_ACCENT : '#D4D4D8'}
          />
        </View>

        {hiddenDefaultCount > 0 && (
          <AppButton
            testID="manage-restore-default-sites"
            tone="quiet"
            label={`恢复默认站点（${hiddenDefaultCount}）`}
            icon={RotateCcw}
            onPress={() => {
              haptics.selection();
              onRestoreDefaults();
            }}
          />
        )}

        <AppButton
          testID="manage-add-custom-site"
          tone="secondary"
          label="添加新网站"
          icon={Plus}
          disabled={customSitesCount >= MAX_CUSTOM_SITES}
          onPress={() => {
            onClose();
            onAddNew();
          }}
        />
      </ScrollView>
    </AppActionSheet>
  );
}

export function CustomSiteQuickActionsSheet({
  site,
  isFirst,
  onClose,
  onPinTop,
  onEdit,
  onRemove,
}: {
  site: ManageableHomeSite | null;
  isFirst: boolean;
  onClose: () => void;
  onPinTop: (site: ManageableHomeSite) => void;
  onEdit: (site: ManageableHomeSite) => void;
  onRemove: (site: ManageableHomeSite) => void;
}) {
  return (
    <AppActionSheet
      visible={Boolean(site)}
      tone="accent"
      heading={site?.name || '常用站点'}
      description={site ? (site.kind === 'local' ? '手机本地放映' : extractSiteDomain(site.url)) : undefined}
      onClose={onClose}
      closeTestID="custom-site-actions-close"
    >
      {site && (
        <View style={styles.quickActionList}>
          {!isFirst && (
            <AppActionRow
              title="置顶到第一位"
              description="放在首页最顺手的位置"
              icon={ArrowUpToLine}
              tone="accent"
              onPress={() => {
                onClose();
                onPinTop(site);
              }}
            />
          )}
          {site.kind !== 'local' && (
            <AppActionRow
              title="编辑名称或网址"
              description="修改卡片标题、链接或主题色"
              icon={Pencil}
              tone="accent"
              onPress={() => {
                onClose();
                onEdit(site);
              }}
            />
          )}
          <AppActionRow
            title="从首页移除"
            description={site.kind === 'default' ? '移除后可在「管理」中一键恢复' : '移除后可随时重新添加'}
            icon={Trash2}
            tone="default"
            onPress={() => {
              onClose();
              onRemove(site);
            }}
          />
        </View>
      )}
    </AppActionSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 500 },
  body: { gap: 13, paddingTop: 6, paddingBottom: 14 },
  clipboardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.tile,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 115, 22, 0.35)',
  },
  clipboardPillText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '600' },
  clipboardPillAction: { color: colors.accentButton.edge, fontSize: 12.5, fontWeight: '800' },
  previewWrap: { alignItems: 'stretch' },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewCopy: { flex: 1, minWidth: 0, gap: 2 },
  previewName: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  previewDomain: { color: colors.muted, fontSize: 11.5 },
  miniBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  miniBadgeImage: { width: 20, height: 20, borderRadius: 4 },
  miniBadgeLetter: { fontSize: 15, fontWeight: '800' },
  field: { gap: 6 },
  label: { color: colors.warmMuted, fontSize: 13, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: {
    minHeight: 46,
    backgroundColor: colors.accentSheet.row,
    color: colors.ink,
    fontSize: 15,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  urlInput: { flex: 1 },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 2,
  },
  colorLabel: { color: colors.warmMuted, fontSize: 13, fontWeight: '600' },
  colorSwatches: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  colorSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchSelected: {
    borderWidth: 2,
    borderColor: colors.ink,
  },
  errorText: { color: colors.watchControls.mutedMic, fontSize: 12.5, lineHeight: 18 },
  sectionBlock: { gap: 8, marginTop: 4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: { color: colors.ink, fontSize: 13.5, fontWeight: '700' },
  sectionHint: { color: colors.muted, fontSize: 11.5 },
  recentList: {
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  recentRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  recentCopy: { flex: 1, minWidth: 0, gap: 2 },
  recentName: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  recentDomain: { color: colors.muted, fontSize: 11.5 },
  recentAddPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: colors.accentButton.fill,
  },
  recentAddPillDone: {
    backgroundColor: 'rgba(166, 219, 191, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(166, 219, 191, 0.35)',
  },
  recentAddPillText: { color: colors.accentButton.ink, fontSize: 12, fontWeight: '800' },
  recentAddPillTextDone: { color: colors.done, fontSize: 12, fontWeight: '700' },
  discoverTopSection: {
    gap: 10,
    marginBottom: 2,
  },
  discoverFeaturedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 15,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(249, 115, 22, 0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.34)',
  },
  discoverCtaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
    backgroundColor: 'rgba(249, 115, 22, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.38)',
    borderRadius: 11,
    paddingLeft: 8,
    paddingRight: 5,
    paddingVertical: 4.5,
  },
  discoverCtaPillText: {
    color: '#FDBA74',
    fontSize: 11.5,
    fontWeight: '700',
  },
  manualDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 2,
  },
  manualDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  manualDividerText: {
    color: colors.muted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  extraShortcutsSection: {
    marginTop: 2,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    gap: 8,
  },
  discoverIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(251, 146, 60, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251, 146, 60, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  localVideoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  localVideoIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(52, 211, 153, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  localVideoCopy: { flex: 1, minWidth: 0, gap: 2 },
  localVideoTitle: { color: colors.ink, fontSize: 13.5, fontWeight: '700' },
  localVideoDesc: { color: colors.muted, fontSize: 11.5, lineHeight: 16 },
  manageList: {
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 10,
  },
  manageActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  smallActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  smallActionDisabled: { opacity: 0.28 },
  emptyManageBox: {
    paddingVertical: 22,
    alignItems: 'center',
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  emptyManageText: { color: colors.muted, fontSize: 13.5 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderCurve: 'continuous',
    backgroundColor: colors.accentSheet.row,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  quickActionList: { gap: 10, paddingTop: 6, paddingBottom: 6 },
  pressed: { opacity: 0.76 },
});
