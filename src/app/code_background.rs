//! Text view subclass that paints continuous code-block backgrounds.
//!
//! `GtkTextTag` paragraph backgrounds cannot highlight empty paragraphs, so
//! code blocks with blank lines would otherwise render as split surfaces.
//! This view paints the complete line range of each code block behind the
//! text in the `BelowText` layer, including blank lines, while all text,
//! markers, selection, and editing behavior remain unchanged.

use gtk::glib;
use gtk::prelude::*;
use gtk::subclass::prelude::*;
use gtk4 as gtk;

use cartapacio::theme::Rgb;

/// Inclusive-exclusive range of GTK character offsets for one code block.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) struct CodeBackgroundRange {
    /// Inclusive first character offset of the code block.
    pub(super) start: usize,
    /// Exclusive character offset just past the code block.
    pub(super) end: usize,
}

mod imp {
    use std::cell::{Cell, RefCell};

    use gtk::glib;
    use gtk::prelude::*;
    use gtk::subclass::prelude::*;
    use gtk4 as gtk;

    use cartapacio::theme::Rgb;

    use crate::app::style::palette::rgba_of;

    #[derive(Default)]
    pub struct CodeBackgroundTextView {
        pub(super) ranges: RefCell<Vec<super::CodeBackgroundRange>>,
        pub(super) color: Cell<Option<Rgb>>,
        pub(super) left_margin: Cell<f64>,
        pub(super) right_margin: Cell<f64>,
    }

    #[glib::object_subclass]
    impl ObjectSubclass for CodeBackgroundTextView {
        const NAME: &'static str = "CartapacioCodeBackgroundTextView";
        type Type = super::CodeBackgroundTextView;
        type ParentType = gtk::TextView;
    }

    impl ObjectImpl for CodeBackgroundTextView {}

    impl WidgetImpl for CodeBackgroundTextView {}

    impl TextViewImpl for CodeBackgroundTextView {
        fn snapshot_layer(&self, layer: gtk::TextViewLayer, snapshot: gtk::Snapshot) {
            if layer == gtk::TextViewLayer::BelowText {
                self.draw_code_backgrounds(&snapshot);
            }
            self.parent_snapshot_layer(layer, snapshot);
        }
    }

    impl CodeBackgroundTextView {
        /// Draws one full-width rectangle for each continuous code block range.
        #[allow(clippy::cast_possible_truncation, clippy::cast_precision_loss)]
        fn draw_code_backgrounds(&self, snapshot: &gtk::Snapshot) {
            let Some(color) = self.color.get() else {
                return;
            };
            let ranges = self.ranges.borrow();
            if ranges.is_empty() {
                return;
            }
            let view = self.obj();
            let left_margin = self.left_margin.get().max(0.0);
            let right_margin = self.right_margin.get().max(0.0);
            let width = f64::from(view.width()) - left_margin - right_margin;
            if width <= 0.0 {
                return;
            }
            let buffer = view.buffer();
            let max_offset = buffer.end_iter().offset();
            let rgba = rgba_of(color);
            for range in ranges.iter() {
                if range.start >= range.end {
                    continue;
                }
                let start = i32::try_from(range.start)
                    .unwrap_or(i32::MAX)
                    .clamp(0, max_offset);
                let last_char = range.end.saturating_sub(1);
                let last_char = i32::try_from(last_char)
                    .unwrap_or(i32::MAX)
                    .clamp(0, max_offset.saturating_sub(1));
                if start > last_char {
                    continue;
                }
                let start_line = buffer.iter_at_offset(start).line();
                let end_line = buffer.iter_at_offset(last_char).line();
                let Some(first_iter) = buffer.iter_at_line(start_line) else {
                    continue;
                };
                let Some(last_iter) = buffer.iter_at_line(end_line) else {
                    continue;
                };
                let (first_y, _) = view.line_yrange(&first_iter);
                let (last_y, last_height) = view.line_yrange(&last_iter);
                let height = last_y.saturating_add(last_height).saturating_sub(first_y);
                if height <= 0 {
                    continue;
                }
                let bounds = gtk::graphene::Rect::new(
                    left_margin as f32,
                    first_y as f32,
                    width as f32,
                    height as f32,
                );
                snapshot.append_color(&rgba, &bounds);
            }
        }
    }
}

glib::wrapper! {
    /// Text view that paints continuous code-block surfaces behind text.
    pub struct CodeBackgroundTextView(ObjectSubclass<imp::CodeBackgroundTextView>)
        @extends gtk::TextView, gtk::Widget,
        @implements gtk::Accessible, gtk::Buildable, gtk::ConstraintTarget, gtk::Scrollable;
}

impl CodeBackgroundTextView {
    /// Creates a text view capable of painting code-block backgrounds.
    pub(super) fn new() -> Self {
        glib::Object::new()
    }

    /// Replaces code-block ranges, background color, and horizontal insets.
    fn set_code_backgrounds(
        &self,
        ranges: Vec<CodeBackgroundRange>,
        color: Rgb,
        left_margin: f64,
        right_margin: f64,
    ) {
        let imp = self.imp();
        *imp.ranges.borrow_mut() = ranges;
        imp.color.set(Some(color));
        imp.left_margin.set(left_margin);
        imp.right_margin.set(right_margin);
        self.queue_draw();
    }
}

/// Creates an upcast text view backed by [`CodeBackgroundTextView`].
pub(super) fn new_code_background_view() -> gtk::TextView {
    CodeBackgroundTextView::new().upcast()
}

/// Updates code-block backgrounds when the view is a [`CodeBackgroundTextView`].
pub(super) fn set_code_block_backgrounds(
    view: &gtk::TextView,
    ranges: Vec<CodeBackgroundRange>,
    color: Rgb,
    left_margin: f64,
    right_margin: f64,
) {
    if let Some(code_background_view) = view.downcast_ref::<CodeBackgroundTextView>() {
        code_background_view.set_code_backgrounds(ranges, color, left_margin, right_margin);
    }
}

/// Returns the stored code-block background ranges for tests.
#[cfg(test)]
pub(super) fn code_background_ranges(view: &gtk::TextView) -> Vec<CodeBackgroundRange> {
    view.downcast_ref::<CodeBackgroundTextView>()
        .map_or_else(Vec::new, |code_background_view| {
            code_background_view.imp().ranges.borrow().clone()
        })
}
