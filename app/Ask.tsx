import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Mic, Sparkles, CheckCircle2 } from "lucide-react";
import { path, request } from "./useMatch";
type Result = {
  answer: string;
  seq: number;
  source: string;
  evidence: {
    game: number;
    innings: number;
    runs: number;
    wickets: number;
    overs: string;
  };
};
type Props = { ai: boolean; voice: (set: (s: string) => void) => void };
export default function Ask({ ai, voice }: Props) {
  const [text, type] = useState(""),
    [busy, wait] = useState(false),
    [answer, set] = useState<Result>(),
    [asked, remember] = useState(""),
    [error, fail] = useState("");
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (answer) card.current?.scrollIntoView({ block: "nearest" });
  }, [answer]);
  async function submit() {
    if (!text.trim() || busy) return;
    remember(text);
    type("");
    wait(true);
    fail("");
    set(undefined);
    try {
      set(await request(path + "ask", { question: text.trim() }));
    } catch (e) {
      type(text);
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const proof = answer?.evidence;
  return (
    <div className="assistant">
      <h3>
        <Sparkles /> Ask the match
      </h3>
      <p>Ask about this innings. Every answer uses a saved scorecard.</p>
      <div className="prompts">
        {[
          "Who is the top scorer?",
          "What is the run rate?",
          "Target?",
          "Boundaries",
          "Extras",
        ].map((q) => (
          <button
            key={q}
            className="suggest"
            disabled={busy}
            onClick={() => type(q)}
          >
            {q}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          required
          maxLength={300}
          aria-label="Question"
          placeholder="Ask about the match…"
          value={text}
          onChange={(e) => type(e.target.value)}
        />
        <button
          type="button"
          aria-label="Voice question"
          onClick={() => voice(type)}
        >
          <Mic />
        </button>
        <button
          className="primary"
          disabled={busy || !text.trim()}
          aria-label="Send question"
        >
          <ArrowRight />
        </button>
      </form>
      <div role="status">
        {asked && <p className="asked">{asked}</p>}
        {busy && "Checking the scorecard…"}
        {error}
        {answer && proof && (
          <div className="result" ref={card}>
            <small>
              <CheckCircle2 />{" "}
              {answer.source === "openai"
                ? "GPT-6 Luna · OpenAI"
                : "Local answer"}
            </small>
            <p>{answer.answer}</p>
            <div>
              Delivery #{answer.seq} · {proof.innings === 1 ? "IND" : "AUS"}{" "}
              {proof.runs}/{proof.wickets} ({proof.overs}) · Game {proof.game}
            </div>
          </div>
        )}
      </div>
      <small>
        {ai
          ? "GPT-6 Luna via OpenAI · Questions go to the provider."
          : "Local mode · Try a suggested question."}
      </small>
    </div>
  );
}
