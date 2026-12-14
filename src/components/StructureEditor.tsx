import React, { useState } from "react";
import { Switch, View } from "react-native";
import { STRUCTURE_NAME_MAX_LENGTH, cleanStructureName, isLanternLit, type Chair, type Decoration } from "../domain/chairs";
import { useT } from "../i18n";
import { Btn, Input, T, colors } from "../ui";

export function StructureEditor({ item, onCancel, onSave }: {
  item: Chair | Decoration;
  onCancel: () => void;
  onSave: (name: string, lit?: boolean) => void;
}) {
  const t = useT();
  const kind = "kind" in item ? item.kind : "chair";
  const typeName = t(`build.${kind}`);
  const [name, setName] = useState(item.name ?? "");
  const [lit, setLit] = useState(() => "kind" in item && item.kind === "lantern" && isLanternLit(item));
  const save = () => onSave(cleanStructureName(name), kind === "lantern" ? lit : undefined);
  return (
    <View style={{ backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 16, gap: 14 }}>
      <T size={16} weight="800">{t("structure.editTitle", { type: typeName })}</T>
      <Input autoFocus label={t("structure.name")} value={name} placeholder={typeName} maxLength={STRUCTURE_NAME_MAX_LENGTH} onChangeText={setName} onSubmit={save} testID="structure-name" />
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
