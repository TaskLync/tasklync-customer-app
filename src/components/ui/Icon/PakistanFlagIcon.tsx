import Svg, { ClipPath, Defs, G, Path, Rect, Circle } from 'react-native-svg';

export interface PakistanFlagIconProps {
  width?: number;
  height?: number;
  borderRadius?: number;
  /** Subtle outer hairline so the white hoist stripe stays visible on white surfaces. */
  borderColor?: string;
}

/**
 * Crisp vector SVG flag of Pakistan (no emoji rendering).
 * Drawn on a 30×20 (3:2) official proportion viewBox with a rounded clip mask.
 */
export const PakistanFlagIcon: React.FC<PakistanFlagIconProps> = ({
  width = 24,
  height = 16,
  borderRadius = 2.5,
  borderColor = 'rgba(0, 0, 0, 0.12)',
}) => {
  return (
    <Svg width={width} height={height} viewBox="0 0 30 20" accessibilityLabel="Pakistan flag">
      <Defs>
        <ClipPath id="pkFlagClip">
          <Rect x={0} y={0} width={30} height={20} rx={borderRadius} ry={borderRadius} />
        </ClipPath>
      </Defs>

      <G clipPath="url(#pkFlagClip)">
        {/* White hoist stripe (left 25%) */}
        <Rect x={0} y={0} width={7.5} height={20} fill="#FFFFFF" />
        {/* Official Pakistan dark green field (right 75%) */}
        <Rect x={7.5} y={0} width={22.5} height={20} fill="#01411C" />

        {/* White crescent */}
        <Circle cx={18.75} cy={10} r={5.4} fill="#FFFFFF" />
        <Circle cx={20.35} cy={8.65} r={4.85} fill="#01411C" />

        {/* White 5-pointed star */}
        <Path
          d="M21.95 5.6 L22.55 7.15 L24.2 7.2 L22.9 8.2 L23.38 9.8 L21.95 8.85 L20.52 9.8 L21 8.2 L19.7 7.2 L21.35 7.15 Z"
          fill="#FFFFFF"
          transform="rotate(-24 21.95 7.7)"
        />
      </G>

      {/* Hairline frame for crisp definition on light & dark surfaces */}
      <Rect
        x={0.35}
        y={0.35}
        width={29.3}
        height={19.3}
        rx={borderRadius}
        ry={borderRadius}
        fill="none"
        stroke={borderColor}
        strokeWidth={0.7}
      />
    </Svg>
  );
};
