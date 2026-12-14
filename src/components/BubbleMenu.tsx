/**
 * 버튼 하나하나가 따로 떠오르는 말풍선 메뉴이다. 묶음 뒤에는 칠해진 상자가 없고 간격만으로 이어진다.
 * 만들기 메뉴, 이모트 고르기, 구조물 옆의 동작 버튼이 같은 모양과 움직임을 쓴다.
 */
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { BUBBLE_CLOSE_MS, bubbleOpenMs, bubbleWindow } from "../domain/bubbles";
import { T, colors } from "../ui";

/** 손가락과 마우스로 누르기 쉬운 가장 작은 크기이다. */
export const BUBBLE_SIZE = 44;

export interface BubbleItem {
  key: string;
  label: string;
  testID: string;
  onPress: () => void;
  /** 글자 앞에 그릴 그림이다. 둥근 말풍선에서는 그림만 보인다. */
  icon?: React.ReactNode;
  variant?: "plain" | "mint" | "primary";
  disabled?: boolean;
}

export type BubbleDirection = "down" | "up" | "right";

/** 같은 아이디의 말풍선 묶음이 열려 있는 동안 진행 값을 0에서 1로, 닫힐 때 1에서 0으로 움직인다. */
function useBubbleProgress(open: boolean, count: number, reducedMotion: boolean) {
  const [mounted, setMounted] = useState(open);
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (open) {
      setMounted(true);
      if (reducedMotion) {
        progress.stopAnimation();
        progress.setValue(1);
        return;
      }
      const animation = Animated.timing(progress, {
        toValue: 1,
        duration: bubbleOpenMs(count),
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== "web",
      });
      animation.start();
      return () => animation.stop();
    }
    if (!mounted) return;
    if (reducedMotion) {
      progress.stopAnimation();
      progress.setValue(0);
      setMounted(false);
      return;
    }
    const animation = Animated.timing(progress, { toValue: 0, duration: BUBBLE_CLOSE_MS, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== "web" });
    animation.start(({ finished }) => {
      if (finished) setMounted(false);
    });
    return () => animation.stop();
  }, [open, mounted, count, progress, reducedMotion]);
  // 열리는 순간 바로 그려야 여는 쪽이 같은 프레임에 첫 말풍선으로 초점을 옮길 수 있다.
  return { mounted: mounted || open, progress };
}

function Bubble({ item, index, count, open, round, direction, progress, reducedMotion }: {
  item: BubbleItem;
  index: number;
  count: number;
  open: boolean;
  round: boolean;
  direction: BubbleDirection;
  progress: Animated.Value;
  reducedMotion: boolean;
}) {
  const [start, end] = bubbleWindow(index, count);
  const mid = start + (end - start) * 0.7;
  const appear = progress.interpolate({ inputRange: [0, start, end, 1], outputRange: [0, 0, 1, 1], extrapolate: "clamp" });
  const scale = progress.interpolate({ inputRange: [0, start, mid, end, 1], outputRange: [0.55, 0.55, 1.07, 1, 1], extrapolate: "clamp" });
  const travel = 10 + index * 4;
  const shift = progress.interpolate({ inputRange: [0, start, end, 1], outputRange: [travel, travel, 0, 0], extrapolate: "clamp" });
  const offset = direction === "down" ? { translateY: Animated.multiply(shift, -1) } : direction === "up" ? { translateY: shift } : { translateX: Animated.multiply(shift, -1) };
  const fill = item.variant === "mint" ? colors.mint : item.variant === "primary" ? colors.accent : colors.white;
  const edge = item.variant === "mint" ? colors.mintDeep : item.variant === "primary" ? colors.accentDeep : colors.panelEdge;
  return (
    <Animated.View
      style={reducedMotion
        ? { opacity: open ? 1 : 0 }
        : { opacity: appear, transform: [offset, { scale }] }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={item.label}
        accessibilityState={{ disabled: !!item.disabled }}
        testID={item.testID}
        disabled={!open || item.disabled}
        onPress={() => {
          if (open && !item.disabled) item.onPress();
        }}
        style={({ pressed }) => ({
          minWidth: BUBBLE_SIZE,
          height: BUBBLE_SIZE,
          borderRadius: BUBBLE_SIZE / 2,
          paddingHorizontal: round ? 0 : 12,
          paddingLeft: round ? 0 : item.icon ? 6 : 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: pressed ? colors.mint : fill,
          borderWidth: 2,
          borderColor: pressed ? colors.mintDeep : edge,
          borderBottomWidth: pressed ? 2 : 3.5,
          opacity: item.disabled ? 0.5 : 1,
          shadowColor: colors.ink,
          shadowOpacity: 0.16,
          shadowRadius: 6,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
        })}
      >
        {!!item.icon && (
          <View style={{ width: round ? BUBBLE_SIZE - 6 : 32, height: round ? BUBBLE_SIZE - 6 : 32, borderRadius: 16, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            {item.icon}
          </View>
        )}
        {!round && <T size={13.5} weight="700" lines={1}>{item.label}</T>}
      </Pressable>
    </Animated.View>
  );
}

/**
 * 고정된 기준점에서 말풍선을 하나씩 띄운다. `style`로 위치만 정하고, 감싸는 View는 투명하며 레이아웃을 밀어내지 않는다.
 * 열려 있을 때만 누를 수 있고, 닫히는 동안에는 거꾸로 접히며 사라진다.
 */
export function BubbleMenu({ open, items, direction, round = false, reducedMotion, menuRef, role, label, testID, style, wrap = false }: {
  open: boolean;
  items: readonly BubbleItem[];
  direction: BubbleDirection;
  round?: boolean;
  reducedMotion: boolean;
  menuRef?: React.Ref<React.ComponentRef<typeof View>>;
  role: "menu" | "toolbar" | "none";
  label?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  wrap?: boolean;
}) {
  const { mounted, progress } = useBubbleProgress(open, items.length, reducedMotion);
  if (!mounted) return null;
  const column = direction === "down";
  return (
    <View
      ref={menuRef}
      testID={testID}
      pointerEvents={open ? "box-none" : "none"}
      aria-hidden={!open}
      accessibilityRole={role === "none" ? undefined : role}
      accessibilityLabel={label}
      style={[{ flexDirection: column ? "column" : "row", flexWrap: wrap ? "wrap" : "nowrap", alignItems: column ? "flex-start" : "center", gap: 8, backgroundColor: "transparent" }, style]}
    >
      {items.map((item, index) => (
        <Bubble key={item.key} item={item} index={index} count={items.length} open={open} round={round} direction={direction} progress={progress} reducedMotion={reducedMotion} />
      ))}
    </View>
  );
}
