import React from "react";
import { View } from "react-native";
import { ChairArt } from "../game/ChairArt";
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
  onBuildStructure,
}: {
  open: boolean;
  reducedMotion: boolean;
  maxWidth: number;
  menuRef: React.Ref<React.ComponentRef<typeof View>>;
  showChair: boolean;
  showDecorations: boolean;
  onBuildSpeaker: () => void;
  onBuildStructure: () => void;
}) {
  const t = useT();
  const items: BubbleItem[] = [
    {
      key: "structures",
      label: t("build.structures"),
      testID: "build-structures",
      icon: <ChairArt shadow={false} width={24} height={28} />,
      disabled: !showChair && !showDecorations,
      onPress: onBuildStructure,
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
