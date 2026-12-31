import { APP_BACKGROUND, DEFAULT_AVATAR_BACKGROUND, DEFAULT_AVATAR_FOREGROUND } from '../../theme/colors';
import React, { useEffect, useState } from 'react';
import { AppState, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { avatarLetter } from '../../utils/profile-avatar';
import type { ProfileAvatar } from '@yiqikan/shared';

export function ProfileAvatarView({ size = 64, name, imageUri }: { avatar?: ProfileAvatar | string; size?: number; name?:string; imageUri?:string|null }) {
  const [failed,setFailed]=useState<string|null>(null);
  useEffect(() => {
    if (!imageUri || failed !== imageUri) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setFailed(current => current === imageUri ? null : current);
    });
    return () => subscription.remove();
  }, [failed, imageUri]);
  const letter=avatarLetter(name);
  return <View accessibilityLabel={`${name||letter}的头像`} style={{ width:size, height:size, borderRadius:size/2,
    backgroundColor:DEFAULT_AVATAR_BACKGROUND, justifyContent:'center', alignItems:'center', overflow:'hidden' }}>
    {imageUri && failed!==imageUri ? <ExpoImage testID="custom-profile-avatar" source={{uri:imageUri}} style={{width:'100%',height:'100%'}} contentFit="cover" cachePolicy="memory-disk" transition={150} onError={()=>setFailed(imageUri)}/>
      : <Text style={{color:DEFAULT_AVATAR_FOREGROUND,fontSize:size*.43,fontWeight:'600'}}>{letter}</Text>}
  </View>;
}
export function ProfileHeader({ title, onBack, action }: { title: string; onBack: () => void; action?: React.ReactNode }) {
  return <View style={profileStyles.header}><TouchableOpacity onPress={onBack} accessibilityLabel="返回" testID="profile-page-back" style={profileStyles.headerBack}><ChevronLeft size={23} color="#c1c3bd"/></TouchableOpacity><Text style={profileStyles.headerTitle}>{title}</Text><View style={{ marginLeft: 'auto' }}>{action}</View></View>;
}
export function ProfileRow({ title, subtitle, icon: Icon, onPress, testID, meta, disabled = false, divider = false }: {
  title: string; subtitle?: string; icon?: React.ComponentType<{ size: number; color: string }>; onPress: () => void; testID?: string; meta?: string; disabled?: boolean; divider?: boolean;
}) {
  return <View>
    {divider && <View style={profileStyles.rowDivider} />}
    <TouchableOpacity testID={testID} accessibilityLabel={title} disabled={disabled} onPress={onPress} activeOpacity={.7} style={[profileStyles.row, disabled && { opacity: .45 }]}>
      {Icon && <View style={profileStyles.rowIcon}><Icon size={19} color="#a0a39b"/></View>}
      <View style={{ flex: 1 }}><Text style={profileStyles.rowTitle}>{title}</Text>{subtitle&&<Text style={profileStyles.caption}>{subtitle}</Text>}</View>
      {meta&&<Text style={profileStyles.meta}>{meta}</Text>}<ChevronRight size={17} color="#747971"/>
    </TouchableOpacity>
  </View>;
}
export const profileStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: APP_BACKGROUND }, body: { paddingHorizontal: 20, paddingBottom: 26 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 60, marginBottom: 12, paddingRight: 16 },
  headerBack: { padding: 12, minWidth: 44, minHeight: 44 }, headerTitle: { color: '#f0efeb', fontSize: 18, fontWeight: '500' },
  title: { color: '#f0efeb', fontSize: 24, fontWeight: '600' }, text: { color: '#f0efeb', fontSize: 14, lineHeight: 23 },
  label: { fontSize: 12, color: '#a0a39b', marginTop: 22, marginBottom: 10, marginLeft: 3 },
  caption: { color: '#a0a39b', fontSize: 12, lineHeight: 18, marginTop: 3 },
  group: { backgroundColor: '#1c1d20', borderRadius: 18, overflow: 'hidden' },
  row: { paddingHorizontal: 16, paddingVertical: 14, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255, 255, 255, 0.08)', marginLeft: 52, marginRight: 16 },
  rowIcon: { width: 24, alignItems: 'center' }, rowTitle: { color: '#f0efeb', fontSize: 15, fontWeight: '500' }, meta: { color: '#a0a39b', fontSize: 11 },
  primary: { minHeight: 48, padding: 13, borderRadius: 13, backgroundColor: '#ecebe4', alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  primaryText: { color: '#20221f', fontSize: 15, fontWeight: '600' }, secondary: { minHeight: 48, padding: 13, borderRadius: 13, backgroundColor: '#1c1d20', alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  link: { minHeight: 44, paddingVertical: 12, justifyContent: 'center' }, linkText: { color: '#f2a06a', fontSize: 13 },
  input: { color: '#f0efeb', backgroundColor: '#1c1d20', borderColor: '#2a2c2d', borderWidth: 1, borderRadius: 12, padding: 13, fontSize: 16, minHeight: 48 },
  warning: { borderRadius: 14, backgroundColor: '#372b1d', padding: 14, marginTop: 10 }, error: { color: '#f4a59b', fontSize: 12, lineHeight: 20, marginVertical: 10 },
  accountAction: { marginTop: 12 },
});
