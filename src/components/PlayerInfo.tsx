import type { RoomMember } from "../api/types";
import { useT } from "../i18n";
import { Btn, Card, T } from "../ui";
import { countryFlag } from "./RoomLobby";

/** Details and personal block controls for a selected online character. */
export function PlayerInfo({ member, isHost, signedIn, blocked, blockedByMe, onBlock, onClose }: {
  member: RoomMember;
  isHost: boolean;
  signedIn: boolean;
  blocked: boolean;
  blockedByMe: boolean;
  onBlock: (blocked: boolean) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Card title={t("room.playerInfo")}>
      <T size={17} weight="800">{member.name}</T>
      <T>{[isHost ? t("room.hostBadge") : null, t(member.isGuest ? "room.guestBadge" : "room.signedInBadge")].filter(Boolean).join(" · ")}</T>
      <T tone="muted">{countryFlag(member.country.code)} {member.place || member.country.name}</T>
      {blocked && <T tone="muted">{t("room.blockedNotice")}</T>}
      {signedIn && <Btn variant={blockedByMe ? "mint" : "danger"} title={t(blockedByMe ? "room.unblock" : "room.block")} onPress={() => onBlock(!blockedByMe)} testID="player-block-toggle" />}
      <Btn title={t("common.close")} onPress={onClose} />
    </Card>
  );
}
