// app.js - 音声入力SOAPノート

document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const btnStart = document.getElementById('btn-start');
  const btnStop = document.getElementById('btn-stop');
  const btnConvert = document.getElementById('btn-convert');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const speechLive = document.getElementById('speech-live');
  const textInput = document.getElementById('text-input');

  const listS = document.getElementById('list-s');
  const listO = document.getElementById('list-o');
  const listA = document.getElementById('list-a');
  const listP = document.getElementById('list-p');
  const listU = document.getElementById('list-u');

  // Speech Recognition Setup
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isListening = false;
  let finalTranscript = '';

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'ja-JP';

    recognition.onstart = () => {
      isListening = true;
      updateStatus(true, '録音中...');
    };

    recognition.onresult = (event) => {
      let interimTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      // Update UI with transcript
      if (finalTranscript || interimTranscript) {
        speechLive.innerHTML = `
          <span>${finalTranscript}</span>
          <span class="interim">${interimTranscript}</span>
        `;
      }
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error', event.error);
      if (event.error === 'not-allowed') {
        alert('マイクの使用が許可されていません。ブラウザの設定を確認してください。');
        stopSpeechRecognition();
      }
    };

    recognition.onend = () => {
      // If the user didn't click stop, but the engine stopped (e.g. silence timeout), restart it.
      if (isListening) {
        try {
          recognition.start();
        } catch (e) {
          console.warn('Failed to restart recognition automatically:', e);
        }
      } else {
        updateStatus(false, '待機中');
        // Stop clicked: populate editor with the accumulated text
        if (finalTranscript) {
          textInput.value = (textInput.value ? textInput.value + '\n' : '') + finalTranscript;
          // Clear live speech view for next session
          speechLive.innerHTML = '<span style="color: var(--text-muted);">録音が完了しました。必要に応じてテキストを編集し、「SOAP変換」を押してください。</span>';
        }
      }
    };
  } else {
    // Unsupported browser handling
    btnStart.disabled = true;
    speechLive.innerHTML = '<span style="color: var(--color-danger); font-weight: bold;">お使いのブラウザは音声認識（Web Speech API）に対応していません。Google Chromeなどの対応ブラウザをご利用ください。</span>';
  }

  // Keywords definition
  const keywords = {
    s: ['痛い', '痛む', '痛み', 'つらい', '辛い', 'しびれ', '痺れ', 'だるい', 'だるさ', '動かしにくい', '不安', '眠れない', '眠れな', '訴え'],
    o: ['ROM', 'MMT', '度', 'cm', 'kg', 'mmHg', '回', '秒', '歩行', '握力', 'バイタル', '腫脹', '熱感', '発赤'],
    a: ['考えられ', '考える', '原因', '問題', '改善', '低下', '制限', 'リスク', '評価'],
    p: ['プログラム', '目標', '実施', '継続', '指導', '週', '回', 'セット', '退院', '自主トレ', '自主トレーニング']
  };

  // Event Listeners
  btnStart.addEventListener('click', startSpeechRecognition);
  btnStop.addEventListener('click', stopSpeechRecognition);
  btnConvert.addEventListener('click', executeSOAPConversion);

  // Functions
  function startSpeechRecognition() {
    if (!recognition) return;
    finalTranscript = '';
    speechLive.innerHTML = '<span style="color: var(--text-muted);">音声を聴き取っています...</span>';
    btnStart.disabled = true;
    btnStop.disabled = false;
    
    try {
      recognition.start();
    } catch (e) {
      console.error('Recognition start error:', e);
    }
  }

  function stopSpeechRecognition() {
    if (!recognition) return;
    isListening = false;
    btnStart.disabled = false;
    btnStop.disabled = true;
    recognition.stop();
  }

  function updateStatus(active, text) {
    if (active) {
      statusDot.classList.add('active');
    } else {
      statusDot.classList.remove('active');
    }
    statusText.textContent = text;
  }

  // SOAP Categorization Logic
  function executeSOAPConversion() {
    const rawText = textInput.value.trim();
    if (!rawText) {
      alert('変換するテキストがありません。音声を録音するか、直接テキストを入力してください。');
      return;
    }

    // 1. 文末表現(ます/です/ました/でした/ください)の後に句点「。」を補う
    let processedText = rawText.replace(/(ます|です|ました|でした|ください)(?!。|！|？|、|,|\.|\s)/g, '$1。');

    // 2. 句点、疑問符、改行、およびスペース（全角・半角）で一旦分割
    const rawTokens = processedText.split(/[。！？\n\s　]+/);

    // 3. 日本語の自然な区切りのためにトークンをマージする
    // - 助詞で始まるトークンや、直前のトークンが非常に短い(3文字以下または英数字のみ)場合は前のトークンと結合する
    const particles = ['は', 'が', 'を', 'に', 'の', 'と', 'も', 'で', 'や', 'へ'];
    const sentences = [];

    rawTokens.forEach(token => {
      const trimmed = token.trim();
      if (!trimmed) return;

      if (sentences.length === 0) {
        sentences.push(trimmed);
        return;
      }

      const prev = sentences[sentences.length - 1];
      const firstChar = trimmed.charAt(0);
      const isParticle = particles.includes(firstChar);
      const isPrevShort = prev.length <= 3 || /^[a-zA-Z0-9\-\s\°\%\:\.\,\/]+$/.test(prev);

      if (isParticle || isPrevShort) {
        // 前のトークンと結合（スペースを入れてつなぐ）
        sentences[sentences.length - 1] = prev + ' ' + trimmed;
      } else {
        sentences.push(trimmed);
      }
    });

    // Initialize lists
    const categorized = { s: [], o: [], a: [], p: [], u: [] };

    sentences.forEach(sentence => {
      // Count matches for each category
      const scores = { s: 0, o: 0, a: 0, p: 0 };
      
      Object.keys(keywords).forEach(cat => {
        keywords[cat].forEach(kw => {
          // Perform case-insensitive matching (important for English keywords like ROM, MMT)
          const regex = new RegExp(escapeRegExp(kw), 'gi');
          const matches = sentence.match(regex);
          if (matches) {
            scores[cat] += matches.length;
          }
        });
      });

      // Find category with highest score
      let maxCat = null;
      let maxScore = 0;

      // Check S, O, A, P in order
      Object.keys(scores).forEach(cat => {
        if (scores[cat] > maxScore) {
          maxScore = scores[cat];
          maxCat = cat;
        } else if (scores[cat] === maxScore && maxScore > 0) {
          // Keep the first one matching order: s > o > a > p
        }
      });

      if (maxScore > 0 && maxCat) {
        categorized[maxCat].push(sentence);
      } else {
        categorized.u.push(sentence);
      }
    });

    // Render results
    renderSoapList(listS, categorized.s);
    renderSoapList(listO, categorized.o);
    renderSoapList(listA, categorized.a);
    renderSoapList(listP, categorized.p);
    renderSoapList(listU, categorized.u);
  }

  function renderSoapList(element, list) {
    if (list.length === 0) {
      element.innerHTML = '<div class="soap-empty-msg">データがありません</div>';
      return;
    }

    element.innerHTML = '';
    list.forEach(text => {
      const item = document.createElement('div');
      item.className = 'soap-item';
      
      const textSpan = document.createElement('span');
      textSpan.className = 'soap-item-text';
      textSpan.textContent = text;
      
      item.appendChild(textSpan);
      element.appendChild(item);
    });
  }

  // Helper to escape special characters for regex
  function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
});
