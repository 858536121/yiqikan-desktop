import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Eye, EyeOff, Mail } from 'lucide-react-native';
import { Sparkle } from 'phosphor-react-native/src/icons/Sparkle';
import { SvgUri } from 'react-native-svg';
import { completeEmailAccountAction, loadEmailLoginCaptcha, sendEmailAccountCode, signInWithEmail, type EmailCodePurpose } from '../../services/account-auth';
import { socketService } from '../../services/socket';
import { appControlColors } from '../../theme/colors';
import { AppButton } from './app-ui';
import { profileStyles as ps } from './profile-ui';
import { accountSwitchMessage } from './qq-account-panel';

export type EmailAccountMode = 'login' | EmailCodePurpose;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const resendCooldownSeconds = 60;
const titles = { login: '邮箱登录', register: '注册账号', reset: '找回密码' };

export function EmailAccountForm({ mode, email, loginNotice, contextNotice, onEmailChange, onModeChange, onSignedIn }: {
  mode: EmailAccountMode;
  email: string;
  loginNotice: string;
  contextNotice?: { title: string; subtitle: string } | null;
  onEmailChange: (value: string) => void;
  onModeChange: (mode: EmailAccountMode, loginNotice?: string) => void;
  onSignedIn: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [answer, setAnswer] = useState('');
  const [code, setCode] = useState('');
  const [captcha, setCaptcha] = useState<Awaited<ReturnType<typeof loadEmailLoginCaptcha>> | null>(null);
  const [loadingCaptcha, setLoadingCaptcha] = useState(true);
  const [busy, setBusy] = useState<'send' | 'submit' | null>(null);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [cooldown, setCooldown] = useState<{ email: string; until: number } | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);
  const mounted = useRef(false);
  const pending = useRef(false);
  const address = email.trim().toLowerCase();
  const validEmail = emailPattern.test(address);
  const validCaptcha = captcha && /^\d{4}$/.test(answer.trim());
  const retrySeconds = cooldown?.email === address ? resendSeconds : 0;
  const login = mode === 'login';

  const refreshCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    setCaptcha(null);
    setAnswer('');
    try {
      const next = await loadEmailLoginCaptcha();
      if (mounted.current) setCaptcha(next);
    } catch (cause) {
      if (mounted.current) {
        const reason = cause instanceof Error && cause.message ? cause.message : '验证码加载失败，请点击重试';
        setError(message => message || reason);
      }
    } finally {
      if (mounted.current) setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refreshCaptcha();
    return () => { mounted.current = false; };
  }, [refreshCaptcha]);

  useEffect(() => {
    if (!cooldown) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((cooldown.until - Date.now()) / 1000));
      setResendSeconds(seconds);
      if (!seconds) setCooldown(null);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function sendCode() {
    if (mode === 'login' || pending.current || !validEmail || !captcha || !validCaptcha || retrySeconds) return;
    pending.current = true;
    setBusy('send');
    setError('');
    Keyboard.dismiss();
    try {
      await sendEmailAccountCode({ email: address, purpose: mode, captchaToken: captcha.token, captchaAnswer: answer.trim() });
      if (mounted.current) {
        setSentTo(address);
        setResendSeconds(resendCooldownSeconds);
        setCooldown({ email: address, until: Date.now() + resendCooldownSeconds * 1000 });
      }
    } catch (cause) {
      if (mounted.current) {
        const seconds = (cause as { retryAfterSeconds?: unknown } | null)?.retryAfterSeconds;
        if (typeof seconds === 'number' && Number.isInteger(seconds) && seconds > 0 && seconds <= 3600) {
          setResendSeconds(seconds);
          setCooldown({ email: address, until: Date.now() + seconds * 1000 });
        }
        setError(cause instanceof Error ? cause.message : '验证码发送失败，请重试');
      }
    } finally {
      if (mounted.current) {
        await refreshCaptcha();
        if (mounted.current) setBusy(null);
      }
      pending.current = false;
    }
  }

  const canSubmit = validEmail && !!password && (login ? !!validCaptcha : /^\d{6}$/.test(code.trim()) && !!confirmation);

  async function submit() {
    if (pending.current || !canSubmit || (login && !captcha)) return;
    if (login && socketService.hasRoomActivity()) { setError(accountSwitchMessage); return; }
    if (!login && (password.length < 6 || password !== confirmation)) {
      setError(password.length < 6 ? '密码至少 6 位' : '两次输入的密码不一致');
      return;
    }
    pending.current = true;
    setBusy('submit');
    setError('');
    Keyboard.dismiss();
    try {
      if (mode === 'login' && captcha) {
        await signInWithEmail({ email: address, password, captchaToken: captcha.token, captchaAnswer: answer.trim() });
        socketService.resetForAccountChange({ reconnect: true });
        if (mounted.current) onSignedIn();
      } else if (mode !== 'login') {
        await completeEmailAccountAction(mode, { email: address, password, code: code.trim() });
        if (mounted.current) onModeChange('login', mode === 'register' ? '账号已注册，请登录。' : '密码已重置，请用新密码登录。');
      }
    } catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause.message : `${titles[mode]}失败，请重试`);
        if (login) await refreshCaptcha();
      }
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  const passwordLabel = mode === 'reset' ? '新密码' : '密码';
  const passwordField = <View style={styles.field}>
    <Text style={styles.fieldLabel}>{passwordLabel}</Text>
    <View style={styles.passwordWrap}>
      <TextInput testID="email-login-password" accessibilityLabel={passwordLabel} style={[styles.input, styles.passwordInput]}
        placeholder={login ? '请输入密码' : '设置密码（至少 6 位）'} placeholderTextColor="#696b66"
        secureTextEntry={!showPassword} autoComplete={login ? 'current-password' : 'new-password'} maxLength={1024}
        editable={!busy} value={password} onChangeText={setPassword} />
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={showPassword ? '隐藏密码' : '显示密码'}
        onPress={() => setShowPassword(value => !value)} style={styles.eyeBtn} hitSlop={6}>
        {showPassword ? <EyeOff size={17} color="#8e918a" /> : <Eye size={17} color="#8e918a" />}
      </TouchableOpacity>
    </View>
  </View>;

  return <View style={styles.container}>
    {!!contextNotice && (
      <View style={styles.contextBanner}>
        <View style={styles.contextIconTile}>
          <Sparkle size={16} color="#FFC091" weight="duotone" />
        </View>
        <View style={styles.contextCopy}>
          <Text style={styles.contextTitle}>{contextNotice.title}</Text>
          <Text style={styles.contextSubtitle}>{contextNotice.subtitle}</Text>
        </View>
      </View>
    )}
    {login && !error && !!loginNotice && <Text accessibilityLiveRegion="polite" style={styles.success}>{loginNotice}</Text>}
    <Text style={styles.helper}>{login ? '使用异起看邮箱账号和密码登录' : '先填图片验证码，再获取邮箱 6 位验证码'}</Text>

    <View style={styles.formCard}>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>邮箱</Text>
        <TextInput testID="email-login-address" accessibilityLabel="邮箱" style={styles.input}
          placeholder="请输入邮箱地址" placeholderTextColor="#696b66"
          autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" maxLength={254}
          editable={!busy} value={email} onChangeText={value => {
            if (value.trim().toLowerCase() !== address) setCode('');
            onEmailChange(value);
          }} />
      </View>

      {login && passwordField}

      <View style={styles.field}>
        <Text style={styles.fieldLabel}>图片验证码</Text>
        <View style={styles.inputRow}>
          <TextInput testID="email-login-captcha-answer" accessibilityLabel="图片验证码" style={[styles.input, styles.growInput]}
            placeholder="4 位数字" placeholderTextColor="#696b66"
            keyboardType="number-pad" maxLength={4} editable={!busy && !!captcha} value={answer} onChangeText={setAnswer} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="更换验证码" testID="email-login-refresh-captcha"
            style={styles.captchaImage} disabled={!!busy || loadingCaptcha} onPress={() => { setError(''); void refreshCaptcha(); }}>
            {captcha ? <SvgUri uri={captcha.image} width="100%" height={44} /> : loadingCaptcha
              ? <ActivityIndicator color={appControlColors.accent} /> : <Text style={ps.linkText}>重新加载</Text>}
          </TouchableOpacity>
        </View>
      </View>

      {!login && <>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>邮箱验证码</Text>
          <View style={styles.inputRow}>
            <TextInput testID="email-code" accessibilityLabel="邮箱验证码" style={[styles.input, styles.growInput]}
              placeholder="6 位验证码" placeholderTextColor="#696b66"
              keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} value={code} onChangeText={setCode} />
            <AppButton label={retrySeconds ? `${retrySeconds}s 重发` : '发送验证码'} testID="email-send-code" busy={busy === 'send'}
              disabled={!!busy || !validEmail || !validCaptcha || retrySeconds > 0} onPress={() => void sendCode()} />
          </View>
          {!!sentTo && address === sentTo && <Text accessibilityLiveRegion="polite" style={styles.success}>验证码已发送，请查收邮件。</Text>}
        </View>

        {passwordField}

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>{mode === 'reset' ? '确认新密码' : '确认密码'}</Text>
          <TextInput testID="email-confirm-password" accessibilityLabel={mode === 'reset' ? '确认新密码' : '确认密码'} style={styles.input}
            placeholder="请再次输入密码" placeholderTextColor="#696b66"
            secureTextEntry={!showPassword} autoComplete="new-password" maxLength={1024} editable={!busy} value={confirmation} onChangeText={setConfirmation} />
        </View>
      </>}
    </View>

    {!!error && <Text role="alert" style={styles.error}>{error}</Text>}

    <View style={styles.submitWrap}>
      <AppButton label={mode === 'reset' ? '重置密码' : titles[mode]} icon={Mail} tone="accent" testID="email-login-submit"
        busy={busy === 'submit'} disabled={!!busy || !canSubmit} onPress={() => void submit()} />
    </View>

    {login && <View style={styles.loginLinks}>
      <TouchableOpacity accessibilityRole="button" testID="email-open-register" style={styles.linkBtn} disabled={!!busy}
        onPress={() => onModeChange('register')}><Text style={ps.linkText}>注册账号</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" testID="email-open-reset" style={styles.linkBtn} disabled={!!busy}
        onPress={() => onModeChange('reset')}><Text style={ps.linkText}>找回密码</Text></TouchableOpacity>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  helper: { color: '#9c9e97', fontSize: 12.5, lineHeight: 18, marginLeft: 2 },
  formCard: {
    backgroundColor: '#1c1d20',
    borderRadius: 18,
    padding: 14,
    gap: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  field: { gap: 5 },
  fieldLabel: { fontSize: 12, fontWeight: '500', color: '#a8aaa3', marginLeft: 2 },
  input: {
    color: '#f0efeb',
    backgroundColor: '#131417',
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 44,
  },
  passwordWrap: { position: 'relative', justifyContent: 'center' },
  passwordInput: { paddingRight: 42 },
  eyeBtn: { position: 'absolute', right: 4, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  inputRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  growInput: { flex: 1, minWidth: 0 },
  captchaImage: {
    width: 118,
    height: 44,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: '#131417',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitWrap: { marginTop: 4 },
  loginLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  linkBtn: { paddingVertical: 8, paddingHorizontal: 4 },
  error: { color: '#f4a59b', fontSize: 12.5, lineHeight: 18, marginLeft: 2 },
  success: { color: appControlColors.done, fontSize: 12, lineHeight: 17, marginLeft: 2 },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderRadius: 14,
    borderCurve: 'continuous',
    paddingHorizontal: 13,
    paddingVertical: 11,
    backgroundColor: 'rgba(249, 115, 22, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 192, 145, 0.34)',
  },
  contextIconTile: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: 'rgba(249, 115, 22, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextCopy: { flex: 1, minWidth: 0, gap: 2 },
  contextTitle: { color: '#FFE3CC', fontSize: 13, fontWeight: '700' },
  contextSubtitle: { color: '#D4B9A6', fontSize: 11.5, lineHeight: 16 },
});
