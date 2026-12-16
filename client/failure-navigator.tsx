import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { failures, type FailureTarget } from "../shared/rpc";
import { Action, type Colors, basename } from "./ui";
export function FailureNavigator({
  workspaceId,
  hostId,
  runId,
  search,
  fileId,
  colors,
  onNavigate,
  onSync,
}: {
  workspaceId: string;
  hostId: string;
  runId: string;
  search: string;
  fileId?: string;
  colors: Colors;
  onNavigate(t: FailureTarget): void;
  onSync?(t: FailureTarget | null): void;
}) {
  const read = useRpc(failures),
    [selected, setSelected] = useState<string>();
  const q = useQuery({
    queryKey: ["pulse-failures", hostId, workspaceId, runId, search, fileId],
    queryFn: () => read({ workspaceId, runId, search, fileId }),
    refetchInterval: 1500,
  });
  const targets = q.data?.targets || [],
    index = targets.findIndex((t) => t.id === selected),
    target = targets[index];
  useEffect(() => {
    if (selected) onSync?.(target || null);
  }, [selected, target?.id, target?.testOffset]);
  if (q.isError)
    return (
      <Text style={{ color: colors.foregroundMuted }}>
        Failure navigation unavailable. Check connection.
      </Text>
    );
  if (!targets.length && !selected) return null;
  const move = (i: number) => {
    const t = targets[i];
    if (t) {
      setSelected(t.id);
      onNavigate(t);
    }
  };
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: colors.foregroundMuted }}>
        Failure navigation · {fileId ? "selected file" : "all files"} in current
        search · includes file errors
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 4,
        }}
      >
        <Action
          label="Previous failure"
          icon="ChevronLeft"
          colors={colors}
          disabled={index <= 0}
          onPress={() => move(index - 1)}
        />
        <Text style={{ color: colors.foreground }}>
          {index < 0
            ? selected
              ? "Selected failure is no longer present"
              : `${targets.length} failures · none selected`
            : `Failure ${index + 1} of ${targets.length}`}
        </Text>
        <Action
          label="Next failure"
          icon="ChevronRight"
          colors={colors}
          disabled={!targets.length || index === targets.length - 1}
          onPress={() => move(index + 1)}
        />
      </View>
      {target ? (
        <Text style={{ color: colors.foreground }}>
          {target.kind === "file"
            ? "File error · "
            : target.kind === "run"
              ? "Run startup error · "
              : ""}
          {basename(target.file)} · {target.title}
        </Text>
      ) : null}
    </View>
  );
}
