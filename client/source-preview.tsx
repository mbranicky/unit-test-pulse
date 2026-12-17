import { useMemo, type ReactNode } from "react";
import type { SourcePreviewData } from "../shared/rpc";
import { Text, View } from "react-native";
import {
  ScrollView,
  copyText,
  useToast,
} from "@getpaseo/plugin/client/react-native";
import { ActionRow, Action, type Colors } from "./ui";

export function SourcePreview({
  file,
  text,
  spans,
  colors,
  startLine = 1,
  endLine,
  onOpenFile,
}: SourcePreviewData & {
  colors: Colors;
  startLine?: number;
  endLine?: number;
  onOpenFile?(): void;
}) {
  const toast = useToast();
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const code = useMemo(() => {
    const value = text.replace(/\r\n/g, "\n");
    if (!spans?.length) return value;
    const palette = {
      keyword: colors.accent,
      type: colors.accent,
      call: colors.statusWarning,
      test: colors.accent,
      string: colors.statusSuccess,
      number: colors.statusWarning,
      comment: colors.foregroundMuted,
    };
    const pieces: ReactNode[] = [];
    let offset = 0;
    for (const [start, end, role] of spans) {
      if (start < offset || start >= end || end > value.length) return value;
      if (start > offset) pieces.push(value.slice(offset, start));
      pieces.push(
        <Text
          key={start}
          style={{
            color: palette[role],
            fontWeight: role === "test" ? "600" : "400",
            fontStyle: role === "comment" ? "italic" : "normal",
          }}
        >
          {value.slice(start, end)}
        </Text>,
      );
      offset = end;
    }
    pieces.push(value.slice(offset));
    return pieces;
  }, [text, spans, colors]);
  return (
    <View style={{ gap: 12 }}>
      <Text
        selectable
        style={{ color: colors.foregroundMuted, fontSize: 11, lineHeight: 17 }}
      >
        {file}
        {endLine ? `:${startLine}–${endLine}` : ""}
        {"\n"}Read-only · current file contents
      </Text>
      <ActionRow>
        <Action
          outlined
          label="Copy source"
          icon="Copy"
          colors={colors}
          onPress={() => {
            void copyText(text)
              .then(() => toast.show("Source copied"))
              .catch(() =>
                toast.error(
                  "Could not copy the source. Select the text to copy it.",
                ),
              );
          }}
        />
        {onOpenFile ? (
          <Action
            label="Open full file"
            icon="FileCode"
            outlined
            colors={colors}
            onPress={onOpenFile}
          />
        ) : null}
      </ActionRow>
      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ alignItems: "flex-start", gap: 16 }}
      >
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            color: colors.foregroundMuted,
            fontFamily: "monospace",
            fontSize: 12,
            lineHeight: 19,
            textAlign: "right",
          }}
        >
          {lines.map((_, index) => index + startLine).join("\n")}
        </Text>
        <Text
          selectable
          style={{
            color: colors.foreground,
            fontFamily: "monospace",
            fontSize: 12,
            lineHeight: 19,
          }}
        >
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}
