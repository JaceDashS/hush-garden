import React from "react";
import { View } from "react-native";
import type { BuildableStructure } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { SpeakerArt } from "../game/sprites";
import { useT } from "../i18n";
import { BubbleMenu, type BubbleItem } from "./BubbleMenu";

/** 왼쪽 위 만들기 버튼 아래로 구조물 말풍선이 하나씩 내려오는 비모달 메뉴이다. */
export function BuildMenu({
  open,
  page,
  reducedMotion,
  maxWidth,
  menuRef,
  showChair,
  showDecorations,
  onBuildSpeaker,
  onShowStructures,
  onSelectStructure,
  onBack,
}: {
  open: boolean;
  page: "categories" | "structures";
  reducedMotion: boolean;
  maxWidth: number;
  menuRef: React.Ref<React.ComponentRef<typeof View>>;
  showChair: boolean;
  showDecorations: boolean;
  onBuildSpeaker: () => void;
  onShowStructures: () => void;
  onSelectStructure: (kind: BuildableStructure) => void;
  onBack: () => void;
}) {
  const t = useT();
  const items: BubbleItem[] = page === "categories" ? [
    {
      key: "structures",
      label: t("build.structures"),
      testID: "build-structures",
      icon: <ChairArt shadow={false} width={24} height={28} />,
      disabled: !showChair && !showDecorations,
      onPress: onShowStructures,
    },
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
  ] : [
    ...(showChair ? [{ key: "chair", label: t("build.chair"), testID: "build-chair", icon: <ChairArt shadow={false} width={24} height={28} />, onPress: () => onSelectStructure("chair") }] : []),
    ...(showDecorations
      ? [
          { key: "planter", label: t("build.planter"), testID: "build-planter", icon: <DecorationArt kind="planter" shadow={false} width={26} height={28} />, onPress: () => onSelectStructure("planter") },
          { key: "lantern", label: t("build.lantern"), testID: "build-lantern", icon: <DecorationArt kind="lantern" shadow={false} width={22} height={28} />, onPress: () => onSelectStructure("lantern") },
        ]
      : []),
    { key: "back", label: t("common.back"), testID: "build-back", onPress: onBack },
  ];
  return (
    <BubbleMenu
      key={page}
      open={open}
      items={items}
      direction="down"
      reducedMotion={reducedMotion}
      menuRef={menuRef}
      role="menu"
      label={t(page === "categories" ? "top.create" : "build.structures")}
      testID="build-menu"
      style={{ position: "absolute", top: 42, left: 0, maxWidth, zIndex: 40 }}
    />
  );
}
