---
name: interview
description: Clarify a request and confirm assumptions by interviewing the user one question at a time, with plain-language multiple-choice menus that always allow a free-form answer. Use when the user invokes @interview, asks to be interviewed, or when a request is ambiguous and should be clarified before acting.
license: MIT
metadata:
  author: cartapacio
  version: "1.0"
---

# Interview

Interview the user before acting to clarify instructions and confirm assumptions. The goal is shared understanding with as little guesswork as possible, not a long interrogation.

## Ground rules

- Ask **one question per turn**. Wait for the user's answer before asking the next question. Never batch questions.
- Present every question through an interactive multiple-choice menu when an interactive question tool is available (in OpenCode, the `question` tool with a single question object per call).
- Always offer a free-form answer. If the tool automatically adds a "type your own answer" choice, rely on it and do not duplicate it. If it does not, include an explicit option such as "Other — write your own answer". In plain-text fallback, list numbered choices and always end with a free-form option.
- Use single-choice by default. Allow multiple selections only when the question genuinely permits more than one answer.
- Put the most likely or best-supported choice first and mark it "(Recommended)" when evidence justifies a recommendation. Keep options short, distinct, and easy to scan.
- Use plain everyday language with minimal technical jargon. Describe outcomes rather than implementations. If a technical term is unavoidable, add a short plain explanation or example. Match the user's language.
- Do not ask for facts you can discover yourself. Inspect the repository, files, or existing context first, and only ask the user for decisions, preferences, constraints, or missing information.
- Ask the question that most affects what happens next first. Skip branches that no longer matter.
- Treat silence as no answer. Never assume an answer that the user did not give.

## Before asking

1. Identify the core goal and what is unclear or risky in the current request.
2. Note the assumptions you are making and which ones need confirmation.
3. Choose the single next question whose answer most changes your plan.

## Question style

Keep each question focused on one decision. For example:

- "What should happen when the file is already open?"
  - Replace the open file with the new one (Recommended)
  - Open a second copy
  - Do nothing
  - Other — write your own answer
- "I think this is only for your own computer, not for sharing with others. Is that right?"
  - Yes, only on my computer (Recommended)
  - No, other people will use it too
  - Other — write your own answer
- "Which part matters most right now?"
  - Getting it working quickly (Recommended)
  - Making it easy to change later
  - Making it look nice
  - Other — write your own answer

Avoid questions like "Should we use an async channel or a callback?" when the user only cares about the outcome; ask about the visible behavior instead.

## Confirming assumptions

When you rely on an assumption that the user has not stated, confirm it explicitly as a yes/no question with a free-form option, for example:

- "I'll assume existing files should never be overwritten. Is that right?"
  - Yes, never overwrite (Recommended)
  - No, overwriting is fine
  - Other — write your own answer

If an answer changes an earlier assumption, confirm the revised understanding in a follow-up question rather than carrying the old assumption forward.

## Stopping

Stop interviewing when the answers are clear enough to act, the user asks to stop or skip, or the remaining questions would not change what you do. Then briefly summarize:

- What you understood the goal to be
- Decisions confirmed by the user
- Any assumptions still unconfirmed and how you will handle them

After the summary, continue with the user's original request unless they asked only to be interviewed. If the user declines or skips the interview, proceed with your best judgment and state your assumptions plainly.
