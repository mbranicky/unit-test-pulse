import { useState } from "react";
import { Text, View } from "react-native";
import { copyText } from "@getpaseo/plugin/client/react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { diagnostics } from "../shared/rpc";
import { Action, type Colors } from "./ui";
export function RunDiagnostics({
  workspaceId,
  hostId,
  runId,
  colors,
}: {
  workspaceId: string;
  hostId: string;
  runId: string;
  colors: Colors;
}) {
  const read = useRpc(diagnostics),
    q = useQuery({
      queryKey: ["pulse-run-diagnostics", hostId, workspaceId, runId],
      queryFn: () => read({ workspaceId, runId }),
    }),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      {q.isError ? (
        <Text style={{ color: colors.statusWarning }}>
          Run diagnostics unavailable. Check saved results and connection.
        </Text>
      ) : q.data ? (
        <>
          <Action
            outlined
            label="Copy diagnostics"
            icon="Copy"
            colors={colors}
            disabled={busy}
            onPress={() => {
              setBusy(true);
              setMessage("");
              void copyText(q.data.text)
                .then(() => setMessage("Diagnostics copied."))
                .catch(() =>
                  setMessage(
                    "Could not copy diagnostics. Select the text and use Copy.",
                  ),
                )
                .finally(() => setBusy(false));
            }}
          />
          {message ? (
            <Text style={{ color: colors.foreground }}>{message}</Text>
          ) : null}
          <Text
            selectable
            style={{
              color: colors.foreground,
              fontFamily: "monospace",
              fontSize: 12,
              lineHeight: 19,
            }}
          >
            {q.data.text}
          </Text>
        </>
      ) : (
        <Text style={{ color: colors.foregroundMuted }}>
          Reading run diagnostics…
        </Text>
      )}
    </View>
  );
}
