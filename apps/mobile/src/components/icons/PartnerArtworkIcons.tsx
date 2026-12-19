import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { PartnerRelationType } from '@yiqikan/shared';

/**
 * Custom dark-cinema ECG waveform + layered emblem bridge for the twin-avatar stage.
 * Translates the warm twin-heart pulse motif into YiQiKan's warm-gold & coral palette.
 */
export function PartnerWaveBridgeSvg({
  relationType,
  bound,
  vipLit,
  width = 112,
  height = 38,
}: {
  relationType: PartnerRelationType;
  bound: boolean;
  vipLit: boolean;
  width?: number;
  height?: number;
}) {
  const gradId = `bridgeGrad_${relationType}_${vipLit ? 'vip' : bound ? 'on' : 'off'}`;
  const emblemGradId = `emblemGrad_${relationType}_${vipLit ? 'vip' : 'std'}`;

  const strokeStart = vipLit ? '#FFE0B8' : relationType === 'bestie' ? '#FDE68A' : relationType === 'buddy' ? '#FDBA74' : '#FDA4AF';
  const strokeEnd = vipLit ? '#F97316' : relationType === 'bestie' ? '#F59E0B' : relationType === 'buddy' ? '#F97316' : '#FB7185';
  const waveOpacity = bound ? 0.92 : 0.42;

  return (
    <Svg width={width} height={height} viewBox="0 0 112 38" fill="none">
      <Defs>
        <LinearGradient id={gradId} x1="0" y1="19" x2="112" y2="19" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={strokeStart} stopOpacity={0} />
          <Stop offset="0.22" stopColor={strokeStart} stopOpacity={waveOpacity} />
          <Stop offset="0.5" stopColor={strokeEnd} stopOpacity={waveOpacity} />
          <Stop offset="0.78" stopColor={strokeStart} stopOpacity={waveOpacity} />
          <Stop offset="1" stopColor={strokeStart} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={emblemGradId} x1="42" y1="6" x2="70" y2="32" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={vipLit ? '#FFF0D6' : strokeStart} />
          <Stop offset="0.55" stopColor={strokeEnd} />
          <Stop offset="1" stopColor={vipLit ? '#EA580C' : strokeEnd} />
        </LinearGradient>
      </Defs>

      {/* Left & Right subtle heartbeat pulse wave */}
      <Path
        d="M2 19 H17 L21 13.5 L25.5 24.5 L29.5 16.5 L33 19 H39"
        stroke={`url(#${gradId})`}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M73 19 H79 L82.5 16.5 L86.5 24.5 L91 13.5 L95 19 H110"
        stroke={`url(#${gradId})`}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Soft ambient aura behind center emblem */}
      <Circle
        cx="56"
        cy="19"
        r="15"
        fill={strokeEnd}
        fillOpacity={vipLit ? 0.18 : bound ? 0.13 : 0.07}
      />

      {/* Center layered emblem */}
      {relationType === 'couple' && (
        <G>
          {/* Back translucent heart */}
          <Path
            d="M59.8 11.4 C62.3 11.4 64.2 13.3 64.2 15.8 C64.2 20.1 58.6 23.4 56.8 24.7 C55.0 23.4 49.4 20.1 49.4 15.8 C49.4 13.3 51.3 11.4 53.8 11.4 C55.3 11.4 56.2 12.1 56.8 13.0 C57.4 12.1 58.3 11.4 59.8 11.4 Z"
            fill={strokeStart}
            fillOpacity={bound ? 0.36 : 0.18}
            transform="translate(3.5, -1.5) scale(0.95)"
          />
          {/* Front glossy heart */}
          <Path
            d="M59.2 12.6 C61.8 12.6 63.8 14.6 63.8 17.2 C63.8 21.8 57.6 25.4 55.2 27.0 C52.8 25.4 46.6 21.8 46.6 17.2 C46.6 14.6 48.6 12.6 51.2 12.6 C52.8 12.6 54.3 13.5 55.2 14.8 C56.1 13.5 57.6 12.6 59.2 12.6 Z"
            fill={bound ? `url(#${emblemGradId})` : 'none'}
            stroke={bound ? 'none' : strokeStart}
            strokeWidth={1.6}
          />
          {bound && (
            <Path
              d="M50.3 16.0 C50.5 14.9 51.4 14.3 52.4 14.5"
              stroke="#FFFFFF"
              strokeOpacity={0.55}
              strokeWidth={1.3}
              strokeLinecap="round"
            />
          )}
        </G>
      )}

      {relationType === 'bestie' && (
        <G>
          {/* Large 4-point star */}
          <Path
            d="M54.5 8.5 C55.2 14.6 56.9 16.3 63 17 C56.9 17.7 55.2 19.4 54.5 25.5 C53.8 19.4 52.1 17.7 46 17 C52.1 16.3 53.8 14.6 54.5 8.5 Z"
            fill={`url(#${emblemGradId})`}
          />
          {/* Companion mini star */}
          <Path
            d="M64 19.5 C64.4 22.3 65.2 23.1 68 23.5 C65.2 23.9 64.4 24.7 64 27.5 C63.6 24.7 62.8 23.9 60 23.5 C62.8 23.1 63.6 22.3 64 19.5 Z"
            fill={strokeStart}
            fillOpacity={0.82}
          />
        </G>
      )}

      {relationType === 'buddy' && (
        <G>
          {/* Warm cinema ticket badge */}
          <Rect
            x="45"
            y="11.5"
            width="22"
            height="15"
            rx="4.5"
            fill={`url(#${emblemGradId})`}
          />
          <Circle cx="45" cy="19" r="2.6" fill="#14151D" />
          <Circle cx="67" cy="19" r="2.6" fill="#14151D" />
          <Path d="M53.5 15.6 L59.5 19 L53.5 22.4 Z" fill="#281306" />
        </G>
      )}
    </Svg>
  );
}

/**
 * Compact metallic gold VIP micro-badge for avatar crowns (no harsh flat orange block).
 */
export function DualVipMicroBadge() {
  return (
    <View style={styles.vipBadgeWrap} pointerEvents="none">
      <Svg width="36" height="16" viewBox="0 0 36 16" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="vipPillGold" x1="0" y1="0" x2="36" y2="16" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFE9CC" />
            <Stop offset="0.52" stopColor="#FFC182" />
            <Stop offset="1" stopColor="#E9863B" />
          </LinearGradient>
        </Defs>
        <Rect x="0.5" y="0.5" width="35" height="15" rx="7.5" fill="url(#vipPillGold)" stroke="#FFF2DF" strokeOpacity={0.55} strokeWidth="0.8" />
      </Svg>
      <Text style={styles.vipBadgeText}>VIP</Text>
    </View>
  );
}

/**
 * Relation skin mini duotone emblem used in pickers & badges.
 */
export function RelationEmblemSvg({
  type,
  size = 16,
  active = true,
}: {
  type: PartnerRelationType;
  size?: number;
  active?: boolean;
}) {
  const main = !active ? '#9296A2' : type === 'bestie' ? '#FBBF24' : type === 'buddy' ? '#FB923C' : '#FB7185';
  const soft = !active ? '#9296A2' : type === 'bestie' ? '#FDE68A' : type === 'buddy' ? '#FED7AA' : '#FECDD3';

  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      {type === 'couple' && (
        <G>
          <Path
            d="M12.5 5.2C14.1 5.2 15.3 6.4 15.3 8C15.3 10.9 11.5 13.1 10.4 14C9.3 13.1 5.5 10.9 5.5 8C5.5 6.4 6.7 5.2 8.3 5.2C9.3 5.2 10 5.7 10.4 6.4C10.8 5.7 11.5 5.2 12.5 5.2Z"
            fill={soft}
            fillOpacity={0.35}
            transform="translate(2.2, -1)"
          />
          <Path
            d="M11.6 6C13.3 6 14.6 7.3 14.6 9C14.6 12.2 10.5 14.6 9 15.6C7.5 14.6 3.4 12.2 3.4 9C3.4 7.3 4.7 6 6.4 6C7.5 6 8.4 6.6 9 7.4C9.6 6.6 10.5 6 11.6 6Z"
            fill={main}
          />
        </G>
      )}
      {type === 'bestie' && (
        <G>
          <Path
            d="M9 2.5C9.6 7 10.8 8.2 15.3 8.8C10.8 9.4 9.6 10.6 9 15.1C8.4 10.6 7.2 9.4 2.7 8.8C7.2 8.2 8.4 7 9 2.5Z"
            fill={main}
          />
          <Path
            d="M15 11.5C15.3 13.5 15.9 14.1 17.9 14.4C15.9 14.7 15.3 15.3 15 17.3C14.7 15.3 14.1 14.7 12.1 14.4C14.1 14.1 14.7 13.5 15 11.5Z"
            fill={soft}
            fillOpacity={0.85}
          />
        </G>
      )}
      {type === 'buddy' && (
        <G>
          <Rect x="2.5" y="5" width="15" height="10" rx="3" fill={main} />
          <Circle cx="2.5" cy="10" r="1.8" fill="#17161B" />
          <Circle cx="17.5" cy="10" r="1.8" fill="#17161B" />
          <Path d="M8.5 7.7L12.5 10L8.5 12.3Z" fill={soft} />
        </G>
      )}
    </Svg>
  );
}

/**
 * Soft gradient crescent moon for invisible / stealth mode.
 */
export function StealthMoonSvg({ size = 14 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <Defs>
        <LinearGradient id="stealthMoonGrad" x1="3" y1="3" x2="17" y2="17" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#F3E8FF" />
          <Stop offset="1" stopColor="#A78BFA" />
        </LinearGradient>
      </Defs>
      <Path
        d="M15.4 12.9A6.6 6.6 0 0 1 7.1 4.6a6.6 6.6 0 1 0 8.3 8.3Z"
        fill="url(#stealthMoonGrad)"
      />
      <Circle cx="14.6" cy="5.6" r="1.2" fill="#E9D5FF" fillOpacity={0.85} />
    </Svg>
  );
}

/**
 * Faceted warm champagne-gold VIP diamond emblem (replaces generic thin line Gem icon).
 */
export function VipDiamondEmblemSvg({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <Defs>
        <LinearGradient id="vipGemBody" x1="4" y1="5" x2="28" y2="27" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFF1DC" />
          <Stop offset="0.45" stopColor="#FFC58F" />
          <Stop offset="1" stopColor="#D96B27" />
        </LinearGradient>
        <LinearGradient id="vipGemTop" x1="8" y1="5" x2="24" y2="14" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFF9F0" />
          <Stop offset="1" stopColor="#FFD2A3" />
        </LinearGradient>
        <LinearGradient id="vipGemFacet" x1="16" y1="13" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFA962" stopOpacity={0.95} />
          <Stop offset="1" stopColor="#B84B14" stopOpacity={0.95} />
        </LinearGradient>
      </Defs>
      {/* Outer diamond silhouette */}
      <Path d="M8.5 6.5H23.5L28.5 13L16 27.5L3.5 13L8.5 6.5Z" fill="url(#vipGemBody)" />
      {/* Top crown facet */}
      <Path d="M8.5 6.5H23.5L21 13H11L8.5 6.5Z" fill="url(#vipGemTop)" />
      {/* Center lower light facet */}
      <Path d="M11 13H21L16 27.5L11 13Z" fill="#FFE0BC" fillOpacity={0.52} />
      {/* Right depth facet */}
      <Path d="M21 13H28.5L16 27.5L21 13Z" fill="url(#vipGemFacet)" />
      {/* Subtle glint */}
      <Path d="M11.6 8.3H15.6" stroke="#FFFFFF" strokeOpacity={0.78} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  vipBadgeWrap: {
    width: 36,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vipBadgeText: {
    color: '#2B1404',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
});
