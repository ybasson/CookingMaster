import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme';

interface Props {
  size?: number;
  color?: string;
}

const stroke = (color: string) => ({
  stroke: color,
  strokeWidth: 1.7,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  fill: 'none',
});

export const SearchIcon = ({ size = 20, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={11} cy={11} r={7} {...stroke(color)} />
    <Path d="M20 20l-3.5-3.5" {...stroke(color)} />
  </Svg>
);

export const BackIcon = ({ size = 16, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M15 5l-7 7 7 7" {...stroke(color)} />
  </Svg>
);

export const MicIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x={9} y={3} width={6} height={11} rx={3} {...stroke(color)} />
    <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" {...stroke(color)} />
  </Svg>
);

export const PlusIcon = ({ size = 20, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 5v14M5 12h14" {...stroke(color)} />
  </Svg>
);

export const CloseIcon = ({ size = 20, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M6 6l12 12M18 6L6 18" {...stroke(color)} />
  </Svg>
);

export const CameraIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 8h3l2-3h6l2 3h3v11H4z" {...stroke(color)} />
    <Circle cx={12} cy={13} r={3.5} {...stroke(color)} />
  </Svg>
);

export const PhotoIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x={3} y={5} width={18} height={14} {...stroke(color)} />
    <Path d="M3 16l5-5 4 4 3-3 6 6" {...stroke(color)} />
  </Svg>
);

export const LinkIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" {...stroke(color)} />
    <Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" {...stroke(color)} />
  </Svg>
);

export const TextIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 6h14M5 10h14M5 14h10M5 18h7" {...stroke(color)} />
  </Svg>
);

export const PenIcon = ({ size = 22, color = colors.ink }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 20l4-1 11-11-3-3L5 16z" {...stroke(color)} />
  </Svg>
);

export const TrashIcon = ({ size = 18, color = colors.muted }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" {...stroke(color)} />
  </Svg>
);

export const CheckIcon = ({ size = 14, color = colors.paper }: Props) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 12.5l4.5 4.5L19 7" {...stroke(color)} strokeWidth={2.4} />
  </Svg>
);
