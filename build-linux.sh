#!/bin/bash
set -e

cd "$(dirname "$0")"

echo "=== Deadfred Blender Checker - Linux Build ==="
echo ""

if ! command -v node &> /dev/null; then
    echo "ERROR: Node.js is not installed."
    echo "Install it from https://nodejs.org/ or via your package manager:"
    echo "  sudo apt install nodejs npm   (Debian/Ubuntu)"
    echo "  sudo dnf install nodejs npm   (Fedora)"
    exit 1
fi

echo "Installing dependencies..."
npm install

echo ""
echo "Building Linux AppImage..."
npx electron-builder --linux AppImage

echo ""
echo "Done! AppImage created in dist/"
ls -lh dist/*.AppImage 2>/dev/null || echo "(check dist/ folder)"
