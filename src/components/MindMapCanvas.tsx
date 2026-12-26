import React, { useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Network,
  Info,
  ChevronLeft,
  Eye,
  EyeOff,
  FileDown,
  Loader2,
} from 'lucide-react';
import type { MindMapNode } from '../types/lesson';
import {
  BRANCH_COLORS,
  computeMindMapLayout,
  type LayoutMode,
  type NodeShape,
} from '../utils/mindMapLayout';
import { exportMindMapPdf } from '../utils/pdfExport';
import { getUiText, type UiLanguage } from '../utils/i18n';

interface MindMapCanvasProps {
  mindMap: MindMapNode;
  lessonTitle?: string;
  layoutMode?: LayoutMode;
  nodeShape?: NodeShape;
  showInlineSummary?: boolean;
  onConfigChange?: (cfg: {
    layoutMode: LayoutMode;
    nodeShape: NodeShape;
    showInlineSummary: boolean;
  }) => void;
  uiLang?: UiLanguage;
}

function getClipPathForShape(shape: NodeShape): string | undefined {
  if (shape === 'hex') {
    return 'polygon(18px 0%, calc(100% - 18px) 0%, 100% 50%, calc(100% - 18px) 100%, 18px 100%, 0% 50%)';
  }
  if (shape === 'chamfer') {
    return 'polygon(14px 0%, calc(100% - 14px) 0%, 100% 14px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0% calc(100% - 14px), 0% 14px)';
  }
  return undefined;
}

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  mindMap,
  lessonTitle,
  layoutMode: propLayout,
  nodeShape: propShape,
  showInlineSummary: propInline,
  onConfigChange,
  uiLang = 'ar',
}) => {
  const t = getUiText(uiLang);
  const layoutOptions: Array<{ id: LayoutMode; label: string }> = [
    { id: 'horizontal', label: t.layoutHorizontal },
    { id: 'balanced', label: t.layoutBalanced },
    { id: 'radial', label: t.layoutRadial },
    { id: 'vertical', label: t.layoutVertical },
  ];
  const shapeOptions: Array<{ id: NodeShape; label: string }> = [
    { id: 'rounded', label: t.shapeRounded },
    { id: 'pill', label: t.shapePill },
    { id: 'hex', label: t.shapeHex },
    { id: 'chamfer', label: t.shapeChamfer },
  ];
  const [selectedId, setSelectedId] = useState<string>(mindMap.id);
  const [collapsedBranches, setCollapsedBranches] = useState<Record<string, boolean>>({});
  const [internalLayout, setInternalLayout] = useState<LayoutMode>(propLayout ?? 'horizontal');
  const [internalShape, setInternalShape] = useState<NodeShape>(propShape ?? 'rounded');
  const [internalInline, setInternalInline] = useState<boolean>(propInline ?? false);
  const [zoom, setZoom] = useState<number>(0.9);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const viewportRef = useRef<HTMLDivElement>(null);

  const layoutMode = propLayout ?? internalLayout;
  const nodeShape = propShape ?? internalShape;
  const showInlineSummary = propInline ?? internalInline;

  const updateConfig = (next: {
    layoutMode?: LayoutMode;
    nodeShape?: NodeShape;
    showInlineSummary?: boolean;
  }) => {
    const merged = {
      layoutMode: next.layoutMode ?? layoutMode,
      nodeShape: next.nodeShape ?? nodeShape,
      showInlineSummary: next.showInlineSummary ?? showInlineSummary,
    };
    setInternalLayout(merged.layoutMode);
    setInternalShape(merged.nodeShape);
    setInternalInline(merged.showInlineSummary);
    onConfigChange?.(merged);
  };

  const layout = useMemo(() => {
    return computeMindMapLayout(
      mindMap,
      layoutMode,
      nodeShape,
      showInlineSummary,
      collapsedBranches
    );
  }, [mindMap, collapsedBranches, layoutMode, nodeShape, showInlineSummary]);

  const selectedNode = useMemo(() => {
    return layout.nodes.find((n) => n.node.id === selectedId)?.node ?? mindMap;
  }, [layout.nodes, selectedId, mindMap]);

  const toggleCollapse = (id: string) => {
    setCollapsedBranches((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const resetView = () => {
    setZoom(layoutMode === 'radial' || layoutMode === 'balanced' ? 0.72 : 0.9);
    setPan({ x: 0, y: 0 });
  };

  const handleLayoutChange = (mode: LayoutMode) => {
    updateConfig({ layoutMode: mode });
    setPan({ x: 0, y: 0 });
    setZoom(mode === 'radial' || mode === 'balanced' ? 0.7 : 0.9);
  };

  const handleDownloadPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportMindMapPdf(mindMap, {
        layoutMode,
        nodeShape,
        showInlineSummary,
        lessonTitle,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const clipPath = getClipPathForShape(nodeShape);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Main Interactive Canvas Stage */}
      <div className="lg:col-span-8 bg-[#0B1120] border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
        {/* Top Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-100">
            <Network className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{t.mindMapTitle}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-400 text-xs font-semibold text-slate-950 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>{isExportingPdf ? t.exportingPdf : t.downloadMindMapPdf}</span>
            </button>

            <button
              type="button"
              onClick={() => updateConfig({ showInlineSummary: !showInlineSummary })}
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                showInlineSummary
                  ? 'bg-sky-500/15 border-sky-500/60 text-sky-300'
                  : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              {showInlineSummary ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showInlineSummary ? t.hideInlineSummary : t.showInlineSummary}</span>
            </button>

            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.12).toFixed(2))))}
              aria-label="Zoom in"
              className="w-9 h-9 rounded-lg bg-[#070B14] border border-slate-800 text-slate-300 hover:text-sky-300 hover:border-sky-500/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.12).toFixed(2))))}
              aria-label="Zoom out"
              className="w-9 h-9 rounded-lg bg-[#070B14] border border-slate-800 text-slate-300 hover:text-sky-300 hover:border-sky-500/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              aria-label={t.resetView}
              className="h-9 px-3 rounded-lg bg-[#070B14] border border-slate-800 text-xs font-medium text-slate-300 hover:text-sky-300 hover:border-sky-500/40 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.resetView}</span>
            </button>
          </div>
        </div>

        {/* Layout & Node Shape Switcher Bar */}
        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#070B14]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 me-1">{t.layoutLabel}</span>
            {layoutOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleLayoutChange(opt.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  layoutMode === opt.id
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#0B1120] border border-slate-800 text-slate-300 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-400 me-1">{t.shapeLabel}</span>
            {shapeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateConfig({ nodeShape: opt.id })}
                className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  nodeShape === opt.id
                    ? 'bg-sky-500/20 border border-sky-400 text-sky-200 font-semibold'
                    : 'bg-[#0B1120] border border-slate-800 text-slate-300 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pan & Zoom Interactive Viewport */}
        <div
          ref={viewportRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`relative flex-1 min-h-[560px] overflow-auto bg-[#070B14] select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            backgroundImage:
              'radial-gradient(rgba(56, 189, 248, 0.12) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        >
          <div
            dir="ltr"
            className="origin-top-left transition-transform duration-150 ease-out"
            style={{
              width: layout.width,
              height: layout.height,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            {/* SVG Connections */}
            <svg
              width={layout.width}
              height={layout.height}
              className="absolute inset-0 pointer-events-none"
            >
              {layout.nodes.map((item) => {
                if (item.parentX === undefined || item.parentY === undefined) return null;
                const color = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length].stroke;
                const isSelected = selectedId === item.node.id;

                let pathD = '';
                if (layoutMode === 'vertical') {
                  const midY = (item.parentY + item.y) / 2;
                  pathD = `M ${item.parentX} ${item.parentY} C ${item.parentX} ${midY}, ${item.x} ${midY}, ${item.x} ${item.y}`;
                } else if (layoutMode === 'radial') {
                  const midX = (item.parentX + item.x) / 2;
                  const midY = (item.parentY + item.y) / 2;
                  pathD = `M ${item.parentX} ${item.parentY} C ${item.parentX} ${midY}, ${midX} ${item.y}, ${item.x} ${item.y}`;
                } else {
                  const midX = (item.parentX + item.x) / 2;
                  pathD = `M ${item.parentX} ${item.parentY} C ${midX} ${item.parentY}, ${midX} ${item.y}, ${item.x} ${item.y}`;
                }

                return (
                  <path
                    key={`edge-${item.node.id}`}
                    d={pathD}
                    fill="none"
                    stroke={color}
                    strokeWidth={isSelected ? 2.6 : item.level === 1 ? 2 : 1.5}
                    strokeOpacity={isSelected ? 0.95 : 0.48}
                  />
                );
              })}
            </svg>

            {/* Interactive Nodes — Full Text Always Visible */}
            {layout.nodes.map((item) => {
              const palette = BRANCH_COLORS[item.branchIndex % BRANCH_COLORS.length];
              const isSelected = selectedId === item.node.id;
              const isRoot = item.level === 0;
              const isBranch = item.level === 1;
              const hasChildren = (item.node.children?.length ?? 0) > 0;
              const isCollapsed = !!collapsedBranches[item.node.id];

              const borderColor = isRoot
                ? '#BAE6FD'
                : isSelected
                ? '#F8FAFC'
                : palette.border;
              const bgColor = isRoot ? '#0EA5E9' : palette.bg;
              const textColor = isRoot ? '#020617' : palette.text;

              if (clipPath) {
                return (
                  <div
                    key={item.node.id}
                    style={{
                      left: item.x,
                      top: item.y,
                      width: item.width,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute"
                  >
                    <button
                      type="button"
                      dir="auto"
                      onClick={() => setSelectedId(item.node.id)}
                      className="w-full text-center transition-transform duration-150 hover:scale-[1.03] cursor-pointer p-[1.5px]"
                      style={{
                        clipPath,
                        backgroundColor: borderColor,
                      }}
                    >
                      <div
                        className={`w-full h-full px-7 py-3 flex flex-col items-center justify-center gap-1 ${
                          isRoot ? 'font-bold text-sm' : isBranch ? 'font-semibold text-xs' : 'text-xs'
                        }`}
                        style={{
                          clipPath,
                          backgroundColor: bgColor,
                          color: textColor,
                        }}
                      >
                        <div className="flex items-center justify-center gap-2 w-full">
                          <span className="leading-relaxed whitespace-normal break-words">
                            {item.node.label}
                          </span>
                          {isBranch && hasChildren && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleCollapse(item.node.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  toggleCollapse(item.node.id);
                                }
                              }}
                              className="w-5 h-5 rounded bg-black/30 flex items-center justify-center text-[11px] shrink-0 hover:bg-black/50"
                            >
                              {isCollapsed ? '+' : '−'}
                            </span>
                          )}
                        </div>
                        {showInlineSummary && item.node.summary && (
                          <p
                            className={`text-[11px] leading-relaxed whitespace-normal break-words ${
                              isRoot ? 'text-slate-900' : 'text-slate-300'
                            }`}
                          >
                            {item.node.summary}
                          </p>
                        )}
                      </div>
                    </button>
                  </div>
                );
              }

              const radiusClass = nodeShape === 'pill' ? 'rounded-[28px] px-5' : 'rounded-xl px-4';

              return (
                <div
                  key={item.node.id}
                  style={{
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="absolute"
                >
                  <button
                    type="button"
                    dir="auto"
                    onClick={() => setSelectedId(item.node.id)}
                    className={`w-full text-start border transition-transform duration-150 hover:scale-[1.03] cursor-pointer py-3 ${radiusClass} ${
                      isRoot
                        ? 'bg-sky-500 text-slate-950 border-sky-300 font-bold text-sm shadow-lg shadow-sky-500/20'
                        : isBranch
                        ? 'font-semibold text-xs'
                        : 'text-xs'
                    }`}
                    style={
                      isRoot
                        ? undefined
                        : {
                            backgroundColor: palette.bg,
                            borderColor: isSelected ? '#F8FAFC' : palette.border,
                            color: palette.text,
                            boxShadow: isSelected ? `0 0 0 2px ${palette.stroke}` : undefined,
                          }
                    }
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="leading-relaxed whitespace-normal break-words">
                          {item.node.label}
                        </span>
                        {isBranch && hasChildren && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleCollapse(item.node.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.stopPropagation();
                                toggleCollapse(item.node.id);
                              }
                            }}
                            className="w-5 h-5 rounded bg-black/30 flex items-center justify-center text-[11px] shrink-0 hover:bg-black/50 mt-0.5"
                          >
                            {isCollapsed ? '+' : '−'}
                          </span>
                        )}
                      </div>
                      {showInlineSummary && item.node.summary && (
                        <p
                          className={`text-[11px] leading-relaxed whitespace-normal break-words ${
                            isRoot ? 'text-slate-900' : 'text-slate-300'
                          }`}
                        >
                          {item.node.summary}
                        </p>
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Concept Inspector & Full Outline Deck */}
      <div className="lg:col-span-4 bg-[#0B1120] border border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
            <Info className="w-4 h-4 shrink-0" />
            <span>{t.selectedConceptTitle}</span>
          </div>

          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2.5">
            <h3 className="text-base font-bold text-slate-50 leading-snug" dir="auto">
              {selectedNode.label}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed" dir="auto">
              {selectedNode.summary || t.selectedConceptPlaceholder}
            </p>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-slate-400">
              {t.allBranchesTitle} ({(mindMap.children ?? []).length})
            </span>
            <div className="space-y-1.5 max-h-[320px] overflow-y-auto pe-1">
              {(mindMap.children ?? []).map((branch, idx) => {
                const palette = BRANCH_COLORS[idx % BRANCH_COLORS.length];
                const isSelected = selectedId === branch.id;
                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => setSelectedId(branch.id)}
                    className={`w-full text-start px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-slate-800/80 border-sky-500/60 text-slate-50'
                        : 'bg-[#070B14] border-slate-800/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-medium leading-relaxed whitespace-normal break-words" dir="auto">
                      {branch.label}
                    </span>
                    <ChevronLeft
                      className="w-3.5 h-3.5 shrink-0 ltr:rotate-180"
                      style={{ color: palette.stroke }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          {t.mindMapTip}
        </p>
      </div>
    </div>
  );
};
