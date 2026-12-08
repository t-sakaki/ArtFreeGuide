/**
 * Five-language support (Japanese, English, French, Spanish, Chinese).
 *
 * The visitor's language decides three separate things: the words on screen
 * (this file), the language the guide is written in (the prompt sent by
 * `/api/chat`) and the voice used by the browser's speech engine. They are kept
 * in one place so adding a language is a matter of adding one dictionary.
 */

export const LOCALES = ['ja', 'en', 'fr', 'es', 'zh', 'it', 'de', 'pt', 'nl', 'pl', 'tr', 'sv', 'hu'] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'ja';

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export const LOCALE_MENU: { locale: Locale; flag: string; label: string }[] = [
  { locale: 'ja', flag: '🇯🇵', label: '日本語' },
  { locale: 'en', flag: '🇬🇧', label: 'English' },
  { locale: 'fr', flag: '🇫🇷', label: 'Français' },
  { locale: 'es', flag: '🇪🇸', label: 'Español' },
  { locale: 'zh', flag: '🇨🇳', label: '中文' },
  { locale: 'it', flag: '🇮🇹', label: 'Italiano' },
  { locale: 'de', flag: '🇩🇪', label: 'Deutsch' },
  { locale: 'pt', flag: '🇵🇹', label: 'Português' },
  { locale: 'nl', flag: '🇳🇱', label: 'Nederlands' },
  { locale: 'pl', flag: '🇵🇱', label: 'Polski' },
  { locale: 'tr', flag: '🇹🇷', label: 'Türkçe' },
  { locale: 'sv', flag: '🇸🇪', label: 'Svenska' },
  { locale: 'hu', flag: '🇭🇺', label: 'Magyar' },
];

/** BCP-47 tags handed to `SpeechSynthesisUtterance.lang`. */
export const SPEECH_LANG: Record<Locale, string> = {
  ja: 'ja-JP',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  zh: 'zh-CN',
  it: 'it-IT',
  de: 'de-DE',
  pt: 'pt-PT',
  nl: 'nl-NL',
  pl: 'pl-PL',
  tr: 'tr-TR',
  sv: 'sv-SE',
  hu: 'hu-HU',
};

/**
 * Default narration speed per language. Japanese TTS voices read slowly enough
 * that 1.5x feels natural; the English voices are already brisk, so they start
 * lower. The visitor's own choice, once made, always wins.
 */
export const DEFAULT_PLAYBACK_SPEED: Partial<Record<Locale, number>> = {
  ja: 1.5,
  en: 1.2,
  fr: 1.5,
  es: 1.5,
  zh: 1.5,
};

/**
 * How the guide is asked to write, in the language it must write in. Every
 * locale in `LOCALES` must have an entry — a missing one used to leak the string
 * "undefined" into the prompt. Read it through `outputLanguageInstruction()`,
 * never by direct index, so a future locale fails safe.
 */
export const OUTPUT_LANGUAGE_INSTRUCTION: Record<Locale, string> = {
  ja: 'すべてのテキストを日本語で書いてください。',
  en: 'Write every field in natural English. Do not use Japanese.',
  fr: 'Rédigez tous les champs en français naturel. N’utilisez pas le japonais.',
  es: 'Redacta todos los campos en español natural. No uses japonés.',
  zh: '请用自然的简体中文撰写所有字段，不要使用日语。',
  it: 'Scrivi tutti i campi in italiano naturale. Non usare il giapponese.',
  de: 'Schreibe alle Felder in natürlichem Deutsch. Verwende kein Japanisch.',
  pt: 'Escreva todos os campos em português natural. Não use japonês.',
  nl: 'Schrijf alle velden in natuurlijk Nederlands. Gebruik geen Japans.',
  pl: 'Napisz wszystkie pola naturalną polszczyzną. Nie używaj japońskiego.',
  tr: 'Tüm alanları doğal bir Türkçe ile yazın. Japonca kullanmayın.',
  sv: 'Skriv alla fält på naturlig svenska. Använd inte japanska.',
  hu: 'Írj minden mezőt természetes magyar nyelven. Ne használj japánt.',
};

/** English name of each locale, for a generic fallback instruction. */
const LOCALE_ENGLISH_NAME: Record<Locale, string> = {
  ja: 'Japanese',
  en: 'English',
  fr: 'French',
  es: 'Spanish',
  zh: 'Simplified Chinese',
  it: 'Italian',
  de: 'German',
  pt: 'Portuguese',
  nl: 'Dutch',
  pl: 'Polish',
  tr: 'Turkish',
  sv: 'Swedish',
  hu: 'Hungarian',
};

/**
 * The instruction that pins the output language. Always returns a usable
 * sentence: an unknown locale gets a generic instruction built from its English
 * name rather than `undefined`.
 */
export function outputLanguageInstruction(locale: string): string {
  if (isLocale(locale)) return OUTPUT_LANGUAGE_INSTRUCTION[locale];
  const name = LOCALE_ENGLISH_NAME[locale as Locale];
  return name
    ? `Write every field in natural ${name}. Do not use Japanese.`
    : OUTPUT_LANGUAGE_INSTRUCTION[DEFAULT_LOCALE];
}

/** Names of the sentence-splitting punctuation differ, so does the guide's voice. */
export interface UIStrings {
  htmlLang: string;
  /** What the browser tab says once the visitor's language is known. */
  documentTitle: string;
  tagline: string;
  hub: {
    tours: string;
    tourItems: (count: number) => string;
    singleWork: string;
    searchByName: string;
    openHistory: (count: number) => string;
    onTour: string;
    endTour: string;
    findNext: string;
  };
  form: {
    artworkLabel: string;
    artworkPlaceholder: string;
    artistLabel: string;
    artistPlaceholder: string;
    ready: string;
    maybe: string;
    generating: string;
    generate: string;
  };
  /** Reading the work off a photo or live camera instead of typing its name. */
  camera: {
    scan: string;
    scanning: string;
    fromCaption: string;
    fromArtwork: string;
    confirm: string;
    apply: string;
    dismiss: string;
    notFound: string;
    failed: string;
    tooLarge: string;
    liveButton?: string;
    photoButton?: string;
    modeAuto?: string;
    modeCaption?: string;
    modeArtwork?: string;
    liveGuideAuto?: string;
    liveGuideCaption?: string;
    liveGuideArtwork?: string;
    capture?: string;
    switchCamera?: string;
    closeCamera?: string;
    retake?: string;
    cameraUnsupported?: string;
    cameraDenied?: string;
    cameraError?: string;
    tryArtwork?: string;
    tryCaption?: string;
    lowConfidence?: string;
  };
  header: {
    /** The banner doubles as the way back to the entrance hall. */
    home: string;
    search: string;
    share: string;
    history: string;
    language: string;
    /** The one corner button everything else now lives behind. */
    menu: string;
    account: string;
    admin: string;
    /** Footer link to the privacy policy page. */
    privacy: string;
    /** Label for the "artwork of the day" section on the landing page. */
    today: string;
  };
  image: {
    loading: string;
    noImage: string;
    searchCommons: string;
    zoomHotspots: string;
    zoom: string;
    failed: string;
    shareHotspot: string;
    close: string;
    hotspotHint: string;
    noHotspots: string;
    /** Heading for the generated, marker-less list of things to look for. */
    highlightsTitle: string;
    /** Placeholder shown before a generated highlight is opened. */
    highlightsIntro: string;
  };
  tour: {
    prev: string;
    next: string;
    end: string;
    stopAuto: string;
    nextUp: (title: string, cue: string) => string;
    finished: (title: string) => string;
  };
  guide: {
    loading: string;
    busy: string;
    unavailable: string;
    parseError: string;
    deepDiveHeader: string;
  };
  ask: {
    placeholder: string;
    voice: string;
    thinking: string;
    submit: string;
    yourQuestion: string;
    failed: string;
    deepDiveLoading: string;
    deepDive: string;
  };
  feedback: {
    heart: string;
    report: string;
    reportPlaceholder: string;
    close: string;
    regenerating: string;
    regenerate: string;
    send: string;
    thanks: string;
    regenerateToast: string;
    /** The one-tap reasons a visitor can hand the curator instead of typing. */
    reasonPrompt: string;
    reasons: { id: string; label: string; instruction: string }[];
    reading: string;
    curatorReplied: string;
    noChange: string;
    pendingReview: string;
  };
  recommendations: string;
  /** The pgvector recommendation shelf (ForYouShelf). */
  shelf: {
    tasteTitle: string;
    tasteSubtitle: string;
    blendSubtitle: string;
    artworkTitle: string;
    artworkSubtitle: string;
    listened: (count: number) => string;
    credit: string;
  };
  player: {
    position: string;
    speed: string;
    prevWork: string;
    backSentence: string;
    forwardSentence: string;
    nextWork: string;
    playHere: string;
  };
  /** The bubbles that walk a first-time visitor through the buttons. */
  hints: {
    artwork: string;
    hotspot: string;
    deepDive: string;
    ask: string;
    language: string;
    dismiss: string;
    restart: string;
  };
  history: {
    title: string;
    empty: string;
    unknownArtist: string;
    clearConfirm: string;
    clear: string;
  };
  share: {
    hotspot: (artwork: string, hotspot: string) => string;
    guide: string;
    menuOpened: string;
    copied: string;
    copyFailed: string;
  };
  loadingSteps: string[];
  /** Shown when the browser has no working voice and the guide only scrolls. */
  voiceUnavailable: string;
}

const ja: UIStrings = {
  htmlLang: 'ja',
  documentTitle: 'ArtFreeGuide | 聴くほど賢くなるAI美術館音声ガイド',
  tagline: 'AIキュレーターが贈る、あなたのための特別な音声ガイド。美術作品をもっと深く、もっと身近に。',
  hub: {
    tours: 'テーマで巡るツアー',
    tourItems: count => `全${count}作品・自動で次へ`,
    singleWork: '1作品だけ聴く',
    searchByName: '名前で探す',
    openHistory: count => `閲覧履歴を見る (${count})`,
    onTour: 'ツアー中',
    endTour: '終了する',
    findNext: 'つぎに聴くものをさがす',
  },
  form: {
    artworkLabel: '作品名',
    artworkPlaceholder: '例: ひまわり、モナ・リザ',
    artistLabel: '作者名',
    artistPlaceholder: '例: ゴッホ、ダ・ヴィンチ',
    ready: 'すぐ聴ける',
    maybe: 'もしかして',
    generating: 'AIキュレーターが分析中...',
    generate: '音声ガイドを生成',
  },
  camera: {
    scan: '📷 写真から探す（作品表示・作品）',
    scanning: '写真から読み取り中...',
    fromCaption: '作品表示（題箋）から読み取りました',
    fromArtwork: '作品そのものから推定しました。違っていたら直してください',
    confirm: 'この作品でよろしいですか？',
    apply: 'この内容で生成',
    dismiss: '手入力に戻る',
    notFound: '作品を読み取れませんでした。作品表示を大きく写すか、モードを切り替えてお試しください。',
    failed: '読み取りに失敗しました。手入力で探してください。',
    tooLarge: '画像が大きすぎます。別の写真でお試しください。',
    liveButton: '📷 ライブカメラ',
    photoButton: '🖼️ 写真を選ぶ',
    modeAuto: '自動',
    modeCaption: '作品表示',
    modeArtwork: '作品',
    liveGuideAuto: '作品表示（題箋）または作品を枠内に写してください',
    liveGuideCaption: '作品表示（題箋・キャプション）を枠内に大きく写してください',
    liveGuideArtwork: '作品全体が枠内に収まるように写してください',
    capture: '撮影して検索',
    switchCamera: 'カメラ切替',
    closeCamera: '閉じる',
    retake: '撮り直す',
    cameraUnsupported: 'このブラウザではライブカメラを利用できません。「写真を選ぶ」から撮影・選択してください。',
    cameraDenied: 'カメラの許可が得られませんでした。ブラウザ設定を確認するか、「写真を選ぶ」をお使いください。',
    cameraError: 'カメラを起動できませんでした。「写真を選ぶ」から撮影・選択してください。',
    tryArtwork: '作品そのもので再検索',
    tryCaption: '作品表示として再検索',
    lowConfidence: '確信度が低いため、作品名と作者を確認してください',
  },
  header: {
    home: 'トップにもどる',
    search: 'さがす',
    share: 'この解説を共有',
    history: '履歴',
    language: '言語を切り替える',
    menu: 'メニュー',
    account: 'アカウント',
    admin: '承認キュー',
    privacy: 'プライバシーポリシー',
    today: '今日の一枚',
  },
  image: {
    loading: '画像を読み込み中...',
    zoomHotspots: '🔍 見どころを拡大',
    zoom: '🔍 拡大',
    failed: '作品画像を取得できませんでした',
    noImage: '画像なし',
    searchCommons: 'Wikimedia Commons で画像を探す',
    shareHotspot: 'この見どころを共有',
    close: '閉じる',
    hotspotHint: '見どころをタップすると、その部分を拡大して解説します。',
    noHotspots: 'この作品にはまだ見どころの登録がありません。',
    highlightsTitle: '見どころ',
    highlightsIntro: '項目をタップすると解説を表示します。',
  },
  tour: {
    prev: '前へ',
    next: '次へ',
    end: '終了',
    stopAuto: '自動再生を止める',
    nextUp: (title, cue) => `次は「${title}」— ${cue}`,
    finished: title => `「${title}」はこれで終わりです。お疲れさまでした`,
  },
  guide: {
    loading: '解説を読み込み中...',
    busy: '現在、大変混雑しているため音声ガイドを生成できません。しばらく時間をおいてから再度お試しください。',
    unavailable: '現在、音声ガイドサービスをご利用いただけません。しばらく時間をおいてから再度お試しください。',
    parseError: '音声ガイドの解析中にエラーが発生しました。もう一度生成をお試しください。',
    deepDiveHeader: 'ディープな深掘りエピソードへようこそ',
  },
  ask: {
    placeholder: 'この作品について質問する',
    voice: '声で質問する',
    thinking: '考え中…',
    submit: '聞く',
    yourQuestion: 'あなたの質問:',
    failed: '回答を生成できませんでした。少し時間をおいてお試しください',
    deepDiveLoading: '探究中…',
    deepDive: '🔍 裏話・エピソード',
  },
  feedback: {
    heart: 'この解説にハートを送る',
    report: '気になる点',
    reportPlaceholder: '気になった点や不具合（例: 事実が違う、読み上げが不自然、画像が別の作品）',
    close: '閉じる',
    regenerating: '作り直し中…',
    regenerate: '🔄 解説を作り直す',
    send: '送信する',
    thanks: 'ご報告ありがとうございます',
    regenerateToast: '解説を作り直しています…',
    reasonPrompt: '気になる点を選ぶと、AIがその理由に沿って直します',
    reasons: [
      { id: 'wrong', label: '事実が違う', instruction: '前回の解説には事実の誤りがあると指摘されました。不確かな内容は断定せず、確かなことだけを述べてください。' },
      { id: 'long', label: '長すぎる', instruction: '前回の解説は長すぎると指摘されました。要点を絞り、冗長な繰り返しを削ってください。' },
      { id: 'hard', label: '難しい', instruction: '前回の解説は専門的で難しいと指摘されました。専門用語には短い言い換えを添え、平易な言葉で語ってください。' },
      { id: 'boring', label: '退屈', instruction: '前回の解説は退屈だと指摘されました。逸話や制作の背景を具体的に語り、聴き手を引き込んでください。' },
      { id: 'narration', label: '読み上げが不自然', instruction: '前回の解説は読み上げに向かないと指摘されました。記号や括弧を避け、声に出して自然な一文の長さにしてください。' },
    ],
    reading: 'AIキュレーターが指摘を読んでいます…',
    curatorReplied: 'AIキュレーターの回答',
    noChange: 'AIが確認しましたが、この指摘で直すべき点は見つかりませんでした。解説を作り直すこともできます。',
    pendingReview: 'この修正案は確認のうえ、次の来訪者の解説に反映されます。',
  },
  recommendations: '💡 次におすすめの作品',
  shelf: {
    tasteTitle: '✨ あなたのために',
    tasteSubtitle: 'これまで聴いた作品の嗜好ベクトルから選びました',
    blendSubtitle: 'いま聴いている作品と、あなたの好みを掛け合わせた候補です',
    artworkTitle: '🎨 この作品に近い',
    artworkSubtitle: '聴くほどあなたの好みを学習し、この並びが変わります',
    listened: count => `${count}作品を聴取`,
    credit: 'Supabase pgvector · コサイン類似度',
  },
  player: {
    position: '音声ガイドの再生位置',
    speed: '再生速度を変更',
    prevWork: '前作品',
    backSentence: '1文戻る',
    forwardSentence: '1文進む',
    nextWork: '次作品',
    playHere: '🎧 ここから再生',
  },
  hints: {
    artwork: '作品名を入れてみてください',
    hotspot: '絵の上の光る点が「見どころ」です',
    deepDive: 'もっと知りたければ、裏話もあります',
    ask: '疑問はその場で訊けます。答えは解説に残ります',
    language: '5言語で聴けます',
    dismiss: '案内を閉じる',
    restart: '操作ガイドをもう一度',
  },
  history: {
    title: '閲覧履歴',
    empty: '履歴はありません。ガイドを生成するとここに保存されます。',
    unknownArtist: '作者不明',
    clearConfirm: '閲覧履歴をすべて消去しますか？',
    clear: '履歴をクリア',
  },
  share: {
    hotspot: (artwork, hotspot) => `「${artwork}」の見どころ「${hotspot}」を聴いてみて！`,
    guide: 'この作品のAI音声ガイドを聴いてみて！',
    menuOpened: '共有メニューを起動しました',
    copied: '共有URLをクリップボードにコピーしました！',
    copyFailed: 'コピーに失敗しました',
  },
  voiceUnavailable: 'この端末では音声を再生できないため、テキストだけが読むペースで進みます。',
  loadingSteps: [
    '作品の資料を探しています...',
    '時代背景を読み解いています...',
    '画家の人生をたどっています...',
    '見どころを整理しています...',
    '音声ガイドの原稿を書いています...',
  ],
};

const en: UIStrings = {
  htmlLang: 'en',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or artwork)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the artwork itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or try switching mode.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
    liveButton: '📷 Live camera',
    photoButton: '🖼️ Choose photo',
    modeAuto: 'Auto',
    modeCaption: 'Wall label',
    modeArtwork: 'Artwork',
    liveGuideAuto: 'Frame the wall label or the artwork',
    liveGuideCaption: 'Fill the frame with the wall label text',
    liveGuideArtwork: 'Fit the whole artwork inside the frame',
    capture: 'Capture & identify',
    switchCamera: 'Switch camera',
    closeCamera: 'Close',
    retake: 'Retake',
    cameraUnsupported: 'Live camera is not available in this browser. Use "Choose photo" instead.',
    cameraDenied: 'Camera access was denied. Check browser permissions or use "Choose photo".',
    cameraError: 'Could not start the camera. Use "Choose photo" instead.',
    tryArtwork: 'Try as artwork',
    tryCaption: 'Try as wall label',
    lowConfidence: 'Low confidence — please double-check the title and artist',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Today's Artwork",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const fr: UIStrings = {
  htmlLang: 'fr',
  documentTitle: 'ArtFreeGuide | L’audioguide IA qui s’enrichit à chaque écoute',
  tagline: 'Un audioguide personnel écrit pour vous par un conservateur IA. L’art, de plus près.',
  hub: {
    tours: 'Parcours thématiques',
    tourItems: count => `${count} œuvres · enchaînement automatique`,
    singleWork: 'Une seule œuvre',
    searchByName: 'Rechercher par nom',
    openHistory: count => `Historique d’écoute (${count})`,
    onTour: 'Parcours en cours',
    endTour: 'Terminer',
    findNext: 'Trouver la prochaine écoute',
  },
  form: {
    artworkLabel: 'Œuvre',
    artworkPlaceholder: 'ex. Les Tournesols, La Joconde',
    artistLabel: 'Artiste',
    artistPlaceholder: 'ex. Van Gogh, De Vinci',
    ready: 'Prêt à écouter',
    maybe: 'Peut-être',
    generating: 'Le conservateur IA cherche...',
    generate: 'Créer l’audioguide',
  },
  camera: {
    scan: '📷 Trouver à partir d’une photo (cartel ou œuvre)',
    scanning: 'Lecture de la photo...',
    fromCaption: 'Lu sur le cartel',
    fromArtwork: 'Reconnu d’après l’œuvre elle-même. Corrigez si nécessaire',
    confirm: 'Est-ce bien cette œuvre ?',
    apply: 'Utiliser et créer le guide',
    dismiss: 'Saisir moi-même',
    notFound: 'Rien n’a pu être lu sur la photo. Cadrez le cartel de plus près ou changez de mode.',
    failed: 'La photo n’a pas pu être lue. Saisissez le titre à la main.',
    tooLarge: 'Cette image est trop lourde. Essayez une autre photo.',
    liveButton: '📷 Caméra en direct',
    photoButton: '🖼️ Choisir une photo',
    modeAuto: 'Auto',
    modeCaption: 'Cartel',
    modeArtwork: 'Œuvre',
    liveGuideAuto: 'Cadrez le cartel ou l’œuvre',
    liveGuideCaption: 'Cadrez le texte du cartel en gros plan',
    liveGuideArtwork: 'Cadrez l’ensemble de l’œuvre',
    capture: 'Prendre et identifier',
    switchCamera: 'Changer de caméra',
    closeCamera: 'Fermer',
    retake: 'Reprendre',
    cameraUnsupported: 'La caméra en direct n’est pas disponible sur ce navigateur. Utilisez « Choisir une photo ».',
    cameraDenied: 'Accès à la caméra refusé. Vérifiez les permissions ou utilisez « Choisir une photo ».',
    cameraError: 'Impossible de démarrer la caméra. Utilisez « Choisir une photo ».',
    tryArtwork: 'Essayer comme œuvre',
    tryCaption: 'Essayer comme cartel',
    lowConfidence: 'Confiance faible — vérifiez le titre et l’artiste',
  },
  header: {
    home: 'Retour à l’accueil',
    search: 'Explorer',
    share: 'Partager ce guide',
    history: 'Historique',
    language: 'Changer de langue',
    menu: 'Menu',
    account: 'Compte',
    admin: 'File de validation',
    privacy: 'Politique de confidentialité',
    today: 'Œuvre du jour',
  },
  image: {
    loading: 'Chargement de l’image...',
    zoomHotspots: '🔍 Zoomer sur les détails',
    zoom: '🔍 Zoomer',
    failed: 'Impossible de charger l’image',
    noImage: 'Sans image',
    searchCommons: 'Chercher une image sur Wikimedia Commons',
    shareHotspot: 'Partager ce détail',
    close: 'Fermer',
    hotspotHint: 'Touchez un détail signalé pour l’agrandir et l’écouter.',
    noHotspots: 'Aucun détail n’est encore repéré pour cette œuvre.',
    highlightsTitle: 'À observer',
    highlightsIntro: 'Touchez un point pour le découvrir.',
  },
  tour: {
    prev: 'Précédent',
    next: 'Suivant',
    end: 'Terminer',
    stopAuto: 'Arrêter l’enchaînement',
    nextUp: (title, cue) => `Ensuite : « ${title} » — ${cue}`,
    finished: title => `C’était la dernière œuvre de « ${title} ». Merci de votre écoute.`,
  },
  guide: {
    loading: 'Chargement du commentaire...',
    busy: 'Le service est très sollicité en ce moment. Réessayez dans un instant.',
    unavailable: 'Le service d’audioguide est indisponible. Réessayez dans un instant.',
    parseError: 'Une erreur est survenue à la lecture du guide. Relancez la génération.',
    deepDiveHeader: 'Bienvenue dans les coulisses',
  },
  ask: {
    placeholder: 'Posez une question sur cette œuvre',
    voice: 'Poser la question à voix haute',
    thinking: 'Réflexion…',
    submit: 'Demander',
    yourQuestion: 'Votre question :',
    failed: 'La réponse n’a pas pu être générée. Réessayez dans un instant.',
    deepDiveLoading: 'Exploration…',
    deepDive: '🔍 Coulisses et anecdotes',
  },
  feedback: {
    heart: 'Envoyer un cœur à ce guide',
    report: 'Signaler',
    reportPlaceholder: 'Qu’est-ce qui ne va pas ? (fait erroné, lecture étrange, mauvaise image)',
    close: 'Fermer',
    regenerating: 'Réécriture…',
    regenerate: '🔄 Réécrire ce commentaire',
    send: 'Envoyer',
    thanks: 'Merci pour votre signalement',
    regenerateToast: 'Réécriture du commentaire…',
    reasonPrompt: 'Choisissez ce qui vous a gêné : l’IA réécrira en conséquence',
    reasons: [
      { id: 'wrong', label: 'Fait erroné', instruction: 'Le commentaire précédent contiendrait une erreur factuelle. N’affirmez que ce qui est certain.' },
      { id: 'long', label: 'Trop long', instruction: 'Le commentaire précédent a été jugé trop long. Gardez l’essentiel et supprimez les répétitions.' },
      { id: 'hard', label: 'Trop difficile', instruction: 'Le commentaire précédent a été jugé trop technique. Expliquez chaque terme spécialisé et parlez simplement.' },
      { id: 'boring', label: 'Ennuyeux', instruction: 'Le commentaire précédent a été jugé ennuyeux. Racontez des anecdotes concrètes et l’histoire de l’œuvre.' },
      { id: 'narration', label: 'Lecture étrange', instruction: 'Le commentaire précédent se lit mal à voix haute. Évitez les symboles et gardez des phrases courtes.' },
    ],
    reading: 'Le conservateur IA lit votre signalement…',
    curatorReplied: 'Réponse du conservateur IA',
    noChange: 'L’IA a lu votre signalement sans trouver de correction à faire. Vous pouvez tout de même faire réécrire le commentaire.',
    pendingReview: 'Cette correction sera transmise aux prochains visiteurs après vérification.',
  },
  recommendations: '💡 À écouter ensuite',
  shelf: {
    tasteTitle: '✨ Choisi pour vous',
    tasteSubtitle: 'Sélection issue du vecteur de goûts formé par vos écoutes',
    blendSubtitle: 'Vos goûts croisés avec l’œuvre que vous écoutez',
    artworkTitle: '🎨 Proche de cette œuvre',
    artworkSubtitle: 'Plus vous écoutez, plus cette sélection apprend vos goûts',
    listened: count => (count === 1 ? '1 œuvre écoutée' : `${count} œuvres écoutées`),
    credit: 'Supabase pgvector · similarité cosinus',
  },
  player: {
    position: 'Position de lecture',
    speed: 'Changer la vitesse',
    prevWork: 'Précédent',
    backSentence: 'Reculer',
    forwardSentence: 'Avancer',
    nextWork: 'Suivant',
    playHere: '🎧 Écouter ici',
  },
  hints: {
    artwork: 'Saisissez le titre d’une œuvre',
    hotspot: 'Les points dorés sont les détails à regarder',
    deepDive: 'Envie de plus ? Il y a aussi les coulisses',
    ask: 'Posez vos questions — la réponse reste dans le guide',
    language: 'Écoutez en cinq langues',
    dismiss: 'Fermer l’astuce',
    restart: 'Revoir la visite guidée',
  },
  history: {
    title: 'Historique d’écoute',
    empty: 'Rien pour l’instant. Les guides créés apparaîtront ici.',
    unknownArtist: 'Artiste inconnu',
    clearConfirm: 'Effacer tout l’historique d’écoute ?',
    clear: 'Effacer l’historique',
  },
  share: {
    hotspot: (artwork, hotspot) => `Écoutez « ${hotspot} » dans ${artwork} !`,
    guide: 'Écoutez l’audioguide IA de cette œuvre !',
    menuOpened: 'Menu de partage ouvert',
    copied: 'Lien copié dans le presse-papiers !',
    copyFailed: 'Échec de la copie',
  },
  voiceUnavailable:
    "Ce navigateur ne dispose d'aucune voix de synthèse : le texte défile au rythme de la lecture, sans audio.",
  loadingSteps: [
    'Recherche de documentation sur l’œuvre...',
    'Lecture du contexte historique...',
    'Sur les traces de la vie de l’artiste...',
    'Repérage des détails à observer...',
    'Rédaction de votre audioguide...',
  ],
};

const zh: UIStrings = {
  htmlLang: 'zh',
  documentTitle: 'ArtFreeGuide | 越听越聪明的 AI 美术馆语音导览',
  tagline: 'AI 策展人为你写的专属语音导览，让艺术更近一点。',
  hub: {
    tours: '主题导览路线',
    tourItems: count => `共 ${count} 件 · 自动播放下一件`,
    singleWork: '只听一件作品',
    searchByName: '按名称搜索',
    openHistory: count => `收听记录（${count}）`,
    onTour: '导览中',
    endTour: '结束导览',
    findNext: '找找接下来听什么',
  },
  form: {
    artworkLabel: '作品名称',
    artworkPlaceholder: '例：向日葵、蒙娜丽莎',
    artistLabel: '作者',
    artistPlaceholder: '例：梵高、达·芬奇',
    ready: '可立即收听',
    maybe: '你是否想找',
    generating: 'AI 策展人正在查阅...',
    generate: '生成语音导览',
  },
  camera: {
    scan: '📷 用照片查找（说明牌或作品）',
    scanning: '正在识别照片...',
    fromCaption: '来自说明牌的识别结果',
    fromArtwork: '根据作品本身推测，如有出入请修改',
    confirm: '是这件作品吗？',
    apply: '用这些信息生成',
    dismiss: '手动输入',
    notFound: '未能识别照片内容。请把说明牌拍大一些，或切换识别模式。',
    failed: '识别失败，请手动输入作品名称。',
    tooLarge: '图片过大，请换一张照片。',
    liveButton: '📷 实时相机',
    photoButton: '🖼️ 选择照片',
    modeAuto: '自动',
    modeCaption: '说明牌',
    modeArtwork: '作品',
    liveGuideAuto: '将说明牌或作品对准框内',
    liveGuideCaption: '请将说明牌文字放大对准框内',
    liveGuideArtwork: '请将整件作品收入框内',
    capture: '拍照并识别',
    switchCamera: '切换镜头',
    closeCamera: '关闭',
    retake: '重拍',
    cameraUnsupported: '当前浏览器不支持实时相机，请使用“选择照片”。',
    cameraDenied: '未获得相机权限，请检查浏览器设置或使用“选择照片”。',
    cameraError: '无法启动相机，请使用“选择照片”。',
    tryArtwork: '按作品本身重试',
    tryCaption: '按说明牌重试',
    lowConfidence: '置信度较低，请核对作品名和作者',
  },
  header: {
    home: '返回首页',
    search: '浏览',
    share: '分享这段导览',
    history: '记录',
    language: '切换语言',
    menu: '菜单',
    account: '账户',
    admin: '审核队列',
    privacy: '隐私政策',
    today: '今日作品',
  },
  image: {
    loading: '正在加载图片...',
    zoomHotspots: '🔍 放大看点',
    zoom: '🔍 放大',
    failed: '无法获取作品图片',
    noImage: '暂无图片',
    searchCommons: '在 Wikimedia Commons 上查找图片',
    shareHotspot: '分享这个看点',
    close: '关闭',
    hotspotHint: '点击标记的看点，即可放大并听讲解。',
    noHotspots: '这件作品还没有登记看点。',
    highlightsTitle: '看点',
    highlightsIntro: '点击条目查看讲解。',
  },
  tour: {
    prev: '上一件',
    next: '下一件',
    end: '结束',
    stopAuto: '停止自动播放',
    nextUp: (title, cue) => `接下来：《${title}》— ${cue}`,
    finished: title => `《${title}》到此结束，感谢收听。`,
  },
  guide: {
    loading: '正在加载讲解...',
    busy: '当前访问量过大，暂时无法生成语音导览，请稍后再试。',
    unavailable: '语音导览服务暂时不可用，请稍后再试。',
    parseError: '解析语音导览时出错，请重新生成。',
    deepDiveHeader: '欢迎进入幕后故事',
  },
  ask: {
    placeholder: '就这件作品提问',
    voice: '用语音提问',
    thinking: '思考中…',
    submit: '提问',
    yourQuestion: '你的问题：',
    failed: '未能生成回答，请稍后再试。',
    deepDiveLoading: '挖掘中…',
    deepDive: '🔍 幕后故事',
  },
  feedback: {
    heart: '为这段讲解点心',
    report: '反馈问题',
    reportPlaceholder: '哪里不对？（例如：事实有误、朗读不自然、图片不符）',
    close: '关闭',
    regenerating: '重写中…',
    regenerate: '🔄 重新生成讲解',
    send: '发送',
    thanks: '感谢你的反馈',
    regenerateToast: '正在重新生成讲解…',
    reasonPrompt: '选择你在意的地方，AI 会据此重写',
    reasons: [
      { id: 'wrong', label: '事实有误', instruction: '此前的讲解被指出存在事实错误。只讲确定的内容，不要断言不确定的说法。' },
      { id: 'long', label: '太长', instruction: '此前的讲解被指出太长。保留要点，删去重复。' },
      { id: 'hard', label: '太难懂', instruction: '此前的讲解被指出过于专业。为专业术语加上简短解释，用平实的语言讲述。' },
      { id: 'boring', label: '枯燥', instruction: '此前的讲解被指出枯燥。多讲具体的轶事与创作背景，吸引听众。' },
      { id: 'narration', label: '朗读不自然', instruction: '此前的讲解被指出不适合朗读。避免符号与括号，使用便于朗读的短句。' },
    ],
    reading: 'AI 讲解员正在阅读你的反馈…',
    curatorReplied: 'AI 讲解员的回应',
    noChange: 'AI 已阅读你的反馈，但没有找到需要修改的地方。你仍然可以重新生成讲解。',
    pendingReview: '该修改经确认后会呈现给下一位访客。',
  },
  recommendations: '💡 接下来推荐',
  shelf: {
    tasteTitle: '✨ 为你精选',
    tasteSubtitle: '根据你已收听作品形成的偏好向量挑选',
    blendSubtitle: '结合当前作品与你的偏好推荐',
    artworkTitle: '🎨 与这件作品相近',
    artworkSubtitle: '听得越多，这个推荐就越贴近你的喜好',
    listened: count => `已收听 ${count} 件作品`,
    credit: 'Supabase pgvector · 余弦相似度',
  },
  player: {
    position: '播放进度',
    speed: '调整语速',
    prevWork: '上一件',
    backSentence: '退一句',
    forwardSentence: '进一句',
    nextWork: '下一件',
    playHere: '🎧 从这里播放',
  },
  hints: {
    artwork: '试着输入一件作品的名称',
    hotspot: '画面上发光的圆点就是看点',
    deepDive: '想了解更多？还有幕后故事',
    ask: '随时提问，答案会留在解说里',
    language: '支持五种语言收听',
    dismiss: '关闭提示',
    restart: '再看一次操作引导',
  },
  history: {
    title: '收听记录',
    empty: '还没有记录。生成导览后会保存在这里。',
    unknownArtist: '作者不详',
    clearConfirm: '要清除全部收听记录吗？',
    clear: '清除记录',
  },
  share: {
    hotspot: (artwork, hotspot) => `来听听《${artwork}》里的「${hotspot}」！`,
    guide: '来听听这件作品的 AI 语音导览！',
    menuOpened: '已打开分享菜单',
    copied: '链接已复制到剪贴板！',
    copyFailed: '复制失败',
  },
  voiceUnavailable: '此浏览器没有可用的语音，因此文本将按阅读速度推进，不播放音频。',
  loadingSteps: [
    '正在查找作品资料...',
    '正在梳理时代背景...',
    '正在追溯画家的一生...',
    '正在整理看点...',
    '正在撰写语音导览稿...',
  ],
};

const es: UIStrings = {
  htmlLang: 'es',
  documentTitle: 'ArtFreeGuide | La audioguía con IA que aprende mientras escuchas',
  tagline:
    'Una audioguía personal escrita para ti por un conservador con IA. El arte, más cerca y más hondo.',
  hub: {
    tours: 'Recorridos temáticos',
    tourItems: count => `${count} obras · avanza solo`,
    singleWork: 'Solo una obra',
    searchByName: 'Buscar por nombre',
    openHistory: count => `Historial de escucha (${count})`,
    onTour: 'En recorrido',
    endTour: 'Terminar',
    findNext: 'Buscar qué escuchar después',
  },
  form: {
    artworkLabel: 'Obra',
    artworkPlaceholder: 'p. ej. Los girasoles, La Gioconda',
    artistLabel: 'Artista',
    artistPlaceholder: 'p. ej. Van Gogh, Da Vinci',
    ready: 'Listo para escuchar',
    maybe: 'Quizás',
    generating: 'El conservador con IA está buscando...',
    generate: 'Crear la audioguía',
  },
  camera: {
    scan: '📷 Buscar con una foto (cartela u obra)',
    scanning: 'Leyendo la foto...',
    fromCaption: 'Leído en la cartela',
    fromArtwork: 'Reconocido por la propia obra. Corrígelo si no es correcto',
    confirm: '¿Es esta la obra que tienes delante?',
    apply: 'Usar esto y crear la guía',
    dismiss: 'Escribirlo yo',
    notFound: 'No se pudo leer nada en la foto. Acerca la cartela o cambia de modo.',
    failed: 'No se pudo leer la foto. Escribe el título a mano.',
    tooLarge: 'La imagen es demasiado grande. Prueba con otra foto.',
    liveButton: '📷 Cámara en vivo',
    photoButton: '🖼️ Elegir foto',
    modeAuto: 'Auto',
    modeCaption: 'Cartela',
    modeArtwork: 'Obra',
    liveGuideAuto: 'Encuadra la cartela o la obra',
    liveGuideCaption: 'Acerca el texto de la cartela dentro del marco',
    liveGuideArtwork: 'Encuadra toda la obra dentro del marco',
    capture: 'Capturar e identificar',
    switchCamera: 'Cambiar cámara',
    closeCamera: 'Cerrar',
    retake: 'Repetir',
    cameraUnsupported: 'La cámara en vivo no está disponible en este navegador. Usa «Elegir foto».',
    cameraDenied: 'Se denegó el acceso a la cámara. Revisa los permisos o usa «Elegir foto».',
    cameraError: 'No se pudo iniciar la cámara. Usa «Elegir foto».',
    tryArtwork: 'Probar como obra',
    tryCaption: 'Probar como cartela',
    lowConfidence: 'Confianza baja: comprueba el título y el artista',
  },
  header: {
    home: 'Volver al inicio',
    search: 'Explorar',
    share: 'Compartir esta guía',
    history: 'Historial',
    language: 'Cambiar de idioma',
    menu: 'Menú',
    account: 'Cuenta',
    admin: 'Cola de aprobación',
    privacy: 'Política de privacidad',
    today: 'Obra del día',
  },
  image: {
    loading: 'Cargando la imagen...',
    zoomHotspots: '🔍 Ampliar los detalles',
    zoom: '🔍 Ampliar',
    failed: 'No se ha podido cargar la imagen',
    noImage: 'Sin imagen',
    searchCommons: 'Buscar una imagen en Wikimedia Commons',
    shareHotspot: 'Compartir este detalle',
    close: 'Cerrar',
    hotspotHint: 'Toca un detalle marcado para ampliarlo y escucharlo.',
    noHotspots: 'Todavía no hay detalles marcados en esta obra.',
    highlightsTitle: 'Qué mirar',
    highlightsIntro: 'Toca un punto para leer sobre él.',
  },
  tour: {
    prev: 'Anterior',
    next: 'Siguiente',
    end: 'Terminar',
    stopAuto: 'Detener el avance automático',
    nextUp: (title, cue) => `A continuación: «${title}» — ${cue}`,
    finished: title => `Era la última obra de «${title}». Gracias por escuchar.`,
  },
  guide: {
    loading: 'Cargando el comentario...',
    busy: 'El servicio está muy saturado ahora mismo. Inténtalo de nuevo en un momento.',
    unavailable: 'La audioguía no está disponible ahora mismo. Inténtalo de nuevo en un momento.',
    parseError: 'Ha ocurrido un error al leer la guía. Prueba a generarla otra vez.',
    deepDiveHeader: 'Bienvenido a la historia oculta',
  },
  ask: {
    placeholder: 'Pregunta sobre esta obra',
    voice: 'Preguntar con la voz',
    thinking: 'Pensando…',
    submit: 'Preguntar',
    yourQuestion: 'Tu pregunta:',
    failed: 'No se ha podido generar la respuesta. Inténtalo de nuevo en un momento.',
    deepDiveLoading: 'Indagando…',
    deepDive: '🔍 Entre bastidores',
  },
  feedback: {
    heart: 'Enviar un corazón a esta guía',
    report: 'Señalar un problema',
    reportPlaceholder: '¿Qué no encaja? (p. ej. un dato erróneo, una locución rara, otra imagen)',
    close: 'Cerrar',
    regenerating: 'Reescribiendo…',
    regenerate: '🔄 Rehacer esta guía',
    send: 'Enviar',
    thanks: 'Gracias por avisar',
    regenerateToast: 'Rehaciendo la guía…',
    reasonPrompt: 'Elige qué te ha chirriado y la IA reescribirá por ese motivo',
    reasons: [
      { id: 'wrong', label: 'Dato erróneo', instruction: 'Se ha señalado un error factual en la guía anterior. Afirma solo lo que sea seguro.' },
      { id: 'long', label: 'Demasiado larga', instruction: 'La guía anterior se consideró demasiado larga. Conserva lo esencial y elimina las repeticiones.' },
      { id: 'hard', label: 'Difícil', instruction: 'La guía anterior se consideró demasiado técnica. Explica cada término especializado y habla con sencillez.' },
      { id: 'boring', label: 'Aburrida', instruction: 'La guía anterior se consideró aburrida. Cuenta anécdotas concretas y la historia de la obra.' },
      { id: 'narration', label: 'Locución rara', instruction: 'La guía anterior no se lee bien en voz alta. Evita símbolos y paréntesis y usa frases cortas.' },
    ],
    reading: 'El curador de IA está leyendo tu aviso…',
    curatorReplied: 'Responde el curador de IA',
    noChange: 'La IA ha leído tu aviso y no ha encontrado nada que corregir. Aun así puedes rehacer la guía.',
    pendingReview: 'Esta corrección llegará a las próximas visitas tras revisarse.',
  },
  recommendations: '💡 Escucha estas a continuación',
  shelf: {
    tasteTitle: '✨ Elegido para ti',
    tasteSubtitle: 'Seleccionado a partir del vector de gustos de lo que has escuchado',
    blendSubtitle: 'Tus gustos combinados con la obra que estás escuchando',
    artworkTitle: '🎨 Cercano a esta obra',
    artworkSubtitle: 'Cuanto más escuchas, más se ajusta esta fila a tu gusto',
    listened: count => (count === 1 ? '1 obra escuchada' : `${count} obras escuchadas`),
    credit: 'Supabase pgvector · similitud del coseno',
  },
  player: {
    position: 'Posición de reproducción',
    speed: 'Cambiar la velocidad',
    prevWork: 'Anterior',
    backSentence: 'Atrás',
    forwardSentence: 'Adelante',
    nextWork: 'Siguiente',
    playHere: '🎧 Empezar aquí',
  },
  hints: {
    artwork: 'Escribe el título de una obra',
    hotspot: 'Los puntos dorados son los detalles a mirar',
    deepDive: '¿Quieres más? También hay historias ocultas',
    ask: 'Pregunta lo que quieras: la respuesta queda en la guía',
    language: 'Escucha en cinco idiomas',
    dismiss: 'Cerrar el aviso',
    restart: 'Ver de nuevo la guía de uso',
  },
  history: {
    title: 'Historial de escucha',
    empty: 'Aún no hay nada. Las guías que crees se guardarán aquí.',
    unknownArtist: 'Artista desconocido',
    clearConfirm: '¿Borrar todo el historial de escucha?',
    clear: 'Borrar el historial',
  },
  share: {
    hotspot: (artwork, hotspot) => `¡Escucha «${hotspot}» en ${artwork}!`,
    guide: '¡Escucha la audioguía con IA de esta obra!',
    menuOpened: 'Se ha abierto el menú de compartir',
    copied: '¡Enlace copiado al portapapeles!',
    copyFailed: 'No se ha podido copiar el enlace',
  },
  voiceUnavailable: 'Este navegador no tiene ninguna voz disponible, así que el texto avanza al ritmo de lectura, sin audio.',
  loadingSteps: [
    'Reuniendo documentación sobre la obra...',
    'Leyendo la época en que se hizo...',
    'Siguiendo la vida del artista...',
    'Eligiendo los detalles que mirar...',
    'Escribiendo tu audioguía...',
  ],
};

const it: UIStrings = {
  htmlLang: 'it',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Opera del giorno",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const de: UIStrings = {
  htmlLang: 'de',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Bild des Tages",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const pt: UIStrings = {
  htmlLang: 'pt',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Obra do dia",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const nl: UIStrings = {
  htmlLang: 'nl',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Werk van de dag",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const pl: UIStrings = {
  htmlLang: 'pl',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Dzieło dnia",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const tr: UIStrings = {
  htmlLang: 'tr',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Günün eseri",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const sv: UIStrings = {
  htmlLang: 'sv',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "Dagens verk",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

const hu: UIStrings = {
  htmlLang: 'hu',
  documentTitle: 'ArtFreeGuide | The AI museum guide that learns as you listen',
  tagline: 'A personal audio guide written for you by an AI curator. Art, closer and deeper.',
  hub: {
    tours: 'Guided tours by theme',
    tourItems: count => `${count} works · plays on automatically`,
    singleWork: 'Just one work',
    searchByName: 'Search by name',
    openHistory: count => `Listening history (${count})`,
    onTour: 'On tour',
    endTour: 'End tour',
    findNext: 'Find what to listen to next',
  },
  form: {
    artworkLabel: 'Artwork',
    artworkPlaceholder: 'e.g. Sunflowers, Mona Lisa',
    artistLabel: 'Artist',
    artistPlaceholder: 'e.g. Van Gogh, Da Vinci',
    ready: 'Ready to play',
    maybe: 'Did you mean',
    generating: 'The AI curator is looking...',
    generate: 'Create the audio guide',
  },
  camera: {
    scan: '📷 Find it from a photo (label or painting)',
    scanning: 'Reading the photo...',
    fromCaption: 'Read from the wall label',
    fromArtwork: 'Recognised from the painting itself. Please correct it if it is wrong',
    confirm: 'Is this the work in front of you?',
    apply: 'Use this and create the guide',
    dismiss: 'Type it myself',
    notFound: 'Nothing could be read from the photo. Fill the frame with the label, or type the name.',
    failed: 'The photo could not be read. Please type the name instead.',
    tooLarge: 'That image is too large. Please try another photo.',
  },
  header: {
    home: 'Back to the top page',
    search: 'Browse',
    share: 'Share this guide',
    history: 'History',
    language: 'Change language',
    menu: 'Menu',
    account: 'Account',
    admin: 'Approval queue',
    privacy: 'Privacy policy',
    today: "A nap műve",
  },
  image: {
    loading: 'Loading the image...',
    zoomHotspots: '🔍 Zoom into the details',
    zoom: '🔍 Zoom',
    failed: 'The image could not be loaded',
    noImage: 'No image',
    searchCommons: 'Look for an image on Wikimedia Commons',
    shareHotspot: 'Share this detail',
    close: 'Close',
    hotspotHint: 'Tap a marked detail to zoom in and hear about it.',
    noHotspots: 'No details have been mapped for this work yet.',
    highlightsTitle: 'Things to look for',
    highlightsIntro: 'Tap a point to read about it.',
  },
  tour: {
    prev: 'Previous',
    next: 'Next',
    end: 'End',
    stopAuto: 'Stop autoplay',
    nextUp: (title, cue) => `Next: “${title}” — ${cue}`,
    finished: title => `That was the last work of “${title}”. Thank you for listening.`,
  },
  guide: {
    loading: 'Loading the guide...',
    busy: 'The guide service is very busy right now. Please try again in a moment.',
    unavailable: 'The guide service is unavailable right now. Please try again in a moment.',
    parseError: 'Something went wrong while reading the guide. Please try generating it again.',
    deepDiveHeader: 'Welcome to the deeper story',
  },
  ask: {
    placeholder: 'Ask about this artwork',
    voice: 'Ask with your voice',
    thinking: 'Thinking…',
    submit: 'Ask',
    yourQuestion: 'Your question:',
    failed: 'The answer could not be generated. Please try again shortly.',
    deepDiveLoading: 'Digging…',
    deepDive: '🔍 Behind the scenes',
  },
  feedback: {
    heart: 'Send a heart to this guide',
    report: 'Report an issue',
    reportPlaceholder: 'What felt wrong? (e.g. a wrong fact, odd narration, the wrong picture)',
    close: 'Close',
    regenerating: 'Rewriting…',
    regenerate: '🔄 Rewrite this guide',
    send: 'Send',
    thanks: 'Thank you for the report',
    regenerateToast: 'Rewriting the guide…',
    reasonPrompt: 'Pick what bothered you and the AI rewrites for that reason',
    reasons: [
      { id: 'wrong', label: 'A wrong fact', instruction: 'The previous guide was reported to contain a factual error. State only what is certain and avoid asserting anything doubtful.' },
      { id: 'long', label: 'Too long', instruction: 'The previous guide was reported as too long. Keep the essentials and cut the repetition.' },
      { id: 'hard', label: 'Too difficult', instruction: 'The previous guide was reported as too technical. Gloss every specialist term and speak plainly.' },
      { id: 'boring', label: 'Boring', instruction: 'The previous guide was reported as boring. Tell concrete anecdotes and the story behind the work.' },
      { id: 'narration', label: 'Odd narration', instruction: 'The previous guide was reported as awkward to read aloud. Avoid symbols and brackets, and keep sentences short enough to speak.' },
    ],
    reading: 'The AI curator is reading your report…',
    curatorReplied: 'The AI curator replies',
    noChange: 'The AI read your report but found nothing to change. You can still have the guide rewritten.',
    pendingReview: 'This edit will reach the next visitors once it is reviewed.',
  },
  recommendations: '💡 Listen to these next',
  shelf: {
    tasteTitle: '✨ Picked for you',
    tasteSubtitle: 'Chosen from the taste vector built out of what you have heard',
    blendSubtitle: 'Your taste blended with the work you are listening to',
    artworkTitle: '🎨 Close to this work',
    artworkSubtitle: 'The more you listen, the more this row learns your taste',
    listened: count => (count === 1 ? '1 work heard' : `${count} works heard`),
    credit: 'Supabase pgvector · cosine similarity',
  },
  player: {
    position: 'Playback position',
    speed: 'Change the speed',
    prevWork: 'Previous',
    backSentence: 'Back',
    forwardSentence: 'Forward',
    nextWork: 'Next',
    playHere: '🎧 Start here',
  },
  hints: {
    artwork: 'Try typing an artwork title',
    hotspot: 'The glowing dots are the details to look at',
    deepDive: 'Want more? There are untold stories too',
    ask: 'Ask anything — your answer stays in the guide',
    language: 'Listen in five languages',
    dismiss: 'Dismiss tip',
    restart: 'Show the walkthrough again',
  },
  history: {
    title: 'Listening history',
    empty: 'Nothing here yet. Guides you create are saved here.',
    unknownArtist: 'Unknown artist',
    clearConfirm: 'Erase the whole listening history?',
    clear: 'Clear history',
  },
  share: {
    hotspot: (artwork, hotspot) => `Listen to “${hotspot}” in ${artwork}!`,
    guide: 'Listen to the AI audio guide for this artwork!',
    menuOpened: 'Opened the share menu',
    copied: 'Link copied to the clipboard!',
    copyFailed: 'Could not copy the link',
  },
  voiceUnavailable: 'This browser has no speech voice available, so the text advances at reading pace without audio.',
  loadingSteps: [
    'Gathering material about the work...',
    'Reading the period it was made in...',
    'Following the artist’s life...',
    'Picking out the details to look at...',
    'Writing your audio guide...',
  ],
};

export const UI: Record<Locale, UIStrings> = { ja, en, fr, es, zh, it, de, pt, nl, pl, tr, sv, hu };

/**
 * Rotating "AI prompt" hints shown inside the empty question box so the input
 * reads like a live assistant prompt rather than a plain placeholder.
 * The leading ">" caret is rendered separately in the UI (see HomeClient).
 * Five supported languages; anything else falls back to English.
 */
export const AI_PROMPTS: Record<Locale, string[]> = {
  ja: [
    'この作品の隠された意味を教えて',
    '画家はなぜこれを描いたの？',
    'もっと深い裏話を聞かせて',
    'この色使いの意図は？',
    '同時代の作品と比べると？',
  ],
  en: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
    'What is the intent behind these colors?',
    'How does it compare to its era?',
  ],
  fr: [
    'Révèle la signification cachée de l’œuvre',
    'Pourquoi l’artiste a-t-il peint cela ?',
    'Donne-moi une anecdote plus profonde',
    'Quelle est l’intention derrière ces couleurs ?',
    'Compare-la à son époque',
  ],
  es: [
    'Revela el significado oculto de la obra',
    '¿Por qué el artista pintó esto?',
    'Cuéntame una anécdota más profunda',
    '¿Cuál es la intención de estos colores?',
    'Compárala con su época',
  ],
  zh: [
    '揭示这件作品隐藏的含义',
    '画家为何创作此作？',
    '讲讲更深的幕后故事',
    '这些色彩的用意是什么？',
    '与同时代作品相比如何？',
  ],
  it: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  de: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  pt: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  nl: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  pl: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  tr: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  sv: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
  hu: [
    'Reveal the hidden meaning of this work',
    'Why did the artist paint this?',
    'Tell me a deeper backstory',
  ],
};

/**
 * MiniMax Week feature: the per-artwork theme song. Only a handful of languages
 * are translated; `themeSongStrings()` falls back to English for the rest.
 */
export interface ThemeSongStrings {
  /** Collapsed call-to-action button. */
  cta: string;
  /** While MiniMax M3 + Music 3.0 are working (can take a minute or two). */
  composing: string;
  /** Heading above the finished player. */
  ready: string;
  /** Toggle for the generated lyrics. */
  showLyrics: string;
  hideLyrics: string;
  /** Generation failed for this artwork. */
  failed: string;
  retry: string;
  /** The guide has to exist before a song can be written from it. */
  needGuide: string;
  /** Small print under the player. */
  credit: string;
  /** Playback-mode pills on the shared transport. */
  modeSong: string;
  modeNarration: string;
  /** End-of-song panel. */
  replay: string;
  backToGuide: string;
  /** Open the full-screen "music video" view. */
  fullscreen: string;
  /** MP4 export of the music video. */
  exportVideo: string;
  videoTitle: string;
  videoHint: string;
  videoRendering: string;
  videoSave: string;
  videoShare: string;
  videoClose: string;
  videoUnsupported: string;
  videoFailed: string;
  aspectPortrait: string;
  aspectLandscape: string;
  aspectSquare: string;
  qualityLow: string;
  qualityLower: string;
  qualityLowest: string;
}

const THEME_SONG_EN: ThemeSongStrings = {
  cta: '🎵 Compose this artwork’s theme song',
  composing: 'Composing the theme song… this takes a minute or two.',
  ready: '🎵 This artwork’s theme song',
  showLyrics: 'Show lyrics',
  hideLyrics: 'Hide lyrics',
  failed: 'The theme song could not be composed this time.',
  retry: 'Try again',
  needGuide: 'Create the audio guide first, then a theme song can be written from it.',
  credit: 'Lyrics by MiniMax M3 · music by MiniMax Music 3.0 · experimental',
  modeSong: '🎵 Theme song',
  modeNarration: 'Guide',
  replay: 'Play again',
  backToGuide: 'Back to the guide',
  fullscreen: 'Full screen',
  exportVideo: '⬇ Save as video',
  videoTitle: 'Create a video',
  videoHint: 'The artwork, the lyrics and the song, rendered to an MP4 you can share.',
  videoRendering: 'Rendering the video…',
  videoSave: 'Save video',
  videoShare: 'Share',
  videoClose: 'Close',
  videoUnsupported: 'This browser can’t export video. Try Chrome or Edge on a computer.',
  videoFailed: 'The video could not be created this time.',
  aspectPortrait: 'Portrait 9:16',
  aspectLandscape: 'Landscape 16:9',
  aspectSquare: 'Square 1:1',
  qualityLow: 'Low',
  qualityLower: 'Lower',
  qualityLowest: 'Lowest (smallest file)',
};

export const THEME_SONG_UI: Partial<Record<Locale, ThemeSongStrings>> = {
  ja: {
    cta: '🎵 この作品のテーマソングを作る',
    composing: 'テーマソングを作曲中… 1〜2分ほどかかります。',
    ready: '🎵 この作品のテーマソング',
    showLyrics: '歌詞を見る',
    hideLyrics: '歌詞を隠す',
    failed: '今回はテーマソングを作曲できませんでした。',
    retry: 'もう一度試す',
    needGuide: '先に音声ガイドを生成すると、その解説からテーマソングを作れます。',
    credit: '作詞 MiniMax M3 ・ 作曲 MiniMax Music 3.0 ・ 実験的機能',
    modeSong: '🎵 テーマソング',
    modeNarration: '解説',
    replay: 'もう一度',
    backToGuide: '解説にもどる',
    fullscreen: '全画面',
    exportVideo: '⬇ 動画にする',
    videoTitle: '動画を作成',
    videoHint: '絵画・歌詞・歌をまとめて、共有できる MP4 に書き出します。',
    videoRendering: '動画を書き出し中…',
    videoSave: '動画を保存',
    videoShare: '共有',
    videoClose: '閉じる',
    videoUnsupported: 'このブラウザは動画の書き出しに対応していません。パソコンの Chrome か Edge をお試しください。',
    videoFailed: '今回は動画を作成できませんでした。',
    aspectPortrait: '縦 9:16',
    aspectLandscape: '横 16:9',
    aspectSquare: '正方形 1:1',
    qualityLow: '低画質',
    qualityLower: 'より低画質',
    qualityLowest: '最低画質(最軽量)',
  },
  en: THEME_SONG_EN,
};

export function themeSongStrings(locale: Locale): ThemeSongStrings {
  return THEME_SONG_UI[locale] ?? THEME_SONG_EN;
}
