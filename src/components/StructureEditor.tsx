import React, { useState } from "react";
import { Platform, Switch, View } from "react-native";
import { STRUCTURE_NAME_MAX_LENGTH, cleanStructureName, isLanternLit, type BuildableStructure, type Chair, type Decoration, type StructureEdits } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { useT } from "../i18n";
import { Btn, Input, T, colors } from "../ui";

export function StructureEditor({ kind, item, canName = true, canFlipChair, onCancel, onSave }: {
  kind: BuildableStructure;
  item?: Chair | Decoration;
  canName?: boolean;
  canFlipChair: boolean;
  onCancel: () => void;
  onSave: (edits: StructureEdits) => void;
}) {
  const t = useT();
  const creating = item === undefined;
  const typeName = t(`build.${kind}`);
  const [name, setName] = useState(item?.name ?? "");
  const [lit, setLit] = useState(() => !item || ("kind" in item && isLanternLit(item)));
  const [flipped, setFlipped] = useState(() => !!item && !("kind" in item) && !!item.flipped);
  const showFlip = kind === "chair" && canFlipChair;
  const save = () => onSave({
    name: cleanStructureName(name),
    ...(kind === "lantern" ? { lit } : {}),
    ...(showFlip ? { flipped } : {}),
  });
  return (
    <View style={{ backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <T size={16} weight="800">{t(creating ? "structure.createTitle" : "structure.editTitle", { type: typeName })}</T>
        <View testID="structure-preview" pointerEvents="none">
          {kind === "chair" ? <ChairArt flipped={flipped} shadow={false} width={31} height={38} /> : <DecorationArt kind={kind} lit={lit} shadow={false} width={32} height={38} />}
        </View>
      </View>
      {canName && <Input autoFocus={creating && Platform.OS === "web"} label={t("structure.name")} value={name} placeholder={typeName} maxLength={STRUCTURE_NAME_MAX_LENGTH} onChangeText={setName} onSubmit={save} testID="structure-name" />}
      {showFlip && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <T>{t("structure.flipChair")}</T>
          <Switch accessibilityLabel={t("structure.flipChair")} value={flipped} onValueChange={setFlipped} testID="structure-chair-flip" />
        </View>
      )}
      {kind === "lantern" && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <T>{t("structure.lanternLight")}</T>
          <Switch accessibilityLabel={t("structure.lanternLight")} value={lit} onValueChange={setLit} testID="structure-lantern-light" />
        </View>
      )}
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Btn title={t("common.cancel")} onPress={onCancel} />
        <Btn title={t(creating ? "top.create" : "common.save")} variant="mint" onPress={save} testID={creating ? "structure-confirm-create" : "structure-save"} />
      </View>
    </View>
  );
}
