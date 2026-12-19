import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '../../core/ui';
import type { Point, SketchItem } from '../domain/sketch';

export function useAspect(uri: string): number {
  const [aspect, setAspect] = useState(4 / 3);
  useEffect(() => {
    Image.getSize(uri, (w, h) => w && h && setAspect(w / h), () => {});
  }, [uri]);
  return aspect;
}

const STROKE = 2.5;

function head([x1, y1]: Point, [x2, y2]: Point) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const at = (a: number) => `${x2 - 12 * Math.cos(angle + a)} ${y2 - 12 * Math.sin(angle + a)}`;
  return `M ${at(0.45)} L ${x2} ${y2} L ${at(-0.45)}`;
}

function Caption({ at: [x, y], text }: { at: Point; text: string }) {
  const width = Math.max(24, text.length * 8 + 10);
  return (
    <G>
      <Rect x={x - width / 2} y={y - 11} width={width} height={22} rx={3} fill="white" opacity={0.9} />
      <SvgText x={x} y={y + 5} fontSize={14} fill={colors.ink} textAnchor="middle">
        {text}
      </SvgText>
    </G>
  );
}

/** A photo with its arrows, labels and dimensions drawn on top. The photo itself is never changed. */
export function SketchView({ uri, items, width }: { uri: string; items: readonly SketchItem[]; width: number }) {
  const height = width / useAspect(uri);
  const scale = ([x, y]: Point): Point => [x * width, y * height];
  return (
    <View style={{ width, height }}>
      <Image source={{ uri }} style={{ width, height }} />
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        {items.map((item, i) => {
          if (item.kind === 'label') return <Caption key={i} at={scale(item.at)} text={item.text} />;
          const from = scale(item.from);
          const to = scale(item.to);
          return (
            <G key={i}>
              <Line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={colors.accent} strokeWidth={STROKE} />
              <Path d={head(from, to)} stroke={colors.accent} strokeWidth={STROKE} fill="none" />
              {item.kind === 'dimension' ? (
                <>
                  <Path d={head(to, from)} stroke={colors.accent} strokeWidth={STROKE} fill="none" />
                  <Caption at={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]} text={item.text} />
                </>
              ) : null}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}
