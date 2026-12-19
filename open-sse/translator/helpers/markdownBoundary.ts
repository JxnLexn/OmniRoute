/**
 * Markdown boundary buffering for streaming text deltas.
 *
 * Upstream SSE chunks can split in the middle of Markdown tokens such as
 * fenced code blocks (```language) or bold markers (**). Emitting those
 * partial tokens as separate text_delta events causes clients to render the
 * stream with broken Markdown until the next delta arrives.
 *
 * This helper identifies a trailing suffix that is an *incomplete* Markdown
 * boundary token and defers it to the next chunk so the token is emitted in
 * one piece.
 *
 * Rules (held suffixes are bounded by MAX_HOLD_CHARS):
 *   - 1-2 trailing backticks in an "opener" context (start, whitespace, or
 *     punctuation before the run) are held.
 *   - Three trailing backticks followed by a non-empty fence info string are
 *     held; plain "```" is emitted so a closing fence is not accidentally
 *     merged with following text.
 *   - One to three trailing asterisks in an opener context are held. We never
 *     hold when preceded by an alphanumeric character (which indicates a
 *     closing delimiter).
 */

const MAX_HOLD_CHARS = 32;

function isOpenerContext(text: string, suffixStart: number): boolean {
  if (suffixStart <= 0) return true;
  const prev = text[suffixStart - 1];
  // Alphanumeric preceding characters usually mean the delimiter is closing
  // (e.g. "`code`" or "**bold**"), so do not hold those suffixes.
  return !/[A-Za-z0-9_]/.test(prev);
}

type ScanState = {
  openRun: number;
  backslashes: number;
  fenceRun: number;
  fenceOpening: boolean;
  fenceClosingRun: number;
  lineIndent: number;
};

function backtickEnd(text: string, index: number): number {
  let end = index + 1;
  while (text[end] === "`") end++;
  return end;
}

function isLineBreak(char: string): boolean {
  return char === "\n" || char === "\r";
}

// A line indent of -1 marks a delimiter run that may continue in the next chunk.
function scanFenceOpening(state: ScanState, text: string, index: number): number {
  const char = text[index];
  if (isLineBreak(char)) {
    state.fenceOpening = false;
    state.lineIndent = 0;
  } else if (char === "`" && state.lineIndent === -1) {
    const end = backtickEnd(text, index);
    state.fenceRun += end - index;
    return end;
  } else if (char === "`") {
    // A backtick in the info string invalidates the fence. Reprocess it as inline code.
    state.openRun = state.fenceRun;
    state.fenceRun = 0;
    state.fenceOpening = false;
    return index;
  } else state.lineIndent = 4;
  return index + 1;
}

function scanFenceClosing(state: ScanState, text: string, index: number): number {
  const char = text[index];
  if (isLineBreak(char)) {
    state.fenceRun = 0;
    state.fenceClosingRun = 0;
    state.lineIndent = 0;
  } else if (char === "`" && state.lineIndent === -1) {
    const end = backtickEnd(text, index);
    state.fenceClosingRun += end - index;
    return end;
  } else {
    if (char !== " " && char !== "\t") state.fenceClosingRun = 0;
    state.lineIndent = 4;
  }
  return index + 1;
}

function nextIndent(char: string, indent: number): number {
  if (isLineBreak(char)) return 0;
  if (char === " " && indent < 4) return indent + 1;
  return 4;
}

function scanFenceBody(state: ScanState, text: string, index: number): number {
  const char = text[index];
  if (char === "`" && state.lineIndent <= 3) {
    const end = backtickEnd(text, index);
    const length = end - index;
    if (length >= state.fenceRun) {
      state.fenceClosingRun = length;
      state.lineIndent = -1;
    } else state.lineIndent = 4;
    return end;
  }
  state.lineIndent = nextIndent(char, state.lineIndent);
  return index + 1;
}

function scanInline(state: ScanState, text: string, index: number): number {
  const char = text[index];
  if (char !== "`") {
    state.lineIndent = nextIndent(char, state.lineIndent);
    if (state.openRun === 0) state.backslashes = char === "\\" ? state.backslashes + 1 : 0;
    return index + 1;
  }
  if (state.openRun === 0 && state.backslashes % 2 === 1) {
    state.backslashes = 0;
    state.lineIndent = 4;
    return index + 1;
  }
  const end = backtickEnd(text, index);
  const length = end - index;
  if (state.openRun === 0 && length >= 3 && state.lineIndent <= 3) {
    state.fenceRun = length;
    state.fenceOpening = true;
    state.lineIndent = -1;
  } else {
    if (state.openRun === 0) state.openRun = length;
    else if (state.openRun === length) state.openRun = 0;
    state.lineIndent = 4;
  }
  state.backslashes = 0;
  return end;
}

function scanBacktickState(
  text: string,
  initialRun: number,
  initialTrailingBackslash: boolean,
  initialFenceRun: number,
  initialFenceOpening: boolean,
  initialFenceClosingRun: number,
  initialLineIndent: number
): {
  backtickRun: number;
  trailingBackslash: boolean;
  fenceRun: number;
  fenceOpening: boolean;
  fenceClosingRun: number;
  lineIndent: number;
} {
  const state: ScanState = {
    openRun: initialRun,
    backslashes: initialRun === 0 && initialFenceRun === 0 && initialTrailingBackslash ? 1 : 0,
    fenceRun: initialFenceRun,
    fenceOpening: initialFenceOpening,
    fenceClosingRun: initialFenceClosingRun,
    lineIndent: initialLineIndent,
  };
  let index = 0;
  while (index < text.length) {
    if (state.fenceOpening) index = scanFenceOpening(state, text, index);
    else if (state.fenceClosingRun) index = scanFenceClosing(state, text, index);
    else if (state.fenceRun) index = scanFenceBody(state, text, index);
    else index = scanInline(state, text, index);
  }
  const { openRun, backslashes, fenceRun, fenceOpening, fenceClosingRun, lineIndent } = state;
  return {
    backtickRun: openRun,
    trailingBackslash: openRun === 0 && fenceRun === 0 && backslashes % 2 === 1,
    fenceRun,
    fenceOpening,
    fenceClosingRun,
    lineIndent,
  };
}

export function splitMarkdownBoundary(
  text: string,
  priorBacktickRun = 0,
  priorTrailingBackslash = false,
  priorFenceRun = 0,
  priorFenceOpening = false,
  priorFenceClosingRun = 0,
  priorLineIndent = 0
): {
  emit: string;
  hold: string;
  backtickRun?: number;
  trailingBackslash?: boolean;
  fenceRun?: number;
  fenceOpening?: boolean;
  fenceClosingRun?: number;
  lineIndent?: number;
} {
  if (!text) return { emit: "", hold: "" };

  // 1) Incomplete fenced code block opener or inline code opener:
  //    - ` or `` (incomplete delimiter)
  //    - `code or ``code (incomplete inline code run)
  //    - ```info (fence delimiter + partial info string; any non-backtick,
  //      non-line-ending CommonMark info character)
  //    Do NOT hold plain "```" by itself to avoid gluing a closing fence to
  //    the next line of normal text.
  const fenceMatch = text.match(/(?<!`)(`{1,2}[A-Za-z0-9_+#-]*|`{3,}[^`\r\n]+)$/);
  if (fenceMatch) {
    const suffix = fenceMatch[0];
    const suffixStart = text.length - suffix.length;
    const runLength = suffix.match(/^`+/)?.[0].length ?? 0;
    const { backtickRun: openRun, fenceRun } = scanBacktickState(
      text.slice(0, suffixStart),
      priorBacktickRun,
      priorTrailingBackslash,
      priorFenceRun,
      priorFenceOpening,
      priorFenceClosingRun,
      priorLineIndent
    );
    const closesKnownRun = openRun === runLength;
    const mayCompleteKnownRun = openRun > runLength;
    if (
      suffix.length <= MAX_HOLD_CHARS &&
      fenceRun === 0 &&
      !closesKnownRun &&
      (mayCompleteKnownRun || isOpenerContext(text, suffixStart))
    ) {
      const emit = text.slice(0, -suffix.length);
      return {
        emit,
        hold: suffix,
        ...scanBacktickState(
          emit,
          priorBacktickRun,
          priorTrailingBackslash,
          priorFenceRun,
          priorFenceOpening,
          priorFenceClosingRun,
          priorLineIndent
        ),
      };
    }
  }

  // 2) Incomplete emphasis/bold opener: 1 to 3 asterisks in an opener context.
  const emphMatch = text.match(/(?<!\*)\*{1,3}$/);
  if (emphMatch) {
    const suffix = emphMatch[0];
    if (isOpenerContext(text, text.length - suffix.length)) {
      const emit = text.slice(0, -suffix.length);
      return {
        emit,
        hold: suffix,
        ...scanBacktickState(
          emit,
          priorBacktickRun,
          priorTrailingBackslash,
          priorFenceRun,
          priorFenceOpening,
          priorFenceClosingRun,
          priorLineIndent
        ),
      };
    }
  }

  return {
    emit: text,
    hold: "",
    ...scanBacktickState(
      text,
      priorBacktickRun,
      priorTrailingBackslash,
      priorFenceRun,
      priorFenceOpening,
      priorFenceClosingRun,
      priorLineIndent
    ),
  };
}
