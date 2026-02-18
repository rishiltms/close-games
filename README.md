# 🚨 Close Game Tracker

Push notifications on your phone when NBA, NCAA Basketball, NFL, or NCAA Football games get tight — within 2 points with less than 8% of the game remaining.

## How It Works

A lightweight Node.js service (zero dependencies) polls ESPN's live scoreboard API every 30 seconds. When a game meets your thresholds, it sends a push notification to your phone via [Ntfy.sh](https://ntfy.sh).

**Alert thresholds (defaults):**
| League | 8% of game = | Point margin |
|--------|-------------|--------------|
| NBA    | 3:50 left   | ≤ 2 points   |
| NCAAB  | 3:12 left   | ≤ 2 points   |
| NFL    | 4:48 left   | ≤ 2 points   |
| CFB    | 4:48 left   | ≤ 2 points   |

## Quick Start (5 minutes)

### Step 1: Get notifications on your phone

1. Install the **Ntfy** app on your iPhone ([App Store](https://apps.apple.com/us/app/ntfy/id1625396347)) or Android ([Play Store](https://play.google.com/store/apps/details?id=io.heckel.ntfy))
2. Open the app, tap **+**, and subscribe to a unique topic name  
   - Pick something unique like `rishi-close-games-2024` (anyone who knows the topic can see notifications)
3. Done! You'll receive push notifications on this topic.

### Step 2: Run the service

#### Option A: Run locally
```bash
cd backend
NTFY_TOPIC=rishi-close-games-2024 node server.js
```

#### Option B: Deploy to Railway (free tier, always on)
1. Push this repo to GitHub
2. Go to [railway.app](https://railway.app), create new project → "Deploy from GitHub repo"
3. Add environment variable: `NTFY_TOPIC=rishi-close-games-2024`
4. Deploy! Railway's free tier gives you 500 hours/month — plenty for this.

#### Option C: Deploy to Fly.io (free tier)
```bash
cd backend
fly launch --name close-game-tracker
fly secrets set NTFY_TOPIC=rishi-close-games-2024
fly deploy
```

#### Option D: Deploy to Render (free tier)
1. Push to GitHub
2. Go to [render.com](https://render.com), new Web Service → connect repo
3. Set build command: (leave blank), start command: `node server.js`
4. Add env var: `NTFY_TOPIC=rishi-close-games-2024`

### Step 3: Test it

```bash
# Send a test notification to your phone
curl http://localhost:3000/test

# Check service status
curl http://localhost:3000/health
```

## Configuration

All settings are via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `NTFY_TOPIC` | `close-game-alerts` | Your ntfy.sh topic name (pick something unique!) |
| `NTFY_SERVER` | `https://ntfy.sh` | Ntfy server URL (use default unless self-hosting) |
| `POINT_THRESHOLD` | `2` | Max point differential to trigger alert |
| `TIME_THRESHOLD_PCT` | `8` | Max % of game time remaining to trigger alert |
| `POLL_INTERVAL_SEC` | `30` | Seconds between ESPN API polls |
| `LEAGUES` | `nba,ncaab,nfl,cfb` | Comma-separated list of leagues to monitor |
| `PORT` | `3000` | Health check HTTP port |

### Example: More aggressive alerts (5 points, 15% time)
```bash
NTFY_TOPIC=my-games POINT_THRESHOLD=5 TIME_THRESHOLD_PCT=15 node server.js
```

### Example: Only football
```bash
NTFY_TOPIC=my-games LEAGUES=nfl,cfb node server.js
```

## Features

- **Zero dependencies** — pure Node.js, no npm install needed
- **Smart cooldown** — won't spam you about the same game (5 min cooldown between alerts for same game)
- **Tied games get URGENT priority** — louder notification when games are tied
- **Health endpoint** — `/health` returns JSON status for monitoring
- **Test endpoint** — `/test` sends a test notification
- **Lightweight** — uses ~15MB RAM, minimal CPU

## Notification Examples

**High priority (close game):**
```
🏀 NBA CLOSE GAME
Lakers 108 - 107 Celtics
4th Quarter 2:34 · 2:34 left (5.3%)
1pt margin
```

**Urgent priority (tied game):**
```
🏈 NFL CLOSE GAME  
Chiefs 24 - 24 Eagles
4th Quarter 3:12 · 3:12 left (5.3%)
TIED
```

## Architecture

```
ESPN API ──(poll every 30s)──→ Node.js Server ──(push)──→ Ntfy.sh ──→ 📱 Your Phone
```

No database, no auth, no complex infrastructure. Just a single Node.js file that runs forever.

## Files

```
backend/
├── server.js      # The entire service (single file, zero deps)
├── package.json   # For npm start convenience  
├── Dockerfile     # For container deployment
└── README.md      # This file

close-game-tracker.jsx  # React webapp (optional visual dashboard)
```
