import { useEffect, useRef, useState } from 'react';

async function signalRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
  });
  const body = await response.text();
  let result;
  try {
    result = body ? JSON.parse(body) : null;
  } catch {
    result = null;
  }
  if (!response.ok) {
    throw new Error(result?.error || 'The voice call connection failed.');
  }
  return result || {};
}

function LiveKitCallPanel({ call, onEnd }) {
  const [connectionState, setConnectionState] = useState('Connecting…');
  const [connectionError, setConnectionError] = useState('');
  const [microphoneMuted, setMicrophoneMuted] = useState(false);
  const remoteAudioRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => {
    let active = true;
    let pollTimer;
    let peer;
    const peerCandidates = new Set();

    const postSignal = async (kind, payload) => {
      await signalRequest(`/api/calls/${encodeURIComponent(call.id)}/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, payload }),
      });
    };

    const connect = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;

        peer = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
          ],
        });
        peerRef.current = peer;
        stream.getAudioTracks().forEach((track) => peer.addTrack(track, stream));

        peer.ontrack = (event) => {
          if (remoteAudioRef.current) {
            remoteAudioRef.current.srcObject = event.streams[0] || new MediaStream(event.track ? [event.track] : []);
          }
          if (active) setConnectionState('Connected');
        };
        peer.oniceconnectionstatechange = () => {
          if (!active) return;
          if (peer.iceConnectionState === 'connected' || peer.iceConnectionState === 'completed') {
            setConnectionState('Connected');
            setConnectionError('');
          } else if (peer.iceConnectionState === 'disconnected') {
            setConnectionState('Reconnecting…');
          } else if (peer.iceConnectionState === 'failed') {
            setConnectionState('Connection failed');
            setConnectionError('The voice connection could not reach the other member.');
          }
        };
        peer.onicecandidate = (event) => {
          if (event.candidate) postSignal('candidate', event.candidate.toJSON()).catch(() => {});
        };

        if (call.initiatedByMe) {
          const offer = await peer.createOffer({ offerToReceiveAudio: true });
          await peer.setLocalDescription(offer);
          await postSignal('offer', offer);
        }

        const pollSignal = async () => {
          if (!active) return;
          try {
            const signal = await signalRequest(`/api/calls/${encodeURIComponent(call.id)}/signal`);
            if (signal.offer && !peer.currentRemoteDescription && !call.initiatedByMe) {
              await peer.setRemoteDescription(signal.offer);
              const answer = await peer.createAnswer();
              await peer.setLocalDescription(answer);
              await postSignal('answer', answer);
            } else if (signal.answer && !peer.currentRemoteDescription && call.initiatedByMe) {
              await peer.setRemoteDescription(signal.answer);
            }
            const candidates = call.initiatedByMe
              ? signal.candidates?.callee || []
              : signal.candidates?.caller || [];
            for (const candidate of candidates) {
              const key = JSON.stringify(candidate);
              if (!peerCandidates.has(key)) {
                peerCandidates.add(key);
                await peer.addIceCandidate(candidate);
              }
            }
          } catch (error) {
            if (active) setConnectionError(error.message || 'Could not establish the voice connection.');
          } finally {
            if (active) pollTimer = window.setTimeout(pollSignal, 500);
          }
        };
        pollTimer = window.setTimeout(pollSignal, 500);
        if (active) setConnectionState('Waiting for connection…');
      } catch (error) {
        if (active) {
          setConnectionState('Connection failed');
          setConnectionError(error.message || 'Microphone access could not be started.');
        }
      }
    };

    connect();
    return () => {
      active = false;
      window.clearTimeout(pollTimer);
      peer?.close();
      peerRef.current = null;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    };
  }, [call.id, call.initiatedByMe]);

  const toggleMicrophone = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const muted = !microphoneMuted;
    stream.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    setMicrophoneMuted(muted);
  };

  return (
    <div className="ss2-call-backdrop">
      <section className="ss2-call-panel" role="dialog" aria-modal="true" aria-labelledby="ss2-call-title">
        <header className="ss2-call-panel-header">
          <div>
            <p className="ss2-kicker">VOICE CALL</p>
            <h2 id="ss2-call-title">{call.peerName}</h2>
            <span>{connectionState}</span>
          </div>
          <button type="button" className="ss2-secondary-button" onClick={() => onEnd(call.id)}>End call</button>
        </header>
        <div className="ss2-call-voice-stage">
          <span aria-hidden="true">{call.peerName?.trim().charAt(0).toUpperCase() || 'S'}</span>
          <strong>{call.peerName}</strong>
          <small>{connectionState}</small>
        </div>
        <audio className="ss2-call-audio" ref={remoteAudioRef} autoPlay />
        {connectionError && <div className="ss2-call-error" role="alert"><span>{connectionError}</span></div>}
        <footer className="ss2-call-controls">
          <button type="button" onClick={toggleMicrophone} disabled={!localStreamRef.current}>
            {microphoneMuted ? 'Unmute microphone' : 'Mute microphone'}
          </button>
          <button type="button" className="is-danger" onClick={() => onEnd(call.id)}>Hang up</button>
        </footer>
      </section>
    </div>
  );
}

export default LiveKitCallPanel;
