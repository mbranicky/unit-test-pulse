const globals = new Set([
  "test",
  "suite",
  "describe",
  "context",
  "it",
  "specify",
  "fit",
  "xit",
  "xtest",
  "before",
  "beforeEach",
  "after",
  "afterEach",
  "beforeAll",
  "afterAll",
  "expect",
  "assert",
  "vi",
  "jest",
  "mock",
  "spyOn",
  "pending",
  "fail",
]);

// Offsets refer to the displayed text. Keep the original bytes for Copy source.
export function highlight(source, load) {
  if (
    source.text.length > 128 * 1024 ||
    !/\.(?:[cm]?[jt]s|[jt]sx)$/i.test(source.file)
  )
    return source;
  try {
    const ts = load();
    const text = source.text.replace(/\r\n/g, "\n");
    const tree = ts.createSourceFile(
      source.file,
      text,
      ts.ScriptTarget.Latest,
      true,
    );
    if (tree.parseDiagnostics.length) return source;
    const K = ts.SyntaxKind;
    const spans = [];
    let cursor = 0;
    function classify(node) {
      const kind = node.kind;
      if (
        ts.isStringLiteralLike(node) ||
        ts.isTemplateLiteralToken(node) ||
        kind === K.RegularExpressionLiteral
      )
        return "string";
      if (ts.isNumericLiteral(node) || kind === K.BigIntLiteral)
        return "number";
      if (ts.isIdentifier(node)) {
        const parent = node.parent;
        if (globals.has(node.text)) return "test";
        if (
          ts.isTypeNode(parent) ||
          ts.isJsxOpeningLikeElement(parent) ||
          ts.isJsxClosingElement(parent)
        )
          return "type";
        const target =
          ts.isPropertyAccessExpression(parent) && parent.name === node
            ? parent
            : node;
        if (
          (target.parent?.expression === target &&
            ts.isCallExpression(target.parent)) ||
          (ts.isFunctionDeclaration(parent) && parent.name === node)
        )
          return "call";
      }
      if (kind >= K.FirstKeyword && kind <= K.LastKeyword)
        return ts.isTypeNode(node) ? "type" : "keyword";
    }
    function visit(node) {
      if (spans.length > 2500) return;
      if (node.kind > K.LastToken) {
        for (const child of node.getChildren(tree)) {
          if (!ts.isJSDoc(child)) visit(child);
        }
        return;
      }
      const start = node.getStart(tree);
      // Only scan trivia between parsed tokens, never strings or regex bodies.
      if (cursor < start) {
        const trivia = text.slice(cursor, start);
        for (const match of trivia.matchAll(/\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g)) {
          const from = cursor + match.index;
          spans.push([from, from + match[0].length, "comment"]);
          if (spans.length > 2500) return;
        }
      }
      const role = classify(node);
      if (role && node.end > start) spans.push([start, node.end, role]);
      cursor = node.end;
    }
    visit(tree);
    return spans.length && spans.length <= 2500 ? { ...source, spans } : source;
  } catch {
    // Highlighting is optional even when the compiler cannot be loaded.
    return source;
  }
}
