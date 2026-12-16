import { DetailModal } from "./detail-modal";
import { ScrollView } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { comparison } from "../shared/rpc";
import { Action, ToolbarButton, type Colors, basename } from "./ui";
const labels: Record<string, string> = {
  newFailure: "Newly failing",
  persistentFailure: "Still failing",
  fixed: "Clean fixes",
  retryRecovery: "Passed after retry",
  excluded: "Excluded",
};
export function RunComparison({
  workspaceId,
  hostId,
  runId,
  colors,
  onTest,
  onLogs,
  onOpen,
}: {
  workspaceId: string;
  hostId: string;
  runId: string;
  colors: Colors;
  onTest(id: string): void;
  onLogs(id: string): void;
  onOpen?(): void;
}) {
  const [choices, setChoices] = useState(false);
  const [open, setOpen] = useState(false),
    [baselineId, setBaselineId] = useState<string>(),
    [offset, setOffset] = useState(0),
    read = useRpc(comparison);
  const q = useQuery({
    queryKey: [
      "pulse-comparison",
      hostId,
      workspaceId,
      runId,
      baselineId,
      offset,
    ],
    queryFn: () => read({ workspaceId, runId, baselineId, offset }),
    enabled: open,
    refetchInterval: open ? 2000 : false,
  });
  const d = q.data;
  const identity = (r: {
    id: string;
    startedAt: string;
    branch: string | null;
    commit: string | null;
    dirty: boolean | null;
  }) =>
    `${r.id.slice(0, 8)} · ${new Date(r.startedAt).toLocaleString()} · ${r.branch || "branch unknown"} · ${r.commit?.slice(0, 8) || "revision unknown"}${r.dirty ? " · uncommitted changes" : ""}`;
  return (
    <>
      <ToolbarButton
        label="Compare runs"
        icon="GitCompare"
        colors={colors}
        selected={open}
        onPress={() => {
          onOpen?.();
          setOpen(true);
        }}
      />
      <DetailModal
        title="Compare runs"
        open={open}
        wide
        colors={colors}
        close={() => setOpen(false)}
      >
        <View
          style={{
            gap: 8,
            padding: 12,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 8,
          }}
        >
          {q.isError ? (
            <Text style={{ color: colors.foreground }}>
              Comparison unavailable. Check retained history and connection.
            </Text>
          ) : null}
          {d ? (
            <>
              <Text style={{ color: colors.foreground }}>
                Current: {identity(d.current)}
              </Text>
              <Text style={{ color: colors.foreground }}>
                Baseline: {d.baseline ? identity(d.baseline) : "unavailable"}
              </Text>
              <Text style={{ color: colors.foregroundMuted }}>{d.notice}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                <Action
                  label={choices ? "Hide baseline choices" : "Choose baseline"}
                  colors={colors}
                  onPress={() => setChoices(!choices)}
                />
                {choices ? (
                  <ScrollView style={{ maxHeight: 200, maxWidth: "100%" }}>
                    {" "}
                    {d.baselines.map((b) => (
                      <Action
                        key={b.id}
                        label={`Compare with ${identity(b)}`}
                        selected={b.id === d.baseline?.id}
                        colors={colors}
                        onPress={() => {
                          setBaselineId(b.id);
                          setChoices(false);
                          setOffset(0);
                        }}
                      />
                    ))}
                  </ScrollView>
                ) : null}
              </View>
              {d.reason ? (
                <Text style={{ color: colors.foreground }}>{d.reason}</Text>
              ) : (
                <>
                  <Text style={{ color: colors.foreground }}>
                    {Object.entries(d.counts)
                      .map(([k, n]) => `${labels[k]} ${n}`)
                      .join(" · ")}
                  </Text>
                  {d.changes.map((c) => (
                    <View key={c.testId} style={{ gap: 2 }}>
                      <Text style={{ color: colors.foreground }}>
                        {labels[c.kind]} · {basename(c.file)} · {c.title}
                      </Text>
                      <View style={{ flexDirection: "row" }}>
                        <Action
                          label={`Details: ${c.title}`}
                          colors={colors}
                          onPress={() => {
                            setOpen(false);
                            onTest(c.testId);
                          }}
                        />
                        <Action
                          label={`Logs: ${c.title}`}
                          colors={colors}
                          onPress={() => {
                            setOpen(false);
                            onLogs(c.testId);
                          }}
                        />
                      </View>
                    </View>
                  ))}
                  {d.excluded.length ? (
                    <Text style={{ color: colors.foregroundMuted }}>
                      Excluded ({d.counts.excluded} total; up to 100 shown):{" "}
                      {d.excluded
                        .map(
                          (e) =>
                            `${basename(e.file)} · ${e.title}: ${e.reason}`,
                        )
                        .join("\n")}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: "row" }}>
                    {offset > 0 ? (
                      <Action
                        label="Previous changes"
                        colors={colors}
                        onPress={() => setOffset(Math.max(0, offset - 100))}
                      />
                    ) : null}
                    {d.next !== null ? (
                      <Action
                        label="Next changes"
                        colors={colors}
                        onPress={() => setOffset(d.next!)}
                      />
                    ) : null}
                  </View>
                </>
              )}
            </>
          ) : (
            <Text style={{ color: colors.foregroundMuted }}>
              Reading comparison…
            </Text>
          )}
        </View>
      </DetailModal>
    </>
  );
}
