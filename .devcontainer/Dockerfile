FROM mcr.microsoft.com/devcontainers/base:resolute

USER root

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    gettext \
    dpkg-dev \
    fakeroot \
    xvfb \
    libgtk-4-1 \
    libadwaita-1-0 \
    libnss3 \
    libasound2t64 \
    libgbm1 \
    libxss1 \
    libxtst6 \
    libatspi2.0-0 \
    libsecret-1-0 \
    libegl1 \
    libgl1-mesa-dri \
    fonts-cantarell \
    fonts-ubuntu \
    fonts-noto-core \
    gsettings-desktop-schemas \
    && rm -rf /var/lib/apt/lists/*

USER vscode

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN curl -fsSL https://openspec.dev/cli/install.sh | sh
ENV PATH="/home/vscode/.local/bin:${PATH}"
