//! Mapping rendered Read view runs onto a GTK text buffer and hit-testing links.
//!
//! [`apply_preview`] inserts rendered Markdown runs into the Read view buffer
//! and attaches `GtkTextTag`s named after each [`PreviewTag`]. Link tags encode their destination in the tag
//! name (`link:<destination>`), letting pointer and keyboard handlers recover
//! the target destination from the text iterator under the cursor without a
//! parallel link index. GTK text buffer offsets count characters, so tag
//! ranges are computed from character counts rather than UTF-8 byte lengths.

use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::path::PathBuf;
use std::rc::Rc;

use gtk::glib;
use gtk4 as gtk;
use libadwaita as adw;

use adw::prelude::*;

use cartapacio::document::preview::{
    PreviewContent, PreviewDocument, PreviewElement, PreviewElementDisplay, PreviewElementKind,
    PreviewHeading, PreviewRun, PreviewTag, SvgElement,
};
use cartapacio::document::svg::{RasterImage, rasterize_svg};
use cartapacio::i18n::t;
use cartapacio::theme::{READ_HORIZONTAL_MARGIN, READ_MEASURE_WIDTH};

use crate::app::code_background::{CodeBackgroundRange, set_code_block_backgrounds};

use super::style::{RULE_CLASS, RULE_CONTRAST_CLASS, ReadViewStyle};

mod image;
mod link;

pub(super) use image::ImageContext;
use image::build_image_asset_widget;
#[cfg(test)]
pub(super) use image::{fit_image_display_size, resolve_image_asset_path};
pub(super) use link::{
    LinkHit, char_offset_at_position, link_at_iter, link_at_position, link_destination_at_position,
};

/// Name of the shared body text tag applied across the Read buffer.
const BODY_TAG_NAME: &str = "body";
/// Live image widget and intrinsic pixel dimensions resized with the viewport.
#[derive(Debug)]
struct ImageLayoutTarget {
    picture: glib::WeakRef<gtk::Picture>,
    pixel_width: u32,
    pixel_height: u32,
}
/// Tracks full-width child widgets and caches bounded decoded image textures.
#[derive(Debug, Clone, Default)]
pub(super) struct ReadLayout {
    targets: Rc<RefCell<Vec<glib::WeakRef<gtk::Widget>>>>,
    image_targets: Rc<RefCell<Vec<ImageLayoutTarget>>>,
    current_content_width: Rc<Cell<i32>>,
    pub(super) image_cache: Rc<RefCell<HashMap<PathBuf, gtk::gdk::Texture>>>,
}

impl ReadLayout {
    /// Registers a full-width child widget for viewport updates.
    fn register<W: IsA<gtk::Widget>>(&self, widget: &W) {
        let widget: gtk::Widget = widget.clone().upcast();
        self.targets.borrow_mut().push(widget.downgrade());
    }

    /// Registers an inline image so its fitted size tracks the reading width.
    pub(super) fn register_image(
        &self,
        picture: &gtk::Picture,
        pixel_width: u32,
        pixel_height: u32,
    ) {
        resize_image_picture(
            picture,
            pixel_width,
            pixel_height,
            self.current_content_width(),
        );
        self.image_targets.borrow_mut().push(ImageLayoutTarget {
            picture: picture.downgrade(),
            pixel_width,
            pixel_height,
        });
    }

    /// Clears previously registered child widgets before a new render.
    fn clear(&self) {
        self.targets.borrow_mut().clear();
        self.image_targets.borrow_mut().clear();
    }

    /// Returns the last applied content width, or the full reading measure before layout.
    fn current_content_width(&self) -> i32 {
        let current = self.current_content_width.get();
        if current > 0 {
            current
        } else {
            content_width_for(READ_MEASURE_WIDTH)
        }
    }

    /// Updates registered child widths and inline image sizes to fit `available_width`.
    pub(super) fn update(&self, available_width: i32) {
        let content_width = content_width_for(available_width);
        self.current_content_width.set(content_width);
        self.targets.borrow_mut().retain(|target| {
            let Some(widget) = target.upgrade() else {
                return false;
            };
            widget.set_width_request(content_width);
            true
        });
        self.image_targets.borrow_mut().retain(|target| {
            let Some(picture) = target.picture.upgrade() else {
                return false;
            };
            resize_image_picture(
                &picture,
                target.pixel_width,
                target.pixel_height,
                content_width,
            );
            true
        });
    }

    /// Applies the current view allocation when the view has already been laid out.
    fn sync_from_view(&self, view: &gtk::TextView) {
        if view.width() > 0 {
            self.update(view.width());
        }
    }
}

/// Computes content width constrained by the reading measure and horizontal margins.
fn content_width_for(available_width: i32) -> i32 {
    (available_width.min(READ_MEASURE_WIDTH) - 2 * READ_HORIZONTAL_MARGIN).max(1)
}

/// Fits an inline image size request within the current content width.
fn resize_image_picture(
    picture: &gtk::Picture,
    pixel_width: u32,
    pixel_height: u32,
    max_width: i32,
) {
    let (width, height) = image::fit_image_display_size(pixel_width, pixel_height, max_width);
    picture.set_size_request(width, height);
}

/// Actual rendered length and leading content offset for one preview item.
struct RenderedItem {
    /// Total rendered length including any child-anchor placeholders.
    length: i32,
    /// Leading placeholder count before the item's visible text starts.
    prefix: i32,
}

/// Replaces the Read view buffer's contents with rendered runs and extension elements.
///
/// Buffer offsets count Unicode scalar values rather than UTF-8 bytes, so each
/// item advances by `chars().count()`. Tags are configured from `style` every
/// render, including tags reused from previous renders, so theme, contrast, and
/// text-size changes never leave stale styling. Supported SVG elements are
/// rasterized into non-focusable `GtkPicture` children attached to text child
/// anchors; thematic breaks are replaced by non-focusable horizontal rule
/// widgets; unsupported or failed elements show their literal fallback text
/// without disturbing surrounding tags, link hit-testing, or offsets.
///
/// Returns heading metadata with character offsets adjusted to the actual
/// rendered buffer lengths, including child-anchor placeholder characters.
pub(super) fn apply_preview(
    view: &gtk::TextView,
    document: &PreviewDocument,
    style: &ReadViewStyle,
    layout: &ReadLayout,
    image_context: &ImageContext,
) -> Vec<PreviewHeading> {
    style.apply_to_view(view);
    layout.clear();
    let buffer = view.buffer();
    buffer.set_text("");
    let body_tag = get_or_create_body_tag(&buffer, style);
    let mut offset = 0;
    let mut at_paragraph_start = true;
    let mut rendered_items = Vec::with_capacity(document.items.len());
    for item in &document.items {
        let rendered = match item {
            PreviewContent::Run(run) => {
                if is_thematic_break_run(run) {
                    let length = render_thematic_break(view, &buffer, style, layout, offset);
                    offset += length;
                    at_paragraph_start = false;
                    rendered_items.push(RenderedItem { length, prefix: 0 });
                    continue;
                }
                render_text_run(view, &buffer, style, run, offset, at_paragraph_start)
            }
            PreviewContent::Element(element) => {
                let length =
                    render_element(view, &buffer, element, offset, style, layout, image_context);
                RenderedItem { length, prefix: 0 }
            }
        };
        if let PreviewContent::Run(run) = item {
            if !run.text.is_empty() {
                at_paragraph_start = run.text.ends_with('\n');
            }
        } else {
            at_paragraph_start = false;
        }
        offset += rendered.length;
        rendered_items.push(rendered);
    }
    let start = buffer.start_iter();
    let end = buffer.end_iter();
    buffer.apply_tag(&body_tag, &start, &end);
    let code_ranges = code_block_ranges(&document.items, &rendered_items);
    let block_inset = f64::from(style.typography.block_inset());
    set_code_block_backgrounds(
        view,
        code_ranges,
        style.palette.code_block_surface,
        block_inset,
        block_inset,
    );
    layout.sync_from_view(view);
    let actual_lengths: Vec<i32> = rendered_items.iter().map(|item| item.length).collect();
    let prefixes: Vec<i32> = rendered_items.iter().map(|item| item.prefix).collect();
    adjusted_headings_with_prefixes(document, &actual_lengths, &prefixes)
}

/// Computes continuous rendered-buffer ranges for code-block runs.
fn code_block_ranges(
    items: &[PreviewContent],
    rendered_items: &[RenderedItem],
) -> Vec<CodeBackgroundRange> {
    let mut ranges: Vec<CodeBackgroundRange> = Vec::new();
    let mut offset = 0_i32;
    let mut in_code_block = false;
    for (item, rendered) in items.iter().zip(rendered_items.iter()) {
        if let PreviewContent::Run(run) = item
            && is_code_block_run(run)
        {
            let start = offset.saturating_add(rendered.prefix);
            let end = offset.saturating_add(rendered.length);
            if end > start {
                let start = usize::try_from(start).unwrap_or(0);
                let end = usize::try_from(end).unwrap_or(0);
                if in_code_block && let Some(last) = ranges.last_mut() {
                    last.end = end;
                } else {
                    ranges.push(CodeBackgroundRange { start, end });
                }
            }
            in_code_block = true;
        } else {
            in_code_block = false;
        }
        offset = offset.saturating_add(rendered.length);
    }
    ranges
}

/// Reports whether a preview run belongs to a code block.
fn is_code_block_run(run: &PreviewRun) -> bool {
    run.tags.contains(&PreviewTag::CodeBlock)
}

/// Inserts one text run, optional quote rule prefix, and its semantic tags.
fn render_text_run(
    view: &gtk::TextView,
    buffer: &gtk::TextBuffer,
    style: &ReadViewStyle,
    run: &PreviewRun,
    offset: i32,
    at_paragraph_start: bool,
) -> RenderedItem {
    let adds_quote_rule =
        at_paragraph_start && !run.text.starts_with('\n') && quote_depth(&run.tags).is_some();
    let prefix = if adds_quote_rule {
        let mut iter = buffer.iter_at_offset(offset);
        let anchor = buffer.create_child_anchor(&mut iter);
        let widget = build_quote_rule_widget(style);
        view.add_child_at_anchor(&widget, &anchor);
        let prefix_start = buffer.iter_at_offset(offset);
        let prefix_end = buffer.iter_at_offset(offset + 1);
        for tag in &run.tags {
            let text_tag = get_or_create_tag(buffer, tag, style);
            buffer.apply_tag(&text_tag, &prefix_start, &prefix_end);
        }
        1
    } else {
        0
    };
    let start_offset = offset + prefix;
    let end_offset = start_offset + i32::try_from(run.text.chars().count()).unwrap_or(i32::MAX);
    let mut iter = buffer.iter_at_offset(start_offset);
    buffer.insert(&mut iter, &run.text);
    let start = buffer.iter_at_offset(start_offset);
    let end = buffer.iter_at_offset(end_offset);
    for tag in &run.tags {
        let text_tag = get_or_create_tag(buffer, tag, style);
        buffer.apply_tag(&text_tag, &start, &end);
    }
    RenderedItem {
        length: end_offset - offset,
        prefix,
    }
}

/// Returns the deepest block-quote nesting depth carried by tags.
fn quote_depth(tags: &[PreviewTag]) -> Option<usize> {
    tags.iter()
        .filter_map(|tag| match tag {
            PreviewTag::BlockQuote(depth) => Some(*depth),
            _ => None,
        })
        .max()
}

/// Builds a non-focusable vertical quote rule widget for a quoted paragraph.
fn build_quote_rule_widget(style: &ReadViewStyle) -> gtk::Widget {
    let width = style.typography.quote_rule_width();
    let height = style
        .typography
        .spacing_em(style.typography.line_height())
        .max(width);
    let rule = gtk::DrawingArea::new();
    rule.set_focusable(false);
    rule.set_accessible_role(gtk::AccessibleRole::Presentation);
    rule.set_size_request(width, height);
    rule.set_valign(gtk::Align::Center);
    rule.set_margin_end(style.typography.spacing_em(0.55));
    let color = style.palette.rule;
    rule.set_draw_func(move |_, context, allocated_width, allocated_height| {
        context.set_source_rgba(
            f64::from(color.red) / 255.0,
            f64::from(color.green) / 255.0,
            f64::from(color.blue) / 255.0,
            1.0,
        );
        context.rectangle(
            0.0,
            0.0,
            f64::from(allocated_width),
            f64::from(allocated_height),
        );
        let _ = context.fill();
    });
    rule.upcast()
}

/// Reports whether a run carries the thematic-break tag.
fn is_thematic_break_run(run: &PreviewRun) -> bool {
    contains_thematic_break(&run.tags)
}

/// Searches preview tags for a thematic break marker.
fn contains_thematic_break(tags: &[PreviewTag]) -> bool {
    tags.iter()
        .any(|tag| matches!(tag, PreviewTag::ThematicBreak))
}

/// Inserts a non-focusable horizontal rule widget anchor and returns its char length.
fn render_thematic_break(
    view: &gtk::TextView,
    buffer: &gtk::TextBuffer,
    style: &ReadViewStyle,
    layout: &ReadLayout,
    offset: i32,
) -> i32 {
    let mut iter = buffer.iter_at_offset(offset);
    let anchor = buffer.create_child_anchor(&mut iter);
    let widget = build_rule_widget(style, layout);
    view.add_child_at_anchor(&widget, &anchor);
    1
}

/// Builds the rendered horizontal rule widget for a thematic break.
fn build_rule_widget(style: &ReadViewStyle, layout: &ReadLayout) -> gtk::Widget {
    let thickness = style.typography.rule_thickness(style.palette.high_contrast);
    let rule = gtk::DrawingArea::new();
    rule.set_focusable(false);
    rule.add_css_class(RULE_CLASS);
    if style.palette.high_contrast {
        rule.add_css_class(RULE_CONTRAST_CLASS);
    }
    let color = style.palette.rule;
    rule.set_draw_func(move |_, context, width, _height| {
        context.set_source_rgba(
            f64::from(color.red) / 255.0,
            f64::from(color.green) / 255.0,
            f64::from(color.blue) / 255.0,
            1.0,
        );
        context.rectangle(0.0, 0.0, f64::from(width), f64::from(thickness));
        let _ = context.fill();
    });
    rule.set_size_request(1, thickness);
    rule.set_valign(gtk::Align::Center);
    let spacing = style.typography.rule_spacing();
    let container = gtk::Box::new(gtk::Orientation::Vertical, 0);
    container.set_margin_top(spacing);
    container.set_margin_bottom(spacing);
    container.set_focusable(false);
    container.set_accessible_role(gtk::AccessibleRole::Separator);
    container.update_property(&[gtk::accessible::Property::Label(&t("Thematic break"))]);
    container.append(&rule);
    layout.register(&rule);
    container.upcast()
}

/// Renders one declarative element or its fallback text and returns its char length.
fn render_element(
    view: &gtk::TextView,
    buffer: &gtk::TextBuffer,
    element: &PreviewElement,
    offset: i32,
    style: &ReadViewStyle,
    layout: &ReadLayout,
    image_context: &ImageContext,
) -> i32 {
    if let PreviewElementKind::ImageAsset {
        destination,
        alt,
        title,
    } = &element.kind
        && let Some(widget) = build_image_asset_widget(
            element,
            destination,
            alt,
            title.as_deref(),
            layout,
            image_context,
        )
    {
        let mut iter = buffer.iter_at_offset(offset);
        let anchor = buffer.create_child_anchor(&mut iter);
        view.add_child_at_anchor(&widget, &anchor);
        return 1;
    }
    if let PreviewElementKind::Svg(svg) = &element.kind {
        let scale = f64::from(view.scale_factor().max(1));
        if let Ok(raster) = rasterize_svg(&svg.svg, scale)
            && let Some(widget) = build_svg_widget(element, svg, raster, style, layout)
        {
            let mut iter = buffer.iter_at_offset(offset);
            let anchor = buffer.create_child_anchor(&mut iter);
            view.add_child_at_anchor(&widget, &anchor);
            if element.display == PreviewElementDisplay::Inline {
                let rise = baseline_rise_units(svg.baseline_offset);
                if rise != 0 {
                    let rise_tag = get_or_create_rise_tag(buffer, rise);
                    let start = buffer.iter_at_offset(offset);
                    let end = buffer.iter_at_offset(offset + 1);
                    buffer.apply_tag(&rise_tag, &start, &end);
                }
            }
            return 1;
        }
    }
    let text = element_fallback_text(element);
    let mut iter = buffer.iter_at_offset(offset);
    buffer.insert(&mut iter, text);
    i32::try_from(text.chars().count()).unwrap_or(i32::MAX)
}

/// Builds a non-focusable accessible picture widget for rendered SVG content.
fn build_svg_widget(
    element: &PreviewElement,
    svg: &SvgElement,
    raster: RasterImage,
    style: &ReadViewStyle,
    layout: &ReadLayout,
) -> Option<gtk::Widget> {
    if raster.width == 0 || raster.height == 0 {
        return None;
    }
    let width = i32::try_from(raster.width).ok()?;
    let height = i32::try_from(raster.height).ok()?;
    let stride = usize::try_from(raster.width).ok()?.checked_mul(4)?;
    let bytes = gtk::glib::Bytes::from_owned(raster.pixels);
    let texture = gtk::gdk::MemoryTexture::new(
        width,
        height,
        gtk::gdk::MemoryFormat::R8g8b8a8,
        &bytes,
        stride,
    );
    let picture = gtk::Picture::new();
    picture.set_paintable(Some(&texture));
    picture.set_can_shrink(true);
    picture.set_content_fit(gtk::ContentFit::Contain);
    picture.set_focusable(false);
    picture.set_accessible_role(gtk::AccessibleRole::Img);
    picture.update_property(&[
        gtk::accessible::Property::Label(&element.accessible_source),
        gtk::accessible::Property::Description(&element.accessible_source),
    ]);

    let (display_width, display_height) = display_dimensions(element.display, svg);
    picture.set_size_request(ceil_i32(display_width), ceil_i32(display_height));

    if element.display == PreviewElementDisplay::BlockCentered {
        let wrapper = gtk::Box::new(gtk::Orientation::Horizontal, 0);
        wrapper.set_halign(gtk::Align::Fill);
        wrapper.set_width_request(1);
        wrapper.set_margin_top(style.typography.block_spacing());
        wrapper.set_margin_bottom(style.typography.block_spacing());
        picture.set_halign(gtk::Align::Center);
        picture.set_hexpand(true);
        wrapper.append(&picture);
        layout.register(&wrapper);
        Some(wrapper.upcast())
    } else {
        picture.set_margin_start(2);
        picture.set_margin_end(2);
        picture.set_valign(gtk::Align::Baseline);
        Some(picture.upcast())
    }
}

/// Computes display dimensions, scaling wide centered blocks to fit content width.
fn display_dimensions(display: PreviewElementDisplay, svg: &SvgElement) -> (f64, f64) {
    if display != PreviewElementDisplay::BlockCentered {
        return (svg.width, svg.height);
    }
    let max_width = f64::from(READ_MEASURE_WIDTH - 2 * cartapacio::theme::READ_HORIZONTAL_MARGIN);
    if svg.width <= max_width || svg.width <= 0.0 {
        return (svg.width, svg.height);
    }
    let ratio = max_width / svg.width;
    (max_width, svg.height * ratio)
}

/// Converts a positive logical dimension to rounded GTK size-request pixels.
#[allow(clippy::cast_possible_truncation)]
pub(super) fn ceil_i32(value: f64) -> i32 {
    if !value.is_finite() || value <= 0.0 {
        return 0;
    }
    value.round().clamp(0.0, f64::from(i32::MAX)) as i32
}

/// Adjusts heading offsets from model fallback lengths to actual rendered lengths.
#[cfg(test)]
fn adjusted_headings(document: &PreviewDocument, actual_lengths: &[i32]) -> Vec<PreviewHeading> {
    let prefixes = vec![0_i32; actual_lengths.len()];
    adjusted_headings_with_prefixes(document, actual_lengths, &prefixes)
}

/// Adjusts heading offsets while accounting for leading child-anchor prefixes.
fn adjusted_headings_with_prefixes(
    document: &PreviewDocument,
    actual_lengths: &[i32],
    prefixes: &[i32],
) -> Vec<PreviewHeading> {
    let mut item_offsets = Vec::with_capacity(document.items.len());
    let mut model_offset = 0_usize;
    let mut actual_offset = 0_usize;
    for (index, item) in document.items.iter().enumerate() {
        let model_length = PreviewDocument::item_char_len(item);
        let prefix = prefixes.get(index).copied().unwrap_or(0).max(0);
        item_offsets.push((
            model_offset,
            actual_offset,
            model_length,
            usize::try_from(prefix).unwrap_or(0),
        ));
        model_offset += model_length;
        let actual_length = actual_lengths.get(index).copied().unwrap_or(0);
        actual_offset += usize::try_from(actual_length.max(0)).unwrap_or(0);
    }
    let mut headings = document.headings.clone();
    for heading in &mut headings {
        if let Some((model_start, actual_start, _, prefix)) =
            item_offsets
                .iter()
                .rev()
                .find(|(model_start, _, model_length, _)| {
                    heading.char_offset >= *model_start
                        && heading.char_offset < *model_start + *model_length
                })
        {
            heading.char_offset = *actual_start + *prefix + (heading.char_offset - *model_start);
        }
    }
    headings
}

/// Finds the rendered character offset for a heading ordinal.
pub(super) fn heading_offset(headings: &[PreviewHeading], ordinal: usize) -> Option<i32> {
    headings
        .iter()
        .find(|heading| heading.ordinal == ordinal)
        .and_then(|heading| i32::try_from(heading.char_offset).ok())
}

/// Returns the text a GTK preview should show for one declarative element.
pub(super) fn element_fallback_text(element: &PreviewElement) -> &str {
    match &element.kind {
        PreviewElementKind::Unsupported
        | PreviewElementKind::Svg(_)
        | PreviewElementKind::ImageAsset { .. } => &element.fallback_text,
    }
}

/// Looks up the shared body tag or creates and configures it.
fn get_or_create_body_tag(buffer: &gtk::TextBuffer, style: &ReadViewStyle) -> gtk::TextTag {
    let table = buffer.tag_table();
    if let Some(existing) = table.lookup(BODY_TAG_NAME) {
        style.configure_body_tag(&existing);
        return existing;
    }
    let text_tag = gtk::TextTag::new(Some(BODY_TAG_NAME));
    style.configure_body_tag(&text_tag);
    table.add(&text_tag);
    text_tag
}

/// Converts an inline baseline offset to a negative Pango rise in Pango units.
fn baseline_rise_units(baseline_offset: f64) -> i32 {
    if !baseline_offset.is_finite() || baseline_offset <= 0.0 {
        return 0;
    }
    #[allow(clippy::cast_possible_truncation)]
    let pixels = baseline_offset.round().clamp(0.0, 4096.0) as i32;
    -pixels.saturating_mul(gtk::pango::SCALE)
}

/// Looks up or creates a shared tag lowering an inline SVG anchor to the text baseline.
fn get_or_create_rise_tag(buffer: &gtk::TextBuffer, rise: i32) -> gtk::TextTag {
    let name = format!("inline-svg-rise-{}", rise / gtk::pango::SCALE);
    let table = buffer.tag_table();
    if let Some(existing) = table.lookup(&name) {
        return existing;
    }
    let text_tag = gtk::TextTag::new(Some(&name));
    text_tag.set_rise(rise);
    table.add(&text_tag);
    text_tag
}

/// Looks up a buffer text tag by semantic name or creates and configures it.
///
/// Existing tags are reconfigured on every call so system theme, contrast, and
/// typography changes apply to runs already present in the buffer tag table.
fn get_or_create_tag(
    buffer: &gtk::TextBuffer,
    tag: &PreviewTag,
    style: &ReadViewStyle,
) -> gtk::TextTag {
    let name = tag_name(tag);
    let table = buffer.tag_table();
    if let Some(existing) = table.lookup(&name) {
        style.configure_tag(&existing, tag);
        return existing;
    }
    let text_tag = gtk::TextTag::new(Some(&name));
    style.configure_tag(&text_tag, tag);
    table.add(&text_tag);
    text_tag
}

/// Maps a preview tag to a stable GTK text-tag name, embedding link destinations.
fn tag_name(tag: &PreviewTag) -> String {
    match tag {
        PreviewTag::Heading(level) => format!("heading-{level}"),
        PreviewTag::Emphasis => "emphasis".to_owned(),
        PreviewTag::Strong => "strong".to_owned(),
        PreviewTag::CodeSpan => "code-span".to_owned(),
        PreviewTag::CodeBlock => "code-block".to_owned(),
        PreviewTag::BlockQuote(depth) => format!("blockquote-{depth}"),
        PreviewTag::ListMarker => "list-marker".to_owned(),
        PreviewTag::ListDepth(depth) => format!("list-depth-{depth}"),
        PreviewTag::Link {
            destination, state, ..
        } => {
            if state.is_broken() {
                format!("broken-link:{destination}")
            } else {
                format!("link:{destination}")
            }
        }
        PreviewTag::TaskMarker(true) => "task-marker-checked".to_owned(),
        PreviewTag::TaskMarker(false) => "task-marker-unchecked".to_owned(),
        PreviewTag::Syntax(role) => format!("syntax-{}", role.name()),
        PreviewTag::ThematicBreak => "thematic-break".to_owned(),
    }
}

#[cfg(test)]
mod tests;
