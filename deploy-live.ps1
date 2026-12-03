# AI Telemedicine Platform - Live Deployment Script
# This script deploys the entire application to production

Write-Host "🚀 Starting AI Telemedicine Platform Deployment..." -ForegroundColor Green

# Check if required tools are installed
Write-Host "📋 Checking prerequisites..." -ForegroundColor Yellow

# Check if Node.js is installed
try {
    $nodeVersion = node --version
    Write-Host "✅ Node.js found: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Node.js not found. Please install Node.js first." -ForegroundColor Red
    exit 1
}

# Check if npm is installed
try {
    $npmVersion = npm --version
    Write-Host "✅ npm found: $npmVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ npm not found. Please install npm first." -ForegroundColor Red
    exit 1
}

# Check if Java is installed
try {
    $javaVersion = java -version 2>&1 | Select-String "version"
    Write-Host "✅ Java found: $javaVersion" -ForegroundColor Green
} catch {
    Write-Host "❌ Java not found. Please install Java 17 or higher." -ForegroundColor Red
    exit 1
}

# Check if Maven is installed
try {
    $mvnVersion = mvn --version | Select-String "Apache Maven"
    Write-Host "✅ Maven found: $mvnVersion" -ForegroundColor Green
} catch {
    Write-Host "⚠️  Maven not found, will use Maven wrapper" -ForegroundColor Yellow
}

Write-Host "`n🔧 Building Frontend..." -ForegroundColor Yellow
Set-Location frontend

# Install dependencies
Write-Host "📦 Installing frontend dependencies..." -ForegroundColor Cyan
npm ci

# Build the application
Write-Host "🏗️  Building frontend application..." -ForegroundColor Cyan
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ Frontend build failed!" -ForegroundColor Red
    exit 1
}

Write-Host "✅ Frontend built successfully!" -ForegroundColor Green

# Return to root directory
Set-Location ..

Write-Host "`n🔧 Building Backend..." -ForegroundColor Yellow
Set-Location backend

# Build the backend
Write-Host "🏗️  Building backend application..." -ForegroundColor Cyan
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

# Return to root directory
Set-Location ..

Write-Host "`n🚀 Deployment Instructions:" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan

Write-Host "`n📱 Frontend Deployment (Vercel):" -ForegroundColor Yellow
Write-Host "1. Install Vercel CLI: npm install -g vercel" -ForegroundColor White
Write-Host "2. Login to Vercel: vercel login" -ForegroundColor White
Write-Host "3. Deploy frontend: vercel --prod" -ForegroundColor White
Write-Host "4. Set environment variable REACT_APP_API_URL to your backend URL" -ForegroundColor White

Write-Host "`n🔧 Backend Deployment (Railway):" -ForegroundColor Yellow
Write-Host "1. Install Railway CLI: npm install -g @railway/cli" -ForegroundColor White
Write-Host "2. Login to Railway: railway login" -ForegroundColor White
Write-Host "3. Initialize project: railway init" -ForegroundColor White
Write-Host "4. Deploy backend: railway up" -ForegroundColor White
Write-Host "5. Set environment variables in Railway dashboard:" -ForegroundColor White
Write-Host "   - DATABASE_URL (MySQL connection string)" -ForegroundColor White
Write-Host "   - JWT_SECRET (secure random string)" -ForegroundColor White
Write-Host "   - OPENAI_API_KEY (your OpenAI API key)" -ForegroundColor White
Write-Host "   - STRIPE_SECRET_KEY (your Stripe secret key)" -ForegroundColor White
Write-Host "   - MAIL_USERNAME (your email)" -ForegroundColor White
Write-Host "   - MAIL_PASSWORD (your email app password)" -ForegroundColor White

Write-Host "`n🌐 Alternative Deployment Options:" -ForegroundColor Yellow
Write-Host "• Frontend: Netlify, GitHub Pages, or any static hosting" -ForegroundColor White
Write-Host "• Backend: Heroku, DigitalOcean, AWS, or any cloud platform" -ForegroundColor White

Write-Host "`n📋 Quick Deploy Commands:" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Cyan

Write-Host "`n# Deploy to Vercel (Frontend)" -ForegroundColor Yellow
Write-Host "npm install -g vercel" -ForegroundColor White
Write-Host "vercel login" -ForegroundColor White
Write-Host "vercel --prod" -ForegroundColor White

Write-Host "`n# Deploy to Railway (Backend)" -ForegroundColor Yellow
Write-Host "npm install -g @railway/cli" -ForegroundColor White
Write-Host "railway login" -ForegroundColor White
Write-Host "railway init" -ForegroundColor White
Write-Host "railway up" -ForegroundColor White

Write-Host "`n🎉 Deployment setup complete!" -ForegroundColor Green
Write-Host "Follow the instructions above to deploy your application." -ForegroundColor White
Write-Host "Your AI Telemedicine platform will be live with all features!" -ForegroundColor Green
