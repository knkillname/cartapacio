//! Validates that the project documentation under `docs/` is a Cartapacio notebook.
//!
//! The check scans the folder with the real notebook model, loads every page
//! through the note codec, verifies managed metadata and the leading title
//! heading, and resolves every internal Markdown link within the notebook.

use std::path::Path;

use cartapacio::capabilities::{FeatureSet, RequestedPreferences};
use cartapacio::document::markdown::{
    Block, Document, Inline, inline_text, parse_markdown, parse_markdown_with,
};
use cartapacio::document::note::load_note;
use cartapacio::document::preview::{
    PreviewElementDisplay, PreviewElementKind, PreviewTag, render_document, render_document_with,
};
use cartapacio::notebook::links::{LinkTarget, resolve_link};
use cartapacio::notebook::{Page, scan_notebook};

/// Collects every page in the notebook tree in document order.
fn collect_pages<'a>(pages: &'a [Page], collected: &mut Vec<&'a Page>) {
    for page in pages {
        collected.push(page);
        collect_pages(&page.subpages, collected);
    }
}

/// Collects Markdown link and image destinations from document blocks.
fn collect_block_links(blocks: &[Block], destinations: &mut Vec<String>) {
    for block in blocks {
        match block {
            Block::Heading { spans, .. } | Block::Paragraph(spans) => {
                collect_inline_links(spans, destinations);
            }
            Block::List { items, .. } => {
                for item in items {
                    collect_block_links(&item.blocks, destinations);
                }
            }
            Block::BlockQuote(children) => collect_block_links(children, destinations),
            Block::CodeBlock { .. } | Block::ThematicBreak | Block::Html(_) => {}
        }
    }
}

/// Collects Markdown link and image destinations from inline spans.
fn collect_inline_links(inlines: &[Inline], destinations: &mut Vec<String>) {
    for inline in inlines {
        match inline {
            Inline::Link {
                label, destination, ..
            } => {
                destinations.push(destination.clone());
                collect_inline_links(label, destinations);
            }
            Inline::Image {
                alt, destination, ..
            } => {
                destinations.push(destination.clone());
                collect_inline_links(alt, destinations);
            }
            Inline::Emphasis(children) | Inline::Strong(children) => {
                collect_inline_links(children, destinations);
            }
            Inline::Text(_)
            | Inline::Code(_)
            | Inline::TaskMarker(_)
            | Inline::Math { .. }
            | Inline::SoftBreak
            | Inline::HardBreak
            | Inline::Html(_) => {}
        }
    }
}

/// Extracts link and image destinations from a parsed document.
fn document_links(document: &Document) -> Vec<String> {
    let mut destinations = Vec::new();
    collect_block_links(&document.blocks, &mut destinations);
    destinations
}

/// Collects task-list marker states from document blocks.
fn collect_task_markers(blocks: &[Block], markers: &mut Vec<bool>) {
    for block in blocks {
        match block {
            Block::Heading { spans, .. } | Block::Paragraph(spans) => {
                collect_inline_task_markers(spans, markers);
            }
            Block::List { items, .. } => {
                for item in items {
                    collect_task_markers(&item.blocks, markers);
                }
            }
            Block::BlockQuote(children) => collect_task_markers(children, markers),
            Block::CodeBlock { .. } | Block::ThematicBreak | Block::Html(_) => {}
        }
    }
}

/// Collects task-list marker states from inline spans.
fn collect_inline_task_markers(inlines: &[Inline], markers: &mut Vec<bool>) {
    for inline in inlines {
        match inline {
            Inline::TaskMarker(checked) => markers.push(*checked),
            Inline::Emphasis(children) | Inline::Strong(children) => {
                collect_inline_task_markers(children, markers);
            }
            Inline::Link { label, .. } => collect_inline_task_markers(label, markers),
            Inline::Image { alt, .. } => collect_inline_task_markers(alt, markers),
            Inline::Text(_)
            | Inline::Code(_)
            | Inline::Math { .. }
            | Inline::SoftBreak
            | Inline::HardBreak
            | Inline::Html(_) => {}
        }
    }
}

/// Loads one documentation page body from the notebook root.
fn docs_body(root: &Path, relative: &str) -> String {
    load_note(&root.join(relative))
        .unwrap_or_else(|error| panic!("documentation page {relative} must load: {error}"))
        .body
}

/// Verifies one documentation page's metadata, leading heading, and links.
fn validate_page(root: &Path, page: &Page) {
    let relative_markdown = page.content_path();
    let note = load_note(&root.join(&relative_markdown)).unwrap_or_else(|error| {
        panic!(
            "documentation page {} must load as a valid note: {error}",
            relative_markdown.display()
        )
    });
    assert!(
        !note.title.trim().is_empty(),
        "documentation page {} has an empty title",
        relative_markdown.display()
    );
    for field in ["title", "created", "updated"] {
        assert!(
            note.metadata.contains_key(field),
            "documentation page {} is missing front matter field `{field}`",
            relative_markdown.display()
        );
    }

    let document = parse_markdown(&note.body);
    let heading = match document.blocks.first() {
        Some(Block::Heading { level: 1, spans }) => inline_text(spans),
        _ => panic!(
            "documentation page {} must start with a level-one heading",
            relative_markdown.display()
        ),
    };
    assert_eq!(
        heading,
        note.title,
        "documentation page {} must start with an H1 matching its title",
        relative_markdown.display()
    );

    for destination in document_links(&document) {
        validate_link(root, &relative_markdown, &destination);
    }
}

/// Verifies that one documentation link stays valid inside the notebook.
fn validate_link(root: &Path, current_page: &Path, destination: &str) {
    match resolve_link(root, current_page, destination) {
        Ok(LinkTarget::Internal { relative_path }) => {
            assert!(
                root.join(relative_path).is_file(),
                "documentation page {} links to missing page",
                current_page.display()
            );
        }
        Ok(LinkTarget::External(_)) => {}
        Ok(LinkTarget::Unsupported) => panic!(
            "documentation page {} has unsupported link destination `{destination}`",
            current_page.display()
        ),
        Err(error) => panic!(
            "documentation page {} has broken link `{destination}`: {error}",
            current_page.display()
        ),
    }
}

#[test]
fn docs_folder_is_a_valid_cartapacio_notebook() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("docs");
    let notebook = scan_notebook(&root).expect("docs folder must scan as a Cartapacio notebook");

    for expected in [
        "home",
        "installation",
        "user-guide",
        "note-format",
        "development",
        "collaborating",
    ] {
        assert!(
            notebook
                .pages
                .iter()
                .any(|page| page.base_path == Path::new(expected)),
            "docs notebook is missing top-level page `{expected}`"
        );
    }

    let mut pages = Vec::new();
    collect_pages(&notebook.pages, &mut pages);
    for page in pages {
        validate_page(&notebook.root, page);
    }
}

#[test]
fn feature_pages_include_live_examples() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("docs");
    let features = FeatureSet::from_requested(&RequestedPreferences::default());

    let latex = parse_markdown_with(&docs_body(&root, "user-guide/latex-math.md"), &features);
    let latex_preview = render_document_with(&latex, &features);
    let math: Vec<_> = latex_preview
        .elements()
        .filter(|element| element.capability_id == "math")
        .collect();
    assert!(
        math.iter()
            .any(|element| element.display == PreviewElementDisplay::Inline),
        "LaTeX Math page must render an inline formula example"
    );
    assert!(
        math.iter()
            .any(|element| element.display == PreviewElementDisplay::BlockCentered),
        "LaTeX Math page must render a display formula example"
    );
    assert!(
        math.iter()
            .all(|element| matches!(element.kind, PreviewElementKind::Svg(_))),
        "LaTeX Math examples must render instead of falling back"
    );

    let mermaid = parse_markdown_with(
        &docs_body(&root, "user-guide/mermaid-diagrams.md"),
        &features,
    );
    let mermaid_preview = render_document_with(&mermaid, &features);
    assert!(
        mermaid_preview.elements().any(|element| {
            element.capability_id == "mermaid" && matches!(element.kind, PreviewElementKind::Svg(_))
        }),
        "Mermaid Diagrams page must render its diagram example"
    );

    let tasks = parse_markdown(&docs_body(&root, "user-guide/tasks.md"));
    let mut markers = Vec::new();
    collect_task_markers(&tasks.blocks, &mut markers);
    assert!(
        markers.contains(&true) && markers.contains(&false),
        "Tasks page must include both completed and pending task examples"
    );

    let resources = parse_markdown(&docs_body(&root, "user-guide/resources.md"));
    let resources_preview = render_document(&resources);
    assert!(
        resources_preview.elements().any(|element| {
            matches!(
                &element.kind,
                PreviewElementKind::ImageAsset { destination, .. }
                    if destination == "resources/example.svg"
            )
        }),
        "Resources page must include a live inline image asset example"
    );

    let code_page = parse_markdown(&docs_body(&root, "user-guide/reading-and-editing.md"));
    let code_preview = render_document(&code_page);
    let syntax_roles: Vec<_> = code_preview
        .runs()
        .flat_map(|run| run.tags.iter())
        .filter_map(|tag| match tag {
            PreviewTag::Syntax(role) => Some(*role),
            _ => None,
        })
        .collect();
    for role in [
        cartapacio::theme::SyntaxRole::Keyword,
        cartapacio::theme::SyntaxRole::Type,
        cartapacio::theme::SyntaxRole::Function,
        cartapacio::theme::SyntaxRole::String,
        cartapacio::theme::SyntaxRole::Number,
        cartapacio::theme::SyntaxRole::Comment,
    ] {
        assert!(
            syntax_roles.contains(&role),
            "Reading and Editing page must include a live syntax-highlighted example covering {role:?}"
        );
    }
}
