import type { MindMapNode } from '../types/lesson';

export type LayoutMode = 'horizontal' | 'balanced' | 'radial' | 'vertical';
export type NodeShape = 'rounded' | 'pill' | 'hex' | 'chamfer';

export interface PositionedNode {
  node: MindMapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  level: 0 | 1 | 2;
  branchIndex: number;
  parentX?: number;
  parentY?: number;
}

export const BRANCH_COLORS = [
  { stroke: '#38BDF8', bg: '#0C253A', border: '#0284C7', text: '#E0F2FE' },
  { stroke: '#34D399', bg: '#0B2922', border: '#059669', text: '#D1FAE5' },
  { stroke: '#FBBF24', bg: '#2C210C', border: '#D97706', text: '#FEF3C7' },
  { stroke: '#A78BFA', bg: '#1F1836', border: '#7C3AED', text: '#EDE9FE' },
  { stroke: '#FB7185', bg: '#301421', border: '#E11D48', text: '#FFE4E6' },
  { stroke: '#2DD4BF', bg: '#0C2828', border: '#0D9488', text: '#CCFBF1' },
  { stroke: '#60A5FA', bg: '#10213D', border: '#2563EB', text: '#DBEAFE' },
];

export function estimateNodeSize(
  node: MindMapNode,
  level: 0 | 1 | 2,
  showInlineSummary: boolean,
  shape: NodeShape
): { width: number; height: number } {
  const baseWidth = level === 0 ? 270 : level === 1 ? 250 : 240;
  const width = shape === 'hex' || shape === 'pill' ? baseWidth + 32 : baseWidth;
  const charsPerLine = level === 0 ? 22 : 24;
  const labelLines = Math.max(1, Math.ceil((node.label || '').length / charsPerLine));
  const summaryLines =
    showInlineSummary && node.summary
      ? Math.max(1, Math.ceil(node.summary.length / (charsPerLine + 4)))
      : 0;

  const paddingY = shape === 'hex' ? 32 : 26;
  const height = paddingY + labelLines * 22 + (summaryLines > 0 ? summaryLines * 18 + 10 : 0);
  return { width, height: Math.max(54, height) };
}

export function computeMindMapLayout(
  mindMap: MindMapNode,
  layoutMode: LayoutMode,
  nodeShape: NodeShape,
  showInlineSummary: boolean,
  collapsedBranches: Record<string, boolean> = {}
): { nodes: PositionedNode[]; width: number; height: number } {
  const nodes: PositionedNode[] = [];
  const branches = mindMap.children ?? [];
  const rootSize = estimateNodeSize(mindMap, 0, showInlineSummary, nodeShape);

  const getBranchBlockHeight = (branch: MindMapNode) => {
    const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
    const isCollapsed = !!collapsedBranches[branch.id];
    const leaves = isCollapsed ? [] : branch.children ?? [];
    if (leaves.length === 0) return bSize.height + 28;
    const leavesSum = leaves.reduce((acc, leaf) => {
      const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
      return acc + lSize.height + 22;
    }, 0);
    return Math.max(bSize.height + 28, leavesSum);
  };

  if (layoutMode === 'horizontal') {
    const branchHeights = branches.map(getBranchBlockHeight);
    const totalHeight = Math.max(
      560,
      branchHeights.reduce((a, b) => a + b, 0) + 80
    );
    const rootX = 960;
    const branchX = 590;
    const leafX = 200;
    const rootY = totalHeight / 2;

    nodes.push({
      node: mindMap,
      x: rootX,
      y: rootY,
      ...rootSize,
      level: 0,
      branchIndex: 0,
    });

    let currentY = 40;
    branches.forEach((branch, bIdx) => {
      const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
      const blockH = branchHeights[bIdx];
      const branchY = currentY + blockH / 2;

      nodes.push({
        node: branch,
        x: branchX,
        y: branchY,
        ...bSize,
        level: 1,
        branchIndex: bIdx,
        parentX: rootX,
        parentY: rootY,
      });

      const isCollapsed = !!collapsedBranches[branch.id];
      const leaves = branch.children ?? [];
      if (!isCollapsed && leaves.length > 0) {
        let leafYCursor = currentY;
        leaves.forEach((leaf) => {
          const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
          const slotH = lSize.height + 22;
          const leafY = leafYCursor + slotH / 2;
          nodes.push({
            node: leaf,
            x: leafX,
            y: leafY,
            ...lSize,
            level: 2,
            branchIndex: bIdx,
            parentX: branchX,
            parentY: branchY,
          });
          leafYCursor += slotH;
        });
      }

      currentY += blockH;
    });

    return { nodes, width: 1180, height: totalHeight };
  }

  if (layoutMode === 'balanced') {
    const splitIdx = Math.ceil(branches.length / 2);
    const leftBranches = branches.slice(0, splitIdx);
    const rightBranches = branches.slice(splitIdx);

    const leftHeights = leftBranches.map(getBranchBlockHeight);
    const rightHeights = rightBranches.map(getBranchBlockHeight);
    const leftTotal = leftHeights.reduce((a, b) => a + b, 0);
    const rightTotal = rightHeights.reduce((a, b) => a + b, 0);
    const totalHeight = Math.max(600, leftTotal + 90, rightTotal + 90);

    const rootX = 830;
    const rootY = totalHeight / 2;

    nodes.push({
      node: mindMap,
      x: rootX,
      y: rootY,
      ...rootSize,
      level: 0,
      branchIndex: 0,
    });

    let leftY = (totalHeight - leftTotal) / 2;
    leftBranches.forEach((branch, i) => {
      const bIdx = i;
      const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
      const blockH = leftHeights[i];
      const branchY = leftY + blockH / 2;
      const branchX = 500;

      nodes.push({
        node: branch,
        x: branchX,
        y: branchY,
        ...bSize,
        level: 1,
        branchIndex: bIdx,
        parentX: rootX,
        parentY: rootY,
      });

      const isCollapsed = !!collapsedBranches[branch.id];
      const leaves = branch.children ?? [];
      if (!isCollapsed && leaves.length > 0) {
        let cursor = leftY;
        leaves.forEach((leaf) => {
          const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
          const slotH = lSize.height + 22;
          nodes.push({
            node: leaf,
            x: 185,
            y: cursor + slotH / 2,
            ...lSize,
            level: 2,
            branchIndex: bIdx,
            parentX: branchX,
            parentY: branchY,
          });
          cursor += slotH;
        });
      }
      leftY += blockH;
    });

    let rightY = (totalHeight - rightTotal) / 2;
    rightBranches.forEach((branch, i) => {
      const bIdx = splitIdx + i;
      const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
      const blockH = rightHeights[i];
      const branchY = rightY + blockH / 2;
      const branchX = 1160;

      nodes.push({
        node: branch,
        x: branchX,
        y: branchY,
        ...bSize,
        level: 1,
        branchIndex: bIdx,
        parentX: rootX,
        parentY: rootY,
      });

      const isCollapsed = !!collapsedBranches[branch.id];
      const leaves = branch.children ?? [];
      if (!isCollapsed && leaves.length > 0) {
        let cursor = rightY;
        leaves.forEach((leaf) => {
          const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
          const slotH = lSize.height + 22;
          nodes.push({
            node: leaf,
            x: 1475,
            y: cursor + slotH / 2,
            ...lSize,
            level: 2,
            branchIndex: bIdx,
            parentX: branchX,
            parentY: branchY,
          });
          cursor += slotH;
        });
      }
      rightY += blockH;
    });

    return { nodes, width: 1660, height: totalHeight };
  }

  if (layoutMode === 'vertical') {
    const colWidths = branches.map((branch) => {
      const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
      const maxLeafW = (branch.children ?? []).reduce((mx, leaf) => {
        return Math.max(mx, estimateNodeSize(leaf, 2, showInlineSummary, nodeShape).width);
      }, 0);
      return Math.max(bSize.width, maxLeafW) + 38;
    });

    const totalWidth = Math.max(
      960,
      colWidths.reduce((a, b) => a + b, 0) + 80
    );
    const rootX = totalWidth / 2;
    const rootY = 90;

    nodes.push({
      node: mindMap,
      x: rootX,
      y: rootY,
      ...rootSize,
      level: 0,
      branchIndex: 0,
    });

    let maxStackY = 380;
    let colCursorX = 40;

    branches.forEach((branch, bIdx) => {
      const colW = colWidths[bIdx];
      const branchX = colCursorX + colW / 2;
      const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);
      const branchY = 240 + bSize.height / 2;

      nodes.push({
        node: branch,
        x: branchX,
        y: branchY,
        ...bSize,
        level: 1,
        branchIndex: bIdx,
        parentX: rootX,
        parentY: rootY,
      });

      const isCollapsed = !!collapsedBranches[branch.id];
      const leaves = branch.children ?? [];
      let leafYCursor = branchY + bSize.height / 2 + 46;
      if (!isCollapsed && leaves.length > 0) {
        leaves.forEach((leaf) => {
          const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
          const leafY = leafYCursor + lSize.height / 2;
          nodes.push({
            node: leaf,
            x: branchX,
            y: leafY,
            ...lSize,
            level: 2,
            branchIndex: bIdx,
            parentX: branchX,
            parentY: branchY,
          });
          leafYCursor += lSize.height + 24;
        });
      }

      maxStackY = Math.max(maxStackY, leafYCursor + 40);
      colCursorX += colW;
    });

    return { nodes, width: totalWidth, height: maxStackY };
  }

  // Radial layout
  const visibleWeights = branches.map((b) => {
    const isCollapsed = !!collapsedBranches[b.id];
    return isCollapsed ? 1 : Math.max(1.4, (b.children ?? []).length);
  });
  const totalWeight = Math.max(1, visibleWeights.reduce((a, b) => a + b, 0));

  const branchRadius = Math.max(300, branches.length * 46);
  const leafRadius = branchRadius + 300;
  const canvasSize = (leafRadius + 210) * 2;
  const centerX = canvasSize / 2;
  const centerY = canvasSize / 2;

  nodes.push({
    node: mindMap,
    x: centerX,
    y: centerY,
    ...rootSize,
    level: 0,
    branchIndex: 0,
  });

  let currentAngle = -Math.PI / 2;
  branches.forEach((branch, bIdx) => {
    const wedge = (visibleWeights[bIdx] / totalWeight) * Math.PI * 2;
    const midAngle = currentAngle + wedge / 2;
    const bSize = estimateNodeSize(branch, 1, showInlineSummary, nodeShape);

    const branchX = centerX + Math.cos(midAngle) * branchRadius;
    const branchY = centerY + Math.sin(midAngle) * branchRadius;

    nodes.push({
      node: branch,
      x: branchX,
      y: branchY,
      ...bSize,
      level: 1,
      branchIndex: bIdx,
      parentX: centerX,
      parentY: centerY,
    });

    const isCollapsed = !!collapsedBranches[branch.id];
    const leaves = branch.children ?? [];
    if (!isCollapsed && leaves.length > 0) {
      const subStep = wedge / (leaves.length + 0.5);
      const startSub = currentAngle + subStep * 0.75;
      leaves.forEach((leaf, lIdx) => {
        const angle = startSub + lIdx * subStep;
        const rOffset = (lIdx % 2 === 1 ? 45 : 0) + (showInlineSummary ? 35 : 0);
        const lSize = estimateNodeSize(leaf, 2, showInlineSummary, nodeShape);
        const lx = centerX + Math.cos(angle) * (leafRadius + rOffset);
        const ly = centerY + Math.sin(angle) * (leafRadius + rOffset);
        nodes.push({
          node: leaf,
          x: lx,
          y: ly,
          ...lSize,
          level: 2,
          branchIndex: bIdx,
          parentX: branchX,
          parentY: branchY,
        });
      });
    }

    currentAngle += wedge;
  });

  return { nodes, width: canvasSize, height: canvasSize };
}
