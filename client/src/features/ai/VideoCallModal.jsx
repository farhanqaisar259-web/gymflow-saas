import { useEffect, useRef, useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import Icon from "../../components/ui/Icon.jsx";
import Modal from "../../components/ui/Modal.jsx";
import {
  createAiVideoSession,
  endAiVoiceSession,
  persistAiVoiceTurn,
} from "./ai.api.js";
import { createVideoCall, VIDEO_STATE_LABELS } from "./ai.video.js";

function secondsRemaining(expiresAt) {
  return expiresAt ? Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000)) : 0;
}

function durationLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function VideoCallModal({ organizationId, conversationId, onClose, onTurn }) {
  const audioRef = useRef(null);
  const videoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const callRef = useRef(null);
  const [status, setStatus] = useState({ state: "idle", muted: false, cameraEnabled: true, expiresAt: null });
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
    const call = createVideoCall({
      organizationId,
      conversationId,
      audioElement: audioRef.current,
      videoElement: videoRef.current,
      remoteVideoElement: remoteVideoRef.current,
      api: {
        createSession: (sdp) => createAiVideoSession(organizationId, conversationId, sdp),
        endSession: (sessionId) => endAiVoiceSession(organizationId, sessionId),
        persistTurn: (input) => persistAiVoiceTurn(organizationId, conversationId, input),
      },
      onState: (next) => {
        setStatus(next);
        if (next.message) setMessage(next.message);
        if (next.reason === "limit") setMessage("The configured video-call time limit was reached.");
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
      description="A private AI video conversation with GymFlow AI."
      onClose={() => { void close(); }}
      size="default"
      title="Video call"
    >
      <div className="modal__body ai-voice">
        <div className="ai-voice__video-shell">
          <video autoPlay playsInline ref={remoteVideoRef} />
        </div>
        <div className="ai-voice__video-shell ai-voice__video-shell--local">
          <video autoPlay muted playsInline ref={videoRef} />
        </div>
        <audio aria-label="GymFlow AI voice output" autoPlay ref={audioRef} />
        <div className={`ai-voice__orb ai-voice__orb--${status.state}`} aria-hidden="true">
          <span><Icon name={status.muted ? "micOff" : "mic"} size={34} /></span>
          <i /><i />
        </div>
        <div aria-live="polite" className="ai-voice__status">
          <span className="eyebrow">Live video</span>
          <strong>{VIDEO_STATE_LABELS[status.state] || VIDEO_STATE_LABELS.idle}</strong>
          {status.expiresAt && <small>{durationLabel(remaining)} remaining</small>}
        </div>
        {remaining > 0 && remaining <= 30 && (
          <Alert>The call will end in {remaining} seconds.</Alert>
        )}
        {message && <Alert>{message}</Alert>}
        {status.state === "idle" && (
          <p className="ai-voice__privacy">
            Your browser will ask for camera and microphone permission before the call starts.
            GymFlow stores completed transcripts in this conversation, never audio or video media.
          </p>
        )}
        <div className="ai-voice__actions">
          {(["idle", "error", "ended"].includes(status.state)) ? (
            <Button onClick={() => { void start(); }}>
              <Icon name="video" size={18} /> {status.state === "idle" ? "Start Video Call" : "Try again"}
            </Button>
          ) : (
            <>
              <Button
                disabled={!active || status.state === "ending"}
                onClick={() => callRef.current?.toggleCamera()}
                variant="secondary"
              >
                <Icon name={status.cameraEnabled ? "video" : "videoOff"} size={18} />
                {status.cameraEnabled ? "Camera on" : "Camera off"}
              </Button>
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

export default VideoCallModal;
