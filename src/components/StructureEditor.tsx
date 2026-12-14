import React, { useState } from "react";
import { Switch, View } from "react-native";
import { STRUCTURE_NAME_MAX_LENGTH, cleanStructureName, isLanternLit, type Chair, type Decoration, type StructureEdits } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { useT } from "../i18n";
import { Btn, Input, T, colors } from "../ui";

export function StructureEditor({ item, canFlipChair, onCancel, onSave }: {
  item: Chair | Decoration;
  canFlipChair: boolean;
  onCancel: () => void;
  onSave: (edits: StructureEdits) => void;
}) {
  const t = useT();
  const kind = "kind" in item ? item.kind : "chair";
  const typeName = t(`build.${kind}`);
  const [name, setName] = useState(item.name ?? "");
  const [lit, setLit] = useState(() => "kind" in item && item.kind === "lantern" && isLanternLit(item));
  const [flipped, setFlipped] = useState(() => !("kind" in item) && !!item.flipped);
  const showFlip = kind === "chair" && canFlipChair;
  const save = () => onSave({
    name: cleanStructureName(name),
    ...(kind === "lantern" ? { lit } : {}),
    ...(showFlip ? { flipped } : {}),
  });
  return (
    <View style={{ backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <T size={16} weight="800">{t("structure.editTitle", { type: typeName })}</T>
        {(kind === "chair" || kind === "lantern") && (
          <View testID="structure-preview" pointerEvents="none">
            {kind === "chair" ? <ChairArt flipped={flipped} shadow={false} width={31} height={38} /> : <DecorationArt kind="lantern" lit={lit} shadow={false} width={32} height={38} />}
          </View>
        )}
      </View>
      <Input label={t("structure.name")} value={name} placeholder={typeName} maxLength={STRUCTURE_NAME_MAX_LENGTH} onChangeText={setName} onSubmit={save} testID="structure-name" />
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
        <Btn title={t("common.save")} variant="mint" onPress={save} testID="structure-save" />
      </View>
    </View>
  );
}
