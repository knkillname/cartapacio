/** Offline pure TypeScript Mermaid-to-SVG rendering for flowchart/sequence/class/state diagrams. */

export interface MermaidPalette {
  foreground: string;
  background: string;
  highContrast: boolean;
  fontFamily: string;
  fontSize: number;
  scale: number;
}

export interface RenderedDiagram {
  svg: string;
  width: number;
  height: number;
}

export interface MermaidRenderResult {
  key: string;
  diagram: RenderedDiagram | null;
  error: string | null;
}

const MAX_SOURCE_CHARS = 4000;
const MAX_CACHE_ENTRIES = 64;
const cache = new Map<string, RenderedDiagram>();
let renderCount = 0;

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** Return the first non-empty non-comment header keyword of Mermaid source. */
export function diagramType(source: string): string {
  for (const raw of source.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('%%')) continue;
    return line.split(/\s+/u)[0] ?? '';
  }
  return '';
}

function isSupportedHeader(header: string): boolean {
  return [
    'flowchart',
    'graph',
    'sequenceDiagram',
    'classDiagram',
    'stateDiagram',
    'stateDiagram-v2'
  ].includes(header);
}

/** Build a stable cache key from source, palette fields, and scale. */
export function mermaidCacheKey(source: string, palette: MermaidPalette): string {
  return [
    source,
    palette.foreground,
    palette.background,
    palette.highContrast ? 'hc' : 'normal',
    palette.fontFamily,
    Math.round(palette.fontSize * 100) / 100,
    Math.round(palette.scale * 100) / 100
  ].join('|');
}

interface FlowNode {
  id: string;
  label: string;
  shape: 'rect' | 'round' | 'diamond';
}

interface FlowEdge {
  from: string;
  to: string;
  label: string;
}

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseNodeToken(token: string): { node: FlowNode; rest: string } {
  const trimmed = token.trim();
  const idMatch = /^([A-Za-z0-9_][A-Za-z0-9_.]*)/u.exec(trimmed);
  if (!idMatch) return { node: { id: trimmed || '?', label: trimmed, shape: 'rect' }, rest: '' };
  const id = idMatch[1]!;
  let rest = trimmed.slice(id.length).trim();
  let label = id;
  let shape: FlowNode['shape'] = 'rect';
  if (rest.startsWith('[[')) {
    const end = rest.indexOf(']]');
    if (end > 2) {
      label = rest.slice(2, end).trim();
      rest = rest.slice(end + 2).trim();
    }
  } else if (rest.startsWith('(')) {
    const end = rest.indexOf(')');
    if (end > 1) {
      const raw = rest.startsWith('((') ? rest.slice(2, end) : rest.slice(1, end);
      label = raw.trim();
      shape = 'round';
      rest = rest.slice(end + 1).trim();
    }
  } else if (rest.startsWith('{')) {
    const end = rest.indexOf('}');
    if (end > 1) {
      label = rest.slice(1, end).trim();
      shape = 'diamond';
      rest = rest.slice(end + 1).trim();
    }
  } else if (rest.startsWith('[')) {
    const end = rest.indexOf(']');
    if (end > 1) {
      label = rest.slice(1, end).trim();
      rest = rest.slice(end + 1).trim();
    }
  }
  return { node: { id, label: stripQuotes(label) || id, shape }, rest };
}

function splitChain(line: string): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const byId = new Map<string, FlowNode>();
  const upsert = (node: FlowNode): FlowNode => {
    const existing = byId.get(node.id);
    if (existing) {
      if (node.label !== node.id) existing.label = node.label;
      return existing;
    }
    byId.set(node.id, node);
    nodes.push(node);
    return node;
  };
  const text = line.replace(/;\s*$/u, '').trim();
  if (text === '') return { nodes, edges };
  const arrow = /^(.*?)(-{2,}>|-{3,}|-\.->|={2,}>|==>)(?:\|([^|]*)\|)?\s*(.*)$/u;
  let remaining = text;
  let previous: FlowNode | null = null;
  while (remaining.trim() !== '') {
    const parsed = parseNodeToken(remaining);
    let node = upsert(parsed.node);
    if (parsed.rest === '') {
      if (previous) edges.push({ from: previous.id, to: node.id, label: '' });
      break;
    }
    const match = arrow.exec(parsed.rest.startsWith('-- ') ? `X ${parsed.rest}` : parsed.rest);
    if (!match) {
      // Non-edge statement; stop parsing this chain.
      break;
    }
    let edgeLabel = match[3]?.trim() ?? '';
    let restAfter = match[4] ?? '';
    if (parsed.rest.startsWith('-- ')) {
      const labelled = /^--\s+(.*?)\s+-->\s*(.*)$/u.exec(parsed.rest);
      if (labelled) {
        edgeLabel = labelled[1] ?? '';
        restAfter = labelled[2] ?? '';
      }
    }
    const targetParsed = parseNodeToken(restAfter);
    if (targetParsed.node.id === '') break;
    node = upsert(targetParsed.node);
    if (previous) edges.push({ from: previous.id, to: node.id, label: edgeLabel });
    else edges.push({ from: parsed.node.id, to: node.id, label: edgeLabel });
    previous = node;
    remaining = targetParsed.rest.trim();
    if (!remaining.startsWith('-') && !remaining.startsWith('=')) {
      if (remaining !== '') upsert(parseNodeToken(remaining).node);
      break;
    }
    remaining = `${targetParsed.node.id}${remaining}`;
  }
  return { nodes, edges };
}

interface GraphModel {
  direction: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

function parseGraph(source: string, header: string): GraphModel | { error: string } {
  const lines = source.split(/\r?\n/u).map((line) => line.trim());
  const firstIndex = lines.findIndex((line) => line !== '' && !line.startsWith('%%'));
  const headerLine = lines[firstIndex] ?? '';
  const parts = headerLine.split(/\s+/u);
  const candidate = (parts[1] ?? 'TD').toUpperCase();
  const direction =
    header === 'flowchart' || header === 'graph'
      ? ['LR', 'RL', 'TB', 'TD', 'BT'].includes(candidate)
        ? candidate
        : 'TD'
      : 'TD';
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const seen = new Map<string, FlowNode>();
  const addNode = (node: FlowNode): void => {
    if (seen.has(node.id)) return;
    seen.set(node.id, node);
    nodes.push(node);
  };
  for (let index = firstIndex + 1; index < lines.length; index += 1) {
    const raw = lines[index]!;
    if (raw === '' || raw.startsWith('%%')) continue;
    if (raw === '}' || raw.endsWith('{')) continue;
    if (header === 'classDiagram' || header.startsWith('stateDiagram')) {
      if (raw.startsWith('class ')) {
        const name = raw.slice(6).trim().split(/\s+/u)[0] ?? '';
        if (name !== '') addNode({ id: name, label: name, shape: 'rect' });
        continue;
      }
      if (raw.startsWith('state "') && raw.includes('" as ')) {
        const match = /^state\s+"([^"]+)"\s+as\s+(\S+)/u.exec(raw);
        if (match) addNode({ id: match[2]!, label: match[1]!, shape: 'round' });
        continue;
      }
      const relation =
        /^([A-Za-z0-9_][\w.-]*)\s*(?:[-=.]{2,}>)\s*([A-Za-z0-9_][\w.-]*)\s*(?::\s*(.*))?$/u.exec(
          raw
        );
      if (relation) {
        addNode({ id: relation[1]!, label: relation[1]!, shape: 'rect' });
        addNode({ id: relation[2]!, label: relation[2]!, shape: 'rect' });
        edges.push({ from: relation[1]!, to: relation[2]!, label: relation[3]?.trim() ?? '' });
        continue;
      }
      const stateNode = parseNodeToken(raw);
      if (stateNode.node.id !== '') addNode(stateNode.node);
      continue;
    }
    const chain = splitChain(raw);
    for (const node of chain.nodes) addNode(node);
    edges.push(...chain.edges);
  }
  if (nodes.length === 0) return { error: 'diagram has no nodes' };
  return { direction, nodes, edges };
}

function layoutGraph(model: GraphModel): {
  positions: Map<string, { x: number; y: number; width: number; height: number }>;
  width: number;
  height: number;
} {
  const levels = new Map<string, number>();
  for (const node of model.nodes) levels.set(node.id, 0);
  for (let pass = 0; pass < model.nodes.length; pass += 1) {
    let changed = false;
    for (const edge of model.edges) {
      const source = levels.get(edge.from) ?? 0;
      const target = levels.get(edge.to) ?? 0;
      if (target < source + 1 && target >= 0) {
        levels.set(edge.to, source + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const byLevel = new Map<number, FlowNode[]>();
  for (const node of model.nodes) {
    const level = levels.get(node.id) ?? 0;
    const list = byLevel.get(level) ?? [];
    list.push(node);
    byLevel.set(level, list);
  }
  const horizontal = model.direction === 'LR' || model.direction === 'RL';
  const dimensions = new Map<string, { width: number; height: number }>();
  for (const node of model.nodes) {
    const width = Math.max(64, Math.min(260, node.label.length * 8 + 28));
    dimensions.set(node.id, { width, height: node.shape === 'diamond' ? 54 : 38 });
  }
  const gap = 44;
  const margin = 16;
  const positions = new Map<string, { x: number; y: number; width: number; height: number }>();
  const orderedLevels = [...byLevel.keys()].sort((a, b) => a - b);
  let maxCross = 0;
  let mainSize = margin;
  for (const level of orderedLevels) {
    const nodes = byLevel.get(level)!;
    let maxWidth = 0;
    let maxHeight = 0;
    let cross = margin;
    for (const node of nodes) {
      const size = dimensions.get(node.id)!;
      maxWidth = Math.max(maxWidth, size.width);
      maxHeight = Math.max(maxHeight, size.height);
      if (horizontal) {
        positions.set(node.id, {
          x: mainSize,
          y: cross,
          width: size.width,
          height: size.height
        });
        cross += size.height + gap;
      } else {
        positions.set(node.id, {
          x: cross,
          y: mainSize,
          width: size.width,
          height: size.height
        });
        cross += size.width + gap;
      }
    }
    maxCross = Math.max(maxCross, cross - gap + margin);
    mainSize += (horizontal ? maxWidth : maxHeight) + gap;
  }
  const totalMain = mainSize - gap + margin;
  const width = Math.max(160, horizontal ? totalMain : maxCross);
  const height = Math.max(80, horizontal ? maxCross : totalMain);
  if (model.direction === 'RL') {
    for (const position of positions.values()) position.x = width - position.x - position.width;
  } else if (model.direction === 'BT') {
    for (const position of positions.values()) position.y = height - position.y - position.height;
  }
  return { positions, width, height };
}

function wrapLines(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(/\s+/u);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current === '') current = word;
    else if (`${current} ${word}`.length <= maxChars) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current !== '') lines.push(current);
  return lines.length > 0 ? lines.slice(0, 3) : [text.slice(0, maxChars)];
}

function renderGraphSvg(
  source: string,
  header: string,
  palette: MermaidPalette
): RenderedDiagram | { error: string } {
  const parsed = parseGraph(source, header);
  if ('error' in parsed) return parsed;
  const model = parsed;
  const layout = layoutGraph(model);
  const foreground = escapeXml(palette.foreground);
  const background = escapeXml(palette.background);
  const font = escapeXml(palette.fontFamily || 'system-ui, sans-serif');
  const fontSize = Math.max(10, palette.fontSize);
  const strokeWidth = palette.highContrast ? 2 : 1.5;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${formatNumber(layout.width)} ${formatNumber(layout.height)}" role="img" aria-hidden="true" font-family="${font}" font-size="${formatNumber(fontSize)}">`
  );
  parts.push(
    `<defs><marker id="cp-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${foreground}"/></marker></defs>`
  );
  parts.push(
    `<rect x="0" y="0" width="${formatNumber(layout.width)}" height="${formatNumber(layout.height)}" fill="${background}"/>`
  );
  for (const edge of model.edges) {
    const from = layout.positions.get(edge.from);
    const to = layout.positions.get(edge.to);
    if (!from || !to) continue;
    const x1 = from.x + from.width / 2;
    const y1 = from.y + from.height / 2;
    const x2 = to.x + to.width / 2;
    const y2 = to.y + to.height / 2;
    parts.push(
      `<line x1="${formatNumber(x1)}" y1="${formatNumber(y1)}" x2="${formatNumber(x2)}" y2="${formatNumber(y2)}" stroke="${foreground}" stroke-width="${strokeWidth}" marker-end="url(#cp-arrow)"/>`
    );
    if (edge.label !== '') {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      parts.push(
        `<rect x="${formatNumber(mx - Math.min(80, edge.label.length * 4 + 8))}" y="${formatNumber(my - fontSize)}" width="${formatNumber(Math.min(160, edge.label.length * 8 + 16))}" height="${formatNumber(fontSize + 8)}" fill="${background}" opacity="0.92"/>`
      );
      parts.push(
        `<text x="${formatNumber(mx)}" y="${formatNumber(my + 2)}" text-anchor="middle" fill="${foreground}">${escapeXml(edge.label)}</text>`
      );
    }
  }
  for (const node of model.nodes) {
    const box = layout.positions.get(node.id);
    if (!box) continue;
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;
    if (node.shape === 'diamond') {
      parts.push(
        `<polygon points="${formatNumber(centerX)},${formatNumber(box.y)} ${formatNumber(box.x + box.width)},${formatNumber(centerY)} ${formatNumber(centerX)},${formatNumber(box.y + box.height)} ${formatNumber(box.x)},${formatNumber(centerY)}" fill="${background}" stroke="${foreground}" stroke-width="${strokeWidth}"/>`
      );
    } else {
      const radius = node.shape === 'round' ? box.height / 2 : 6;
      parts.push(
        `<rect x="${formatNumber(box.x)}" y="${formatNumber(box.y)}" width="${formatNumber(box.width)}" height="${formatNumber(box.height)}" rx="${formatNumber(radius)}" fill="${background}" stroke="${foreground}" stroke-width="${strokeWidth}"/>`
      );
    }
    const lines = wrapLines(node.label, Math.max(8, Math.floor(box.width / (fontSize * 0.6))));
    const lineHeight = fontSize * 1.2;
    const startY = centerY - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
    lines.forEach((line, index) => {
      parts.push(
        `<text x="${formatNumber(centerX)}" y="${formatNumber(startY + index * lineHeight)}" text-anchor="middle" fill="${foreground}">${escapeXml(line)}</text>`
      );
    });
  }
  parts.push('</svg>');
  return { svg: parts.join(''), width: layout.width, height: layout.height };
}

function renderSequenceSvg(
  source: string,
  palette: MermaidPalette
): RenderedDiagram | { error: string } {
  const lines = source.split(/\r?\n/u).map((line) => line.trim());
  const participants: { id: string; label: string }[] = [];
  const messages: { from: string; to: string; text: string; dashed: boolean }[] = [];
  const ensure = (id: string, label?: string): void => {
    if (id === '') return;
    if (!participants.some((item) => item.id === id)) participants.push({ id, label: label ?? id });
  };
  for (const raw of lines.slice(1)) {
    if (raw === '' || raw.startsWith('%%')) continue;
    const participant = /^(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/u.exec(raw);
    if (participant) {
      ensure(participant[1]!, participant[2]?.trim() ?? participant[1]!);
      continue;
    }
    const message = /^(\S+?)\s*(-->>|->>|-->|->)\s*(\S+?)\s*:\s*(.+)$/u.exec(raw);
    if (message) {
      ensure(message[1]!);
      ensure(message[3]!);
      messages.push({
        from: message[1]!,
        to: message[3]!,
        text: message[4]!.trim(),
        dashed: message[2]!.includes('--')
      });
      continue;
    }
    if (raw.startsWith('Note ') || raw.startsWith('loop ') || raw === 'end') continue;
    return { error: `unsupported sequence statement: ${raw}` };
  }
  if (participants.length === 0) return { error: 'sequence diagram has no participants' };
  const foreground = escapeXml(palette.foreground);
  const background = escapeXml(palette.background);
  const font = escapeXml(palette.fontFamily || 'system-ui, sans-serif');
  const fontSize = Math.max(10, palette.fontSize);
  const spacing = Math.max(130, fontSize * 8 + 48);
  const width = participants.length * spacing + 32;
  const height = 70 + Math.max(1, messages.length) * 44 + 24;
  const xFor = (id: string): number =>
    16 + participants.findIndex((item) => item.id === id) * spacing + spacing / 2;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${formatNumber(width)} ${formatNumber(height)}" role="img" aria-hidden="true" font-family="${font}" font-size="${formatNumber(fontSize)}">`
  );
  parts.push(
    `<defs><marker id="cp-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${foreground}"/></marker></defs>`
  );
  parts.push(
    `<rect x="0" y="0" width="${formatNumber(width)}" height="${formatNumber(height)}" fill="${background}"/>`
  );
  for (const participant of participants) {
    const x = xFor(participant.id);
    parts.push(
      `<rect x="${formatNumber(x - spacing / 2 + 12)}" y="12" width="${formatNumber(spacing - 24)}" height="36" rx="6" fill="${background}" stroke="${foreground}" stroke-width="1.5"/>`
    );
    parts.push(
      `<text x="${formatNumber(x)}" y="35" text-anchor="middle" fill="${foreground}">${escapeXml(participant.label)}</text>`
    );
    parts.push(
      `<line x1="${formatNumber(x)}" y1="48" x2="${formatNumber(x)}" y2="${formatNumber(height - 16)}" stroke="${foreground}" stroke-width="1" stroke-dasharray="4 4"/>`
    );
  }
  messages.forEach((message, index) => {
    const y = 82 + index * 44;
    const x1 = xFor(message.from);
    const x2 = xFor(message.to);
    parts.push(
      `<line x1="${formatNumber(x1)}" y1="${formatNumber(y)}" x2="${formatNumber(x2)}" y2="${formatNumber(y)}" stroke="${foreground}" stroke-width="1.5" ${message.dashed ? 'stroke-dasharray="5 4" ' : ''}marker-end="url(#cp-arrow)"/>`
    );
    parts.push(
      `<text x="${formatNumber((x1 + x2) / 2)}" y="${formatNumber(y - 8)}" text-anchor="middle" fill="${foreground}">${escapeXml(message.text)}</text>`
    );
  });
  parts.push('</svg>');
  return { svg: parts.join(''), width, height };
}

/** Render Mermaid source to SVG using the supplied theme palette, caching successes. */
export function renderMermaid(source: string, palette: MermaidPalette): MermaidRenderResult {
  const key = mermaidCacheKey(source, palette);
  const cached = cache.get(key);
  if (cached) return { key, diagram: cached, error: null };
  if (source.trim() === '') return { key, diagram: null, error: 'diagram source is empty' };
  if ([...source].length > MAX_SOURCE_CHARS) {
    return { key, diagram: null, error: 'diagram source is too long' };
  }
  const header = diagramType(source);
  if (!isSupportedHeader(header)) {
    return { key, diagram: null, error: `unsupported diagram: ${header || 'missing header'}` };
  }
  renderCount += 1;
  let result: RenderedDiagram | { error: string };
  if (header === 'sequenceDiagram') {
    result = renderSequenceSvg(source, palette);
  } else {
    result = renderGraphSvg(source, header, palette);
  }
  if ('error' in result) return { key, diagram: null, error: result.error };
  cache.set(key, result);
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return { key, diagram: result, error: null };
}

/** Diagnostics used by tests to verify cache reuse and fresh renders. */
export function mermaidRenderStats(): { renders: number; cacheSize: number } {
  return { renders: renderCount, cacheSize: cache.size };
}

/** Clear cached diagrams and counters (used by tests). */
export function clearMermaidCache(): void {
  cache.clear();
  renderCount = 0;
}
