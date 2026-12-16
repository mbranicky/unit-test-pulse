import { Pressable, Text, View } from "react-native";
import type { z } from "zod";
import { comparison } from "../shared/rpc";
import { tone, type Colors } from "./ui";
type Run = z.infer<typeof comparison.output>["current"];
export function ComparisonRunCard({
  run,
  heading,
  choose,
  colors,
}: {
  run: Run;
  heading: string;
  choose?(): void;
  colors: Colors;
}) {
  const content = (
    <View
      style={{
        gap: 6,
        padding: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface2,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <Text style={{ color: colors.foreground, fontWeight: "600" }}>
          {heading}
        </Text>
        <Text style={{ color: tone(run.status, colors) }}>{run.status}</Text>
      </View>
      <Text
        selectable={!choose}
        style={{ color: colors.foreground, fontSize: 13 }}
      >
        {run.files.slice(0, 3).join("\n") ||
          (run.filesKnown
            ? "No test file recorded"
            : "File list unavailable in saved summary")}
        {run.files.length > 3 ? `\n+ ${run.files.length - 3} more files` : ""}
      </Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
        {new Date(run.startedAt).toLocaleString()} · {run.runner}{" "}
        {run.runnerVersion} · {run.mode === "run" ? "one-shot" : run.mode} ·{" "}
        {run.id.slice(-6)}
      </Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
        {run.branch || "Branch unknown"} ·{" "}
        {run.commit?.slice(0, 8) || "Revision unknown"}
        {run.dirty ? " · uncommitted changes" : ""}
      </Text>
      <Text
        style={{
          color: colors.foreground,
          fontSize: 12,
          fontVariant: ["tabular-nums"],
        }}
      >
        {run.passed} passed · {run.failed} failed · {run.flaky} flaky
      </Text>
    </View>
  );
  return choose ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Use earlier run ${run.id.slice(-6)}`}
      onPress={choose}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      {content}
    </Pressable>
  ) : (
    <View style={{ flexGrow: 1, flexBasis: 310, flexShrink: 1 }}>
      {content}
    </View>
  );
}
