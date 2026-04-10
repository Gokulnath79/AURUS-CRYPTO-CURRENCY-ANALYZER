# ====================================================================
# Run Auth Service - Port 8007
# ====================================================================
# This script starts the authentication microservice
# Make sure you have Python 3.11+ and dependencies installed
# Run this in a separate terminal window alongside other services

Write-Host "Starting Auth Service on port 8007..." -ForegroundColor Cyan

# Navigate to backend directory
Set-Location -Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot))

# Run the auth service using uvicorn
uvicorn services.auth.main:app --reload --host 0.0.0.0 --port 8007

# Keep window open on error
if ($LASTEXITCODE -ne 0) {
    Write-Host "Auth service failed to start. Check that dependencies are installed." -ForegroundColor Red
    Write-Host "Run: pip install -r requirements.txt" -ForegroundColor Yellow
}
