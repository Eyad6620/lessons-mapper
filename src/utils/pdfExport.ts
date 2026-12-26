import { jsPDF } from 'jspdf';
import type { LessonPackage, MindMapNode } from '../types/lesson';
import {
  BRANCH_COLORS,
  computeMindMapLayout,
  type LayoutMode,
  type NodeShape,
} from './mindMapLayout';

const A4_W_PX = 1240;
const A4_H_PX = 1754;
const MARGIN_X = 84;
const CONTENT_W = A4_W_PX - MARGIN_X * 2;
const TOP_SAFE_Y = 126;
const BOTTOM_SAFE_Y = A4_H_PX - 92;

function sanitizeFileName(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 64) || 'lessons-mapper'
  );
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const result: string[] = [];
  const paragraphs = String(text || '').split(/\r?\n/);

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    const words = trimmed.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        if (currentLine) result.push(currentLine);
        if (ctx.measureText(word).width <= maxWidth) {
          currentLine = word;
        } else {
          // Break unusually long unspaced token safely
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) result.push(chunk);
              chunk = ch;
            }
          }
          currentLine = chunk;
        }
      }
    }
    if (currentLine) result.push(currentLine);
  }

  return result.length > 0 ? result : [''];
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHexPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const indent = 18;
  ctx.beginPath();
  ctx.moveTo(x + indent, y);
  ctx.lineTo(x + w - indent, y);
  ctx.lineTo(x + w, y + h / 2);
  ctx.lineTo(x + w - indent, y + h);
  ctx.lineTo(x + indent, y + h);
  ctx.lineTo(x, y + h / 2);
  ctx.closePath();
}

function drawChamferPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const cut = 14;
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w - cut, y);
  ctx.lineTo(x + w, y + cut);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x + cut, y + h);
  ctx.lineTo(x, y + h - cut);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

async function renderLessonSummaryCanvases(lesson: LessonPackage): Promise<HTMLCanvasElement[]> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pages: HTMLCanvasElement[] = [];

  const createPage = (isFirstPage: boolean): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y: number } => {
    const canvas = document.createElement('canvas');
    canvas.width = A4_W_PX;
    canvas.height = A4_H_PX;
    const ctx = canvas.getContext('2d')!;

    // Crisp off-white academic print page
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_W_PX, A4_H_PX);
    ctx.direction = 'rtl';

    if (isFirstPage) {
      // Hero Banner Header
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, 0, A4_W_PX, 210);

      // Subtle cobalt accent strip at bottom of header
      ctx.fillStyle = '#0284C7';
      ctx.fillRect(0, 206, A4_W_PX, 4);

      // Brand name (top-left LTR)
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38BDF8';
      ctx.font = '700 22px Outfit, Cairo, sans-serif';
      ctx.fillText('Lessons Mapper', MARGIN_X, 54);
      ctx.restore();

      // Metadata line (top-right RTL)
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7DD3FC';
      ctx.font = '600 20px Cairo, sans-serif';
      ctx.fillText(
        [lesson.subject, lesson.language, lesson.country, lesson.stage, lesson.grade, lesson.term]
          .filter(Boolean)
          .join('  ·  '),
        A4_W_PX - MARGIN_X,
        62
      );

      // Lesson Title
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 34px Cairo, sans-serif';
      const titleLines = wrapTextLines(ctx, lesson.title, CONTENT_W);
      let ty = 120;
      for (const line of titleLines.slice(0, 2)) {
        ctx.fillText(line, A4_W_PX - MARGIN_X, ty);
        ty += 44;
      }

      pages.push(canvas);
      return { canvas, ctx, y: 256 };
    }

    // Running Header for subsequent pages
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, A4_W_PX, 84);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, 84);
    ctx.lineTo(A4_W_PX - MARGIN_X, 84);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 20px Cairo, sans-serif';
    ctx.fillText(lesson.title, A4_W_PX - MARGIN_X, 52);

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0284C7';
    ctx.font = '700 18px Outfit, Cairo, sans-serif';
    ctx.fillText('Lessons Mapper', MARGIN_X, 52);
    ctx.restore();

    pages.push(canvas);
    return { canvas, ctx, y: TOP_SAFE_Y };
  };

  let current = createPage(true);

  const ensureSpace = (neededHeight: number) => {
    if (current.y + neededHeight > BOTTOM_SAFE_Y) {
      current = createPage(false);
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(72);
    const { ctx } = current;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0284C7';
    ctx.font = '700 26px Cairo, sans-serif';
    ctx.fillText(title, A4_W_PX - MARGIN_X, current.y);
    current.y += 14;

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, current.y);
    ctx.lineTo(A4_W_PX - MARGIN_X, current.y);
    ctx.stroke();
    current.y += 32;
  };

  const drawWrappedParagraph = (
    text: string,
    opts: { font: string; color: string; lineHeight: number; indentRight?: number; maxWidth?: number }
  ) => {
    const { ctx } = current;
    ctx.font = opts.font;
    const width = opts.maxWidth ?? CONTENT_W - (opts.indentRight ?? 0);
    const lines = wrapTextLines(ctx, text, width);
    const xPos = A4_W_PX - MARGIN_X - (opts.indentRight ?? 0);

    for (const line of lines) {
      ensureSpace(opts.lineHeight + 6);
      current.ctx.font = opts.font;
      current.ctx.fillStyle = opts.color;
      current.ctx.textAlign = 'right';
      current.ctx.fillText(line, xPos, current.y);
      current.y += opts.lineHeight;
    }
  };

  // 1. Overview
  if (lesson.overview) {
    drawSectionHeading('نظرة عامة على الدرس');
    drawWrappedParagraph(lesson.overview, {
      font: '500 22px Cairo, sans-serif',
      color: '#1E293B',
      lineHeight: 34,
    });
    current.y += 22;
  }

  // 2. Learning Objectives
  if (lesson.learningObjectives.length > 0) {
    drawSectionHeading('أهداف التعلم الأساسية');
    lesson.learningObjectives.forEach((obj, idx) => {
      ensureSpace(46);
      drawWrappedParagraph(`${idx + 1}. ${obj}`, {
        font: '500 20px Cairo, sans-serif',
        color: '#334155',
        lineHeight: 31,
        indentRight: 16,
      });
      current.y += 8;
    });
    current.y += 18;
  }

  // 3. Detailed Summary Sections
  lesson.summarySections.forEach((sec, idx) => {
    ensureSpace(120);
    drawSectionHeading(`${String(idx + 1).padStart(2, '0')}. ${sec.heading}`);

    drawWrappedParagraph(sec.content, {
      font: '500 21px Cairo, sans-serif',
      color: '#0F172A',
      lineHeight: 33,
    });
    current.y += 12;

    if (sec.keyPoints.length > 0) {
      for (const pt of sec.keyPoints) {
        drawWrappedParagraph(`◆  ${pt}`, {
          font: '500 20px Cairo, sans-serif',
          color: '#334155',
          lineHeight: 30,
          indentRight: 22,
        });
        current.y += 6;
      }
      current.y += 10;
    }

    if (sec.formulaOrRule && sec.formulaOrRule.trim() !== '') {
      current.ctx.font = '600 20px Cairo, sans-serif';
      const ruleLines = wrapTextLines(current.ctx, `قاعدة / قانون مهم: ${sec.formulaOrRule}`, CONTENT_W - 44);
      const boxH = ruleLines.length * 30 + 28;
      ensureSpace(boxH + 14);
      drawRoundedRectPath(current.ctx, MARGIN_X, current.y - 24, CONTENT_W, boxH, 12);
      current.ctx.fillStyle = '#F0F9FF';
      current.ctx.fill();
      current.ctx.strokeStyle = '#7DD3FC';
      current.ctx.lineWidth = 1.5;
      current.ctx.stroke();

      current.ctx.fillStyle = '#0369A1';
      current.ctx.textAlign = 'right';
      current.ctx.font = '600 20px Cairo, sans-serif';
      for (const rl of ruleLines) {
        current.ctx.fillText(rl, A4_W_PX - MARGIN_X - 22, current.y + 8);
        current.y += 30;
      }
      current.y += 22;
    }

    if (sec.solvedExample && sec.solvedExample.trim() !== '') {
      current.ctx.font = '500 20px Cairo, sans-serif';
      const exLines = wrapTextLines(current.ctx, `مثال تطبيقي محلول: ${sec.solvedExample}`, CONTENT_W - 44);
      const boxH = exLines.length * 30 + 28;
      ensureSpace(boxH + 16);
      drawRoundedRectPath(current.ctx, MARGIN_X, current.y - 24, CONTENT_W, boxH, 12);
      current.ctx.fillStyle = '#ECFDF5';
      current.ctx.fill();
      current.ctx.strokeStyle = '#6EE7B7';
      current.ctx.lineWidth = 1.5;
      current.ctx.stroke();

      current.ctx.fillStyle = '#065F46';
      current.ctx.textAlign = 'right';
      current.ctx.font = '500 20px Cairo, sans-serif';
      for (const el of exLines) {
        current.ctx.fillText(el, A4_W_PX - MARGIN_X - 22, current.y + 8);
        current.y += 30;
      }
      current.y += 24;
    }

    current.y += 14;
  });

  // 4. Common Mistakes
  if (lesson.commonMistakes && lesson.commonMistakes.length > 0) {
    drawSectionHeading('أخطاء شائعة ونصائح الامتحان');
    lesson.commonMistakes.forEach((m, idx) => {
      drawWrappedParagraph(`${idx + 1}. ${m}`, {
        font: '500 20px Cairo, sans-serif',
        color: '#92400E',
        lineHeight: 30,
        indentRight: 16,
      });
      current.y += 8;
    });
    current.y += 16;
  }

  // 5. Key Terms Glossary
  if (lesson.keyTerms.length > 0) {
    drawSectionHeading('معجم المصطلحات والمفاهيم');
    for (const term of lesson.keyTerms) {
      ensureSpace(74);
      drawWrappedParagraph(`${term.term}: ${term.definition}`, {
        font: '500 20px Cairo, sans-serif',
        color: '#1E293B',
        lineHeight: 30,
        indentRight: 12,
      });
      current.y += 10;
    }
  }

  // Draw Footers with Page Numbers
  const totalPages = pages.length;
  pages.forEach((canvas, idx) => {
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, A4_H_PX - 68);
    ctx.lineTo(A4_W_PX - MARGIN_X, A4_H_PX - 68);
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = '500 18px Cairo, sans-serif';
    ctx.fillText(`صفحة ${idx + 1} من ${totalPages}`, A4_W_PX / 2, A4_H_PX - 34);
  });

  return pages;
}

async function renderMindMapCanvas(
  mindMap: MindMapNode,
  options: {
    layoutMode: LayoutMode;
    nodeShape: NodeShape;
    showInlineSummary: boolean;
    lessonTitle?: string;
  }
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const { layoutMode, nodeShape, showInlineSummary, lessonTitle } = options;
  const computed = computeMindMapLayout(mindMap, layoutMode, nodeShape, showInlineSummary, {});

  const headerH = 92;
  const pad = 40;
  const scale = 1.35;
  const logicalW = computed.width + pad * 2;
  const logicalH = computed.height + headerH + pad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalW * scale);
  canvas.height = Math.round(logicalH * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Dark Futuristic Canvas Background
  ctx.fillStyle = '#070B14';
  ctx.fillRect(0, 0, logicalW, logicalH);

  // Dot grid
  ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
  for (let gx = 24; gx < logicalW; gx += 28) {
    for (let gy = headerH + 20; gy < logicalH; gy += 28) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Header strip
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(0, 0, logicalW, headerH);
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(logicalW, headerH);
  ctx.stroke();

  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38BDF8';
  ctx.font = '700 24px Outfit, Cairo, sans-serif';
  ctx.fillText('Lessons Mapper', 44, 56);
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 26px Cairo, sans-serif';
  ctx.fillText(`الخريطة الذهنية: ${lessonTitle || mindMap.label}`, logicalW - 44, 56);

  const offsetX = pad;
  const offsetY = headerH + pad;

  // Draw Bezier Edges
  for (const item of computed.nodes) {
    if (item.parentX === undefined || item.parentY === undefined) continue;
    const palette = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length];
    const px = item.parentX + offsetX;
    const py = item.parentY + offsetY;
    const nx = item.x + offsetX;
    const ny = item.y + offsetY;

    ctx.strokeStyle = palette.stroke;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = item.level === 1 ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(px, py);

    if (layoutMode === 'vertical') {
      const midY = (py + ny) / 2;
      ctx.bezierCurveTo(px, midY, nx, midY, nx, ny);
    } else if (layoutMode === 'radial') {
      const midX = (px + nx) / 2;
      const midY = (py + ny) / 2;
      ctx.bezierCurveTo(px, midY, midX, ny, nx, ny);
    } else {
      const midX = (px + nx) / 2;
      ctx.bezierCurveTo(midX, py, midX, ny, nx, ny);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Draw Nodes with Full Wrapped Text
  for (const item of computed.nodes) {
    const palette = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length];
    const isRoot = item.level === 0;
    const isBranch = item.level === 1;

    const bg = isRoot ? '#0EA5E9' : palette.bg;
    const border = isRoot ? '#BAE6FD' : palette.border;
    const textColor = isRoot ? '#020617' : palette.text;

    const labelFont = isRoot
      ? '700 16px Cairo, sans-serif'
      : isBranch
      ? '600 14px Cairo, sans-serif'
      : '500 13px Cairo, sans-serif';
    const summaryFont = '400 12px Cairo, sans-serif';

    const innerPadX = nodeShape === 'hex' || nodeShape === 'pill' ? 56 : 32;
    const textMaxW = item.width - innerPadX;

    ctx.font = labelFont;
    const labelLines = wrapTextLines(ctx, item.node.label, textMaxW);
    ctx.font = summaryFont;
    const summaryLines =
      showInlineSummary && item.node.summary
        ? wrapTextLines(ctx, item.node.summary, textMaxW)
        : [];

    const totalTextH =
      labelLines.length * 22 + (summaryLines.length > 0 ? summaryLines.length * 18 + 8 : 0);
    const boxH = Math.max(item.height, totalTextH + (nodeShape === 'hex' ? 32 : 24));
    const boxX = item.x + offsetX - item.width / 2;
    const boxY = item.y + offsetY - boxH / 2;

    if (nodeShape === 'hex') {
      drawHexPath(ctx, boxX, boxY, item.width, boxH);
    } else if (nodeShape === 'chamfer') {
      drawChamferPath(ctx, boxX, boxY, item.width, boxH);
    } else if (nodeShape === 'pill') {
      drawRoundedRectPath(ctx, boxX, boxY, item.width, boxH, 28);
    } else {
      drawRoundedRectPath(ctx, boxX, boxY, item.width, boxH, 12);
    }

    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = isRoot ? 2.5 : 1.8;
    ctx.stroke();

    // Text
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    const centerTextX = item.x + offsetX;
    let textY = boxY + (boxH - totalTextH) / 2 + 16;

    ctx.font = labelFont;
    ctx.fillStyle = textColor;
    for (const line of labelLines) {
      ctx.fillText(line, centerTextX, textY);
      textY += 22;
    }

    if (summaryLines.length > 0) {
      textY += 6;
      ctx.font = summaryFont;
      ctx.fillStyle = isRoot ? '#0F172A' : '#CBD5E1';
      for (const sLine of summaryLines) {
        ctx.fillText(sLine, centerTextX, textY);
        textY += 18;
      }
    }
  }

  return canvas;
}

export async function exportLessonSummaryPdf(lesson: LessonPackage): Promise<void> {
  const pages = await renderLessonSummaryCanvases(lesson);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  pages.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
  });

  doc.save(`${sanitizeFileName(lesson.title)}-ملخص.pdf`);
}

export async function exportMindMapPdf(
  mindMap: MindMapNode,
  options: {
    layoutMode: LayoutMode;
    nodeShape: NodeShape;
    showInlineSummary: boolean;
    lessonTitle?: string;
  }
): Promise<void> {
  const mapCanvas = await renderMindMapCanvas(mindMap, options);
  const isPortrait = mapCanvas.height > mapCanvas.width * 1.1;
  const doc = new jsPDF({
    orientation: isPortrait ? 'portrait' : 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const ratio = Math.min(pageW / mapCanvas.width, pageH / mapCanvas.height);
  const drawW = mapCanvas.width * ratio;
  const drawH = mapCanvas.height * ratio;
  const offsetX = (pageW - drawW) / 2;
  const offsetY = (pageH - drawH) / 2;

  // Fill background with dark obsidian so margins blend seamlessly
  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, pageW, pageH, 'F');

  const imgData = mapCanvas.toDataURL('image/jpeg', 0.94);
  doc.addImage(imgData, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');

  doc.save(`${sanitizeFileName(options.lessonTitle || mindMap.label)}-خريطة-ذهنية.pdf`);
}

export async function exportFullLessonPdf(
  lesson: LessonPackage,
  options?: {
    layoutMode?: LayoutMode;
    nodeShape?: NodeShape;
    showInlineSummary?: boolean;
  }
): Promise<void> {
  const summaryPages = await renderLessonSummaryCanvases(lesson);
  const mapCanvas = await renderMindMapCanvas(lesson.mindMap, {
    layoutMode: options?.layoutMode ?? 'horizontal',
    nodeShape: options?.nodeShape ?? 'rounded',
    showInlineSummary: options?.showInlineSummary ?? false,
    lessonTitle: lesson.title,
  });

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pW = doc.internal.pageSize.getWidth();
  const pH = doc.internal.pageSize.getHeight();

  summaryPages.forEach((canvas, idx) => {
    if (idx > 0) doc.addPage('a4', 'portrait');
    const imgData = canvas.toDataURL('image/jpeg', 0.94);
    doc.addImage(imgData, 'JPEG', 0, 0, pW, pH, undefined, 'FAST');
  });

  // Append Mind Map page in landscape A4
  doc.addPage('a4', 'landscape');
  const lW = doc.internal.pageSize.getWidth();
  const lH = doc.internal.pageSize.getHeight();
  const ratio = Math.min(lW / mapCanvas.width, lH / mapCanvas.height);
  const drawW = mapCanvas.width * ratio;
  const drawH = mapCanvas.height * ratio;
  const offsetX = (lW - drawW) / 2;
  const offsetY = (lH - drawH) / 2;

  doc.setFillColor(7, 11, 20);
  doc.rect(0, 0, lW, lH, 'F');
  doc.addImage(mapCanvas.toDataURL('image/jpeg', 0.94), 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');

  doc.save(`${sanitizeFileName(lesson.title)}-ملخص-وخريطة-ذهنية.pdf`);
}
