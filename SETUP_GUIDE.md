# Aurus Project - Complete Setup & Running Guide

## Prerequisites
Before starting, ensure you have installed:
- **Docker Desktop** (with Docker Compose) - [Download](https://www.docker.com/products/docker-desktop)
- **Node.js 18+** (for frontend development) - [Download](https://nodejs.org/)
- **Python 3.9+** (optional, for local development) - [Download](https://www.python.org/)
- **Git** - [Download](https://git-scm.com/)

Verify installations:
```powershell
docker --version
node --version
npm --version
python --version
```

---

## Quick Start (5 minutes)

### Step 1: Navigate to Project
```powershell
cd d:\Aurus\aurus-backend
```

### Step 2: Start All Services
```powershell
docker-compose up -d
```

Wait for all services to be healthy (2-3 minutes):
```powershell
docker-compose ps
```

Expected output - all services should show "Running" or "Healthy":
```
✔ aurus-timescaledb    Healthy
✔ aurus-auth           Healthy  
✔ aurus-backend        Running
✔ aurus-frontend       Running
✔ aurus-kafka          Running
✔ aurus-redis          Running
... (other services)
```

### Step 3: Verify Services
Test backend health:
```powershell
curl http://localhost:8000/health
```

Test auth service:
```powershell
curl http://localhost:8007/health
```

### Step 4: Access Frontend
Open browser and navigate to:
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **Auth Service**: http://localhost:8007

---

## Complete Step-by-Step Setup

### Phase 1: Project Initialization

**Step 1.1: Clone/Navigate to Project**
```powershell
cd d:\Aurus\aurus-backend
```

**Step 1.2: Verify Project Structure**
The following structure should exist:
```
aurus-backend/
├── services/          (Python services)
├── frontend/          (Next.js app)
├── docker/            (Dockerfile)
├── docker-compose.yml (Orchestration)
├── requirements.txt   (Python dependencies)
└── .env              (Configuration)
```

**Step 1.3: Check Dependencies Fix**
Verify that `requirements.txt` has bcrypt 3.2.0:
```powershell
Select-String -Path requirements.txt -Pattern "bcrypt"
```

Expected output: `bcrypt==3.2.0` (NOT 4.1.3)

If it shows bcrypt==4.1.3, update it:
```powershell
(Get-Content requirements.txt) -replace 'bcrypt==4\.1\.3', 'bcrypt==3.2.0' | Set-Content requirements.txt
```

---

### Phase 2: Docker Environment Setup

**Step 2.1: Clean Previous Containers (First Time Only)**
```powershell
docker-compose down -v
docker system prune -f
```

**Step 2.2: Build Docker Images**
```powershell
docker-compose build
```

This will build images for:
- Backend (FastAPI)
- Auth Service (FastAPI)
- Frontend (Next.js)
- AI Service
- Sentiment Service
- Alerts Service
- Ingestion Service
- Processor Service
- Chat Service
- Plus infrastructure (Kafka, Redis, TimescaleDB, Zookeeper)

**Step 2.3: Start All Services**
```powershell
docker-compose up -d
```

**Step 2.4: Monitor Startup**
```powershell
# Watch service status
docker-compose ps

# Follow logs of a specific service
docker logs aurus-auth -f
docker logs aurus-backend -f
docker logs aurus-frontend -f
```

**Step 2.5: Wait for Database to Initialize**
TimescaleDB needs ~30 seconds to start. Check health:
```powershell
docker-compose ps | Select-String "timescaledb"
```

Wait until status shows "Healthy".

---

### Phase 3: Verify Backend Services

**Step 3.1: Check Backend Health**
```powershell
curl -v http://localhost:8000/health
```

Expected response:
```json
{
  "status": "success",
  "data": {
    "service": "backend",
    "status": "ok"
  }
}
```

**Step 3.2: Check Auth Service Health**
```powershell
curl -v http://localhost:8007/health
```

**Step 3.3: Check Database Readiness**
```powershell
curl http://localhost:8007/health/ready
```

Expected response when ready:
```json
{
  "status": "success",
  "data": {
    "service": "auth",
    "status": "ready"
  }
}
```

**Step 3.4: Check Auth Service Logs for Errors**
```powershell
docker logs aurus-auth --tail 20

# Should NOT see bcrypt errors like:
# "AttributeError: module 'bcrypt' has no attribute '__about__'"
```

If you see bcrypt errors, rebuild:
```powershell
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

---

### Phase 4: Test Registration (Full Flow)

**Step 4.1: Test User Registration**
```powershell
$body = @{
    name = "Test User"
    email = "testuser@example.com"
    password = "SecurePassword123"
} | ConvertTo-Json

$response = Invoke-WebRequest -Uri http://localhost:8007/auth/register `
    -Method POST `
    -Headers @{"Content-Type"="application/json"} `
    -Body $body `
    -UseBasicParsing

Write-Host "Status: $($response.StatusCode)"
$response.Content | ConvertFrom-Json | ConvertTo-Json -Depth 5
```

Expected response (201 or 200):
```json
{
  "status": "success",
  "data": {
    "message": "User registered successfully"
  }
}
```

**Step 4.2: Test User Login**
```powershell
$body = @{
    email = "testuser@example.com"
    password = "SecurePassword123"
} | ConvertTo-Json

$response = Invoke-WebRequest -Uri http://localhost:8007/auth/login `
    -Method POST `
    -Headers @{"Content-Type"="application/json"} `
    -Body $body `
    -UseBasicParsing

Write-Host "Status: $($response.StatusCode)"
$response.Content | ConvertFrom-Json | ConvertTo-Json -Depth 5
```

Expected response (200):
```json
{
  "status": "success",
  "data": {
    "access_token": "eyJ0eXAiOiJKV1QiLCJhbGc...",
    "token_type": "bearer",
    "user": {
      "id": 1,
      "name": "Test User",
      "email": "testuser@example.com"
    }
  }
}
```

**Step 4.3: Test Frontend Registration**
1. Go to http://localhost:3000
2. Click "Sign Up" if on login page
3. Fill in:
   - Name: `Test User 2`
   - Email: `testuser2@example.com`
   - Password: `SecurePassword123`
   - Confirm Password: `SecurePassword123`
4. Click "Sign Up"
5. Should redirect to Dashboard

---

### Phase 5: Frontend Setup & Development

**Step 5.1: Install Frontend Dependencies**
```powershell
cd d:\Aurus\aurus-backend\frontend
npm install
```

**Step 5.2: Verify Frontend Environment**
```powershell
# Check if .env.local exists
Test-Path .env.local

# If not, create it from example
Copy-Item .env.local.example .env.local
```

**Step 5.3: Start Frontend Dev Server (Optional)**
If running frontend locally instead of Docker:
```powershell
cd d:\Aurus\aurus-backend\frontend
npm run dev
```

Then access: http://localhost:3000

**Step 5.4: Stop Docker Frontend**
If running locally, stop Docker's frontend:
```powershell
docker-compose stop aurus-frontend
```

---

### Phase 6: Service-Specific Ports & Endpoints

| Service | Port | Health Endpoint | Status |
|---------|------|-----------------|--------|
| Backend API | 8000 | `http://localhost:8000/health` | ✓ Required |
| Auth Service | 8007 | `http://localhost:8007/health` | ✓ Required |
| Sentiment | 8003 | `http://localhost:8003/health` | ✓ Required |
| Alerts | 8004 | `http://localhost:8004/health` | ✓ Required |
| AI Service | 8005 | `http://localhost:8005/health` | ✓ Required |
| Ingestion | 8001 | `http://localhost:8001/health` | ✓ Required |
| Processor | 8002 | `http://localhost:8002/health` | ✓ Required |
| Chat | 8006 | `http://localhost:8006/health` | ✓ Required |
| Frontend | 3000 | `http://localhost:3000` | ✓ Required |
| Kafka | 9092 | `localhost:9092` | ✓ Required |
| Redis | 6379 | `localhost:6379` | ✓ Required |
| TimescaleDB | 5432 | `localhost:5432` | ✓ Required |

---

## Troubleshooting

### Problem 1: "bcrypt" version error (AttributeError: __about__)
**Solution**: Update requirements.txt to use bcrypt==3.2.0 and rebuild:
```powershell
docker-compose down
docker-compose build --no-cache
docker-compose up -d
```

### Problem 2: Port Already in Use
**Solution**: Find and stop the service using the port:
```powershell
# Find process on port 8000
netstat -ano | Select-String ":8000"

# Kill process (replace PID)
taskkill /PID <PID> /F

# Or stop Docker and the conflicting service
docker-compose down
```

### Problem 3: TimescaleDB Won't Start
**Solution**: 
```powershell
# Check logs
docker logs aurus-timescaledb

# Remove volume and restart
docker volume rm aurus-backend_timescaledb_data
docker-compose up -d
```

### Problem 4: Registration Returns 400 Error
**Causes & Solutions**:
1. Auth service not running: `docker-compose ps | Select-String "auth"`
2. Database not initialized: `docker logs aurus-auth --tail 50`
3. Request missing fields: ensure email, name, password are provided
4. Password too long: max 72 bytes (usually ~50-60 characters is safe)

**Debug**:
```powershell
# Check auth service logs
docker logs aurus-auth --tail 30

# Restart auth service
docker-compose restart aurus-auth
```

### Problem 5: Frontend Won't Connect to Backend
**Solution**: Check NEXT_BACKEND_API_URL in frontend/.env.local:
```
NEXT_BACKEND_API_URL=http://localhost:8000
NEXT_AUTH_API_URL=http://localhost:8007
```

### Problem 6: Services Keep Crashing
**Solution**:
```powershell
# Check individual service logs
docker logs aurus-backend --tail 50
docker logs aurus-auth --tail 50

# Clean rebuild
docker-compose down -v
docker system prune -f
docker-compose build --no-cache
docker-compose up -d
```

---

## Development Workflow

### Local Backend Development
```powershell
# Create Python environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt

# Run specific service
uvicorn services.auth.main:app --reload --host 0.0.0.0 --port 8007
```

### Local Frontend Development
```powershell
cd frontend
npm install
npm run dev
```

### Database Queries
```powershell
# Connect to TimescaleDB
docker exec -it aurus-timescaledb psql -U aurus -d aurus

# Query users
SELECT * FROM users;
```

### Kafka Debugging
```powershell
# Connect to Kafka
docker exec -it aurus-kafka kafka-topics --bootstrap-server localhost:29092 --list

# Create topic
docker exec -it aurus-kafka kafka-topics --create --bootstrap-server localhost:29092 --topic test_topic
```

---

## Stopping & Restarting

### Stop All Services (Keep Data)
```powershell
docker-compose stop
```

### Stop All Services (Delete Data)
```powershell
docker-compose down
```

### Stop & Delete Everything
```powershell
docker-compose down -v
docker system prune -f
```

### Restart Specific Service
```powershell
docker-compose restart aurus-auth
docker-compose restart aurus-backend
docker-compose restart aurus-frontend
```

---

## Performance Tips

1. **Allocate enough Docker resources**:
   - CPU: At least 4 cores recommended
   - Memory: At least 8GB recommended
   - Disk: At least 20GB free space

2. **Check Docker resource usage**:
   ```powershell
   docker stats
   ```

3. **Monitor logs in real-time**:
   ```powershell
   docker-compose logs -f
   ```

4. **Database optimization** (after setup):
   ```sql
   -- Create indexes
   CREATE INDEX idx_users_email ON users(email);
   CREATE INDEX idx_users_created_at ON users(created_at);
   ```

---

## Quick Commands Reference

```powershell
# Start everything
docker-compose up -d

# Stop everything
docker-compose down

# View all running services
docker-compose ps

# View service logs
docker logs aurus-auth -f
docker logs aurus-backend -f

# Rebuild all images
docker-compose build --no-cache

# Run a one-off command in a service
docker-compose exec aurus-auth ls -la

# Remove all volumes (warning: deletes data)
docker volume prune -f

# Check service health
curl http://localhost:8000/health
curl http://localhost:8007/health
curl http://localhost:3000
```

---

## Success Checklist ✓

- [ ] All Docker images built successfully
- [ ] `docker-compose ps` shows all services running
- [ ] Backend health: `curl http://localhost:8000/health` returns success
- [ ] Auth health: `curl http://localhost:8007/health` returns success
- [ ] Frontend loads: `http://localhost:3000` shows login page
- [ ] Registration works: Can create new user account
- [ ] Login works: Can log in with created account
- [ ] Database initialized: Users table created in TimescaleDB
- [ ] No bcrypt errors in logs: `docker logs aurus-auth` is clean

---

## Need Help?

1. Check logs first: `docker logs <service-name>`
2. Verify port availability: `netstat -ano | Select-String ":<port>"`
3. Restart specific service: `docker-compose restart <service>`
4. Full clean rebuild: `docker-compose down -v && docker-compose up -d --build`

Good luck! 🚀
