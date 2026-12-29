FROM mcr.microsoft.com/devcontainers/base:resolute

USER root

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    gettext \
    dpkg-dev \
    fakeroot \
    rpm \
    cpio \
    file \
    zip \
    unzip \
    xvfb \
    libgtk-3-0t64 \
    libatk1.0-0t64 \
    libatk-bridge2.0-0t64 \
    libcairo2 \
    libcups2t64 \
    libdbus-1-3 \
    libexpat1 \
    libglib2.0-0t64 \
    libpango-1.0-0 \
    libudev1 \
    libx11-6 \
    libxcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxext6 \
    libxfixes3 \
    libxkbcommon0 \
    libxrandr2 \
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

RUN curl -fsSL https://openspec.dev/cli/install.sh | sh && \
    curl -fsSL https://opencode.ai/install | bash
ENV PATH="/home/vscode/.local/bin:/home/vscode/.opencode/bin:${PATH}"
