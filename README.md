# Antigravity Git Flow

Antigravity Git Flow is a powerful, minimalist VS Code extension designed to streamline your daily Git operations. It consolidates the most frequent Git actions into a single, intuitive sidebar interface, allowing you to stay in your flow without switching contexts.

## Features

- **🚀 One-Click Workflow**: Add all changes (`git add .`), commit with a message, and push to your remote origin in one single action.
- **📁 Sidebar Integration**: Lives directly in your Activity Bar for instant access. No more cluttered editor tabs.
- **✨ Smart Initialization**: Automatically detects non-Git projects and offers a one-click initialization (`git init`) with an optional remote origin setup.
- **🌿 Flexible Branching**: 
    - Seamlessly switch between local branches via a dropdown.
    - Automatically handles "empty" repositories by allowing you to specify your initial branch (e.g., `main`).
    - Enforces the `main` branch convention using `git branch -M`.
- **🎨 Theme-Integrated UI**: A sleek, native-feeling interface that respects your VS Code color theme.

## How to Use

1. **Install** the extension from the VSIX package.
2. Look for the **Antigravity Git** icon (the rocket/branch symbol) in your **Activity Bar** (left sidebar).
3. **If it's a new project**: Enter your Remote Origin URL and click **Initialize Git**.
4. **Daily Flow**:
    - Select your target branch.
    - Type your commit message.
    - Click **Commit & Push**.

## Commands

- `Antigravity: Focus Git Flow`: Quickly jumps to the Git Flow sidebar view.

## Requirements

- [Git](https://git-scm.com/) must be installed and available in your system's PATH.

---
*Built with ❤️ by Antigravity.*
