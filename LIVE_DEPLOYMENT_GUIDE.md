# 🚀 AI Telemedicine Platform - Live Deployment Guide

This guide will help you deploy your AI Telemedicine platform live with all features working and a beautiful UI.

## 📋 Prerequisites

- Node.js 18+ installed
- Java 17+ installed
- Maven (optional, Maven wrapper is included)
- Git repository with your code
- API keys for external services

## 🎯 Quick Deployment Options

### Option 1: Vercel + Railway (Recommended)
- **Frontend**: Vercel (React app)
- **Backend**: Railway (Spring Boot)
- **Database**: Railway MySQL or PlanetScale

### Option 2: Netlify + Heroku
- **Frontend**: Netlify (React app)
- **Backend**: Heroku (Spring Boot)
- **Database**: Heroku Postgres

### Option 3: GitHub Pages + Railway
- **Frontend**: GitHub Pages (React app)
- **Backend**: Railway (Spring Boot)
- **Database**: Railway MySQL

## 🚀 Step-by-Step Deployment

### 1. Frontend Deployment (Vercel)

```bash
# Install Vercel CLI
npm install -g vercel

# Login to Vercel
vercel login

# Navigate to frontend directory
cd frontend

# Deploy to Vercel
vercel --prod
```

**Environment Variables to set in Vercel:**
```
REACT_APP_API_URL=https://your-backend-url.railway.app
```

### 2. Backend Deployment (Railway)

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login to Railway
railway login

# Initialize Railway project
railway init

# Deploy to Railway
railway up
```

**Environment Variables to set in Railway:**

```env
# Database
DATABASE_URL=mysql://username:password@host:port/database
DB_USERNAME=your_db_username
DB_PASSWORD=your_db_password

# JWT Security
JWT_SECRET=your-super-secret-jwt-key-that-is-at-least-256-bits-long

# OpenAI API
OPENAI_API_KEY=sk-your-openai-api-key

# Stripe (for payments)
STRIPE_SECRET_KEY=sk_test_your_stripe_secret_key
STRIPE_PUBLISHABLE_KEY=pk_test_your_stripe_publishable_key

# Email Configuration
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=your-email@gmail.com
MAIL_PASSWORD=your-app-password

# Twilio (for SMS)
TWILIO_ACCOUNT_SID=your-twilio-account-sid
TWILIO_AUTH_TOKEN=your-twilio-auth-token

# Admin credentials
ADMIN_USERNAME=admin
ADMIN_PASSWORD=secure-admin-password

# Frontend URL
FRONTEND_URL=https://your-frontend-url.vercel.app
```

### 3. Database Setup

#### Option A: Railway MySQL
1. Create a new MySQL service in Railway
2. Copy the connection string to `DATABASE_URL`
3. The database will be automatically migrated using Flyway

#### Option B: PlanetScale
1. Create a new database in PlanetScale
2. Use the connection string format: `mysql://username:password@host:port/database`
3. Enable SSL and set timezone parameters

### 4. Domain Configuration

#### Custom Domain Setup
1. **Vercel**: Add custom domain in Vercel dashboard
2. **Railway**: Add custom domain in Railway dashboard
3. Update environment variables with new URLs

#### SSL Configuration
- Vercel: Automatic SSL
- Railway: Automatic SSL
- Custom domains: Configure DNS records

## 🔧 Configuration Files

### Frontend Configuration
- `vercel.json`: Vercel deployment configuration
- `frontend/package.json`: Dependencies and build scripts
- `frontend/src/services/api.js`: API endpoint configuration

### Backend Configuration
- `railway.json`: Railway deployment configuration
- `backend/Dockerfile`: Container configuration
- `backend/src/main/resources/application-prod.yml`: Production settings

## 🎨 UI Features Included

✅ **Modern Material-UI Design**
- Responsive layout
- Dark/Light theme support
- Beautiful animations with Framer Motion

✅ **Advanced AI Features**
- Symptom analysis
- Medical record analysis
- AI-powered recommendations
- Image analysis for medical scans

✅ **Telemedicine Features**
- Video consultations
- Real-time chat
- Appointment scheduling
- Medical records management

✅ **Patient Portal**
- Dashboard with health metrics
- Medication tracking
- Appointment history
- Insurance management

✅ **Admin Features**
- Patient management
- Analytics dashboard
- Billing management
- Crisis mode toggle

## 🚨 Troubleshooting

### Common Issues

#### Frontend Issues
1. **Build Failures**
   ```bash
   cd frontend
   npm ci
   npm run build
   ```

2. **API Connection Issues**
   - Check `REACT_APP_API_URL` environment variable
   - Verify backend is running
   - Check CORS configuration

#### Backend Issues
1. **Database Connection**
   - Verify `DATABASE_URL` format
   - Check database credentials
   - Ensure database is accessible

2. **Build Failures**
   ```bash
   cd backend
   ./mvnw clean package -DskipTests
   ```

3. **Environment Variables**
   - Verify all required variables are set
   - Check variable names and values
   - Restart deployment after changes

### Health Checks

#### Frontend Health Check
```bash
curl https://your-frontend-url.vercel.app
```

#### Backend Health Check
```bash
curl https://your-backend-url.railway.app/actuator/health
```

## 📊 Monitoring

### Vercel Analytics
- Page views and performance
- Error tracking
- User behavior analytics

### Railway Monitoring
- Application logs
- Resource usage
- Error tracking
- Performance metrics

## 🔒 Security Checklist

- [ ] JWT secret is secure and unique
- [ ] API keys are properly configured
- [ ] Database credentials are secure
- [ ] CORS is properly configured
- [ ] HTTPS is enabled
- [ ] Environment variables are encrypted
- [ ] Admin credentials are secure

## 🎉 Success Indicators

Your deployment is successful when:

1. ✅ Frontend loads without errors
2. ✅ Backend health check passes
3. ✅ Database migrations complete
4. ✅ User registration works
5. ✅ Login functionality works
6. ✅ AI features are responsive
7. ✅ File uploads work
8. ✅ Real-time features work

## 📞 Support

If you encounter issues:

1. Check the logs in your deployment platform
2. Verify all environment variables are set
3. Test locally first
4. Check the troubleshooting section above
5. Review the configuration files

## 🚀 Quick Deploy Script

Run the included PowerShell script for automated deployment:

```powershell
.\deploy-live.ps1
```

This script will:
- Check prerequisites
- Build both frontend and backend
- Provide deployment instructions
- Guide you through the process

---

**🎯 Your AI Telemedicine platform will be live with all features working!**
