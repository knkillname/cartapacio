//! Capture-phase `Ctrl+Click` link activation for the Edit view.
//!
//! Hit-testing reuses the Read view's widget-coordinate conversion and
//! [`LinkHit`] description while looking up targets in the latest
//! [`SourceDocument`]. Normal clicks pass through to GTK so editing cursor
//! placement is unchanged; `Ctrl+Click` claims the event only when it lands on
//! a link, opening available destinations through the shared Read-view link
//! path and leaving broken links non-navigating with their error-underline cue.

use gtk::prelude::*;
use gtk4 as gtk;

use cartapacio::document::source::SourceDocument;

use crate::app::read_view::{LinkHit, char_offset_at_position};

use super::EditorSession;
use super::buffer::byte_offset_for_char;

/// Returns whether the event modifiers include the link-activation modifier.
pub(super) const fn ctrl_pressed(modifiers: gtk::gdk::ModifierType) -> bool {
    modifiers.contains(gtk::gdk::ModifierType::CONTROL_MASK)
}

/// Reports whether a link hit should invoke the shared link opener.
pub(super) const fn hit_activates(hit: &LinkHit) -> bool {
    !hit.broken
}

/// Resolves a `Ctrl+Click` hit from buffer coordinates and the source model.
///
/// Returns `Some` only when `Ctrl` is held and `char_offset` lies inside a
/// link range. Available and broken links both return a hit; callers decide
/// whether to activate based on [`LinkHit::broken`].
pub(super) fn link_click_at_offset(
    text: &str,
    document: &SourceDocument,
    modifiers: gtk::gdk::ModifierType,
    char_offset: usize,
) -> Option<LinkHit> {
    if !ctrl_pressed(modifiers) {
        return None;
    }
    let byte_offset = byte_offset_for_char(text, char_offset);
    let link = document.link_at(byte_offset)?;
    Some(LinkHit {
        destination: link.destination.clone(),
        label: link.destination.clone(),
        broken: link.state.is_broken(),
    })
}

/// Installs the capture-phase click controller on the editor view.
///
/// `activate` receives the destination of an available link; broken links
/// claim the click but never call it, so they cannot navigate away.
pub(in crate::app) fn install(
    view: &gtk::TextView,
    session: &EditorSession,
    activate: impl Fn(&str) + 'static,
) {
    let click = gtk::GestureClick::new();
    click.set_button(1);
    click.set_propagation_phase(gtk::PropagationPhase::Capture);
    let view_for_click = view.clone();
    let session = session.clone();
    click.connect_pressed(move |gesture, _n_press, x, y| {
        let modifiers = gesture.current_event_state();
        if !ctrl_pressed(modifiers) {
            return;
        }
        let Some(char_offset) = char_offset_at_position(&view_for_click, x, y) else {
            return;
        };
        let Ok(char_offset) = usize::try_from(char_offset) else {
            return;
        };
        let buffer = view_for_click.buffer();
        let text = buffer
            .text(&buffer.start_iter(), &buffer.end_iter(), true)
            .to_string();
        let hit = {
            let document = session.document();
            link_click_at_offset(&text, &document, modifiers, char_offset)
        };
        let Some(hit) = hit else {
            return;
        };
        gesture.set_state(gtk::EventSequenceState::Claimed);
        if hit_activates(&hit) {
            activate(&hit.destination);
        }
    });
    view.add_controller(click);
}
