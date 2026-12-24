"use client";
import { useEffect, useState, useRef } from "react";
import {
  Activity,
  Bell,
  ChartNoAxesColumn,
  Check,
  MessageCircle,
  Radio,
  Send,
  Sparkles,
  Trophy,
  X,
  Zap,
  Target,
} from "lucide-react";
import { path, request, useMatch, type Session } from "./useMatch";
import Ask from "./Ask";
import MatchBall from "./MatchBall";
import { Crease } from "./Crease";
import Stadium from "./Stadium";
import { buckets, type Ball } from "../server/cricket";

const tabs = ["Live feed", "Scorecard", "Leaderboard", "Ask the match"];
const icons = [Activity, ChartNoAxesColumn, Trophy, Sparkles];
function Mark({ b }: { b: Ball }) {
  return <span className={"mark m" + b.result}>{b.result}</span>;
}
function voice(set: (s: string) => void, notify: (s: string) => void) {
  type Speech = {
    start(): void;
    onresult: (event: { results: { transcript: string }[][] }) => void;
    onerror: () => void;
    lang: string;
  };
  const w = window as unknown as Record<string, new () => Speech>;
  const Input = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Input)
    return notify("Voice is unavailable here. Try Chrome or type a question.");
  const speech = new Input();
  speech.lang = "en-IN";
  speech.onresult = (e) => {
    set(e.results[0][0].transcript);
    notify("Review your question and press Send");
  };
  speech.onerror = () =>
    notify("Could not hear you. Check microphone permission.");
  speech.start();
  notify("Listening…");
}
export default function Home() {
  const { balls, status, missed, report, messages, leaderboard, key, ai } =
    useMatch();
  const [tab, choose] = useState(0),
    [area, show] = useState(0),
    [session, login] = useState<Session | null>(null),
    [signup, register] = useState(false),
    [note, notify] = useState(""),
    [pick, save] = useState(""),
    [filter, filterBy] = useState("All"),
    [alerts, enable] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    login(JSON.parse(localStorage.session || "null"));
    save(localStorage.pick || "");
  }, []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => notify(""), 4000);
    return () => clearTimeout(t);
  }, [note]);
  function guard() {
    if (session) return true;
    modal.current?.showModal();
    return false;
  }
  async function run(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === "Sign in to participate") {
        login(null);
        localStorage.removeItem("session");
        modal.current?.showModal();
      }
      notify(msg);
    }
  }
  function open(t: number) {
    show(0);
    choose(t);
    if (innerWidth < 800)
      requestAnimationFrame(() => {
        if (t === 0) window.scrollTo(0, 0);
        else
          document.querySelector(".panel")?.scrollIntoView({ block: "start" });
      });
  }
  const b = balls.at(-1);
  if (!b)
    return (
      <main id="match" role="status" className="boot">
        <img src="/icon.svg" width="48" height="48" alt="" />
        <h1>Krikbuzz Live</h1>
        <h2>
          {status === "Offline"
            ? "Offline · Waiting for a connection…"
            : status === "Unavailable"
              ? "Match server unavailable · Retrying…"
              : "Connecting to the match…"}
        </h2>
        <p>The demo match keeps running even if this screen is still loading.</p>
      </main>
    );
  const s = b.state,
    india = s.innings === 1;
  const over = balls.filter(
    (a) => a.game === b.game && a.innings === b.innings && a.over === b.over,
  );
  const overRuns = over.reduce((n, x) => n + x.runs, 0);
  const rollover = s.ended || b.over === 20;
  const upcoming = rollover ? 1 : b.over + 1;
  const game = b.game + (rollover && !india ? 1 : 0);
  const innings = rollover ? (india ? 2 : 1) : b.innings;
  const prefix = [session?.user.id, game, innings, upcoming, ""].join(":");
  const selected = pick.startsWith(prefix) ? pick.slice(prefix.length) : "";
  const highlights = balls.findLast((a) => a.summary)?.summary;
  const feed = balls
    .filter((x) => x.game === b.game && x.innings === b.innings)
    .filter(
      (a) =>
        filter === "All" ||
        (filter === "Wickets"
          ? a.result === "W"
          : a.result === 4 || a.result === 6),
    )
    .reverse();
  const notice = (
    <div className="toast" hidden={!note} role="status">
      {note}
    </div>
  );
  return (
    <>
      <header>
        <div className="bar">
          <button className="brand" onClick={() => open(0)}>
            <img src="/icon.svg" width="34" height="34" alt="" />
            krikbuzz<span>live</span>
          </button>
          <nav>
            <button className={tab < 2 ? "active" : ""} onClick={() => open(0)}>
              <Radio />
              Match centre
            </button>
            <button
              className={tab === 2 ? "active" : ""}
              onClick={() => open(2)}
            >
              <Trophy />
              Leaderboard
            </button>
          </nav>
          <button className="ask" onClick={() => open(3)}>
            <Sparkles />
            Ask the match
          </button>
          <button
            className="bell"
            aria-label="Enable wicket alerts"
            onClick={() =>
              guard() &&
              run(async () => {
                if (
                  !key ||
                  !("PushManager" in window) ||
                  process.env.NODE_ENV !== "production"
                )
                  return notify(
                    "Wicket alerts require push configuration and a supported browser.",
                  );
                const reg = await navigator.serviceWorker.ready;
                const sub = await reg.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: key,
                });
                await request(path + "push", sub);
                enable(true);
                notify("Wicket alerts enabled");
              })
            }
          >
            {alerts ? <Check /> : <Bell />}
          </button>
          <button
            className="primary"
            onClick={() => modal.current?.showModal()}
          >
            {session ? session.user.name.slice(0, 12) : "Sign in"}
          </button>
        </div>
      </header>
      <main id="match">
        <div className="title">
          <h1>
            India <em>vs</em> Australia
          </h1>
          <span className="tag">T20</span>
          <small>Simulation #{b.game}</small>
          <small className="right">
            {status === "Live"
              ? ""
              : status + " · " + new Date(b.at).toLocaleTimeString()}
          </small>
        </div>
        <div className="grid">
          <section className={area === 0 ? "" : "away"}>
            <article className="hero">
              <Stadium />
              <MatchBall />
              <div className="line">
                <strong
                  className={"live " + (status === "Live" ? "" : "delayed")}
                >
                  ● {status.toUpperCase()}
                </strong>
                <span>{india ? "1st" : "2nd"} innings · 20 overs</span>
              </div>
              <div className="teams" aria-live="polite" aria-atomic="true">
                <div>
                  <i className={india ? "flag in" : "flag au"} />
                  {india ? "IND" : "AUS"}{" "}
                  <strong>
                    {s.runs}/{s.wickets}
                  </strong>{" "}
                  <span>({s.overs})</span>
                </div>
                <div className="other">
                  <i className={india ? "flag au" : "flag in"} />
                  {india ? "AUS" : "IND"}{" "}
                  <span>
                    {s.first
                      ? s.first.runs + "/" + s.first.wickets
                      : "Yet to bat"}
                  </span>
                </div>
              </div>
              <div className="rates">
                CRR <b>{s.runRate?.toFixed(2)}</b> <span>|</span>{" "}
                {s.first
                  ? s.ended
                    ? s.runs > s.first.runs
                      ? "Australia win"
                      : s.runs === s.first.runs
                        ? "Match tied"
                        : "India win"
                    : "Need " +
                      (s.first.runs + 1 - s.runs) +
                      " off " +
                      (120 - s.legal)
                  : s.ended
                    ? "Innings complete"
                    : "India batting"}
                {s.free ? " · Free hit" : ""}
              </div>
              <div className="strip">
                <b>This over</b>
                {over.map((a) => (
                  <Mark b={a} key={a.seq} />
                ))}
                {Array.from(
                  { length: 6 - over.filter((a) => a.legal).length },
                  (_, i) => (
                    <span key={i} className="empty" />
                  ),
                )}
                <b className="right">
                  {overRuns} {overRuns === 1 ? "run" : "runs"}
                </b>
              </div>
            </article>
            <Crease ball={b} balls={balls} />
            {missed.length > 0 && (
              <article role="status" className="recap">
                <button
                  className="right"
                  onClick={() => report([])}
                  aria-label="Dismiss"
                >
                  <X />
                </button>
                <h3>Welcome back</h3>
                <p>
                  You missed {missed.length} deliveries ·{" "}
                  {missed.reduce((n, x) => n + x.runs, 0)} runs ·{" "}
                  {missed.filter((x) => x.result === "W").length} wickets
                </p>
                <div className="strip recap-strip">
                  {missed.map((x) => (
                    <Mark b={x} key={x.seq} />
                  ))}
                </div>
                <details>
                  <summary>Review deliveries</summary>
                  {missed.map((x) => (
                    <p key={x.seq}>{x.commentary}</p>
                  ))}
                </details>
              </article>
            )}
            <article className="panel">
              <div className="tabs">
                {tabs.map((t, i) => (
                  <button
                    key={t}
                    aria-pressed={tab === i}
                    onClick={() => open(i)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {tab === 0 && (
                <>
                  <div className="filters">
                    {["All", "Boundaries", "Wickets"].map((t) => (
                      <button
                        aria-pressed={filter === t}
                        key={t}
                        onClick={() => filterBy(t)}
                      >
                        {t}
                      </button>
                    ))}
                    <small className="right">
                      {feed.some((a) => a.assisted)
                        ? "AI assisted"
                        : "Live commentary"}
                    </small>
                  </div>
                  {!feed.length && <p>No {filter.toLowerCase()} yet.</p>}
                  {feed.map((a) => (
                    <div
                      key={a.seq}
                      className={
                        "delivery " + (a.result === "W" ? "wicket" : "")
                      }
                    >
                      <small>
                        {a.over - 1}.{a.delivery}
                      </small>
                      <Mark b={a} />
                      <div>
                        <b>
                          {a.bowler} to {a.batter}{" "}
                          {a.assisted && (
                            <Sparkles
                              aria-label="GPT-6 Luna commentary"
                              className="ai-star"
                            />
                          )}
                        </b>
                        <p>
                          {a.commentary.replace(
                            a.bowler + " to " + a.batter + " — ",
                            "",
                          )}
                        </p>
                      </div>
                      <small className="right">
                        {a.state.runs}/{a.state.wickets}
                      </small>
                    </div>
                  ))}
                </>
              )}
              {tab === 1 && (
                <>
                  {[s, s.first].map(
                    (inn, i) =>
                      inn && (
                        <table key={i}>
                          <caption>
                            {i || india ? "India" : "Australia"} · {inn.runs}/
                            {inn.wickets}
                          </caption>
                          <thead>
                            <tr>
                              {["Batter", "R", "B", "4s", "6s", "SR"].map(
                                (t) => (
                                  <th key={t}>{t}</th>
                                ),
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {inn.players.map((p, j) => (
                              <tr key={p.name}>
                                <td>
                                  {p.name}
                                  {!i && s.striker === j
                                    ? " *"
                                    : p.out
                                      ? " · out"
                                      : ""}
                                </td>
                                <td>{p.runs}</td>
                                <td>{p.balls}</td>
                                <td>{p.fours}</td>
                                <td>{p.sixes}</td>
                                <td>
                                  {p.balls
                                    ? ((100 * p.runs) / p.balls).toFixed(1)
                                    : "–"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ),
                  )}
                  {highlights && (
                    <div className="recap">
                      <h3>Last innings</h3>
                      {highlights.map((h) => (
                        <p key={h}>{h}</p>
                      ))}
                    </div>
                  )}
                </>
              )}
              {tab === 2 && (
                <>
                  <h3>
                    <Trophy /> All-time leaders
                  </h3>
                  {leaderboard.map((l, i) => (
                    <p className="line" key={l.uid}>
                      {i + 1}. {l.name}
                      <b className="right">{l.points} pts</b>
                    </p>
                  ))}
                  {!leaderboard.length && (
                    <p>Ranks appear after the first predicted over ends.</p>
                  )}
                </>
              )}
              <div hidden={tab !== 3}>
                <Ask ai={ai} voice={(set) => voice(set, notify)} />
              </div>
            </article>
          </section>
          <aside className={area ? "" : "away"}>
            <div className="pinned-score">
              <b>
                {india ? "IND" : "AUS"} {s.runs}/{s.wickets} ({s.overs})
              </b>
              <span>
                {status} · Over {b.over}
              </span>
            </div>
            <article className={"predict " + (area === 2 ? "away" : "")}>
              <h3>
                <Target />
                Predict the over{" "}
                <small className="right">
                  <Zap /> +10 pts
                </small>
              </h3>
              <>
                <p>
                  How many runs in <b>over {upcoming}</b>
                  {rollover
                    ? india
                      ? " of the chase"
                      : " of the next game"
                    : ""}
                  ?
                </p>
                <div className="options">
                  {buckets.map((bucket) => (
                    <button
                      key={bucket}
                      disabled={!!selected || status !== "Live"}
                      aria-pressed={selected === bucket}
                      onClick={() =>
                        guard() &&
                        run(async () => {
                          await request(path + "predictions", {
                            game,
                            innings,
                            over: upcoming,
                            bucket,
                          });
                          localStorage.pick = prefix + bucket;
                          save(prefix + bucket);
                          notify("Prediction locked in");
                        })
                      }
                    >
                      {bucket}
                    </button>
                  ))}
                </div>
                <small>
                  {selected
                    ? "Saved · " + selected + " runs"
                    : "Locks at the first ball of over " +
                      upcoming +
                      " · +3 for adjacent"}
                </small>
              </>
            </article>
            <article className={"chat " + (area === 1 ? "away" : "")}>
              <h3>
                <MessageCircle />
                Fan chat{" "}
                <small className="right">
                  {ai ? "AI filter" : "Local filter"}
                </small>
              </h3>
              <div className="messages" aria-live="polite">
                {messages.length ? (
                  [...messages].reverse().map((m) => (
                    <div key={m.id}>
                      <span className="avatar" aria-hidden>
                        {m.name.charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <strong>{m.name}</strong>
                        <br />
                        {m.text}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="chat-empty">
                    <MessageCircle />
                    <b>Start the conversation</b>
                    <small>Tap a reaction to add it to your message.</small>
                    <div className="reactions">
                      {["👏", "🔥", "🏏", "😮"].map((emoji, i) => (
                        <button
                          key={emoji}
                          type="button"
                          aria-label={
                            ["Applause", "Fire", "Cricket", "Surprise"][i]
                          }
                          onClick={() => {
                            const input =
                              document.querySelector<HTMLInputElement>(
                                ".chat input",
                              );
                            if (input) {
                              input.value += emoji;
                              input.focus();
                            }
                          }}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = e.currentTarget;
                  if (guard())
                    void run(async () => {
                      await request(path + "chat", {
                        text: new FormData(f).get("text"),
                      });
                      f.reset();
                    });
                }}
              >
                <input
                  name="text"
                  required
                  maxLength={300}
                  placeholder="Say something…"
                  aria-label="Chat message"
                />
                <button className="primary" aria-label="Send message">
                  <Send />
                </button>
              </form>
            </article>
          </aside>
        </div>
      </main>
      <footer>
        {[...icons.slice(0, 1), Target, MessageCircle, Sparkles, Trophy].map(
          (Icon, i) => (
            <button
              key={i}
              aria-pressed={
                area ? area === i : i === (tab === 3 ? 3 : tab === 2 ? 4 : 0)
              }
              onClick={() =>
                i === 1 || i === 2
                  ? (show(i), window.scrollTo(0, 0))
                  : open(i === 4 ? 2 : i)
              }
            >
              <Icon />
              {["Match", "Predict", "Chat", "Ask", "Ranks"][i]}
            </button>
          ),
        )}
      </footer>
      <dialog ref={modal}>
        <button
          className="right"
          aria-label="Close"
          onClick={() => modal.current?.close()}
        >
          <X />
        </button>
        {session ? (
          <>
            <h2>{session.user.name}</h2>
            <button
              onClick={() => {
                localStorage.removeItem("session");
                login(null);
                modal.current?.close();
              }}
            >
              Sign out
            </button>
          </>
        ) : (
          <>
            <h2>{signup ? "Create account" : "Sign in"}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                void run(async () => {
                  const result = await request(
                    "/api/auth/" + (signup ? "signup" : "login"),
                    Object.fromEntries(new FormData(f)),
                  );
                  login(result);
                  localStorage.session = JSON.stringify(result);
                  f.reset();
                  modal.current?.close();
                });
              }}
            >
              {signup && (
                <input
                  required
                  name="name"
                  placeholder="Name"
                  aria-label="Name"
                />
              )}
              <input
                type="email"
                required
                name="email"
                placeholder="Email"
                aria-label="Email"
              />
              <input
                required
                minLength={8}
                type="password"
                name="password"
                placeholder="Password · 8+ characters"
                aria-label="Password"
              />
              <button className="primary">Continue</button>
            </form>
            <button onClick={() => register(!signup)}>
              {signup
                ? "Already registered? Sign in"
                : "New here? Create account"}
            </button>
          </>
        )}
        {note && <p role="status">{note}</p>}
      </dialog>
      {notice}
    </>
  );
}
