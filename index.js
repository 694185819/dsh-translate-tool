/**
 * 译声翻译 — Host half.
 *
 * 职责只有两件：
 *  1. 把「翻译」请求转给 Google 翻译的公共接口，并把源语言罗马音（dt=rm）一起解析出来；
 *  2. 把「朗读」请求转给 Google 翻译的语音接口（translate_tts），返回 MP3 音频。
 *
 * 为什么放在 Host：浏览器的 fetch 会被 CORS 挡住（translate_tts 尤其不带跨域头），
 * 而 Host 进程没有这个限制；同时页面只与自己的 origin 通信，不会把请求头暴露出去。
 *
 * 两个路由：
 *   POST /translate-tool/translate   { text, from, to } -> JSON
 *   GET  /translate-tool/tts?lang=ja&text=...&slow=1   -> audio/mpeg
 */

const TRANSLATE_ENDPOINT = 'https://translate.googleapis.com/translate_a/single'
const TTS_ENDPOINT = 'https://translate.google.com/translate_tts'
const ROUTE_TRANSLATE = '/translate-tool/translate'
const ROUTE_TTS = '/translate-tool/tts'
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const MAX_TEXT_LENGTH = 5000
const MAX_TTS_CHARS = 2400
const TTS_CHUNK_CHARS = 170
const REQUEST_TIMEOUT_MS = 20_000
const TTS_CACHE_ENTRIES = 48
const TTS_CACHE_BYTES = 24 * 1024 * 1024

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function normalizeLang(value) {
  const raw = String(value === undefined || value === null ? '' : value).trim()
  if (!raw || raw === 'auto') return 'auto'
  return raw === 'zh' ? 'zh-CN' : raw
}

function oneLine(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Google 语音接口单次最多约 200 字符，按标点切成小段，避免截断单词。 */
function splitForTts(text, max) {
  const clean = oneLine(text)
  if (clean.length <= max) return clean ? [clean] : []
  const pieces = []
  let rest = clean
  while (rest.length > max) {
    let cut = 0
    for (let i = max; i > Math.floor(max * 0.5); i -= 1) {
      if (/[。．.!?！？；;，,、：:\s]/.test(rest.charAt(i - 1))) {
        cut = i
        break
      }
    }
    if (cut <= 0) cut = max
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) pieces.push(rest)
  return pieces.filter(Boolean)
}

/** 去掉后续片段的 ID3 头，纯 MP3 帧拼接后浏览器可以连续播放。 */
function stripId3(buffer) {
  if (buffer.length > 10 && buffer.toString('latin1', 0, 3) === 'ID3') {
    const size =
      ((buffer[6] & 0x7f) << 21) |
      ((buffer[7] & 0x7f) << 14) |
      ((buffer[8] & 0x7f) << 7) |
      (buffer[9] & 0x7f)
    const start = 10 + size
    return start < buffer.length ? buffer.subarray(start) : buffer
  }
  return buffer
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', String(Buffer.byteLength(body)))
  res.end(body)
}

function sendEmpty(res, status) {
  res.statusCode = status
  res.end()
}

function readJsonBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new HttpError(413, '请求内容过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (err) {
        reject(new HttpError(400, '请求内容不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

/** 只接受同源调用：带 Origin 的请求必须与 Host 头一致。 */
function crossOriginRejection(req) {
  const origin = req.headers.origin
  if (!origin) return null
  try {
    if (new URL(origin).host === req.headers.host) return null
  } catch (err) {
    /* 非法 Origin 一律拒绝 */
  }
  return 403
}

async function requestTranslation(text, from, to) {
  const form = new URLSearchParams()
  form.set('client', 'gtx')
  form.set('dj', '1')
  form.set('sl', from)
  form.set('tl', to)
  form.append('dt', 't')
  form.append('dt', 'rm')
  form.set('q', text)

  let response
  try {
    response = await fetch(TRANSLATE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json, text/plain, */*',
        'User-Agent': USER_AGENT,
      },
      body: form.toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (err) {
    throw new HttpError(502, '无法连接 Google 翻译，请检查网络或代理设置')
  }

  if (!response.ok) {
    throw new HttpError(response.status === 429 ? 429 : 502, `Google 翻译返回 HTTP ${response.status}`)
  }

  let data
  try {
    data = await response.json()
  } catch (err) {
    throw new HttpError(502, 'Google 翻译返回了无法解析的数据')
  }

  const sentences = Array.isArray(data && data.sentences) ? data.sentences : []
  const translation = oneLine(sentences.map((s) => (typeof s.trans === 'string' ? s.trans : '')).join(''))
  if (!translation) throw new HttpError(502, 'Google 翻译没有返回译文')

  const sourceRomanization = oneLine(
    sentences.map((s) => (typeof s.src_translit === 'string' ? s.src_translit : '')).join(' '),
  )
  const targetRomanization = oneLine(
    sentences.map((s) => (typeof s.translit === 'string' ? s.translit : '')).join(' '),
  )

  const detected = data && typeof data.src === 'string' ? normalizeLang(data.src) : 'auto'
  return {
    ok: true,
    sourceText: text,
    translation,
    source: from === 'auto' ? detected : normalizeLang(from),
    detected: from === 'auto',
    romanization: sourceRomanization,
    targetRomanization,
    from,
    to,
  }
}

async function requestSpeech(text, lang, slow) {
  const chunks = splitForTts(text, TTS_CHUNK_CHARS)
  if (!chunks.length) throw new HttpError(400, '没有可朗读的文字')

  const buffers = []
  for (let index = 0; index < chunks.length; index += 1) {
    const query = new URLSearchParams()
    query.set('ie', 'UTF-8')
    query.set('client', 'tw-ob')
    query.set('tl', lang)
    query.set('q', chunks[index])
    if (slow) query.set('ttsspeed', '0.24')

    let response
    try {
      response = await fetch(`${TTS_ENDPOINT}?${query.toString()}`, {
        headers: {
          Accept: 'audio/mpeg, */*',
          'User-Agent': USER_AGENT,
          Referer: 'https://translate.google.com/',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (err) {
      throw new HttpError(502, '无法连接 Google 语音服务，请检查网络或代理设置')
    }

    if (!response.ok) {
      throw new HttpError(502, `Google 语音服务返回 HTTP ${response.status}`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())
    if (!buffer.length) throw new HttpError(502, 'Google 语音服务返回了空音频')
    buffers.push(index === 0 ? buffer : stripId3(buffer))
  }

  return Buffer.concat(buffers)
}

export function apply(ctx) {
  ctx.inject(['webServer'], (sub) => {
    const speechCache = new Map()
    let speechCacheBytes = 0

    function remember(key, buffer) {
      if (buffer.length > TTS_CACHE_BYTES / 4) return
      if (speechCache.has(key)) {
        speechCacheBytes -= speechCache.get(key).length
        speechCache.delete(key)
      }
      speechCache.set(key, buffer)
      speechCacheBytes += buffer.length
      while (speechCache.size > TTS_CACHE_ENTRIES || speechCacheBytes > TTS_CACHE_BYTES) {
        const oldestKey = speechCache.keys().next().value
        if (oldestKey === undefined) break
        speechCacheBytes -= speechCache.get(oldestKey).length
        speechCache.delete(oldestKey)
      }
    }

    async function handleTranslate(req, res) {
      if (req.method !== 'POST') {
        sendEmpty(res, 405)
        return
      }
      if (crossOriginRejection(req) !== null) {
        sendEmpty(res, 403)
        return
      }

      try {
        const body = await readJsonBody(req, 64 * 1024)
        const text = String(body.text || '').trim()
        if (!text) {
          sendJson(res, 400, { ok: false, error: '请输入要翻译的内容' })
          return
        }
        if (text.length > MAX_TEXT_LENGTH) {
          sendJson(res, 400, { ok: false, error: `一次最多翻译 ${MAX_TEXT_LENGTH} 个字符` })
          return
        }
        const from = normalizeLang(body.from)
        const to = normalizeLang(body.to || 'zh-CN')
        if (to === 'auto') {
          sendJson(res, 400, { ok: false, error: '目标语言不能是自动检测' })
          return
        }
        const payload = await requestTranslation(text, from, to)
        sendJson(res, 200, payload)
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500
        sendJson(res, status, { ok: false, error: err && err.message ? err.message : String(err) })
      }
    }

    async function handleSpeech(req, res) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendEmpty(res, 405)
        return
      }
      if (crossOriginRejection(req) !== null) {
        sendEmpty(res, 403)
        return
      }

      try {
        const url = new URL(req.url || '/', 'http://translate-tool.local')
        const text = String(url.searchParams.get('text') || '').trim()
        const lang = normalizeLang(url.searchParams.get('lang'))
        const slow = url.searchParams.get('slow') === '1'
        if (!text) {
          sendJson(res, 400, { ok: false, error: '没有可朗读的文字' })
          return
        }
        if (text.length > MAX_TTS_CHARS) {
          sendJson(res, 400, { ok: false, error: `一次最多朗读 ${MAX_TTS_CHARS} 个字符` })
          return
        }
        if (lang === 'auto' || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang)) {
          sendJson(res, 400, { ok: false, error: '朗读需要明确的语言代码' })
          return
        }

        const key = `${lang}|${slow ? 'slow' : 'normal'}|${text}`
        let audio = speechCache.get(key)
        if (!audio) {
          audio = await requestSpeech(text, lang, slow)
          remember(key, audio)
        }

        res.statusCode = 200
        res.setHeader('Content-Type', 'audio/mpeg')
        res.setHeader('Content-Length', String(audio.length))
        res.setHeader('Cache-Control', 'private, max-age=86400')
        res.setHeader('Accept-Ranges', 'none')
        if (req.method === 'HEAD') {
          res.end()
          return
        }
        res.end(audio)
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500
        sendJson(res, status, { ok: false, error: err && err.message ? err.message : String(err) })
      }
    }

    const disposers = []
    try {
      disposers.push(sub.webServer.register({ kind: 'exact', path: ROUTE_TRANSLATE, handler: handleTranslate }))
      disposers.push(sub.webServer.register({ kind: 'exact', path: ROUTE_TTS, handler: handleSpeech }))
    } catch (err) {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch (ignored) {
          /* 已随上下文回收 */
        }
      }
      throw err
    }

    sub.effect(() => () => {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch (ignored) {
          /* 已随上下文回收 */
        }
      }
      speechCache.clear()
      speechCacheBytes = 0
    })
  })

  return () => {
    /* 路由与缓存在 ctx.inject 的子上下文里随 fiber 释放 */
  }
}
