# Quick setup and demo runner for Chama Agent (Windows PowerShell)

Write-Host "🚀 Chama Agent - Quick Setup" -ForegroundColor Green
Write-Host "==============================" -ForegroundColor Green
Write-Host ""

# Check if Node is installed
$nodeCheck = & where.exe node 2>$null
if (-not $nodeCheck) {
    Write-Host "❌ Node.js is not installed. Please install it first." -ForegroundColor Red
    exit 1
}

$nodeVersion = & node --version 2>$null
Write-Host "✅ Node.js found: $nodeVersion" -ForegroundColor Green

# Check if npm packages are installed
if (-not (Test-Path "node_modules")) {
    Write-Host ""
    Write-Host "📦 Installing dependencies..." -ForegroundColor Yellow
    & npm install
}

Write-Host ""
Write-Host "✅ Setup complete!" -ForegroundColor Green
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host "📋 READY TO RUN DEMO" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""
Write-Host "Run one of these commands:" -ForegroundColor White
Write-Host ""
Write-Host "  1️⃣  FULL DEMO (recommended for presentation):" -ForegroundColor Yellow
Write-Host "      npx ts-node scripts/demo.ts" -ForegroundColor White
Write-Host ""
Write-Host "  2️⃣  Payment Simulator Only:" -ForegroundColor Yellow
Write-Host "      npx ts-node scripts/daraja-simulator.ts" -ForegroundColor White
Write-Host ""
Write-Host "  3️⃣  Start interactive agent:" -ForegroundColor Yellow
Write-Host "      npm run dev" -ForegroundColor White
Write-Host ""
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Cyan
Write-Host ""
Write-Host "📖 For more info, see: PRESENTATION_GUIDE.md" -ForegroundColor Green
Write-Host ""
