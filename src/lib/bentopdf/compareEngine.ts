import { diffArrays, diffLines } from 'diff';
import pixelmatch from 'pixelmatch';
import type { DiffEntry } from '../pdfUtils';

export interface BentoPageSignature {
  pageNumber: number;
  plainText: string;
  hasText: boolean;
}

export interface BentoPagePair {
  pairIndex: number;
  leftPageNumber: number | null;
  rightPageNumber: number | null;
  confidence: number;
}

function tokenizeTextAsSet(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return new Set(tokens);
}

function similarityScore(left: BentoPageSignature, right: BentoPageSignature): number {
  if (!left.hasText && !right.hasText) {
    return left.pageNumber === right.pageNumber ? 0.7 : 0.35;
  }
  if (!left.hasText || !right.hasText) {
    return 0.08;
  }
  const leftTokens = tokenizeTextAsSet(left.plainText);
  const rightTokens = tokenizeTextAsSet(right.plainText);
  const union = new Set([...leftTokens, ...rightTokens]);
  let intersectionCount = 0;
  leftTokens.forEach((token) => {
    if (rightTokens.has(token)) intersectionCount += 1;
  });
  const jaccard = union.size === 0 ? 0 : intersectionCount / union.size;
  const positionalBias = left.pageNumber === right.pageNumber ? 0.1 : 0;
  return Math.min(jaccard + positionalBias, 1);
}

/**
 * Ported from BentoPDF compare/engine/pair-pages.ts:
 * Needleman-Wunsch optimal page alignment between two PDF revisions.
 */
export function bentoPairPages(
  leftPages: BentoPageSignature[],
  rightPages: BentoPageSignature[]
): BentoPagePair[] {
  const insertionCost = 0.8;
  const rowCount = leftPages.length + 1;
  const colCount = rightPages.length + 1;
  const dp = Array.from({ length: rowCount }, () => Array<number>(colCount).fill(0));
  const backtrack = Array.from({ length: rowCount }, () =>
    Array<'match' | 'left' | 'right'>(colCount).fill('match')
  );

  for (let i = 1; i < rowCount; i += 1) {
    dp[i][0] = i * insertionCost;
    backtrack[i][0] = 'left';
  }
  for (let j = 1; j < colCount; j += 1) {
    dp[0][j] = j * insertionCost;
    backtrack[0][j] = 'right';
  }

  for (let i = 1; i < rowCount; i += 1) {
    for (let j = 1; j < colCount; j += 1) {
      const similarity = similarityScore(leftPages[i - 1], rightPages[j - 1]);
      const matchCost = dp[i - 1][j - 1] + (1 - similarity);
      const leftCost = dp[i - 1][j] + insertionCost;
      const rightCost = dp[i][j - 1] + insertionCost;
      const minCost = Math.min(matchCost, leftCost, rightCost);
      dp[i][j] = minCost;
      if (minCost === matchCost) {
        backtrack[i][j] = 'match';
      } else if (minCost === leftCost) {
        backtrack[i][j] = 'left';
      } else {
        backtrack[i][j] = 'right';
      }
    }
  }

  const pairs: BentoPagePair[] = [];
  let i = leftPages.length;
  let j = rightPages.length;
  while (i > 0 || j > 0) {
    const direction = backtrack[i][j];
    if (i > 0 && j > 0 && direction === 'match') {
      const confidence = similarityScore(leftPages[i - 1], rightPages[j - 1]);
      pairs.push({
        pairIndex: 0,
        leftPageNumber: leftPages[i - 1].pageNumber,
        rightPageNumber: rightPages[j - 1].pageNumber,
        confidence,
      });
      i -= 1;
      j -= 1;
      continue;
    }
    if (i > 0 && (j === 0 || direction === 'left')) {
      pairs.push({
        pairIndex: 0,
        leftPageNumber: leftPages[i - 1].pageNumber,
        rightPageNumber: null,
        confidence: 0,
      });
      i -= 1;
      continue;
    }
    if (j > 0) {
      pairs.push({
        pairIndex: 0,
        leftPageNumber: null,
        rightPageNumber: rightPages[j - 1].pageNumber,
        confidence: 0,
      });
      j -= 1;
    }
  }

  return pairs.reverse().map((pair, index) => ({ ...pair, pairIndex: index + 1 }));
}

/**
 * Ported from BentoPDF compare/engine/diff-text-runs.ts using `diff` library.
 */
export function bentoCompareDocumentLines(
  leftPages: Array<{ pageNumber: number; lines: string[] }>,
  rightPages: Array<{ pageNumber: number; lines: string[] }>
): {
  pairs: BentoPagePair[];
  entries: DiffEntry[];
  changedWordCount: number;
} {
  const leftSigs: BentoPageSignature[] = leftPages.map((p) => {
    const plainText = p.lines.join('\n').trim();
    return { pageNumber: p.pageNumber, plainText, hasText: plainText.length > 0 };
  });
  const rightSigs: BentoPageSignature[] = rightPages.map((p) => {
    const plainText = p.lines.join('\n').trim();
    return { pageNumber: p.pageNumber, plainText, hasText: plainText.length > 0 };
  });

  const pairs = bentoPairPages(leftSigs, rightSigs);
  const entries: DiffEntry[] = [];
  let changedWordCount = 0;

  for (const pair of pairs) {
    const leftText = pair.leftPageNumber
      ? (leftPages.find((p) => p.pageNumber === pair.leftPageNumber)?.lines.join('\n') ?? '')
      : '';
    const rightText = pair.rightPageNumber
      ? (rightPages.find((p) => p.pageNumber === pair.rightPageNumber)?.lines.join('\n') ?? '')
      : '';

    const leftWords = leftText.split(/\s+/).filter(Boolean);
    const rightWords = rightText.split(/\s+/).filter(Boolean);
    const wordDiff = diffArrays(leftWords, rightWords);
    for (const part of wordDiff) {
      if (part.added || part.removed) {
        changedWordCount += part.value.length;
      }
    }

    const lineChunks = diffLines(leftText, rightText);
    for (const chunk of lineChunks) {
      const lines = chunk.value.split(/\r?\n/);
      if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
      for (const line of lines) {
        if (!line && !chunk.added && !chunk.removed) continue;
        entries.push({
          type: chunk.added ? 'added' : chunk.removed ? 'removed' : 'equal',
          text: line,
        });
      }
    }
  }

  return { pairs, entries, changedWordCount };
}

export interface BentoPixelDiffResult {
  mismatchedPixels: number;
  totalPixels: number;
  mismatchRatio: number;
}

/**
 * Ported from BentoPDF compare engine: pixel-by-pixel visual diff using `pixelmatch`.
 */
export function bentoVisualPixelDiff(
  leftRgba: Uint8ClampedArray | Uint8Array,
  rightRgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  threshold = 0.1
): BentoPixelDiffResult {
  const totalPixels = Math.max(1, width * height);
  if (leftRgba.length !== totalPixels * 4 || rightRgba.length !== totalPixels * 4) {
    return { mismatchedPixels: 0, totalPixels, mismatchRatio: 0 };
  }
  const mismatchedPixels = pixelmatch(leftRgba, rightRgba, null, width, height, {
    threshold,
    includeAA: false,
  });
  return {
    mismatchedPixels,
    totalPixels,
    mismatchRatio: mismatchedPixels / totalPixels,
  };
}

