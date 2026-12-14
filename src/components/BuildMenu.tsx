import React from "react";
import { View } from "react-native";
import type { DecorationKind } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { SpeakerArt } from "../game/sprites";
import { useT } from "../i18n";
import { BubbleMenu, type BubbleItem } from "./BubbleMenu";

/** 왼쪽 위 만들기 버튼 아래로 구조물 말풍선이 하나씩 내려오는 비모달 메뉴이다. */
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
  const items: BubbleItem[] = [
    {
      key: "speaker",
      label: t("build.speaker"),
      testID: "speaker-create",
      icon: (
        <View style={{ transform: [{ scale: 0.36 }] }}>
          <SpeakerArt color="brown" shadow={false} />
        </View>
      ),
      onPress: onBuildSpeaker,
    },
    ...(showChair ? [{ key: "chair", label: t("build.chair"), testID: "build-chair", icon: <ChairArt shadow={false} width={24} height={28} />, onPress: onBuildChair }] : []),
    ...(showDecorations
      ? [
          { key: "planter", label: t("build.planter"), testID: "build-planter", icon: <DecorationArt kind="planter" shadow={false} width={26} height={28} />, onPress: () => onBuildDecoration("planter") },
          { key: "lantern", label: t("build.lantern"), testID: "build-lantern", icon: <DecorationArt kind="lantern" shadow={false} width={22} height={28} />, onPress: () => onBuildDecoration("lantern") },
        ]
      : []),
  ];
  return (
    <BubbleMenu
      open={open}
      items={items}
      direction="down"
      reducedMotion={reducedMotion}
      menuRef={menuRef}
      role="menu"
      label={t("top.create")}
      testID="build-menu"
      style={{ position: "absolute", top: 42, left: 0, maxWidth, zIndex: 40 }}
    />
  );
}
