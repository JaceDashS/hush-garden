/** In-room modal showing invite code, host country, live member roster, and host management controls. */
import * as Clipboard from "expo-clipboard";
import React, { useEffect, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { roomTitle, speakerEditAccess, type RoomDetail, type RoomMember, type RoomSettingsPatch } from "../api/types";
import { roomMinutesOfDay, type RoomTime, formatClock } from "../domain/daylight";
import { useT } from "../i18n";
import { showMessage } from "../toasts";
import { Btn, Card, Check, Chips, Input, Slider, T, colors } from "../ui";
import { countryFlag } from "./RoomLobby";
import { SpeakerEditSetting } from "./SpeakerEditSetting";

const TIME_MODES = ["host", "running", "fixed"] as const;
const TIME_STEP = 15;
/** Room panel width wide enough for the three time mode chips on one line. */
export const ROOM_PANEL_WIDTH = 460;
const LAST_TIME_STEP = 24 * 60 - TIME_STEP;


export function RoomPanel({
  room,
  myPeerId,
  members,
  onUpdateSettings,
  onTransferHost,
  onSetSpeakerEditor,
  onInspectMember,
  onKick,
  onLeave,
  onClose,
}: {
  room: RoomDetail;
  myPeerId: string;
  members: readonly RoomMember[];
  onUpdateSettings: (patch: RoomSettingsPatch) => void;
  onTransferHost: (peerId: string) => void;
  onSetSpeakerEditor: (peerId: string, allowed: boolean) => void;
  onInspectMember: (peerId: string) => void;
  onKick: (peerId: string) => void;
  onLeave: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const isHost = room.hostPeerId === myPeerId;
  /** On a narrow screen the time mode is one button that cycles instead of three chips that would wrap. */
  const compact = useWindowDimensions().width < ROOM_PANEL_WIDTH + 40;
  const time = room.time;
  const editAccess = speakerEditAccess(room);
  const sortedMembers = [...members].sort((a, b) => a.joinedAt - b.joinedAt || a.peerId.localeCompare(b.peerId));
  const [nameDraft, setNameDraft] = useState(room.name);
  useEffect(() => {
    setNameDraft(room.name);
  }, [room.name]);

  const saveRoomName = () => {
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === room.name) return;
    onUpdateSettings({ name: trimmed });
  };

  const setTimeMode = (mode: RoomTime["mode"]) => {
    if (mode === time.mode) return;
    if (mode === "host") {
      onUpdateSettings({ time: { mode } });
      return;
    }
    const current = roomMinutesOfDay(Date.now(), time, room.hostTimeZone);
    const minutes = Math.min(LAST_TIME_STEP, Math.round(current / TIME_STEP) * TIME_STEP);
    onUpdateSettings({ time: { mode, minutes } });
  };

  const copyCode = async () => {
    try {
      await Clipboard.setStringAsync(room.code);
      showMessage(t("room.copiedCode"));
    } catch {
      showMessage(t("custom.copyFailed"));
    }
  };

  return (
    <Card title={roomTitle(room, t) || t("room.title")} style={{ maxHeight: "100%" }}>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
        <View style={{ backgroundColor: colors.white, borderRadius: 14, borderWidth: 1.5, borderColor: colors.panelEdge, padding: 10, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <T size={13.5} weight="800">{t("room.code", { code: room.code })}</T>
            <Btn small variant="mint" title={t("room.copyCode")} onPress={() => void copyCode()} testID="room-copy-code" />
          </View>
          <T size={12.5} tone="muted">
            {room.hostPeerId
              ? t("room.hostCountry", { country: `${countryFlag(room.hostCountry.code)} ${room.hostCountry.name} (${room.hostCountry.code})` })
              : t("room.noHost")}
          </T>
          {room.saved && (
            <View testID="room-saved-note">
              <T size={12} tone="muted" weight="700">{t("room.savedNote")}</T>
            </View>
          )}
        </View>

        {isHost && (
          <View style={{ backgroundColor: colors.white, borderRadius: 14, borderWidth: 1.5, borderColor: colors.panelEdge, padding: 10, gap: 8 }}>
            {!room.permanent && (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      label={t("lobby.roomName")}
                      placeholder={t("lobby.roomName")}
                      value={nameDraft}
                      maxLength={32}
                      onChangeText={setNameDraft}
                      onSubmit={saveRoomName}
                      testID="room-name-input"
                    />
                  </View>
                  <Btn
                    small
                    variant="mint"
                    title={t("common.save")}
                    disabled={!nameDraft.trim() || nameDraft.trim() === room.name}
                    onPress={saveRoomName}
                    testID="room-name-save"
                  />
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <T size={13} weight="700">{t("lobby.maxPlayers", { n: room.maxPlayers })}</T>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <Btn small title="-" disabled={room.maxPlayers <= 2} onPress={() => onUpdateSettings({ maxPlayers: room.maxPlayers - 1 })} testID="room-max-dec" />
                    <Btn small title="+" disabled={room.maxPlayers >= 16} onPress={() => onUpdateSettings({ maxPlayers: room.maxPlayers + 1 })} testID="room-max-inc" />
                  </View>
                </View>
                <Check
                  label={t("lobby.allowInteraction")}
                  value={room.allowInteraction}
                  onChange={(allowInteraction) => onUpdateSettings({ allowInteraction })}
                  testID="room-toggle-interaction"
                />
              </>
            )}
            <View style={{ gap: 6 }}>
              <T size={13} weight="700">{t("room.timeOfDay")}</T>
              {compact ? (
                // 좁은 화면에서는 버튼 하나를 누를 때마다 방장의 시간 → 흐름 → 고정 → 방장의 시간으로 바뀐다.
                <Btn
                  small
                  title={t(`room.time.${time.mode}`)}
                  onPress={() => setTimeMode(TIME_MODES[(TIME_MODES.indexOf(time.mode) + 1) % TIME_MODES.length])}
                  testID="room-time-mode-cycle"
                />
              ) : (
                <Chips
                  label={t("room.timeOfDay")}
                  options={TIME_MODES.map((value) => ({ value, label: t(`room.time.${value}`) }))}
                  value={time.mode}
                  onChange={setTimeMode}
                  testID="room-time-mode"
                />
              )}
              {time.mode !== "host" && (
                <Slider
                  label={t(time.mode === "running" ? "room.timeStart" : "room.timeValue")}
                  min={0}
                  max={LAST_TIME_STEP}
                  value={time.minutes}
                  accessibilityStep={TIME_STEP}
                  format={formatClock}
                  onChange={(value) => {
                    // 끄는 동안 바로 반영한다. 같은 칸이면 보내지 않고, 보내기 빈도는 Game이 조절한다.
                    const minutes = Math.min(LAST_TIME_STEP, Math.round(value / TIME_STEP) * TIME_STEP);
                    if (minutes !== time.minutes) onUpdateSettings({ time: { mode: time.mode, minutes } });
                  }}
                  testID="room-time-minutes"
                />
              )}
            </View>
            <SpeakerEditSetting value={editAccess} onChange={(speakerEditAccess) => onUpdateSettings({ speakerEditAccess })} />
          </View>
        )}

        <View style={{ gap: 6 }}>
          <T size={12.5} tone="muted" weight="700">{t("room.members", { n: sortedMembers.length })}</T>
          {sortedMembers.map((member) => {
            const memberIsHost = member.peerId === room.hostPeerId;
            const isSelf = member.peerId === myPeerId;
            const approved = room.speakerEditorPeerIds?.includes(member.peerId) ?? false;
            const tags = [
              memberIsHost ? t("room.hostBadge") : null,
              member.isGuest ? t("room.guestBadge") : null,
              member.muted ? t("room.mutedBadge") : null,
            ].filter(Boolean);
            return (
              <View
                key={member.peerId}
                testID={"room-member-" + member.peerId}
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 8,
                  padding: 8,
                  borderRadius: 12,
                  backgroundColor: colors.white,
                  borderWidth: 1.5,
                  borderColor: memberIsHost ? colors.mintDeep : colors.panelEdge,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={13.5} weight="700" lines={1}>
                    {member.name + (tags.length ? ` (${tags.join(" · ")})` : "")}
                  </T>
                  <T size={11.5} tone="muted" lines={1}>
                    {`${countryFlag(member.country.code)} ${member.country.code} · ${member.place}`}
                  </T>
                </View>
                {!isSelf && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                    <Btn small title={t("room.playerInfo")} onPress={() => onInspectMember(member.peerId)} />
                    {isHost && editAccess === "host-and-approved" && (
                      <Btn small variant="mint" title={t(approved ? "room.revokeSpeakerEdit" : "room.grantSpeakerEdit")} onPress={() => onSetSpeakerEditor(member.peerId, !approved)} />
                    )}
                    {isHost && !room.permanent && !member.isGuest && (
                      <Btn small variant="mint" title={t("room.transferHost")} onPress={() => onTransferHost(member.peerId)} testID={"room-transfer-" + member.peerId} />
                    )}
                    {isHost && !room.permanent && (
                      <Btn small variant="danger" title={t("room.kick")} onPress={() => onKick(member.peerId)} testID={"room-kick-" + member.peerId} />
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Btn variant="danger" title={t("room.leave")} onPress={onLeave} testID="room-leave" />
        </View>
        <View style={{ flex: 1 }}>
          <Btn title={t("common.close")} onPress={onClose} testID="room-close" />
        </View>
      </View>
    </Card>
  );
}
