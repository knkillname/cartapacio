mod app;

use libadwaita as adw;

use adw::prelude::*;
use gtk4 as gtk;

const APP_ID: &str = "io.github.cartapacio.Cartapacio";

fn main() -> gtk::glib::ExitCode {
    let app = adw::Application::builder().application_id(APP_ID).build();
    app.connect_activate(app::build_ui);
    app.run()
}
