import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from './index';

/** The Charrette mark: a C drawn as a sun path. Same shape as the pictures in assets/. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="20 20 60 60">
      <Path d="M67 34A23 23 0 1 0 67 66" fill="none" stroke={colors.ink} strokeWidth={8} strokeLinecap="round" />
      <Circle cx={69} cy={50} r={6.5} fill={colors.accent} />
    </Svg>
  );
}
