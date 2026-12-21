import { APP_BACKGROUND } from '../../theme/colors';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Clapperboard, UserRound, Users } from 'lucide-react-native';
import type { AppTab } from './module-shell';
import { haptics } from '../../services/haptics';

const tabs = [{ id: 'watch', title: '观看', icon: Clapperboard }, { id: 'room', title: '房间', icon: Users }, { id: 'profile', title: '我的', icon: UserRound }] as const;
export const APP_TAB_BAR_HEIGHT = 60;
const TAB_GLASS_WIDTH = 70;
const TAB_GLASS_HEIGHT = 56;
const TAB_GLASS_RADIUS = 20;
const TAB_SPRING_CONFIG = { damping: 30, stiffness: 420, mass: 0.65, useNativeDriver: true } as const;

export function AppTabBar({ activeTab, onChange, unreadCount, hasWatchUpdate = false, hasProfileUpdate = false }: {
  activeTab: AppTab; onChange: (tab: AppTab) => void; unreadCount: number; hasWatchUpdate?: boolean; hasProfileUpdate?: boolean;
}) {
  const activeIndex = tabs.findIndex(tab => tab.id === activeTab);
  const position = useRef(new Animated.Value(activeIndex)).current;
  const targetIndexRef = useRef(activeIndex);
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const [width, setWidth] = useState(0);
  const slotWidth = width / tabs.length;
  const glassWidth = Math.min(TAB_GLASS_WIDTH, Math.max(0, slotWidth - 20));

  const animateIndicator = (nextIndex: number) => {
    if (nextIndex < 0 || targetIndexRef.current === nextIndex) return;
    targetIndexRef.current = nextIndex;
    activeAnimRef.current?.stop();
    const animation = Animated.spring(position, { toValue: nextIndex, ...TAB_SPRING_CONFIG });
    activeAnimRef.current = animation;
    animation.start();
  };

  useEffect(() => {
    animateIndicator(activeIndex);
  }, [activeIndex]);

  useEffect(() => () => {
    activeAnimRef.current?.stop();
  }, []);

  return (
    <View style={styles.bar} accessibilityRole="tablist" onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View pointerEvents="none" testID="tab-glass-indicator" style={[styles.glass, {
        width: glassWidth, left: (slotWidth - glassWidth) / 2,
        transform: [{ translateX: position.interpolate({ inputRange: [0, 1, 2], outputRange: [0, slotWidth, slotWidth * 2] }) }],
      }]}>
        <LinearGradient
          colors={['rgba(255,255,255,0.13)', 'rgba(255,255,255,0.055)', 'rgba(255,255,255,0.02)']}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>}
      {tabs.map(({ id, title, icon: Icon }, index) => {
        const selected = activeTab === id;
        const count = id === 'room' ? unreadCount : 0;
        const watchUpdate = id === 'watch' && !selected && hasWatchUpdate;
        const profileUpdate = id === 'profile' && !selected && hasProfileUpdate;
        return (
          <TouchableOpacity key={id} testID={`app-tab-${id}`} accessibilityRole="tab" accessibilityState={{ selected }}
            accessibilityLabel={`${title}${count ? `，${count}条未读消息` : ''}${watchUpdate ? '，有新观看内容' : ''}${profileUpdate ? '，有新的绑定邀请' : ''}`}
            onPress={() => {
              if (id !== activeTab) {
                haptics.tabSwitch();
                animateIndicator(index);
              }
              onChange(id);
            }} style={styles.tab} activeOpacity={0.75}>
            <View style={styles.icon}>
              <Icon size={24} color={selected ? '#fb923c' : '#9296a2'} strokeWidth={selected ? 2.2 : 1.8} />
              {(watchUpdate || profileUpdate) && <View testID={watchUpdate ? '观看更新提示' : '我的更新提示'} style={styles.watchDot} />}
              {count > 0 && <View testID="房间未读角标" style={styles.badge}><Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text></View>}
            </View>
            <Text style={[styles.label, selected && styles.selected]}>{title}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', height: APP_TAB_BAR_HEIGHT, flexShrink: 0, backgroundColor: APP_BACKGROUND },
  glass: { position: 'absolute', top: (APP_TAB_BAR_HEIGHT - TAB_GLASS_HEIGHT) / 2, height: TAB_GLASS_HEIGHT,
    borderRadius: TAB_GLASS_RADIUS, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 0.7, borderColor: 'rgba(255,255,255,0.1)' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  icon: { position: 'relative', width: 42, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  label: { fontSize: 12, color: '#9296a2', fontWeight: '500' },
  selected: { color: '#fb923c' },
  badge: { position: 'absolute', top: -3, left: 26, backgroundColor: '#e15c62', minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  watchDot: { position: 'absolute', top: 0, right: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: '#fb923c' },
  badgeText: { fontSize: 10, fontWeight: '600', color: '#fff' },
});
