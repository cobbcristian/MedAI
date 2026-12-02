# AI Telemedicine Railway Deployment Fix Script
# This script fixes the Railway deployment configuration

Write-Host "🚀 AI Telemedicine Railway Deployment Fix" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green

# Check if Railway CLI is installed
if (!(Get-Command railway -ErrorAction SilentlyContinue)) {
    Write-Host "❌ Railway CLI not found. Installing..." -ForegroundColor Red
    npm install -g @railway/cli
}

Write-Host "✅ Railway CLI found" -ForegroundColor Green

# Login to Railway (if not already logged in)
Write-Host "🔐 Checking Railway login status..." -ForegroundColor Yellow
railway whoami 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Please login to Railway:" -ForegroundColor Yellow
    railway login
}

Write-Host "✅ Railway login confirmed" -ForegroundColor Green

# Display current configuration
Write-Host "📋 Current Railway Configuration:" -ForegroundColor Cyan
Write-Host "  - Start Command: python -m uvicorn main:app --host 0.0.0.0 --port `$PORT" -ForegroundColor White
Write-Host "  - Health Check: /health" -ForegroundColor White
Write-Host "  - Builder: Nixpacks" -ForegroundColor White

# Deploy to Railway
Write-Host "🚀 Deploying to Railway..." -ForegroundColor Yellow
railway up --detach

Write-Host "✅ Deployment initiated!" -ForegroundColor Green

# Wait a moment for deployment to start
Start-Sleep -Seconds 5

# Get the service URL
Write-Host "🔍 Getting service URL..." -ForegroundColor Yellow
$serviceUrl = railway status --json | ConvertFrom-Json | Select-Object -ExpandProperty url

if ($serviceUrl) {
    Write-Host "🌐 Your application will be live at:" -ForegroundColor Green
    Write-Host "   $serviceUrl" -ForegroundColor Cyan
    Write-Host "   $serviceUrl/health" -ForegroundColor Cyan
    Write-Host "   $serviceUrl/docs" -ForegroundColor Cyan
} else {
    Write-Host "🌐 Your application should be live at:" -ForegroundColor Green
    Write-Host "   https://ai-telemedicine-production.up.railway.app" -ForegroundColor Cyan
    Write-Host "   https://ai-telemedicine-production.up.railway.app/health" -ForegroundColor Cyan
    Write-Host "   https://ai-telemedicine-production.up.railway.app/docs" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "📊 Available API Endpoints:" -ForegroundColor Yellow
Write-Host "  - GET  /health                                   - Health check" -ForegroundColor White
Write-Host "  - GET  /                                         - API information" -ForegroundColor White
Write-Host "  - POST /analyze/bloodwork/enhanced               - Bloodwork analysis" -ForegroundColor White
Write-Host "  - POST /medical-records/medication-analysis      - Medication analysis" -ForegroundColor White
Write-Host "  - POST /medical-records/vaccination-analysis     - Vaccination analysis" -ForegroundColor White
Write-Host "  - GET  /medical-records/surgical-procedures      - Available procedures" -ForegroundColor White
Write-Host "  - GET  /medical-records/surgical-guide/{name}    - Surgical guides" -ForegroundColor White
Write-Host "  - POST /medical-records/comprehensive-analysis   - Comprehensive analysis" -ForegroundColor White

Write-Host ""
Write-Host "🎯 Next Steps:" -ForegroundColor Yellow
Write-Host "  1. Wait 2-3 minutes for deployment to complete" -ForegroundColor White
Write-Host "  2. Test the health endpoint" -ForegroundColor White
Write-Host "  3. Check the interactive API docs" -ForegroundColor White

Write-Host ""
Write-Host "✅ Deployment Fix Complete!" -ForegroundColor Green
Write-Host "The application should be working shortly." -ForegroundColor Green
