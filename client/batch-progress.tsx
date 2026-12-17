import { ReportControls } from "./report-controls";
import { useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { batches } from "../shared/rpc";
import { ActionRow, Action, type Colors, basename } from "./ui";
export function BatchProgress({
  workspaceId,
  hostId,
  colors,
  onRun,
  onExecution,
  onSaved,
}: {
  workspaceId: string;
  hostId: string;
  colors: Colors;
  onRun(id: string): void;
  onExecution(runId: string, testId?: string): void;
  onSaved(path: string): void;
}) {
  const read = useRpc(batches),
    [batchId, setBatchId] = useState<string>(),
    [expanded, setExpanded] = useState(false);
  const q = useQuery({
    queryKey: ["pulse-batches", hostId, workspaceId, batchId],
    queryFn: () => read({ workspaceId, batchId }),
    refetchInterval: 1000,
  });
  const b = q.data?.selected;
  if (!b)
    return q.isError ? (
      <Text style={{ color: colors.foregroundMuted }}>
        Batch progress unavailable. Check the saved plan and connection.
      </Text>
    ) : null;
  const active = b.active;
  return (
    <View
      style={{
        gap: 6,
        padding: 12,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
      }}
    >
      {b.status === "cancelled" ? (
        <Text style={{ color: colors.foregroundMuted }}>
          Batch cancelled. Active commands remain owned by their launcher.
        </Text>
      ) : null}
      <Text style={{ color: colors.foreground, fontWeight: "600" }}>
        {b.name}
      </Text>
      <Text style={{ color: colors.foreground }}>
        {active.length === 1
          ? `Suite ${active[0].position} of ${b.total ?? "unknown"}`
          : active.length > 1
            ? `${active.length} active suites`
            : `${b.status === "waiting" ? "Waiting between commands" : b.status} · ${b.total ?? "unknown"} selected`}{" "}
        · {b.completed} completed · {b.queued} queued
      </Text>
      {b.projectTotal !== null ? (
        <Text style={{ color: colors.foregroundMuted }}>
          {b.total ?? "Unknown number"} selected out of {b.projectTotal}
        </Text>
      ) : null}
      {active.map((s) => (
        <Text key={s.id} style={{ color: colors.foreground }}>
          {basename(s.file)}
        </Text>
      ))}
      {b.interrupted + b.incomplete + b.notRun > 0 ? (
        <Text style={{ color: colors.foregroundMuted }}>
          {b.interrupted} interrupted · {b.incomplete} incomplete · {b.notRun}{" "}
          not run
        </Text>
      ) : null}
      <ActionRow>
        <Action
          outlined
          icon="List"
          label={expanded ? "Hide batch suites" : "Inspect batch suites"}
          colors={colors}
          onPress={() => setExpanded(!expanded)}
        />
        {q.data!.batches.length > 1
          ? q.data!.batches.map((p) => (
              <Action
                key={p.id}
                icon="Layers"
                outlined
                label={p.name}
                selected={p.id === b.id}
                colors={colors}
                onPress={() => setBatchId(p.id)}
              />
            ))
          : null}
        <ReportControls
          key={`batch-report:${b.id}`}
          workspaceId={workspaceId}
          hostId={hostId}
          batchId={b.id}
          colors={colors}
          onExecution={onExecution}
          onSaved={onSaved}
        />
      </ActionRow>
      {expanded
        ? b.suites.map((s) => (
            <View
              key={s.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <Text style={{ color: colors.foreground }}>
                {s.position}. {basename(s.file)} · {s.status} · {s.attempts}{" "}
                attempts
              </Text>
              {s.runId ? (
                <Action
                  outlined
                  icon="ArrowUpRight"
                  label={`Open run for suite ${s.position}`}
                  colors={colors}
                  onPress={() => onRun(s.runId!)}
                />
              ) : null}
            </View>
          ))
        : null}
    </View>
  );
}
