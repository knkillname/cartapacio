/** Renderer-side Markdown AST and link context types for Read view. */

import type { LinkResolution } from '@core/links/index';

export interface MdNode {
  type: string;
  value?: string;
  depth?: number;
  ordered?: boolean | null;
  start?: number | null;
  checked?: boolean | null;
  url?: string;
  title?: string | null;
  lang?: string | null;
  alt?: string | null;
  headingOrdinal?: number;
  mathDisplay?: boolean;
  alertKind?: string;
  footnoteNumber?: number;
  footnoteRefId?: string;
  footnoteRefCount?: number;
  tag?: string;
  attrs?: Record<string, boolean>;
  autolink?: boolean;
  shortcode?: string;
  children?: MdNode[];
}

export interface ReadContext {
  workspaceId: string;
  linkStates: Record<string, LinkResolution>;
  onLink: (destination: string, label: string, state?: LinkResolution) => void;
  assetUrl: (relativePath: string) => string;
  mermaidEnabled: boolean;
}
