# Graph Report - cartapacio  (2026-12-29)

## Corpus Check
- Large corpus: 837 files · ~554,504 words. Semantic extraction will be expensive (many Claude tokens). Consider running on a subfolder.

## Summary
- 2247 nodes · 6416 edges · 90 communities (81 shown, 9 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 379 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Dialog Components and Keybindings
- Markdown Capabilities and Plugins
- Config Editor Helpers
- Main App Shell State
- Capability and Plugin Guides
- Note Serialization and Paths
- Productivity Action UI
- Config Editor and State Bindings
- Core Model Types and Paths
- Job Runner and Worker Ports
- Notebook Session DTO Handling
- Byte and Path Codec
- Date, Locale, and Formatting
- Productivity Review and Layout
- RelPath Validation and Asset Protocol
- Catalog and Config Parsing
- Mermaid Diagram Node Rendering
- Markdown Link, Task, and Tag Extraction
- Note Codec and Save Conflicts
- Notebook Reconcile and Scanning
- IPC Channels and Crypto Ports
- Localization Catalogs and DTOs
- Color and Contrast Utilities
- MCP Runtime Operations
- Productivity Workflow Mutations
- App Model DTOs and Config Loading
- Notebook Settings Dialog
- Productivity Inbox Component
- Workspace and Platform Ports
- Filesystem Ports and Recovery Store
- App Lifecycle Close Coordinator
- Task Parsing and Productivity Model
- Markdown AST Extensions
- Theme Provider and Appearance
- GitHub Markdown Parsing and Emoji
- Search Bar and Search DTOs
- Reading Typography Helpers
- Reading Typography Model
- Core Index and Typography Tokens
- MCP Prompt and Tool Validation
- CodeMirror and Source Builder
- Productivity Service and Snapshot
- Search Normalization and Ranking
- Application Stylesheet Tokens
- KaTeX Math Node Rendering
- Platform Path Implementations
- Task Metadata Formatting
- Layout Icon and Menu Components
- MCP Server and OpenMCP Manifest
- Path Utilities and Notebook Scan
- Notebook Location Targets
- Markdown Node Rendering and Focus
- i18n Catalog Loader and API
- Resource Mutation and Delete DTOs
- Edit View and Editor Creation
- Theme Palette Definitions
- Journal Date Dialog
- Link Resolution and Read View
- Feature and Plugin Resolution
- Default App Preferences
- App State and Preferences Store
- Feature Registry and Capabilities
- Link Destination Rewrites
- Properties Dialog and Tags
- Trash Dialog and Confirmations
- Electron Window and Security
- Markdown Parser Expressions
- PO Catalog Parsing and Localization
- Preload Bridge API
- File Watcher Implementation
- Markdown Preview and Hashing
- Syntax Highlighting
- Workspace Root Authorization
- Productivity Layout Dialog
- Navigation History
- macOS Open File Queue
- MCP Runtime Support
- Plural Form Parsing
- Theme Palette Derivation
- Text Field Component
- i18n Message Formatting
- Mnemonic Allocation and i18n Runtime
- Core Result and Error Helpers
- Notebook Illustration Artwork
- Switch Row Component
- Main Window Screenshot Elements
- Markdown Editor Handle
- Notebook Resource Listing
- Resources Example Diagram
- App Icon

## God Nodes (most connected - your core abstractions)
1. `RelPath` - 130 edges
2. `asRelPath()` - 122 edges
3. `t()` - 97 edges
4. `NotebookService` - 77 edges
5. `useNotebookStore` - 56 edges
6. `pageContentPath()` - 53 edges
7. `NodeStorageAdapter` - 48 edges
8. `registerNotebookHandlers()` - 48 edges
9. `McpRuntime` - 45 edges
10. `WorkspaceId` - 44 edges

## Surprising Connections (you probably didn't know these)
- `Renderer Content Security Policy` --semantically_similar_to--> `Safe HTML Allowlist and Sanitization`  [INFERRED] [semantically similar]
  src/renderer/index.html → docs/user-guide/github-markdown.md
- `previewHeadings()` --calls--> `collectHeadings()`  [EXTRACTED]
  src/core/document/preview.ts → src/core/document/markdown.ts
- `add()` --calls--> `localeCandidates()`  [EXTRACTED]
  src/electron/main/adapters/locale.ts → src/core/i18n/runtime.ts
- `MarkdownEditorOptions` --references--> `LinkResolution`  [EXTRACTED]
  src/renderer/src/editor/codemirror.ts → src/core/links/classify.ts
- `pendingContentPath()` --calls--> `pageContentPath()`  [EXTRACTED]
  src/core/links/classify.ts → src/core/model/paths.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Strict Verification and Release Gate Flow** — docs_development_verification_verify_script, docs_development_release_checklist_release_checklist, docs_development_scenario_coverage_scenario_coverage, docs_development_spec_parity_spec_parity_audit [EXTRACTED 1.00]
- **gettext Catalog and Locale Verification Pipeline** — docs_development_internationalization_gettext_catalog_workflow, docs_development_internationalization_source_only_catalog_policy, docs_development_translation_glossary_translation_glossary, docs_development_locale_verification_manual_locale_checklist [EXTRACTED 1.00]
- **Capability and Shell Plugin Extension Workflow** — docs_development_adding_a_markdown_capability_capability_descriptor, docs_development_adding_a_shell_plugin_shell_plugin_descriptor, docs_development_openspec_workflow_openspec_change_artifacts [EXTRACTED 1.00]
- **Offline In-Process Read-View Rendering and Sanitization** — docs_user_guide_latex_math_latex_math, docs_user_guide_latex_math_katex_offline_renderer, docs_user_guide_mermaid_diagrams_mermaid_diagrams, docs_user_guide_mermaid_diagrams_typescript_mermaid_renderer, docs_user_guide_github_markdown_github_markdown, docs_user_guide_github_markdown_safe_html_sanitization, docs_user_guide_tables_tables [INFERRED 0.85]
- **Notebook Configuration and Capability Override Flow** — docs_user_guide_notebooks_cartapacio_toml, docs_user_guide_notebooks_notebook_settings_dialog, docs_user_guide_notebooks_ignored_folders, docs_user_guide_notebooks_page_template, docs_user_guide_preferences_and_plugins_capabilities_and_plugins, docs_user_guide_preferences_and_plugins_preferences [INFERRED 0.85]
- **Explicit Save, Conflict Resolution, and Crash Recovery Flow** — docs_user_guide_reading_and_editing_edit_view, docs_user_guide_reading_and_editing_explicit_save_model, docs_user_guide_reading_and_editing_crash_recovery, docs_user_guide_reading_and_editing_external_change_conflict, docs_user_guide_reading_and_editing_pending_drafts [INFERRED 0.85]
- **Three-Pane Notebook Workspace Layout** — docs_assets_readme_screenshot_sidebar, docs_assets_readme_screenshot_document_editor, docs_assets_readme_screenshot_contents_panel [EXTRACTED 1.00]
- **Page.md owns Page/ resource bundle** — docs_user_guide_resources_example_cartapacio_resources_example_diagram, docs_user_guide_resources_example_page_md_bundle_owner, docs_user_guide_resources_example_page_bundle [EXTRACTED 1.00]
- **Notebook Illustration Visual Composition** — src_renderer_src_assets_notebook_illustration_notebook_cover, src_renderer_src_assets_notebook_illustration_paper_pages, src_renderer_src_assets_notebook_illustration_pencil, src_renderer_src_assets_notebook_illustration_pastel_gradient_background, src_renderer_src_assets_notebook_illustration_decorative_accents [INFERRED 0.95]

## Communities (90 total, 9 thin omitted)

### Community 0 - "Dialog Components and Keybindings"
Cohesion: 0.05
Nodes (52): accessKeys, emit, accessKeys, emit, props, accessKeys, emit, ContextMenuItem (+44 more)

### Community 1 - "Markdown Capabilities and Plugins"
Cohesion: 0.06
Nodes (69): GitHub Markdown, Bundled Offline Emoji Shortcodes, Safe HTML Allowlist and Sanitization, Journal Calendar, Journal Folder and YYYY/MM/YYYY-MM-DD Layout, Journal Shell Plugin, Bundled KaTeX Offline Renderer, LaTeX Math Capability (+61 more)

### Community 2 - "Config Editor Helpers"
Cohesion: 0.07
Nodes (57): applyConfigEdit(), ConfigEditResult, createsFile(), emptyConfig(), ensureTrailingNewline(), escapeRegExp(), findSection(), findTopLevelKey() (+49 more)

### Community 3 - "Main App Shell State"
Cohesion: 0.03
Nodes (54): aboutOpen, app, appInfo, breadcrumbsActive, breadcrumbsVisible, contextItems, contextNode, contextOpen (+46 more)

### Community 4 - "Capability and Plugin Guides"
Cohesion: 0.06
Nodes (63): Collaborating Guide, CapabilityDescriptor Registry, Adding a Markdown Capability Guide, MarkdownFeatures Capability Gating, Notebook vs Global Plugin Scope, ShellPluginDescriptor Registry, Adding a Shell Plugin Guide, API Documentation Guide (+55 more)

### Community 5 - "Note Serialization and Paths"
Cohesion: 0.11
Nodes (49): createNote(), serializeNote(), compareRelPaths(), joinRelPath(), pageContentPath(), parentPath(), entryDays(), monthGrid() (+41 more)

### Community 6 - "Productivity Action UI"
Cohesion: 0.05
Nodes (43): filterNextActions(), ProductivityAction, accessibleLabel, emit, energy, metadata, props, actionError (+35 more)

### Community 7 - "Config Editor and State Bindings"
Cohesion: 0.10
Nodes (36): ConfigEdit, brokenReasonMessage(), PageLinkDto, ResourceEntryDto, journal, changeMonth(), openPage(), app (+28 more)

### Community 8 - "Core Model Types and Paths"
Cohesion: 0.12
Nodes (20): PathProblem, RelPath, DirEntry, EntryKind, FileBaseline, NotebookSnapshot, SaveConflict, StorageCapabilities (+12 more)

### Community 9 - "Job Runner and Worker Ports"
Cohesion: 0.07
Nodes (16): JobHandle, JobKind, JobRequest, JobRunner, acceptsJobResult(), JobRecord, JobRegistry, InlineJobRunner (+8 more)

### Community 10 - "Notebook Session DTO Handling"
Cohesion: 0.11
Nodes (15): NotebookOpenResult, SavePageTagsResultDto, remapPath(), lastPageFor(), recordLastPage(), recordRecentNotebook(), requireObject(), requireStringField() (+7 more)

### Community 11 - "Byte and Path Codec"
Cohesion: 0.09
Nodes (36): decodeBytes(), decodePath(), encodeBytes(), encodePath(), fnv1a64(), hexValue(), SAFE_BYTES, snapshotKey() (+28 more)

### Community 12 - "Date, Locale, and Formatting"
Cohesion: 0.07
Nodes (32): formatCalendarMonth(), formatLocaleDateTime(), formatLocaleFileSize(), intlLocaleTag(), weekdayLabelsMonday(), DateParts, dayButtons, days (+24 more)

### Community 13 - "Productivity Review and Layout"
Cohesion: 0.11
Nodes (37): completeProductivityLayout(), ProductivityLayoutInput, findUniqueBlock(), formatCaptureBlock(), ProjectStatus, removeListBlock(), completeReviewSection(), defaultReviewState() (+29 more)

### Community 14 - "RelPath Validation and Asset Protocol"
Cohesion: 0.08
Nodes (28): validateRelPath(), AssetProtocolResponse, assetProtocolResponse(), errorResponse(), IMAGE_MIME, resolveAssetProtocolRequest(), BLOCKED_EXTENSIONS, ElectronOpener (+20 more)

### Community 15 - "Catalog and Config Parsing"
Cohesion: 0.06
Nodes (30): configOutput, language, notebookSummary, pageData, pageMutation, pagePath, pageScope, pageSummary (+22 more)

### Community 16 - "Mermaid Diagram Node Rendering"
Cohesion: 0.08
Nodes (29): app, container, fencedSource, props, readCssVar(), result, revision, state (+21 more)

### Community 17 - "Markdown Link, Task, and Tag Extraction"
Cohesion: 0.11
Nodes (31): collectHeadings(), extractLinks(), extractTasks(), visit(), getTags(), setTags(), pageBaseFromContent(), collectPageBases() (+23 more)

### Community 18 - "Note Codec and Save Conflicts"
Cohesion: 0.09
Nodes (32): RFC-3339, RFC-3986, classifySaveConflict(), draftNote(), equalBytes(), HeaderInspection, inspectNoteHeader(), isValidTimestamp() (+24 more)

### Community 19 - "Notebook Reconcile and Scanning"
Cohesion: 0.10
Nodes (26): isRelPath(), FileStat, PageNode, reconcileNotebook(), ReconcileResult, AddResourcesOptions, ScanOptions, clearIndexSnapshot() (+18 more)

### Community 20 - "IPC Channels and Crypto Ports"
Cohesion: 0.09
Nodes (22): IPC_CHANNELS, IPC_EVENTS, IpcChannel, IpcEvent, IpcEventType, IpcFailureResponse, IpcRequest, IpcResponse (+14 more)

### Community 21 - "Localization Catalogs and DTOs"
Cohesion: 0.07
Nodes (15): PageDto, PendingTaskDto, findTrail(), notebook, trail, emit, onContext(), onKeydown() (+7 more)

### Community 22 - "Color and Contrast Utilities"
Cohesion: 0.13
Nodes (30): BLACK, blendToward(), BODY_TEXT_MIN_CONTRAST, colorsEqual(), contrastRatio(), ensureContrast(), LARGE_TEXT_MIN_CONTRAST, linearChannel() (+22 more)

### Community 24 - "Productivity Workflow Mutations"
Cohesion: 0.23
Nodes (30): appendListBlock(), buildTaskLine(), addProductivityAction(), annotationsFor(), appendActionToDestination(), appendReferenceText(), appendToListNote(), baselineFromResult() (+22 more)

### Community 25 - "App Model DTOs and Config Loading"
Cohesion: 0.12
Nodes (21): NotebookConfigLoad, DeletedPageDto, NotebookConfigDto, NotebookStartupNoticeResult, OpenPageTarget, PageFactsDto, PageInformationDto, PageMutationResult (+13 more)

### Community 26 - "Notebook Settings Dialog"
Cohesion: 0.07
Nodes (16): chooser, config, flattenPages(), walk(), folders, ignoredCandidates, ignoredDraft, journalDraft (+8 more)

### Community 27 - "Productivity Inbox Component"
Cohesion: 0.07
Nodes (31): actionDestination(), active, activeKey, annotationInput(), apply(), busy, contexts, DecisionMode (+23 more)

### Community 28 - "Workspace and Platform Ports"
Cohesion: 0.12
Nodes (13): FileChange, WorkspaceId, PlatformHost, DialogProvider, Opener, FileWatcher, DialogProviderOptions, ElectronDialogProvider (+5 more)

### Community 29 - "Filesystem Ports and Recovery Store"
Cohesion: 0.16
Nodes (9): asRelPath(), RecoveryStore, TrashStore, loadWorkspaceConfig(), getPropertiesOperation(), savePageTagsOperation(), ValidatedNotebookRoot, validateNotebookRoot() (+1 more)

### Community 30 - "App Lifecycle Close Coordinator"
Cohesion: 0.09
Nodes (11): CloseCoordinator, DEFAULT_WINDOW_STATE, normalizeWindowState(), OpenFileHandleResult, OpenPathQueue, OpenPathResult, parseOpenPathArg(), RendererUrlOptions (+3 more)

### Community 31 - "Task Parsing and Productivity Model"
Cohesion: 0.10
Nodes (27): Note, LoadedPage, EnergyLevel, ParsedTaskText, parseProjectMetadata(), ProductivityDiagnostic, actionFromTask(), FilteredNextActions (+19 more)

### Community 32 - "Markdown AST Extensions"
Cohesion: 0.08
Nodes (10): AstNode, extractCodeBlocks(), isDoubleDollarMath(), LinkEntry, MarkdownFeatures, normalizeMathNodes(), parseMarkdown(), restoreFootnoteLikeReferences() (+2 more)

### Community 33 - "Theme Provider and Appearance"
Cohesion: 0.12
Nodes (10): SystemAppearance, ThemeProvider, ColorThemeId, AppearanceOptions, defaultReadTextScale(), ElectronThemeProvider, MonitorSpawn, NativeThemeLike (+2 more)

### Community 34 - "GitHub Markdown Parsing and Emoji"
Cohesion: 0.13
Nodes (21): EMOJI_SHORTCODES, resolveEmojiShortcode(), ALERT_MARKERS, AstNode, decodeEntities(), findTagEnd(), HtmlEvent, markAutolinkLiterals() (+13 more)

### Community 35 - "Search Bar and Search DTOs"
Cohesion: 0.11
Nodes (17): SearchBatchDto, SearchResultDto, clearQuery(), focusInput(), input, search, activeIndex, focusOption() (+9 more)

### Community 36 - "Reading Typography Helpers"
Cohesion: 0.13
Nodes (3): createReadTypography(), spacingEm(), roundSpacing()

### Community 38 - "Core Index and Typography Tokens"
Cohesion: 0.09
Nodes (19): CORE_VERSION, BODY_LINE_HEIGHT, BODY_SCALE, CODE_BLOCK_SCALE, CODE_SPAN_SCALE, DEEP_HEADING_SCALE, DEFAULT_BODY_FONT_SIZE, H1_SCALE (+11 more)

### Community 39 - "MCP Prompt and Tool Validation"
Cohesion: 0.18
Nodes (17): findPrompt(), findTool(), MCP_PROMPTS, ajv, cache, formatIssues(), validatePromptInput(), validateSchema() (+9 more)

### Community 40 - "CodeMirror and Source Builder"
Cohesion: 0.12
Nodes (13): AstNode, buildSourceDocument(), walk(), SourceDocument, SourceRange, SourceTag, classifyLinks(), buildDecorations() (+5 more)

### Community 41 - "Productivity Service and Snapshot"
Cohesion: 0.41
Nodes (5): NotebookSnapshotDto, nowIso(), ActiveWorkspace, registerProductivityHandlers(), ProductivityService

### Community 42 - "Search Normalization and Ranking"
Cohesion: 0.17
Nodes (20): normalizeText(), compareSearchResults(), DEFAULT_BATCH_PAGES, editDistanceAtMost(), findSubsequence(), isAlphanumeric(), loadSearchDocument(), matchToken() (+12 more)

### Community 43 - "Application Stylesheet Tokens"
Cohesion: 0.10
Nodes (4): browserLocales(), initializeRendererI18n(), setLocaleCatalog(), bootstrap()

### Community 44 - "KaTeX Math Node Rendering"
Cohesion: 0.12
Nodes (13): app, container, formulaText, notice, props, readCssVar(), result, revision (+5 more)

### Community 45 - "Platform Path Implementations"
Cohesion: 0.14
Nodes (5): AppRootKind, NodePlatformPaths, WatchRecovery, WatchRecoveryOptions, WatchState

### Community 46 - "Task Metadata Formatting"
Cohesion: 0.15
Nodes (19): ActionMetadata, emptyActionMetadata(), ENERGY_LEVELS, fenceDelimiter(), formatTaskAnnotations(), indentation(), isValidDateKey(), isValidScheduleValue() (+11 more)

### Community 47 - "Layout Icon and Menu Components"
Cohesion: 0.13
Nodes (12): IconName, emit, items, props, choose(), emit, MenuItem, mnemonics (+4 more)

### Community 48 - "MCP Server and OpenMCP Manifest"
Cohesion: 0.15
Nodes (11): MCP_RESOURCES, MCP_TOOLS, buildOpenMcpDescription(), OPENMCP_SERVER_VERSION, OPENMCP_SPEC_VERSION, serializeOpenMcpDescription(), CLI_HELP, CLI_VERSION (+3 more)

### Community 49 - "Path Utilities and Notebook Scan"
Cohesion: 0.18
Nodes (12): fileName(), fileStem(), normalizeRelPath(), inspectEntry(), scanDirectory(), ScanMetadataCache, scanNotebook(), comparePageNodes() (+4 more)

### Community 50 - "Notebook Location Targets"
Cohesion: 0.17
Nodes (12): collectLocationTargets(), walk(), locationDisplayLabel(), LocationTarget, makeLocationTarget(), resolveLocationInput(), suggestLocations(), targetRank() (+4 more)

### Community 51 - "Markdown Node Rendering and Focus"
Cohesion: 0.14
Nodes (15): inlineText(), nodeText(), alertTitle(), focusElementById(), focusFootnote(), focusFootnoteRef(), image, imageFailed (+7 more)

### Community 52 - "i18n Catalog Loader and API"
Cohesion: 0.15
Nodes (11): parseCatalogJson(), I18n, LocaleCatalog, HostLocale, loadCatalogFromDirectory(), loadHostLocale(), LocaleAdapterOptions, localeCandidatesFromElectron() (+3 more)

### Community 53 - "Resource Mutation and Delete DTOs"
Cohesion: 0.23
Nodes (11): ResourceDeleteResultDto, ResourceMutationResultDto, PageResource, removeResourceFile(), RouterError, addResourcesOperation(), deleteResourceOperation(), listResourcesOperation() (+3 more)

### Community 54 - "Edit View and Editor Creation"
Cohesion: 0.12
Nodes (6): createEditor(), editorHost, linkStates, store, titleInput, createMarkdownEditor()

### Community 55 - "Theme Palette Definitions"
Cohesion: 0.14
Nodes (13): Rgb, ReadPalette, SyntaxPalette, COLOR_THEMES, ColorThemeDescriptor, colorThemeDescriptor(), colorThemeLabel(), SyntaxAnchorPalette (+5 more)

### Community 56 - "Journal Date Dialog"
Cohesion: 0.14
Nodes (14): accessKeys, emit, entries, initial, isoOf(), month, notebook, onKeydown() (+6 more)

### Community 57 - "Link Resolution and Read View"
Cohesion: 0.18
Nodes (13): LinkResolution, adaptiveWidth, annotateHeadings(), article, context, linkStates, measureAdaptiveWidth(), props (+5 more)

### Community 58 - "Feature and Plugin Resolution"
Cohesion: 0.25
Nodes (12): DEFAULT_JOURNAL_FOLDER, cloneRequestedPreferences(), FeatureSet, isRequested(), resolveFeatures(), resolvePlugins(), setRequested(), ShellPluginSet (+4 more)

### Community 59 - "Default App Preferences"
Cohesion: 0.22
Nodes (12): defaultRequestedPreferences(), RequestedPreferences, requestedPreferencesFromRecord(), AppPreferences, COLOR_THEME_IDS, defaultAppPreferences(), loadAppPreferences(), parseAppPreferences() (+4 more)

### Community 60 - "App State and Preferences Store"
Cohesion: 0.24
Nodes (4): AppPreferencesDto, serializeAppPreferences(), AppState, AppStateStore

### Community 61 - "Feature Registry and Capabilities"
Cohesion: 0.24
Nodes (9): Availability, CAPABILITIES, CapabilityDescriptor, isKebabCase(), SHELL_PLUGINS, ShellPluginDescriptor, validateCapabilityDescriptors(), validateMetadata() (+1 more)

### Community 62 - "Link Destination Rewrites"
Cohesion: 0.25
Nodes (13): applyDestinationRewrites(), AstLike, DestinationRewrite, destinationRewrites(), walk(), destinationSpan(), LinkRewriteError, relativeLinkPath() (+5 more)

### Community 63 - "Properties Dialog and Tags"
Cohesion: 0.18
Nodes (13): accessKeys, activateLink(), commitTags(), infoEnabled, infoExpanded, notebook, onTagKeydown(), pageInfo (+5 more)

### Community 64 - "Trash Dialog and Confirmations"
Cohesion: 0.16
Nodes (9): accessKeys, confirmEntry, confirmKind, confirmLabel, confirmTitle, entryLabel(), entryPath(), formatDeletedAt() (+1 more)

### Community 65 - "Electron Window and Security"
Cohesion: 0.19
Nodes (9): createWindow(), resolveRendererUrl(), ExternalUrlResult, installNetworkDeny(), isAllowedNavigation(), lockdownBrowserWindow(), lockdownWindow(), LockdownWindowLike (+1 more)

### Community 67 - "PO Catalog Parsing and Localization"
Cohesion: 0.22
Nodes (10): catalogForLocales(), emptyEntry(), localeCandidatesFromEnvironment(), add(), parseHeaders(), parsePoCatalog(), parseQuoted(), PendingEntry (+2 more)

### Community 68 - "Preload Bridge API"
Cohesion: 0.17
Nodes (4): CartapacioBridge, *.po?raw, *.vue, Window

### Community 69 - "File Watcher Implementation"
Cohesion: 0.24
Nodes (5): NodeFileWatcher, walk(), attachTree(), enqueue(), notifyError()

### Community 70 - "Markdown Preview and Hashing"
Cohesion: 0.17
Nodes (3): HeadingEntry, LinkState, previewHeadings()

### Community 71 - "Syntax Highlighting"
Cohesion: 0.23
Nodes (11): ALIASES, applySyntaxTokens(), highlightCode(), isSupportedLanguage(), KEYWORDS, LanguageFamily, languageFamily(), SyntaxRole (+3 more)

### Community 73 - "Productivity Layout Dialog"
Cohesion: 0.21
Nodes (11): accessKeys, applySuggestions(), choices, draft, fill(), flatten(), walk(), notebook (+3 more)

### Community 76 - "MCP Runtime Support"
Cohesion: 0.39
Nodes (5): McpError, AuthorizedRoot, RuntimeWorkspace, safeBasePath(), toPagePath()

### Community 77 - "Plural Form Parsing"
Cohesion: 0.33
Nodes (4): parsePluralForms(), PluralRule, Token, tokenize()

### Community 78 - "Theme Palette Derivation"
Cohesion: 0.39
Nodes (7): rgb(), rgbFromHex(), rgbToHex(), derivePalette(), paletteToCssVariables(), colorThemePolarity(), applyThemeToDocument()

### Community 79 - "Text Field Component"
Cohesion: 0.28
Nodes (7): emit, errorId, generatedId, input, inputId, onInput(), onKeydown()

### Community 80 - "i18n Message Formatting"
Cohesion: 0.46
Nodes (4): formatMessage(), createI18n(), substituteVars(), translate()

### Community 81 - "Mnemonic Allocation and i18n Runtime"
Cohesion: 0.43
Nodes (6): allocateMnemonic(), allocateMnemonics(), explicitMnemonic(), stripMnemonicMarkers(), setup(), mnemonicParts()

### Community 82 - "Core Result and Error Helpers"
Cohesion: 0.38
Nodes (6): failure(), success(), CoreErrorCode, CoreResult, err(), ok()

### Community 83 - "Notebook Illustration Artwork"
Cohesion: 0.38
Nodes (7): Decorative Circle and Curve Accents, Notebook Cover, Notebook Illustration, Notebook Paper Pages, Pastel Gradient Background, Tilted Pencil, Notebook Spine Binding

### Community 84 - "Switch Row Component"
Cohesion: 0.33
Nodes (6): descriptionId, emit, generatedId, inputId, onChange(), props

### Community 85 - "Main Window Screenshot Elements"
Cohesion: 0.47
Nodes (6): Contents Outline Panel, Markdown Document Editor, Cartapacio Main Window Screenshot, Notebook Sidebar, Top Bar Actions (New Page, Search, Edit), Welcome to Cartapacio Page

### Community 88 - "Resources Example Diagram"
Cohesion: 1.00
Nodes (3): Cartapacio Resources Example Diagram, Page/ bundle (images, documents, subpages owned by Page), Page.md (bundle owner)

## Knowledge Gaps
- **61 isolated node(s):** `RFC-3339`, `RFC-3986`, `TypeScript Isomorphic Core Architecture`, `Platform Support and Degraded Adapters`, `Plain-Folder Personal Desktop Wiki` (+56 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 733 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `RelPath` connect `Core Model Types and Paths` to `Config Editor Helpers`, `Main App Shell State`, `Note Serialization and Paths`, `Productivity Action UI`, `Config Editor and State Bindings`, `Notebook Session DTO Handling`, `Byte and Path Codec`, `Productivity Review and Layout`, `RelPath Validation and Asset Protocol`, `Markdown Link, Task, and Tag Extraction`, `Note Codec and Save Conflicts`, `Notebook Reconcile and Scanning`, `Localization Catalogs and DTOs`, `MCP Runtime Operations`, `Productivity Workflow Mutations`, `App Model DTOs and Config Loading`, `Workspace and Platform Ports`, `Filesystem Ports and Recovery Store`, `Task Parsing and Productivity Model`, `Search Bar and Search DTOs`, `Productivity Service and Snapshot`, `Search Normalization and Ranking`, `Path Utilities and Notebook Scan`, `Notebook Location Targets`, `Resource Mutation and Delete DTOs`, `Feature and Plugin Resolution`, `Link Destination Rewrites`, `Workspace Root Authorization`, `Navigation History`, `MCP Runtime Support`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **Are the 11 inferred relationships involving `useNotebookStore` (e.g. with `.back()` and `.canGoBack()`) actually correct?**
  _`useNotebookStore` has 11 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-3339`, `RFC-3986`, `TypeScript Isomorphic Core Architecture` to the rest of the system?**
  _61 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Dialog Components and Keybindings` be split into smaller, more focused modules?**
  _Cohesion score 0.04720496894409938 - nodes in this community are weakly interconnected._
- **Why does `asRelPath()` connect `Filesystem Ports and Recovery Store` to `Config Editor Helpers`, `Note Serialization and Paths`, `Config Editor and State Bindings`, `Core Model Types and Paths`, `Job Runner and Worker Ports`, `Notebook Session DTO Handling`, `Byte and Path Codec`, `Productivity Review and Layout`, `RelPath Validation and Asset Protocol`, `Markdown Link, Task, and Tag Extraction`, `Note Codec and Save Conflicts`, `Notebook Reconcile and Scanning`, `Productivity Workflow Mutations`, `App Model DTOs and Config Loading`, `Workspace and Platform Ports`, `Productivity Service and Snapshot`, `Search Normalization and Ranking`, `Path Utilities and Notebook Scan`, `Notebook Location Targets`, `Resource Mutation and Delete DTOs`, `App State and Preferences Store`, `Link Destination Rewrites`, `File Watcher Implementation`, `Workspace Root Authorization`, `MCP Runtime Support`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Should `Markdown Capabilities and Plugins` be split into smaller, more focused modules?**
  _Cohesion score 0.05924978687127025 - nodes in this community are weakly interconnected._
- **Why does `t()` connect `Productivity Action UI` to `Dialog Components and Keybindings`, `Main App Shell State`, `Config Editor and State Bindings`, `Date, Locale, and Formatting`, `Productivity Review and Layout`, `Mermaid Diagram Node Rendering`, `Localization Catalogs and DTOs`, `App Model DTOs and Config Loading`, `Notebook Settings Dialog`, `Productivity Inbox Component`, `Search Bar and Search DTOs`, `Layout Icon and Menu Components`, `Notebook Location Targets`, `Markdown Node Rendering and Focus`, `Edit View and Editor Creation`, `Theme Palette Definitions`, `Journal Date Dialog`, `Link Resolution and Read View`, `Properties Dialog and Tags`, `Trash Dialog and Confirmations`, `Productivity Layout Dialog`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._