# AI Telemedicine Platform - Quick Deployment
Write-Host "🚀 AI Telemedicine Platform - Quick Deployment" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Green

# Check prerequisites
Write-Host "📋 Checking prerequisites..." -ForegroundColor Yellow

# Check Node.js
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js found: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js not found. Please install Node.js first." -ForegroundColor Red
    exit 1
}

# Check Java
try {
    $javaVersion = java -version 2>&1 | Select-String "version"
    Write-Host "✅ Java found: $javaVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Java not found. Please install Java 17 or higher." -ForegroundColor Red
    exit 1
}

Write-Host "`n🔧 Building applications..." -ForegroundColor Yellow

# Build frontend
Write-Host "📱 Building frontend..." -ForegroundColor Cyan
Set-Location frontend
npm ci
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Frontend build failed!" -ForegroundColor Red
    exit 1
}
Write-Host "✅ Frontend built successfully!" -ForegroundColor Green
Set-Location ..

# Build backend
Write-Host "🔧 Building backend..." -ForegroundColor Cyan
Set-Location backend
if (Test-Path "mvnw") {
    ./mvnw clean package -DskipTests
} else {
    mvn clean package -DskipTests
}
if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Backend build failed!" -ForegroundColor Red
    exit 1
}
Write-Host "✅ Backend built successfully!" -ForegroundColor Green
Set-Location ..

Write-Host "`n🚀 DEPLOYMENT INSTRUCTIONS" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan

Write-Host "`n📱 FRONTEND DEPLOYMENT (Vercel):" -ForegroundColor Yellow
Write-Host "1. Install Vercel CLI: npm install -g vercel" -ForegroundColor White
Write-Host "2. Login to Vercel: vercel login" -ForegroundColor White
Write-Host "3. Deploy: cd frontend; vercel --prod" -ForegroundColor White
Write-Host "4. Set REACT_APP_API_URL to your backend URL" -ForegroundColor White

Write-Host "`n🔧 BACKEND DEPLOYMENT (Railway):" -ForegroundColor Yellow
Write-Host "1. Install Railway CLI: npm install -g @railway/cli" -ForegroundColor White
Write-Host "2. Login to Railway: railway login" -ForegroundColor White
Write-Host "3. Deploy: railway up" -ForegroundColor White
Write-Host "4. Set environment variables in Railway dashboard" -ForegroundColor White

Write-Host "`n🔑 REQUIRED ENVIRONMENT VARIABLES:" -ForegroundColor Yellow
Write-Host "• DATABASE_URL (MySQL connection)" -ForegroundColor White
Write-Host "• JWT_SECRET (secure random string)" -ForegroundColor White
Write-Host "• OPENAI_API_KEY (your OpenAI key)" -ForegroundColor White
Write-Host "• STRIPE_SECRET_KEY (your Stripe key)" -ForegroundColor White
Write-Host "• MAIL_USERNAME (your email)" -ForegroundColor White
Write-Host "• MAIL_PASSWORD (your email password)" -ForegroundColor White

Write-Host "`n🎉 READY TO DEPLOY!" -ForegroundColor Green
Write-Host "Your AI Telemedicine platform will be live with all features!" -ForegroundColor Green
