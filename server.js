#!/usr/bin/env node

/**
 * Close Game Tracker — Backend Notification Service
 * 
 * Polls ESPN live scoreboards every 30 seconds for NBA, NCAAB, NFL, and CFB.
 * Sends push notifications via Ntfy.sh when a game is within the point/time thresholds.
 * 
 * SETUP:
 *   1. Install the Ntfy app on your iPhone (https://ntfy.sh)
 *   2. Subscribe to your chosen topic (e.g. "rishi-close-games-2024")
 *   3. Set your topic name in the NTFY_TOPIC env var or config below
 *   4. Run: node server.js
 * 
 * ENV VARS (all optional — sensible defaults provided):
 *   NTFY_TOPIC        — your ntfy.sh topic (default: "close-game-alerts")
 *   NTFY_SERVER        — ntfy server URL (default: "https://ntfy.sh")
 *   POINT_THRESHOLD    — max point differential (default: 2)
 *   TIME_THRESHOLD_PCT — max % of game remaining (default: 8)
 *   POLL_INTERVAL_SEC  — seconds between polls (default: 30)
 *   LEAGUES            — comma-separated: nba,ncaab,nfl,cfb (default: all)
 *   PORT               — HTTP health check port (default: 3000)
 */

const http = require("http");
const https = require("https");

// ──────────────────────────── CONFIG ────────────────────────────

const CONFIG = {
  ntfyTopic: process.env.NTFY_TOPIC || "close-game-alerts",
  ntfyServer: process.env.NTFY_SERVER || "https://ntfy.sh",
  pointThreshold: parseInt(process.env.POINT_THRESHOLD || "2", 10),
  timeThresholdPct: parseInt(process.env.TIME_THRESHOLD_PCT || "8", 10),
  pollIntervalSec: parseInt(process.env.POLL_INTERVAL_SEC || "30", 10),
  enabledLeagues: (process.env.LEAGUES || "nba,ncaab,nfl,cfb").split(",").map((s) => s.trim()),
  port: parseInt(process.env.PORT || "3000", 10),
};

const LEAGUES = {
  nba: {
    name: "NBA",
    emoji: "🏀",
    url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
    totalSeconds: 48 * 60,
    periodName: "Q",
  },
  ncaab: {
    name: "NCAAB",
    emoji: "🏀",
    url: "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard",
    totalSeconds: 40 * 60,
    periodName: "H",
  },
  nfl: {
    name: "NFL",
    emoji: "🏈",
    url: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard",
    totalSeconds: 60 * 60,
    periodName: "Q",
  },
  cfb: {
    name: "CFB",
    emoji: "🏈",
    url: "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard",
    totalSeconds: 60 * 60,
    periodName: "Q",
  },
};

// ──────────────────────────── STATE ────────────────────────────

// Track alerts sent to avoid spamming.  Key = gameId, Value = timestamp
const alertedGames = new Map();
// Cooldown: don't re-alert the same game for 5 minutes
const ALERT_COOLDOWN_MS = 5 * 60 * 1000;
// Stats
let stats = { polls: 0, alerts: 0, lastPoll: null, closeGamesNow: 0, errors: 0 };

// ──────────────────────────── HELPERS ────────────────────────────

function fetch(url) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https") ? https : http;
    client
      .get(url, { headers: { "User-Agent": "CloseGameTracker/1.0" } }, (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(new Error(`JSON parse error: ${e.message}`));
          }
        });
      })
      .on("error", reject);
  });
}

function postNtfy(title, message, priority = "high", tags = []) {
  return new Promise((resolve, reject) => {
    const url = new URL(`/${CONFIG.ntfyTopic}`, CONFIG.ntfyServer);
    const body = JSON.stringify({
      topic: CONFIG.ntfyTopic,
      title,
      message,
      priority: priority === "high" ? 4 : 3,
      tags,
    });

    const options = {
      method: "POST",
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname,
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => resolve(data));
    });
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

function parseTimeRemaining(clock, period, leagueKey) {
  if (!clock || period == null) return null;

  const parts = clock.split(":").map(Number);
  let mins = 0, secs = 0;
  if (parts.length === 2) { mins = parts[0]; secs = parts[1]; }
  else if (parts.length === 1) { secs = parts[0]; }

  const currentPeriodLeft = mins * 60 + secs;

  if (leagueKey === "nba") {
    return currentPeriodLeft + Math.max(0, 4 - period) * 12 * 60;
  } else if (leagueKey === "ncaab") {
    return currentPeriodLeft + Math.max(0, 2 - period) * 20 * 60;
  } else {
    // NFL and CFB: 4 x 15 min
    return currentPeriodLeft + Math.max(0, 4 - period) * 15 * 60;
  }
}

function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function processGames(data, leagueKey) {
  if (!data?.events) return [];

  const league = LEAGUES[leagueKey];
  const timeThreshold = CONFIG.timeThresholdPct / 100;

  return data.events
    .map((event) => {
      const comp = event.competitions?.[0];
      if (!comp) return null;

      const status = comp.status;
      if (status?.type?.state !== "in") return null; // only live games

      const clock = status.displayClock;
      const period = status.period;

      const teams = comp.competitors || [];
      const home = teams.find((t) => t.homeAway === "home");
      const away = teams.find((t) => t.homeAway === "away");
      if (!home || !away) return null;

      const homeScore = parseInt(home.score || "0", 10);
      const awayScore = parseInt(away.score || "0", 10);
      const diff = Math.abs(homeScore - awayScore);

      if (diff > CONFIG.pointThreshold) return null;

      const timeLeft = parseTimeRemaining(clock, period, leagueKey);
      if (timeLeft == null) return null;

      const pctRemaining = timeLeft / league.totalSeconds;
      if (pctRemaining > timeThreshold) return null;

      return {
        id: event.id,
        league: leagueKey,
        leagueName: league.name,
        emoji: league.emoji,
        homeName: home.team?.displayName || home.team?.abbreviation || "HOME",
        homeAbbr: home.team?.abbreviation || "HOME",
        homeScore,
        awayName: away.team?.displayName || away.team?.abbreviation || "AWAY",
        awayAbbr: away.team?.abbreviation || "AWAY",
        awayScore,
        diff,
        timeLeft,
        pctRemaining,
        periodDisplay: status.type?.shortDetail || `${league.periodName}${period} ${clock}`,
      };
    })
    .filter(Boolean);
}

// ──────────────────────────── MAIN LOOP ────────────────────────────

async function poll() {
  stats.polls++;
  stats.lastPoll = new Date().toISOString();

  const allCloseGames = [];

  for (const leagueKey of CONFIG.enabledLeagues) {
    const league = LEAGUES[leagueKey];
    if (!league) continue;

    try {
      const data = await fetch(league.url);
      const closeGames = processGames(data, leagueKey);
      allCloseGames.push(...closeGames);
    } catch (err) {
      stats.errors++;
      console.error(`[${new Date().toISOString()}] Error fetching ${league.name}: ${err.message}`);
    }
  }

  stats.closeGamesNow = allCloseGames.length;

  // Send alerts for new close games (respecting cooldown)
  const now = Date.now();
  for (const game of allCloseGames) {
    const lastAlerted = alertedGames.get(game.id);
    if (lastAlerted && now - lastAlerted < ALERT_COOLDOWN_MS) continue;

    alertedGames.set(game.id, now);
    stats.alerts++;

    const title = `${game.emoji} ${game.leagueName} CLOSE GAME`;
    const scoreLine = `${game.awayName} ${game.awayScore} - ${game.homeScore} ${game.homeName}`;
    const detail = `${game.periodDisplay} · ${formatTime(game.timeLeft)} left (${(game.pctRemaining * 100).toFixed(1)}%)`;
    const diffText = game.diff === 0 ? "TIED" : `${game.diff}pt margin`;
    const message = `${scoreLine}\n${detail}\n${diffText}`;

    const tags = game.diff === 0 ? ["rotating_light", "fire"] : ["rotating_light"];
    const priority = "default";

    try {
      await postNtfy(title, message, priority, tags);
      console.log(`[${new Date().toISOString()}] 🚨 ALERT: ${title} — ${scoreLine} (${detail})`);
    } catch (err) {
      stats.errors++;
      console.error(`[${new Date().toISOString()}] Ntfy error: ${err.message}`);
    }
  }

  // Cleanup old alert entries (>30 min old)
  for (const [id, ts] of alertedGames) {
    if (now - ts > 30 * 60 * 1000) alertedGames.delete(id);
  }

  // Log status
  if (allCloseGames.length > 0) {
    console.log(`[${new Date().toISOString()}] 🔥 ${allCloseGames.length} close game(s) detected`);
  } else if (stats.polls % 20 === 0) {
    // Log heartbeat every ~10 min
    console.log(`[${new Date().toISOString()}] 💤 No close games. Polls: ${stats.polls}, Alerts sent: ${stats.alerts}`);
  }
}

// ──────────────────────────── HEALTH CHECK SERVER ────────────────────────────

function startHealthServer() {
  const server = http.createServer((req, res) => {
    if (req.url === "/health" || req.url === "/") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "running",
          config: {
            topic: CONFIG.ntfyTopic,
            pointThreshold: CONFIG.pointThreshold,
            timeThresholdPct: CONFIG.timeThresholdPct,
            pollIntervalSec: CONFIG.pollIntervalSec,
            leagues: CONFIG.enabledLeagues,
          },
          stats,
        })
      );
    } else if (req.url === "/test") {
      // Send a test notification
      postNtfy(
        "🧪 Test Alert",
        "Close Game Tracker is working! You'll get alerts here.",
        "default",
        ["white_check_mark"]
      ).then(() => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("Test notification sent!");
      }).catch((err) => {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end(`Error: ${err.message}`);
      });
    } else {
      res.writeHead(404);
      res.end("Not found");
    }
  });

  server.listen(CONFIG.port, () => {
    console.log(`Health check server on http://localhost:${CONFIG.port}`);
    console.log(`  GET /       — status & stats`);
    console.log(`  GET /test   — send test notification`);
  });
}

// ──────────────────────────── STARTUP ────────────────────────────

function main() {
  console.log("╔══════════════════════════════════════════╗");
  console.log("║     🚨 CLOSE GAME TRACKER — Backend     ║");
  console.log("╠══════════════════════════════════════════╣");
  console.log(`║  Ntfy topic:   ${CONFIG.ntfyTopic.padEnd(25)}║`);
  console.log(`║  Point margin: ≤${String(CONFIG.pointThreshold).padEnd(24)}║`);
  console.log(`║  Time left:    ≤${(CONFIG.timeThresholdPct + "%").padEnd(24)}║`);
  console.log(`║  Poll every:   ${(CONFIG.pollIntervalSec + "s").padEnd(25)}║`);
  console.log(`║  Leagues:      ${CONFIG.enabledLeagues.join(", ").padEnd(25)}║`);
  console.log("╚══════════════════════════════════════════╝");
  console.log("");
  console.log("📱 To receive notifications on your phone:");
  console.log(`   1. Install Ntfy app: https://ntfy.sh`);
  console.log(`   2. Subscribe to topic: "${CONFIG.ntfyTopic}"`);
  console.log(`   3. That's it! Alerts will appear as push notifications.`);
  console.log("");

  startHealthServer();

  // Initial poll
  poll();
  // Recurring poll
  setInterval(poll, CONFIG.pollIntervalSec * 1000);
}

main();
