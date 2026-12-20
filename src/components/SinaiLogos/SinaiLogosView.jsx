import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Search,
  Sparkles,
  ScrollText,
  Users,
  Landmark,
  Languages,
  Send,
  Bookmark,
  BookmarkCheck,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
  Settings2,
  Check,
  AlertCircle,
  Loader2,
  Copy
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import {
  NT_BOOKS,
  TRANSLATIONS,
  describeMorphPlain,
  pickKeyWords,
  checkBdagHealth,
  lookupBdagWord,
  lookupBdagBatch,
  getCandidateGeminiKeys,
  cleanGreekDisplay,
  lookupGlossEntry,
  callGemini,
  buildExegesisPrompt,
  BDAG_URL
} from './greekHelpers';

const CACHE_PREFIX = 'sinailogos_cache_v2_';

function loadCache(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveCache(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore quota issues
  }
}

export default function SinaiLogosView({
  data,
  updateSection,
  darkMode = true
}) {
  const [bookNum, setBookNum] = useState(43); // Start in João (rich Greek & theology)
  const [chapter, setChapter] = useState(1);
  const [translation, setTranslation] = useState('ARA');

  const [ptVerses, setPtVerses] = useState([]);
  const [loadingPt, setLoadingPt] = useState(false);
  const [ptError, setPtError] = useState('');

  const [greekBookCache, setGreekBookCache] = useState({});
  const [selectedStart, setSelectedStart] = useState(null);
  const [selectedEnd, setSelectedEnd] = useState(null);

  const [bdagStatus, setBdagStatus] = useState({ checked: false, online: false, meta: {} });
  const [bdagGlossMap, setBdagGlossMap] = useState(null);
  const [hoveredWordIdx, setHoveredWordIdx] = useState(null);
  const [selectedWord, setSelectedWord] = useState(null); // { surface, lemma, pos, parse, bdag, glossEntry, aiExplain, loading }

  const [analysis, setAnalysis] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisUsedBdag, setAnalysisUsedBdag] = useState(false);
  const [analysisBdagSource, setAnalysisBdagSource] = useState(''); // 'full' | 'gloss' | ''

  const [question, setQuestion] = useState('');
  const [qaHistory, setQaHistory] = useState([]);
  const [qaLoading, setQaLoading] = useState(false);

  const [noteOpen, setNoteOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedToast, setNoteSavedToast] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customKeyDraft, setCustomKeyDraft] = useState('');

  const [copiedRef, setCopiedRef] = useState(false);
  const rightPaneRef = useRef(null);
  const exegesisReqIdRef = useRef(0);
  const exegesisAbortRef = useRef(null);
  const wordReqIdRef = useRef(0);

  const currentBook = useMemo(
    () => NT_BOOKS.find((b) => b.num === bookNum) || NT_BOOKS[3],
    [bookNum]
  );

  const bibleNotes = data?.bibleStudyNotes || {};

  // Check local BDAG bridge and load compact NT BDAG gloss index once on mount
  useEffect(() => {
    let mounted = true;
    checkBdagHealth().then((res) => {
      if (mounted) setBdagStatus({ checked: true, ...res });
    });
    fetch(`${import.meta.env.BASE_URL}data/nt_bdag_glosses.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (mounted && json) setBdagGlossMap(json);
      })
      .catch(() => {
        // gracefully fallback
      });
    try {
      setCustomKeyDraft(localStorage.getItem('sinailogos_gemini_key') || '');
    } catch {
      // ignore
    }
    return () => {
      mounted = false;
      if (exegesisAbortRef.current) exegesisAbortRef.current.abort();
    };
  }, []);

  // Load Portuguese chapter from Bolls.life
  useEffect(() => {
    let cancelled = false;
    setLoadingPt(true);
    setPtError('');
    setSelectedStart(null);
    setSelectedEnd(null);
    setAnalysis(null);
    setAnalysisError('');
    setSelectedWord(null);
    setQaHistory([]);
    setNoteOpen(false);

    fetch(`https://bolls.life/get-chapter/${translation}/${bookNum}/${chapter}/`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((rows) => {
        if (!cancelled) {
          setPtVerses(Array.isArray(rows) ? rows : []);
          setLoadingPt(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPtError(`Não foi possível carregar ${currentBook.name} ${chapter} (${err.message}).`);
          setLoadingPt(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bookNum, chapter, translation, currentBook.name]);

  // Load SBLGNT Greek JSON for current book (cached in state)
  useEffect(() => {
    if (greekBookCache[bookNum]) return;
    let cancelled = false;
    const url = `${import.meta.env.BASE_URL}data/sblgnt/${bookNum}.json`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json) {
          setGreekBookCache((prev) => ({ ...prev, [bookNum]: json }));
        }
      })
      .catch(() => {
        // gracefully fallback if SBLGNT not yet loaded
      });
    return () => {
      cancelled = true;
    };
  }, [bookNum, greekBookCache]);

  const selectedRange = useMemo(() => {
    if (!selectedStart) return null;
    const s = Math.min(selectedStart, selectedEnd || selectedStart);
    const e = Math.max(selectedStart, selectedEnd || selectedStart);
    return { start: s, end: e };
  }, [selectedStart, selectedEnd]);

  const selectedRef = useMemo(() => {
    if (!selectedRange) return '';
    const { start, end } = selectedRange;
    return start === end
      ? `${currentBook.name} ${chapter}:${start}`
      : `${currentBook.name} ${chapter}:${start}-${end}`;
  }, [selectedRange, currentBook.name, chapter]);

  const selectedPtText = useMemo(() => {
    if (!selectedRange) return '';
    return ptVerses
      .filter((v) => v.verse >= selectedRange.start && v.verse <= selectedRange.end)
      .map((v) => (selectedRange.start === selectedRange.end ? v.text : `${v.verse}. ${v.text}`))
      .join(' ')
      .replace(/<[^>]+>/g, '');
  }, [selectedRange, ptVerses]);

  const selectedGreekWords = useMemo(() => {
    if (!selectedRange) return [];
    const chData = greekBookCache[bookNum]?.[String(chapter)] || {};
    const out = [];
    for (let v = selectedRange.start; v <= selectedRange.end; v++) {
      const words = chData[String(v)] || [];
      out.push(...words);
    }
    return out;
  }, [selectedRange, greekBookCache, bookNum, chapter]);

  const noteKey = selectedRange
    ? `${bookNum}_${chapter}_${selectedRange.start}${selectedRange.end !== selectedRange.start ? `-${selectedRange.end}` : ''}`
    : '';

  useEffect(() => {
    if (noteKey) {
      setNoteDraft(bibleNotes[noteKey]?.text || '');
    }
  }, [noteKey, bibleNotes]);

  const runExegesis = async (forceRefresh = false) => {
    if (!selectedRange || !selectedPtText) return;
    const reqId = ++exegesisReqIdRef.current;
    if (exegesisAbortRef.current) {
      exegesisAbortRef.current.abort();
    }
    const controller = new AbortController();
    exegesisAbortRef.current = controller;

    const targetRef = selectedRef;
    const cacheKey = `${bookNum}_${chapter}_${selectedRange.start}_${selectedRange.end}_${translation}`;

    if (!forceRefresh) {
      const cached = loadCache(cacheKey);
      if (cached && cached.data && (!cached.data.ref || cached.data.ref === targetRef)) {
        if (reqId !== exegesisReqIdRef.current) return;
        setAnalysis({ ...cached.data, ref: targetRef });
        setAnalysisUsedBdag(!!cached.usedBdag);
        setAnalysisBdagSource(cached.bdagSource || (cached.usedBdag ? 'full' : ''));
        setAnalysisError('');
        setAnalysisLoading(false);
        return;
      }
    }

    setAnalysisLoading(true);
    setAnalysisError('');
    setAnalysis(null);
    setAnalysisBdagSource('');

    try {
      let bdagEntries = {};
      let usedFullBdag = false;
      if (bdagStatus.online && selectedGreekWords.length) {
        const keywords = pickKeyWords(selectedGreekWords, 10);
        bdagEntries = await lookupBdagBatch(keywords);
        usedFullBdag = Object.keys(bdagEntries).length > 0;
      }
      if (reqId !== exegesisReqIdRef.current) return;

      // Also collect concise BDAG PDF glosses from bundled index so BDAG always grounds the AI
      const bdagGlosses = [];
      const seenGlossLemmas = new Set();
      if (bdagGlossMap && selectedGreekWords.length) {
        for (const w of selectedGreekWords) {
          const [, lemma, pos] = w;
          if (!lemma || seenGlossLemmas.has(lemma) || !['V', 'N', 'A', 'D'].includes(pos)) continue;
          const hit = lookupGlossEntry(bdagGlossMap, lemma);
          if (hit) {
            seenGlossLemmas.add(lemma);
            bdagGlosses.push({ lemma, ...hit });
          }
          if (bdagGlosses.length >= 16) break;
        }
      }
      const bdagSource = usedFullBdag ? 'full' : bdagGlosses.length > 0 ? 'gloss' : '';
      const usedBdag = usedFullBdag || bdagGlosses.length > 0;

      const prompt = buildExegesisPrompt({
        ref: targetRef,
        ptText: selectedPtText,
        greekWords: selectedGreekWords,
        bdagEntries,
        bdagGlosses
      });

      const apiKeys = getCandidateGeminiKeys(data?.settings?.geminiApiKey);
      const raw = await callGemini({
        apiKeys,
        prompt,
        systemInstruction:
          'Você é um erudito bíblico paciente e claro, especializado em grego koiné, contexto judaico do 1º século e Pais da Igreja. Fale sempre em português brasileiro acessível, caloroso e profundo, sem jargão acadêmico desnecessário. Nunca invente citações falsas. Analise exclusivamente o versículo informado.',
        jsonMode: true,
        signal: controller.signal
      });
      if (reqId !== exegesisReqIdRef.current) return;

      const cleanJson = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleanJson);
      const tagged = { ...parsed, ref: targetRef };
      setAnalysis(tagged);
      setAnalysisUsedBdag(usedBdag);
      setAnalysisBdagSource(bdagSource);
      saveCache(cacheKey, { data: tagged, usedBdag, bdagSource, ts: Date.now() });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      if (reqId !== exegesisReqIdRef.current) return;
      console.error('SinaiLogos analysis error:', err);
      setAnalysisError(
        `Não foi possível gerar a análise agora (${err.message}). Verifique sua conexão ou a chave da API.`
      );
    } finally {
      if (reqId === exegesisReqIdRef.current) {
        setAnalysisLoading(false);
      }
    }
  };

  // Automatically trigger analysis when a verse is selected
  useEffect(() => {
    if (selectedRange && selectedPtText) {
      setSelectedWord(null);
      setHoveredWordIdx(null);
      setQaHistory([]);
      runExegesis(false);
      if (rightPaneRef.current) rightPaneRef.current.scrollTop = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStart, selectedEnd, bookNum, chapter, translation]);

  const handleVerseClick = (verseNum, event) => {
    if (event.shiftKey && selectedStart !== null) {
      setSelectedEnd(verseNum);
    } else if (selectedStart === verseNum && (!selectedEnd || selectedEnd === verseNum)) {
      // keep selected
    } else {
      setSelectedStart(verseNum);
      setSelectedEnd(verseNum);
    }
  };

  const handleWordClick = async (w) => {
    const reqId = ++wordReqIdRef.current;
    const [surface, lemma, pos, parse] = w;
    const glossEntry = lookupGlossEntry(bdagGlossMap, lemma);
    const targetRef = selectedRef;
    setSelectedWord({
      surface,
      lemma,
      pos,
      parse,
      plainMorph: describeMorphPlain(pos, parse),
      bdag: null,
      glossEntry,
      aiExplain: '',
      loading: true
    });

    let bdagHit = null;
    if (bdagStatus.online) {
      bdagHit = await lookupBdagWord(lemma);
    }
    if (reqId !== wordReqIdRef.current) return;

    let aiExplain = '';
    try {
      const apiKeys = getCandidateGeminiKeys(data?.settings?.geminiApiKey);
      const bdagCtx = bdagHit
        ? `Verbete COMPLETO do BDAG (p. ${bdagHit.pdf_page}):\n${bdagHit.body.slice(0, 1800)}`
        : glossEntry
        ? `Glosa REAL extraída do BDAG PDF (p. ${glossEntry.page})${glossEntry.pron ? ` [${glossEntry.pron}]` : ''}: ${glossEntry.gloss || '(verbete sem glosa curta)'}`
        : '(Sem entrada local do BDAG; explique com fidelidade ao léxico BDAG.)';

      aiExplain = await callGemini({
        apiKeys,
        prompt: `Explique a palavra grega **${cleanGreekDisplay(surface)}** (raiz de dicionário: **${lemma}**) no contexto de **${targetRef}** ("${selectedPtText}") para alguém que não sabe nada de grego.

${bdagCtx}

Responda em português simples em no máximo 3 parágrafos curtos:
1. O sentido direto dessa palavra (destaque o sentido registrado no BDAG).
2. Como o uso dela nesta frase específica de ${targetRef} muda ou aprofunda o que lemos em português.
3. Um resumo fiel do uso bíblico dela em outras passagens do Novo Testamento (sem exageros ou etimologias inventadas).`,
        jsonMode: false
      });
    } catch {
      aiExplain = bdagHit
        ? 'Não foi possível traduzir agora com a IA, mas o verbete original do seu BDAG está exibido abaixo.'
        : glossEntry?.gloss
        ? `Definição do seu BDAG PDF (p. ${glossEntry.page}): ${glossEntry.gloss}`
        : 'Não foi possível consultar a IA para esta palavra agora.';
    }
    if (reqId !== wordReqIdRef.current) return;

    setSelectedWord({
      surface,
      lemma,
      pos,
      parse,
      plainMorph: describeMorphPlain(pos, parse),
      bdag: bdagHit,
      glossEntry,
      aiExplain,
      loading: false
    });
  };

  const handleAskQuestion = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || !selectedRef || qaLoading) return;

    setQuestion('');
    setQaLoading(true);
    const nextHistory = [...qaHistory, { role: 'user', text: q }];
    setQaHistory(nextHistory);

    try {
      const apiKeys = getCandidateGeminiKeys(data?.settings?.geminiApiKey);
      const greekLine = selectedGreekWords.map((w) => `${cleanGreekDisplay(w[0])}(${w[1]})`).join(' ');
      const context = `Passagem: ${selectedRef}
Português: "${selectedPtText}"
Grego (SBLGNT): ${greekLine}
Resumo já dado ao usuário: ${analysis ? JSON.stringify(analysis).slice(0, 1800) : 'n/d'}
Pergunta do usuário: "${q}"

Responda em português claro, acolhedor e objetivo, conectando com o texto grego, o contexto judaico do 1º século e os Pais da Igreja quando pertinente. Nunca invente citações literais falsas.`;

      const answer = await callGemini({ apiKeys, prompt: context, jsonMode: false });
      setQaHistory([...nextHistory, { role: 'ai', text: answer }]);
    } catch (err) {
      setQaHistory([
        ...nextHistory,
        { role: 'ai', text: `Desculpe, houve um erro ao responder: ${err.message}` }
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  const handleSaveNote = () => {
    if (!noteKey || !updateSection) return;
    const trimmed = noteDraft.trim();
    const next = { ...bibleNotes };
    if (!trimmed) {
      delete next[noteKey];
    } else {
      next[noteKey] = {
        ref: selectedRef,
        text: trimmed,
        updatedAt: new Date().toISOString()
      };
    }
    updateSection('bibleStudyNotes', next);
    setNoteSavedToast(true);
    setTimeout(() => setNoteSavedToast(false), 2000);
  };

  const handleRetryBdag = async () => {
    const res = await checkBdagHealth();
    setBdagStatus({ checked: true, ...res });
  };

  const handleSaveCustomKey = () => {
    try {
      const k = customKeyDraft.trim();
      if (k) {
        localStorage.setItem('sinailogos_gemini_key', k);
      } else {
        localStorage.removeItem('sinailogos_gemini_key');
      }
      setSettingsOpen(false);
    } catch {
      setSettingsOpen(false);
    }
  };

  const handlePrevChapter = () => {
    if (chapter > 1) {
      setChapter(chapter - 1);
    } else if (bookNum > 40) {
      const prevBook = NT_BOOKS.find((b) => b.num === bookNum - 1);
      if (prevBook) {
        setBookNum(prevBook.num);
        setChapter(prevBook.chapters);
      }
    }
  };

  const handleNextChapter = () => {
    if (chapter < currentBook.chapters) {
      setChapter(chapter + 1);
    } else if (bookNum < 66) {
      setBookNum(bookNum + 1);
      setChapter(1);
    }
  };

  const handleCopySummary = () => {
    if (!analysis || !selectedRef) return;
    const text = `📖 ${selectedRef} (${translation})
"${selectedPtText}"

🔍 O QUE O GREGO REALMENTE DIZ:
${analysis.grego_real}

🕎 MENTE JUDAICA DO 1º SÉCULO:
${analysis.mente_judaica}

👂 O QUE OS OUVINTES DA ÉPOCA ENTENDERAM:
${analysis.ouvintes_epoca}

📜 O QUE OS PAIS DA IGREJA DISSERAM:
${analysis.pais_da_igreja}`;
    navigator.clipboard.writeText(text);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  const surfaceBg = darkMode ? 'bg-[#0b0a08]' : 'bg-stone-50';
  const cardBg = darkMode ? 'bg-[#12110e] border-white/[0.08]' : 'bg-white border-zinc-200';
  const mutedText = darkMode ? 'text-zinc-400' : 'text-zinc-500';

  return (
    <div className={`flex flex-col h-full w-full overflow-hidden ${surfaceBg} select-text`}>
      {/* Compact Top Control Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b flex-shrink-0 ${
          darkMode ? 'bg-[#0f0d0a] border-amber-500/[0.12]' : 'bg-white border-zinc-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 hidden sm:flex">
            <BookOpen className="w-4 h-4" />
          </div>

          <select
            value={bookNum}
            onChange={(e) => {
              setBookNum(Number(e.target.value));
              setChapter(1);
            }}
            className={`text-xs sm:text-sm font-semibold px-2.5 py-1.5 rounded-lg border outline-none cursor-pointer ${
              darkMode
                ? 'bg-[#191611] border-white/[0.1] text-zinc-100 focus:border-amber-500/50'
                : 'bg-zinc-50 border-zinc-300 text-zinc-900'
            }`}
          >
            {NT_BOOKS.map((b) => (
              <option key={b.num} value={b.num}>
                {b.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <button
              onClick={handlePrevChapter}
              className={`p-1.5 rounded-lg border transition-colors ${
                darkMode
                  ? 'border-white/[0.08] text-zinc-400 hover:text-amber-300 hover:bg-white/[0.04]'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'
              }`}
              title="Capítulo anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <select
              value={chapter}
              onChange={(e) => setChapter(Number(e.target.value))}
              className={`text-xs sm:text-sm font-mono font-semibold px-2 py-1.5 rounded-lg border outline-none cursor-pointer ${
                darkMode
                  ? 'bg-[#191611] border-white/[0.1] text-amber-300'
                  : 'bg-zinc-50 border-zinc-300 text-amber-700'
              }`}
            >
              {Array.from({ length: currentBook.chapters }, (_, i) => i + 1).map((c) => (
                <option key={c} value={c}>
                  Cap. {c}
                </option>
              ))}
            </select>

            <button
              onClick={handleNextChapter}
              className={`p-1.5 rounded-lg border transition-colors ${
                darkMode
                  ? 'border-white/[0.08] text-zinc-400 hover:text-amber-300 hover:bg-white/[0.04]'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'
              }`}
              title="Próximo capítulo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <select
            value={translation}
            onChange={(e) => setTranslation(e.target.value)}
            className={`text-xs font-mono px-2 py-1.5 rounded-lg border outline-none cursor-pointer ${
              darkMode
                ? 'bg-[#191611] border-white/[0.1] text-zinc-300'
                : 'bg-zinc-50 border-zinc-300 text-zinc-700'
            }`}
            title="Tradução em Português"
          >
            {TRANSLATIONS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSettingsOpen(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
              bdagStatus.online
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : darkMode
                ? 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-amber-300'
                : 'bg-zinc-100 border-zinc-200 text-zinc-600'
            }`}
            title="Status do Léxico BDAG local e configurações da IA"
          >
            {bdagStatus.online ? (
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">
              {bdagStatus.online ? 'BDAG Local Ativo' : 'Conectar BDAG'}
            </span>
          </button>

          <button
            onClick={() => setSettingsOpen(true)}
            className={`p-1.5 rounded-lg border transition-colors ${
              darkMode
                ? 'border-white/[0.08] text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100'
            }`}
            title="Configurações"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT PANE: CLEAN PORTUGUESE READING */}
        <div
          className={`flex-1 lg:w-[46%] xl:w-[48%] overflow-y-auto px-5 sm:px-8 py-6 border-b lg:border-b-0 lg:border-r ${
            darkMode ? 'border-white/[0.08]' : 'border-zinc-200'
          }`}
        >
          <div className="max-w-2xl mx-auto">
            <div className="mb-6 pb-4 border-b border-inherit flex items-end justify-between gap-3">
              <div>
                <h1
                  className={`text-2xl sm:text-3xl font-serif font-bold tracking-tight ${
                    darkMode ? 'text-amber-50' : 'text-zinc-900'
                  }`}
                >
                  {currentBook.name} {chapter}
                </h1>
                <p className={`text-xs mt-1 ${mutedText}`}>
                  Clique em um versículo para abrir o raio-x do grego. Use{' '}
                  <kbd className="px-1 py-0.2 rounded bg-white/[0.06] border border-white/[0.1] font-mono text-[10px]">
                    Shift
                  </kbd>
                  +clique para selecionar vários.
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                {translation} + SBLGNT
              </span>
            </div>

            {loadingPt && (
              <div className="flex flex-col items-center justify-center py-20 gap-3 text-zinc-400">
                <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                <p className="text-xs font-mono">Carregando capítulo...</p>
              </div>
            )}

            {ptError && !loadingPt && (
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{ptError}</span>
              </div>
            )}

            {!loadingPt && !ptError && (
              <div className="space-y-1.5 font-serif text-[17px] sm:text-[18.5px] leading-[1.95]">
                {ptVerses.map((v) => {
                  const isSelected =
                    selectedRange &&
                    v.verse >= selectedRange.start &&
                    v.verse <= selectedRange.end;
                  const vNoteKey = `${bookNum}_${chapter}_${v.verse}`;
                  const hasNote = !!bibleNotes[vNoteKey];

                  return (
                    <p
                      key={v.verse}
                      onClick={(e) => handleVerseClick(v.verse, e)}
                      className={`px-3 py-1.5 rounded-xl cursor-pointer transition-all duration-150 ${
                        isSelected
                          ? darkMode
                            ? 'bg-amber-500/15 text-amber-50 ring-1 ring-amber-500/40'
                            : 'bg-amber-100/80 text-zinc-950 ring-1 ring-amber-400/50'
                          : darkMode
                          ? 'text-zinc-200 hover:bg-white/[0.04]'
                          : 'text-zinc-800 hover:bg-zinc-100'
                      }`}
                    >
                      <span
                        className={`inline-block font-sans font-bold text-[11px] mr-2 align-super ${
                          isSelected ? 'text-amber-400' : 'text-amber-500/70'
                        }`}
                      >
                        {v.verse}
                      </span>
                      <span>{v.text.replace(/<[^>]+>/g, '')}</span>
                      {hasNote && (
                        <span
                          className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 ml-2 align-middle"
                          title="Você tem uma anotação salva neste versículo"
                        />
                      )}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: RAIO-X DO ORIGINAL */}
        <div
          ref={rightPaneRef}
          className={`flex-1 lg:w-[54%] xl:w-[52%] overflow-y-auto px-4 sm:px-6 py-5 ${
            darkMode ? 'bg-[#0e0c09]' : 'bg-white'
          }`}
        >
          {!selectedRange ? (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Sparkles className="w-7 h-7" />
              </div>
              <div className="max-w-sm space-y-1.5">
                <h2 className={`text-base font-bold ${darkMode ? 'text-white' : 'text-zinc-900'}`}>
                  Raio-X do Original (SinaiLogos)
                </h2>
                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  Clique em qualquer versículo ao lado para ver o texto grego real (SBLGNT), o
                  sentido profundo pelo léxico BDAG, a mente judaica do 1º século, o impacto nos
                  ouvintes da época e o ensino dos Pais da Igreja — tudo em português simples.
                </p>
              </div>
              <button
                onClick={() => {
                  if (ptVerses.length > 0) {
                    setSelectedStart(ptVerses[0].verse);
                    setSelectedEnd(ptVerses[0].verse);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition-colors"
              >
                Analisar {currentBook.name} {chapter}:1
              </button>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4 pb-8">
              {/* Header for Selected Passage */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-2">
                    <h2
                      className={`text-lg font-bold ${darkMode ? 'text-amber-300' : 'text-amber-700'}`}
                    >
                      {selectedRef}
                    </h2>
                    {(analysisUsedBdag || bdagGlossMap) && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {analysisBdagSource === 'full' || bdagStatus.online
                          ? 'BDAG Completo'
                          : 'Léxico BDAG (PDF)'}
                      </span>
                    )}
                  </div>
                  <p className={`text-[11px] ${mutedText}`}>
                    Passe o mouse em uma palavra grega para ver o BDAG na hora, ou clique para estudo completo.
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => runExegesis(true)}
                    disabled={analysisLoading}
                    className={`p-1.5 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      darkMode
                        ? 'border-white/[0.08] text-zinc-300 hover:bg-white/[0.05]'
                        : 'border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                    title="Reanalisar com a IA"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${analysisLoading ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Reanalisar</span>
                  </button>

                  <button
                    onClick={handleCopySummary}
                    disabled={!analysis}
                    className={`p-1.5 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors disabled:opacity-40 ${
                      darkMode
                        ? 'border-white/[0.08] text-zinc-300 hover:bg-white/[0.05]'
                        : 'border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                    title="Copiar estudo"
                  >
                    {copiedRef ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">{copiedRef ? 'Copiado' : 'Copiar'}</span>
                  </button>

                  <button
                    onClick={() => setNoteOpen((prev) => !prev)}
                    className={`p-1.5 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                      bibleNotes[noteKey]
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : darkMode
                        ? 'border-white/[0.08] text-zinc-300 hover:bg-white/[0.05]'
                        : 'border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    }`}
                    title="Salvar anotação pessoal"
                  >
                    {bibleNotes[noteKey] ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Bookmark className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">Anotar</span>
                  </button>
                </div>
              </div>

              {/* Personal Note Box */}
              {noteOpen && (
                <div className={`p-3.5 rounded-xl border ${cardBg} space-y-2`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-300">
                      Minha anotação sobre {selectedRef}
                    </span>
                    <button
                      onClick={() => setNoteOpen(false)}
                      className="text-zinc-500 hover:text-zinc-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Escreva o que Deus falou com você ou sua descoberta deste estudo..."
                    className={`w-full text-xs p-2.5 rounded-lg border outline-none resize-y ${
                      darkMode
                        ? 'bg-black/40 border-white/[0.1] text-zinc-100 focus:border-amber-500/50'
                        : 'bg-zinc-50 border-zinc-300 text-zinc-900'
                    }`}
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-zinc-500">
                      {noteSavedToast
                        ? '✓ Anotação salva (sincroniza na nuvem se conectado).'
                        : 'Salvo automaticamente no seu SinaiHUB.'}
                    </span>
                    <button
                      onClick={handleSaveNote}
                      className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors"
                    >
                      Salvar anotação
                    </button>
                  </div>
                </div>
              )}

              {/* Original Greek Line (SBLGNT Interactive Chips) */}
              {selectedGreekWords.length > 0 && (
                <div className={`p-3.5 rounded-xl border ${cardBg} space-y-2`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-400/90 flex items-center gap-1.5">
                      <Languages className="w-3.5 h-3.5" /> Original Grego (SBLGNT)
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      {selectedGreekWords.length} palavras
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedGreekWords.map((w, idx) => {
                      const [surface, lemma, pos, parse] = w;
                      const isActive =
                        selectedWord &&
                        selectedWord.surface === surface &&
                        selectedWord.lemma === lemma;
                      const glossEntry = lookupGlossEntry(bdagGlossMap, lemma);
                      const ptGloss =
                        analysis && analysis.ref === selectedRef
                          ? analysis.palavras_pt?.[lemma]
                          : null;
                      const isHovered = hoveredWordIdx === idx;
                      return (
                        <div
                          key={`${idx}-${surface}`}
                          className="relative"
                          onMouseEnter={() => setHoveredWordIdx(idx)}
                          onMouseLeave={() => setHoveredWordIdx((cur) => (cur === idx ? null : cur))}
                        >
                          <button
                            onClick={() => handleWordClick(w)}
                            className={`px-2 py-0.5 rounded-lg text-[15px] font-serif transition-all border ${
                              isActive
                                ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                                : darkMode
                                ? 'bg-white/[0.03] border-white/[0.06] text-zinc-200 hover:border-amber-500/40 hover:bg-amber-500/10'
                                : 'bg-zinc-50 border-zinc-200 text-zinc-800 hover:bg-amber-50'
                            }`}
                          >
                            {cleanGreekDisplay(surface)}
                          </button>

                          {isHovered && (
                            <div
                              className={`pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-40 w-64 p-3 rounded-xl border shadow-2xl space-y-1.5 text-left ${
                                darkMode
                                  ? 'bg-[#191612] border-amber-500/35 text-zinc-100'
                                  : 'bg-white border-amber-300 text-zinc-900'
                              }`}
                            >
                              <div className="flex items-baseline justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="text-sm font-serif font-bold text-amber-300">
                                    {cleanGreekDisplay(surface)}
                                  </span>
                                  {glossEntry?.pron && (
                                    <span className="text-[10px] italic text-zinc-400 ml-1.5">
                                      {glossEntry.pron}
                                    </span>
                                  )}
                                </div>
                                {glossEntry?.page && (
                                  <span className="flex-shrink-0 text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                    BDAG p.{glossEntry.page}
                                  </span>
                                )}
                              </div>

                              <div className="text-[10px] font-mono text-zinc-400">
                                raiz: <strong className="text-zinc-200">{lemma}</strong>
                              </div>

                              {ptGloss && (
                                <p className="text-[11px] font-semibold text-amber-200 leading-snug">
                                  {ptGloss}
                                </p>
                              )}

                              {glossEntry?.gloss && (
                                <p className="text-[10.5px] text-zinc-300 leading-snug border-t border-white/[0.08] pt-1">
                                  {glossEntry.gloss}
                                </p>
                              )}

                              <p className="text-[10px] text-zinc-400 leading-snug">
                                {describeMorphPlain(pos, parse)}
                              </p>

                              <p className="text-[9.5px] font-mono text-amber-400/80 pt-0.5">
                                Clique para estudo completo
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Selected Word Detail Card */}
              {selectedWord && (
                <div
                  className={`p-4 rounded-xl border space-y-2.5 ${
                    darkMode
                      ? 'bg-amber-500/[0.07] border-amber-500/35'
                      : 'bg-amber-50 border-amber-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-xl font-serif font-bold text-amber-300">
                          {cleanGreekDisplay(selectedWord.surface)}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">
                          raiz: <strong className="text-zinc-200">{selectedWord.lemma}</strong>
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-200/80 mt-0.5">
                        {selectedWord.plainMorph}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedWord(null)}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {selectedWord.loading ? (
                    <div className="flex items-center gap-2 text-xs text-amber-200/80 py-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        Consultando {bdagStatus.online ? 'seu Léxico BDAG + IA' : 'o significado'}...
                      </span>
                    </div>
                  ) : (
                    <>
                      <div
                        className={`text-xs leading-relaxed prose prose-sm max-w-none ${
                          darkMode ? 'prose-invert text-zinc-200' : 'text-zinc-800'
                        }`}
                      >
                        <ReactMarkdown>{selectedWord.aiExplain}</ReactMarkdown>
                      </div>

                      {selectedWord.bdag ? (
                        <details className="pt-2 border-t border-amber-500/20">
                          <summary className="text-[11px] font-mono text-emerald-300 cursor-pointer hover:underline">
                            Ver verbete original do seu BDAG PDF (p. {selectedWord.bdag.pdf_page})
                          </summary>
                          <pre className="mt-2 text-[11px] whitespace-pre-wrap font-sans leading-relaxed text-zinc-300 bg-black/40 p-3 rounded-lg max-h-60 overflow-y-auto border border-white/[0.06]">
                            {selectedWord.bdag.body}
                          </pre>
                        </details>
                      ) : (
                        selectedWord.glossEntry && (
                          <div className="pt-2 border-t border-amber-500/20 text-[11px] space-y-1">
                            <span className="font-mono text-emerald-300">
                              BDAG PDF (p. {selectedWord.glossEntry.page})
                              {selectedWord.glossEntry.pron ? ` · ${selectedWord.glossEntry.pron}` : ''}
                            </span>
                            {selectedWord.glossEntry.gloss && (
                              <p className="text-zinc-300 leading-relaxed">
                                {selectedWord.glossEntry.gloss}
                              </p>
                            )}
                          </div>
                        )
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Loading / Error State for 4 Blocks */}
              {analysisLoading && (
                <div className={`p-8 rounded-2xl border ${cardBg} flex flex-col items-center justify-center gap-3 text-center`}>
                  <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                  <p className="text-xs font-medium text-amber-200">
                    Cruzando o grego original{bdagStatus.online ? ', seu BDAG local' : ''}, o
                    contexto judaico e os Pais da Igreja...
                  </p>
                </div>
              )}

              {analysisError && !analysisLoading && (
                <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{analysisError}</span>
                </div>
              )}

              {/* The 4 Core Exegesis Blocks (strictly matched to selectedRef) */}
              {analysis && analysis.ref === selectedRef && !analysisLoading && (
                <div className="space-y-3.5">
                  <ExegesisBlock
                    icon={Search}
                    title="O que o Grego realmente está dizendo"
                    accent="amber"
                    darkMode={darkMode}
                    content={analysis.grego_real}
                  />
                  <ExegesisBlock
                    icon={Landmark}
                    title="Mente Judaica do 1º Século"
                    accent="cyan"
                    darkMode={darkMode}
                    content={analysis.mente_judaica}
                  />
                  <ExegesisBlock
                    icon={Users}
                    title="O que os ouvintes da época entenderam"
                    accent="emerald"
                    darkMode={darkMode}
                    content={analysis.ouvintes_epoca}
                  />
                  <ExegesisBlock
                    icon={ScrollText}
                    title="O que os Pais da Igreja disseram"
                    accent="violet"
                    darkMode={darkMode}
                    content={analysis.pais_da_igreja}
                  />
                </div>
              )}

              {/* Single Follow-up Question Box */}
              <div className={`p-4 rounded-xl border ${cardBg} space-y-3 mt-4`}>
                <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Ficou com dúvida em algum detalhe de {selectedRef}?
                </div>

                {qaHistory.length > 0 && (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {qaHistory.map((item, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl text-xs leading-relaxed ${
                          item.role === 'user'
                            ? 'bg-amber-500/15 border border-amber-500/25 text-amber-100 ml-6'
                            : darkMode
                            ? 'bg-white/[0.03] border border-white/[0.06] text-zinc-200 mr-4'
                            : 'bg-zinc-100 text-zinc-800 mr-4'
                        }`}
                      >
                        <div className={`prose prose-sm max-w-none ${darkMode ? 'prose-invert' : ''}`}>
                          <ReactMarkdown>{item.text}</ReactMarkdown>
                        </div>
                      </div>
                    ))}
                    {qaLoading && (
                      <div className="flex items-center gap-2 text-xs text-zinc-400 px-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        <span>Pensando...</span>
                      </div>
                    )}
                  </div>
                )}

                <form onSubmit={handleAskQuestion} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Pergunte aqui sobre o contexto, uma palavra ou aplicação..."
                    className={`flex-1 px-3 py-2 rounded-xl border text-xs outline-none ${
                      darkMode
                        ? 'bg-black/40 border-white/[0.1] text-zinc-100 focus:border-amber-500/50 placeholder:text-zinc-500'
                        : 'bg-zinc-50 border-zinc-300 text-zinc-900'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={qaLoading || !question.trim()}
                    className="p-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Perguntar</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Settings & BDAG Bridge Modal */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${
              darkMode ? 'bg-[#14120f] border-amber-500/25 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Settings2 className="w-4 h-4 text-amber-400" />
                Configurações — SinaiLogos
              </h3>
              <button
                onClick={() => setSettingsOpen(false)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Local BDAG Bridge Status */}
            <div
              className={`p-3.5 rounded-xl border space-y-2 ${
                bdagStatus.online
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-white/[0.03] border-white/[0.1]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  {bdagStatus.online ? (
                    <Wifi className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <WifiOff className="w-4 h-4 text-zinc-400" />
                  )}
                  Ponte Local do Léxico BDAG
                </span>
                <button
                  onClick={handleRetryBdag}
                  className="text-[11px] font-mono text-amber-300 hover:underline"
                >
                  Testar
                </button>
              </div>
              {bdagStatus.online ? (
                <p className="text-[11px] text-emerald-200 leading-relaxed">
                  Conectado a <code>{BDAG_URL}</code>!{' '}
                  {bdagStatus.meta?.total_entries
                    ? `${bdagStatus.meta.total_entries.toLocaleString('pt-BR')} verbetes do seu PDF estão prontos para consulta.`
                    : ''}
                </p>
              ) : (
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Offline (a IA continua funcionando normalmente). Para usar os verbetes exatos do
                  seu PDF <strong>BDAG</strong> direto aqui, execute o arquivo{' '}
                  <code className="text-amber-300">Iniciar_BDAG_Local.bat</code> dentro da pasta{' '}
                  <code className="text-amber-300">Documentos\SinaiLogos</code> e clique em{' '}
                  <strong>Testar</strong>.
                </p>
              )}
            </div>

            {/* Optional Custom Gemini API Key */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-300">
                Chave Gemini API personalizada (opcional)
              </label>
              <input
                type="password"
                value={customKeyDraft}
                onChange={(e) => setCustomKeyDraft(e.target.value)}
                placeholder="Deixe vazio para usar a chave padrão do SinaiHUB"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono outline-none ${
                  darkMode
                    ? 'bg-black/40 border-white/[0.1] text-zinc-100 focus:border-amber-500/50'
                    : 'bg-zinc-50 border-zinc-300 text-zinc-900'
                }`}
              />
              <p className="text-[10px] text-zinc-500">
                Já está vinculada à chave ativa do seu SinaiHUB. Só preencha aqui se quiser trocar.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setSettingsOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white"
              >
                Fechar
              </button>
              <button
                onClick={handleSaveCustomKey}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs"
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ExegesisBlock({ icon: Icon, title, accent, darkMode, content }) {
  const palette = {
    amber: {
      border: darkMode ? 'border-amber-500/25' : 'border-amber-200',
      bg: darkMode ? 'bg-amber-500/[0.04]' : 'bg-amber-50/50',
      title: darkMode ? 'text-amber-300' : 'text-amber-800',
      icon: 'text-amber-400'
    },
    cyan: {
      border: darkMode ? 'border-cyan-500/25' : 'border-cyan-200',
      bg: darkMode ? 'bg-cyan-500/[0.04]' : 'bg-cyan-50/50',
      title: darkMode ? 'text-cyan-300' : 'text-cyan-800',
      icon: 'text-cyan-400'
    },
    emerald: {
      border: darkMode ? 'border-emerald-500/25' : 'border-emerald-200',
      bg: darkMode ? 'bg-emerald-500/[0.04]' : 'bg-emerald-50/50',
      title: darkMode ? 'text-emerald-300' : 'text-emerald-800',
      icon: 'text-emerald-400'
    },
    violet: {
      border: darkMode ? 'border-violet-500/25' : 'border-violet-200',
      bg: darkMode ? 'bg-violet-500/[0.04]' : 'bg-violet-50/50',
      title: darkMode ? 'text-violet-300' : 'text-violet-800',
      icon: 'text-violet-400'
    }
  }[accent];

  return (
    <section className={`p-4 rounded-2xl border ${palette.border} ${palette.bg} space-y-2`}>
      <h3 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-2 ${palette.title}`}>
        <Icon className={`w-4 h-4 ${palette.icon} flex-shrink-0`} />
        <span>{title}</span>
      </h3>
      <div
        className={`text-[13px] leading-relaxed prose prose-sm max-w-none ${
          darkMode ? 'prose-invert text-zinc-200' : 'text-zinc-800'
        }`}
      >
        <ReactMarkdown>{content || ''}</ReactMarkdown>
      </div>
    </section>
  );
}
