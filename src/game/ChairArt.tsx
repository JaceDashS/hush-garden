import Svg, { Ellipse, G, Path, Polygon } from "react-native-svg";

export const CHAIR_SIZE = { width: 52, height: 64 };

/** A small wooden chair drawn in the garden's quarter view. */
export function ChairArt({ shadow = true, width, height, flipped = false }: { shadow?: boolean; width?: number; height?: number; flipped?: boolean }) {
  return (
    <Svg width={width ?? CHAIR_SIZE.width} height={height ?? CHAIR_SIZE.height} viewBox="0 0 52 64" pointerEvents="none">
      {shadow && <Ellipse cx={26} cy={57} rx={20} ry={5} fill="#4a4038" opacity={0.18} />}
      <G transform={flipped ? "translate(52 0) scale(-1 1)" : undefined}>
        <Path d="M10 31v16m14-8v19m18-27v17" stroke="#704f3c" strokeWidth={4} strokeLinecap="round" />
        <Polygon points="9,29 24,23 43,29 25,40" fill="#ecbb85" stroke="#704f3c" strokeWidth={2.5} strokeLinejoin="round" />
        <Path d="M9 29 7 10Q7 7 10 6L25 2Q28 1 28 4L29 21 10 29Z" fill="#dba273" stroke="#704f3c" strokeWidth={2.5} strokeLinejoin="round" />
        <Path d="m12 13 11-4m-10 10 11-4" stroke="#af7657" strokeWidth={1.5} strokeLinecap="round" />
      </G>
    </Svg>
  );
}
