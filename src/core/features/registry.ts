/**
 * Internal first-party feature registries for Markdown capabilities and shell
 * plugins. Entries are static TypeScript declarations bundled with the app;
 * there is no third-party runtime loading.
 */

/** Availability metadata for a registered feature. */
export type Availability =
  | {
      /** Documented `kind` property value. */
      kind: 'available';
    }
  | {
      /** Documented `kind` property value. */
      kind: 'unavailable';
      /** Documented `reason` property value. */
      reason: string;
    };

/** Descriptor for one optional Markdown capability. */
export interface CapabilityDescriptor {
  /** Documented `id` property value. */
  id: string;
  /** Documented `label` property value. */
  label: string;
  /** Documented `description` property value. */
  description: string;
  /** Documented `defaultEnabled` property value. */
  defaultEnabled: boolean;
  /** Documented `availability` property value. */
  availability: Availability;
}

/** Descriptor for one optional shell integration plugin. */
export interface ShellPluginDescriptor {
  /** Documented `id` property value. */
  id: string;
  /** Documented `label` property value. */
  label: string;
  /** Documented `description` property value. */
  description: string;
  /** Documented `defaultEnabled` property value. */
  defaultEnabled: boolean;
  /** Documented `scope` property value. */
  scope: 'notebook' | 'global';
  /** Documented `availability` property value. */
  availability: Availability;
}

/** Test whether a string is a non-empty lowercase kebab-case identifier. */
export function isKebabCase(value: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
}

/** Validate capability descriptors for unique ids, non-empty metadata, and availability reasons. */
export function validateCapabilityDescriptors(descriptors: readonly CapabilityDescriptor[]): void {
  const seen = new Set<string>();
  for (const descriptor of descriptors) {
    if (!isKebabCase(descriptor.id))
      throw new Error(`Invalid capability identifier: ${descriptor.id}`);
    if (seen.has(descriptor.id))
      throw new Error(`Duplicate capability identifier: ${descriptor.id}`);
    seen.add(descriptor.id);
    validateMetadata(
      'capability',
      descriptor.id,
      descriptor.label,
      descriptor.description,
      descriptor.availability
    );
  }
}

/** Validate shell plugin descriptors for unique ids, metadata, and availability reasons. */
export function validateShellPluginDescriptors(
  descriptors: readonly ShellPluginDescriptor[]
): void {
  const seen = new Set<string>();
  for (const descriptor of descriptors) {
    if (!isKebabCase(descriptor.id)) throw new Error(`Invalid plugin identifier: ${descriptor.id}`);
    if (seen.has(descriptor.id)) throw new Error(`Duplicate plugin identifier: ${descriptor.id}`);
    seen.add(descriptor.id);
    validateMetadata(
      'plugin',
      descriptor.id,
      descriptor.label,
      descriptor.description,
      descriptor.availability
    );
  }
}

/** Shared metadata validation for descriptors. */
function validateMetadata(
  kind: string,
  id: string,
  label: string,
  description: string,
  availability: Availability
): void {
  if (label.trim() === '' || description.trim() === '') {
    throw new Error(`${kind} ${id} has empty label or description`);
  }
  if (availability.kind === 'unavailable' && availability.reason.trim() === '') {
    throw new Error(`unavailable ${kind} ${id} has no reason`);
  }
}

/** Built-in capabilities in registry order. */
export const CAPABILITIES: readonly CapabilityDescriptor[] = [
  {
    id: 'toc',
    label: 'Table of Contents',
    description: 'Show a collapsible table of contents side panel beside the page',
    defaultEnabled: true,
    availability: { kind: 'available' }
  },
  {
    id: 'math',
    label: 'LaTeX Math',
    description: 'Render inline $...$ and display $$...$$ LaTeX formulas in Read view',
    defaultEnabled: true,
    availability: { kind: 'available' }
  },
  {
    id: 'mermaid',
    label: 'Mermaid Diagrams',
    description: 'Render fenced mermaid code blocks as diagrams in Read view',
    defaultEnabled: true,
    availability: { kind: 'available' }
  },
  {
    id: 'page-information',
    label: 'Page Information',
    description: 'Show backlinks, related pages, and page facts in page properties',
    defaultEnabled: true,
    availability: { kind: 'available' }
  },
  {
    id: 'tables',
    label: 'Tables',
    description: 'Render GitHub-style pipe tables in Read view',
    defaultEnabled: true,
    availability: { kind: 'available' }
  }
];

/** Built-in shell plugins in registry order. */
export const SHELL_PLUGINS: readonly ShellPluginDescriptor[] = [
  {
    id: 'tasks-explorer',
    label: 'Tasks Explorer',
    description: 'Show pending Markdown tasks from every page in the header bar',
    defaultEnabled: false,
    scope: 'notebook',
    availability: { kind: 'available' }
  },
  {
    id: 'journal',
    label: 'Journal',
    description: 'Open daily journal entries and show a calendar view in the sidebar',
    defaultEnabled: true,
    scope: 'notebook',
    availability: { kind: 'available' }
  },
  {
    id: 'productivity',
    label: 'Productivity',
    description: 'Capture ideas, organize projects and next actions, and review commitments',
    defaultEnabled: true,
    scope: 'notebook',
    availability: { kind: 'available' }
  },
  {
    id: 'github-markdown',
    label: 'GitHub Markdown',
    description: 'Render GitHub-flavored Markdown, alerts, footnotes, and safe HTML in Read view',
    defaultEnabled: true,
    scope: 'notebook',
    availability: { kind: 'available' }
  },
  {
    id: 'trash',
    label: 'Trash',
    description:
      'Keep deleted pages and resources recoverable and optionally empty them automatically',
    defaultEnabled: true,
    scope: 'notebook',
    availability: { kind: 'available' }
  },
  {
    id: 'breadcrumbs',
    label: 'Breadcrumbs',
    description: 'Show clickable page hierarchy breadcrumbs below the header',
    defaultEnabled: false,
    scope: 'global',
    availability: { kind: 'available' }
  }
];

/** Find a capability descriptor by id. */
export function capabilityDescriptorFor(id: string): CapabilityDescriptor | undefined {
  return CAPABILITIES.find((descriptor) => descriptor.id === id);
}

/** Find a plugin descriptor by id. */
export function pluginDescriptorFor(id: string): ShellPluginDescriptor | undefined {
  return SHELL_PLUGINS.find((descriptor) => descriptor.id === id);
}

validateCapabilityDescriptors(CAPABILITIES);
validateShellPluginDescriptors(SHELL_PLUGINS);
