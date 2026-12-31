import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, Settings, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Apple from 'expo-apple-authentication';
import { lastLoginKey, loginNames, signInWithApple } from '../../services/account-auth';
import { appleLoginCached, checkAppleLogin } from '../../services/apple-login-availability';
import { resolveWebUrl } from '../../services/environment';
import { clearPartnerStatusCache } from '../../services/partner';
import { clearPartnerWatchlistCache } from '../../services/partner-watchlist';
import { useVipStatusStore } from '../../services/vip';
import { socketService } from '../../services/socket';

export function LoginHint({ compact = false }: { compact?: boolean }) {
  const [last, setLast] = useState('');
  useEffect(() => {
    void AsyncStorage.getItem(lastLoginKey).then(value => {
      if (value === 'apple' || value === 'qq' || value === 'email') setLast(loginNames[value]);
    }).catch(() => {});
  }, []);
  const previous = last ? `上次使用 ${last} 登录` : '';
  const hint = '不同登录方式对应独立账号';
  return <Text style={{ textAlign: compact ? 'left' : 'center', fontSize: 12, color: '#aaa6ab' }}>
    {previous && !compact ? `${previous} · ${hint}` : previous || hint}
  </Text>;
}

export function useAppleLoginAvailable(active: boolean) {
  const origin = Platform.OS === 'ios' ? resolveWebUrl() : '';
  const [enabledOrigin, setEnabledOrigin] = useState('');
  useEffect(() => {
    if (!active || !origin) return;
    let current = true;
    if (!appleLoginCached(origin)) setEnabledOrigin('');
    void checkAppleLogin(origin).then(enabled => {
      if (current) setEnabledOrigin(enabled ? origin : '');
    });
    return () => { current = false; };
  }, [active, origin]);
  return !!origin && (enabledOrigin === origin || appleLoginCached(origin));
}

// Apple's button/left artwork (zh_CN, large logo, 144×36 @3x). Keep native localization elsewhere.
function usesSimplifiedChinese() {
  const languages = Platform.OS === 'ios' && Settings.get('AppleLanguages');
  return Array.isArray(languages) && /^zh[-_](Hans|CN|SG)([-_]|$)/i.test(languages[0]);
}

export function AppleLoginButton({ disabled, busy, onPress }: { disabled: boolean; busy: boolean; onPress: () => void }) {
  if (busy) return <View accessible accessibilityLabel="正在通过 Apple 登录" accessibilityState={{ busy: true }}
    style={{ width: '100%', height: 48, borderRadius: 24, backgroundColor: '#fff', justifyContent: 'center', overflow: 'hidden' }}>
    <ActivityIndicator color="#333" />
  </View>;
  if (usesSimplifiedChinese()) {
    return <Pressable accessibilityRole="button" accessibilityLabel="通过 Apple 登录"
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({
        width: '100%', height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center',
        justifyContent: 'center', paddingHorizontal: 10, overflow: 'hidden',
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}>
      <Image source={require('../../../assets/apple-sign-in-zh.png')} accessible={false}
        resizeMode="contain" style={{ width: '100%', maxWidth: 144, height: 36 }} />
    </Pressable>;
  }
  return <View pointerEvents={disabled ? 'none' : 'auto'} style={{ width: '100%', opacity: disabled ? 0.5 : 1 }}>
    <Apple.AppleAuthenticationButton buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
      buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE} cornerRadius={24}
      style={{ height: 48, width: '100%' }} onPress={() => { if (!disabled) onPress(); }} />
  </View>;
}

export async function performAppleLogin() {
  const account = await signInWithApple(async nonce => {
    try {
      const credential = await Apple.signInAsync({ nonce, requestedScopes: [] });
      if (socketService.hasRoomActivity()) throw new Error('请先退出房间，再登录账号');
      return credential;
    } catch (error) {
      if ((error as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return null;
      throw error;
    }
  });
  if (!account) return false;
  clearPartnerStatusCache();
  clearPartnerWatchlistCache();
  useVipStatusStore.setState({ status: null });
  socketService.resetForAccountChange({ reconnect: true });
  return true;
}
