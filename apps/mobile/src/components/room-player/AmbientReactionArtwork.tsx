import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import type { RoomReactionKind } from '@yiqikan/shared';
import { fullscreenAmbientColors } from '../../theme/colors';

interface ArtworkProps {
  size?: number;
  opacity?: number;
}

/** Delicate 5-petal translucent blossom with warm golden stamen. */
export function AmbientFlowerSvg({ size = 24, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" opacity={opacity}>
      <Defs>
        <RadialGradient id="amb-flower-petal" cx="50%" cy="45%" r="60%">
          <Stop offset="0%" stopColor={fullscreenAmbientColors.flowerSecondary} stopOpacity={0.95} />
          <Stop offset="70%" stopColor={fullscreenAmbientColors.flowerPrimary} stopOpacity={0.84} />
          <Stop offset="100%" stopColor="#F43F5E" stopOpacity={0.45} />
        </RadialGradient>
        <RadialGradient id="amb-flower-core" cx="50%" cy="50%" r="55%">
          <Stop offset="0%" stopColor="#FFFBEB" stopOpacity={0.98} />
          <Stop offset="100%" stopColor={fullscreenAmbientColors.flowerCore} stopOpacity={0.85} />
        </RadialGradient>
      </Defs>
      {/* Five softly layered translucent petals */}
      <Path
        d="M16 4.2C18.9 4.2 20.6 7.8 19.2 11.4C18.2 13.8 16 15.2 16 15.2C16 15.2 13.8 13.8 12.8 11.4C11.4 7.8 13.1 4.2 16 4.2Z"
        fill="url(#amb-flower-petal)"
      />
      <Path
        d="M27.1 12.3C28 15.1 25.1 17.8 21.3 17.6C18.7 17.5 16.7 15.9 16.7 15.9C16.7 15.9 17.3 13.3 19.3 11.7C22.3 9.3 26.2 9.5 27.1 12.3Z"
        fill="url(#amb-flower-petal)"
      />
      <Path
        d="M22.9 25.4C20.5 27.1 17 25.2 16 21.5C15.3 19 16.2 16.5 16.2 16.5C16.2 16.5 18.8 16.4 21 17.8C24.2 19.8 25.3 23.7 22.9 25.4Z"
        fill="url(#amb-flower-petal)"
      />
      <Path
        d="M9.1 25.4C6.7 23.7 7.8 19.8 11 17.8C13.2 16.4 15.8 16.5 15.8 16.5C15.8 16.5 16.7 19 16 21.5C15 25.2 11.5 27.1 9.1 25.4Z"
        fill="url(#amb-flower-petal)"
      />
      <Path
        d="M4.9 12.3C5.8 9.5 9.7 9.3 12.7 11.7C14.7 13.3 15.3 15.9 15.3 15.9C15.3 15.9 13.3 17.5 10.7 17.6C6.9 17.8 4 15.1 4.9 12.3Z"
        fill="url(#amb-flower-petal)"
      />
      <Circle cx="16" cy="15.7" r="3.1" fill="url(#amb-flower-core)" />
    </Svg>
  );
}

/** Single floating blossom petal used as a trailing accent. */
export function AmbientPetalSvg({ size = 14, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" opacity={opacity}>
      <Defs>
        <LinearGradient id="amb-single-petal" x1="15%" y1="10%" x2="85%" y2="90%">
          <Stop offset="0%" stopColor={fullscreenAmbientColors.flowerSecondary} stopOpacity={0.92} />
          <Stop offset="100%" stopColor={fullscreenAmbientColors.flowerPrimary} stopOpacity={0.55} />
        </LinearGradient>
      </Defs>
      <Path
        d="M10.8 2.4C14.8 4.2 16.8 9.5 14.3 14.2C12.7 17.1 8.8 18.2 6.4 16.7C4.1 15.2 4.4 11.2 6.2 7.8C7.6 5.1 9.2 3.1 10.8 2.4Z"
        fill="url(#amb-single-petal)"
      />
    </Svg>
  );
}

/** Luminous rose-glass heart with gentle specular ribbon. */
export function AmbientHeartSvg({ size = 24, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" opacity={opacity}>
      <Defs>
        <LinearGradient id="amb-heart-fill" x1="20%" y1="12%" x2="85%" y2="88%">
          <Stop offset="0%" stopColor={fullscreenAmbientColors.heartHighlight} stopOpacity={0.92} />
          <Stop offset="45%" stopColor={fullscreenAmbientColors.heartPrimary} stopOpacity={0.86} />
          <Stop offset="100%" stopColor="#FB7185" stopOpacity={0.62} />
        </LinearGradient>
      </Defs>
      <Path
        d="M16 26.6C15.6 26.6 15.2 26.5 14.8 26.2C10.5 23.1 5.2 18.7 5.2 12.6C5.2 8.7 8.2 5.8 11.7 5.8C13.7 5.8 15.2 6.8 16 8.1C16.8 6.8 18.3 5.8 20.3 5.8C23.8 5.8 26.8 8.7 26.8 12.6C26.8 18.7 21.5 23.1 17.2 26.2C16.8 26.5 16.4 26.6 16 26.6Z"
        fill="url(#amb-heart-fill)"
      />
      {/* Delicate glass shimmer arc */}
      <Path
        d="M9.6 10.6C10.1 9.3 11.2 8.5 12.6 8.4"
        stroke="#FFFFFF"
        strokeOpacity={0.65}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Warm golden crescent-smile spark representing light laughter. */
export function AmbientLaughSvg({ size = 24, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" opacity={opacity}>
      <Defs>
        <RadialGradient id="amb-laugh-bg" cx="42%" cy="36%" r="65%">
          <Stop offset="0%" stopColor="#FEF3C7" stopOpacity={0.92} />
          <Stop offset="65%" stopColor={fullscreenAmbientColors.laughPrimary} stopOpacity={0.78} />
          <Stop offset="100%" stopColor={fullscreenAmbientColors.laughAccent} stopOpacity={0.48} />
        </RadialGradient>
      </Defs>
      <Circle cx="16" cy="16.4" r="10.4" fill="url(#amb-laugh-bg)" />
      {/* Happy crescent eyes */}
      <Path
        d="M10.8 14.2C11.4 12.9 12.9 12.9 13.5 14.2"
        stroke="#57310D"
        strokeOpacity={0.78}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <Path
        d="M18.5 14.2C19.1 12.9 20.6 12.9 21.2 14.2"
        stroke="#57310D"
        strokeOpacity={0.78}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      {/* Open joyful smile */}
      <Path
        d="M11.6 17.9C12.5 20.9 19.5 20.9 20.4 17.9C20.5 17.5 20.2 17.2 19.8 17.2H12.2C11.8 17.2 11.5 17.5 11.6 17.9Z"
        fill="#57310D"
        fillOpacity={0.68}
      />
      {/* Tiny sparkle above right */}
      <Path
        d="M25.6 5.2L26.3 7.1L28.2 7.8L26.3 8.5L25.6 10.4L24.9 8.5L23 7.8L24.9 7.1L25.6 5.2Z"
        fill="#FEF3C7"
        fillOpacity={0.85}
      />
    </Svg>
  );
}

/** Cozy warm embracing arcs cradling a soft rose spark. */
export function AmbientHugSvg({ size = 24, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" opacity={opacity}>
      <Defs>
        <LinearGradient id="amb-hug-arc" x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#FFF7ED" stopOpacity={0.92} />
          <Stop offset="60%" stopColor={fullscreenAmbientColors.hugPrimary} stopOpacity={0.85} />
          <Stop offset="100%" stopColor="#FB923C" stopOpacity={0.55} />
        </LinearGradient>
      </Defs>
      {/* Left embracing arm */}
      <Path
        d="M13.2 8.2C8.3 9.7 6.2 15.1 8.5 19.8C10.2 23.2 13.7 25 17.4 24.4"
        stroke="url(#amb-hug-arc)"
        strokeWidth={2.8}
        strokeLinecap="round"
      />
      {/* Right embracing arm */}
      <Path
        d="M18.8 23.8C23.7 22.3 25.8 16.9 23.5 12.2C21.8 8.8 18.3 7 14.6 7.6"
        stroke="url(#amb-hug-arc)"
        strokeWidth={2.8}
        strokeLinecap="round"
      />
      {/* Warm center heart glow */}
      <Path
        d="M16 20.1C15.8 20.1 15.6 20 15.4 19.9C13.4 18.4 11.4 16.5 11.4 14.3C11.4 12.8 12.6 11.7 14 11.7C14.9 11.7 15.6 12.1 16 12.8C16.4 12.1 17.1 11.7 18 11.7C19.4 11.7 20.6 12.8 20.6 14.3C20.6 16.5 18.6 18.4 16.6 19.9C16.4 20 16.2 20.1 16 20.1Z"
        fill={fullscreenAmbientColors.hugInner}
        fillOpacity={0.88}
      />
    </Svg>
  );
}

/** Gentle concentric ripple waves for "拍一拍". */
export function AmbientPokeSvg({ size = 24, opacity = 1 }: ArtworkProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" opacity={opacity}>
      <Circle
        cx="16"
        cy="16"
        r="11"
        stroke={fullscreenAmbientColors.pokePrimary}
        strokeOpacity={0.42}
        strokeWidth={1.6}
      />
      <Circle
        cx="16"
        cy="16"
        r="7.2"
        stroke={fullscreenAmbientColors.pokePrimary}
        strokeOpacity={0.74}
        strokeWidth={1.8}
      />
      <Circle cx="16" cy="16" r="3.4" fill="#FFF7ED" fillOpacity={0.92} />
    </Svg>
  );
}

/** Soft translucent blossom icon for the collapsed glass pearl (pairs with the HUD Flower toggle). */
export function AmbientTriggerGlyph({ size = 18, color = '#FFF5EC', opacity = 0.92 }: ArtworkProps & { color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" opacity={opacity}>
      <Path
        d="M12 4.1C13.9 4.1 15 6.4 14 8.7C13.4 10.2 12 11.1 12 11.1C12 11.1 10.6 10.2 10 8.7C9 6.4 10.1 4.1 12 4.1Z"
        fill={color}
        fillOpacity={0.78}
      />
      <Path
        d="M19.3 9.4C19.9 11.2 18 13 15.5 12.8C13.8 12.7 12.5 11.7 12.5 11.7C12.5 11.7 12.9 10 14.2 9C16.2 7.4 18.7 7.6 19.3 9.4Z"
        fill={color}
        fillOpacity={0.72}
      />
      <Path
        d="M16.5 18.1C14.9 19.2 12.7 17.9 12 15.5C11.5 13.9 12.1 12.2 12.1 12.2C12.1 12.2 13.8 12.1 15.2 13.1C17.3 14.4 18.1 17 16.5 18.1Z"
        fill={color}
        fillOpacity={0.72}
      />
      <Path
        d="M7.5 18.1C5.9 17 6.7 14.4 8.8 13.1C10.2 12.1 11.9 12.2 11.9 12.2C11.9 12.2 12.5 13.9 12 15.5C11.3 17.9 9.1 19.2 7.5 18.1Z"
        fill={color}
        fillOpacity={0.72}
      />
      <Path
        d="M4.7 9.4C5.3 7.6 7.8 7.4 9.8 9C11.1 10 11.5 11.7 11.5 11.7C11.5 11.7 10.2 12.7 8.5 12.8C6 13 4.1 11.2 4.7 9.4Z"
        fill={color}
        fillOpacity={0.72}
      />
      <Circle cx="12" cy="11.7" r="2.1" fill={fullscreenAmbientColors.flowerCore} fillOpacity={0.92} />
    </Svg>
  );
}

export function AmbientReactionGlyph({
  kind,
  size = 24,
  opacity = 1,
}: {
  kind: RoomReactionKind;
  size?: number;
  opacity?: number;
}) {
  switch (kind) {
    case 'flower':
      return <AmbientFlowerSvg size={size} opacity={opacity} />;
    case 'heart':
      return <AmbientHeartSvg size={size} opacity={opacity} />;
    case 'laugh':
      return <AmbientLaughSvg size={size} opacity={opacity} />;
    case 'hug':
      return <AmbientHugSvg size={size} opacity={opacity} />;
    case 'poke':
      return <AmbientPokeSvg size={size} opacity={opacity} />;
  }
}
