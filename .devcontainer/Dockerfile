FROM mcr.microsoft.com/devcontainers/base:resolute

USER root

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    pkg-config \
    libgtk-4-dev \
    libadwaita-1-dev \
    libglib2.0-dev \
    adwaita-icon-theme \
    fonts-cantarell \
    fonts-ubuntu \
    fonts-noto-core \
    gsettings-desktop-schemas \
    libegl1 \
    libgl1-mesa-dri \
    ca-certificates \
    gettext \
    curl \
    tar \
    && rm -rf /var/lib/apt/lists/*

USER vscode

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path \
    && curl -fsSL https://openspec.dev/cli/install.sh | sh

USER root

RUN ln -sf /home/vscode/.opencode/bin/opencode /usr/local/bin/opencode \
    && ln -sf /home/vscode/.local/bin/openspec /usr/local/bin/openspec

USER vscode
