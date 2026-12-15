import React, { useEffect, useRef } from "react";
import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { KEYBOARD_SHORTCUT_GROUPS } from "../domain/shortcuts";
import { useT } from "../i18n";
import { Btn, Card, T, colors } from "../ui";

/** 웹과 데스크톱 설정에서 키보드 단축키 목록을 보여 주는 대화상자이다. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const keydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeHandler.current();
    };
    window.addEventListener("keydown", keydown, true);
    return () => window.removeEventListener("keydown", keydown, true);
  }, []);

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
        <Pressable accessibilityLabel={t("common.close")} onPress={onClose} style={{ position: "absolute", inset: 0, backgroundColor: "rgba(74,64,56,.45)" }} />
        <View testID="shortcuts-dialog" style={{ width: "100%", maxWidth: 460, maxHeight: "84%", alignSelf: "center" }}>
          <Card title={t("shortcuts.title")} style={{ maxHeight: "100%" }}>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingRight: Platform.OS === "web" ? 4 : 0 }}>
              {KEYBOARD_SHORTCUT_GROUPS.map((group) => (
                <View key={group.id} style={{ gap: 6 }}>
                  <T size={12.5} weight="800" tone="muted">{t(group.title)}</T>
                  <View style={{ gap: 6 }}>
                    {group.items.map((item) => (
                      <View
                        key={item.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          paddingVertical: 6,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          backgroundColor: "#fffaf2",
                          borderWidth: 1,
                          borderColor: colors.panelEdge,
                        }}
                      >
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 7,
                            backgroundColor: colors.white,
                            borderWidth: 1.5,
                            borderColor: colors.panelEdge,
                            minWidth: 36,
                            alignItems: "center",
                          }}
                        >
                          <T size={12.5} weight="800">{item.keys}</T>
                        </View>
                        <T size={13} style={{ flex: 1, textAlign: "right" }}>{t(item.label)}</T>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </ScrollView>
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <Btn small variant="primary" title={t("common.close")} onPress={onClose} testID="shortcuts-close" />
            </View>
          </Card>
        </View>
      </View>
    </Modal>
  );
}
