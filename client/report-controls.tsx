import { LogViewer } from "./log-viewer";
import { RunDiagnostics } from "./run-diagnostics";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  TextInput,
  ScrollView,
  copyText,
} from "@getpaseo/plugin/client/react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { batchReport, saveBatchReport } from "../shared/rpc";
import { Action, ToolbarButton, basename, type Colors } from "./ui";
import { DetailModal } from "./detail-modal";
export function ReportControls({
  workspaceId,
  hostId,
  batchId,
  runId,
  colors,
  toolbar = false,
  onExecution,
  onSaved,
  onOpen,
}: {
  workspaceId: string;
  hostId: string;
  batchId?: string;
  runId?: string;
  colors: Colors;
  toolbar?: boolean;
  onExecution(runId: string, testId?: string): void;
  onSaved(path: string): void;
  onOpen?(): void;
}) {
  const [tab, setTab] = useState<"report" | "output" | "diagnostics">("report");
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState(false),
    [includeLogs, setLogs] = useState(false),
    [folder, setFolder] = useState("unit-test-pulse-reports"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [saved, setSaved] = useState<string>(),
    lock = useRef(false),
    read = useRpc(batchReport),
    save = useRpc(saveBatchReport),
    input = { workspaceId, batchId, runId, includeLogs };
  const q = useQuery({
    queryKey: [
      "pulse-report",
      hostId,
      workspaceId,
      batchId,
      runId,
      includeLogs,
    ],
    queryFn: () => read(input),
    enabled: open && (!toolbar || tab === "report"),
  });
  const d = q.data;
  async function perform(
    kind: "copy-markdown" | "copy-json" | "save-markdown" | "save-json",
  ) {
    if (lock.current || !d || q.isError) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (kind.startsWith("copy")) {
        await copyText(kind === "copy-json" ? d.json : d.markdown);
        setMessage(
          kind === "copy-json"
            ? "JSON report copied."
            : "Markdown report copied.",
        );
      } else {
        const result = await save({
          ...input,
          folder,
          format: kind === "save-json" ? "json" : "markdown",
        });
        setSaved(result.path);
        setMessage(`Report saved on this host: ${result.path}`);
      }
    } catch (e) {
      setError(
        `Could not ${kind.startsWith("copy") ? "copy" : "save"} report: ${String(e)}`,
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {toolbar ? (
        <ToolbarButton
          label="Run details"
          icon="FileText"
          colors={colors}
          selected={open}
          onPress={() => {
            onOpen?.();
            setOpen(true);
          }}
        />
      ) : (
        <Action
          label={batchId ? "Batch report" : "Export run report"}
          icon="FileText"
          colors={colors}
          onPress={() => setOpen(true)}
        />
      )}
      <DetailModal
        title={
          toolbar
            ? "Run details"
            : batchId
              ? "Batch report"
              : "Run report export"
        }
        open={open}
        wide
        close={() => {
          if (!busy) setOpen(false);
        }}
        colors={colors}
      >
        <View style={{ gap: 10 }}>
          {toolbar ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              {(
                [
                  ["output", "Output"],
                  ["diagnostics", "Diagnostics"],
                  ["report", "Report & export"],
                ] as const
              ).map(([id, label]) => (
                <Action
                  key={id}
                  label={label}
                  colors={colors}
                  selected={tab === id}
                  disabled={busy}
                  onPress={() => setTab(id)}
                />
              ))}
            </View>
          ) : null}
          {toolbar && tab !== "report" ? (
            open && runId ? (
              tab === "output" ? (
                <LogViewer
                  workspaceId={workspaceId}
                  hostId={hostId}
                  runId={runId}
                  colors={colors}
                />
              ) : (
                <RunDiagnostics
                  workspaceId={workspaceId}
                  hostId={hostId}
                  runId={runId}
                  colors={colors}
                />
              )
            ) : null
          ) : (
            <>
              {q.isError ? (
                <Text style={{ color: colors.statusWarning }}>
                  Report unavailable. Check saved results and connection.
                </Text>
              ) : null}
              {d ? (
                <View testID="pulse-report-summary" style={{ gap: 10 }}>
                  <Text style={{ color: colors.foreground, fontWeight: "600" }}>
                    Report scope: {d.scope} · {d.status}
                  </Text>
                  <Text style={{ color: colors.foreground }}>
                    Verification: {d.summary.verification}
                  </Text>
                  <Text style={{ color: colors.foreground }}>
                    {d.summary.suites}
                  </Text>
                  <Text style={{ color: colors.foreground }}>
                    {d.summary.tests}
                  </Text>
                  <Text style={{ color: colors.foregroundMuted }}>
                    {d.summary.diagnostics}
                  </Text>
                  <Text style={{ color: colors.foregroundMuted }}>
                    {d.summary.timing}. Wall time includes waiting; summed
                    native durations are separate.
                  </Text>
                  <Text style={{ color: colors.foregroundMuted }}>
                    Snapshot: {new Date(d.generatedAt).toLocaleString()}. Covers
                    the complete selected scope, independent of file filters and
                    pages.
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                  >
                    <Action
                      label="Refresh report"
                      icon="RefreshCw"
                      outlined
                      colors={colors}
                      disabled={busy || q.isFetching}
                      onPress={() => {
                        setMessage("");
                        void q.refetch();
                      }}
                    />
                    <Action
                      label={
                        includeLogs
                          ? "Omit captured logs"
                          : "Include captured logs"
                      }
                      icon={includeLogs ? "Check" : "Logs"}
                      outlined
                      selected={includeLogs}
                      colors={colors}
                      disabled={busy}
                      onPress={() => {
                        setLogs(!includeLogs);
                        setMessage("");
                        setError("");
                        setSaved(undefined);
                      }}
                    />
                  </View>
                  <Text style={{ color: colors.foregroundMuted }}>
                    Logs are optional and may contain sensitive data. Copy/save
                    acts only on your request and never shares externally.
                  </Text>
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                  >
                    {(
                      [
                        "copy-markdown",
                        "copy-json",
                        "save-markdown",
                        "save-json",
                      ] as const
                    ).map((kind) => (
                      <Action
                        key={kind}
                        icon={kind.startsWith("copy") ? "Copy" : "Save"}
                        outlined
                        label={
                          {
                            "copy-markdown": "Copy Markdown",
                            "copy-json": "Copy JSON",
                            "save-markdown": "Save Markdown on host",
                            "save-json": "Save JSON on host",
                          }[kind]
                        }
                        colors={colors}
                        disabled={busy || q.isFetching || q.isError}
                        onPress={() => void perform(kind)}
                      />
                    ))}
                  </View>
                  <Text style={{ color: colors.foregroundMuted }}>
                    Save destination on the selected daemon host, relative to
                    this workspace:
                  </Text>
                  <TextInput
                    accessibilityLabel="Report export folder"
                    value={folder}
                    editable={!busy}
                    onChangeText={setFolder}
                    style={{
                      color: colors.foreground,
                      borderColor: colors.border,
                      borderWidth: 1,
                      borderRadius: 6,
                      padding: 8,
                    }}
                  />
                  <Text style={{ color: colors.foregroundMuted }}>
                    To download to this device, save first, then reveal the file
                    and use Paseo's Download action. Saving inside a Git
                    worktree may add untracked files.
                  </Text>
                  {busy ? (
                    <Text style={{ color: colors.foreground }}>
                      Export in progress…
                    </Text>
                  ) : null}
                  {message ? (
                    <Text selectable style={{ color: colors.foreground }}>
                      {message}
                    </Text>
                  ) : null}
                  {error ? (
                    <Text selectable style={{ color: colors.statusWarning }}>
                      {error}
                    </Text>
                  ) : null}
                  {saved ? (
                    <Action
                      label="Show export in Files (Download)"
                      icon="FolderOpen"
                      outlined
                      colors={colors}
                      onPress={() => {
                        try {
                          onSaved(saved);
                          setOpen(false);
                        } catch (e) {
                          setError(
                            `Report saved; could not open Files: ${String(e)}`,
                          );
                        }
                      }}
                    />
                  ) : null}
                  {d.links.length ? (
                    <ScrollView
                      style={{ maxHeight: 180 }}
                      contentContainerStyle={{
                        gap: 4,
                        alignItems: "flex-start",
                      }}
                    >
                      <Text
                        style={{ color: colors.foreground, fontWeight: "600" }}
                      >
                        Source diagnostics (up to 100)
                      </Text>
                      {d.links.map((link, i) => (
                        <Action
                          key={`${link.runId}:${link.testId}:${i}`}
                          icon="FileText"
                          outlined
                          label={`Inspect ${link.kind}: ${basename(link.file)} · ${link.title} · ${link.runId.slice(0, 8)}`}
                          colors={colors}
                          onPress={() => {
                            setOpen(false);
                            onExecution(link.runId, link.testId ?? undefined);
                          }}
                        />
                      ))}
                    </ScrollView>
                  ) : null}
                  <View style={{ alignItems: "flex-start" }}>
                    <Action
                      icon={preview ? "ChevronUp" : "ChevronDown"}
                      outlined
                      label={
                        preview
                          ? "Hide Markdown preview"
                          : "Show Markdown preview"
                      }
                      colors={colors}
                      onPress={() => setPreview(!preview)}
                    />
                  </View>
                  {preview ? (
                    <Text
                      selectable
                      style={{
                        color: colors.foreground,
                        fontFamily: "monospace",
                        fontSize: 12,
                        lineHeight: 19,
                      }}
                    >
                      {d.markdown}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={{ color: colors.foregroundMuted }}>
                  Reading report…
                </Text>
              )}
            </>
          )}
        </View>
      </DetailModal>
    </>
  );
}
