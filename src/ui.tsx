/** Shared pastel UI parts. */
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, TextInput, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";

export const colors = {
  sky: "#dff3ea",
  panel: "#fffaf2",
  panelEdge: "#ecdcc4",
  ink: "#4a4038",
  muted: "#8d7f72",
  accent: "#ff9eb5",
  accentDeep: "#e9728f",
  mint: "#8fd6b4",
  mintDeep: "#5fb893",
  butter: "#ffe08a",
  danger: "#e2645c",
  track: "#eadfce",
  white: "#ffffff",
} as const;

/**
 * Controls that are dragged (sliders, knobs, the equalizer graph) call this with true while a finger is on them and
 * false when it lifts. A scrolling parent provides it to stop scrolling meanwhile, so a drag on a phone moves the
 * control instead of the page.
 */
export const DragLockContext = createContext<(locked: boolean) => void>(() => undefined);
export const useDragLock = () => useContext(DragLockContext);

/** On the web a dragged control must tell the browser not to scroll or select text with the same touch. */
export const NO_TOUCH_SCROLL = (Platform.OS === "web" ? { touchAction: "none", userSelect: "none", cursor: "grab" } : null) as ViewStyle | null;

/** Pixels of drag that turn a knob from one end to the other. */
const KNOB_TRAVEL = 170;

export function T({ children, size = 14, weight = "500", tone = "ink", style, lines }: { children: React.ReactNode; size?: number; weight?: TextStyle["fontWeight"]; tone?: "ink" | "muted" | "danger" | "white"; style?: StyleProp<TextStyle>; lines?: number }) {
  return <Text selectable={false} numberOfLines={lines} style={[{ fontSize: size, fontWeight: weight, color: colors[tone], lineHeight: Math.round(size * 1.4) }, style]}>{children}</Text>;
}

export function Btn({ title, onPress, variant = "plain", disabled, small, testID, style, buttonRef, expanded, onLayout, renderIcon }: {
  title: string;
  onPress: () => void;
  variant?: "primary" | "plain" | "mint" | "danger";
  disabled?: boolean;
  small?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  buttonRef?: React.Ref<React.ComponentRef<typeof Pressable>>;
  expanded?: boolean;
  onLayout?: PressableProps["onLayout"];
  renderIcon?: (active: boolean, color: string) => React.ReactNode;
}) {
  const fill = { primary: colors.accent, plain: colors.white, mint: colors.mint, danger: colors.white }[variant];
  const edge = { primary: colors.accentDeep, plain: colors.panelEdge, mint: colors.mintDeep, danger: colors.danger }[variant];
  const tone = variant === "danger" ? "danger" : "ink";
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!disabled }}
      aria-expanded={expanded}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      onLayout={onLayout}
      style={({ pressed }) => [{ minHeight: small ? 34 : 44, paddingHorizontal: small ? 12 : 18, borderRadius: 999, backgroundColor: fill, borderWidth: 2, borderColor: edge, borderBottomWidth: pressed ? 2 : 4, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : 1 }, style]}
    >
      {renderIcon
        ? ({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => renderIcon(!disabled && (pressed || hovered === true), colors[tone])
        : <T size={small ? 13 : 15} weight="700" tone={tone}>{title}</T>}
    </Pressable>
  );
}

export function Card({ title, children, style }: { title?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 18, gap: 12 }, style]}>
      {!!title && <T size={19} weight="800">{title}</T>}
      {children}
    </View>
  );
}

/** Ignores a second submit this soon after the first, such as the extra Enter some browsers send after an IME commit. */
const SUBMIT_DEDUPE_MS = 150;
/** Waits this long after an IME commit so the committed text has reached the parent's state before submitting. */
const COMPOSITION_SUBMIT_DELAY_MS = 30;

type InputHandle = React.ComponentRef<typeof TextInput>;

export function Input({ label, value, onChangeText, secure, onSubmit, onFocus, onBlur, testID, maxLength, placeholder, inputRef, autoFocus, submitBehavior }: { label: string; value: string; onChangeText: (text: string) => void; secure?: boolean; onSubmit?: () => void; onFocus?: () => void; onBlur?: () => void; testID?: string; maxLength?: number; placeholder?: string; inputRef?: React.Ref<InputHandle>; autoFocus?: boolean; submitBehavior?: "submit" }) {
  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  const lastSubmitAt = useRef(0);
  const enterWhileComposing = useRef(false);
  const node = useRef<InputHandle | null>(null);
  const submit = () => {
    const now = Date.now();
    if (now - lastSubmitAt.current < SUBMIT_DEDUPE_MS) return;
    lastSubmitAt.current = now;
    submitRef.current?.();
  };
  // On the web, react-native-web skips Enter while an IME (Korean, Japanese, Chinese) is still composing, so Enter
  // right after the last syllable did nothing. Remember that Enter and submit once the composition is committed.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const element = node.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    const committed = () => {
      if (!enterWhileComposing.current) return;
      enterWhileComposing.current = false;
      setTimeout(submit, COMPOSITION_SUBMIT_DELAY_MS);
    };
    element.addEventListener("compositionend", committed);
    return () => element.removeEventListener("compositionend", committed);
  }, []);
  const setRef = (instance: InputHandle | null) => {
    node.current = instance;
    if (typeof inputRef === "function") inputRef(instance);
    else if (inputRef) (inputRef as React.MutableRefObject<InputHandle | null>).current = instance;
  };
  return (
    <TextInput ref={setRef} autoFocus={autoFocus} onFocus={onFocus} onBlur={onBlur} submitBehavior={submitBehavior}
      onKeyPress={(event) => {
        const key = event.nativeEvent as unknown as KeyboardEvent;
        const composing = key.isComposing || key.keyCode === 229;
        if (composing && (key.key === "Enter" || key.code === "Enter" || key.code === "NumpadEnter")) enterWhileComposing.current = true;
      }}
      accessibilityLabel={label}
      testID={testID}
      value={value}
      onChangeText={onChangeText}
      secureTextEntry={secure}
      autoCapitalize="none"
      autoCorrect={false}
      maxLength={maxLength}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      onSubmitEditing={onSubmit ? submit : undefined}
      style={{ minHeight: 44, borderRadius: 14, borderWidth: 2, borderColor: colors.panelEdge, backgroundColor: colors.white, paddingHorizontal: 12, fontSize: 15, color: colors.ink }}
    />
  );
}

export function Chips<V extends string>({ label, value, options, onChange, testID }: { label: string; value: V; options: readonly { value: V; label: string }[]; onChange: (value: V) => void; testID?: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label} aria-checked={selected} testID={testID ? testID + "-" + option.value : undefined} onPress={() => onChange(option.value)} style={{ paddingHorizontal: 12, minHeight: 32, justifyContent: "center", borderRadius: 999, borderWidth: 2, borderColor: selected ? colors.mintDeep : colors.panelEdge, backgroundColor: selected ? colors.mint : colors.white }}>
            <T size={13} weight="700">{option.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

const THUMB = 26;

/**
 * Slider with its label and value above. `vertical` puts the maximum at the top.
 * `log` spreads frequencies by octave; `format` formats values; `bare` hides the label row for compact controls.
 * `accessibilityStep` sets the increment and decrement in value units when provided.
 */
export function Slider({ label, value, min, max, onChange, log, format = (v) => String(Math.round(v)), testID, bare, vertical = false, accessibilityStep, commitOnRelease = false }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; log?: boolean; format?: (value: number) => string; testID?: string; bare?: boolean; vertical?: boolean; accessibilityStep?: number; commitOnRelease?: boolean }) {
  const [width, setWidth] = useState(1);
  const [draft, setDraft] = useState<number | null>(null);
  const lock = useDragLock();
  const left = useRef(0);
  const gesture = useRef(0);
  const track = useRef<React.ComponentRef<typeof View>>(null);
  const latest = useRef({ width, min, max, log, onChange, lock, vertical, commitOnRelease, accessibilityStep });
  latest.current = { width, min, max, log, onChange, lock, vertical, commitOnRelease, accessibilityStep };
  const toRatio = (v: number) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromPage = (pageX: number, commit = false) => {
    const s = latest.current;
    // The thumb's centre travels between THUMB / 2 from each end, so it is never cut off at 0 or 100 %.
    const position = (pageX - left.current - THUMB / 2) / Math.max(1, s.width - THUMB);
    const ratio = Math.max(0, Math.min(1, s.vertical ? 1 - position : position));
    const raw = s.log ? s.min * Math.pow(s.max / s.min, ratio) : s.min + (s.max - s.min) * ratio;
    const step = s.commitOnRelease ? s.accessibilityStep : undefined;
    const next = step ? Math.min(s.max, s.min + Math.round((raw - s.min) / step) * step) : raw;
    if (s.commitOnRelease && !commit) setDraft(next);
    else s.onChange(next);
  };
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const pageX = latest.current.vertical ? event.nativeEvent.pageY : event.nativeEvent.pageX;
        latest.current.lock(true);
        const currentGesture = ++gesture.current;
        track.current?.measureInWindow((x, y) => {
          if (currentGesture !== gesture.current) return;
          left.current = latest.current.vertical ? y : x;
          fromPage(pageX);
        });
      },
      onPanResponderMove: (event) => fromPage(latest.current.vertical ? event.nativeEvent.pageY : event.nativeEvent.pageX),
      onPanResponderRelease: (event) => {
        latest.current.lock(false);
        if (!latest.current.commitOnRelease) return;
        const currentGesture = ++gesture.current;
        const pageX = latest.current.vertical ? event.nativeEvent.pageY : event.nativeEvent.pageX;
        track.current?.measureInWindow((x, y) => {
          if (currentGesture !== gesture.current) return;
          left.current = latest.current.vertical ? y : x;
          fromPage(pageX, true);
          setDraft(null);
        });
      },
      onPanResponderTerminate: () => {
        if (latest.current.commitOnRelease) {
          gesture.current++;
          setDraft(null);
        }
        latest.current.lock(false);
      },
    }),
  ).current;
  const displayed = draft ?? value;
  const ratio = Math.max(0, Math.min(1, toRatio(displayed)));
  const stepBy = (direction: number) => {
    if (accessibilityStep !== undefined) {
      onChange(Math.max(min, Math.min(max, value + direction * accessibilityStep)));
      return;
    }
    const next = Math.max(0, Math.min(1, ratio + direction * 0.05));
    onChange(log ? min * Math.pow(max / min, next) : min + (max - min) * next);
  };
  return (
    <View style={{ gap: 2 }}>
      {!bare && (
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <T size={12.5} tone="muted" weight="700">{label}</T>
          <T size={12.5} weight="700">{format(displayed)}</T>
        </View>
      )}
      <View
        ref={track}
        testID={testID}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(displayed) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => stepBy(event.nativeEvent.actionName === "increment" ? 1 : -1)}
        onLayout={(event) => setWidth(Math.max(1, vertical ? event.nativeEvent.layout.height : event.nativeEvent.layout.width))}
        style={[vertical ? { height: 132, width: 36, alignItems: "center" } : { height: 36, justifyContent: "center" }, NO_TOUCH_SCROLL]}
        {...responder.panHandlers}
      >
        <View style={vertical ? { width: 8, flex: 1, borderRadius: 4, marginVertical: THUMB / 2, backgroundColor: colors.track, justifyContent: "flex-end" } : { height: 8, borderRadius: 4, marginHorizontal: THUMB / 2, backgroundColor: colors.track }}>
          <View style={vertical ? { width: 8, borderRadius: 4, backgroundColor: colors.mint, height: `${ratio * 100}%` } : { height: 8, borderRadius: 4, backgroundColor: colors.mint, width: `${ratio * 100}%` }} />
        </View>
        <View pointerEvents="none" style={{ position: "absolute", ...(vertical ? { top: (1 - ratio) * Math.max(0, width - THUMB), left: 5 } : { left: ratio * Math.max(0, width - THUMB) }), width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: colors.white, borderWidth: 3, borderColor: colors.mintDeep }} />
      </View>
    </View>
  );
}

/**
 * A round knob in the manner of synthesiser panels. Dragging up or to the right raises the value and dragging
 * down or to the left lowers it, so it works with a mouse and with a thumb. `log` spreads frequencies by octave.
 */
export function Knob({ label, value, min, max, onChange, log, format = (v) => String(Math.round(v)), size = 64, color = colors.mintDeep, scrollStep = 0.1, testID }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; log?: boolean; format?: (value: number) => string; size?: number; color?: string; scrollStep?: number; testID?: string }) {
  const lock = useDragLock();
  const knobRef = useRef<React.ComponentRef<typeof View>>(null);
  const toRatio = (v: number) => Math.max(0, Math.min(1, log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min)));
  const fromRatio = (ratio: number) => (log ? min * Math.pow(max / min, ratio) : min + (max - min) * ratio);
  const ratio = toRatio(value);
  const latest = useRef({ value, min, max, scrollStep, ratio, fromRatio, onChange, lock });
  latest.current = { value, min, max, scrollStep, ratio, fromRatio, onChange, lock };
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = knobRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      event.stopPropagation();
      const s = latest.current;
      const dir = event.deltaY < 0 ? 1 : -1;
      const stepped = Math.round((s.value + dir * s.scrollStep) * 1000) / 1000;
      s.onChange(Math.max(s.min, Math.min(s.max, stepped)));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);
  const start = useRef(0);
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.ratio;
        latest.current.lock(true);
      },
      onPanResponderMove: (_event, gesture) => {
        const next = Math.max(0, Math.min(1, start.current + (gesture.dx - gesture.dy) / KNOB_TRAVEL));
        latest.current.onChange(latest.current.fromRatio(next));
      },
      onPanResponderRelease: () => latest.current.lock(false),
      onPanResponderTerminate: () => latest.current.lock(false),
    }),
  ).current;
  const stepBy = (direction: number) => onChange(fromRatio(Math.max(0, Math.min(1, ratio + direction * 0.05))));
  const middle = size / 2;
  const radius = size / 2 - 5;
  const at = (share: number, length: number) => {
    const angle = ((-225 + share * 270) * Math.PI) / 180;
    return { x: middle + Math.cos(angle) * length, y: middle + Math.sin(angle) * length };
  };
  const arc = (share: number) => {
    const from = at(0, radius);
    const to = at(share, radius);
    return "M" + from.x.toFixed(1) + " " + from.y.toFixed(1) + " A" + radius + " " + radius + " 0 " + (share * 270 > 180 ? 1 : 0) + " 1 " + to.x.toFixed(1) + " " + to.y.toFixed(1);
  };
  const tip = at(ratio, radius - 9);
  const tail = at(ratio, radius - 20);
  return (
    <View style={{ alignItems: "center", gap: 2, minWidth: size + 12 }}>
      <View
        ref={knobRef}
        testID={testID}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => stepBy(event.nativeEvent.actionName === "increment" ? 1 : -1)}
        style={[{ width: size, height: size }, NO_TOUCH_SCROLL]}
        {...responder.panHandlers}
      >
        <Svg width={size} height={size} pointerEvents="none">
          <Path d={arc(1)} stroke={colors.track} strokeWidth={5} fill="none" strokeLinecap="round" />
          {ratio > 0.005 && <Path d={arc(ratio)} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" />}
          <Circle cx={middle} cy={middle} r={radius - 7} fill={colors.white} stroke={colors.ink} strokeWidth={2} />
          <Line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} stroke={colors.ink} strokeWidth={3} strokeLinecap="round" />
        </Svg>
      </View>
      <T size={11.5} tone="muted" weight="700">{label}</T>
      <T size={12.5} weight="800">{format(value)}</T>
    </View>
  );
}

/** A round button that shows a picture instead of text. `label` is what screen readers say. */
export function IconBtn({ label, onPress, children, size = 44, variant = "plain", testID, buttonRef, expanded, disabled }: {
  label: string;
  onPress: () => void;
  children: React.ReactNode;
  size?: number;
  variant?: "plain" | "mint";
  testID?: string;
  buttonRef?: React.Ref<React.ComponentRef<typeof Pressable>>;
  expanded?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={expanded}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: variant === "mint" ? colors.mint : colors.white, borderWidth: 2, borderColor: variant === "mint" ? colors.mintDeep : colors.panelEdge, borderBottomWidth: pressed ? 2 : 4, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : 1 })}
    >
      {children}
    </Pressable>
  );
}

/** A checkbox with its label; the whole row is pressable. */
export function Check({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (value: boolean) => void; testID?: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value }} accessibilityLabel={label} testID={testID} onPress={() => onChange(!value)} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 }}>
      <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 2, borderColor: value ? colors.mintDeep : colors.panelEdge, backgroundColor: value ? colors.mint : colors.white, alignItems: "center", justifyContent: "center" }}>
        {value && <T size={13} weight="800">✓</T>}
      </View>
      <T size={13.5} weight="700">{label}</T>
    </Pressable>
  );
}

/** A row of tabs; the chosen one is filled. */
export function Tabs<V extends string>({ value, options, onChange }: { value: V; options: readonly { value: V; label: string }[]; onChange: (value: V) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", backgroundColor: colors.track, borderRadius: 14, padding: 3, gap: 3 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable key={option.value} accessibilityRole="tab" accessibilityLabel={option.label} accessibilityState={{ selected }} testID={"tab-" + option.value} onPress={() => onChange(option.value)} style={{ flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: selected ? colors.white : "transparent" }}>
            <T size={13} weight="800" tone={selected ? "ink" : "muted"} lines={1}>{option.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The gear picture of the settings button. */
export function GearIcon({ size = 24 }: { size?: number }) {
  const teeth = Array.from({ length: 8 }, (_, index) => index * 45);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      {teeth.map((angle) => (
        <Rect key={angle} x={10.4} y={1.6} width={3.2} height={5} rx={1.2} fill={colors.ink} transform={"rotate(" + angle + " 12 12)"} />
      ))}
      <Circle cx={12} cy={12} r={7} fill={colors.ink} />
      <Circle cx={12} cy={12} r={3} fill={colors.white} />
    </Svg>
  );
}

/** A loudspeaker: with sound waves while sound is on, with a cross while it is off. */
export function SpeakerIcon({ on, size = 24 }: { on: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path d="M3 9.5h3.6L12 5v14l-5.4-4.5H3z" fill={colors.ink} strokeLinejoin="round" stroke={colors.ink} strokeWidth={1.4} />
      {on ? (
        <>
          <Path d="M15.2 9.2a4 4 0 0 1 0 5.6" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" fill="none" />
          <Path d="M17.8 6.6a7.6 7.6 0 0 1 0 10.8" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        </>
      ) : (
        <>
          <Line x1={15.5} y1={9.5} x2={20.5} y2={14.5} stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" />
          <Line x1={20.5} y1={9.5} x2={15.5} y2={14.5} stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

/** Dimmed full-screen layer with a centered card. */
/**
 * Style that keeps a view laid out and ready but invisible and untouchable. On the web it is also taken out of
 * keyboard focus. Used to prepare screens before they are shown.
 */
export const HIDDEN_READY: ViewStyle = { opacity: 0, ...(Platform.OS === "web" ? ({ visibility: "hidden" } as ViewStyle) : null) };

/** Frames to wait after the first layout, so measured children (sliders, graphs, scrolled rows) have settled. */
const SETTLE_FRAMES = 3;

/**
 * Shows its children only once they are ready: it lays them out invisibly first, waits until the measurements
 * that depend on that layout have been applied, and then reveals them in one go, so a half-built screen never
 * flashes. With `hidden` it stays invisible but keeps everything mounted and laid out, ready to show at once.
 */
export function Prepared({ children, hidden = false, style }: { children: React.ReactNode; hidden?: boolean; style?: StyleProp<ViewStyle> }) {
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => {
    alive.current = false;
  }, []);
  const onLayout = () => {
    if (started.current) return;
    started.current = true;
    let frames = SETTLE_FRAMES;
    const tick = () => {
      if (!alive.current) return;
      if (--frames <= 0) setReady(true);
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const shown = ready && !hidden;
  return (
    <View onLayout={onLayout} pointerEvents={shown ? "auto" : "none"} aria-hidden={!shown} style={[style, shown ? null : HIDDEN_READY]}>
      {children}
    </View>
  );
}

/** A centred card over a dimmed backdrop. With `hidden` it is kept prepared but not shown, so it opens at once. */
export function Modal({ children, onClose, hidden = false, maxWidth = 380 }: { children: React.ReactNode; onClose?: () => void; hidden?: boolean; maxWidth?: number }) {
  return (
    <Prepared hidden={hidden} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: hidden ? -1 : 50, alignItems: "center", justifyContent: "center", padding: 16 }}>
      <Pressable accessibilityLabel="닫기" onPress={onClose} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "rgba(74, 64, 56, 0.45)" }} />
      <View style={{ width: "100%", maxWidth, maxHeight: "92%" }}>{children}</View>
    </Prepared>
  );
}

/** Injects a pastel theme scrollbar rule once on web for the given CSS selector. */
export function ensureWebScrollbarStyle(id: string, selector: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined" || document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = `
    ${selector} {
      scrollbar-width: thin;
      scrollbar-color: ${colors.panelEdge} transparent;
    }
    ${selector}::-webkit-scrollbar {
      width: 6px;
    }
    ${selector}::-webkit-scrollbar-track {
      background: rgba(234, 223, 206, 0.35);
      border-radius: 999px;
    }
    ${selector}::-webkit-scrollbar-thumb {
      background: ${colors.panelEdge};
      border-radius: 999px;
    }
    ${selector}::-webkit-scrollbar-thumb:hover {
      background: ${colors.muted};
    }
  `;
  document.head.appendChild(style);
}
