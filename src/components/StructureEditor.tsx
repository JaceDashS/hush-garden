import React, { useImperativeHandle, useRef, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { BUILDABLE_STRUCTURES, STRUCTURE_NAME_MAX_LENGTH, cleanStructureName, isLanternLit, normalizeLanternBrightness, type BuildableStructure, type Chair, type Decoration, type StructureEdits } from "../domain/chairs";
import { ChairArt } from "../game/ChairArt";
import { DecorationArt } from "../game/DecorationArt";
import { useT } from "../i18n";
import { Btn, Input, Slider, T, colors } from "../ui";

export interface StructureEditorHandle {
  commitName: () => void;
}

export function StructureEditor({ ref, item, canName, canFlipChair, canChangeKind, onKindChange, onChange, onClose }: {
  ref: React.Ref<StructureEditorHandle>;
  item: Chair | Decoration;
  canName: boolean;
  canFlipChair: boolean;
  canChangeKind?: (kind: BuildableStructure) => boolean;
  onKindChange: (kind: BuildableStructure) => void;
  onChange: (edits: StructureEdits) => void;
  onClose: () => void;
}) {
  const t = useT();
  const decoration = "kind" in item ? item : undefined;
  const kind = decoration?.kind ?? "chair";
  const typeName = t(`build.${kind}`);
  const [name, setName] = useState(item.name ?? "");
  const appliedName = useRef(item.name ?? "");
  const commitName = () => {
    if (!canName) return;
    const next = cleanStructureName(name);
    setName(next);
    if (next === appliedName.current) return;
    appliedName.current = next;
    onChange({ name: next });
  };
  useImperativeHandle(ref, () => ({ commitName }));
  return (
    <ScrollView testID="structure-editor" style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 14 }} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <T size={16} weight="800">{t("structure.editTitle", { type: typeName })}</T>
        <Btn small title={t("common.close")} onPress={() => { commitName(); onClose(); }} testID="structure-editor-close" />
      </View>
      {canChangeKind && (
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {BUILDABLE_STRUCTURES.map((choice) => {
            const selected = choice === kind;
            const disabled = !selected && !canChangeKind(choice);
            return (
              <Pressable
                key={choice}
                accessibilityRole="radio"
                accessibilityLabel={t(`build.${choice}`)}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                testID={`structure-kind-${choice}`}
                onPress={() => { if (!selected) { commitName(); onKindChange(choice); } }}
                style={{ opacity: disabled ? 0.35 : 1, width: 50, height: 56, borderRadius: 12, borderWidth: 2, borderColor: selected ? colors.mintDeep : colors.panelEdge, backgroundColor: selected ? colors.mint : colors.white, alignItems: "center", justifyContent: "center" }}
              >
                <View pointerEvents="none">
                  {choice === "chair" ? <ChairArt shadow={false} width={31} height={38} /> : <DecorationArt kind={choice} shadow={false} width={32} height={38} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {canName && <Input label={t("structure.name")} value={name} placeholder={typeName} maxLength={STRUCTURE_NAME_MAX_LENGTH} onChangeText={setName} onSubmit={commitName} onBlur={commitName} testID="structure-name" />}
      {decoration?.kind === "lantern" && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <T>{t("structure.lanternLight")}</T>
            <Switch accessibilityLabel={t("structure.lanternLight")} value={isLanternLit(decoration)} onValueChange={(lit) => onChange({ name: appliedName.current, lit })} testID="structure-lantern-light" />
          </View>
          <Slider
            label={t("structure.lanternBrightness")}
            min={0.1}
            max={3}
            value={decoration.brightness ?? 1}
            accessibilityStep={0.1}
            commitOnRelease
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => onChange({ name: appliedName.current, brightness: normalizeLanternBrightness(value) })}
            testID="structure-lantern-brightness"
          />
        </>
      )}
      {canFlipChair && !("kind" in item) && (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <T>{t("structure.flipChair")}</T>
          <Switch accessibilityLabel={t("structure.flipChair")} value={!!item.flipped} onValueChange={(flipped) => onChange({ name: appliedName.current, flipped })} testID="structure-chair-flip" />
        </View>
      )}
    </ScrollView>
  );
}
