export interface ApiErrorResponse {
  detail: string
}

export interface AuthTokens {
  access_token: string
  token_type: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface RegisterRequest {
  username: string
  email: string
  password: string
}

export interface UserProfile {
  id: number
  username: string
  email: string
}

export interface LearningItem {
  id: number
  title: string
  preview?: string
  progress: number
  current_task_id?: number | null
}

export interface LearningContent {
  id: number
  title: string
  content: string
  progress: number
}

export type DocumentTaskStatus = '上传/解析中' | '上传/解析成功！' | '上传/解析失败，请重试'

export interface DocumentTaskCreateResponse {
  task_id: number
  learning_item_id: number
  status: DocumentTaskStatus
}

export interface DocumentTaskStatusResponse {
  task_id: number
  title: string
  status: DocumentTaskStatus
  error_message?: string | null
}

export interface DocumentToken {
  idx: number
  word: string
}

export interface DocumentWordRun {
  idx: number
  word: string
  clickable: boolean
  trailing: string
}

export interface DocumentParagraph {
  paragraph_idx: number
  runs: DocumentWordRun[]
}

export interface DocumentResultPageResponse {
  task_id: number
  page: number
  page_size: number
  total_tokens: number
  total_paragraphs: number
  has_more: boolean
  has_restorable_baseline?: boolean
  /** 当前展示的是否为最近一次改写后的正文 */
  viewing_rewritten?: boolean
  /** 是否已有可切换回的改写快照（与 has_restorable_baseline 在首次改写后通常同时为 true） */
  has_rewritten_snapshot?: boolean
  tokens: DocumentToken[]
  paragraphs: DocumentParagraph[]
}

export interface DocumentRewriteStartResponse {
  job_id: number
  status: string
}

export interface DocumentRewriteJobStatusResponse {
  job_id: number
  status: string
  stage?: string | null
  error_message?: string | null
  document_cefr?: string | null
  user_cefr?: string | null
  direction?: string | null
}

export interface DocumentRestoreOriginalResponse {
  restored: boolean
}

export interface DocumentViewSwitchResponse {
  switched: boolean
}

export interface TextLookupResponse {
  source_text: string
  mode: 'word' | 'sentence'
  lemma?: string | null
  translation: string
}

export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

/** 与后端 UserLearningProfilePayload / 评估表单一致 */
export interface UserLearningProfilePayload {
  education: string
  english_background: string
  english_ability_description?: string | null
  learning_goals?: string | null
  reading_preferences: string[]
}

export type AssessmentProfilePayload = UserLearningProfilePayload

/** GET /users/me/profile：允许全空 */
export interface UserLearningProfileView {
  education: string
  english_background: string
  english_ability_description?: string | null
  learning_goals?: string | null
  reading_preferences: string[]
}

export interface AssessmentEstimateResult {
  estimated_cefr: CEFRLevel
  confidence: number
  reasoning_summary: string
  recommended_start_level: CEFRLevel
}

export interface AssessmentEstimateResponse {
  estimate: AssessmentEstimateResult
  message: string
}

export interface AssessmentLatestResponse {
  profile: AssessmentProfilePayload
  estimate: AssessmentEstimateResult
  message: string
}

export type ChatProvider = 'glm' | 'kimi'
export type ChatRole = 'user' | 'assistant' | 'system'

export interface ChatProviderOption {
  provider: ChatProvider
  label: string
  model: string
  enabled: boolean
}

export interface ChatMessage {
  id: number
  role: ChatRole
  content: string
  created_at: string
}

export interface ChatConversation {
  id: number
  provider: ChatProvider
  title: string
  created_at: string
  updated_at: string
  messages: ChatMessage[]
}

export interface ChatConvertToLearningResponse {
  task_id: number
  learning_item_id: number
  status: DocumentTaskStatus
}

