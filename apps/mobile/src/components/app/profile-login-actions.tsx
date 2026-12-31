import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Mail } from 'lucide-react-native';
import { AppButton } from './app-ui';
import { AppleLoginButton, LoginHint } from './apple-login';

const qqLogo = require('../../../assets/qq-logo.png');

type Props = {
  qqEnabled: boolean;
  appleEnabled: boolean;
  emailEnabled: boolean;
  busy: 'qq' | 'apple' | null;
  onQq: () => void;
  onApple: () => void;
  onEmail: () => void;
};

export function ProfileLoginActions({ qqEnabled, appleEnabled, emailEnabled, busy, onQq, onApple, onEmail }: Props) {
  const { fontScale } = useWindowDimensions();
  // Wrap both buttons at the same width on narrow screens or with larger text.
  // Never mix `flex` shorthand with `flexGrow/flexShrink/flexBasis` across the
  // async `appleEnabled: false -> true` flip: Yoga/Fabric can keep stale flex
  // state on the reused QQ container and squeeze the newly mounted Apple button.
  const socialButton = appleEnabled
    ? { flexGrow: 1, flexShrink: 1, flexBasis: Math.max(144, 52 + 84 * fontScale), minWidth: 0 }
    : { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0 };
  const email = emailEnabled && (
    <AppButton
      testID={qqEnabled ? 'btn-home-email-login' : 'btn-account-login'}
      label="邮箱登录"
      icon={Mail}
      tone={appleEnabled ? 'quiet' : qqEnabled ? 'secondary' : 'accent'}
      compact={appleEnabled}
      disabled={busy !== null}
      onPress={onEmail}
    />
  );

  return <View style={{ gap: appleEnabled && emailEnabled ? 2 : 10 }}>
    <View
      key={`${qqEnabled ? 'q' : ''}-${appleEnabled ? 'a' : ''}-${emailEnabled ? 'e' : ''}`}
      style={[styles.actions, appleEnabled && styles.wrap]}
    >
      {qqEnabled && (
        <View style={socialButton}>
          <AppButton testID="btn-account-login" label="QQ 一键登录" iconImage={qqLogo}
            tone="qqLogin" compact={appleEnabled} busy={busy === 'qq'} disabled={busy !== null} onPress={onQq} />
        </View>
      )}
      {appleEnabled && (
        <View style={socialButton}>
          <AppleLoginButton busy={busy === 'apple'} disabled={busy !== null} onPress={onApple} />
        </View>
      )}
      {!appleEnabled && email && <View style={{ flexGrow: qqEnabled ? 0.85 : 1, flexShrink: 1, flexBasis: 0, minWidth: 0 }}>{email}</View>}
    </View>
    {appleEnabled && email ? (
      <View style={styles.footer}>
        <View style={styles.hint}><LoginHint compact /></View>
        {email}
      </View>
    ) : <LoginHint />}
  </View>;
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 8 },
  wrap: { flexWrap: 'wrap' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hint: { flex: 1 },
});
