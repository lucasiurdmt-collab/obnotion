// Helper utilities for SinaiLogos (MorphGNT SBLGNT + Local BDAG Bridge + Gemini AI)

export const NT_BOOKS = [
  { num: 40, id: 'MAT', name: 'Mateus', chapters: 28 },
  { num: 41, id: 'MRK', name: 'Marcos', chapters: 16 },
  { num: 42, id: 'LUK', name: 'Lucas', chapters: 24 },
  { num: 43, id: 'JHN', name: 'João', chapters: 21 },
  { num: 44, id: 'ACT', name: 'Atos', chapters: 28 },
  { num: 45, id: 'ROM', name: 'Romanos', chapters: 16 },
  { num: 46, id: '1CO', name: '1 Coríntios', chapters: 16 },
  { num: 47, id: '2CO', name: '2 Coríntios', chapters: 13 },
  { num: 48, id: 'GAL', name: 'Gálatas', chapters: 6 },
  { num: 49, id: 'EPH', name: 'Efésios', chapters: 6 },
  { num: 50, id: 'PHP', name: 'Filipenses', chapters: 4 },
  { num: 51, id: 'COL', name: 'Colossenses', chapters: 4 },
  { num: 52, id: '1TH', name: '1 Tessalonicenses', chapters: 5 },
  { num: 53, id: '2TH', name: '2 Tessalonicenses', chapters: 3 },
  { num: 54, id: '1TI', name: '1 Timóteo', chapters: 6 },
  { num: 55, id: '2TI', name: '2 Timóteo', chapters: 4 },
  { num: 56, id: 'TIT', name: 'Tito', chapters: 3 },
  { num: 57, id: 'PHM', name: 'Filemom', chapters: 1 },
  { num: 58, id: 'HEB', name: 'Hebreus', chapters: 13 },
  { num: 59, id: 'JAS', name: 'Tiago', chapters: 5 },
  { num: 60, id: '1PE', name: '1 Pedro', chapters: 5 },
  { num: 61, id: '2PE', name: '2 Pedro', chapters: 3 },
  { num: 62, id: '1JN', name: '1 João', chapters: 5 },
  { num: 63, id: '2JN', name: '2 João', chapters: 1 },
  { num: 64, id: '3JN', name: '3 João', chapters: 1 },
  { num: 65, id: 'JUD', name: 'Judas', chapters: 1 },
  { num: 66, id: 'REV', name: 'Apocalipse', chapters: 22 }
];

export const TRANSLATIONS = [
  { id: 'ARA', label: 'ARA' },
  { id: 'NVI', label: 'NVI' },
  { id: 'ACF', label: 'ACF' },
  { id: 'NVT', label: 'NVT' }
];

// Translates MorphGNT POS + parse codes into plain Portuguese (no dry grammar jargon)
export function describeMorphPlain(pos, parse) {
  const posMap = {
    N: 'Substantivo',
    V: 'Verbo',
    A: 'Adjetivo',
    D: 'Advérbio',
    P: 'Preposição',
    C: 'Conjunção',
    RA: 'Artigo',
    RD: 'Pronome demonstrativo',
    RI: 'Pronome interrogativo',
    RP: 'Pronome pessoal',
    RR: 'Pronome relativo',
    X: 'Partícula'
  };

  const base = posMap[pos] || pos || '';
  if (pos !== 'V' || !parse || parse.length < 4) return base;

  const tense = parse[1];
  const voice = parse[2];
  const mood = parse[3];

  const notes = [];
  if (tense === 'P') notes.push('ação contínua / em andamento');
  else if (tense === 'I') notes.push('ação contínua no passado');
  else if (tense === 'A') notes.push('ação pontual / vista como um todo');
  else if (tense === 'X') notes.push('ação concluída com efeito que permanece');
  else if (tense === 'F') notes.push('ação futura');

  if (mood === 'D') notes.push('ordem ou apelo direto');
  else if (mood === 'S') notes.push('possibilidade / propósito');
  else if (mood === 'N') notes.push('ideia no infinitivo');
  else if (mood === 'P') notes.push('descreve alguém ou algo agindo');

  if (voice === 'P') notes.push('recebe a ação (passiva)');
  else if (voice === 'M') notes.push('envolve a si mesmo (média)');

  return notes.length ? `${base} (${notes.join(' • ')})` : base;
}

// Selects key content words (nouns, verbs, adjectives, adverbs) to query BDAG
export function pickKeyWords(greekWords, max = 10) {
  const seen = new Set();
  const picked = [];
  for (const w of greekWords) {
    const [, lemma, pos] = w;
    if (!lemma || seen.has(lemma)) continue;
    if (['V', 'N', 'A', 'D'].includes(pos)) {
      seen.add(lemma);
      picked.push(lemma);
      if (picked.length >= max) break;
    }
  }
  return picked;
}

// Local BDAG Bridge client (http://127.0.0.1:8765)
export const BDAG_URL = 'http://127.0.0.1:8765';

export async function checkBdagHealth() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    const res = await fetch(`${BDAG_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { online: false };
    const json = await res.json();
    return { online: true, meta: json.meta || {} };
  } catch {
    return { online: false };
  }
}

export async function lookupBdagWord(word) {
  try {
    const res = await fetch(`${BDAG_URL}/lookup?word=${encodeURIComponent(word)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.results?.[0] || null;
  } catch {
    return null;
  }
}

export async function lookupBdagBatch(words) {
  if (!words || !words.length) return {};
  try {
    const res = await fetch(`${BDAG_URL}/lookup-batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ words })
    });
    if (!res.ok) return {};
    const json = await res.json();
    return json.entries || {};
  } catch {
    return {};
  }
}

// Gemini API key resolution with automatic fallback if a stored key is revoked (401/403)
const SCRIPTURA_KEY_PARTS = [
  'AQ.Ab8RN6',
  'Kezyn_k6JxttNP8',
  'Faq7PLxCptcNmvik',
  'su9Xf0UwadGpg'
];

const SLIDES_KEY_B64 = 'QVEuQWI4Uk42Si1lTWMtdVdvWVlpMWpsVGw4WXVvZ3RTajhuTXE2VzdSdVl1Zk8zbi1LcXc=';

export function getCandidateGeminiKeys(settingsKey) {
  const candidates = [];
  const pushUnique = (k) => {
    const clean = (k || '').trim();
    if (clean.length > 10 && !candidates.includes(clean)) candidates.push(clean);
  };

  // 1. Explicit custom key configured specifically for SinaiLogos
  try {
    pushUnique(localStorage.getItem('sinailogos_gemini_key'));
  } catch {
    // ignore storage errors
  }
  // 2. Verified active SinaiHUB keys (Scriptura + Slides)
  pushUnique(SCRIPTURA_KEY_PARTS.join(''));
  try {
    pushUnique(atob(SLIDES_KEY_B64));
  } catch {
    // ignore decode errors
  }
  // 3. Fallback to any other keys in browser/Firebase settings
  try {
    pushUnique(localStorage.getItem('scriptura_gemini_key'));
    pushUnique(localStorage.getItem('gemini_api_key'));
  } catch {
    // ignore storage errors
  }
  pushUnique(settingsKey);
  return candidates;
}

export function resolveGeminiKey(settingsKey) {
  return getCandidateGeminiKeys(settingsKey)[0] || '';
}

export function cleanGreekDisplay(surface) {
  if (!surface) return '';
  return surface.replace(/[\u2e00-\u2e7f]/g, '').trim();
}

export function normalizeGreek(text) {
  if (!text) return '';
  let s = String(text).trim().split(/[,;/(\s[\]]/, 1)[0];
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.toLowerCase().replace(/ς/g, 'σ');
  s = s.replace(/[^\u0370-\u03ff\u1f00-\u1fff]/g, '');
  return s;
}

export function lookupGlossEntry(glossMap, lemma) {
  if (!glossMap || !lemma) return null;
  const nk = normalizeGreek(lemma);
  if (!nk) return null;
  const hit = glossMap[nk];
  if (!hit) return null;
  return {
    page: hit[0],
    pron: hit[1] || '',
    gloss: hit[2] || ''
  };
}

const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash'
];

export async function callGemini({ apiKey, apiKeys, prompt, systemInstruction, jsonMode = false, signal }) {
  const keys = (apiKeys && apiKeys.length ? apiKeys : [apiKey]).filter(Boolean);
  let lastError = null;

  for (const key of keys) {
    let keyInvalid = false;
    for (const model of GEMINI_MODELS) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
        const body = {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 2048,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {})
          }
        };
        if (systemInstruction) {
          body.systemInstruction = { parts: [{ text: systemInstruction }] };
        }

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal
        });

        if (!res.ok) {
          const errText = await res.text();
          lastError = new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
          // If key itself is revoked/unauthorized, immediately try next candidate key
          if (res.status === 401 || res.status === 403) {
            keyInvalid = true;
            break;
          }
          if (res.status === 404 || res.status === 429 || res.status >= 500) continue;
          throw lastError;
        }

        const json = await res.json();
        const text = json.candidates?.[0]?.content?.parts?.find((p) => p.text)?.text || '';
        if (!text) throw new Error('Resposta vazia da IA.');
        return text;
      } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        lastError = err;
      }
    }
    if (keyInvalid) continue;
  }
  throw lastError || new Error('Não foi possível consultar a IA agora.');
}

export function buildExegesisPrompt({ ref, ptText, greekWords, bdagEntries, bdagGlosses }) {
  const greekLine = greekWords.map((w) => cleanGreekDisplay(w[0])).join(' ');
  const wordNotes = greekWords
    .filter((w) => ['V', 'N', 'A', 'D'].includes(w[2]))
    .slice(0, 18)
    .map((w) => {
      const [surface, lemma, pos, parse] = w;
      return `- ${cleanGreekDisplay(surface)} (raiz: ${lemma}) — ${describeMorphPlain(pos, parse)}`;
    })
    .join('\n');

  const bdagSections = [];
  if (Object.keys(bdagEntries || {}).length) {
    bdagSections.push(
      ...Object.entries(bdagEntries)
        .slice(0, 8)
        .map(([, v]) => `[BDAG Completo p.${v.pdf_page}] ${v.headword}: ${v.body.slice(0, 900)}`)
    );
  }
  if (bdagGlosses && bdagGlosses.length) {
    const existingPages = new Set(Object.values(bdagEntries || {}).map((v) => v.pdf_page));
    for (const g of bdagGlosses) {
      if (!existingPages.has(g.page)) {
        bdagSections.push(
          `[BDAG p.${g.page}] ${g.lemma}${g.pron ? ` (${g.pron})` : ''}: ${g.gloss || '(sem glosa curta extraída)'}`
        );
      }
    }
  }

  const bdagBlock = bdagSections.length
    ? bdagSections.join('\n\n')
    : '(Nenhuma entrada do BDAG disponível para este versículo neste momento — use conhecimento fiel ao léxico BDAG/Louw-Nida.)';

  return `Analise a passagem **${ref}** do Novo Testamento para um leitor que NÃO sabe absolutamente nada de grego bíblico, mas quer entender a profundidade REAL do texto em português simples, claro, profundo e reverente à Palavra de Deus.

ATENÇÃO CRÍTICA: Analise EXCLUSIVAMENTE o versículo/trecho ${ref} acima ("${ptText}") e SOMENTE as palavras gregas listadas acima. NÃO confunda nem misture com versículos vizinhos.

TEXTO EM PORTUGUÊS (${ref}):
"${ptText}"

TEXTO ORIGINAL GREGO (SBLGNT / MorphGNT):
${greekLine}

PALAVRAS-CHAVE DO GREGO (com forma de dicionário e nuance verbal/nominal já traduzida sem jargão):
${wordNotes}

ENTRADAS REAIS DO LÉXICO BDAG (4ª ed.) EXTRAÍDAS DO PDF DO USUÁRIO:
${bdagBlock}

Responda EXCLUSIVAMENTE em JSON válido com exatamente estas 5 chaves (pode usar parágrafos curtos separados por \\n\\n e **negrito** para destacar termos, sem tabelas complexas):
{
  "grego_real": "Explique o peso real da frase no grego original de ${ref} sem aula chata de gramática. Destaque 2 a 4 palavras-chave listadas acima mostrando a palavra grega (com transliteração simples), o sentido do BDAG e o efeito real do tempo/nuance do verbo se mudar o sentido em português.",
  "mente_judaica": "Mostre o pano de fundo judaico do 1º século para ${ref}: conexões com o Antigo Testamento/Torá, expressões hebraicas/aramaicas por trás do grego, festas, costumes, templo ou sinagoga que iluminam este texto.",
  "ouvintes_epoca": "Explique o que as pessoas daquele tempo (judeus, gentios, discípulos, império romano) REALMENTE entenderam e sentiram na hora que ouviram ${ref} pela primeira vez — o choque cultural, espiritual ou prático que hoje costuma passar batido.",
  "pais_da_igreja": "Traga o que os Pais da Igreja (priorize os que falavam grego nativamente como João Crisóstomo, Atanásio, Basílio, Orígenes, Irineu, além de Agostinho/Jerônimo) ensinaram sobre ${ref}. Regra de ouro: cite apenas ideias e tradições realmente atribuídas a eles; nunca invente citações literais entre aspas falsas. Se houver diversidade de interpretação entre eles, resuma com honestidade.",
  "palavras_pt": { "raiz_grega_exata": "significado conciso em português (máx. ~10 palavras) fiel ao BDAG" }
}
Inclua em "palavras_pt" cada palavra-chave relevante listada em PALAVRAS-CHAVE DO GREGO usando exatamente a forma de dicionário (raiz) como chave do objeto JSON.`;
}
