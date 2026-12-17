import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { testHistory } from "../shared/rpc";
import { ActionRow, Action, type Colors } from "./ui";
const labels: Record<string, string> = {
  cleanPass: "Clean pass",
  retryPass: "Passed after retry",
  failed: "Failed",
};
export function TestHistory({
  workspaceId,
  hostId,
  runId,
  testId,
  colors,
  onExecution,
  renderActions,
}: {
  workspaceId: string;
  hostId: string;
  runId: string;
  testId: string;
  colors: Colors;
  onExecution(runId: string, testId: string): void;
  renderActions?(historyAction: ReactNode): ReactNode;
}) {
  const [open, setOpen] = useState(false),
    [offset, setOffset] = useState(0),
    read = useRpc(testHistory);
  const q = useQuery({
    queryKey: [
      "pulse-test-history",
      hostId,
      workspaceId,
      runId,
      testId,
      offset,
    ],
    queryFn: () => read({ workspaceId, runId, testId, offset }),
    enabled: open,
    refetchInterval: open ? 2000 : false,
  });
  const d = q.data;
  const toggle = (
    <Action
      label={open ? "Hide test history" : "Show test history"}
      icon="History"
      outlined
      colors={colors}
      onPress={() => setOpen(!open)}
    />
  );
  return (
    <View style={{ gap: 8 }}>
      {renderActions ? (
        renderActions(toggle)
      ) : (
        <View style={{ alignSelf: "flex-start" }}>{toggle}</View>
      )}
      {open ? (
        <View
          style={{
            gap: 8,
            padding: 12,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: colors.border,
          }}
        >
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>
            Comparable test history
          </Text>
          {q.isError ? (
            <Text style={{ color: colors.statusWarning }}>
              History unavailable. Check retained results and connection.
            </Text>
          ) : d ? (
            <>
              <Text style={{ color: colors.foreground }}>
                Current outcome: {d.currentStatus} · unchanged by history
              </Text>
              <Text style={{ color: colors.foregroundMuted }}>{d.notice}</Text>
              {d.reason ? (
                <Text style={{ color: colors.statusWarning }}>{d.reason}</Text>
              ) : null}
              {d.cohorts.map((c) => (
                <View key={c.key} style={{ gap: 4 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>
                    {c.label}
                  </Text>
                  <Text style={{ color: colors.foreground }}>
                    {c.cleanPass} clean {c.cleanPass === 1 ? "pass" : "passes"}{" "}
                    · {c.retryPass} passed after retry · {c.failed}{" "}
                    {c.failed === 1 ? "failure" : "failures"} out of {c.total}{" "}
                    comparable {c.total === 1 ? "execution" : "executions"}
                  </Text>
                  {c.intermittent ? (
                    <Text style={{ color: colors.statusWarning }}>
                      Mixed pass/fail outcomes on this same captured revision
                    </Text>
                  ) : null}
                </View>
              ))}
              {d.executions.map((e) => (
                <View key={e.runId} style={{ gap: 2 }}>
                  <Text style={{ color: colors.foreground }}>
                    {labels[e.kind]} · {e.retry}{" "}
                    {e.retry === 1 ? "retry" : "retries"} ·{" "}
                    {new Date(e.startedAt).toLocaleString()} ·{" "}
                    {e.cohort === "unknown"
                      ? "revision unverified"
                      : e.cohort.slice(0, 8)}
                  </Text>
                  {e.diagnostic ? (
                    <Text style={{ color: colors.foregroundMuted }}>
                      {e.diagnostic}
                    </Text>
                  ) : null}
                  <Action
                    outlined
                    icon="ArrowUpRight"
                    label={`Open execution ${e.runId.slice(0, 8)}`}
                    colors={colors}
                    onPress={() => onExecution(e.runId, e.testId)}
                  />
                </View>
              ))}
              <Text style={{ color: colors.foregroundMuted }}>
                {d.excludedCount} executions excluded
                {d.excluded.length
                  ? `: ${[...new Set(d.excluded.map((e) => e.reason))].join(" ")}`
                  : ""}
              </Text>
              <ActionRow>
                {offset > 0 ? (
                  <Action
                    outlined
                    icon="ChevronLeft"
                    label="Previous executions"
                    colors={colors}
                    onPress={() => setOffset(Math.max(0, offset - 20))}
                  />
                ) : null}
                {d.next !== null ? (
                  <Action
                    outlined
                    icon="ChevronRight"
                    label="Next executions"
                    colors={colors}
                    onPress={() => setOffset(d.next!)}
                  />
                ) : null}
              </ActionRow>
            </>
          ) : (
            <Text style={{ color: colors.foregroundMuted }}>
              Reading history…
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
