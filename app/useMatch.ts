"use client";
import { useEffect, useState } from "react";
import type { Ball } from "../server/cricket";
export const path = "/api/matches/demo/";
type Message = { name: string; text: string; id: number };
type Leader = { name: string; points: number; uid: number };
export type Session = { user: { name: string; id: number }; token: string };
type Snapshot = {
  balls: Ball[];
  messages: Message[];
  leaderboard: Leader[];
  key?: string;
  ai: boolean;
};
export async function request(endpoint: string, body?: unknown) {
  const token = JSON.parse(localStorage.session || "null")?.token;
  const r = await fetch(endpoint, {
    signal: AbortSignal.timeout(12000),
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
export function useMatch() {
  const [data, set] = useState<Snapshot>({
    balls: [],
    messages: [],
    leaderboard: [],
    ai: false,
  });
  const [status, change] = useState("Connecting");
  const [missed, report] = useState<Ball[]>([]);
  useEffect(() => {
    let done = false,
      connecting = false,
      lastSeen = Date.now(),
      socket: WebSocket | undefined,
      timer: number,
      seq = 0,
      latest = 0,
      catchup: Ball[] = [];
    if (localStorage.lastBall) {
      const b = JSON.parse(localStorage.lastBall);
      set((d) => ({ ...d, balls: [b] }));
    }
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((reg) =>
          reg.active?.postMessage(
            performance.getEntriesByType("resource").map((e) => e.name),
          ),
        )
        .catch(console.warn);
    function retry() {
      if (done) return;
      clearTimeout(timer);
      change("Offline");
      timer = window.setTimeout(connect, 1600);
    }
    async function connect() {
      if (done || connecting || (socket && socket.readyState < 2)) return;
      connecting = true;
      try {
        const fresh: Snapshot = await request(path + "snapshot");
        if (done) return;
        latest = fresh.balls.at(-1)!.seq;
        if (seq === 0 || seq > latest) {
          seq = latest;
          set(fresh);
        } else set((d) => ({ ...fresh, balls: d.balls }));
        catchup = [];
        const ws = (socket = new WebSocket(
          (location.protocol === "https:" ? "wss" : "ws") +
            "://" +
            location.host +
            "/ws?matchId=demo&since=" +
            seq,
        ));
        ws.onopen = () => {
          lastSeen = Date.now();
          change(seq < latest ? "Syncing" : "Live");
        };
        ws.onclose = () => {
          if (ws === socket) retry();
        };
        ws.onmessage = (e) => {
          if (ws !== socket || done) return;
          lastSeen = Date.now();
          const m = JSON.parse(e.data);
          if (m.type === "ball") {
            if (m.seq <= seq) return;
            if (m.seq !== seq + 1) {
              ws.close();
              return;
            }
            seq = m.seq;
            if (seq <= latest) {
              catchup.push(m);
              if (seq === latest) {
                report([...catchup]);
                change("Live");
              }
            }
            set((d) => ({ ...d, balls: [...d.balls.slice(-149), m] }));
          } else if (m.type === "commentary")
            set((d) => ({
              ...d,
              balls: d.balls.map((b) =>
                b.seq === m.seq
                  ? {
                      ...b,
                      commentary: m.commentary,
                      summary: m.summary,
                      assisted: m.assisted,
                    }
                  : b,
              ),
            }));
          else if (m.type === "board")
            set((d) => ({ ...d, leaderboard: m.leaderboard }));
          else if (m.type === "chat")
            set((d) => ({ ...d, messages: m.messages }));
        };
      } catch {
        retry();
      } finally {
        connecting = false;
      }
    }
    void connect();
    const offline = () => socket?.close();
    const online = () => {
      clearTimeout(timer);
      if (!socket || socket.readyState === 3) void connect();
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    const watchdog = setInterval(() => {
      if (socket?.readyState === 1 && Date.now() - lastSeen > 10000)
        socket.close();
    }, 3000);
    return () => {
      done = true;
      clearTimeout(timer);
      clearInterval(watchdog);
      socket?.close();
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);
  useEffect(() => {
    if (data.balls.length)
      localStorage.lastBall = JSON.stringify(data.balls.at(-1));
  }, [data.balls]);
  return { ...data, status, missed, report };
}
