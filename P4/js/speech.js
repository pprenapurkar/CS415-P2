// Speech to text using Chrome's built-in recognition. Chrome sends the audio to Google to transcribe it.
const Recognition = () => window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = () => Boolean(Recognition());

const MESSAGES = {
  'not-allowed': 'The microphone is blocked. Click the icon at the left of the address bar, allow the microphone, then try again.',
  'service-not-allowed': 'Chrome has speech recognition turned off. You can type instead.',
  'audio-capture': 'No microphone was found. Plug one in, or type instead.',
  network: 'Chrome’s speech service could not be reached. Check your internet connection, or type instead.',
  'language-not-supported': 'English speech recognition is not available here.',
};

/**
 * listen({ onText(finalText, interimText), onError(message), onQuiet(), onEnd() }) -> { stop() }
 * Keeps listening through pauses until stop() is called.
 */
export function listen({ onText, onError, onQuiet, onEnd }) {
  if (!speechSupported()) {
    onError('This browser has no speech recognition. Open the app in Chrome, or type instead.');
    return { stop() {} };
  }
  let finalText = '';
  let interim = '';
  let wanted = true;
  let failed = false;
  let rec;
  const join = (a, b) => [a.trim(), b.trim()].filter(Boolean).join(' ');

  const start = () => {
    rec = new (Recognition())();
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) finalText = join(finalText, r[0].transcript);
        else interim = join(interim, r[0].transcript);
      }
      onText(finalText, interim);
    };
    rec.onerror = (e) => {
      if (e.error === 'no-speech') { onQuiet?.(); return; }
      if (e.error === 'aborted') return;
      failed = true;
      wanted = false;
      onError(MESSAGES[e.error] || 'Speech recognition stopped unexpectedly. Your words so far are kept.');
    };
    rec.onend = () => {
      // Chrome ends after a long pause; carry on until the person presses Stop.
      if (wanted) { try { start(); return; } catch { wanted = false; } }
      onEnd?.(join(finalText, interim), failed);
    };
    rec.start();
  };

  try { start(); } catch { wanted = false; onError('Speech recognition could not start. Try again.'); }
  return {
    stop() {
      wanted = false;
      try { rec.stop(); } catch { onEnd?.(join(finalText, interim), failed); }
    },
  };
}
