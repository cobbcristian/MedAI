# Quick Live Server Start
Write-Host "Starting AI Telemedicine Platform - Live Server" -ForegroundColor Green
Write-Host "================================================" -ForegroundColor Green

# Install serve globally if not installed
Write-Host "Installing live server..." -ForegroundColor Yellow
npm install -g serve

# Start the live server
Write-Host "Starting live server..." -ForegroundColor Cyan
Write-Host "Your app will be available at: http://localhost:3000" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop the server" -ForegroundColor Yellow

# Serve the frontend build
serve -s frontend/build -l 3000
