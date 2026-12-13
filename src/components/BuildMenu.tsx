import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, View } from "react-native";
import type { DecorationKind } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { SpeakerArt } from "../game/sprites";
import { useT } from "../i18n";
import { T, colors } from "../ui";

const OPEN_MS = 150;
const CLOSE_MS = 120;

interface BuildMenuOption {
  id: string;
  label: string;
  testID: string;
  preview: React.ReactNode;
  onPress: () => void;
}

/** Nonmodal structure picker anchored below the top-left Build button. */
export function BuildMenu({
  open,
  reducedMotion,
  maxWidth,
  menuRef,
  showChair,
  showDecorations,
  onBuildSpeaker,
  onBuildChair,
  onBuildDecoration,
}: {
  open: boolean;
  reducedMotion: boolean;
  maxWidth: number;
  menuRef: React.Ref<React.ComponentRef<typeof View>>;
  showChair: boolean;
  showDecorations: boolean;
  onBuildSpeaker: () => void;
  onBuildChair: () => void;
  onBuildDecoration: (kind: DecorationKind) => void;
}) {
  const t = useT();
  const [mounted, setMounted] = useState(open);
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    if (open) {
      setMounted(true);
      if (reducedMotion) {
        progress.stopAnimation();
        progress.setValue(1);
        return;
      }
      const anim = Animated.timing(progress, {
        toValue: 1,
        duration: OPEN_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== "web",
      });
      anim.start();
      return () => anim.stop();
    }
    if (!mounted) return;
    if (reducedMotion) {
      progress.stopAnimation();
      progress.setValue(0);
      setMounted(false);
      return;
    }
    const anim = Animated.timing(progress, {
      toValue: 0,
      duration: CLOSE_MS,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    });
    anim.start(({ finished }) => {
      if (finished) setMounted(false);
    });
    return () => anim.stop();
  }, [open, mounted, progress, reducedMotion]);

  if (!mounted) return null;

  const options: BuildMenuOption[] = [
    {
      id: "speaker",
      label: t("build.speaker"),
      testID: "speaker-create",
      preview: (
        <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          <View style={{ transform: [{ scale: 0.36 }] }}>
            <SpeakerArt color="brown" shadow={false} />
          </View>
        </View>
      ),
      onPress: onBuildSpeaker,
    },
    ...(showChair
      ? [{
          id: "chair",
          label: t("build.chair"),
          testID: "build-chair",
          preview: <ChairArt shadow={false} width={24} height={28} />,
          onPress: onBuildChair,
        }]
      : []),
    ...(showDecorations
      ? [
          {
            id: "planter",
            label: t("build.planter"),
            testID: "build-planter",
            preview: <DecorationArt kind="planter" shadow={false} width={26} height={28} />,
            onPress: () => onBuildDecoration("planter"),
          },
          {
            id: "lantern",
            label: t("build.lantern"),
            testID: "build-lantern",
            preview: <DecorationArt kind="lantern" shadow={false} width={22} height={28} />,
            onPress: () => onBuildDecoration("lantern"),
          },
        ]
      : []),
  ];

  const translateY = reducedMotion
    ? 0
    : progress.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] });

  return (
    <Animated.View
      ref={menuRef}
      testID="build-menu"
      pointerEvents={open ? "auto" : "none"}
      aria-hidden={!open}
      accessibilityRole="menu"
      accessibilityLabel={t("top.create")}
      style={{
        position: "absolute",
        top: 40,
        left: 0,
        minWidth: Math.min(200, maxWidth),
        maxWidth,
        padding: 6,
        gap: 4,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: colors.panelEdge,
        backgroundColor: colors.panel,
        shadowColor: "#4a4038",
        shadowOpacity: 0.14,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 6,
        zIndex: 40,
        opacity: reducedMotion ? (open ? 1 : 0) : progress,
        transform: [{ translateY }],
      }}
    >
      {options.map((option) => (
        <Pressable
          key={option.id}
          accessibilityRole="button"
          accessibilityLabel={option.label}
          testID={option.testID}
          disabled={!open}
          onPress={() => {
            if (!open) return;
            option.onPress();
          }}
          style={({ pressed }) => ({
            minHeight: 42,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: 12,
            borderWidth: 1.5,
            borderColor: pressed ? colors.mintDeep : colors.panelEdge,
            backgroundColor: pressed ? colors.mint : colors.white,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          })}
        >
          <View style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center" }}>
            {option.preview}
          </View>
          <T size={13.5} weight="700" lines={1} style={{ flexShrink: 1 }}>
            {option.label}
          </T>
        </Pressable>
      ))}
    </Animated.View>
  );
}
