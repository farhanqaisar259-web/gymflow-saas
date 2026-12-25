import { useEffect, useRef, useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import Icon from "../../components/ui/Icon.jsx";
import Modal from "../../components/ui/Modal.jsx";
import {
  createAiVoiceSession,
  endAiVoiceSession,
  persistAiVoiceTurn,
} from "./ai.api.js";
import { createVoiceCall, VOICE_STATE_LABELS } from "./ai.voice.js";
import { createGeminiVoiceCall } from "./ai.gemini.voice.js";

function secondsRemaining(expiresAt) {
  return expiresAt ? Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000)) : 0;
}

function durationLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function VoiceCallModal({ organizationId, conversationId, provider = "openai", onClose, onTurn }) {
  const audioRef = useRef(null);
  const callRef = useRef(null);
  const [status, setStatus] = useState({ state: "idle", muted: false, expiresAt: null });
  const [message, setMessage] = useState("");
  const [remaining, setRemaining] = useState(0);
  const active = !["idle", "ended", "error"].includes(status.state);

  useEffect(() => {
    if (!status.expiresAt) return undefined;
    const update = () => setRemaining(secondsRemaining(status.expiresAt));
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [status.expiresAt]);

  useEffect(() => () => { void callRef.current?.end(); }, []);

  const start = async () => {
    setMessage("");
    const makeCall = provider === "gemini" ? createGeminiVoiceCall : createVoiceCall;
    const call = makeCall({
      organizationId,
      conversationId,
      audioElement: audioRef.current,
      api: {
        createSession: (sdp) => createAiVoiceSession(organizationId, conversationId, sdp, provider),
        endSession: (sessionId) => endAiVoiceSession(organizationId, sessionId),
        persistTurn: (input) => persistAiVoiceTurn(organizationId, conversationId, input),
      },
      onState: (next) => {
        setStatus(next);
        if (next.message) setMessage(next.message);
        if (next.reason === "limit") setMessage("The configured voice-call time limit was reached.");
      },
      onTurn,
      onWarning: setMessage,
    });
    callRef.current = call;
    await call.start();
  };

  const end = async () => {
    await callRef.current?.end();
  };

  const close = async () => {
    await callRef.current?.end();
    onClose();
  };

  return (
    <Modal
      description="A private, real-time audio conversation with GymFlow AI."
      onClose={() => { void close(); }}
      size="default"
      title="Voice call"
    >
      <div className="modal__body ai-voice">
        <audio aria-label="GymFlow AI voice output" autoPlay ref={audioRef} />
        <div className={`ai-voice__orb ai-voice__orb--${status.state}`} aria-hidden="true">
          <span><Icon name={status.muted ? "micOff" : "mic"} size={34} /></span>
          <i /><i />
        </div>
        <div aria-live="polite" className="ai-voice__status">
          <span className="eyebrow">{provider === "gemini" ? "Gemini Live" : "OpenAI Live"}</span>
          <strong>{VOICE_STATE_LABELS[status.state]}</strong>
          {status.expiresAt && <small>{durationLabel(remaining)} remaining</small>}
        </div>
        {remaining > 0 && remaining <= 30 && (
          <Alert>The call will end in {remaining} seconds.</Alert>
        )}
        {message && <Alert>{message}</Alert>}
        {status.state === "idle" && (
          <p className="ai-voice__privacy">
            Your browser will ask for microphone permission. GymFlow stores completed
            transcripts in this conversation, never microphone audio. Audio is sent to
            {provider === "gemini" ? " Google Gemini" : " OpenAI"} for processing. Provider quotas apply.
          </p>
        )}
        <div className="ai-voice__actions">
          {(["idle", "error", "ended"].includes(status.state)) ? (
            <Button onClick={() => { void start(); }}>
              <Icon name="phone" size={18} /> {status.state === "idle" ? "Start call" : "Try again"}
            </Button>
          ) : (
            <>
              <Button
                disabled={!active || status.state === "ending"}
                onClick={() => callRef.current?.toggleMute()}
                variant="secondary"
              >
                <Icon name={status.muted ? "micOff" : "mic"} size={18} />
                {status.muted ? "Unmute" : "Mute"}
              </Button>
              <Button disabled={status.state === "ending"} onClick={() => { void end(); }} variant="danger">
                <Icon name="phoneOff" size={18} /> End call
              </Button>
            </>
          )}
          {status.state === "ended" && <Button onClick={onClose} variant="secondary">Close</Button>}
        </div>
      </div>
    </Modal>
  );
}

export default VoiceCallModal;
