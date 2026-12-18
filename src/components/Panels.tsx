/** Cards shown over the garden: location consent, login, presets and the menu with its settings. */
import { FeedbackDialog } from "./FeedbackDialog";
import { WebDocDialog } from "./WebDocDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";
import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import type { HushClient } from "../api/client";
import { ApiError, type User } from "../api/types";
import { canDrawBubbleOverlay, hideFloatingBubble, isFloatingBubbleShowing, isFloatingBubbleSupported, requestBubbleOverlayPermission, showFloatingBubble } from "../audio/floatingBubble";
import { SITE_ORIGIN } from "../config";
import type { CueMode } from "../domain/chat";
import { BUILT_IN_PRESETS, MAX_PRESETS, type MyGarden } from "../domain/garden";
import { CHARACTER_COLORS, CHAT_RIPPLE_COLORS } from "../domain/characters";
import { NAME_MAX_LENGTH, checkName } from "../domain/names";
import { LANGUAGES, LANGUAGE_NAMES, type TextKey } from "../domain/text";
import { TACKLE_START_MAX, TACKLE_START_MIN, TACKLE_START_STEP } from "../domain/world";
import { useT } from "../i18n";
import { browserNotificationPermission, isOsNotificationSupported, requestBrowserChatNotificationPermission, sendNearbyChatNotification } from "../notifications";
import { normalizeTackleStart, type Settings } from "../settings";
import { showMessage } from "../toasts";
import { Btn, Card, Check, Chips, DragLockContext, Input, Slider, T, TEST_ONLY_MARK, colors, ensureWebScrollbarStyle } from "../ui";
import type { PatchPhase } from "../audio/patch";
import { CharacterPicker } from "./CharacterPicker";
import { GoogleButton } from "./GoogleButton";

ensureWebScrollbarStyle("hg-menu-scrollbar", '[data-testid="menu-scroll"]');

/**
 * Asks whether to download the nature sounds, with their size. "Later" with "don't ask again" ticked stops the
 * question; the settings still offer the download.
 */
export function NatureDownloadCard({ megabytes, onDownload, onLater }: { megabytes: number; onDownload: () => void; onLater: (dontAsk: boolean) => void }) {
  const t = useT();
  const [dontAsk, setDontAsk] = useState(false);
  return (
    <Card title={t("natureAsk.title")}>
      <View testID="nature-download-card" style={{ gap: 10 }}>
        <T size={14}>{t("natureAsk.body", { n: megabytes })}</T>
        <Check label={t("natureAsk.dontAsk")} value={dontAsk} onChange={setDontAsk} testID="nature-dont-ask" />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Btn title={t("natureAsk.later")} onPress={() => onLater(dontAsk)} testID="nature-later" />
          </View>
          <View style={{ flex: 1 }}>
            <Btn variant="primary" title={t("natureAsk.download")} onPress={onDownload} testID="nature-download" />
          </View>
        </View>
      </View>
    </Card>
  );
}

/** Explains what location is used for before the public garden opens. Nothing is requested until the user agrees. */
export function ConsentCard({ busy, error, onAgree, onCancel }: { busy: boolean; error: string; onAgree: () => void; onCancel: () => void }) {
  const t = useT();
  return (
    <Card title={t("consent.title")}>
      <T size={14}>{t("consent.intro")}</T>
      <View style={{ gap: 4 }}>
        <T size={13} tone="muted">{t("consent.device")}</T>
        <T size={13} tone="muted">{t("consent.rounded")}</T>
        <T size={13} tone="muted">{t("consent.shown")}</T>
        <T size={13} tone="muted">{t("consent.chat")}</T>
      </View>
      {!!error && <T size={13} tone="danger">{error}</T>}
      <Btn variant="primary" title={t(busy ? "consent.busy" : "consent.agree")} disabled={busy} onPress={onAgree} testID="consent-agree" />
      <Btn title={t("common.back")} disabled={busy} onPress={onCancel} testID="consent-cancel" />
    </Card>
  );
}

const LOGIN_ERRORS: Record<string, TextKey> = {
  INVALID_CREDENTIALS: "login.invalid",
  EMAIL_NOT_VERIFIED: "login.unverified",
  RATE_LIMITED: "login.rateLimited",
};

/** jace-s account login. Chat needs it; walking and listening do not. */
export function LoginCard({ client, onLoggedIn, onClose }: { client: HushClient; onLoggedIn: (user: User) => Promise<void>; onClose: () => void }) {
  const t = useT();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | "">("");
  const submit = async () => {
    if (busy || !username.trim() || !password) return;
    setBusy(true);
    setError("");
    try {
      await onLoggedIn(await client.login(username, password, remember));
    } catch (cause) {
      setError((cause instanceof ApiError && LOGIN_ERRORS[cause.code]) || "login.failed");
    } finally {
      setBusy(false);
      setPassword("");
    }
  };
  return (
    <Card title={t("login.title")}>
      <T size={13} tone="muted">{t("login.intro")}</T>
      <GoogleButton client={client} remember={remember} disabled={busy} onBusyChange={setBusy} onLoggedIn={onLoggedIn} />
      <Input label={t("login.username")} placeholder={t("login.username")} value={username} onChangeText={setUsername} testID="login-username" />
      <Input label={t("login.password")} placeholder={t("login.password")} value={password} onChangeText={setPassword} secure onSubmit={() => void submit()} testID="login-password" />
      {Platform.OS === "web" && (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: remember }} accessibilityLabel={t("login.remember")} onPress={() => setRemember(!remember)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ width: 18, height: 18, borderRadius: 6, borderWidth: 2, borderColor: remember ? colors.mintDeep : colors.panelEdge, backgroundColor: remember ? colors.mint : colors.white }} />
          <T size={13} tone="muted">{t("login.remember")}</T>
        </Pressable>
      )}
      {!!error && <T size={13} tone="danger">{t(error)}</T>}
      <Btn variant="primary" title={t(busy ? "login.busy" : "login.submit")} disabled={busy || !username.trim() || !password} onPress={() => void submit()} testID="login-submit" />
      <Btn title={t("common.close")} onPress={onClose} />
    </Card>
  );
}

/** Private garden presets: apply a built-in or saved layout, save the current one, delete, or reset everything. */
export function PresetCard({ garden, onApply, onSave, onDelete, onReset, onClose }: { garden: MyGarden; onApply: (id: string) => void; onSave: (name: string) => void; onDelete: (id: string) => void; onReset: () => void; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <Card title={t("preset.title")}>
      <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 8 }}>
        <T size={12.5} tone="muted" weight="700">{t("preset.builtIn")}</T>
        {BUILT_IN_PRESETS.map((preset) => (
          <Btn key={preset.id} small title={t("preset.load", { name: preset.name })} onPress={() => onApply(preset.id)} testID={"preset-" + preset.id} />
        ))}
        <T size={12.5} tone="muted" weight="700">{t("preset.mine")}</T>
        {garden.presets.length === 0 && <T size={13} tone="muted">{t("preset.none")}</T>}
        {garden.presets.map((preset) => (
          <View key={preset.id} style={{ flexDirection: "row", gap: 6 }}>
            <Btn small title={t("preset.load", { name: preset.name })} onPress={() => onApply(preset.id)} style={{ flex: 1 }} />
            <Btn small variant="danger" title={t("common.delete")} onPress={() => onDelete(preset.id)} />
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Input label={t("preset.newName")} placeholder={t("preset.newName")} value={name} maxLength={24} onChangeText={setName} testID="preset-name" />
        </View>
        <Btn
          variant="mint"
          title={t("common.save")}
          disabled={!name.trim() || garden.presets.length >= MAX_PRESETS}
          onPress={() => {
            onSave(name);
            setName("");
          }}
          testID="preset-save"
        />
      </View>
      <T size={12} tone="muted">{t("preset.help")}</T>
      {confirmReset ? (
        <View style={{ gap: 6 }}>
          <T size={13} tone="danger">{t("preset.resetWarning")}</T>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Btn small variant="danger" title={t("preset.reset")} onPress={() => { setConfirmReset(false); onReset(); }} testID="preset-reset-confirm" />
            <Btn small title={t("common.cancel")} onPress={() => setConfirmReset(false)} />
          </View>
        </View>
      ) : (
        <Btn small variant="danger" title={t("preset.resetAll")} onPress={() => setConfirmReset(true)} testID="preset-reset" />
      )}
      <Btn title={t("common.close")} onPress={onClose} />
    </Card>
  );
}

const CUES: readonly CueMode[] = ["tone", "dip", "off"];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={12.5} tone="muted" weight="700">{title}</T>
      {children}
    </View>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.white, borderRadius: 16, borderWidth: 1.5, borderColor: colors.panelEdge, padding: 12, gap: 12 }}>
      {children}
    </View>
  );
}

/** メニュー最大幅 */
export const MENU_CARD_WIDTH = 760;
/** メニュー左ナビ幅 */
const MENU_NAV_WIDTH = 140;
/** Modal の左右余白と Card の内側余白・枠を合わせた幅 */
const MENU_CARD_CHROME = 16 * 2 + 18 * 2 + 2 * 2;
/** 左ナビ表示の最小内側幅 */
const MENU_SIDE_NAV_MIN = 560;
/** 設定2列の最小内容幅 */
const MENU_TWO_COLUMN_MIN = 460;

type MenuTab = "settings" | "garden" | "info";
const MENU_TABS: readonly { value: MenuTab; label: TextKey }[] = [
  { value: "settings", label: "settings.title" },
  { value: "garden", label: "settings.garden" },
  { value: "info", label: "menu.info" },
];

/** The menu's section switcher: a column on the left of a wide menu, a wrapping row above a narrow one. */
function MenuTabs({ value, vertical, onChange }: { value: MenuTab; vertical: boolean; onChange: (tab: MenuTab) => void }) {
  const t = useT();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t("menu.tabs")} style={vertical ? { width: MENU_NAV_WIDTH, gap: 6 } : { flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {MENU_TABS.map((tab) => {
        const selected = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            accessibilityRole="tab"
            accessibilityLabel={t(tab.label)}
            accessibilityState={{ selected }}
            aria-selected={selected}
            testID={"menu-tab-" + tab.value}
            onPress={() => onChange(tab.value)}
            style={{ paddingHorizontal: 14, minHeight: vertical ? 40 : 34, justifyContent: "center", borderRadius: vertical ? 14 : 999, borderWidth: 2, borderColor: selected ? colors.mintDeep : colors.panelEdge, backgroundColor: selected ? colors.mint : colors.white }}
          >
            <T size={13.5} weight="700">{t(tab.label)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The menu opened from the top bar. Everything that is not handling a speaker lives here in three sections: Settings
 * (sound, controls, nature sounds, language, character name, character and chat color), Garden (account, presets and
 * leaving) and About (platform links, feedback and, in the test garden, developer options). A wide menu shows the
 * sections as a left column and lays Settings out in two columns. `shownName` is the name currently above the
 * character. `onName` receives a checked name, or "" to go back to the account name; `nameError` is the server's
 * refusal, if any. `open` is false while the card is kept prepared but not shown; each opening starts on Settings.
 */
export function MenuCard({ client, open = true, playing = false, settings, user, online, shownName, nameError, nature, onDownloadNature, developer, custom, onChange, onName, onPresets, onLogin, onLogout, onExit, onClose }: { client: HushClient; playing?: boolean; settings: Settings; user: { name: string } | null; online: boolean; shownName: string; nameError: string; nature: PatchPhase | null; onDownloadNature: () => void; developer?: React.ReactNode; custom?: React.ReactNode; onChange: (settings: Settings) => void; onName: (name: string) => void; onPresets: () => void; onLogin: () => void; onLogout: () => void; onExit: () => void; onClose: () => void; open?: boolean }) {
  const t = useT();
  const viewport = useWindowDimensions();
  const [tab, setTab] = useState<MenuTab>("settings");
  const inner = Math.min(MENU_CARD_WIDTH, viewport.width) - MENU_CARD_CHROME;
  const sideNav = inner >= MENU_SIDE_NAV_MIN;
  const twoColumns = (sideNav ? inner - MENU_NAV_WIDTH - 16 : inner) >= MENU_TWO_COLUMN_MIN;
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [webDoc, setWebDoc] = useState<{ title: string; url: string } | null>(null);
  const [name, setName] = useState(settings.name);
  const bubbleSupported = isFloatingBubbleSupported();
  const [bubbleAllowed, setBubbleAllowed] = useState(false);
  const [bubbleShown, setBubbleShown] = useState(false);
  const refreshBubble = () => {
    if (!bubbleSupported) return;
    void canDrawBubbleOverlay().then(setBubbleAllowed);
    void isFloatingBubbleShowing().then(setBubbleShown);
  };
  useEffect(() => {
    if (!bubbleSupported || !open) return;
    refreshBubble();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshBubble();
    });
    return () => sub.remove();
  }, [bubbleSupported, open]);
  // The card is prepared before it is opened, so each opening starts from the saved name with no error shown.
  useEffect(() => {
    if (!open) return;
    setName(settings.name);
    setProblem("");
    setTab("settings");
  }, [open]);
  const [problem, setProblem] = useState<TextKey | "">("");
  const [dragging, setDragging] = useState(false);
  const [browserPermission, setBrowserPermission] = useState(browserNotificationPermission);
  const [testingNotification, setTestingNotification] = useState(false);
  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const refresh = () => setBrowserPermission(browserNotificationPermission());
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [open]);
  const osNotifySupported = isOsNotificationSupported();
  const isGuestOnline = online && !user;
  const allowBrowserNotifications = async () => {
    setBrowserPermission(await requestBrowserChatNotificationPermission());
  };
  const toggleOsNotify = (next: boolean) => {
    onChange({ ...settings, chatNotifications: next });
    if (next && browserPermission === "default") void allowBrowserNotifications();
  };
  const testNotification = async () => {
    setTestingNotification(true);
    const accepted = await sendNearbyChatNotification("", t("settings.osNotifyTestBody"));
    setTestingNotification(false);
    showMessage(t(accepted ? "settings.osNotifyRequested" : "settings.osNotifyFailed"));
  };
  const saveName = () => {
    if (isGuestOnline) return;
    if (!name.trim()) {
      setProblem("");
      return onName("");
    }
    const check = checkName(name);
    if (!check.ok) return setProblem(("name." + check.problem) as TextKey);
    setProblem("");
    setName(check.name);
    onName(check.name);
  };
  return (
    <>
    {feedbackOpen && open && <FeedbackDialog client={client} language={settings.language} signedIn={!!client.currentUser} onClose={() => setFeedbackOpen(false)} />}
    {shortcutsOpen && open && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
    {webDoc && open && <WebDocDialog title={webDoc.title} url={webDoc.url} language={settings.language} onClose={() => setWebDoc(null)} />}
    <Card title={t("menu.title")} style={{ maxHeight: "100%", height: sideNav ? Math.min(640, Math.round(viewport.height * 0.92) - 32) : undefined }}>
      <DragLockContext.Provider value={setDragging}>
        <View testID="menu-body" style={{ flexShrink: 1, flexGrow: sideNav ? 1 : 0, flexDirection: sideNav ? "row" : "column", gap: sideNav ? 16 : 12 }}>
          <MenuTabs value={tab} vertical={sideNav} onChange={setTab} />
          <ScrollView testID="menu-scroll" scrollEnabled={!dragging} style={{ flex: sideNav ? 1 : undefined, flexShrink: 1 }} contentContainerStyle={{ gap: 12, paddingRight: Platform.OS === "web" ? 6 : 0 }} keyboardShouldPersistTaps="handled">
            <View testID="menu-settings" style={{ display: tab === "settings" ? "flex" : "none", flexDirection: twoColumns ? "row" : "column", alignItems: "flex-start", gap: 12 }}>
              <View style={{ gap: 12, flex: twoColumns ? 1 : undefined, alignSelf: "stretch", minWidth: 0 }}>
                <Section>
                  <Group title={t("settings.sound")}>
                    <Slider label={t("settings.volume")} value={settings.volume} min={0} max={1} format={(v) => Math.round(v * 100) + "%"} onChange={(volume) => onChange({ ...settings, volume })} testID="settings-volume" />
                  </Group>
                  <Group title={t("settings.cue")}>
                    <Chips label={t("settings.cue")} value={settings.cue} options={CUES.map((cue) => ({ value: cue, label: t(("cue." + cue) as TextKey) }))} onChange={(cue) => onChange({ ...settings, cue })} />
                    <T size={12} tone="muted">{t("settings.cueHelp")}</T>
                    {osNotifySupported && (
                      <View style={{ gap: 4, paddingTop: 4 }}>
                        <Check label={t("settings.osNotify")} value={settings.chatNotifications} onChange={toggleOsNotify} testID="settings-os-notify" />
                        <T size={12} tone="muted">{browserPermission !== undefined && developer ? t("settings.browserNotifyTestHelp") + TEST_ONLY_MARK : t(browserPermission === undefined ? "settings.osNotifyHelp" : "settings.browserNotifyHelp")}</T>
                        {settings.chatNotifications && browserPermission === "default" && (
                          <Btn small title={t("settings.browserNotifyAllow")} onPress={() => void allowBrowserNotifications()} testID="browser-notify-allow" />
                        )}
                        {settings.chatNotifications && browserPermission === "denied" && (
                          <T size={12} tone="muted">{t("settings.browserNotifyBlocked")}</T>
                        )}
                        {settings.chatNotifications && (browserPermission === "granted" || browserPermission === undefined) && (
                          <Btn small title={t("settings.osNotifyTest")} disabled={testingNotification} onPress={() => void testNotification()} testID="os-notify-test" />
                        )}
                      </View>
                    )}
                  </Group>
                  <Group title={t("settings.controls")}>
                    <Slider
                      label={t("settings.tackleStart")}
                      value={settings.tackleStart}
                      min={TACKLE_START_MIN}
                      max={TACKLE_START_MAX}
                      accessibilityStep={TACKLE_START_STEP}
                      format={(v) => Math.round(v * 100) + "%"}
                      onChange={(value) => onChange({ ...settings, tackleStart: normalizeTackleStart(value) })}
                      testID="settings-tackle-start"
                    />
                    <T size={12} tone="muted">{t("settings.tackleStartHelp")}</T>
                    {Platform.OS === "web" && (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", paddingTop: 4 }}>
                        <Btn small title={t("settings.shortcuts")} onPress={() => setShortcutsOpen(true)} testID="settings-shortcuts" />
                      </View>
                    )}
                  </Group>
                  <Group title={t("settings.nature")}>
                    {nature === "ready" ? (
                      <T size={13} tone="muted">{t("settings.natureReady")}</T>
                    ) : nature === "downloading" || nature === "checking" ? (
                      <T size={13} tone="muted">{t("settings.natureDownloading")}</T>
                    ) : (
                      <Btn small variant="mint" title={t("settings.natureGet")} onPress={onDownloadNature} testID="settings-nature-download" />
                    )}
                  </Group>
                </Section>
                <Section>
                  <Group title={t("settings.language")}>
                    <Chips label={t("settings.language")} value={settings.language} options={LANGUAGES.map((language) => ({ value: language, label: LANGUAGE_NAMES[language] }))} onChange={(language) => onChange({ ...settings, language })} />
                  </Group>
                  {bubbleSupported && (
                    <Group title={t("floating.title")}>
                      {!bubbleAllowed ? (
                        <Btn small variant="mint" title={t("floating.grant")} onPress={requestBubbleOverlayPermission} testID="floating-grant" />
                      ) : bubbleShown ? (
                        <Btn small title={t("floating.hide")} onPress={() => { hideFloatingBubble(); setBubbleShown(false); }} testID="floating-hide" />
                      ) : (
                        <Btn small variant="mint" title={t("floating.show")} onPress={() => void showFloatingBubble(playing).then((ok) => ok && setBubbleShown(true))} testID="floating-show" />
                      )}
                      <T size={12} tone="muted">{t("floating.help")}</T>
                    </Group>
                  )}
                </Section>
              </View>
              <View style={{ gap: 12, flex: twoColumns ? 1 : undefined, alignSelf: "stretch", minWidth: 0 }}>
                <Section>
                  <Group title={t("settings.nameNow", { name: shownName })}>
                    {isGuestOnline ? (
                      <View testID="guest-name-locked">
                        <T size={12.5} tone="muted">{t("settings.guestNameLocked")}</T>
                      </View>
                    ) : (
                      <>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <View style={{ flex: 1 }}>
                            <Input label={t("settings.name")} placeholder={t("settings.namePlaceholder")} value={name} maxLength={NAME_MAX_LENGTH} onChangeText={setName} onSubmit={saveName} testID="settings-name" />
                          </View>
                          <Btn small variant="mint" title={t("settings.nameSave")} onPress={saveName} testID="settings-name-save" />
                        </View>
                        {!!(problem || nameError) && <T size={12.5} tone="danger">{problem ? t(problem, { n: NAME_MAX_LENGTH }) : nameError}</T>}
                      </>
                    )}
                  </Group>
                  <Group title={t("settings.character")}>
                    <CharacterPicker value={settings.character} onChange={(character) => onChange({ ...settings, character, customCharacter: "" })} />
                  </Group>
                  {!!custom && <Group title={t("custom.title")}>{custom}</Group>}
                  <Group title={t("settings.chatColor")}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityLabel={t("settings.chatColorAuto")}
                        accessibilityState={{ selected: !settings.chatColor }}
                        testID="chat-color-auto"
                        onPress={() => onChange({ ...settings, chatColor: "" })}
                        style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 32, borderRadius: 999, borderWidth: 2, borderColor: !settings.chatColor ? colors.mintDeep : colors.panelEdge, backgroundColor: !settings.chatColor ? colors.mint : colors.white }}
                      >
                        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: CHARACTER_COLORS[settings.character], borderWidth: 1.5, borderColor: colors.ink }} />
                        <T size={12.5} weight="700">{t("settings.chatColorAuto")}</T>
                      </Pressable>
                      {CHAT_RIPPLE_COLORS.map((hex) => {
                        const selected = settings.chatColor === hex;
                        return (
                          <Pressable
                            key={hex}
                            accessibilityRole="radio"
                            accessibilityLabel={hex}
                            accessibilityState={{ selected }}
                            testID={"chat-color-" + hex.slice(1)}
                            onPress={() => onChange({ ...settings, chatColor: hex })}
                            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: hex, borderWidth: selected ? 3 : 2, borderColor: selected ? colors.mintDeep : colors.ink }}
                          />
                        );
                      })}
                    </View>
                  </Group>
                </Section>
              </View>
            </View>
            <View testID="menu-garden" style={{ display: tab === "garden" ? "flex" : "none", gap: 12 }}>
              <Section>
                {online && (
                  <Group title={t("settings.account")}>
                    {user ? (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <T size={14} style={{ flex: 1 }} lines={1}>{user.name}</T>
                        <Btn small title={t("settings.logout")} onPress={onLogout} testID="logout" />
                      </View>
                    ) : (
                      <Btn small variant="mint" title={t("login.submit")} onPress={onLogin} testID="open-login" />
                    )}
                  </Group>
                )}
                <Group title={t("settings.garden")}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {!online && <Btn small title={t("settings.presets")} onPress={onPresets} testID="open-presets" />}
                    <Btn small variant="danger" title={t("settings.exit")} onPress={onExit} testID="exit" />
                  </View>
                </Group>
              </Section>
            </View>
            <View testID="menu-info" style={{ display: tab === "info" ? "flex" : "none", gap: 12 }}>
              <Section>
                <Group title={t("settings.platform")}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Btn small title={t("settings.mainPage")} onPress={() => { const url = `${SITE_ORIGIN}/about`; if (Platform.OS === "web" && typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer"); else void Linking.openURL(url); }} testID="about-developer" />
                    <Btn small title={t("settings.guide")} onPress={() => setWebDoc({ title: t("settings.guide"), url: `${SITE_ORIGIN}/hush-garden/guide` })} testID="hush-guide" />
                    <Btn small title={t("settings.privacy")} onPress={() => setWebDoc({ title: t("settings.privacy"), url: `${SITE_ORIGIN}/hush-garden/privacy` })} testID="hush-privacy" />
                    <Btn small title={t("settings.feedback")} onPress={() => setFeedbackOpen(true)} testID="feedback" />
                  </View>
                </Group>
              </Section>
              {developer}
            </View>
          </ScrollView>
        </View>
      </DragLockContext.Provider>
      <Btn title={t("common.close")} onPress={onClose} testID="menu-close" />
    </Card></>
  );
}
