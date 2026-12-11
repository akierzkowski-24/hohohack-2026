#!/bin/sh
# Give Antigravity (app + agy CLI) the same plugins and skills as Claude Code.
# Safe to re-run. Run from anywhere: sh scripts/setup-antigravity.sh
set -e

# 1. Antigravity CLI (installs to ~/.local/bin/agy)
if ! command -v agy >/dev/null 2>&1 && [ ! -x "$HOME/.local/bin/agy" ]; then
  curl -fsSL https://antigravity.google/cli/install.sh | bash
fi
PATH="$HOME/.local/bin:$PATH"
agy --version

# 2. Import the Claude Code plugins you installed (skills, subagents, MCP servers, instructions)
if [ -d "$HOME/.claude/plugins" ]; then
  agy plugin import claude
fi

# 3. Ponytail, in case the import did not bring it over
agy plugin list | grep -qi ponytail || agy plugin install https://github.com/DietrichGebert/ponytail

# 4. Anthropic skill bundles (document-skills, example-skills): the import skips them,
#    so point Antigravity at Claude Code's copy (only if you have no skills.json yet)
SKILLS_DIR="$HOME/.claude/plugins/marketplaces/anthropic-agent-skills/skills"
if [ -d "$SKILLS_DIR" ] && [ ! -f "$HOME/.gemini/config/skills.json" ]; then
  cat > "$HOME/.gemini/config/skills.json" <<'EOF'
{
  "entries": [
    {
      "path": "~/.claude/plugins/marketplaces/anthropic-agent-skills/skills",
      "include_only": ["docx", "pdf", "pptx", "xlsx", "algorithmic-art", "brand-guidelines", "canvas-design", "doc-coauthoring", "internal-comms", "mcp-builder", "skill-creator", "slack-gif-creator", "theme-factory", "web-artifacts-builder", "webapp-testing"]
    }
  ]
}
EOF
fi

# 5. CLI look: dark theme, like Claude Code (only if you have no CLI settings yet)
SETTINGS="$HOME/.gemini/antigravity-cli/settings.json"
if [ ! -f "$SETTINGS" ]; then
  mkdir -p "$(dirname "$SETTINGS")"
  printf '{\n  "colorScheme": "dark"\n}\n' > "$SETTINGS"
fi

agy plugin list
echo "Done. Restart the Antigravity app so it picks up the plugins."
