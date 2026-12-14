use libadwaita as adw;

use adw::prelude::*;
use gtk4 as gtk;

const APP_ID: &str = "io.github.cartapacio.Cartapacio";

fn main() -> gtk::glib::ExitCode {
    let app = adw::Application::builder().application_id(APP_ID).build();
    app.connect_activate(build_ui);
    app.run()
}

fn build_ui(app: &adw::Application) {
    let content = gtk::Box::builder()
        .orientation(gtk::Orientation::Vertical)
        .halign(gtk::Align::Center)
        .valign(gtk::Align::Center)
        .spacing(12)
        .build();
    content.append(&styled_label("Cartapacio", "title-1"));
    content.append(&styled_label("Initial application skeleton", "dim-label"));

    let toolbar_view = adw::ToolbarView::new();
    toolbar_view.add_top_bar(&adw::HeaderBar::new());
    toolbar_view.set_content(Some(&content));

    adw::ApplicationWindow::builder()
        .application(app)
        .title("Cartapacio")
        .default_width(800)
        .default_height(600)
        .content(&toolbar_view)
        .build()
        .present();
}

fn styled_label(text: &str, css_class: &str) -> gtk::Label {
    let label = gtk::Label::builder().label(text).build();
    label.add_css_class(css_class);
    label
}
