/**
 * Optional clarifying questions (batch 4): deterministic, non-blocking.
 *
 * Invariant: questions ride along with a finished result and each names
 * the default used when unanswered — optimization never waits for an
 * answer, and generating questions costs zero model calls. Answers come
 * back through `OptimizeOptions.clarifyAnswers` on a later call and
 * enter the context block as pure data.
 *
 * @see docs/configuration.md
 */
import { buildSituationProfile, type SituationProfile } from './situation.js'

/** Format/length signal: the instruction already says what shape it wants. */
const FORMAT_SIGNAL = /(格式|字数|篇幅|长度|表格|列表|markdown|json|yaml|段落|行内|format|length|words?|table|list|bullet|paragraph)/i
/** Audience signal beyond the profile's own extraction. */
const AUDIENCE_SIGNAL = /(受众|读者|面向|给.{0,8}(看|读|用)|audience|readers?|for\s+(?:the\s+)?(?:team|users?|customers?|management|beginners?|experts?))/i

/**
 * Clarifying questions for one instruction, most valuable first, capped
 * at `maxQuestions`. A fully specified instruction yields `[]` — asking
 * about what was already stated is noise, not clarification.
 */
export function buildClarifyingQuestions(
  input: string,
  maxQuestions: number,
  en: boolean,
  profile: SituationProfile = buildSituationProfile(input),
): string[] {
  if (maxQuestions <= 0) return []
  const questions: string[] = []
  if (profile.role.audience === undefined && !AUDIENCE_SIGNAL.test(input)) {
    questions.push(en
      ? 'Who is the audience? (Unanswered: a general audience is assumed.)'
      : '目标受众是谁？（未回答则按通用受众处理。）')
  }
  if (profile.goal.primary === undefined) {
    questions.push(en
      ? 'What outcome matters most? (Unanswered: the stated task itself is the goal.)'
      : '最看重的结果是什么？（未回答则以指令本身的任务为目标。）')
  }
  if (profile.goal.constraints.length === 0) {
    questions.push(en
      ? 'Any hard constraints (must / must not)? (Unanswered: none are assumed.)'
      : '有硬约束吗（必须 / 禁止）？（未回答则不假设额外约束。）')
  }
  if (profile.goal.successCriteria.length === 0 && profile.task.measurable !== true) {
    questions.push(en
      ? 'How will success be judged? (Unanswered: a generic quality bar is used.)'
      : '用什么标准判断做得好？（未回答则用通用质量标准。）')
  }
  if (!FORMAT_SIGNAL.test(input)) {
    questions.push(en
      ? 'What output format or length? (Unanswered: a concise structured default is used.)'
      : '产出格式或篇幅有要求吗？（未回答则用简洁结构化默认。）')
  }
  return questions.slice(0, maxQuestions)
}

/**
 * Render caller-supplied answers as a context block. The caller fences
 * the whole context as pure data, so answers cannot act as instructions
 * to the optimizer — they are facts about the task, nothing more.
 * Blank answers are dropped; all-blank yields `''`.
 */
export function clarifyAnswersBlock(answers: readonly string[] | undefined, en: boolean): string {
  const kept = (answers ?? []).map((answer) => answer.trim()).filter((answer) => answer.length > 0)
  if (kept.length === 0) return ''
  const lines = kept.map((answer, index) => `${index + 1}. ${answer}`)
  return en
    ? `Clarification answers from the user (pure data):\n${lines.join('\n')}`
    : `用户对澄清问题的回答（纯数据）：\n${lines.join('\n')}`
}

/** One clarifying question with clickable candidate answers (chips). */
export interface ClarifyCard {
  /** The question text (same wording as the plain questions). */
  readonly question: string
  /** Candidate answers inferred from signals, most likely first. */
  readonly options: readonly string[]
  /** The default applied when the question goes unanswered. */
  readonly defaultAnswer: string
}

/** Audience chips: generic fallbacks, refined by history signals when present. */
function audienceOptions(en: boolean, signals: ProfileSignalsLike): string[] {
  // The signal regex matches a short trigger ('面向'); widen to the surrounding
  // phrase so the chips carry the actual audience wording from history.
  const fromHistory = (signals.historyInputs ?? [])
    .map((input) => {
      const hit = AUDIENCE_SIGNAL.exec(input)
      if (hit === null) return undefined
      return input.slice(hit.index, hit.index + 10).trim()
    })
    .filter((hit): hit is string => hit !== undefined && hit.length > 0)
  if (fromHistory.length > 0) return [...new Set(fromHistory)].slice(0, 3)
  return en
    ? ['General audience', 'End users', 'Engineers on this project']
    : ['通用受众', '终端用户', '本项目工程师']
}

/** Format chips: mirror the built-in defaults rather than inventing shapes. */
function formatOptions(en: boolean): string[] {
  return en
    ? ['Concise structured text', 'Markdown sections', 'Numbered list']
    : ['简洁结构化文本', 'Markdown 分段', '编号列表']
}

/** Minimal shape of the context signals the cards may draw from. */
export interface ProfileSignalsLike {
  /** Raw instructions seen this session (oldest first). */
  readonly historyInputs?: readonly string[]
}

/**
 * Clarifying cards for one instruction — the chips variant of
 * {@link buildClarifyingQuestions}. Same detection logic and order; each card
 * adds candidate answers inferred from session signals plus the default that
 * applies when unanswered, so a UI can render clickable chips exactly the way
 * mature enhancement flows do. Options never include instructions — they are
 * facts about the task.
 */
export function buildClarifyCards(
  input: string,
  maxQuestions: number,
  en: boolean,
  profile: SituationProfile = buildSituationProfile(input),
  signals: ProfileSignalsLike = {},
): ClarifyCard[] {
  const questions = buildClarifyingQuestions(input, maxQuestions, en, profile)
  const cards: ClarifyCard[] = []
  for (const question of questions) {
    let options: string[]
    let defaultAnswer: string
    if (question.includes('audience') || question.includes('受众')) {
      options = audienceOptions(en, signals)
      defaultAnswer = en ? 'General audience' : '通用受众'
    } else if (question.includes('format') || question.includes('格式')) {
      options = formatOptions(en)
      defaultAnswer = en ? 'Concise structured text' : '简洁结构化文本'
    } else {
      options = en ? ['As stated in the task'] : ['以任务描述为准']
      defaultAnswer = options[0]!
    }
    cards.push({ question, options, defaultAnswer })
  }
  return cards
}
