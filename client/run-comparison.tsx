import { ScrollView } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { comparison } from "../shared/rpc";
import { Action, ToolbarButton, Divider, type Colors, basename } from "./ui";
import { DetailModal } from "./detail-modal";
import { ComparisonRunCard } from "./comparison-run-card";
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
  onTest(id: string, sourceRunId?: string): void;
  onLogs(id: string, sourceRunId?: string): void;
  onOpen?(): void;
}) {
  const [choices, setChoices] = useState(false),
    [open, setOpen] = useState(false),
    [baselineId, setBaselineId] = useState<string>(),
    [offset, setOffset] = useState(0),
    read = useRpc(comparison),
    q = useQuery({
      queryKey: [
        "pulse-comparison",
        hostId,
        workspaceId,
        runId,
        baselineId,
        offset,
        choices,
      ],
      queryFn: () =>
        read({
          workspaceId,
          runId,
          baselineId,
          offset,
          includeChoices: choices,
        }),
      enabled: open,
      refetchInterval: open && !choices ? 2000 : false,
    }),
    d = q.data;
  const inspect = (id: string, sourceId: string, logs = false) => {
    setOpen(false);
    if (logs) onLogs(id, sourceId);
    else onTest(id, sourceId);
  };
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
        <View style={{ gap: 12 }}>
          {q.isError ? (
            <Text style={{ color: colors.statusWarning }}>
              Comparison unavailable. Check saved results and connection.
            </Text>
          ) : null}
          {d ? (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
                {d.baseline ? (
                  <ComparisonRunCard
                    run={d.baseline}
                    colors={colors}
                    heading="Earlier run"
                  />
                ) : null}
                <ComparisonRunCard
                  run={d.current}
                  colors={colors}
                  heading="Current run"
                />
              </View>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  {d.baseline?.compatible
                    ? "Same configuration and selection"
                    : d.baseline
                      ? "Different captured scope"
                      : "No comparable earlier run selected"}
                </Text>
                {d.baselines.length > 1 ? (
                  <Action
                    label={choices ? "Close list" : "Change earlier run"}
                    icon={choices ? "ChevronUp" : "ChevronDown"}
                    colors={colors}
                    onPress={() => setChoices(!choices)}
                  />
                ) : null}
              </View>
              {choices ? (
                <ScrollView
                  style={{ maxHeight: 280 }}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {d.baselines.map((r) => (
                    <ComparisonRunCard
                      key={r.id}
                      run={r}
                      colors={colors}
                      heading={
                        r.id === d.baseline?.id
                          ? "Selected"
                          : r.compatible
                            ? "Same configuration and selection"
                            : "Different captured scope"
                      }
                      choose={() => {
                        setBaselineId(r.id);
                        setChoices(false);
                        setOffset(0);
                      }}
                    />
                  ))}
                </ScrollView>
              ) : (
                <>
                  {d.reason ? (
                    <Text style={{ color: colors.foreground }}>{d.reason}</Text>
                  ) : (
                    <>
                      {Object.values(d.counts).some((n) => n > 0) ? (
                        <Text
                          style={{
                            color: colors.foregroundMuted,
                            fontSize: 12,
                          }}
                        >
                          {Object.entries(d.counts)
                            .filter(([, n]) => n > 0)
                            .map(([k, n]) => `${labels[k]} ${n}`)
                            .join(" · ")}
                        </Text>
                      ) : null}
                      <Text
                        style={{ color: colors.foreground, fontWeight: "600" }}
                      >
                        {d.changes.length
                          ? "Earlier → Current"
                          : "No differences found"}
                      </Text>
                      {d.changes.map((c) => (
                        <View key={c.testId} style={{ gap: 4 }}>
                          <Divider colors={colors} />
                          <Text
                            style={{
                              color: colors.foregroundMuted,
                              fontSize: 12,
                            }}
                          >
                            {c.file}
                            {c.project ? ` · ${c.project}` : ""}
                          </Text>
                          <Text style={{ color: colors.foreground }}>
                            {c.title}
                          </Text>
                          <Text
                            style={{
                              color: colors.foreground,
                              fontWeight: "600",
                            }}
                          >
                            {labels[c.kind]}
                            {c.baselineStatus && c.currentStatus
                              ? ` · ${c.baselineStatus} → ${c.currentStatus}`
                              : ""}
                          </Text>
                          <View
                            style={{
                              flexDirection: "row",
                              flexWrap: "wrap",
                              alignItems: "center",
                            }}
                          >
                            {c.baselineTestId && d.baseline ? (
                              <Action
                                label="Earlier test details"
                                icon="FileText"
                                colors={colors}
                                onPress={() =>
                                  inspect(c.baselineTestId!, d.baseline!.id)
                                }
                              />
                            ) : null}
                            <Action
                              label="Current test details"
                              icon="FileText"
                              colors={colors}
                              onPress={() => inspect(c.testId, runId)}
                            />
                            <ToolbarButton
                              label="Current test logs"
                              icon="Logs"
                              colors={colors}
                              onPress={() => inspect(c.testId, runId, true)}
                            />
                          </View>
                        </View>
                      ))}
                      {d.excluded.length ? (
                        <Text
                          style={{
                            color: colors.foregroundMuted,
                            fontSize: 12,
                          }}
                        >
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
              )}
              <Text
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 12,
                  lineHeight: 18,
                }}
              >
                {d.notice}
              </Text>
            </>
          ) : !q.isError ? (
            <Text style={{ color: colors.foregroundMuted }}>
              Comparing tests…
            </Text>
          ) : null}
        </View>
      </DetailModal>
    </>
  );
}
