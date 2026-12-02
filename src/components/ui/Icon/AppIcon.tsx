import React, { createElement, memo, useMemo } from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, type SvgProps } from 'react-native-svg';
import type { IconSvgElement } from '@hugeicons/react-native';

import { toHugeiconsStrokeWidth } from '../../../design/iconography';

/** Hugeicons glyph tag → react-native-svg primitive. */
const SVG_ELEMENTS: Record<string, React.ComponentType<any>> = {
  path: Path,
  circle: Circle,
  ellipse: Ellipse,
  rect: Rect,
  line: Line,
  polygon: Polygon,
  polyline: Polyline,
  g: G,
};

/**
 * Props shared by every app icon.
 *
 * - `size`        pixel size (default 24). Use the `iconSize` tokens from `design/iconography`.
 * - `color`       stroke colour. Pass a theme token (`colors.textPrimary`, `colors.primary`, …).
 * - `strokeWidth` weight on the app weight scale (2 = regular); mapped to Hugeicons' optical stroke.
 * - `fill`        solid fill for "on" states (rated star, favourited heart, verified badge).
 *                 `'none'` / `'transparent'` / undefined keep the outline glyph.
 */
export interface AppIconProps extends Omit<SvgProps, 'color' | 'fill' | 'strokeWidth' | 'width' | 'height'> {
  size?: number | string | undefined;
  color?: ColorValue | undefined;
  strokeWidth?: number | string | undefined;
  fill?: ColorValue | undefined;
}

export type AppIconComponent = React.NamedExoticComponent<AppIconProps>;

const isPaint = (fill: ColorValue | undefined): fill is ColorValue =>
  fill != null && fill !== 'none' && fill !== 'transparent';

/**
 * Wraps a Hugeicons glyph in the app's icon contract. Created once per icon at module load.
 *
 * Renders the <Svg> root directly rather than through `HugeiconsIcon`, because that component
 * silently drops the `style` prop — which made every `style={{ marginRight: … }}` on an icon a
 * no-op and left icons touching their labels. The output is otherwise identical.
 */
export function createAppIcon(displayName: string, glyph: IconSvgElement): AppIconComponent {
  const Icon = memo(function AppIcon({ size = 24, color = '#000', strokeWidth, fill, ...rest }: AppIconProps) {
    const stroke = toHugeiconsStrokeWidth(strokeWidth == null ? undefined : Number(strokeWidth));

    const children = useMemo(
      () =>
        glyph.map(([tag, attrs], index) => {
          const Element = SVG_ELEMENTS[tag.toLowerCase()];
          if (!Element) return null;
          return createElement(Element, {
            ...attrs,
            ...(isPaint(fill) ? { fill: fill as string } : null),
            strokeWidth: stroke,
            stroke: 'currentColor',
            key: `${tag}-${index}`,
          });
        }),
      [fill, stroke],
    );

    return (
      <Svg viewBox="0 0 24 24" fill="none" {...rest} width={size} height={size} color={color as string}>
        {children}
      </Svg>
    );
  });
  Icon.displayName = displayName;
  return Icon;
}
