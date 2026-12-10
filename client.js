window.__ModuleLoader__.load({
  id: 'dsh-translate-tool',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const NS = 'translate-tool'
    const API_TRANSLATE = '/translate-tool/translate'
    const API_TTS = '/translate-tool/tts'
    const HISTORY_KEY = 'dsh-translate-tool:history:v1'
    const PREFS_KEY = 'dsh-translate-tool:prefs:v1'
    const MAX_TRANSLATE_CHARS = 5000
    const MAX_SPEECH_CHARS = 2400
    const HISTORY_LIMIT = 12

    const ZH = {
      title: '璇戝０缈昏瘧',
      subtitle: 'Google 缈昏瘧 路 缃楅┈闊?路 鏈楄',
      open: '鎵撳紑缈昏瘧闈㈡澘',
      close: '鍏抽棴',
      fabLabel: '缈昏瘧',
      sourceLang: '婧愯瑷€',
      targetLang: '鐩爣璇█',
      auto: '鑷姩妫€娴?,
      swap: '浜ゆ崲婧愯瑷€涓庣洰鏍囪瑷€',
      placeholder: '杈撳叆鎴栫矘璐磋缈昏瘧鐨勫彞瀛愶紝渚嬪鏃ヨ銆侀煩璇€佽嫳璇€︹€?,
      translate: '缈昏瘧',
      translating: '缈昏瘧涓€?,
      speak: '鏈楄',
      speaking: '鎾斁涓?,
      speed: '鏈楄璇€?,
      slow: '鎱㈤€?,
      normal: '姝ｅ父',
      copy: '澶嶅埗',
      copied: '宸插鍒?,
      clearInput: '娓呯┖杈撳叆',
      romanization: '缃楅┈闊?,
      pinyin: '鎷奸煶',
      detected: '鑷姩妫€娴?,
      history: '鏈€杩戠炕璇?,
      historyClear: '娓呯┖',
      examples: '璇曡瘯杩欎簺渚嬪彞',
      errEmpty: '璇峰厛杈撳叆瑕佺炕璇戠殑鍐呭',
      errAudio: '鍙戦煶鍔犺浇澶辫触锛岃妫€鏌ョ綉缁滄垨浠ｇ悊',
      errNetwork: '鏃犳硶杩炴帴缈昏瘧鏈嶅姟锛岃妫€鏌ョ綉缁滄垨浠ｇ悊',
      errBlocked: '缈昏瘧璇锋眰琚嫆缁濓紝璇风‘璁ら潰鏉挎槸鍦?DSH 椤甸潰鍐呮墦寮€鐨?,
      errRate: '璇锋眰澶绻侊紝璇风◢鍚庡啀璇?,
      errBadInput: '杩欐璇锋眰娌℃湁鎴愬姛锛岃淇敼鍐呭鍚庨噸璇?,
      errTooLongSpeech: '鏂囧瓧澶暱锛屽崟娆℃湕璇绘渶澶?2400 瀛?,
      errCopy: '澶嶅埗澶辫触锛岃鎵嬪姩閫変腑鏂囧瓧',
      footer: '璇戞枃涓庡彂闊虫潵鑷?Google 缈昏瘧锛涜緭鍏ョ殑鏂囧瓧浼氬彂閫佸埌 translate.googleapis.com',
    }

    const EN = {
      title: 'Echo translate',
      subtitle: 'Google Translate 路 romanization 路 speech',
      open: 'Open translation panel',
      close: 'Close',
      fabLabel: 'Translate',
      sourceLang: 'Source language',
      targetLang: 'Target language',
      auto: 'Detect language',
      swap: 'Swap source and target languages',
      placeholder: 'Type or paste a sentence to translate, for example Japanese, Korean, English鈥?,
      translate: 'Translate',
      translating: 'Translating鈥?,
      speak: 'Speak',
      speaking: 'Playing',
      speed: 'Speech speed',
      slow: 'Slow',
      normal: 'Normal',
      copy: 'Copy',
      copied: 'Copied',
      clearInput: 'Clear input',
      romanization: 'Romanization',
      pinyin: 'Pinyin',
      detected: 'detected',
      history: 'Recent',
      historyClear: 'Clear',
      examples: 'Try an example',
      errEmpty: 'Enter something to translate first',
      errAudio: 'Could not load the audio. Check the network or proxy.',
      errNetwork: 'Could not reach the translation service. Check the network or proxy.',
      errBlocked: 'The request was rejected. Open the panel from the DSH page.',
      errRate: 'Too many requests. Try again in a moment.',
      errBadInput: 'That request failed. Adjust the text and try again.',
      errTooLongSpeech: 'Too long to speak: 2400 characters per request at most.',
      errCopy: 'Copy failed. Select the text and copy it manually.',
      footer: 'Translation and speech come from Google Translate; input text is sent to translate.googleapis.com',
    }

    const LANG_NAMES = {
      'zh-CN': '涓枃锛堢畝浣擄級',
      'zh-TW': '涓枃锛堢箒楂旓級',
      en: 'English',
      ja: '鏃ユ湰瑾?,
      ko: '頃滉淡鞏?,
      fr: 'Fran莽ais',
      de: 'Deutsch',
      es: 'Espa帽ol',
      ru: '袪褍褋褋泻懈泄',
      it: 'Italiano',
      pt: 'Portugu锚s',
      th: '喙勦笚喔?,
      vi: 'Ti岷縩g Vi峄噒',
      ar: '丕賱毓乇亘賷丞',
      id: 'Bahasa Indonesia',
      tr: 'T眉rk莽e',
    }

    const SOURCE_LANGS = [
      'auto',
      'zh-CN',
      'zh-TW',
      'en',
      'ja',
      'ko',
      'fr',
      'de',
      'es',
      'ru',
      'it',
      'pt',
      'th',
      'vi',
      'ar',
      'id',
      'tr',
    ]
    const TARGET_LANGS = SOURCE_LANGS.slice(1)

    const EXAMPLES = [
      '銇撱倱銇仭銇€佷粖鏃ャ伅銇勩亜澶╂皸銇с仚銇€?,
      '銇傘倞銇屻仺銇嗐仈銇栥亜銇俱仚銆傘伨銇熸槑鏃ャ亰浼氥亜銇椼伨銇椼倗銇嗐€?,
      '鞎堧厱頃橃劯鞖? 毵岆倶靹?氚橁皯鞀惦媹雼?',
      'Could you say that again a little slower, please?',
    ]

    function langName(code) {
      return LANG_NAMES[code] || code
    }

    function readPrefs() {
      try {
        const raw = window.localStorage.getItem(PREFS_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed && typeof parsed === 'object') return parsed
      } catch (err) {
        /* 闅愮妯″紡鎴栧瓨鍌ㄨ绂佺敤鏃跺拷鐣?*/
      }
      return {}
    }

    function writePrefs(next) {
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      } catch (err) {
        /* 蹇界暐鍐欏叆澶辫触 */
      }
    }

    function readHistory() {
      try {
        const raw = window.localStorage.getItem(HISTORY_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        if (Array.isArray(parsed)) {
          return parsed.filter((item) => item && typeof item.src === 'string' && typeof item.dst === 'string')
        }
      } catch (err) {
        /* 蹇界暐鎹熷潖鐨勫巻鍙茶褰?*/
      }
      return []
    }

    function writeHistory(list) {
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(list))
      } catch (err) {
        /* 蹇界暐鍐欏叆澶辫触 */
      }
    }

    // 涓?icon.svg 鍚屼竴鏋氭爣璁帮細姘旀场 + 鍙屽悜绠ご锛岀炕璇戝伐鍏风殑韬唤淇濇寔鍓嶅悗涓€鑷淬€?    const MARK_BUBBLE =
      'M10.4 6.4H25.6A5 5 0 0 1 30.6 11.4V18.8A5 5 0 0 1 25.6 23.8H16.8L11.6 28.2V23.8H10.4A5 5 0 0 1 5.4 18.8V11.4A5 5 0 0 1 10.4 6.4Z'
    const MARK_ARROWS = ['M12 12.2H23', 'M20.8 9.9L23.2 12.2L20.8 14.5', 'M24 17.8H13', 'M15.2 15.5L12.8 17.8L15.2 20.1']

    function markIcon(size) {
      return h(
        'svg',
        {
          viewBox: '0 0 36 36',
          width: size,
          height: size,
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block', flex: '0 0 auto' },
        },
        h('path', { key: 'bubble', d: MARK_BUBBLE, fill: '#2F6FE4' }),
        h(
          'g',
          { key: 'arrows', stroke: '#FFFFFF', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' },
          MARK_ARROWS.map((d, index) => h('path', { key: index, d })),
        ),
      )
    }

    function speakerIcon(size) {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.4,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        },
        h('path', { d: 'M3 6.2h2.1L8.2 3.6v8.8L5.1 9.8H3z', fill: 'currentColor', stroke: 'none' }),
        h('path', { d: 'M10.4 6.1a2.7 2.7 0 0 1 0 3.8M12.4 4.6a5 5 0 0 1 0 6.8' }),
      )
    }

    const STYLE = `
.dt-root{position:fixed;inset:0;z-index:9200;pointer-events:none;
  --dt-panel:var(--dsw-alias-bg-layer-2,#ffffff);
  --dt-pill:rgba(127,127,127,.10);
  --dt-line:var(--dsw-alias-border-l1,rgba(128,128,128,.26));
  --dt-line-strong:var(--dsw-alias-border-l2,rgba(128,128,128,.42));
  --dt-text:var(--dsw-alias-label-primary,#111111);
  --dt-dim:var(--dsw-alias-label-secondary,#666666);
  --dt-brand:var(--dsw-alias-brand-primary,#0f1115);
  --dt-err:var(--dsw-alias-state-error-primary,#d33d3d);
  --dt-focus:var(--dsw-alias-state-business-primary,#4176e6);
  --dt-fill:var(--dsw-alias-button-primary-fill,#2f6fe4);
  --dt-on-fill:var(--dsw-alias-label-primary-foreground,#ffffff);
  color:var(--dt-text);font-family:inherit;font-size:13px;line-height:1.55}
.dt-fab{position:fixed;right:22px;bottom:22px;height:40px;padding:0 14px 0 9px;border-radius:999px;
  display:inline-flex;align-items:center;gap:7px;cursor:pointer;pointer-events:auto;font-family:inherit;
  border:1px solid var(--dt-line-strong);background:var(--dt-panel);color:var(--dt-text);
  box-shadow:0 8px 24px rgba(0,0,0,.16);transition:transform .16s ease,box-shadow .16s ease}
.dt-fab:hover{transform:translateY(-1px);box-shadow:0 12px 30px rgba(0,0,0,.22)}
.dt-fab:active{transform:translateY(0)}
.dt-fab:focus-visible{outline:2px solid var(--dt-focus);outline-offset:3px}
.dt-fab-label{font-size:12.5px;font-weight:600;letter-spacing:.02em}
.dt-veil{position:fixed;inset:0;pointer-events:auto;background:var(--dsw-alias-bg-mask-1,rgba(9,11,15,.42));
  backdrop-filter:blur(2px);animation:dt-fade .14s ease}
.dt-modal{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);
  width:min(680px,calc(100vw - 48px));max-height:min(84vh,780px);
  display:flex;flex-direction:column;pointer-events:auto;overflow:hidden;
  background:var(--dt-panel);color:var(--dt-text);
  border:1px solid var(--dt-line-strong);border-radius:var(--dsw-radius-panel,16px);
  box-shadow:var(--dsw-elevation-prominent,0 32px 80px rgba(0,0,0,.34));
  animation:dt-rise .18s cubic-bezier(.2,.8,.25,1)}
.dt-head{display:flex;align-items:center;gap:10px;padding:14px 16px 12px;
  border-bottom:1px solid var(--dt-line)}
.dt-brand{width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;
  background:var(--dt-pill);flex:0 0 auto}
.dt-titles{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.dt-title{font-size:14px;font-weight:600;letter-spacing:.01em}
.dt-subtitle{font-size:11.5px;color:var(--dt-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dt-close{width:28px;height:28px;border-radius:8px;border:0;background:transparent;color:var(--dt-dim);
  font:inherit;font-size:15px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer}
.dt-close:hover{background:var(--dt-pill);color:var(--dt-text)}
.dt-close:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-body{padding:14px 16px 16px;overflow:auto;display:flex;flex-direction:column;gap:12px;min-height:0}
.dt-langs{display:flex;align-items:center;gap:8px}
.dt-select{flex:1;min-width:0;appearance:none;-webkit-appearance:none;border:1px solid var(--dt-line);
  background-color:var(--dt-panel);color:var(--dt-text);font:inherit;font-size:12.5px;border-radius:9px;
  padding:7px 26px 7px 10px;cursor:pointer;
  background-image:linear-gradient(45deg,transparent 50%,var(--dt-dim) 50%),linear-gradient(135deg,var(--dt-dim) 50%,transparent 50%);
  background-position:calc(100% - 15px) calc(50% + 1px),calc(100% - 10px) calc(50% + 1px);
  background-size:5px 5px,5px 5px;background-repeat:no-repeat}
.dt-select:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-swap{width:30px;height:30px;flex:0 0 auto;border-radius:9px;border:1px solid var(--dt-line);
  background:var(--dt-panel);color:var(--dt-dim);cursor:pointer;font:inherit;font-size:13px;
  display:flex;align-items:center;justify-content:center}
.dt-swap:hover:not(:disabled){color:var(--dt-text);border-color:var(--dt-line-strong)}
.dt-swap:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-swap:disabled{opacity:.45;cursor:not-allowed}
.dt-input{width:100%;box-sizing:border-box;resize:vertical;min-height:88px;max-height:220px;
  border:1px solid var(--dt-line);background:var(--dt-panel);color:var(--dt-text);border-radius:12px;
  padding:11px 36px 11px 12px;font:inherit;font-size:14px;line-height:1.6;outline:none}
.dt-inputwrap{position:relative;display:flex}
.dt-inputwrap .dt-input{flex:1}
.dt-inputclear{position:absolute;top:9px;right:9px;width:22px;height:22px;border:0;border-radius:6px;
  background:transparent;color:var(--dt-dim);cursor:pointer;font:inherit;font-size:11px;line-height:1;
  display:flex;align-items:center;justify-content:center}
.dt-inputclear:hover{background:var(--dt-pill);color:var(--dt-text)}
.dt-inputclear:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-input::placeholder{color:var(--dt-dim)}
.dt-input:focus-visible{border-color:var(--dt-focus);box-shadow:0 0 0 2px var(--dt-focus)}
.dt-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dt-hint{font-size:11px;color:var(--dt-dim);font-variant-numeric:tabular-nums}
.dt-seg{display:inline-flex;align-items:center;border:1px solid var(--dt-line);border-radius:9px;overflow:hidden}
.dt-segbtn{font-family:inherit;font-size:11.5px;padding:5px 10px;border:0;background:transparent;
  color:var(--dt-dim);cursor:pointer}
.dt-segbtn:hover{color:var(--dt-text)}
.dt-segbtn.on{background:var(--dt-pill);color:var(--dt-text);font-weight:600}
.dt-segbtn:focus-visible{outline:2px solid var(--dt-focus);outline-offset:-2px}
.dt-btn{border-radius:9px;border:1px solid var(--dt-line);background:var(--dt-panel);color:var(--dt-text);
  font:inherit;font-size:12.5px;padding:7px 14px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.dt-btn:hover:not(:disabled){border-color:var(--dt-line-strong)}
.dt-btn:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-btn:disabled{opacity:.6;cursor:progress}
.dt-primary{background:var(--dt-fill);border-color:transparent;color:var(--dt-on-fill);font-weight:600}
.dt-primary:hover:not(:disabled){background:var(--dt-fill);border-color:transparent;filter:brightness(.96)}
.dt-error{font-size:12px;color:var(--dt-err);background:var(--dt-pill);border:1px solid var(--dt-line);
  border-left:3px solid var(--dt-err);border-radius:8px;padding:8px 10px}
.dt-result{border:1px solid var(--dt-line);border-radius:12px;background:var(--dt-panel);overflow:hidden}
.dt-block{padding:12px 13px}
.dt-blockhead{display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap}
.dt-lang{font-size:10.5px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dt-dim)}
.dt-detect{font-size:10px;padding:1px 6px;border-radius:999px;border:1px solid var(--dt-line);color:var(--dt-dim)}
.dt-grow{flex:1}
.dt-mini{font-size:11px;padding:4px 8px;border-radius:7px;border:1px solid transparent;background:transparent;
  color:var(--dt-dim);cursor:pointer;display:inline-flex;align-items:center;gap:5px;font-family:inherit}
.dt-mini:hover{background:var(--dt-pill);color:var(--dt-text)}
.dt-mini:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-mini[data-busy="1"]{color:var(--dt-focus);font-weight:600}
.dt-src{margin:0;white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.7;color:var(--dt-text);text-align:start}
.dt-dst{margin:0;white-space:pre-wrap;word-break:break-word;font-size:16.5px;line-height:1.7;font-weight:500;text-align:start}
.dt-romaji{margin-top:8px;display:flex;gap:8px;align-items:baseline;padding:7px 9px;border-radius:8px;
  background:var(--dt-pill);border:1px dashed var(--dt-line);flex-wrap:wrap}
.dt-romaji-label{font-size:10px;letter-spacing:.06em;color:var(--dt-dim);flex:0 0 auto;text-transform:uppercase}
.dt-romaji-text{font-size:12.5px;font-style:italic;color:var(--dt-dim);word-break:break-word;text-align:start}
.dt-divide{height:1px;background:var(--dt-line)}
.dt-empty{display:flex;flex-direction:column;gap:8px;align-items:flex-start;padding:2px}
.dt-empty-title{font-size:11.5px;color:var(--dt-dim)}
.dt-chip{max-width:100%;text-align:start;font-family:inherit;font-size:12.5px;padding:7px 11px;border-radius:999px;
  border:1px solid var(--dt-line);background:var(--dt-panel);color:var(--dt-text);cursor:pointer;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dt-chip:hover{border-color:var(--dt-line-strong)}
.dt-chip:focus-visible{outline:2px solid var(--dt-focus);outline-offset:1px}
.dt-history{border-top:1px solid var(--dt-line);margin-top:2px;padding-top:10px;display:flex;flex-direction:column;gap:5px}
.dt-history-head{display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--dt-dim)}
.dt-hrow{display:flex;flex-direction:column;gap:1px;text-align:start;border:1px solid transparent;background:transparent;
  border-radius:8px;padding:6px 8px;cursor:pointer;font-family:inherit;color:var(--dt-text);max-width:100%}
.dt-hrow:hover{background:var(--dt-pill);border-color:var(--dt-line)}
.dt-hrow:focus-visible{outline:2px solid var(--dt-focus);outline-offset:-2px}
.dt-hsrc{font-size:11.5px;color:var(--dt-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dt-hdst{font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dt-foot{border-top:1px solid var(--dt-line);padding:9px 16px;font-size:10.5px;color:var(--dt-dim);line-height:1.45}
@keyframes dt-fade{from{opacity:0}to{opacity:1}}
@keyframes dt-rise{from{opacity:0;transform:translate(-50%,-48%) scale(.985)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@media (prefers-reduced-motion: reduce){.dt-veil,.dt-modal{animation:none}.dt-fab{transition:none}}
@media (max-width: 560px){
  .dt-modal{width:calc(100vw - 20px);max-height:88vh}
  .dt-fab{right:12px;bottom:74px}
  .dt-body{padding:12px}
}
`

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        let translate = null
        try {
          translate = ctx.locale.bind(NS)
        } catch (err) {
          translate = null
        }
        // 瀛楀吀娉ㄥ唽鏄敖鍔涜€屼负锛氭ā鍧楄鐑浛鎹㈡椂鍚屽悕鍛藉悕绌洪棿宸插瓨鍦ㄤ細鎶涢噸澶嶉敊璇紝
        // 姝ゆ椂娌跨敤涓婁竴浠ｆ敞鍐岀殑瀛楀吀锛岀晫闈㈡枃瀛椾粛鐒跺彲鐢ㄣ€?        try {
          ctx.effect(() => ctx.locale.register(NS, { zh: ZH, en: EN }), 'translate-tool: dictionaries')
        } catch (err) {
          /* 淇濈暀宸叉湁瀛楀吀 */
        }
        const t = (key) => {
          if (translate) {
            try {
              const value = translate(key)
              if (value && value !== key) return value
            } catch (err) {
              /* 钀藉埌鍐呯疆涓枃 */
            }
          }
          return ZH[key] || key
        }

        function Panel() {
          const [open, setOpen] = useState(false)
          const [text, setText] = useState('')
          const [from, setFrom] = useState(() => readPrefs().from || 'auto')
          const [to, setTo] = useState(() => readPrefs().to || 'zh-CN')
          const [slow, setSlow] = useState(() => readPrefs().slow === true)
          const [result, setResult] = useState(null)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [speaking, setSpeaking] = useState('')
          const [copied, setCopied] = useState('')
          const [history, setHistory] = useState(readHistory)
          const [composing, setComposing] = useState(false)

          const inputRef = useRef(null)
          const modalRef = useRef(null)
          const fabRef = useRef(null)
          const audioRef = useRef(null)
          const requestSeq = useRef(0)
          const abortRef = useRef(null)
          const lastKeyRef = useRef('')

          useEffect(() => {
            writePrefs({ from, to, slow })
          }, [from, to, slow])

          useEffect(() => {
            if (open && inputRef.current) inputRef.current.focus()
          }, [open])

          useEffect(() => {
            if (!copied) return undefined
            const timer = window.setTimeout(() => setCopied(''), 1600)
            return () => window.clearTimeout(timer)
          }, [copied])

          useEffect(
            () => () => {
              const audio = audioRef.current
              audioRef.current = null
              if (audio) {
                try {
                  audio.pause()
                } catch (err) {
                  /* 宸查噴鏀?*/
                }
              }
              if (abortRef.current) abortRef.current.abort()
            },
            [],
          )

          const stopAudio = useCallback(() => {
            const audio = audioRef.current
            audioRef.current = null
            if (audio) {
              try {
                audio.pause()
              } catch (err) {
                /* 宸查噴鏀?*/
              }
            }
            setSpeaking('')
          }, [])

          const speak = useCallback(
            (value, lang, slot) => {
              const content = String(value || '').trim()
              if (!content || !lang || lang === 'auto') return
              if (content.length > MAX_SPEECH_CHARS) {
                setError(t('errTooLongSpeech'))
                return
              }
              stopAudio()
              const url =
                API_TTS +
                '?lang=' +
                encodeURIComponent(lang) +
                '&slow=' +
                (slow ? '1' : '0') +
                '&text=' +
                encodeURIComponent(content)
              const audio = new Audio(url)
              audioRef.current = audio
              setSpeaking(slot)
              setError('')
              const finish = () => {
                if (audioRef.current !== audio) return
                audioRef.current = null
                setSpeaking('')
              }
              audio.addEventListener('ended', finish)
              audio.addEventListener('error', () => {
                if (audioRef.current !== audio) return
                finish()
                setError(t('errAudio'))
              })
              try {
                const playing = audio.play()
                if (playing && typeof playing.catch === 'function') {
                  playing.catch(() => {
                    if (audioRef.current !== audio) return
                    finish()
                    setError(t('errAudio'))
                  })
                }
              } catch (err) {
                finish()
                setError(t('errAudio'))
              }
            },
            [slow, stopAudio, t],
          )

          const describeFailure = useCallback(
            (status) => {
              if (status === 403) return t('errBlocked')
              if (status === 429) return t('errRate')
              if (status === 400) return t('errBadInput')
              return t('errNetwork')
            },
            [t],
          )

          const runTranslate = useCallback(
            async (sourceArg, fromArg, toArg) => {
              const source = String(sourceArg === undefined ? text : sourceArg).trim()
              if (!source) {
                setError(t('errEmpty'))
                return
              }
              if (source.length > MAX_TRANSLATE_CHARS) {
                setError(t('errBadInput'))
                return
              }
              const fromLang = fromArg || from
              const toLang = toArg || to
              lastKeyRef.current = fromLang + '|' + toLang + '|' + source
              const seq = requestSeq.current + 1
              requestSeq.current = seq
              if (abortRef.current) abortRef.current.abort()
              const controller = new AbortController()
              abortRef.current = controller
              setBusy(true)
              setError('')
              try {
                const response = await fetch(API_TRANSLATE, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ text: source, from: fromLang, to: toLang }),
                  signal: controller.signal,
                })
                if (seq !== requestSeq.current) return
                if (!response.ok) {
                  setError(describeFailure(response.status))
                  return
                }
                const data = await response.json().catch(() => null)
                if (seq !== requestSeq.current) return
                if (!data || data.ok === false) {
                  setError(describeFailure(response.status))
                  return
                }
                setResult(data)
                setHistory((previous) => {
                  const entry = {
                    src: source,
                    dst: data.translation,
                    from: data.source,
                    to: data.to,
                    at: Date.now(),
                  }
                  const next = [
                    entry,
                    ...previous.filter((item) => !(item.src === entry.src && item.to === entry.to)),
                  ].slice(0, HISTORY_LIMIT)
                  writeHistory(next)
                  return next
                })
              } catch (err) {
                if (seq !== requestSeq.current) return
                if (err && err.name === 'AbortError') return
                const message = err && err.message ? err.message : String(err)
                setError(/failed to fetch|networkerror|load failed/i.test(message) ? t('errNetwork') : message)
              } finally {
                if (seq === requestSeq.current) {
                  abortRef.current = null
                  setBusy(false)
                }
              }
            },
            [text, from, to, describeFailure, t],
          )

          const copyText = useCallback(
            async (value, slot) => {
              try {
                if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
                  throw new Error('clipboard unavailable')
                }
                await navigator.clipboard.writeText(value)
                setCopied(slot)
              } catch (err) {
                setError(t('errCopy'))
              }
            },
            [t],
          )

          const clearResult = useCallback(() => {
            setResult(null)
            stopAudio()
          }, [stopAudio])

          const swapLanguages = useCallback(() => {
            const detected = result && result.source && result.source !== 'auto' ? result.source : ''
            if (from === 'auto' && !detected) return
            const nextTo = from === 'auto' ? detected : from
            const nextFrom = to
            const translated = result && result.translation ? result.translation : ''
            setFrom(nextFrom)
            setTo(nextTo)
            setResult(null)
            stopAudio()
            if (translated) setText(translated)
          }, [from, to, result, stopAudio])

          const restore = useCallback(
            (entry) => {
              const sourceLang = entry.from || 'auto'
              setText(entry.src)
              setFrom(sourceLang)
              setTo(entry.to || 'zh-CN')
              runTranslate(entry.src, sourceLang, entry.to || 'zh-CN')
            },
            [runTranslate],
          )

          const close = useCallback(() => {
            stopAudio()
            setOpen(false)
          }, [stopAudio])

          // 浠讳綍鍏抽棴璺緞锛堥伄缃┿€佲湑銆丒sc銆佸伐鍏锋爮鍒囨崲锛夐兘鍋滄鎾斁銆?          useEffect(() => {
            if (!open) stopAudio()
          }, [open, stopAudio])

          useEffect(() => {
            if (!open) return undefined
            const onKeyDown = (event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                close()
                return
              }
              if (event.key !== 'Tab') return
              const root = modalRef.current
              if (!root) return
              const nodes = root.querySelectorAll(
                'button:not([disabled]), textarea, select, input, a[href], [tabindex]:not([tabindex="-1"])',
              )
              if (!nodes.length) return
              const first = nodes[0]
              const last = nodes[nodes.length - 1]
              const current = root.ownerDocument ? root.ownerDocument.activeElement : null
              if (event.shiftKey) {
                if (current === first || !root.contains(current)) {
                  event.preventDefault()
                  last.focus()
                }
              } else if (current === last || !root.contains(current)) {
                event.preventDefault()
                first.focus()
              }
            }
            window.addEventListener('keydown', onKeyDown, true)
            return () => {
              window.removeEventListener('keydown', onKeyDown, true)
              const fab = fabRef.current
              if (fab && typeof fab.focus === 'function') fab.focus()
            }
          }, [open, close])

          // 鑷姩缈昏瘧锛氱矘璐?鍒囪瑷€绔嬪嵆瑙﹀彂锛岄敭鐩樿緭鍏ュ仠椤?900ms 鍚庤Е鍙戙€?          useEffect(() => {
            if (!open || composing) return undefined
            const value = text.trim()
            if (!value) return undefined
            const key = from + '|' + to + '|' + value
            if (key === lastKeyRef.current) return undefined
            const timer = window.setTimeout(() => {
              runTranslate(value)
            }, 900)
            return () => window.clearTimeout(timer)
          }, [open, composing, text, from, to, runTranslate])

          const canSwap = from !== 'auto' || Boolean(result && result.source && result.source !== 'auto')
          const remaining = MAX_TRANSLATE_CHARS - text.length

          const langOptions = (codes) =>
            codes.map((code) =>
              h('option', { key: code, value: code }, code === 'auto' ? t('auto') : langName(code)),
            )

          const resultBlock = result
            ? h(
                'div',
                { className: 'dt-result', role: 'status', 'aria-live': 'polite' },
                h(
                  'div',
                  { className: 'dt-block' },
                  h(
                    'div',
                    { className: 'dt-blockhead' },
                    h('span', { className: 'dt-lang' }, langName(result.source)),
                    result.detected ? h('span', { className: 'dt-detect' }, t('detected')) : null,
                    h('span', { className: 'dt-grow' }),
                    h(
                      'button',
                      {
                        className: 'dt-mini',
                        type: 'button',
                        title: t('speak'),
                        'aria-label': t('speak'),
                        'data-busy': speaking === 'src' ? '1' : '0',
                        onClick: () => speak(result.sourceText, result.source, 'src'),
                      },
                      speakerIcon(13),
                      h('span', null, speaking === 'src' ? t('speaking') : t('speak')),
                    ),
                  ),
                  h('p', { className: 'dt-src', dir: 'auto' }, result.sourceText),
                  result.romanization
                    ? h(
                        'div',
                        { className: 'dt-romaji', dir: 'ltr' },
                        h('span', { className: 'dt-romaji-label' }, t('romanization')),
                        h('span', { className: 'dt-romaji-text', lang: 'ja-Latn' }, result.romanization),
                      )
                    : null,
                ),
                h('div', { className: 'dt-divide' }),
                h(
                  'div',
                  { className: 'dt-block' },
                  h(
                    'div',
                    { className: 'dt-blockhead' },
                    h('span', { className: 'dt-lang' }, langName(result.to)),
                    h('span', { className: 'dt-grow' }),
                    h(
                      'button',
                      {
                        className: 'dt-mini',
                        type: 'button',
                        title: t('speak'),
                        'aria-label': t('speak'),
                        'data-busy': speaking === 'dst' ? '1' : '0',
                        onClick: () => speak(result.translation, result.to, 'dst'),
                      },
                      speakerIcon(13),
                      h('span', null, speaking === 'dst' ? t('speaking') : t('speak')),
                    ),
                    h(
                      'button',
                      {
                        className: 'dt-mini',
                        type: 'button',
                        title: t('copy'),
                        'aria-label': t('copy'),
                        onClick: () => copyText(result.translation, 'dst'),
                      },
                      h('span', null, copied === 'dst' ? t('copied') : t('copy')),
                    ),
                  ),
                  h('p', { className: 'dt-dst', dir: 'auto' }, result.translation),
                  result.targetRomanization
                    ? h(
                        'div',
                        { className: 'dt-romaji', dir: 'ltr' },
                        h(
                          'span',
                          { className: 'dt-romaji-label' },
                          /^zh/i.test(result.to) ? t('pinyin') : t('romanization'),
                        ),
                        h('span', { className: 'dt-romaji-text' }, result.targetRomanization),
                      )
                    : null,
                ),
              )
            : null

          const emptyBlock =
            !result && !busy
              ? h(
                  'div',
                  { className: 'dt-empty' },
                  h('div', { className: 'dt-empty-title' }, t('examples')),
                  EXAMPLES.map((sentence) =>
                    h(
                      'button',
                      {
                        key: sentence,
                        className: 'dt-chip',
                        type: 'button',
                        title: sentence,
                        onClick: () => {
                          setText(sentence)
                          runTranslate(sentence)
                        },
                      },
                      sentence,
                    ),
                  ),
                )
              : null

          const historyBlock = history.length
            ? h(
                'div',
                { className: 'dt-history' },
                h(
                  'div',
                  { className: 'dt-history-head' },
                  h('span', null, t('history')),
                  h(
                    'button',
                    {
                      className: 'dt-mini',
                      type: 'button',
                      onClick: () => {
                        setHistory([])
                        writeHistory([])
                      },
                    },
                    t('historyClear'),
                  ),
                ),
                history.map((item) =>
                  h(
                    'button',
                    {
                      key: String(item.at || '') + item.src,
                      className: 'dt-hrow',
                      type: 'button',
                      title: item.src,
                      onClick: () => restore(item),
                    },
                    h('span', { className: 'dt-hsrc', dir: 'auto' }, item.src),
                    h('span', { className: 'dt-hdst', dir: 'auto' }, item.dst),
                  ),
                ),
              )
            : null

          const modal = open
            ? h(
                'div',
                {
                  key: 'modal',
                  id: 'dsh-translate-panel',
                  ref: modalRef,
                  className: 'dt-modal',
                  role: 'dialog',
                  'aria-modal': 'true',
                  'aria-label': t('title'),
                },
                h(
                  'div',
                  { className: 'dt-head' },
                  h('div', { className: 'dt-brand' }, markIcon(18)),
                  h(
                    'div',
                    { className: 'dt-titles' },
                    h('div', { className: 'dt-title' }, t('title')),
                    h('div', { className: 'dt-subtitle' }, t('subtitle')),
                  ),
                  h(
                    'button',
                    { className: 'dt-close', type: 'button', onClick: close, title: t('close'), 'aria-label': t('close') },
                    '鉁?,
                  ),
                ),
                h(
                  'div',
                  { className: 'dt-body' },
                  h(
                    'div',
                    { className: 'dt-langs' },
                    h(
                      'select',
                      {
                        className: 'dt-select',
                        value: from,
                        'aria-label': t('sourceLang'),
                        onChange: (event) => {
                          const value = event.target.value
                          setFrom(value)
                          const current = text.trim()
                          if (!current) {
                            clearResult()
                            return
                          }
                          setResult(null)
                          stopAudio()
                          runTranslate(current, value, to)
                        },
                      },
                      langOptions(SOURCE_LANGS),
                    ),
                    h(
                      'button',
                      {
                        className: 'dt-swap',
                        type: 'button',
                        onClick: swapLanguages,
                        disabled: !canSwap,
                        title: t('swap'),
                        'aria-label': t('swap'),
                      },
                      '鈬?,
                    ),
                    h(
                      'select',
                      {
                        className: 'dt-select',
                        value: to,
                        'aria-label': t('targetLang'),
                        onChange: (event) => {
                          const value = event.target.value
                          setTo(value)
                          const current = text.trim()
                          if (!current) {
                            clearResult()
                            return
                          }
                          setResult(null)
                          stopAudio()
                          runTranslate(current, from, value)
                        },
                      },
                      langOptions(TARGET_LANGS),
                    ),
                  ),
                  h(
                    'div',
                    { className: 'dt-inputwrap' },
                    h('textarea', {
                      ref: inputRef,
                      className: 'dt-input',
                      value: text,
                      maxLength: MAX_TRANSLATE_CHARS,
                      placeholder: t('placeholder'),
                      spellCheck: false,
                      dir: 'auto',
                      'aria-label': t('placeholder'),
                      onChange: (event) => {
                        const value = event.target.value
                        setText(value)
                        if (!value.trim()) {
                          setResult(null)
                          stopAudio()
                        }
                      },
                      onPaste: (event) => {
                        const pasted = event.clipboardData ? event.clipboardData.getData('text') : ''
                        if (!pasted || !pasted.trim()) return
                        event.preventDefault()
                        const value = pasted.slice(0, MAX_TRANSLATE_CHARS)
                        setText(value)
                        runTranslate(value)
                      },
                      onCompositionStart: () => setComposing(true),
                      onCompositionEnd: () => setComposing(false),
                      onKeyDown: (event) => {
                        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                          event.preventDefault()
                          runTranslate()
                        }
                      },
                    }),
                    text.trim()
                      ? h(
                          'button',
                          {
                            className: 'dt-inputclear',
                            type: 'button',
                            title: t('clearInput'),
                            'aria-label': t('clearInput'),
                            onClick: () => {
                              setText('')
                              clearResult()
                              setError('')
                              if (inputRef.current) inputRef.current.focus()
                            },
                          },
                          '鉁?,
                        )
                      : null,
                  ),
                  h(
                    'div',
                    { className: 'dt-toolbar' },
                    h(
                      'div',
                      { className: 'dt-seg', role: 'group', 'aria-label': t('speed') },
                      h(
                        'button',
                        {
                          className: 'dt-segbtn' + (slow ? '' : ' on'),
                          type: 'button',
                          'aria-pressed': slow ? 'false' : 'true',
                          onClick: () => setSlow(false),
                        },
                        t('normal'),
                      ),
                      h(
                        'button',
                        {
                          className: 'dt-segbtn' + (slow ? ' on' : ''),
                          type: 'button',
                          'aria-pressed': slow ? 'true' : 'false',
                          onClick: () => setSlow(true),
                        },
                        t('slow'),
                      ),
                    ),
                    h(
                      'span',
                      { className: 'dt-hint' },
                      remaining < MAX_TRANSLATE_CHARS - 2000 ? remaining + ' / ' + MAX_TRANSLATE_CHARS : 'Ctrl/鈱?+ Enter',
                    ),
                    h(
                      'button',
                      {
                        className: 'dt-btn dt-primary',
                        type: 'button',
                        onClick: () => runTranslate(),
                        disabled: busy,
                        'aria-busy': busy ? 'true' : 'false',
                      },
                      busy ? t('translating') : t('translate'),
                    ),
                  ),
                  error ? h('div', { className: 'dt-error', role: 'alert' }, error) : null,
                  resultBlock,
                  emptyBlock,
                  historyBlock,
                ),
                h('div', { className: 'dt-foot' }, t('footer')),
              )
            : null

          const veil = open ? h('div', { key: 'veil', className: 'dt-veil', onClick: close }) : null

          const fab = h(
            'button',
            {
              ref: fabRef,
              className: 'dt-fab',
              type: 'button',
              'aria-label': t('open'),
              'aria-expanded': open ? 'true' : 'false',
              'aria-controls': 'dsh-translate-panel',
              tabIndex: open ? -1 : 0,
              'aria-hidden': open ? 'true' : undefined,
              title: t('open'),
              onClick: () => {
                if (open) close()
                else setOpen(true)
              },
            },
            markIcon(18),
            h('span', { className: 'dt-fab-label' }, t('fabLabel')),
          )

          return h('div', { className: 'dt-root' }, h('style', null, STYLE), fab, veil, modal)
        }

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'translate-tool',
              order: 40,
              label: () => t('title'),
              locale: NS,
            },
            Panel,
          ),
        )
      },
    }
  },
})
