export function isSpeechSynthesisSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function speakReminder(text, lang = 'en') {
  if (!isSpeechSynthesisSupported()) {
    return { supported: false, message: 'Browser speech synthesis is unavailable on this device.' };
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const targetLang = lang === 'te' ? 'te-IN' : 'en-IN';
  utterance.lang = targetLang;
  utterance.rate = 0.95;

  const voices = window.speechSynthesis.getVoices();
  const matched = voices.find((v) => v.lang.toLowerCase().startsWith(lang === 'te' ? 'te' : 'en'));
  if (matched) {
    utterance.voice = matched;
  }
  window.speechSynthesis.speak(utterance);
  return { supported: true, voiceFound: Boolean(matched), lang: targetLang };
}

export function listenForDoseConfirmation(lang = 'en', onResult, onError) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    onError?.('Speech recognition is not supported in this browser. Please use the manual Confirm Taken button.');
    return null;
  }
  const rec = new SpeechRec();
  rec.lang = lang === 'te' ? 'te-IN' : 'en-IN';
  rec.interimResults = false;
  rec.maxAlternatives = 3;

  rec.onresult = (event) => {
    const transcript = Array.from(event.results[0])
      .map((r) => r.transcript.toLowerCase())
      .join(' ');
    const confirmWords = ['taken', 'yes', 'confirm', 'done', 'ok', 'తీసుకున్నాను', 'అవును', 'సరే'];
    const skipWords = ['skip', 'no', 'later', 'దాటవేయి', 'వద్దు'];
    if (confirmWords.some((w) => transcript.includes(w))) {
      onResult?.({ action: 'take', transcript });
    } else if (skipWords.some((w) => transcript.includes(w))) {
      onResult?.({ action: 'skip', transcript });
    } else {
      onResult?.({ action: 'unknown', transcript });
    }
  };

  rec.onerror = (e) => {
    onError?.(e.error === 'not-allowed' ? 'Microphone permission was denied. Please use manual confirmation or enable mic access.' : `Voice error: ${e.error}`);
  };

  rec.start();
  return rec;
}
