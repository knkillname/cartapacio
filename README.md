# 📓 Cartapacio

Welcome to **Cartapacio** — a calm, local-first notebook for your Markdown pages, built with Rust, GTK4, and libadwaita for Ubuntu 26.04.

Cartapacio treats an ordinary folder on your disk as a notebook. There is no database, no proprietary format, and no manifest file: your pages are plain UTF-8 `.md` files you can read, sync, version, and edit with any other tool. Cartapacio simply gives them a thoughtful GNOME desktop home.

## 📚 Documentation

The project documentation is itself a Cartapacio notebook under [`docs/`](docs/home.md). Open that folder in Cartapacio to browse it, or start reading online:

- [Cartapacio Documentation](docs/home.md) — documentation home and feature highlights.
- [Installation](docs/installation.md) — release installation, installer options, runtime dependencies, updates, release publishing, and building from source.
- [User Guide](docs/user-guide.md) — notebooks, reading and editing, page management, tasks, journal, links, preferences, capabilities, and plugins.
- [Note Format](docs/note-format.md) — YAML front matter, managed fields, tags, and Markdown rules.
- [Development](docs/development.md) — repository layout, [verification](docs/development/verification.md), [API documentation](docs/development/api-documentation.md), [manual UI verification](docs/development/manual-ui-verification.md), [internationalization](docs/development/internationalization.md), and [OpenSpec workflow](docs/development/openspec-workflow.md).
- [Collaborating](docs/collaborating.md) — contribution guidelines and license information.

## 🚀 Quick Start

Install the latest Cartapacio release on Ubuntu 26.04 with one command:

```bash
wget -qO- https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

Or with `curl`:

```bash
curl -fsSL https://raw.githubusercontent.com/knkillname/cartapacio/main/install.sh | bash
```

See the [Installation](docs/installation.md) guide for installer options, runtime dependency handling, in-place updates, same-version reinstalls, and running from source.

## 📦 Releases and License

See [CHANGELOG.md](CHANGELOG.md) for the release history and [LICENSE](LICENSE) for the MIT license.
