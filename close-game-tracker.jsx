import { useState, useEffect, useCallback, useRef } from "react";

const LEAGUES = {
  nba: {
    name: "NBA",
    url: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard",
    totalMinutes: 48,
    color: "#C9082A",
    icon: "🏀",
  },
  ncaab: {
    name: "NCAAB",
    url: "https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard",
    totalMinutes: 40,
    color: "#1E4D8C",
    icon: "🏀",
  },
  nfl: {
    name: "NFL",
    url: "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard",
    totalMinutes: 60,
    color: "#013369",
    icon: "🏈",
  },
  cfb: {
    name: "CFB",
    url: "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard",
    totalMinutes: 60,
    color: "#8B2500",
    icon: "🏈",
  },
};

const POINT_THRESHOLD = 2;
const TIME_THRESHOLD = 0.08; // 8%
const POLL_INTERVAL = 30000; // 30 seconds

function parseTimeRemaining(clock, period, league) {
  if (!clock || !period) return null;

  const parts = clock.split(":").map(Number);
  let minutesLeft = 0;
  let secondsLeft = 0;

  if (parts.length === 2) {
    minutesLeft = parts[0];
    secondsLeft = parts[1];
  } else if (parts.length === 1) {
    secondsLeft = parts[0];
  }

  const currentPeriodTimeLeft = minutesLeft * 60 + secondsLeft;

  if (league === "nba") {
    const quarterLength = 12 * 60;
    const remainingQuarters = Math.max(0, 4 - period);
    return currentPeriodTimeLeft + remainingQuarters * quarterLength;
  } else if (league === "ncaab") {
    const halfLength = 20 * 60;
    const remainingHalves = Math.max(0, 2 - period);
    return currentPeriodTimeLeft + remainingHalves * halfLength;
  } else if (league === "nfl" || league === "cfb") {
    const quarterLength = 15 * 60;
    const remainingQuarters = Math.max(0, 4 - period);
    return currentPeriodTimeLeft + remainingQuarters * quarterLength;
  }
  return null;
}

function formatTimeRemaining(totalSeconds) {
  if (totalSeconds == null) return "--:--";
  const m = Math.floor(totalSeconds / 60);
  const s = Math.round(totalSeconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function getPercentRemaining(totalSeconds, league) {
  const totalGame = LEAGUES[league].totalMinutes * 60;
  return totalSeconds / totalGame;
}

function processGames(data, leagueKey) {
  if (!data?.events) return [];

  return data.events
    .map((event) => {
      const competition = event.competitions?.[0];
      if (!competition) return null;

      const status = competition.status;
      const isLive = status?.type?.state === "in";
      const isFinal = status?.type?.state === "post";
      const clock = status?.displayClock;
      const period = status?.period;

      const teams = competition.competitors || [];
      const home = teams.find((t) => t.homeAway === "home");
      const away = teams.find((t) => t.homeAway === "away");

      if (!home || !away) return null;

      const homeScore = parseInt(home.score || "0", 10);
      const awayScore = parseInt(away.score || "0", 10);
      const scoreDiff = Math.abs(homeScore - awayScore);

      let timeRemainingSeconds = null;
      let percentRemaining = null;

      if (isLive) {
        timeRemainingSeconds = parseTimeRemaining(clock, period, leagueKey);
        if (timeRemainingSeconds != null) {
          percentRemaining = getPercentRemaining(timeRemainingSeconds, leagueKey);
        }
      }

      const isCloseGame =
        isLive &&
        scoreDiff <= POINT_THRESHOLD &&
        percentRemaining != null &&
        percentRemaining <= TIME_THRESHOLD;

      return {
        id: event.id,
        league: leagueKey,
        isLive,
        isFinal,
        isCloseGame,
        homeTeam: home.team?.abbreviation || home.team?.shortDisplayName || "HOME",
        homeLogo: home.team?.logo,
        homeScore,
        awayTeam: away.team?.abbreviation || away.team?.shortDisplayName || "AWAY",
        awayLogo: away.team?.logo,
        awayScore,
        scoreDiff,
        clock: clock || "",
        period,
        periodDisplay: status?.type?.shortDetail || "",
        timeRemainingSeconds,
        percentRemaining,
      };
    })
    .filter(Boolean);
}

// Pulsing alert badge
function AlertBadge() {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        background: "linear-gradient(135deg, #ff2d2d, #ff6b35)",
        color: "#fff",
        fontSize: 11,
        fontWeight: 800,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        padding: "4px 10px",
        borderRadius: 4,
        animation: "pulse 1.2s ease-in-out infinite",
      }}
    >
      <span style={{ fontSize: 8 }}>🔴</span> CLOSE GAME
    </span>
  );
}

function GameCard({ game }) {
  const league = LEAGUES[game.league];
  const isAlert = game.isCloseGame;

  return (
    <div
      style={{
        background: isAlert
          ? "linear-gradient(135deg, rgba(255,45,45,0.08), rgba(255,107,53,0.06))"
          : "rgba(255,255,255,0.03)",
        border: isAlert ? "1.5px solid rgba(255,45,45,0.4)" : "1px solid rgba(255,255,255,0.06)",
        borderRadius: 12,
        padding: "16px 20px",
        transition: "all 0.3s ease",
        position: "relative",
        overflow: "hidden",
        animation: isAlert ? "alertGlow 2s ease-in-out infinite" : "none",
      }}
    >
      {/* League tag + status */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: league.color,
              background: `${league.color}15`,
              padding: "3px 8px",
              borderRadius: 4,
            }}
          >
            {league.icon} {league.name}
          </span>
          {isAlert && <AlertBadge />}
        </div>
        <span
          style={{
            fontSize: 11,
            color: game.isLive ? "#4ade80" : game.isFinal ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.5)",
            fontWeight: 600,
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          {game.isLive && (
            <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", background: "#4ade80", marginRight: 6, animation: "pulse 1.5s infinite" }} />
          )}
          {game.periodDisplay}
        </span>
      </div>

      {/* Scoreboard */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* Away */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1 }}>
          {game.awayLogo && (
            <img src={game.awayLogo} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} />
          )}
          <span style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.9)", fontFamily: "'Space Grotesk', sans-serif" }}>
            {game.awayTeam}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          <span
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: game.awayScore >= game.homeScore ? "#fff" : "rgba(255,255,255,0.45)",
              minWidth: 40,
              textAlign: "right",
            }}
          >
            {game.isLive || game.isFinal ? game.awayScore : "-"}
          </span>
          <span style={{ fontSize: 16, color: "rgba(255,255,255,0.2)", fontWeight: 300 }}>:</span>
          <span
            style={{
              fontSize: 26,
              fontWeight: 800,
              color: game.homeScore >= game.awayScore ? "#fff" : "rgba(255,255,255,0.45)",
              minWidth: 40,
              textAlign: "left",
            }}
          >
            {game.isLive || game.isFinal ? game.homeScore : "-"}
          </span>
        </div>
        {/* Home */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, justifyContent: "flex-end" }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: "rgba(255,255,255,0.9)", fontFamily: "'Space Grotesk', sans-serif" }}>
            {game.homeTeam}
          </span>
          {game.homeLogo && (
            <img src={game.homeLogo} alt="" style={{ width: 28, height: 28, objectFit: "contain" }} />
          )}
        </div>
      </div>

      {/* Time remaining bar for live close games */}
      {game.isLive && game.percentRemaining != null && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", fontFamily: "'JetBrains Mono', monospace" }}>
              Time left: {formatTimeRemaining(game.timeRemainingSeconds)}
            </span>
            <span style={{ fontSize: 10, color: "rgba(255,255,255,0.4)", fontFamily: "'JetBrains Mono', monospace" }}>
              {(game.percentRemaining * 100).toFixed(1)}%
            </span>
          </div>
          <div style={{ height: 3, background: "rgba(255,255,255,0.08)", borderRadius: 2, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.min(game.percentRemaining * 100, 100)}%`,
                background: game.percentRemaining <= TIME_THRESHOLD
                  ? "linear-gradient(90deg, #ff2d2d, #ff6b35)"
                  : "linear-gradient(90deg, #4ade80, #22d3ee)",
                borderRadius: 2,
                transition: "width 0.5s ease",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsPanel({ settings, setSettings, onClose }) {
  return (
    <div
      style={{
        position: "fixed",
        top: 0, left: 0, right: 0, bottom: 0,
        background: "rgba(0,0,0,0.7)",
        backdropFilter: "blur(8px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#1a1a2e",
          border: "1px solid rgba(255,255,255,0.1)",
          borderRadius: 16,
          padding: 32,
          maxWidth: 420,
          width: "90%",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: "0 0 24px", fontSize: 18, fontWeight: 700, color: "#fff", fontFamily: "'Space Grotesk', sans-serif" }}>
          Alert Settings
        </h3>

        <div style={{ marginBottom: 20 }}>
          <label style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>
            Point Margin (≤)
          </label>
          <input
            type="range" min={1} max={10} value={settings.pointThreshold}
            onChange={(e) => setSettings((s) => ({ ...s, pointThreshold: +e.target.value }))}
            style={{ width: "100%", accentColor: "#ff6b35" }}
          />
          <span style={{ fontSize: 24, fontWeight: 800, color: "#ff6b35", fontFamily: "'JetBrains Mono', monospace" }}>
            {settings.pointThreshold} pts
          </span>
        </div>

        <div style={{ marginBottom: 20 }}>
          <label style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>
            Time Remaining (≤)
          </label>
          <input
            type="range" min={1} max={25} value={settings.timeThreshold}
            onChange={(e) => setSettings((s) => ({ ...s, timeThreshold: +e.target.value }))}
            style={{ width: "100%", accentColor: "#ff6b35" }}
          />
          <span style={{ fontSize: 24, fontWeight: 800, color: "#ff6b35", fontFamily: "'JetBrains Mono', monospace" }}>
            {settings.timeThreshold}%
          </span>
          <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>
            NBA: {((settings.timeThreshold / 100) * 48).toFixed(1)} min &nbsp;|&nbsp;
            NCAAB: {((settings.timeThreshold / 100) * 40).toFixed(1)} min &nbsp;|&nbsp;
            NFL/CFB: {((settings.timeThreshold / 100) * 60).toFixed(1)} min
          </div>
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ display: "block", fontSize: 12, color: "rgba(255,255,255,0.5)", marginBottom: 8, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>
            Leagues
          </label>
          {Object.entries(LEAGUES).map(([key, l]) => (
            <label key={key} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", padding: "6px 0" }}>
              <input
                type="checkbox"
                checked={settings.leagues[key]}
                onChange={() => setSettings((s) => ({
                  ...s,
                  leagues: { ...s.leagues, [key]: !s.leagues[key] },
                }))}
                style={{ accentColor: l.color }}
              />
              <span style={{ color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: 600 }}>{l.icon} {l.name}</span>
            </label>
          ))}
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={() => setSettings((s) => ({ ...s, soundEnabled: !s.soundEnabled }))}
              style={{ accentColor: "#ff6b35" }}
            />
            <span style={{ color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: 600 }}>🔊 Sound alerts</span>
          </label>
        </div>

        <div style={{ marginBottom: 24 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={settings.browserNotifications}
              onChange={() => {
                if (!settings.browserNotifications && "Notification" in window) {
                  Notification.requestPermission().then((perm) => {
                    if (perm === "granted") {
                      setSettings((s) => ({ ...s, browserNotifications: true }));
                    }
                  });
                } else {
                  setSettings((s) => ({ ...s, browserNotifications: !s.browserNotifications }));
                }
              }}
              style={{ accentColor: "#ff6b35" }}
            />
            <span style={{ color: "rgba(255,255,255,0.8)", fontSize: 14, fontWeight: 600 }}>🔔 Browser notifications</span>
          </label>
        </div>

        <button
          onClick={onClose}
          style={{
            width: "100%",
            padding: "12px",
            background: "linear-gradient(135deg, #ff2d2d, #ff6b35)",
            border: "none",
            borderRadius: 8,
            color: "#fff",
            fontWeight: 700,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}

export default function CloseGameTracker() {
  const [allGames, setAllGames] = useState([]);
  const [closeGames, setCloseGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showAllGames, setShowAllGames] = useState(false);
  const [error, setError] = useState(null);
  const alertedGamesRef = useRef(new Set());

  const [settings, setSettings] = useState({
    pointThreshold: POINT_THRESHOLD,
    timeThreshold: TIME_THRESHOLD * 100,
    soundEnabled: true,
    browserNotifications: false,
    leagues: { nba: true, ncaab: true, nfl: true, cfb: true },
  });

  const playAlertSound = useCallback(() => {
    if (!settings.soundEnabled) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.4);
    } catch (e) { /* audio context not available */ }
  }, [settings.soundEnabled]);

  const sendNotification = useCallback(
    (game) => {
      if (!settings.browserNotifications || !("Notification" in window)) return;
      if (Notification.permission !== "granted") return;

      const league = LEAGUES[game.league];
      new Notification(`${league.icon} CLOSE GAME — ${league.name}`, {
        body: `${game.awayTeam} ${game.awayScore} - ${game.homeScore} ${game.homeTeam}\n${game.periodDisplay}`,
        icon: game.homeLogo || undefined,
        tag: game.id,
      });
    },
    [settings.browserNotifications]
  );

  const fetchScores = useCallback(async () => {
    try {
      const activeLeagues = Object.entries(settings.leagues)
        .filter(([, v]) => v)
        .map(([k]) => k);

      const results = await Promise.allSettled(
        activeLeagues.map((key) =>
          fetch(LEAGUES[key].url)
            .then((r) => r.json())
            .then((data) => processGames(data, key))
        )
      );

      const games = results
        .filter((r) => r.status === "fulfilled")
        .flatMap((r) => r.value);

      // Apply custom thresholds
      const close = games.filter(
        (g) =>
          g.isLive &&
          g.scoreDiff <= settings.pointThreshold &&
          g.percentRemaining != null &&
          g.percentRemaining <= settings.timeThreshold / 100
      );

      // Alert on new close games
      close.forEach((g) => {
        if (!alertedGamesRef.current.has(g.id)) {
          alertedGamesRef.current.add(g.id);
          playAlertSound();
          sendNotification(g);
        }
      });

      // Clean up alerts for games no longer close
      const closeIds = new Set(close.map((g) => g.id));
      alertedGamesRef.current.forEach((id) => {
        if (!closeIds.has(id)) alertedGamesRef.current.delete(id);
      });

      setAllGames(games);
      setCloseGames(close);
      setLastUpdate(new Date());
      setError(null);
    } catch (err) {
      setError("Failed to fetch scores. Retrying...");
    } finally {
      setLoading(false);
    }
  }, [settings, playAlertSound, sendNotification]);

  useEffect(() => {
    fetchScores();
    const interval = setInterval(fetchScores, POLL_INTERVAL);
    return () => clearInterval(interval);
  }, [fetchScores]);

  const liveGames = allGames.filter((g) => g.isLive);
  const upcomingGames = allGames.filter((g) => !g.isLive && !g.isFinal);
  const finalGames = allGames.filter((g) => g.isFinal);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #0a0a1a 0%, #111127 50%, #0d0d20 100%)",
        color: "#fff",
        fontFamily: "'Space Grotesk', 'SF Pro Display', sans-serif",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600;700;800&display=swap');
        
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        
        @keyframes alertGlow {
          0%, 100% { box-shadow: 0 0 0 0 rgba(255,45,45,0); }
          50% { box-shadow: 0 0 20px 2px rgba(255,45,45,0.15); }
        }
        
        @keyframes slideIn {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        
        @keyframes scanline {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100vh); }
        }
        
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #0a0a1a; }
        
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 3px; }
      `}</style>

      {/* Header */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          background: "rgba(10,10,26,0.85)",
          backdropFilter: "blur(20px)",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
          padding: "16px 24px",
        }}
      >
        <div style={{ maxWidth: 720, margin: "0 auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1
              style={{
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                background: "linear-gradient(135deg, #ff2d2d, #ff6b35, #ffb347)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
                fontFamily: "'Space Grotesk', sans-serif",
              }}
            >
              CLOSE GAME TRACKER
            </h1>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 2, fontFamily: "'JetBrains Mono', monospace" }}>
              {lastUpdate
                ? `Updated ${lastUpdate.toLocaleTimeString()} · Refreshes every ${POLL_INTERVAL / 1000}s`
                : "Loading..."}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={fetchScores}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 8,
                color: "rgba(255,255,255,0.7)",
                padding: "8px 12px",
                cursor: "pointer",
                fontSize: 14,
              }}
              title="Refresh"
            >
              ↻
            </button>
            <button
              onClick={() => setShowSettings(true)}
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 8,
                color: "rgba(255,255,255,0.7)",
                padding: "8px 12px",
                cursor: "pointer",
                fontSize: 14,
              }}
            >
              ⚙
            </button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 720, margin: "0 auto", padding: "24px 16px" }}>
        {loading && (
          <div style={{ textAlign: "center", padding: 60, color: "rgba(255,255,255,0.4)" }}>
            <div style={{ fontSize: 32, marginBottom: 12, animation: "pulse 1s infinite" }}>📡</div>
            <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }}>Scanning live games...</div>
          </div>
        )}

        {error && (
          <div style={{ padding: "12px 16px", background: "rgba(255,45,45,0.1)", border: "1px solid rgba(255,45,45,0.2)", borderRadius: 8, marginBottom: 16, fontSize: 13, color: "#ff6b6b" }}>
            {error}
          </div>
        )}

        {/* Close Games Alert Section */}
        {!loading && (
          <div style={{ marginBottom: 32 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: closeGames.length > 0 ? "#ff6b35" : "rgba(255,255,255,0.35)" }}>
                🚨 ALERTS
              </span>
              {closeGames.length > 0 && (
                <span
                  style={{
                    background: "#ff2d2d",
                    color: "#fff",
                    fontSize: 11,
                    fontWeight: 800,
                    padding: "2px 8px",
                    borderRadius: 10,
                    fontFamily: "'JetBrains Mono', monospace",
                    animation: "pulse 1.2s infinite",
                  }}
                >
                  {closeGames.length}
                </span>
              )}
            </div>

            {closeGames.length === 0 ? (
              <div
                style={{
                  padding: "40px 24px",
                  textAlign: "center",
                  background: "rgba(255,255,255,0.02)",
                  borderRadius: 12,
                  border: "1px dashed rgba(255,255,255,0.08)",
                }}
              >
                <div style={{ fontSize: 36, marginBottom: 8, opacity: 0.4 }}>📺</div>
                <div style={{ fontSize: 14, color: "rgba(255,255,255,0.4)", fontWeight: 500 }}>
                  No close games right now
                </div>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.25)", marginTop: 4, fontFamily: "'JetBrains Mono', monospace" }}>
                  Watching for games ≤{settings.pointThreshold}pts with ≤{settings.timeThreshold}% time left
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {closeGames.map((game, i) => (
                  <div key={game.id} style={{ animation: `slideIn 0.3s ease ${i * 0.05}s both` }}>
                    <GameCard game={game} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* All Live Games */}
        {!loading && liveGames.length > 0 && (
          <div style={{ marginBottom: 32 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
              <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "#4ade80" }}>
                🟢 LIVE
              </span>
              <span style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", fontFamily: "'JetBrains Mono', monospace" }}>
                {liveGames.length} game{liveGames.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {liveGames.map((game, i) => (
                <div key={game.id} style={{ animation: `slideIn 0.3s ease ${i * 0.03}s both` }}>
                  <GameCard game={game} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Toggle for all games */}
        {!loading && (finalGames.length > 0 || upcomingGames.length > 0) && (
          <div>
            <button
              onClick={() => setShowAllGames(!showAllGames)}
              style={{
                background: "none",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 8,
                color: "rgba(255,255,255,0.4)",
                padding: "10px 16px",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: "0.05em",
                width: "100%",
                transition: "all 0.2s",
              }}
            >
              {showAllGames ? "▲ Hide" : "▼ Show"} final & upcoming ({finalGames.length + upcomingGames.length})
            </button>

            {showAllGames && (
              <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                {finalGames.map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
                {upcomingGames.map((game) => (
                  <GameCard key={game.id} game={game} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Architecture notes */}
        <div
          style={{
            marginTop: 48,
            padding: "20px 24px",
            background: "rgba(255,255,255,0.02)",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.05)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "rgba(255,255,255,0.3)", marginBottom: 8 }}>
            ℹ How this works
          </div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,0.35)", lineHeight: 1.6, fontFamily: "'JetBrains Mono', monospace" }}>
            Polls ESPN's live scoreboard API every 30s for NBA, NCAAB, and NFL.
            Alerts trigger when a game is within {settings.pointThreshold} points
            with ≤{settings.timeThreshold}% of regulation time remaining.
            Enable browser notifications for background alerts.
          </div>
        </div>
      </div>

      {showSettings && (
        <SettingsPanel settings={settings} setSettings={setSettings} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
