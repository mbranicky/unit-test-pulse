import type { SourcePreviewData } from "../shared/rpc";
import { ReportControls } from "./report-controls";
import { TestHistory } from "./test-history";
import { ActivitySummary } from "./activity-summary";
import { serverClock } from "../shared/activity.mjs";
import { FailureNavigator } from "./failure-navigator";
import type { FailureTarget } from "../shared/rpc";
import { RerunControls } from "./rerun-controls";
import { RunComparison } from "./run-comparison";
import { BatchProgress } from "./batch-progress";
import { useEffect, useState, useRef, type ReactNode } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import {
  ScrollView,
  copyText,
  useToast,
} from "@getpaseo/plugin/client/react-native";
import {
  useRpc,
  type PluginWorkspacePanelProps,
} from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import {
  dashboard,
  diagnostics,
  specSource,
  FILE_PAGE_SIZE,
  TEST_PAGE_SIZE,
} from "../shared/rpc";
import {
  ActionRow,
  Action,
  ToolbarButton,
  Divider,
  StatusIcon,
  tone,
  live,
  basename,
} from "./ui";
import { AgentSetup } from "./setup";
import { RunSummary } from "./run-summary";
import { FileGroup } from "./file-group";
import { DetailModal } from "./detail-modal";
import { SourcePreview } from "./source-preview";
import { LogViewer } from "./log-viewer";
type Detail = {
  runId?: string;
  selection?: { testId?: string; fileId?: string };
  title: string;
  text?: string;
  source?: SourcePreviewData;
  testSource?: SourcePreviewData & {
    startLine: number;
    endLine: number;
  };
  sourceNotice?: string;
  sourceFile?: string;
  logs?: { runId: string; testId?: string; fileId?: string };
};
export function PulsePanel({
  theme,
  host,
  workspaceId,
  onRevealExport,
  layout,
  onSettings,
}: PluginWorkspacePanelProps & {
  onSettings(): void;
  onRevealExport(path: string): void;
}) {
  const colors = theme.colors,
    read = useRpc(dashboard),
    report = useRpc(diagnostics),
    source = useRpc(specSource),
    toast = useToast();
  const [selected, setSelected] = useState<string>(),
    [history, setHistory] = useState(false),
    [setup, setSetup] = useState(false),
    [filter, setFilter] = useState<"all" | "failed" | "flaky" | "skipped">(
      "all",
    ),
    [search, setSearch] = useState(""),
    [offset, setOffset] = useState(0),
    [fileId, setFileId] = useState<string>(),
    [now, setNow] = useState(Date.now()),
    [detail, setDetail] = useState<Detail | null>(null),
    [rerunTarget, setRerunTarget] = useState<{
      runId: string;
      selection: { testId?: string; fileId?: string };
    }>();
  const [navigationTarget, setNavigationTarget] = useState<FailureTarget>(),
    [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [expandedTests, setExpandedTests] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const viewedFileId = navigationTarget?.fileId ?? fileId,
    viewedOffset = navigationTarget ? navigationTarget.testOffset : offset;
  const query = useQuery({
    queryKey: [
      "unit-test-pulse",
      host.id,
      workspaceId,
      selected,
      filter,
      search,
      viewedOffset,
      viewedFileId,
    ],
    queryFn: () =>
      read({
        workspaceId,
        runId: selected,
        filter,
        search,
        offset: viewedOffset,
        fileId: viewedFileId,
      }),
    // Keep the search field mounted while a new result page is loading.
    // Never carry another host, workspace, or selected run into this panel.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === host.id &&
      previousQuery.queryKey[2] === workspaceId &&
      (previousQuery.queryKey[3] === selected ||
        (previousQuery.queryKey[3] === undefined &&
          previousData?.selectedId === selected))
        ? previousData
        : undefined,
    refetchInterval: 2000,
  });
  const detailRequest = useRef(0);
  // Pinning the currently displayed run for a toolbar dialog keeps its page.
  const pagingScope = JSON.stringify([
    filter,
    search,
    fileId,
    host.id,
    workspaceId,
    selected ?? query.data?.selectedId,
    query.data?.selectedId,
  ]);
  const previousPagingScope = useRef(pagingScope);
  useEffect(() => {
    if (previousPagingScope.current !== pagingScope) setOffset(0);
    previousPagingScope.current = pagingScope;
  }, [pagingScope]);
  useEffect(() => {
    setSelected(undefined);
    detailRequest.current++;
    setDetail(null);
    setRerunTarget(undefined);
    setFileId(undefined);
  }, [host.id, workspaceId]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(
    () => setNavigationTarget(undefined),
    [host.id, workspaceId, query.data?.selectedId, search, fileId],
  );
  const data = query.data,
    run = data?.runs.find((r) => r.id === data.selectedId);
  async function details(
    testId?: string,
    selectedFileId?: string,
    heading?: string,
    targetRunId?: string,
  ) {
    const requestedRunId = targetRunId ?? run?.id;
    if (!requestedRunId) return;
    const request = ++detailRequest.current;
    setDetail({
      title: heading ?? (testId ? "Test details" : "Details"),
      text: "Reading captured diagnostics…",
    });
    try {
      const result = await report({
        workspaceId,
        runId: requestedRunId,
        testId,
        fileId: selectedFileId,
      });
      if (request !== detailRequest.current) return;
      setDetail({
        title:
          heading ??
          (testId
            ? "Test details"
            : selectedFileId
              ? "File details"
              : "Run report"),
        runId: requestedRunId,
        selection: { testId, fileId: selectedFileId },
        text: result.text,
        testSource: result.source,
        sourceNotice: result.sourceNotice,
        sourceFile: result.sourceFile,
      });
    } catch (error) {
      if (request === detailRequest.current)
        setDetail({ title: "Details unavailable", text: String(error) });
    }
  }
  async function preview(file: string, targetRunId?: string) {
    const requestedRunId = targetRunId ?? run?.id;
    if (!requestedRunId) return;
    const request = ++detailRequest.current;
    setDetail({ title: basename(file), text: "Reading current source…" });
    try {
      const result = await source({ workspaceId, runId: requestedRunId, file });
      if (request !== detailRequest.current) return;
      setDetail({ title: basename(file), source: result });
    } catch (error) {
      if (request === detailRequest.current)
        setDetail({ title: "Source unavailable", text: String(error) });
    }
  }
  const openReportExecution = (id: string, testId?: string) => {
    setSelected(id);
    setOffset(0);
    setFileId(undefined);
    setSearch("");
    setFilter("all");
    setNavigationTarget(undefined);
    void details(testId, undefined, undefined, id);
  };
  const revealExport = onRevealExport;
  const files = run?.files || [];
  const pageSize = viewedFileId ? TEST_PAGE_SIZE : FILE_PAGE_SIZE;
  const renderDetailActions = (historyAction?: ReactNode) => (
    <ActionRow testID="pulse-detail-actions">
      {detail?.selection &&
      (detail.selection.testId || detail.selection.fileId) ? (
        <Action
          label={
            detail.selection.testId
              ? "Review rerun this test"
              : "Review rerun this file"
          }
          icon="RotateCw"
          outlined
          colors={colors}
          onPress={() => {
            const sourceId = detail.runId ?? run?.id;
            if (!sourceId || !detail.selection) return;
            setSelected(sourceId);
            setRerunTarget({
              runId: sourceId,
              selection: detail.selection,
            });
            setDetail(null);
          }}
        />
      ) : null}
      {historyAction}
      <Action
        label="Copy report"
        icon="Copy"
        outlined
        colors={colors}
        onPress={() => {
          void copyText(detail?.text || "")
            .then(() => toast.show("Report copied"))
            .catch(() => toast.error("Could not copy the report."));
        }}
      />
    </ActionRow>
  );
  return (
    <View
      testID="pulse-panel"
      style={{ flex: 1, backgroundColor: colors.surface0 }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          paddingHorizontal: 8,
          zIndex: 1,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Action
          label="Recent runs"
          icon="History"
          colors={colors}
          selected={history}
          onPress={() => setHistory((v) => !v)}
        />
        <View
          testID="pulse-run-toolbar"
          style={{
            flexDirection: "row",
            marginLeft: "auto",
            alignItems: "center",
          }}
        >
          {run ? (
            <>
              <RunComparison
                key={`compare:${run.id}`}
                workspaceId={workspaceId}
                hostId={host.id}
                runId={run.id}
                colors={colors}
                onOpen={() => setSelected((previous) => previous ?? run.id)}
                onTest={(id, sourceRunId) => {
                  void details(id, undefined, undefined, sourceRunId);
                }}
                onLogs={(id, sourceRunId) =>
                  setDetail({
                    title: "Test logs",
                    logs: { runId: sourceRunId ?? run.id, testId: id },
                  })
                }
              />
              <ReportControls
                key={`run-report:${run.id}`}
                workspaceId={workspaceId}
                hostId={host.id}
                runId={run.id}
                toolbar
                onOpen={() => setSelected((previous) => previous ?? run.id)}
                colors={colors}
                onExecution={openReportExecution}
                onSaved={revealExport}
              />
            </>
          ) : null}
          <ToolbarButton
            label="Settings"
            icon="Settings"
            colors={colors}
            onPress={onSettings}
          />
          <ToolbarButton
            label="Agent setup"
            icon="Bot"
            colors={colors}
            selected={setup}
            onPress={() => setSetup((v) => !v)}
          />
          <ToolbarButton
            label="Refresh runs"
            icon="RefreshCw"
            colors={colors}
            onPress={() => {
              void query.refetch();
            }}
          />
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: layout.compact ? 12 : 16, gap: 20 }}
      >
        <AgentSetup colors={colors} hostId={host.id} expanded={setup} />
        {history && data ? (
          <View style={{ gap: 4 }}>
            <Text
              style={{
                color: colors.foregroundMuted,
                fontSize: 11,
                marginBottom: 4,
              }}
            >
              RECENT RUNS
            </Text>
            {data.runs.map((item) => (
              <Pressable
                key={item.id}
                testID={`pulse-history-${item.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: item.id === run?.id }}
                onPress={() => {
                  setSelected(item.id);
                  setHistory(false);
                  setFileId(undefined);
                }}
                style={({ pressed }) => ({
                  minHeight: 44,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 8,
                  borderRadius: 6,
                  backgroundColor:
                    item.id === run?.id || pressed
                      ? colors.surface1
                      : "transparent",
                })}
              >
                <StatusIcon
                  status={item.status}
                  size={14}
                  color={tone(item.status, colors)}
                />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    numberOfLines={1}
                    style={{ color: colors.foreground, fontSize: 12 }}
                  >
                    {basename(item.projectRoot)}
                  </Text>
                  <Text style={{ color: colors.foregroundMuted, fontSize: 10 }}>
                    {item.runner} · {item.mode} · {item.status}
                  </Text>
                </View>
                <Text
                  style={{
                    color: colors.foregroundMuted,
                    fontSize: 10,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {new Date(item.startedAt || item.updatedAt).toLocaleString(
                    undefined,
                    {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    },
                  )}
                </Text>
              </Pressable>
            ))}
            {selected ? (
              <Action
                outlined
                icon="ArrowDownToLine"
                label="Follow latest run"
                colors={colors}
                onPress={() => {
                  setSelected(undefined);
                  setHistory(false);
                  setFileId(undefined);
                }}
              />
            ) : null}
            <Divider colors={colors} />
          </View>
        ) : null}
        {query.error ? (
          <Text selectable style={{ color: colors.statusDanger, fontSize: 12 }}>
            {query.error.message}
          </Text>
        ) : null}
        {data?.notices.map((n, i) => (
          <Text
            key={i}
            selectable
            style={{ color: colors.statusWarning, fontSize: 12 }}
          >
            {n}
          </Text>
        ))}
        <BatchProgress
          workspaceId={workspaceId}
          hostId={host.id}
          colors={colors}
          onExecution={openReportExecution}
          onSaved={revealExport}
          onRun={(id) => {
            setSelected(id);
            setOffset(0);
            setFileId(undefined);
            setSearch("");
            setFilter("all");
          }}
        />
        {run ? (
          <>
            <RunSummary run={run} colors={colors} now={now} />
            <ActivitySummary
              key={`activity:${run.id}`}
              run={{ ...run, files: data?.activeFiles ?? run.files }}
              now={serverClock(now, data?.serverNow, query.dataUpdatedAt)}
              connected={!query.isError}
              colors={colors}
            />

            <FailureNavigator
              key={`failures:${run.id}:${search}:${fileId || ""}`}
              workspaceId={workspaceId}
              hostId={host.id}
              runId={run.id}
              fileId={fileId}
              search={search}
              colors={colors}
              onSync={(t) => {
                setNavigationTarget((previous) =>
                  !previous
                    ? previous
                    : !t
                      ? undefined
                      : previous.id === t.id &&
                          previous.testOffset !== t.testOffset
                        ? t
                        : previous,
                );
              }}
              onNavigate={(t) => {
                setSelected((previous) => previous ?? run.id);
                setFilter("failed");
                setNavigationTarget(t);
                void details(
                  t.testId ?? undefined,
                  t.kind === "file" ? (t.fileId ?? undefined) : undefined,
                  t.kind === "test"
                    ? `Failure · ${t.title}`
                    : `${t.title} · ${basename(t.file)}`,
                );
              }}
            />
            {run.rerunOf ? (
              <Action
                outlined
                icon="ArrowUpLeft"
                label={`Open source run ${run.rerunOf.slice(0, 8)}`}
                colors={colors}
                onPress={() => setSelected(run.rerunOf!)}
              />
            ) : null}
            <RerunControls
              key={`rerun:${run.id}`}
              runId={run.id}
              workspaceId={workspaceId}
              hostId={host.id}
              colors={colors}
              failedCount={run.failed}
              flakyCount={run.flaky}
              context={run.rerunContext}
              target={
                rerunTarget?.runId === run.id
                  ? rerunTarget.selection
                  : undefined
              }
              onTargetConsumed={() => setRerunTarget(undefined)}
              initialJobId={
                !run.endedAt && live(run) && run.rerunJob
                  ? run.rerunJob
                  : undefined
              }
              onPin={() => setSelected((previous) => previous ?? run.id)}
              onRun={(id) => {
                setRerunTarget(undefined);
                setSelected(id);
                setFilter("all");
                setSearch("");
                setOffset(0);
                setFileId(undefined);
              }}
            />
            {run.notices.map((n, i) => (
              <Text
                key={i}
                selectable
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 11,
                  lineHeight: 17,
                }}
              >
                {n}
              </Text>
            ))}
            {run.errors.map((e, i) => (
              <Text
                key={i}
                selectable
                style={{ color: colors.statusDanger, fontSize: 12 }}
              >
                {e.message}
              </Text>
            ))}
            <Divider colors={colors} />
            <View style={{ gap: 10 }}>
              <ActionRow>
                <Text
                  style={{
                    flexGrow: 1,
                    flexShrink: 0,
                    color: colors.foreground,
                    fontSize: 14,
                    fontWeight: "600",
                  }}
                >
                  Test files
                </Text>
                <View style={{ maxWidth: "100%", flexShrink: 0 }}>
                  <ScrollView
                    horizontal
                    style={{ flexGrow: 0 }}
                    contentContainerStyle={{ flexDirection: "row", gap: 2 }}
                  >
                    {(["all", "failed", "flaky", "skipped"] as const).map(
                      (value) => (
                        <Action
                          key={value}
                          label={
                            value === "skipped"
                              ? "Skipped / Todo"
                              : value[0].toUpperCase() + value.slice(1)
                          }
                          colors={colors}
                          badge={
                            value !== "all" &&
                            (query.data?.categoryCounts[value] ?? 0) > 0
                              ? query.data?.categoryCounts[value]
                              : undefined
                          }
                          badgeNotice={
                            query.data?.categoryCounts.complete
                              ? undefined
                              : "captured so far; collection incomplete"
                          }
                          selected={filter === value}
                          onPress={() => {
                            setNavigationTarget(undefined);
                            setFilter(value);
                          }}
                        />
                      ),
                    )}
                  </ScrollView>
                </View>
              </ActionRow>
              {query.data && !query.data.categoryCounts.complete ? (
                <Text style={{ color: colors.foregroundMuted, fontSize: 11 }}>
                  * Captured so far · collection incomplete
                </Text>
              ) : null}
              <TextInput
                accessibilityLabel="Search tests and files"
                placeholder="Search tests and files"
                placeholderTextColor={colors.foregroundMuted}
                value={search}
                onChangeText={setSearch}
                style={{
                  minHeight: 40,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 6,
                  paddingHorizontal: 10,
                  color: colors.foreground,
                  backgroundColor: colors.surface1,
                }}
              />
              {viewedFileId || navigationTarget ? (
                <Action
                  outlined
                  label="Show all files"
                  icon="ArrowLeft"
                  colors={colors}
                  onPress={() => {
                    setNavigationTarget(undefined);
                    setFileId(undefined);
                  }}
                />
              ) : null}
              {files.map((file) => (
                <FileGroup
                  key={`${run.id}:${file.id}`}
                  file={file}
                  tests={run.tests.filter((t) => t.fileId === file.id)}
                  expanded={
                    navigationTarget?.fileId === file.id
                      ? true
                      : expandedFiles[`${run.id}:${file.id}`]
                  }
                  focusedTestId={
                    navigationTarget?.fileId === file.id
                      ? (navigationTarget.testId ?? undefined)
                      : undefined
                  }
                  onExpandedChange={(open) => {
                    setExpandedFiles((previous) => ({
                      ...previous,
                      [`${run.id}:${file.id}`]: open,
                    }));
                    if (!open && navigationTarget?.fileId === file.id)
                      setNavigationTarget(undefined);
                  }}
                  testExpansion={expandedTests[run.id]}
                  onTestExpansionChange={(id, open) => {
                    setExpandedTests((previous) => ({
                      ...previous,
                      [run.id]: { ...previous[run.id], [id]: open },
                    }));
                    if (!open && navigationTarget?.testId === id)
                      setNavigationTarget(undefined);
                  }}
                  root={run.projectRoot}
                  colors={colors}
                  onSource={() => {
                    void preview(file.file);
                  }}
                  onDetails={() => {
                    void details(undefined, file.id);
                  }}
                  onTest={(test) => {
                    void details(test.id);
                  }}
                  onLogs={(test) =>
                    setDetail({
                      title: test
                        ? `Logs · ${test.title}`
                        : `Logs · ${basename(file.file)}`,
                      logs: {
                        runId: run.id,
                        ...(test ? { testId: test.id } : { fileId: file.id }),
                      },
                    })
                  }
                  onLoad={() => {
                    setNavigationTarget(undefined);
                    setFileId(file.id);
                    setFilter("all");
                    setSearch("");
                    setOffset(0);
                  }}
                />
              ))}
              {!files.length ? (
                <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                  {live(run)
                    ? "Waiting for test collection…"
                    : "No matching test files."}
                </Text>
              ) : null}
            </View>
            <ActionRow>
              <Text style={{ color: colors.foregroundMuted, fontSize: 11 }}>
                {navigationTarget
                  ? "Focused failure · use failure navigation or Show all files"
                  : `${fileId ? data?.matching || 0 : data?.matchingFiles || 0} matching ${fileId ? "tests" : "files"} · page ${Math.floor(offset / pageSize) + 1}`}
              </Text>
              {!navigationTarget && offset > 0 ? (
                <Action
                  outlined
                  icon="ChevronLeft"
                  label="Previous"
                  colors={colors}
                  onPress={() => setOffset(Math.max(0, offset - pageSize))}
                />
              ) : null}
              {!navigationTarget &&
              data?.next !== null &&
              data?.next !== undefined ? (
                <Action
                  outlined
                  icon="ChevronRight"
                  label="Next"
                  colors={colors}
                  onPress={() => setOffset(data.next || 0)}
                />
              ) : null}
            </ActionRow>
          </>
        ) : (
          <View style={{ gap: 12 }}>
            <Text
              style={{
                color: colors.foreground,
                fontSize: 18,
                fontWeight: "600",
              }}
            >
              {query.isLoading
                ? "Loading test runs…"
                : "Ready to follow your unit tests"}
            </Text>
            <Text
              style={{
                color: colors.foregroundMuted,
                fontSize: 13,
                lineHeight: 20,
              }}
            >
              Use the Unit Test Pulse skill to run Vitest, Jest, Mocha, Bun,
              Jasmine, or Node.js tests with your project’s usual environment
              and test selection. Results, stacks, and captured logs will appear
              here.
            </Text>
            {data?.helper ? (
              <Text
                selectable
                style={{
                  color: colors.foregroundMuted,
                  fontSize: 11,
                  lineHeight: 18,
                  fontFamily: "monospace",
                }}
              >
                node {data.helper} doctor --project /absolute/project/path
              </Text>
            ) : null}
          </View>
        )}
      </ScrollView>
      <DetailModal
        title={detail?.title || "Details"}
        open={!!detail}
        wide
        colors={colors}
        close={() => {
          detailRequest.current++;
          setDetail(null);
        }}
      >
        {detail?.logs ? (
          <LogViewer
            key={`${detail.logs.runId}:${detail.logs.testId || detail.logs.fileId || "run"}`}
            workspaceId={workspaceId}
            hostId={host.id}
            {...detail.logs}
            colors={colors}
          />
        ) : detail?.source ? (
          <SourcePreview {...detail.source} colors={colors} />
        ) : (
          <View style={{ gap: 12 }}>
            {detail?.testSource || detail?.sourceNotice ? (
              <View style={{ gap: 12 }}>
                <Text
                  style={{
                    color: colors.foreground,
                    fontSize: 14,
                    fontWeight: "600",
                  }}
                >
                  Test source
                </Text>
                {detail.testSource ? (
                  <SourcePreview
                    {...detail.testSource}
                    colors={colors}
                    onOpenFile={
                      detail.sourceFile
                        ? () => {
                            void preview(detail.sourceFile!, detail.runId);
                          }
                        : undefined
                    }
                  />
                ) : (
                  <Text
                    style={{
                      color: colors.foregroundMuted,
                      fontSize: 12,
                      lineHeight: 19,
                    }}
                  >
                    {detail.sourceNotice}
                  </Text>
                )}
                {detail.sourceFile && !detail.testSource ? (
                  <View style={{ alignSelf: "flex-start" }}>
                    <Action
                      outlined
                      label="Open full file"
                      icon="FileCode"
                      colors={colors}
                      onPress={() => {
                        void preview(detail.sourceFile!, detail.runId);
                      }}
                    />
                  </View>
                ) : null}
                <Divider colors={colors} />
              </View>
            ) : null}
            {detail?.selection?.testId && run ? (
              <TestHistory
                key={`history:${detail.runId}:${detail.selection.testId}`}
                renderActions={renderDetailActions}
                workspaceId={workspaceId}
                hostId={host.id}
                runId={detail.runId ?? run.id}
                testId={detail.selection.testId}
                colors={colors}
                onExecution={(id, testId) => {
                  setSelected(id);
                  setOffset(0);
                  setFileId(undefined);
                  setNavigationTarget(undefined);
                  void details(testId, undefined, "Test details", id);
                }}
              />
            ) : (
              renderDetailActions()
            )}
            <Text
              selectable
              style={{
                color: colors.foreground,
                fontFamily: "monospace",
                fontSize: 12,
                lineHeight: 19,
              }}
            >
              {detail?.text}
            </Text>
          </View>
        )}
      </DetailModal>
    </View>
  );
}
