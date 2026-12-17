//! Cartapacio desktop binary entry point.
//!
//! Creates the libadwaita application with Cartapacio's application id and
//! delegates window and UI construction to [`app::build_ui`].

mod app;

use libadwaita as adw;

use adw::prelude::*;
use gtk4 as gtk;

const APP_ID: &str = "io.github.cartapacio.Cartapacio";

fn main() -> gtk::glib::ExitCode {
    cartapacio::i18n::init();
    let app = adw::Application::builder().application_id(APP_ID).build();
    app.connect_activate(app::build_ui);
    app.run()
}
