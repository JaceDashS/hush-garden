import React, { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform } from "react-native";
import { EMOTE_DURATION_MS, EMOTE_ICONS, type ActiveEmote } from "../domain/emotes";
import { useT } from "../i18n";
import { T, colors } from "../ui";

const FADE_START_MS = EMOTE_DURATION_MS - 300;

/** Read the system preference once for the scene and keep it in sync while playing. */
export function useReducedEmoteMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let subscribed = true;
    let preferenceChanged = false;
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      preferenceChanged = true;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (subscribed && !preferenceChanged) setReduced(value);
    });
    return () => {
      subscribed = false;
      listener?.remove();
    };
  }, []);
  return reduced;
}

function emoteAge(shownAt: number) {
  return Math.max(0, Math.min(EMOTE_DURATION_MS, Date.now() - shownAt));
}

/** A single reaction through its original lifetime, including when it appears after landing. */
export const EmoteOverlay = React.memo(function EmoteOverlay({ actorId, emote, reducedMotion }: {
  actorId: string;
  emote: ActiveEmote;
  reducedMotion: boolean;
}) {
  const t = useT();
  const [elapsed] = useState(() => new Animated.Value(emoteAge(emote.shownAt)));
  useEffect(() => {
    if (reducedMotion) return;
    const age = emoteAge(emote.shownAt);
    elapsed.setValue(age);
    const animation = Animated.timing(elapsed, {
      toValue: EMOTE_DURATION_MS,
      duration: EMOTE_DURATION_MS - age,
      easing: Easing.linear,
      isInteraction: false,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [elapsed, emote.shownAt, reducedMotion]);

  const opacity = reducedMotion ? 1 : elapsed.interpolate({
    inputRange: [0, 90, FADE_START_MS, EMOTE_DURATION_MS],
    outputRange: [0.35, 1, 1, 0],
  });
  const scale = reducedMotion ? 1 : elapsed.interpolate({
    inputRange: [0, 105, 210],
    outputRange: [0.82, 1.06, 1],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      pointerEvents="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={t(`emote.${emote.icon}`)}
      testID={`actor-emote-${actorId}`}
      style={{ width: 34, height: 34, marginBottom: 3, borderRadius: 17, backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.panelEdge, alignItems: "center", justifyContent: "center", opacity, transform: [{ scale }] }}
    >
      <T size={22}>{EMOTE_ICONS[emote.icon]}</T>
    </Animated.View>
  );
});
