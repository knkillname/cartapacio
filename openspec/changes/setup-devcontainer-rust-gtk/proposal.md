# Proposal

## Why

The repository starts from a devcontainer that only includes an Ubuntu base image and the Rust feature: it lacks the GTK4/libadwaita development libraries, cannot display host graphical windows, and does not include OpenCode or OpenSpec. Without a reproducible environment that builds against Ubuntu 26.04 and exposes the GNOME graphical session, it is not possible to develop and validate the new Rust desktop application.

## Design Principles (SOLID, DRY, KISS)

Before detailing the change, the solution is designed by separating responsibilities and avoiding duplication and unnecessary complexity:

```mermaid
flowchart LR
    subgraph Environment["Development environment"]
        DF["Dockerfile<br/>Ubuntu 26.04 image<br/>Native dependencies and tools"]
        DC["devcontainer.json<br/>Wayland/D-Bus runtime"]
    end
    subgraph Application["Application"]
        MAIN["src/main.rs<br/>GTK4/libadwaita window"]
    end
    subgraph Quality["Quality"]
        LINT["Cargo.toml and rustfmt.toml<br/>Versioned strict rules"]
        CHECKS["fmt + strict Clippy + OpenSpec validate"]
    end
    DF --> DC
    DC --> MAIN
    MAIN -.-> LINT
    LINT --> CHECKS
```

```mermaid
flowchart LR
    A["Proposal<br/>SOLID/DRY/KISS diagrams"] --> B["Design<br/>concrete decisions"]
    B --> C["Tasks<br/>verifiable implementation"]
    C --> D["Implementation<br/>strict checks"]
    D --> E["Final refactor<br/>simplify without changing behavior"]
    E --> F["Strict verification<br/>fmt, Clippy, build, OpenSpec"]
    F -->|"fails"| E
    F -->|"passes"| G["Change complete"]
```

- **SOLID**: each piece has a single responsibility (image, container runtime, UI, and quality rules), and the UI depends on system libraries through GTK4/libadwaita interfaces.
- **DRY**: native dependencies are declared once in the `Dockerfile`, lint rules live in the Cargo/rustfmt configuration, and strict commands are documented once.
- **KISS**: no extra layers or frameworks; the skeleton is minimal, and quality is verified with standard tools. The final refactoring removes complexity without changing behavior.

## What Changes

- Add a devcontainer `Dockerfile` based on Ubuntu 26.04 (`resolute`) with GTK4, libadwaita, and GLib build dependencies, software rendering, and GNOME icons/themes.
- Install OpenCode and OpenSpec inside the container as development tools, available on `PATH` for any shell.
- Update `devcontainer.json` to build the custom image, keep the Rust feature without unnecessary targets, and mount the host Wayland/D-Bus runtime to run graphical applications on the desktop.
- Initialize the Cargo project at the repository root with a minimal `adw::Application` skeleton that dynamically links against the system GTK4/libadwaita libraries, using loose version requirements and ignoring generated lock files.
- Configure strict versioned linters: `rustfmt.toml`, Cargo/Clippy lints (`all`, `pedantic`, and `nursery` set to `deny`, plus `unsafe_code = "forbid"`), and strict OpenSpec validation.
- Refactor the modified code at the end of the change to simplify it without altering the specified behavior, then rerun the strict checks.
- Verify compilation and window execution on the host, and document the Ubuntu 26.04 compatibility requirement.

Out of scope: Cartapacio product features, packaging (`.deb`, Flatpak, or AppImage), continuous integration, and GPU acceleration.

## Capabilities

### New Capabilities

- `development-environment`: reproducible containerized development environment with native GNOME dependencies, development tools, and access to the host Wayland graphical session.
- `app-shell`: minimal desktop executable with a GTK4/libadwaita window that starts using Ubuntu 26.04 system libraries and passes strict static checks.

### Modified Capabilities

<!-- None: no prior capabilities exist in the project. -->

## Impact

- New files: `.devcontainer/Dockerfile`, `README.md`, `Cargo.toml`, `rustfmt.toml`, `src/main.rs`. Lock files (`Cargo.lock`, `.devcontainer/devcontainer-lock.json`) are generated locally during builds and are ignored.
- Modified: `.devcontainer/devcontainer.json`.
- Build dependencies (container only): `libgtk-4-dev`, `libadwaita-1-dev`, `libglib2.0-dev`, and graphics support packages; `gtk4` and `libadwaita` crates.
- Runtime dependencies: GTK4/libadwaita libraries included by default in Ubuntu 26.04 with GNOME, with no additional installations required.
- Development tools: OpenCode and OpenSpec installed only inside the container.
- Quality: `rustfmt`, strict Clippy, and `openspec validate --all --strict` as verification gates for the change.
