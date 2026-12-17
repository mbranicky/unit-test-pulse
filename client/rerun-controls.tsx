import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import {
  rerunPrepare,
  rerunStart,
  rerunStatus,
  rerunCancel,
} from "../shared/rpc";
import { ActionRow, Action, type Colors, basename } from "./ui";
type Selection = {
  kind?: "failed" | "flaky";
  testId?: string;
  fileId?: string;
  fileFallback?: boolean;
};
export function RerunControls({
  runId,
  workspaceId,
  hostId,
  colors,
  failedCount,
  flakyCount,
  context,
  target,
  onRun,
  onPin,
  initialJobId,
  onTargetConsumed,
}: {
  runId: string;
  workspaceId: string;
  hostId: string;
  colors: Colors;
  failedCount: number;
  flakyCount: number;
  context?: { available: boolean; reason: string | null };
  target?: Selection;
  onRun(id: string): void;
  onPin?(): void;
  initialJobId?: string;
  onTargetConsumed?(): void;
}) {
  const prepare = useRpc(rerunPrepare),
    start = useRpc(rerunStart),
    status = useRpc(rerunStatus),
    cancel = useRpc(rerunCancel);
  const [selection, setSelection] = useState<Selection>(),
    [jobId, setJobId] = useState<string | undefined>(initialJobId),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    launching = useRef(false);
  useEffect(() => {
    if (target) {
      onPin?.();
      setSelection(target);
      onTargetConsumed?.();
    }
  }, [target]);
  const preview = useQuery({
    queryKey: ["pulse-rerun-preview", hostId, workspaceId, runId, selection],
    queryFn: () => prepare({ workspaceId, runId, ...selection }),
    enabled: !!selection && context?.available !== false,
    retry: false,
  });
  const job = useQuery({
    queryKey: ["pulse-rerun-job", hostId, workspaceId, jobId],
    queryFn: () => status({ workspaceId, jobId: jobId! }),
    enabled: !!jobId,
    refetchInterval: 1000,
    retry: false,
  });
  const busy =
    pending || (!!jobId && (!job.data || job.data.status === "running"));
  const launch = async () => {
    if (launching.current || busy) return;
    launching.current = true;
    setPending(true);
    setJobId(undefined);
    setError("");
    try {
      const j = await start({ workspaceId, runId, ...selection });
      setJobId(j.id);
    } catch (e) {
      setError(String(e));
    } finally {
      launching.current = false;
      setPending(false);
    }
  };
  if (
    failedCount + flakyCount === 0 &&
    !selection &&
    !target &&
    !jobId &&
    !error
  )
    return null;
  return (
    <View style={{ gap: 6 }}>
      {context?.available === false ? (
        failedCount + flakyCount > 0 || selection ? (
          <Text
            style={{
              color: colors.foregroundMuted,
              fontSize: 12,
              lineHeight: 18,
            }}
          >
            Reruns unavailable · {context.reason}
          </Text>
        ) : null
      ) : (
        <ActionRow>
          {failedCount > 0 ? (
            <Action
              label="Review rerun failed tests"
              icon="RotateCw"
              outlined
              colors={colors}
              disabled={busy}
              selected={
                selection?.kind === "failed" &&
                !selection.testId &&
                !selection.fileId
              }
              onPress={() => {
                onPin?.();
                setSelection({ kind: "failed" });
              }}
            />
          ) : null}
          {flakyCount > 0 ? (
            <Action
              label="Review rerun flaky tests"
              icon="RotateCw"
              outlined
              colors={colors}
              disabled={busy}
              selected={
                selection?.kind === "flaky" &&
                !selection.testId &&
                !selection.fileId
              }
              onPress={() => {
                onPin?.();
                setSelection({ kind: "flaky" });
              }}
            />
          ) : null}
        </ActionRow>
      )}
      {selection && context?.available !== false ? (
        <View
          style={{
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 8,
            gap: 6,
          }}
        >
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>
            {selection.testId
              ? "Review test rerun"
              : selection.fileId
                ? "Review file rerun"
                : selection.kind === "flaky"
                  ? "Review flaky test rerun"
                  : "Review failed test rerun"}{" "}
            · source {runId.slice(0, 8)}
          </Text>
          {preview.isError ? (
            <Text style={{ color: colors.foreground }}>
              Preview unavailable: {String(preview.error)}
            </Text>
          ) : null}
          {preview.data ? (
            <>
              <Text style={{ color: colors.foreground }}>
                {preview.data.runner} {preview.data.runnerVersion} ·{" "}
                {preview.data.projectRoot}
              </Text>
              <Text style={{ color: colors.foregroundMuted }}>
                {preview.data.notice}
              </Text>
              {preview.data.configurationChanged ? (
                <Text style={{ color: colors.foreground }}>
                  Configuration changed since capture; current files will be
                  used. Review options before launch.
                </Text>
              ) : null}
              {preview.data.commands.map((c) => (
                <Text key={c.file} style={{ color: colors.foreground }}>
                  {basename(c.file)} · {c.scope} ·{" "}
                  {c.selectedTests ?? "unknown"} selected tests ·{" "}
                  {c.knownTests ?? "unknown"} captured in file
                  {c.args.length
                    ? "\nNative options: " + JSON.stringify(c.args)
                    : ""}
                </Text>
              ))}
              {preview.data.reason ? (
                <Text style={{ color: colors.foreground }}>
                  {preview.data.reason}
                </Text>
              ) : null}
              <ActionRow testID="pulse-rerun-review-actions">
                {preview.data.requiresFileFallback ? (
                  <Action
                    label="Review entire files instead"
                    icon="Files"
                    outlined
                    colors={colors}
                    disabled={busy}
                    onPress={() =>
                      setSelection({ ...selection, fileFallback: true })
                    }
                  />
                ) : null}
                {!preview.data.reason &&
                !preview.data.requiresFileFallback &&
                preview.data.commands.length ? (
                  <Action
                    label="Launch reviewed rerun"
                    icon="Play"
                    outlined
                    colors={colors}
                    disabled={busy}
                    onPress={() => {
                      void launch();
                    }}
                  />
                ) : null}
                <Action
                  label="Close rerun review"
                  icon="X"
                  outlined
                  colors={colors}
                  disabled={busy}
                  onPress={() => setSelection(undefined)}
                />
              </ActionRow>
            </>
          ) : (
            <Text style={{ color: colors.foregroundMuted }}>
              Reading original configuration…
            </Text>
          )}
        </View>
      ) : null}
      {error ? (
        <Text style={{ color: colors.statusDanger }}>{error}</Text>
      ) : null}
      {job.isError ? (
        <Text style={{ color: colors.foreground }}>
          Rerun status unavailable: {String(job.error)}
        </Text>
      ) : null}
      {job.isError ? (
        <View style={{ alignSelf: "flex-start" }}>
          <Action
            label="Dismiss unavailable rerun controls"
            icon="X"
            outlined
            colors={colors}
            onPress={() => setJobId(undefined)}
          />
        </View>
      ) : null}
      {job.data ? (
        <View style={{ gap: 4 }}>
          <Text style={{ color: colors.foreground }}>
            Rerun {job.data.status} · native exits:{" "}
            {job.data.exits.join(", ") || "pending"}
          </Text>
          {job.data.error ? (
            <Text style={{ color: colors.statusDanger }}>{job.data.error}</Text>
          ) : null}
          <ActionRow>
            {job.data.status === "running" ? (
              <Action
                label="Cancel this rerun"
                icon="Square"
                outlined
                colors={colors}
                onPress={() => {
                  void cancel({ workspaceId, jobId: jobId! })
                    .then(() => job.refetch())
                    .catch((e) => setError(String(e)));
                }}
              />
            ) : null}
            {job.data.runIds.map((id) => (
              <Action
                key={id}
                icon="ArrowUpRight"
                outlined
                label={`Open rerun ${id.slice(0, 8)}`}
                colors={colors}
                onPress={() => onRun(id)}
              />
            ))}
          </ActionRow>
        </View>
      ) : null}
    </View>
  );
}
