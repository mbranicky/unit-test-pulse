import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import type { PulseRun } from "../shared/rpc";

export type Colors = PluginWorkspacePanelProps["theme"]["colors"];
export const live = (run: PulseRun) =>
  ["running", "starting"].includes(run.status);
export const basename = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) || path;
export function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export function tone(status: string, colors: Colors) {
  return status === "passed"
    ? colors.statusSuccess
    : ["failed", "error"].includes(status)
      ? colors.statusDanger
      : ["running", "starting"].includes(status)
        ? colors.accent
        : colors.foregroundMuted;
}
export function statusIcon(status: string) {
  return status === "passed"
    ? "Check"
    : ["failed", "error"].includes(status)
      ? "X"
      : ["running", "starting"].includes(status)
        ? "Activity"
        : "Minus";
}
export function RunningIcon({ color }: { color: string; size?: number }) {
  return (
    <ActivityIndicator
      size="small"
      color={color}
      accessibilityLabel="Tests in progress"
    />
  );
}
export function StatusIcon({
  status,
  color,
  size = 14,
}: {
  status: string;
  color: string;
  size?: number;
}) {
  return ["starting", "running"].includes(status) ? (
    <RunningIcon color={color} size={size} />
  ) : (
    <Icon name={statusIcon(status)} size={size} color={color} />
  );
}
/** Related actions stay content-sized and wrap together instead of stretching in a column. */
export function ActionRow({
  children,
  testID,
}: {
  children: ReactNode;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
      }}
    >
      {children}
    </View>
  );
}
export function Action({
  label,
  icon,
  onPress,
  colors,
  disabled = false,
  primary = false,
  selected = false,
  iconOnly = false,
  badge,
  badgeNotice,
  outlined = false,
}: {
  label: string;
  icon?: string;
  onPress(): void;
  colors: Colors;
  disabled?: boolean;
  primary?: boolean;
  selected?: boolean;
  iconOnly?: boolean;
  badge?: number;
  badgeNotice?: string;
  outlined?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        badge === undefined
          ? label
          : `${label}, ${badge} tests${badgeNotice ? `, ${badgeNotice}` : ""}`
      }
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onHoverIn={() => outlined && setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => outlined && setFocus(true)}
      onBlur={() => setFocus(false)}
      onPress={(event) => {
        event.stopPropagation();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: 40,
        minWidth: 40,
        alignSelf: "flex-start",
        maxWidth: "100%",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: outlined ? 8 : 6,
        paddingHorizontal: outlined ? 12 : icon ? 8 : 10,
        borderWidth: outlined ? 1 : 0,
        borderColor: focus ? colors.accent : colors.border,
        borderRadius: 6,
        backgroundColor: primary
          ? colors.accent
          : selected || pressed || (outlined && (hover || focus))
            ? colors.surface2
            : "transparent",
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}
    >
      {icon ? (
        <Icon
          name={icon}
          size={outlined ? 16 : 14}
          color={primary ? colors.accentForeground : colors.foregroundMuted}
        />
      ) : null}
      {!iconOnly ? (
        <Text
          style={{
            color: primary ? colors.accentForeground : colors.foreground,
            flexShrink: 1,
            fontSize: 12,
            fontWeight: selected || primary ? "600" : "400",
          }}
        >
          {label}
        </Text>
      ) : null}
      {badge !== undefined ? (
        <View
          style={{
            borderRadius: 8,
            paddingHorizontal: 5,
            paddingVertical: 1,
            backgroundColor: colors.surface2,
          }}
        >
          <Text
            style={{
              color: colors.foreground,
              fontSize: 11,
              fontWeight: "600",
            }}
          >
            {badge}
            {badgeNotice ? "*" : ""}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
export function Divider({ colors }: { colors: Colors }) {
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

export function ToolbarButton({
  label,
  icon,
  colors,
  onPress,
  selected = false,
  disabled = false,
  alignLeft = false,
}: {
  label: string;
  icon: string;
  colors: Colors;
  onPress(): void;
  selected?: boolean;
  disabled?: boolean;
  alignLeft?: boolean;
}) {
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      onPress={() => {
        setHover(false);
        setFocus(false);
        onPress();
      }}
      style={({ pressed }) => ({
        opacity: disabled ? 0.5 : 1,
        zIndex: hover || focus ? 2 : 0,
        width: 36,
        height: 40,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 6,
        backgroundColor:
          selected || hover || focus || pressed
            ? colors.surface2
            : "transparent",
      })}
    >
      <Icon name={icon} size={15} color={colors.foregroundMuted} />
      {(hover || focus) && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 42,
            ...(alignLeft ? { left: 0 } : { right: 0 }),
            width: 160,
            alignItems: alignLeft ? "flex-start" : "flex-end",
          }}
        >
          <Text
            style={{
              color: colors.foreground,
              backgroundColor: colors.surface2,
              fontSize: 12,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 5,
              paddingHorizontal: 8,
              paddingVertical: 5,
            }}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
