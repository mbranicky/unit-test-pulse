import { useState } from "react";
import { Text, View } from "react-native";
import { activity } from "../shared/activity.mjs";
import type { PulseRun } from "../shared/rpc";
import { Action, type Colors, basename, duration } from "./ui";
export function ActivitySummary({
  run,
  now,
  connected,
  colors,
}: {
  run: PulseRun;
  now: number;
  connected: boolean;
  colors: Colors;
}) {
  const value = activity(run, now, connected),
    [all, setAll] = useState(false);
  if (value.state === "disconnected")
    return (
      <Text style={{ color: colors.foregroundMuted }}>
        Connection unavailable · last captured run state may be stale. Progress
        timing cannot be verified.
      </Text>
    );
  if (value.state === "idle")
    return (
      <Text style={{ color: colors.foregroundMuted }}>
        Watching · waiting for changes
      </Text>
    );
  if (value.state === "finished") return null;
  const files = all ? value.activeFiles : value.activeFiles.slice(0, 3);
  return (
    <View style={{ gap: 4 }}>
      {files.map((file) => (
        <Text key={file.id} style={{ color: colors.foreground }}>
          Active suite · {basename(file.file)} ·{" "}
          {file.elapsed === null
            ? "start time unavailable"
            : `observed elapsed ${duration(file.elapsed)}`}
        </Text>
      ))}
      {!value.activeFiles.length ||
      value.activeFiles.every((f) => f.elapsed === null) ? (
        <Text style={{ color: colors.foreground }}>
          Run elapsed{" "}
          {value.runElapsed === null
            ? "unavailable"
            : duration(value.runElapsed)}{" "}
          · suite start timing unavailable
        </Text>
      ) : null}
      {value.activeFiles.length > 3 ? (
        <Action
          outlined
          icon={all ? "ChevronUp" : "ChevronDown"}
          label={
            all
              ? "Show fewer active suites"
              : `Show all ${value.activeFiles.length} active suites`
          }
          colors={colors}
          onPress={() => setAll(!all)}
        />
      ) : null}
      <Text
        style={{
          color: value.quiet ? colors.statusWarning : colors.foregroundMuted,
        }}
      >
        {value.seconds === null
          ? "Progress timing unavailable for this saved run"
          : value.quiet
            ? `No captured test progress for ${value.seconds} seconds${value.firstProgress ? " since run start" : ""}. Review logs and source; quiet does not mean hung or failed.`
            : `${value.firstProgress ? "Waiting for first test progress" : "Last captured test progress"} · ${value.seconds} seconds ago`}
      </Text>
    </View>
  );
}
