import Svg, { Circle, Ellipse, G, Path, Polygon, Rect } from "react-native-svg";
import type { DecorationKind } from "../domain/chairs";

export const DECORATION_SIZES: Record<DecorationKind, { width: number; height: number }> = {
  planter: { width: 56, height: 60 },
  lantern: { width: 48, height: 68 },
};

/** 정원의 파스텔 색에 맞춘 아이소메트릭 나무 화분이다. `wet`이면 흙이 짙어지고 잎에 물방울이 맺힌다. */
export function PlanterArt({ shadow = true, wet = false, width, height }: { shadow?: boolean; wet?: boolean; width?: number; height?: number }) {
  const size = DECORATION_SIZES.planter;
  return (
    <Svg width={width ?? size.width} height={height ?? size.height} viewBox="0 0 56 60" pointerEvents="none">
      {shadow && <Ellipse cx={28} cy={53} rx={21} ry={5.5} fill={wet ? "#5d8fb0" : "#4a4038"} opacity={wet ? 0.24 : 0.18} />}
      <Polygon points="8,36 28,46 28,55 10,45" fill="#e5a67c" stroke="#704f3c" strokeWidth={2.2} strokeLinejoin="round" />
      <Polygon points="28,46 48,36 46,45 28,55" fill="#cf8a60" stroke="#704f3c" strokeWidth={2.2} strokeLinejoin="round" />
      <Polygon points="6,34 28,24 50,34 28,45" fill="#f3be96" stroke="#704f3c" strokeWidth={2.2} strokeLinejoin="round" />
      <Polygon points="12,34 28,27 44,34 28,41" fill={wet ? "#4a362a" : "#6e5240"} />
      <G>
        <Circle cx={19} cy={27} r={9} fill={wet ? "#68c495" : "#75c49b"} stroke="#4a4038" strokeWidth={2} />
        <Circle cx={37} cy={27} r={8.5} fill={wet ? "#68c495" : "#75c49b"} stroke="#4a4038" strokeWidth={2} />
        <Circle cx={28} cy={22} r={11} fill={wet ? "#86dcb3" : "#8fd6b4"} stroke="#4a4038" strokeWidth={2} />
        <Circle cx={23} cy={17} r={3.5} fill="#a5dd9b" opacity={0.8} />
        <Circle cx={20} cy={25} r={3.2} fill="#ff9eb5" stroke="#4a4038" strokeWidth={1.3} />
        <Circle cx={20} cy={25} r={1.2} fill="#ffc94d" />
        <Circle cx={30} cy={18} r={3.4} fill="#fff3a8" stroke="#4a4038" strokeWidth={1.3} />
        <Circle cx={30} cy={18} r={1.2} fill="#ffc94d" />
        <Circle cx={36} cy={26} r={3} fill="#ffffff" stroke="#4a4038" strokeWidth={1.3} />
        <Circle cx={36} cy={26} r={1.1} fill="#ffc94d" />
      </G>
      {wet && (
        <G testID="planter-wet">
          <Path d="M14 19c0 1.8 1 3 2.2 3s2.2-1.2 2.2-3S16.2 15 16.2 15 14 17.2 14 19Z" fill="#9fd8f0" stroke="#4a7d99" strokeWidth={1} />
          <Path d="M38 17c0 1.6 0.9 2.7 2 2.7s2-1.1 2-2.7-2-3.6-2-3.6S38 15.4 38 17Z" fill="#9fd8f0" stroke="#4a7d99" strokeWidth={1} />
          <Path d="M27 30c0 1.4 0.8 2.3 1.7 2.3s1.7-0.9 1.7-2.3-1.7-3-1.7-3S27 28.6 27 30Z" fill="#9fd8f0" stroke="#4a7d99" strokeWidth={1} />
        </G>
      )}
    </Svg>
  );
}

/** 돌과 나무로 된 아이소메트릭 정원등이다. 켜져 있으면 따뜻하게 빛나며 바닥을 비추고, 꺼지면 창호지가 흐려진다. */
export function LanternArt({ shadow = true, lit = true, width, height }: { shadow?: boolean; lit?: boolean; width?: number; height?: number }) {
  const size = DECORATION_SIZES.lantern;
  return (
    <Svg width={width ?? size.width} height={height ?? size.height} viewBox="0 0 48 68" pointerEvents="none">
      {shadow && lit && <Ellipse testID="lantern-light-pool" cx={24} cy={61} rx={23} ry={6.5} fill="#ffe08a" opacity={0.45} />}
      {shadow && <Ellipse cx={24} cy={61} rx={16} ry={4.5} fill="#4a4038" opacity={lit ? 0.12 : 0.2} />}
      {lit && <Circle testID="lantern-glow" cx={24} cy={27} r={21} fill="#ffe89a" opacity={0.42} />}
      <Polygon points="12,56 24,50 36,56 24,62" fill="#cbb8a3" stroke="#4a4038" strokeWidth={2.2} strokeLinejoin="round" />
      <Rect x={20.5} y={37} width={7} height={19} rx={2.5} fill="#b49f89" stroke="#4a4038" strokeWidth={2.2} />
      <Polygon points="14,36 24,31 34,36 24,41" fill="#cbb8a3" stroke="#4a4038" strokeWidth={2} strokeLinejoin="round" />
      <Rect x={16} y={19} width={16} height={17} rx={3} fill={lit ? "#fff6cc" : "#e9e3d6"} stroke="#4a4038" strokeWidth={2.2} />
      <Ellipse cx={24} cy={28} rx={4.5} ry={5.5} fill={lit ? "#ffd166" : "#cfc6b6"} />
      <Ellipse cx={24} cy={29} rx={2.2} ry={3} fill={lit ? "#fffaf2" : "#bdb3a2"} />
      <Path d="M24 19v17" stroke="#4a4038" strokeWidth={1.6} />
      <Polygon points="10,20 24,9 38,20 24,24" fill="#8c7a6b" stroke="#4a4038" strokeWidth={2.2} strokeLinejoin="round" />
      <Circle cx={24} cy={8.5} r={2.8} fill="#cbb8a3" stroke="#4a4038" strokeWidth={2} />
    </Svg>
  );
}

/** Draws a placed garden decoration by kind. */
export function DecorationArt({ kind, shadow = true, lit = true, wet = false, width, height }: { kind: DecorationKind; shadow?: boolean; lit?: boolean; wet?: boolean; width?: number; height?: number }) {
  return kind === "planter"
    ? <PlanterArt shadow={shadow} wet={wet} width={width} height={height} />
    : <LanternArt shadow={shadow} lit={lit} width={width} height={height} />;
}
