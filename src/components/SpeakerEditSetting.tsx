import { View } from "react-native";
import { SPEAKER_EDIT_ACCESS, type SpeakerEditAccess } from "../api/types";
import { useT } from "../i18n";
import { Chips, T } from "../ui";

/** Shared speaker permission selector for room creation and the host's room settings. */
export function SpeakerEditSetting({ value, onChange }: { value: SpeakerEditAccess; onChange: (value: SpeakerEditAccess) => void }) {
  const t = useT();
  const label = t("room.speakerEditAccess");
  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight="700">{label}</T>
      <Chips
        label={label}
        value={value}
        options={SPEAKER_EDIT_ACCESS.map((mode) => ({ value: mode, label: t(`room.speakerEdit.${mode}`) }))}
        onChange={onChange}
        testID="room-speaker-edit-access"
      />
    </View>
  );
}
