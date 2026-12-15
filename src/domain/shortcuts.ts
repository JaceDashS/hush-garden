import type { TextKey } from "./text";

export type ShortcutGroupId = "move" | "objects" | "menus";

export interface ShortcutItem {
  id: string;
  group: ShortcutGroupId;
  /** 화면에 표시할 키 캡 문자열이다. */
  keys: string;
  label: TextKey;
}

export interface ShortcutGroup {
  id: ShortcutGroupId;
  title: TextKey;
  items: readonly ShortcutItem[];
}

/** 웹과 데스크톱 설정의 단축키 안내 대화상자에서 공유하는 단축키 목록이다. */
export const KEYBOARD_SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: "move",
    title: "shortcuts.group.move",
    items: [
      { id: "walk", group: "move", keys: "WASD / ↑↓←→", label: "shortcuts.walk" },
      { id: "run", group: "move", keys: "Shift", label: "shortcuts.run" },
      { id: "tackle", group: "move", keys: "Shift + Z", label: "shortcuts.tackle" },
      { id: "zoom", group: "move", keys: "- / =", label: "shortcuts.zoom" },
    ],
  },
  {
    id: "objects",
    title: "shortcuts.group.objects",
    items: [
      { id: "lift", group: "objects", keys: "E", label: "shortcuts.lift" },
      { id: "interact", group: "objects", keys: "F", label: "shortcuts.interact" },
    ],
  },
  {
    id: "menus",
    title: "shortcuts.group.menus",
    items: [
      { id: "emotes", group: "menus", keys: "Q", label: "shortcuts.emotes" },
      { id: "build", group: "menus", keys: "B", label: "shortcuts.build" },
      { id: "chat", group: "menus", keys: "Enter", label: "shortcuts.chat" },
      { id: "close", group: "menus", keys: "Esc", label: "shortcuts.close" },
      { id: "mute", group: "menus", keys: "M", label: "shortcuts.mute" },
    ],
  },
];
