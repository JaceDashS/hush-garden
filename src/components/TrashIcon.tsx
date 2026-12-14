import { __iconData } from "lucide-react-native/icons/trash";
import React, { useLayoutEffect, useState } from "react";
import { Animated, Easing } from "react-native";
import Svg, { G, Path } from "react-native-svg";

const OPEN_ANGLE = -28;
const LID_HINGE = "3 6";

// Lucide's trash-2 alias points to trash. Its final two paths form the lid and handle.
const paths = __iconData.node.map(([, { d, key }]) => <Path key={String(key)} d={String(d)} />);
const body = paths.slice(0, -2);
const lid = paths.slice(-2);

/** The body is stationary while the lid turns around its left endpoint. */
export function TrashIcon({ open, color, instant }: { open: boolean; color: string; instant: boolean }) {
  const target = open ? OPEN_ANGLE : 0;
  const [rotation] = useState(() => new Animated.Value(target));
  const [angle, setAngle] = useState(target);

  useLayoutEffect(() => {
    if (instant) {
      rotation.setValue(target);
      setAngle(target);
      return;
    }
    const listener = rotation.addListener(({ value }) => setAngle(value));
    const animation = Animated.timing(rotation, {
      toValue: target,
      duration: 150,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
      isInteraction: false,
    });
    animation.start();
    return () => {
      animation.stop();
      rotation.removeListener(listener);
    };
  }, [instant, rotation, target]);

  return (
    <Svg width={22} height={22} viewBox="-3 -6 30 30" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {body}
      <G transform={`rotate(${instant ? target : angle} ${LID_HINGE})`}>{lid}</G>
    </Svg>
  );
}
