/** MCP prompt definitions and response builders. */

import { MCP_PROMPTS, validatePromptInput } from '../core/mcp/index.js';
import { McpError } from './errors.js';

interface PromptArgs {
  workspaceId?: unknown;
  path?: unknown;
  language?: unknown;
}

function languageLine(language: unknown): string {
  return typeof language === 'string' && language.trim() !== ''
    ? `Respond in ${language.trim()} unless the user explicitly requests another language.`
    : "Respond in the user's language.";
}

/** Build MCP prompt discovery entries from the shared catalog. */
export function listPromptEntries() {
  return MCP_PROMPTS.map((prompt) => {
    const properties = (prompt.input.properties ?? {}) as Record<string, { description?: string }>;
    const required = (prompt.input.required ?? []) as string[];
    return {
      name: prompt.name,
      description: prompt.description,
      arguments: Object.entries(properties).map(([name, schema]) => ({
        name,
        description: schema.description ?? name,
        required: required.includes(name)
      }))
    };
  });
}

/** Build a complete MCP GetPromptResult for one named prompt. */
export function getPromptResult(name: string, rawArgs: unknown) {
  const issue = validatePromptInput(name, rawArgs ?? {});
  if (issue) {
    if (issue.startsWith('Unknown prompt:')) throw new McpError('unknown-prompt', issue);
    throw new McpError('invalid-arguments', issue);
  }
  const args = (rawArgs ?? {}) as PromptArgs;
  const workspaceId = String(args.workspaceId);
  const language = languageLine(args.language);
  let text: string;
  if (name === 'review_pending_tasks') {
    text = [
      `Review pending tasks in Cartapacio workspace ${workspaceId}.`,
      `Call list_pending_tasks with workspaceId "${workspaceId}" first.`,
      'Group related tasks by source page, prioritize likely next steps, and cite page paths.',
      'Use read_page when task context is unclear; only call complete_task when the user explicitly asks to complete a task.',
      language
    ].join('\n');
  } else if (name === 'summarize_page') {
    const path = String(args.path);
    text = [
      `Summarize the Cartapacio page "${path}" in workspace ${workspaceId}.`,
      `Read it with read_page or the resource cartapacio://${workspaceId}/${path
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/')}.`,
      'Highlight the main ideas, structure, internal links, open questions, and concrete follow-up actions.',
      'Do not modify the page unless the user asks.',
      language
    ].join('\n');
  } else if (name === 'review_productivity') {
    text = [
      `Review productivity in Cartapacio workspace ${workspaceId}.`,
      `Call get_productivity_overview with workspaceId "${workspaceId}" and use read_page or cartapacio resources when a page needs context.`,
      'Summarize inbox items, next actions, projects, waiting items, scheduled commitments, someday items, and diagnostics.',
      'Propose concrete inbox clarifications, next actions, project outcomes, and follow-ups. Do not imply that you changed classifications, schedules, projects, or notes; those remain explicit user decisions in the desktop app.',
      language
    ].join('\n');
  } else {
    text = [
      `Review the organization of Cartapacio workspace ${workspaceId}.`,
      `Use list_pages, list_pending_tasks, search_pages, and get_page_properties with workspaceId "${workspaceId}".`,
      'Propose a concise organization plan for pages, tags, and links. Explain suggested renames or moves before making any change, and never delete content without explicit user approval.',
      language
    ].join('\n');
  }
  return {
    description: MCP_PROMPTS.find((prompt) => prompt.name === name)?.description ?? name,
    messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }]
  };
}
