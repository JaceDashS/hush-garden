import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { colors } from "../ui";

const SIDEBAR_WIDTH = 380;
const SHEET_SHARE = 0.56;
const SLIDE_MS = 240;

/** Reserves the panel's visible space while its full-size contents slide in or out. */
export function EditorPanel({ open, wide, availableHeight, insetTop, insetBottom, reducedMotion, children }: {
  open: boolean;
  wide: boolean;
  availableHeight: number;
  insetTop: number;
  insetBottom: number;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const [retained, setRetained] = useState(open);
  const [progress] = useState(() => new Animated.Value(open && reducedMotion ? 1 : 0));
  const lastContent = useRef<React.ReactNode>(null);
  const fullSize = wide ? SIDEBAR_WIDTH : availableHeight * SHEET_SHARE;
  const extent = useMemo(() => progress.interpolate({ inputRange: [0, 1], outputRange: [0, fullSize] }), [progress, fullSize]);

  useLayoutEffect(() => {
    if (open) lastContent.current = children;
  }, [open, children]);

  useLayoutEffect(() => {
    if (reducedMotion) {
      progress.setValue(open ? 1 : 0);
      setRetained(open);
      if (!open) lastContent.current = null;
      return;
    }
    if (open) setRetained(true);
    const transition = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: SLIDE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
      isInteraction: false,
    });
    transition.start(({ finished }) => {
      if (finished && !open) {
        lastContent.current = null;
        setRetained(false);
      }
    });
    return () => transition.stop();
  }, [open, progress, reducedMotion]);

  if (!open && (!retained || reducedMotion)) return null;
  const size = reducedMotion ? fullSize : extent;

  return (
    <Animated.View
      testID="editor-panel"
      pointerEvents={open ? "auto" : "none"}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? "auto" : "no-hide-descendants"}
      style={[styles.slot, wide ? { width: size } : { height: size }]}
    >
      <View style={[styles.content, wide
        ? { width: fullSize, bottom: 0, borderLeftWidth: 2, borderLeftColor: colors.panelEdge, paddingTop: insetTop }
        : { height: fullSize, right: 0, borderTopWidth: 2, borderTopColor: colors.panelEdge, paddingBottom: insetBottom }]}>
        {open ? children : lastContent.current}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { flexShrink: 0, overflow: "hidden" },
  content: { position: "absolute", top: 0, left: 0, backgroundColor: colors.panel },
});
