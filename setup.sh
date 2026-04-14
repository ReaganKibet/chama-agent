#!/bin/bash
# Quick setup and demo runner for Chama Agent

echo "🚀 Chama Agent - Quick Setup"
echo "=============================="
echo ""

# Check if Node is installed
if ! command -v node &> /dev/null; then
    echo "❌ Node.js is not installed. Please install it first."
    exit 1
fi

echo "✅ Node.js found: $(node --version)"

# Check if npm packages are installed
if [ ! -d "node_modules" ]; then
    echo ""
    echo "📦 Installing dependencies..."
    npm install
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "📋 READY TO RUN DEMO"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "Run one of these commands:"
echo ""
echo "  1️⃣  FULL DEMO (recommended for presentation):"
echo "      npx ts-node scripts/demo.ts"
echo ""
echo "  2️⃣  Payment Simulator Only:"
echo "      npx ts-node scripts/daraja-simulator.ts"
echo ""
echo "  3️⃣  Start interactive agent:"
echo "      npm run dev"
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "📖 For more info, see: PRESENTATION_GUIDE.md"
echo ""
